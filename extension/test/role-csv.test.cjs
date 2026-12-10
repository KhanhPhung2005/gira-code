const test = require('node:test');
const assert = require('node:assert/strict');
const { buildRoleCsv, mainConcern, roleCsvFileName, ROLE_CSV_SCHEMA } = require('../out/roleCsv.js');
const { findingHint, hintMarkdown, hintText } = require('../out/hints.js');

/** Minimal RFC 4180 reader (quoted cells may hold commas and line breaks). */
function parse(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') { quoted = false; } else { cell += ch; } }
    else if (ch === '"') { quoted = true; } else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r' && text[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; } else { cell += ch; }
  }
  return rows;
}
/** The tables of a role CSV: blocks separated by an empty line, after the header block. */
function tables(text) {
  const rows = parse(text.slice(1));
  const blocks = [[]];
  for (const r of rows) { if (r.length === 1 && r[0] === '') { blocks.push([]); } else { blocks[blocks.length - 1].push(r); } }
  return blocks;
}

const sha = 'b'.repeat(40);
const result = {
  scan_id: 's', revision: 'HEAD', full_commit_hash: sha, history_complete: true,
  files: [
    { path: 'app/quiet.py', added_lines: 1, deleted_lines: 0, churn: 1, touching_commits: 1, contributor_count: 1, recency_days: 400 },
    { path: 'app/busy.py', added_lines: 90, deleted_lines: 10, churn: 100, touching_commits: 9, contributor_count: 3, recency_days: 2 },
  ],
  functions: [
    { file_path: 'app/busy.py', qualified_name: 'Sync.run', start_line: 10, end_line: 80, raw_complexity: 31, priority_percentile: 1 },
    { file_path: 'app/busy.py', qualified_name: 'helper', start_line: 82, end_line: 85, raw_complexity: 2, priority_percentile: 0.4 },
    { file_path: 'app/quiet.py', qualified_name: '=cmd()', start_line: 1, end_line: 3, raw_complexity: 16, priority_percentile: 0.9 },
  ],
  warnings: [],
  review_priority: { 'app/busy.py': { rank: 1, top: true }, 'app/quiet.py': { rank: 2, top: false } },
  ml_ranking: { model: 'rank_v6', files: { 'app/busy.py': { rank: 1, top: true, score: 1 }, 'app/quiet.py': { rank: 2, top: false, score: 0 } } },
  code_health: { policy: 'code-health-rules-v1', files: { 'app/busy.py': { score: 3.5, level: 'alert', hotspot: true }, 'app/quiet.py': { score: 9, level: 'healthy', hotspot: false } } },
  security: {
    items: [{ path: 'app/busy.py', line: 12, rule_id: 'B602', rule_name: 'subprocess_popen_with_shell_equals_true', severity: 'high', message: 'shell=True', test_file: false },
      { path: 'tests/t.py', line: 1, rule_id: 'B101', rule_name: 'assert_used', severity: 'low', message: 'assert', test_file: true }],
    secrets: { items: [{ path: 'app/busy.py', line: 3, label: 'OpenAI API key', severity: 'high', test_file: false }] },
  },
};
const options = { repository: 'demo', complexityThreshold: 15 };

test('every role CSV starts with a readable header block and a BOM', () => {
  for (const role of ['lead', 'dev', 'qa']) {
    const text = buildRoleCsv(result, role, options);
    assert.equal(text.charCodeAt(0), 0xfeff);
    const [head] = tables(text);
    assert.deepEqual(head.map(r => r[0]), ['GIRA report', 'Repository', 'Commit', 'Revision', 'Data', 'How to read', 'Format']);
    assert.equal(head[2][1], sha); assert.equal(head[4][1], 'Real Git scan'); assert.equal(head[6][1], ROLE_CSV_SCHEMA);
    assert.ok(!text.includes('risk_score') && !text.includes('feature_schema_version'));
  }
});

test('lead CSV: one row per file in review order with the main concern in words', () => {
  const [, table] = tables(buildRoleCsv(result, 'lead', options));
  assert.deepEqual(table[0].slice(0, 4), ['Priority #', 'File', 'Review first', 'Review tier']);
  assert.deepEqual(table.slice(1).map(r => r[1]), ['app/busy.py', 'app/quiet.py']);
  const busy = Object.fromEntries(table[0].map((h, i) => [h, table[1][i]]));
  assert.equal(busy['Review first'], 'Yes'); assert.equal(busy['Review tier'], 'Tier 1'); assert.equal(busy.Hotspot, 'Yes');
  assert.equal(busy['Security warnings'], '1'); assert.equal(busy['Leaked secrets'], '1');
  assert.equal(busy['Main concern'], '1 leaked secret; Hotspot: changes often and hard to maintain; 1 security warning');
  assert.equal(table[2][table[0].indexOf('Main concern')], '');
});

test('dev CSV: functions most complex first, then the problems to fix', () => {
  const [, functions, problems] = tables(buildRoleCsv(result, 'dev', options));
  assert.deepEqual(functions.slice(1).map(r => [r[0], r[5], r[7]]), [['Sync.run', '31', 'Yes'], ["'=cmd()", '16', 'Yes'], ['helper', '2', 'No']]);
  assert.equal(functions[1][6], 'Top 1%');
  assert.deepEqual(problems[0], ['Severity', 'Problem type', 'File', 'Line', 'Description', 'What to do']);
  assert.deepEqual(problems.slice(1).map(r => r[1]), ['Leaked secret', 'Bandit B602 subprocess_popen_with_shell_equals_true']);  // low and test files left out
});

test('qa CSV: files to test first, then functions with their minimum test cases', () => {
  const [, files, functions] = tables(buildRoleCsv(result, 'qa', options));
  const busy = Object.fromEntries(files[0].map((h, i) => [h, files[1][i]]));
  assert.equal(busy['Test first'], 'Yes'); assert.equal(busy['Last changed (days ago)'], '2');
  assert.equal(busy['Most complex function'], 'Sync.run'); assert.equal(busy['Its complexity'], '31');
  assert.deepEqual(functions.slice(1).map(r => [r[0], r[5]]), [['Sync.run', '31'], ["'=cmd()", '16']]);  // only complex or top 10%
});

test('file names and the concern text', () => {
  assert.equal(roleCsvFileName('gira_demo_bbbbbbbbbbbb.csv', 'qa'), 'gira_demo_bbbbbbbbbbbb_qa.csv');
  assert.equal(roleCsvFileName('gira_demo_bbbbbbbbbbbb.csv', 'full'), 'gira_demo_bbbbbbbbbbbb.csv');
  assert.equal(mainConcern({ secrets: 0, issues: 0, hotspot: false, level: 'healthy', top: true }), 'Changes often (top 20% churn)');
});

test('editor hints are a short title with bullets', () => {
  const complex = findingHint({ rule_id: 'GIRA_COMPLEX_FUNCTION', message: 'GoogleSheetsManager.resolve_member_names: complexity 31 >= 15. Prioritize review and tests; this does not confirm a defect.' },
    15, { changesOften: true, health: 1, healthLevel: 'alert', hotspot: true });
  assert.equal(hintText(complex), 'Complex function: 31 (limit 15)\n• Hard to read and test. Review it and write tests first.\n• This does not mean it has a bug.\n• File: changes often and has low code health (1.0/10).');
  assert.equal(hintMarkdown(complex).split('\n')[0], '**Complex function: 31 (limit 15)**');
  assert.equal(hintText(findingHint({ rule_id: 'GIRA_COMPLEX_FUNCTION', message: 'x', complexity: 20, threshold: 15 }, 15)),
    'Complex function: 20 (limit 15)\n• Hard to read and test. Review it and write tests first.\n• This does not mean it has a bug.');
  const unreachable = findingHint({ rule_id: 'GIRA_UNREACHABLE_CODE', message: 'Code cannot run after unconditional return at line 4. Review the early exit and intended logic.' }, 15);
  assert.equal(hintText(unreachable), 'Unreachable code\n• Code cannot run after unconditional return at line 4.\n• Check the early return or raise above it.');
  assert.equal(hintMarkdown({ title: 'a_b', bullets: ['use `x` <y>'] }), '**a\\_b**\n\n- use \\`x\\` \\<y\\>');
});
