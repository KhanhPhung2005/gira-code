const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { scanService, progressMessage, normalizeEndpoint, parseResult } = require('../out/client');
const fixture = name => JSON.parse(fs.readFileSync(path.join(__dirname, '../../backend/fixtures/api-v1', name + '.json'), 'utf8'));
const root = path.resolve(__dirname, '../..');

async function service(t, mode = 'success') {
  let polls = 0, submits = 0;
  const requests = [];
  const server = http.createServer(async (req, res) => {
    requests.push(req.url);
    assert.equal(req.headers.authorization, 'Bearer private-test-token');
    let data, status = 200;
    if (mode === 'hang') { return; }
    if (mode === 'bad-token') { status = 401; data = { error: { code: 'TOKEN_INVALID' } }; }
    else if (req.url.endsWith('/health')) { data = fixture('health'); }
    else if (req.url.endsWith('/repository')) {
      if (mode === 'not-git') { status = 422; data = { error: { code: 'WORKSPACE_NOT_GIT' } }; }
      else { data = { repository_id: fixture('request').repository_id, root_path: mode === 'mismatch' ? __dirname : root, warnings: [] }; }
    } else if (req.method === 'POST') {
      submits++;
      let text = ''; for await (const part of req) { text += part; }
      const body = JSON.parse(text);
      assert.equal(body.repository_id, fixture('request').repository_id);
      assert.equal(body.revision, 'HEAD');
      assert.equal(body.model_id, 'git-metrics-only');
      if (mode === 'revision') { status = 422; data = { error: { code: 'REVISION_INVALID' } }; }
      else { data = fixture(mode === 'reuse' ? 'reused' : 'accepted'); status = mode === 'reuse' ? 200 : 202; }
    } else if (req.url.endsWith('/result')) {
      data = fixture(mode === 'empty' ? 'result-empty' : 'result-success');
      if (mode === 'malformed') { data.files[0].churn = '<script>'; }
      if (mode === 'wrong-sha') { data.full_commit_hash = 'a'.repeat(40); }
    } else {
      polls++;
      data = fixture(mode === 'failed' ? 'status-failed' : mode === 'never' || polls === 1 ? 'status-running' : 'status-completed');
      if (mode === 'missing') { status = 404; data = { error: { code: 'SCAN_NOT_FOUND' } }; }
      if (mode === 'dirty') { data.warnings = [{ code: 'DIRTY_WORKING_TREE', message: 'Only committed changes' }]; }
    }
    res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  return { options: { endpoint: `http://127.0.0.1:${server.address().port}`, token: 'private-test-token', requestTimeoutMs: 1000, scanTimeoutMs: 3000, pollIntervalMs: 5 }, requests, submits: () => submits };
}
for (const mode of ['success', 'reuse', 'empty', 'dirty']) {
  test(`HTTP client: ${mode}`, async t => {
    const server = await service(t, mode), events = [];
    const result = await scanService(server.options, root, 'HEAD', event => events.push(event), new AbortController().signal);
    assert.equal(result.files.length, mode === 'empty' ? 0 : 1);
    assert.equal(server.submits(), 1);
    assert.ok(events.some(event => event.status?.status === 'running'));
    assert.ok(!events.find(event => event.status?.status === 'running').message.includes('%'));
    if (mode === 'dirty') { assert.ok(events.some(event => event.message.includes('Uncommitted changes'))); }
  });
}
for (const [mode, code] of [['bad-token','TOKEN_INVALID'], ['not-git','WORKSPACE_NOT_GIT'], ['mismatch','REPOSITORY_MISMATCH'], ['revision','REVISION_INVALID'], ['failed','WORKER_FAILED'], ['missing','SCAN_NOT_FOUND'], ['malformed','INVALID_RESPONSE'], ['wrong-sha','INVALID_RESPONSE']]) {
  test(`HTTP client rejects ${mode}`, async t => {
    const server = await service(t, mode);
    await assert.rejects(scanService(server.options, root, 'HEAD', () => {}, new AbortController().signal), error => error.code === code);
    if (mode === 'mismatch') { assert.equal(server.submits(), 0); }
  });
}
test('request timeout closes hanging HTTP request', async t => {
  const server = await service(t, 'hang');
  await assert.rejects(scanService({ ...server.options, requestTimeoutMs: 40 }, root, 'HEAD', () => {}, new AbortController().signal), e => e.code === 'REQUEST_TIMEOUT');
});
test('overall deadline terminates polling', async t => {
  const server = await service(t, 'never');
  await assert.rejects(scanService({ ...server.options, scanTimeoutMs: 100 }, root, 'HEAD', () => {}, new AbortController().signal), e => e.code === 'SCAN_TIMEOUT');
});
test('cancellation stops polling and never requests result', async t => {
  const server = await service(t, 'never'), controller = new AbortController();
  await assert.rejects(scanService(server.options, root, 'HEAD', event => { if (event.status?.status === 'running') controller.abort(); }, controller.signal), e => e.code === 'CANCELLED');
  assert.ok(!server.requests.some(route => route.endsWith('/result')));
});
test('configuration blocks non-loopback destinations; progress never invents percentages', () => {
  for (const url of ['https://example.com', 'http://127.0.0.1.evil.test', 'http://user:secret@127.0.0.1', 'http://127.0.0.1/path']) {
    assert.throws(() => normalizeEndpoint(url), e => e.code === 'INVALID_CONFIG');
  }
  assert.equal(progressMessage(fixture('status-running')).includes('%'), false);
  assert.match(progressMessage(fixture('status-completed')), /100%.*1\/1/);
});
