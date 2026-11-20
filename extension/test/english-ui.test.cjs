const test = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { explainError, progressMessage, ServiceError } = require('../out/client.js');
const { labelMessage } = require('../out/labels.js');
const { buildAnnotations, staleMessage } = require('../out/annotations.js');
const { renderReport } = require('../out/report.js');

const vietnamese = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

test('the UI is English-only: no language module or setting ships', () => {
  const out = join(__dirname, '..', 'out');
  assert.ok(!readdirSync(out).includes('i18n.js'));
  for (const name of readdirSync(out).filter(n => n.endsWith('.js'))) {
    assert.doesNotMatch(readFileSync(join(out, name), 'utf8'), vietnamese, name);
  }
  const manifest = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
  assert.equal(manifest.contributes.configuration.properties['gira.language'], undefined);
});

test('extension-host messages are English', () => {
  assert.equal(explainError(new ServiceError('SCAN_BUSY')), 'A scan is already running for this repository. Wait for it to finish and try again.');
  assert.equal(labelMessage('REPO_PERMISSION_DENIED'), 'This GitHub account has no push permission on the repository, so it cannot label commits.');
  assert.equal(labelMessage('NEW_CODE'), 'Error NEW_CODE.');
  assert.equal(progressMessage({ scan_id: 's', status: 'running', progress_percent: 40, processed_files: 2, total_files: 5 }),
    'Extracting Git data… 40% (2/5 files)');
  for (const code of ['GITHUB_IMPORT_UNAVAILABLE', 'TOKEN_INVALID', 'REVISION_INVALID', 'WORKER_FAILED', 'SCAN_TIMEOUT', 'CANCELLED',
    'INVALID_RESPONSE', 'INVALID_CONFIG', 'CONNECTION_FAILED', 'HISTORY_LIMIT', 'GIT_READ_FAILED', 'UNKNOWN']) {
    assert.doesNotMatch(explainError(new ServiceError(code)), vietnamese, code);
  }
  for (const code of ['GITHUB_TOKEN_REQUIRED', 'LABELS_INSUFFICIENT', 'HISTORY_INCOMPLETE', 'TOO_FEW_FILES']) {
    assert.doesNotMatch(labelMessage(code), vietnamese, code);
  }
});

test('editor annotations and the fallback report render in English', () => {
  const out = buildAnnotations({ path: 'a.py', churn: 1520, touching_commits: 3, contributor_count: 2, missing_flags: { churn: 'SHALLOW_HISTORY' } },
    [{ file_path: 'a.py', qualified_name: 'f', start_line: 2, end_line: 9, raw_complexity: 12, priority_percentile: 0.95 }],
    { rank: 1, top: true }, 10, 'a'.repeat(40));
  assert.equal(out.file.label, 'GIRA #1/10 · Top 20%, review first · churn 1,520');
  assert.equal(out.functions[0].label, 'GIRA: complexity 12 · top 10% of functions');
  for (const text of [out.file.hover, out.functions[0].hover, staleMessage('b'.repeat(40))]) { assert.doesNotMatch(text, vietnamese); }
  const html = renderReport({ scan_id: 's', revision: 'HEAD', full_commit_hash: 'c'.repeat(40), files: [], warnings: [] }, 'repo', true);
  assert.match(html, /<html lang="en">/);
  assert.doesNotMatch(html, vietnamese);
});
