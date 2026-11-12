const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { fetchPilotScores } = require('../out/client.js');

for (const githubSessionId of [undefined, 'a'.repeat(32)]) {
test('optional pilot scores are labeled and matched to every scanned file', async () => {
  const server = http.createServer((request, response) => {
    assert.equal(request.url, `${githubSessionId ? '/github/' + githubSessionId : ''}/api/v1/scans/scan-1/pilot-scores`);
    assert.equal(request.headers.authorization, 'Bearer test-token');
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({
      scan_id: 'scan-1', status: 'pilot_not_validated',
      feature_schema_version: 'file-python-s2-v3',
      scores: [{ path: 'sample.py', pilot_score: 0.42 }],
    }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const options = { endpoint: `http://127.0.0.1:${server.address().port}`,
      githubSessionId, token: 'test-token', requestTimeoutMs: 1000, scanTimeoutMs: 1000, pollIntervalMs: 50 };
    assert.deepEqual({ ...await fetchPilotScores(options, 'scan-1', ['sample.py']) }, { 'sample.py': 0.42 });
    assert.equal(await fetchPilotScores(options, 'scan-1', ['different.py']), undefined);
  } finally {
    server.close();
  }
});

}
