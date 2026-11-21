import { ScanResult } from './stub';

function escape(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

export function renderReport(result: ScanResult, workspaceName: string, stub = true, stale?: string): string {
  const analysis = result.function_analysis;
  const functionMessage = !analysis ? '' : analysis.function_analysis_status === 'failed'
    ? 'Unable to analyze functions. Git data is still usable.'
    : analysis.function_analysis_status === 'not_run'
    ? (analysis.reason === 'ALL_FILES_SKIPPED' ? 'No eligible files were analyzed.' : 'Function analysis not run: no Python files in scope.')
    : analysis.function_analysis_status === 'partial' ? 'Function results are partial. See file warnings.'
    : analysis.total_functions === 0 ? 'No functions found in analyzed scope.' : 'Function analysis complete.';
  const functionRows = result.functions !== undefined
    ? result.functions.map(fn => ({ ...fn, path: fn.file_path }))
    : result.files.flatMap(file => (file.functions ?? []).map(fn => ({ ...fn, path: file.path })));
  const sprint2 = result.feature_schema_version === 'file-python-s2-v3' || result.feature_schema_version === 'file-python-s2-v4';
  const metric = (value: number | null | undefined) => value == null ? 'N/A' : Number.isInteger(value) ? String(value) : value.toFixed(4);
  const title = stub ? 'GIRA — Mock Scan Results' : 'GIRA — Git Extraction Results';
  const rows = result.files.map(file => `<tr><td>${escape(file.path)}</td>
    <td>${metric(file.added_lines)}</td><td>${metric(file.deleted_lines)}</td><td>${metric(file.churn)}</td>
    <td>${metric(file.touching_commits)}</td><td>${metric(file.contributor_count)}</td>
    <td>${file.risk_score === null ? 'None' : file.risk_score}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <style>body{font-family:var(--vscode-font-family);padding:24px;color:var(--vscode-editor-foreground);background:var(--vscode-editor-background)}
    .notice{border-left:4px solid var(--vscode-focusBorder);padding:12px;background:var(--vscode-textBlockQuote-background)}
    table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:10px;border-bottom:1px solid var(--vscode-panel-border)}
    .table{overflow:auto}code{overflow-wrap:anywhere}</style></head><body>
    <h1>${title}</h1>
    ${!stub && !stale ? '<p><a href="command:gira.showCodeWarnings">View code warnings in VS Code</a> (opens exact snapshot; hover over highlighted regions or check Problems)</p>' : ''}
    ${stale ? `<p class="notice">${escape(stale)}</p>` : ''}
    <p class="notice">${stub ? 'DEMO / STUB — Sprint 1 mock data, not actual workspace analysis results.' : 'Actual Git data at selected commit; does not include uncommitted changes.'}
    ${sprint2 ? 'Includes Python static analysis. Complexity is a structural metric, not defect probability. ML risk scores not available.' : 'No ML risk score or function-level analysis available.'}</p>
    <p>Selected workspace: <strong>${escape(workspaceName)}</strong></p>
    <p>Revision${stub ? ' (mock)' : ''}: ${escape(result.revision)} · Commit${stub ? ' (mock)' : ''}: <code>${escape(result.full_commit_hash)}</code></p>
    <p>Scan ID: <code>${escape(result.scan_id)}</code></p>
    <p>Total files: ${result.files.length}</p>
    ${sprint2 && result.configuration ? `<p>History: full lineage available at selected commit. Policy: ${escape(result.configuration.history_policy)} / ${escape(result.configuration.function_policy)}</p>` : ''}
    ${result.files.length ? `<div class="table"><table><thead><tr><th>File</th><th>Added</th><th>Deleted</th><th>Churn</th><th>Commits</th><th>Contributors</th><th>Risk Score</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p>No Python files found in results.</p>'}
    ${sprint2 ? `<h2>Snapshot Metrics</h2><p>Relative churn is file-level adapted M1: added lines in Git diff / Python executable lines at snapshot. This is not an exact binary replica of the original paper.</p><div class="table"><table><thead><tr><th>File</th><th>Physical LOC</th><th>Executable LOC</th><th>Adapted M1</th><th>Commits/Day</th><th>File Age (Days)</th><th>Recency (Days)</th></tr></thead><tbody>${result.files.map(f => `<tr><td>${escape(f.path)}</td><td>${metric(f.loc)}</td><td>${metric(f.executable_loc)}</td><td>${metric(f.relative_churn)}</td><td>${metric(f.change_frequency)}</td><td>${metric(f.file_age_days)}</td><td>${metric(f.recency_days)}</td></tr>`).join('')}</tbody></table></div>
      <h2>Python Functions</h2>${analysis ? `<p class="notice">${escape(functionMessage)}</p><p>Analyzed: ${analysis.parsed_files}/${analysis.attempted_files}; syntax errors: ${analysis.syntax_error_files}; other errors: ${analysis.failed_files - analysis.syntax_error_files}; skipped: ${analysis.skipped_files}; functions: ${analysis.total_functions}.</p>` : ''}<div class="table"><table><thead><tr><th>File</th><th>Function</th><th>Lines</th><th>Complexity</th></tr></thead><tbody>${functionRows.map(fn => `<tr><td>${escape(fn.path)}</td><td>${!stub && !stale ? `<a href="command:gira.openReviewedSource?${encodeURIComponent(JSON.stringify([fn.path, fn.start_line]))}">${escape(fn.qualified_name)}</a>` : escape(fn.qualified_name)}</td><td>${fn.start_line}–${fn.end_line}</td><td>${metric(fn.raw_complexity)}</td></tr>`).join('')}</tbody></table></div>
      ${result.files.filter(f => Object.keys(f.missing_flags ?? {}).length).map(f => `<p>${escape(f.path)}: ${escape(Object.entries(f.missing_flags ?? {}).map(([key, reason]) => `${key}: ${reason}`).join('; '))}</p>`).join('')}` : ''}
    ${result.warnings.length ? `<h2>Warnings</h2><ul>${result.warnings.map(warning => `<li>${warning.file_path ? `${escape(warning.file_path)}: ` : ''}${escape(warning.message)}${warning.next_action ? ` — ${escape(warning.next_action)}` : ''}</li>`).join('')}</ul>` : ''}
    </body></html>`;
}
