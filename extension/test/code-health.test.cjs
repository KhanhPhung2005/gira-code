const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { fetchCodeHealth } = require('../out/client.js');
const { buildCsv, CSV_COLUMNS } = require('../out/csv.js');
const { fileContexts, fileContextText } = require('../out/fileContext.js');

const finding = { rule_id: 'COMPLEX_FUNCTION', penalty: 2, value: 18, threshold: 15, function: 'pkg.a.parse', line: 12 };
const valid = {
  scan_id: 'scan-1', status: 'rule_based_not_validated', policy: 'code-health-rules-v1',
  hotspot_policy: 'churn-top20-x-health-below-8-v1', official_risk_score_enabled: false, hotspots: 1,
  files: [{ path: 'pkg/a.py', score: 6, level: 'warning', hotspot: true, churn_top: true, findings: [finding] },
    { path: 'pkg/b.py', score: 10, level: 'healthy', hotspot: false, churn_top: false, findings: [] }],
  unavailable_files: [{ path: 'pkg/c.py', reason: 'SOURCE_NOT_PARSEABLE' }],
};
const PATHS = ['pkg/a.py', 'pkg/b.py', 'pkg/c.py'];
async function call(body, status = 200) {
  const server = http.createServer((request, response) => {
    assert.equal(request.url, '/api/v1/scans/scan-1/code-health');
    response.statusCode = status; response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify(body));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    return await fetchCodeHealth({ endpoint: `http://127.0.0.1:${server.address().port}`, token: 't',
      requestTimeoutMs: 1000, scanTimeoutMs: 1000, pollIntervalMs: 50 }, 'scan-1', PATHS);
  } finally { server.close(); }
}

test('code health is parsed as a rule-based score with hotspots and unavailable files', async () => {
  const out = await call(valid);
  assert.equal(out.files['pkg/a.py'].score, 6);
  assert.equal(out.files['pkg/a.py'].hotspot, true);
  assert.deepEqual(out.files['pkg/a.py'].findings[0], finding);
  assert.equal(out.unavailable['pkg/c.py'], 'SOURCE_NOT_PARSEABLE');
  const noHistory = await call({ ...valid, hotspot_policy: null, hotspots: 0,
    files: valid.files.map(f => ({ ...f, hotspot: null })) });
  assert.equal(noHistory.files['pkg/a.py'].hotspot, null);
});

test('payloads that claim a probability, break the rules or leave files out are rejected', async () => {
  const file = (extra) => ({ ...valid, files: [{ ...valid.files[0], ...extra }, valid.files[1]] });
  for (const bad of [{ ...valid, official_risk_score_enabled: true }, { ...valid, status: 'validated' }, { ...valid, policy: 'other' },
    { ...valid, hotspots: 2 }, { ...valid, unavailable_files: [] }, file({ score: 11 }), file({ score: 0.5 }), file({ level: 'great' }),
    file({ hotspot: null }), file({ findings: [{ ...finding, rule_id: 'MAGIC' }] }), file({ path: 'elsewhere.py' })]) {
    assert.equal(await call(bad), undefined, JSON.stringify(bad).slice(0, 100));
  }
  assert.equal(await call({ error: { code: 'SCAN_NOT_FOUND' } }, 404), undefined);
});

test('CSV v4 carries code health, level, hotspot and a rule-based policy; file context names the hotspot', () => {
  const result = { scan_id: 's', revision: 'HEAD', full_commit_hash: 'a'.repeat(40), warnings: [],
    files: [{ path: 'pkg/a.py', added_lines: 1, deleted_lines: 0, churn: 1, touching_commits: 1, contributor_count: 1, risk_score: null }],
    code_health: { policy: 'code-health-rules-v1', files: { 'pkg/a.py': { score: 6, level: 'warning', hotspot: true } } } };
  const lines = buildCsv(result).slice(1).split('\r\n');
  const cells = line => {  // RFC 4180: the policy cell contains a comma, so it is quoted
    const out = []; let cell = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) { if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') { quoted = false; } else { cell += ch; } }
      else if (ch === '"') { quoted = true; } else if (ch === ',') { out.push(cell); cell = ''; } else { cell += ch; }
    }
    out.push(cell); return out;
  };
  const header = cells(lines[0]), row = cells(lines[1]);
  const col = name => row[header.indexOf(name)];
  assert.deepEqual(header, [...CSV_COLUMNS]);
  assert.equal(col('csv_schema'), 'gira-report-csv-v4');
  assert.equal(col('code_health'), '6');
  assert.equal(col('code_health_level'), 'warning');
  assert.equal(col('hotspot'), 'true');
  assert.equal(col('code_health_policy'), 'code-health-rules-v1 (rule-based, not validated)');
  assert.ok(!header.includes('risk_score'));
  const text = fileContextText(fileContexts({ 'pkg/a.py': { rank: 1, top: true } }, undefined,
    { files: { 'pkg/a.py': { score: 6, level: 'warning', hotspot: true } } }).get('pkg/a.py'));
  assert.equal(text, 'File-level context (ranks the whole file, not this line): HOTSPOT (changes often, low code health) · churn rank #1 (top 20%) · code health 6.0/10 (warning, rule-based)');
});
