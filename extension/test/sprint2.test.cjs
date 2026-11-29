const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseSprint2Result } = require('../out/client');
const { renderReport } = require('../out/report');

function report() {
  return {
    result_schema_version: 'git-report-s2-v3', feature_schema_version: 'file-python-s2-v4',
    scan_id: 's', repository_id: 'r', full_commit_hash: 'a'.repeat(40), revision: 'HEAD', warnings: [],
    configuration: { history_scope: 'all', history_policy: 'first-parent-rename50-v1', function_policy: 'python-ast-decisions-v1' },
    files: [{ path: 'sample.py', added_lines: null, deleted_lines: null, churn: null, relative_churn: null,
      touching_commits: null, change_frequency: null, contributor_count: null, file_age_days: null, recency_days: null,
      loc: 2, executable_loc: 2, function_count: 1, max_complexity: 1,
      missing_flags: Object.fromEntries(['added_lines', 'deleted_lines', 'churn', 'relative_churn', 'touching_commits', 'change_frequency', 'contributor_count', 'file_age_days', 'recency_days'].map(k => [k, 'SHALLOW_HISTORY'])),
      functions: [{ file_path: 'sample.py', qualified_name: '<script>alert(1)</script>', start_line: 1, end_line: 2, raw_complexity: 1 }] }],
  };
}

test('Sprint 2 accepts unavailable history and renders function names safely', () => {
  const value = parseSprint2Result(report(), 's', 'r', 'a'.repeat(40));
  const html = renderReport(value, '<workspace>', false);
  assert.match(html, /Not enough data/);
  assert.match(html, /SHALLOW_HISTORY/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /No ML risk score or function-level analysis yet/);
});

test('Sprint 2 rejects missing reasons, invalid metrics and function ranges', () => {
  for (const mutate of [
    value => delete value.files[0].missing_flags.churn,
    value => value.files[0].loc = Infinity,
    value => value.files[0].functions[0].end_line = 0,
    value => value.files[0].functions[0].file_path = 'another.py',
    value => value.files[0].risk_score = 0.4,
    value => value.files[0].risk_score = null,
  ]) {
    const value = report(); mutate(value);
    assert.throws(() => parseSprint2Result(value, 's', 'r', 'a'.repeat(40)), error => error.code === 'INVALID_RESPONSE');
  }
});
