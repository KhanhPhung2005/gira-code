const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { fetchSecurity } = require('../out/client.js');
const { visibleSecurity, securityText, visibleSecrets, secretText } = require('../out/security.js');

const item = (over = {}) => ({ path: 'pkg/a.py', line: 8, end_line: 8, rule_id: 'B602', rule_name: 'subprocess_popen_with_shell_equals_true',
  severity: 'high', confidence: 'high', message: 'subprocess call with shell=True identified, security issue.', cwe: 78,
  more_info: 'https://bandit.readthedocs.io/en/1.9.4/plugins/b602_subprocess_popen_with_shell_equals_true.html', test_file: false, ...over });
const secret = (over = {}) => ({ path: '.env', line: 1, kind: 'OPENAI_API_KEY', label: 'OpenAI API key', severity: 'high',
  hint: 'sk-p…(44 chars)', test_file: false, ...over });
const valid = {
  scan_id: 'scan-1', full_commit_hash: 'a'.repeat(40), status: 'advisory_not_validated', policy: 'bandit-v1',
  tool: { name: 'bandit', version: '1.9.4' }, files_scanned: 2, summary: { high: 1, medium: 1, low: 1 }, total: 3, truncated: false,
  items: [item(), item({ line: 9, end_line: 9, rule_id: 'B307', rule_name: 'eval', severity: 'medium', cwe: 78 }),
    item({ path: 'tests/test_a.py', line: 1, end_line: 1, rule_id: 'B101', rule_name: 'assert_used', severity: 'low', cwe: 703, test_file: true })],
  unavailable_files: [{ path: 'pkg/c.py', reason: 'PARSE_FAILED' }], error: null,
  secrets: { policy: 'secret-patterns-v1', files_scanned: 5, total: 2, truncated: false, summary: { high: 2, medium: 0 },
    env_files: ['.env'], skipped_files: [{ path: 'package-lock.json', reason: 'LOCK_OR_GENERATED' }],
    items: [secret(), secret({ path: 'tests/test_a.py', line: 3, kind: 'GITHUB_TOKEN', label: 'GitHub token', hint: 'ghp_…(40 chars)', test_file: true })] },
};
const PATHS = ['pkg/a.py', 'pkg/c.py', 'tests/test_a.py'];
async function call(body, status = 200) {
  const server = http.createServer((request, response) => {
    assert.equal(request.url, '/api/v1/scans/scan-1/security');
    response.statusCode = status; response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify(body));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    return await fetchSecurity({ endpoint: `http://127.0.0.1:${server.address().port}`, token: 't',
      requestTimeoutMs: 1000, scanTimeoutMs: 1000, pollIntervalMs: 50 }, 'scan-1', PATHS);
  } finally { server.close(); }
}

test('Bandit security warnings are parsed with location, severity and documentation link', async () => {
  const out = await call(valid);
  assert.equal(out.tool_version, '1.9.4');
  assert.deepEqual(out.summary, { high: 1, medium: 1, low: 1 });
  assert.deepEqual(out.items[0], item());
  assert.equal(out.unavailable['pkg/c.py'], 'PARSE_FAILED');
  assert.equal(out.bandit_error, null);
  assert.deepEqual(out.secrets.items[0], secret());
  assert.deepEqual(out.secrets.env_files, ['.env']);
  assert.equal(out.secrets.skipped, 1);
});

test('secrets outside the Python files are accepted, but unsafe paths or a raw value are rejected', async () => {
  const withSecrets = items => ({ ...valid, secrets: { ...valid.secrets, total: items.length, items } });
  assert.equal((await call(withSecrets([secret({ path: 'deploy/app.yml' })]))).secrets.items[0].path, 'deploy/app.yml');
  for (const bad of [secret({ path: '../outside.env' }), secret({ path: '/etc/passwd' }), secret({ path: 'C:/x.env' }),
    secret({ path: 'a\\b.env' }), secret({ kind: 'UNKNOWN' }), secret({ severity: 'low' }), secret({ value: 'sk-real' }),
    secret({ hint: 'x'.repeat(41) })]) {
    assert.equal(await call(withSecrets([bad])), undefined, JSON.stringify(bad));
  }
  assert.equal(await call({ ...valid, secrets: undefined }), undefined);
});

test('a missing Bandit keeps the secret results', async () => {
  const out = await call({ ...valid, tool: { name: 'bandit', version: null }, items: [], total: 0, summary: { high: 0, medium: 0, low: 0 },
    error: { code: 'BANDIT_NOT_INSTALLED', message: 'x' } });
  assert.match(out.bandit_error, /Restart Backend/);
  assert.equal(out.secrets.items.length, 2);
});

test('payloads with foreign paths, bad rules, unsafe links or a score claim are rejected', async () => {
  for (const bad of [
    { ...valid, items: [item({ path: 'other.py' })] },
    { ...valid, items: [item({ rule_id: 'X1' })] },
    { ...valid, items: [item({ severity: 'critical' })] },
    { ...valid, items: [item({ line: 5, end_line: 4 })] },
    { ...valid, items: [item({ more_info: 'javascript:alert(1)' })] },
    { ...valid, items: [item({ more_info: 'https://evil.example/' })] },
    { ...valid, risk_score: 1 },
    { ...valid, policy: 'other' },
    { ...valid, total: 1 },
  ]) { assert.equal(await call(bad), undefined, JSON.stringify(bad).slice(0, 80)); }
});

test('backend errors become a readable message instead of failing the scan', async () => {
  assert.match((await call({ detail: 'Not Found' }, 404)).error, /no security check/);
  assert.match((await call({ error: { code: 'SECURITY_FAILED', message: 'x' } }, 500)).error, /could not run/);
});

test('the editor shows medium and high by default and hides test files unless asked', () => {
  const items = valid.items;
  assert.deepEqual(visibleSecurity(items, 'medium', false).map(i => i.rule_id), ['B602', 'B307']);
  assert.deepEqual(visibleSecurity(items, 'high', false).map(i => i.rule_id), ['B602']);
  assert.deepEqual(visibleSecurity(items, 'low', false).map(i => i.rule_id), ['B602', 'B307']);
  assert.deepEqual(visibleSecurity(items, 'low', true).map(i => i.rule_id), ['B602', 'B307', 'B101']);
  assert.match(securityText(item()), /B602.*high severity.*CWE-78.*not a confirmed vulnerability/);
  assert.deepEqual(visibleSecrets(valid.secrets.items, false).map(i => i.path), ['.env']);
  assert.equal(visibleSecrets(valid.secrets.items, true).length, 2);
  assert.match(secretText(secret()), /OpenAI API key \(sk-p…\(44 chars\)\).*revoke or rotate.*Git history/);
});

test('the bundled backend installs Bandit and the extension exposes its settings', () => {
  const lines = fs.readFileSync(path.join(__dirname, '..', 'backend-requirements.txt'), 'utf8').split(/\r?\n/);
  assert.ok(lines.includes('bandit==1.9.4'));
  const settings = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).contributes.configuration.properties;
  assert.equal(settings['gira.security.enabled'].default, true);
  assert.equal(settings['gira.security.editorMinSeverity'].default, 'medium');
  assert.equal(settings['gira.security.includeTestFiles'].default, false);
});
