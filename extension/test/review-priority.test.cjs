const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { fetchReviewPriority } = require('../out/client.js');

function serve(body, status = 200) {
  return http.createServer((request, response) => {
    assert.equal(request.url, '/api/v1/scans/scan-1/review-priority');
    assert.equal(request.headers.authorization, 'Bearer test-token');
    response.statusCode = status;
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(body));
  });
}
const valid = {
  scan_id: 'scan-1', status: 'evaluated_ranking_holdout_v6', policy: 'within_repo_top20_log_churn_v3',
  official_risk_score_enabled: false, probability_available: false, flagged: 1, total: 2,
  files: [{ path: 'b.py', rank: 1, priority: 'top' }, { path: 'a.py', rank: 2, priority: 'normal' }],
};
async function call(body, paths, status) {
  const server = serve(body, status);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    return await fetchReviewPriority({ endpoint: `http://127.0.0.1:${server.address().port}`, token: 'test-token',
      requestTimeoutMs: 1000, scanTimeoutMs: 1000, pollIntervalMs: 50 }, 'scan-1', paths);
  } finally { server.close(); }
}

test('review priority marks the top files and keeps every scanned file', async () => {
  assert.deepEqual({ ...await call(valid, ['a.py', 'b.py']) },
    { 'b.py': { rank: 1, top: true, evidence: [], warnings: [] }, 'a.py': { rank: 2, top: false, evidence: [], warnings: [] } });
});
const explained = { ...valid, files: [
  { path: 'b.py', rank: 1, priority: 'top', warnings: [],
    evidence: [{ name: 'churn', value: 120, share_exceeded: 1, missing_reason: null },
               { name: 'recency_days', value: null, share_exceeded: null, missing_reason: 'NON_MONOTONIC_FILE_HISTORY' }] },
  { path: 'a.py', rank: 2, priority: 'normal', evidence: [],
    warnings: [{ code: 'CHURN_MISSING_RANKED_AT_MEAN', reason: 'SHALLOW_HISTORY' }] }] };
test('review priority passes validated evidence and warnings to the dashboard', async () => {
  const out = await call(explained, ['a.py', 'b.py']);
  assert.equal(out['b.py'].evidence[0].share_exceeded, 1);
  assert.equal(out['b.py'].evidence[1].missing_reason, 'NON_MONOTONIC_FILE_HISTORY');
  assert.deepEqual(out['a.py'].warnings, [{ code: 'CHURN_MISSING_RANKED_AT_MEAN', reason: 'SHALLOW_HISTORY' }]);
});
test('review priority rejects malformed evidence', async () => {
  const bad = (evidence) => ({ ...explained, files: [{ ...explained.files[0], evidence }, explained.files[1]] });
  assert.equal(await call(bad([{ name: 'secret', value: 1, share_exceeded: 0, missing_reason: null }]), ['a.py', 'b.py']), undefined);
  assert.equal(await call(bad([{ name: 'churn', value: 1, share_exceeded: 2, missing_reason: null }]), ['a.py', 'b.py']), undefined);
  assert.equal(await call(bad([{ name: 'churn', value: 1, share_exceeded: null, missing_reason: null }]), ['a.py', 'b.py']), undefined);
});
test('review priority is dropped when it does not cover the scan', async () => {
  assert.equal(await call(valid, ['a.py']), undefined);
});
test('review priority refuses anything claiming to be an official probability', async () => {
  assert.equal(await call({ ...valid, official_risk_score_enabled: true }, ['a.py', 'b.py']), undefined);
  assert.equal(await call({ ...valid, probability_available: true }, ['a.py', 'b.py']), undefined);
});
test('review priority flag count must match the payload', async () => {
  assert.equal(await call({ ...valid, flagged: 2 }, ['a.py', 'b.py']), undefined);
});
test('review priority errors are optional, not fatal', async () => {
  assert.equal(await call({ error: { code: 'HISTORY_INCOMPLETE' } }, ['a.py'], 409), undefined);
});
