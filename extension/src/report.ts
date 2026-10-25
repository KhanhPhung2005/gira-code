import { ScanResult } from './stub';

function escape(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

export function renderReport(result: ScanResult, workspaceName: string, stub = true, stale?: string): string {
  const title = stub ? 'GIRA — Kết quả quét giả lập' : 'GIRA — Kết quả trích xuất Git';
  const rows = result.files.map(file => `<tr><td>${escape(file.path)}</td>
    <td>${file.added_lines}</td><td>${file.deleted_lines}</td><td>${file.churn}</td>
    <td>${file.touching_commits}</td><td>${file.contributor_count}</td>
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
    ${stale ? `<p class="notice">${escape(stale)}</p>` : ''}
    <p class="notice">${stub ? 'DEMO / STUB — Dữ liệu mẫu Sprint 1, không phải kết quả phân tích workspace.' : 'Dữ liệu Git thực tại commit đã chọn; không bao gồm thay đổi chưa commit.'}
    Chưa có điểm rủi ro ML hoặc phân tích cấp hàm.</p>
    <p>Workspace đã chọn: <strong>${escape(workspaceName)}</strong></p>
    <p>Revision${stub ? ' mẫu' : ''}: ${escape(result.revision)} · Commit${stub ? ' mẫu' : ''}: <code>${escape(result.full_commit_hash)}</code></p>
    <p>Scan ID: <code>${escape(result.scan_id)}</code></p>
    <p>Số file: ${result.files.length}</p>
    ${result.files.length ? `<div class="table"><table><thead><tr><th>File</th><th>Thêm</th><th>Xóa</th><th>Churn</th><th>Commit</th><th>Contributor</th><th>Risk score</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p>Không có file Python trong kết quả.</p>'}
    ${result.warnings.length ? `<h2>Cảnh báo</h2><ul>${result.warnings.map(warning => `<li>${escape(warning.message)}</li>`).join('')}</ul>` : ''}
    </body></html>`;
}
