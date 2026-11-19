import { ScanResult } from './stub';

function escape(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

export function renderReport(result: ScanResult, workspaceName: string, stub = true, stale?: string): string {
  const analysis = result.function_analysis;
  const functionMessage = !analysis ? '' : analysis.function_analysis_status === 'failed'
    ? 'Không thể phân tích function. Dữ liệu Git vẫn có thể sử dụng.'
    : analysis.function_analysis_status === 'not_run'
    ? (analysis.reason === 'ALL_FILES_SKIPPED' ? 'Không có file đủ điều kiện được phân tích.' : 'Chưa thực hiện phân tích function: không có file Python trong phạm vi.')
    : analysis.function_analysis_status === 'partial' ? 'Kết quả function chưa đầy đủ. Xem cảnh báo theo file.'
    : analysis.total_functions === 0 ? 'Không tìm thấy function trong phạm vi đã phân tích.' : 'Phân tích function hoàn tất.';
  const functionRows = result.functions !== undefined
    ? result.functions.map(fn => ({ ...fn, path: fn.file_path }))
    : result.files.flatMap(file => (file.functions ?? []).map(fn => ({ ...fn, path: file.path })));
  const sprint2 = result.feature_schema_version === 'file-python-s2-v3';
  const metric = (value: number | null | undefined) => value == null ? 'Không đủ dữ liệu' : Number.isInteger(value) ? String(value) : value.toFixed(4);
  const title = stub ? 'GIRA — Kết quả quét giả lập' : 'GIRA — Kết quả trích xuất Git';
  const rows = result.files.map(file => `<tr><td>${escape(file.path)}</td>
    <td>${metric(file.added_lines)}</td><td>${metric(file.deleted_lines)}</td><td>${metric(file.churn)}</td>
    <td>${metric(file.touching_commits)}</td><td>${metric(file.contributor_count)}</td>
    <td>${file.risk_score === null ? 'Chưa có' : file.risk_score}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <style>body{font-family:var(--vscode-font-family);padding:24px;color:var(--vscode-editor-foreground);background:var(--vscode-editor-background)}
    .notice{border-left:4px solid var(--vscode-focusBorder);padding:12px;background:var(--vscode-textBlockQuote-background)}
    table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:10px;border-bottom:1px solid var(--vscode-panel-border)}
    .table{overflow:auto}code{overflow-wrap:anywhere}</style></head><body>
    <h1>${title}</h1>
    ${!stub && !stale ? '<p><a href="command:gira.showCodeWarnings">Xem cảnh báo code trong VS Code</a> (mở đúng snapshot; rê chuột lên vùng tô màu hoặc xem Problems)</p>' : ''}
    ${stale ? `<p class="notice">${escape(stale)}</p>` : ''}
    <p class="notice">${stub ? 'DEMO / STUB — Dữ liệu mẫu Sprint 1, không phải kết quả phân tích workspace.' : 'Dữ liệu Git thực tại commit đã chọn; không bao gồm thay đổi chưa commit.'}
    ${sprint2 ? 'Có phân tích tĩnh hàm Python. Complexity là chỉ số cấu trúc, không phải xác suất có lỗi. Chưa có điểm rủi ro ML.' : 'Chưa có điểm rủi ro ML hoặc phân tích cấp hàm.'}</p>
    <p>Workspace đã chọn: <strong>${escape(workspaceName)}</strong></p>
    <p>Revision${stub ? ' mẫu' : ''}: ${escape(result.revision)} · Commit${stub ? ' mẫu' : ''}: <code>${escape(result.full_commit_hash)}</code></p>
    <p>Scan ID: <code>${escape(result.scan_id)}</code></p>
    <p>Số file: ${result.files.length}</p>
    ${sprint2 && result.configuration ? `<p>Lịch sử: toàn bộ lineage có tại commit đã chọn. Policy: ${escape(result.configuration.history_policy)} / ${escape(result.configuration.function_policy)}</p>` : ''}
    ${result.files.length ? `<div class="table"><table><thead><tr><th>File</th><th>Thêm</th><th>Xóa</th><th>Churn</th><th>Commit</th><th>Contributor</th><th>Risk score</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p>Không có file Python trong kết quả.</p>'}
    ${sprint2 ? `<h2>Đặc trưng tại snapshot</h2><p>Relative churn là M1 thích ứng theo file: dòng phía thêm trong Git diff / dòng Python có token mã thực thi tại snapshot. Đây không phải bản sao chính xác M1 cấp binary của bài báo.</p><div class="table"><table><thead><tr><th>File</th><th>LOC vật lý</th><th>Executable LOC</th><th>M1 thích ứng</th><th>Commit/ngày</th><th>Tuổi file (ngày)</th><th>Recency (ngày)</th></tr></thead><tbody>${result.files.map(f => `<tr><td>${escape(f.path)}</td><td>${metric(f.loc)}</td><td>${metric(f.executable_loc)}</td><td>${metric(f.relative_churn)}</td><td>${metric(f.change_frequency)}</td><td>${metric(f.file_age_days)}</td><td>${metric(f.recency_days)}</td></tr>`).join('')}</tbody></table></div>
      <h2>Hàm Python</h2>${analysis ? `<p class="notice">${escape(functionMessage)}</p><p>Đã phân tích: ${analysis.parsed_files}/${analysis.attempted_files}; lỗi cú pháp: ${analysis.syntax_error_files}; lỗi khác: ${analysis.failed_files - analysis.syntax_error_files}; bỏ qua: ${analysis.skipped_files}; function: ${analysis.total_functions}.</p>` : ''}<div class="table"><table><thead><tr><th>File</th><th>Hàm</th><th>Dòng</th><th>Complexity</th></tr></thead><tbody>${functionRows.map(fn => `<tr><td>${escape(fn.path)}</td><td>${!stub && !stale ? `<a href="command:gira.openReviewedSource?${encodeURIComponent(JSON.stringify([fn.path, fn.start_line]))}">${escape(fn.qualified_name)}</a>` : escape(fn.qualified_name)}</td><td>${fn.start_line}–${fn.end_line}</td><td>${metric(fn.raw_complexity)}</td></tr>`).join('')}</tbody></table></div>
      ${result.files.filter(f => Object.keys(f.missing_flags ?? {}).length).map(f => `<p>${escape(f.path)}: ${escape(Object.entries(f.missing_flags ?? {}).map(([key, reason]) => `${key}: ${reason}`).join('; '))}</p>`).join('')}` : ''}
    ${result.warnings.length ? `<h2>Cảnh báo</h2><ul>${result.warnings.map(warning => `<li>${warning.file_path ? `${escape(warning.file_path)}: ` : ''}${escape(warning.message)}${warning.next_action ? ` — ${escape(warning.next_action)}` : ''}</li>`).join('')}</ul>` : ''}
    </body></html>`;
}
