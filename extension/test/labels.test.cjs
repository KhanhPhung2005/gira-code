const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { fetchCandidates, putLabel, fetchProbability } = require('../out/labels.js');

const A = 'a'.repeat(40), B = 'b'.repeat(40);
function serve(handler) {
  const server = http.createServer((request, response) => {
    let body = '';
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      assert.equal(request.headers.authorization, 'Bearer test-token');
      const [status, payload] = handler(request, body);
      response.statusCode = status;
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify(payload));
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
const access = port => ({ endpoint: `http://127.0.0.1:${port}`, token: 'test-token', scanId: 'scan-1', hash: 'h1',
  paths: new Set(['pkg/a.py', 'pkg/b.py', 'tests/test_a.py']) });
const commit = (sha, label) => ({ commit: sha, subject: 'fix crash', committed_at: 1760000000, reason: 'keyword',
  product_files_touched: 1, files_preview: ['pkg/a.py'], label, labeled_by: label ? 'alice' : null });
const candidates = { scan_id: 'scan-1', full_commit_hash: 'h1', github_repository: 'acme/demo', lookback_days: 360,
  required: 2, labeled: 1, complete: false, commits: [commit(A, 'bugfix'), commit(B, null)] };
async function with_(handler, fn) {
  const server = await serve(handler);
  try { return await fn(access(server.address().port)); } finally { server.close(); }
}

test('candidates are validated against the scan and their own counts', async () => {
  const ok = await with_(() => [200, candidates], fetchCandidates);
  assert.equal(ok.ok, true);
  assert.equal(ok.value.commits.length, 2);
  const lying = await with_(() => [200, { ...candidates, labeled: 2 }], fetchCandidates);
  assert.equal(lying.ok, false); assert.equal(lying.error.code, 'INVALID_RESPONSE');
  const other = await with_(() => [200, { ...candidates, full_commit_hash: 'other' }], fetchCandidates);
  assert.equal(other.ok, false);
  const badSha = await with_(() => [200, { ...candidates, commits: [commit('xyz', 'bugfix'), commit(B, null)] }], fetchCandidates);
  assert.equal(badSha.ok, false);
});

test('label writes send the GitHub token only in X-GitHub-Token and surface permission errors', async () => {
  const saved = await with_((request, body) => {
    assert.equal(request.method, 'PUT');
    assert.equal(request.url, `/api/v1/repository/bugfix-labels/${B}`);
    assert.equal(request.headers['x-github-token'], 'gh-token');
    assert.deepEqual(JSON.parse(body), { label: 'not_bugfix' });
    return [200, { commit: B, label: 'not_bugfix', labeled_by: 'alice', permission: 'push' }];
  }, a => putLabel(a, B, 'not_bugfix', 'gh-token'));
  assert.deepEqual(saved, { ok: true, value: { commit: B, label: 'not_bugfix', labeled_by: 'alice' } });
  const denied = await with_(() => [403, { error: { code: 'REPO_PERMISSION_DENIED', message: 'x', details: {} } }],
    a => putLabel(a, B, 'bugfix', 'gh-token'));
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'REPO_PERMISSION_DENIED');
  assert.match(denied.error.message, /push permission/);
  const invalid = await with_(() => [200, {}], a => putLabel(a, 'nothex', 'bugfix', 'gh-token'));
  assert.equal(invalid.ok, false);
});

const probability = { scan_id: 'scan-1', full_commit_hash: 'h1', status: 'validated_holdout_v5', official_risk_score_enabled: false,
  validation: { holdout: 'v5', gates_passed: ['H1', 'H2', 'H3', 'H4'], reproduction_h5: 'passed' },
  horizon_days: 90, labels_used: 2, product_files: 2, excluded_files: 1,
  repository_rate: { estimate: 0.1, interval90: [0.02, 0.3], past_quarter_rates: [0.1, 0, 0.2, 0.1], missed_fix_rate: 0.05 },
  risk_score: { policy: 'risk-score-v5-pilot-2026-11-19', enabled: false, reason: 'PILOT_NOT_PASSED' },
  files: [{ path: 'pkg/a.py', churn: 10, z_churn: 1, probability: 0.15, interval90: [0.03, 0.4], risk_score: null, risk_score_reason: 'PILOT_NOT_PASSED' },
          { path: 'pkg/b.py', churn: 1, z_churn: -1, probability: 0.05, interval90: [0.01, 0.2], risk_score: null, risk_score_reason: 'PILOT_NOT_PASSED' }],
  unscored_files: [{ path: 'tests/test_a.py', risk_score: null, risk_score_reason: 'OUT_OF_SCOPE' }] };
const H = 'f'.repeat(64);
const official = { ...probability, official_risk_score_enabled: true,
  risk_score: { policy: 'risk-score-v5-pilot-2026-11-19', enabled: true, model: 'gira-defect-probability-v5', params_sha256: H,
    enablement_sha256: H, pilot_repos: 3 },
  files: probability.files.map(f => ({ ...f, risk_score: f.probability, risk_score_reason: null })) };

test('probability must be marked as holdout-v5 validated with intervals that contain the estimate', async () => {
  const ok = await with_(() => [200, probability], fetchProbability);
  assert.equal(ok.ok, true);
  assert.equal(ok.value.files[0].probability, 0.15);
  assert.equal(ok.value.files[0].risk_score, null);
  assert.equal(ok.value.official_risk_score_enabled, false);
  assert.deepEqual(ok.value.unscored_files, ['tests/test_a.py']);
  for (const bad of [{ ...probability, official_risk_score_enabled: true }, { ...probability, status: 'unvalidated_preview' }, { ...probability, validation: undefined },
    { ...probability, files: [{ ...probability.files[0], risk_score: 0.15 }, probability.files[1]] },
    { ...probability, unscored_files: [] }, { ...probability, risk_score: undefined },
    { ...probability, files: [{ ...probability.files[0], probability: 0.5 }, probability.files[1]] },
    { ...probability, files: [{ ...probability.files[0], path: 'elsewhere.py' }, probability.files[1]] },
    { ...probability, product_files: 3 }]) {
    const result = await with_(() => [200, bad], fetchProbability);
    assert.equal(result.ok, false, JSON.stringify(bad).slice(0, 80));
  }
});

test('FR-07: official risk_score is accepted only with pilot metadata and equal to the probability', async () => {
  const ok = await with_(() => [200, official], fetchProbability);
  assert.equal(ok.ok, true);
  assert.equal(ok.value.official_risk_score_enabled, true);
  assert.equal(ok.value.files[0].risk_score, 0.15);
  assert.equal(ok.value.risk_score.pilot_repos, 3);
  for (const bad of [{ ...official, files: [{ ...official.files[0], risk_score: 0.9 }, official.files[1]] },
    { ...official, files: [{ ...official.files[0], risk_score: null }, official.files[1]] },
    { ...official, risk_score: { ...official.risk_score, pilot_repos: 2 } },
    { ...official, risk_score: { ...official.risk_score, enablement_sha256: 'x' } },
    { ...official, risk_score: { ...official.risk_score, enabled: false } }]) {
    const result = await with_(() => [200, bad], fetchProbability);
    assert.equal(result.ok, false, JSON.stringify(bad).slice(0, 80));
  }
});

test('probability gate errors carry label progress for the UI', async () => {
  const result = await with_(() => [409, { error: { code: 'LABELS_INSUFFICIENT', message: 'x',
    details: { required: 5, labeled: 2, missing: [A] } } }], fetchProbability);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'LABELS_INSUFFICIENT');
  assert.equal(result.error.details.labeled, 2);
  const gated = await with_(() => [409, { error: { code: 'PROBABILITY_DISABLED', message: 'x', details: {} } }], fetchProbability);
  assert.match(gated.error.message, /probability turned off/);
});

test('github import sessions keep their path prefix', async () => {
  const session = 'c'.repeat(32);
  const result = await with_((request) => {
    assert.equal(request.url, `/github/${session}/api/v1/scans/scan-1/bugfix-candidates`);
    return [200, candidates];
  }, a => fetchCandidates({ ...a, endpoint: `${a.endpoint}/github/${session}` }));
  assert.equal(result.ok, true);
});
