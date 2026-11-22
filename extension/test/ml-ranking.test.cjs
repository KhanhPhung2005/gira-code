const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { fetchMlRanking } = require('../out/client.js');

const H = 'a'.repeat(64);
const row = (path, rank, priority, extra = {}) => ({ path, rank, priority, score: 5 - rank, top_factor: 'executable_loc',
  features: { churn: 10, executable_loc: 20, commits_365d: 1 }, contributions: { churn: 1, executable_loc: 2, commits_365d: 1 }, ...extra });
const valid = {
  scan_id: 'scan-1', status: 'experimental_ml_ranking', official: false, official_risk_score_enabled: false,
  model: 'gira-rank-v6', model_sha256: H, flagged: 1, total: 2,
  evidence: { recall_at_20pct: 0.621, churn_recall_at_20pct: 0.586, delta_ci95: [-0.022, 0.098], verdict: 'FAIL_KEEP_CHURN' },
  files: [row('pkg/b.py', 1, 'top'), row('pkg/a.py', 2, 'normal')],
  unscored_files: [{ path: 'tests/test_a.py', reason: 'OUT_OF_SCOPE' }],
};
const PATHS = ['pkg/a.py', 'pkg/b.py', 'tests/test_a.py'];
async function call(body, paths = PATHS, status = 200) {
  const server = http.createServer((request, response) => {
    assert.equal(request.url, '/api/v1/scans/scan-1/ml-ranking');
    assert.equal(request.headers.authorization, 'Bearer test-token');
    response.statusCode = status;
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(body));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    return await fetchMlRanking({ endpoint: `http://127.0.0.1:${server.address().port}`, token: 'test-token',
      requestTimeoutMs: 1000, scanTimeoutMs: 1000, pollIntervalMs: 50 }, 'scan-1', paths);
  } finally { server.close(); }
}

test('ML ranking is parsed with its explanation and stays experimental', async () => {
  const out = await call(valid);
  assert.equal(out.model, 'gira-rank-v6');
  assert.equal(out.files['pkg/b.py'].top, true);
  assert.equal(out.files['pkg/b.py'].top_factor, 'executable_loc');
  assert.deepEqual(out.unscored, ['tests/test_a.py']);
  assert.deepEqual(out.evidence.delta_ci95, [-0.022, 0.098]);
});

test('anything that claims to be official, inconsistent or foreign is rejected', async () => {
  for (const bad of [{ ...valid, official: true }, { ...valid, official_risk_score_enabled: true }, { ...valid, model: 'other' },
    { ...valid, model_sha256: 'x' }, { ...valid, flagged: 2 }, { ...valid, total: 3 },
    { ...valid, files: [row('pkg/b.py', 1, 'top'), row('pkg/a.py', 1, 'normal')] },
    { ...valid, files: [row('pkg/b.py', 1, 'top'), row('elsewhere.py', 2, 'normal')] },
    { ...valid, files: [row('pkg/b.py', 1, 'top', { score: null }), row('pkg/a.py', 2, 'normal')] },
    { ...valid, files: [row('pkg/b.py', 1, 'top', { top_factor: 'magic' }), row('pkg/a.py', 2, 'normal')] },
    { ...valid, unscored_files: [] }, { ...valid, status: 'evaluated_ranking_holdout_v6' }]) {
    assert.equal(await call(bad), undefined, JSON.stringify(bad).slice(0, 90));
  }
  assert.equal(await call({ error: { code: 'TOO_FEW_FILES' } }, PATHS, 409), undefined);
});
