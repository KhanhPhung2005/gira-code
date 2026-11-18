const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gitBlobId, snapshotState, relativeScanPath, buildAnnotations, staleMessage } = require('../out/annotations.js');

function gitHashObject(bytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gira-blob-'));
  const file = path.join(dir, 'f.py');
  fs.writeFileSync(file, bytes);
  try { return execFileSync('git', ['hash-object', '--no-filters', file]).toString().trim(); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('blob id equals git hash-object for LF, empty and non-ASCII sources', () => {
  for (const text of ['x = 1\n', '', 'tên = "cà phê"\n', '\ufeffdef f():\n    pass\n']) {
    const bytes = Buffer.from(text, 'utf8');
    assert.equal(gitBlobId(bytes), gitHashObject(bytes));
  }
});

test('snapshot match accepts identical bytes and a CRLF checkout of an LF blob', () => {
  const blob = gitBlobId(Buffer.from('a = 1\nb = 2\n'));
  assert.equal(snapshotState(Buffer.from('a = 1\nb = 2\n'), blob), 'match');
  assert.equal(snapshotState(Buffer.from('a = 1\r\nb = 2\r\n'), blob), 'match');
});

test('edited, unsaved, or unknown snapshots never show annotations', () => {
  const blob = gitBlobId(Buffer.from('a = 1\n'));
  assert.equal(snapshotState(Buffer.from('a = 2\n'), blob), 'stale');
  assert.equal(snapshotState(Buffer.from('a = 1\n'), blob, true), 'stale');
  assert.equal(snapshotState(Buffer.from('a = 1\n'), undefined), 'unknown');
  assert.equal(snapshotState(undefined, blob), 'unknown');
  assert.equal(snapshotState(Buffer.from('a = 1\n'), 'not-a-sha'), 'unknown');
  // A genuinely CRLF blob must not match its LF-normalized edit.
  const crlfBlob = gitBlobId(Buffer.from('a = 1\r\n'));
  assert.equal(snapshotState(Buffer.from('a = 1\n'), crlfBlob), 'stale');
});

test('sha256 repositories are supported', () => {
  const bytes = Buffer.from('x = 1\n');
  assert.equal(snapshotState(bytes, gitBlobId(bytes, 'sha256')), 'match');
});

test('relative paths stay inside the scanned root on POSIX and Windows', () => {
  assert.equal(relativeScanPath('/repo', '/repo/pkg/a.py', path.posix), 'pkg/a.py');
  assert.equal(relativeScanPath('/repo', '/other/a.py', path.posix), undefined);
  assert.equal(relativeScanPath('/repo', '/repo', path.posix), undefined);
  assert.equal(relativeScanPath('D:\\work\\repo', 'd:\\work\\repo\\pkg\\b.py', path.win32), 'pkg/b.py');
  assert.equal(relativeScanPath('D:\\work\\repo', 'E:\\repo\\b.py', path.win32), undefined);
});

test('annotations separate file rank from rule-based function priority', () => {
  const file = { path: 'pkg/a.py', churn: 1520, touching_commits: 34, contributor_count: 7, missing_flags: { recency_days: 'NON_MONOTONIC_FILE_HISTORY' } };
  const functions = [
    { file_path: 'pkg/a.py', qualified_name: 'C.run', start_line: 10, end_line: 40, raw_complexity: 12, priority_percentile: 0.97 },
    { file_path: 'pkg/a.py', qualified_name: 'helper', start_line: 2, end_line: 3, raw_complexity: 1, priority_percentile: 0.3 },
    { file_path: 'pkg/other.py', qualified_name: 'x', start_line: 1, end_line: 1, raw_complexity: 1, priority_percentile: 0.3 },
  ];
  const out = buildAnnotations(file, functions, { rank: 2, top: true }, 41, 'a'.repeat(40));
  assert.equal(out.file.line, 0);
  assert.equal(out.file.emphasis, true);
  assert.match(out.file.label, /#2\/41 · Top 20%/);
  assert.match(out.file.hover, /not a defect probability/);
  assert.match(out.file.hover, /Missing recency_days: NON_MONOTONIC_FILE_HISTORY/);
  assert.deepEqual(out.functions.map(f => [f.line, f.emphasis]), [[1, false], [9, true]]);
  assert.match(out.functions[1].label, /complexity 12 · top 10% of functions/);
  assert.match(out.functions[1].hover, /not an ML prediction/);
  assert.match(out.functions[1].hover, /as complex as or more than 97% of functions in the scan/);
});

test('unranked files and unmeasured functions are labelled honestly', () => {
  const out = buildAnnotations({ path: 'a.py', churn: null, touching_commits: null, contributor_count: null },
    [{ file_path: 'a.py', qualified_name: 'f', start_line: 1, end_line: 1, raw_complexity: null, priority_percentile: null }], undefined, 3, 'b'.repeat(40));
  assert.match(out.file.label, /not ranked · churn —/);
  assert.equal(out.functions[0].label, 'GIRA: complexity not measured');
  assert.match(staleMessage('c'.repeat(40)), /scanned commit cccccccccccc; annotations are hidden/);
});
