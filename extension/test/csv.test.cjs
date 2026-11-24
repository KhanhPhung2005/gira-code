const test = require('node:test');
const assert = require('node:assert/strict');
const { buildCsv, csvCell, csvFileName, CSV_COLUMNS, reviewTier, REVIEW_TIER_POLICY } = require('../out/csv.js');

/** Independent RFC 4180 reader used to prove the export round-trips. */
function parse(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') { quoted = false; }
      else { cell += ch; }
    } else if (ch === '"') { quoted = true; }
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r' && text[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; }
    else { cell += ch; }
  }
  assert.equal(cell, ''); assert.equal(row.length, 0, 'file must end with CRLF');
  return rows;
}

const sha = 'a'.repeat(40);
const result = {
  scan_id: '00000000-0000-4000-8000-000000000001', revision: 'HEAD', full_commit_hash: sha,
  feature_schema_version: 'file-python-s2-v4', result_schema_version: 'git-report-s2-v4', history_complete: true,
  configuration: { history_policy: 'first-parent-rename50-scoped-clock-v2', function_policy: 'python-ast-decisions-v1' },
  files: [
    { path: 'pkg/low.py', added_lines: 1, deleted_lines: 0, churn: 1, touching_commits: 1, contributor_count: 1, loc: 3, risk_score: null, missing_flags: {} },
    { path: 'weird, "name"\nfile.py', added_lines: 90, deleted_lines: 10, churn: 100, touching_commits: 9, contributor_count: 3, loc: 50,
      relative_churn: 1.8, risk_score: null, missing_flags: { recency_days: 'NON_MONOTONIC_FILE_HISTORY', churn_x: '=HYPERLINK("http://x")' } },
  ],
  functions: [
    { file_path: 'pkg/low.py', qualified_name: 'f', start_line: 1, end_line: 2, raw_complexity: 1, priority_percentile: 0.5, eligibility: 'eligible', reason: null },
    { file_path: 'pkg/low.py', qualified_name: 'g', start_line: 3, end_line: 9, raw_complexity: 4, priority_percentile: 1, eligibility: 'eligible', reason: null },
  ],
  warnings: [{ code: 'EXCLUDED_PATH', message: '=cmd|"/c calc"!A1', file_path: 'vendor/x.py', next_action: null }],
  review_priority: {
    'weird, "name"\nfile.py': { rank: 1, top: true, warnings: [] },
    'pkg/low.py': { rank: 2, top: false, warnings: [{ code: 'TIME_FEATURES_MISSING', reason: 'SHALLOW_HISTORY' }] },
  },
};

test('export has BOM, fixed header and the same column count on every row', () => {
  const text = buildCsv(result);
  assert.equal(text.charCodeAt(0), 0xfeff);
  const rows = parse(text.slice(1));
  assert.deepEqual(rows[0], [...CSV_COLUMNS]);
  assert.ok(!CSV_COLUMNS.includes('risk_score'));
  assert.ok(rows.every(r => r.length === CSV_COLUMNS.length));
  // 2 files + 1 file warning + 2 functions + 1 report warning
  assert.equal(rows.length - 1, 6);
});

test('rows carry scan identity, versions and policies; risk_score is not exported', () => {
  const rows = parse(buildCsv(result).slice(1));
  const col = name => CSV_COLUMNS.indexOf(name);
  for (const r of rows.slice(1)) {
    assert.equal(r[col('full_commit_hash')], sha);
    assert.equal(r[col('history_policy')], 'first-parent-rename50-scoped-clock-v2');
    assert.equal(r[col('csv_schema')], 'gira-report-csv-v4');
    assert.equal(r[col('file_priority_policy')], 'within_repo_top20_log_churn_v3');
    assert.equal(r[col('function_priority_policy')], 'function-complexity-percentile-v1');
    assert.equal(r[col('data_source')], 'git');
  }
});

test('file rows follow review rank; awkward paths survive quoting', () => {
  const rows = parse(buildCsv(result).slice(1));
  const col = name => CSV_COLUMNS.indexOf(name);
  const files = rows.filter(r => r[col('record_type')] === 'file');
  assert.deepEqual(files.map(r => r[col('file_path')]), ['weird, "name"\nfile.py', 'pkg/low.py']);
  assert.equal(files[0][col('review_top20')], 'true');
  assert.equal(files[0][col('churn')], '100');
  assert.equal(files[0][col('relative_churn')], '1.8');
  const fns = rows.filter(r => r[col('record_type')] === 'function');
  assert.deepEqual(fns.map(r => [r[col('function_name')], r[col('function_priority_percentile')]]), [['g', '1'], ['f', '0.5']]);
});

test('spreadsheet formulas in any text field are neutralised', () => {
  const rows = parse(buildCsv(result).slice(1));
  const col = name => CSV_COLUMNS.indexOf(name);
  const warning = rows.find(r => r[col('warning_code')] === 'EXCLUDED_PATH');
  assert.equal(warning[col('warning_message')], `'=cmd|"/c calc"!A1`);
  const weird = rows.find(r => r[col('file_path')].startsWith('weird'));
  assert.match(weird[col('missing_flags')], /churn_x='?=HYPERLINK/);
  assert.ok(!rows.flat().some(cell => /^[=+\-@]/.test(cell)));
  for (const value of ['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '\rx']) { assert.equal(csvCell(value)[0] === "'" || csvCell(value)[1] === "'", true); }
  assert.equal(csvCell(-1), '-1');  // real numbers are not text
  assert.equal(csvCell(Number.NaN), '');
});

test('sample data is labelled and file names are safe', () => {
  const rows = parse(buildCsv({ ...result, demo: true, review_priority: undefined }).slice(1));
  assert.equal(rows[1][CSV_COLUMNS.indexOf('data_source')], 'sample');
  assert.equal(rows[1][CSV_COLUMNS.indexOf('file_priority_policy')], '');
  assert.equal(csvFileName('my repo/../x', sha), `gira_my_repo_x_${'a'.repeat(12)}.csv`);
  assert.equal(csvFileName('...', sha), `gira_repo_${'a'.repeat(12)}.csv`);
});

test('experimental ML rank columns are filled only when the ML ranking was loaded', () => {
  const col = name => CSV_COLUMNS.indexOf(name);
  const plain = parse(buildCsv(result).slice(1)).filter(r => r[col('record_type')] === 'file');
  assert.ok(plain.every(r => r[col('ml_rank')] === '' && r[col('ml_ranking_model')] === ''));
  const ml_ranking = { model: 'gira-rank-v6', files: { 'pkg/low.py': { rank: 1, top: true, score: 4.96 },
    'weird, "name"\nfile.py': { rank: 2, top: false, score: 2.5 } } };
  const files = parse(buildCsv({ ...result, ml_ranking }).slice(1)).filter(r => r[col('record_type')] === 'file');
  const low = files.find(r => r[col('file_path')] === 'pkg/low.py');
  assert.deepEqual([low[col('ml_rank')], low[col('ml_top20')], low[col('ml_score')]], ['1', 'true', '4.96']);
  assert.equal(low[col('ml_ranking_model')], 'gira-rank-v6 (experimental)');
  assert.equal(files[0][col('file_path')], 'weird, "name"\nfile.py');  // rows still follow the official churn rank
});

test('review tiers combine churn top 20% and ML top 20%; rows keep the official churn order', () => {
  assert.equal(reviewTier(true, true), 1);
  assert.equal(reviewTier(true, false), 2);
  assert.equal(reviewTier(false, true), 2);
  assert.equal(reviewTier(false, false), 3);
  assert.equal(reviewTier(true, undefined), null);
  assert.equal(reviewTier(undefined, true), null);
  const col = name => CSV_COLUMNS.indexOf(name);
  const withMl = { ...result, ml_ranking: { model: 'rank_v6', files: {
    'weird, "name"\nfile.py': { rank: 2, top: false, score: 1.5 }, 'pkg/low.py': { rank: 1, top: true, score: 2.5 } } } };
  const rows = parse(buildCsv(withMl).slice(1));
  const files = rows.filter(r => r[col('record_type')] === 'file');
  assert.deepEqual(files.map(r => [r[col('file_path')], r[col('review_tier')]]), [['weird, "name"\nfile.py', '2'], ['pkg/low.py', '2']]);
  assert.ok(rows.slice(1).every(r => r[col('review_tier_policy')] === REVIEW_TIER_POLICY));
  const both = { ...withMl, ml_ranking: { model: 'rank_v6', files: { 'weird, "name"\nfile.py': { rank: 1, top: true, score: 3 } } } };
  const tiers = parse(buildCsv(both).slice(1)).filter(r => r[col('record_type')] === 'file').map(r => r[col('review_tier')]);
  assert.deepEqual(tiers, ['1', '']);  // a file the model does not rank has no tier
  const noMl = parse(buildCsv(result).slice(1));
  assert.ok(noMl.slice(1).every(r => r[col('review_tier')] === '' && r[col('review_tier_policy')] === ''));
});
