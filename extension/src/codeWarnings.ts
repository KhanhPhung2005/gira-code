import * as vscode from 'vscode';
import * as path from 'node:path';
import { ScanResult } from './stub';

type Finding = { rule_id: string; severity: 'error' | 'warning'; start_line: number; end_line: number; message: string };
type Bundle = { content: string; items: Finding[] };
type Access = { endpoint: string; token: string; root?: vscode.Uri };

export function sameSnapshotText(a: string, b: string): boolean {
  return a.replace(/\r\n?/g, '\n') === b.replace(/\r\n?/g, '\n');
}

/**Tất cả các điểm đánh dấu đều được liên kết với bản quét đã ghim; văn bản cục bộ phải khớp chính xác. */
export class CodeWarnings implements vscode.Disposable {
  private report?: ScanResult;
  private access?: Access;
  private generation = 0;
  private stale = new Set<string>();
  private cache = new Map<string, Promise<Bundle>>();
  private snapshots = new Map<string, { path: string; content: string }>();
  private diagnostics = vscode.languages.createDiagnosticCollection('gira');
  private warning = vscode.window.createTextEditorDecorationType({ isWholeLine: true,
    backgroundColor: 'rgba(255, 191, 0, 0.14)', overviewRulerColor: '#d29922' });
  private error = vscode.window.createTextEditorDecorationType({ isWholeLine: true,
    backgroundColor: 'rgba(248, 81, 73, 0.18)', overviewRulerColor: '#f85149' });
  private disposables: vscode.Disposable[] = [];

  constructor() {
    this.disposables.push(vscode.workspace.registerTextDocumentContentProvider('gira-snapshot', {
      provideTextDocumentContent: uri => {
        const source = this.snapshots.get(uri.toString());
        if (!source) { throw new Error('GIRA: Snapshot không còn trong phiên hiện tại. Hãy mở lại từ kết quả quét.'); }
        return source.content;
      },
    }));
    this.disposables.push(vscode.window.onDidChangeVisibleTextEditors(editors => { for (const e of editors) { void this.refresh(e); } }));
    this.disposables.push(vscode.workspace.onDidChangeTextDocument(event => {
      if (!event.contentChanges.length) { return; }
      this.diagnostics.delete(event.document.uri);
      for (const e of vscode.window.visibleTextEditors) {
        if (e.document.uri.toString() === event.document.uri.toString()) {
          this.clear(e); void this.refresh(e);
        }
      }
    }));
    this.disposables.push(vscode.workspace.onDidCloseTextDocument(document => {
      // Các tệp cục bộ đã đóng có thể thay đổi trên ổ đĩa mà không cần sự kiện văn bản-tài liệu.
      this.diagnostics.delete(document.uri);
      this.stale.delete(document.uri.toString());
      for (const editor of vscode.window.visibleTextEditors) {
        if (editor.document === document) { this.clear(editor); }
      }
    }));
    this.disposables.push(vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('gira.complexityWarningThreshold')) {
        this.generation++; this.cache.clear(); this.diagnostics.clear();
        for (const e of vscode.window.visibleTextEditors) { this.clear(e); void this.refresh(e); }
      }
    }));
  }

  setReport(report: ScanResult | undefined, access?: Access): void {
    this.generation++; this.report = report; this.access = access;
    this.cache.clear(); this.stale.clear(); this.snapshots.clear(); this.diagnostics.clear();
    for (const e of vscode.window.visibleTextEditors) { this.clear(e); void this.refresh(e); }
  }

  private clear(editor: vscode.TextEditor): void {
    editor.setDecorations(this.warning, []); editor.setDecorations(this.error, []);
  }

  private async bundle(relative: string): Promise<Bundle> {
    const report = this.report, access = this.access;
    if (!report || !access || !report.files.some(f => f.path === relative)) { throw new Error('GIRA: File không thuộc lượt quét.'); }
    const cached = this.cache.get(relative); if (cached) { return cached; }
    const threshold = vscode.workspace.getConfiguration('gira').get<number>('complexityWarningThreshold', 15);
    if (!Number.isInteger(threshold) || threshold < 1 || threshold > 1000) { throw new Error('GIRA: Ngưỡng complexity phải là số nguyên từ 1 đến 1000.'); }
    const request = (async (): Promise<Bundle> => {
      const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const base = `${access.endpoint}/api/v1/scans/${encodeURIComponent(report.scan_id)}`;
        const options = { headers: { Authorization: `Bearer ${access.token}` }, redirect: 'error' as const, signal: controller.signal };
        const responses = await Promise.all([
          fetch(`${base}/source?path=${encodeURIComponent(relative)}`, options),
          fetch(`${base}/findings?path=${encodeURIComponent(relative)}&complexity_threshold=${threshold}`, options),
        ]);
        if (responses.some(r => !r.ok)) { throw new Error('GIRA: Không tải được cảnh báo. Khởi động lại backend mới hoặc quét lại.'); }
        const [source, findings] = await Promise.all(responses.map(r => r.json())) as Record<string, unknown>[];
        for (const payload of [source, findings]) {
          if (payload.scan_id !== report.scan_id || payload.full_commit_hash !== report.full_commit_hash || payload.path !== relative) {
            throw new Error('GIRA: Cảnh báo không khớp snapshot.');
          }
        }
        if (typeof source.content !== 'string' || source.content.length > 262144 ||
            findings.findings_schema_version !== 'code-findings-v1' || findings.complexity_threshold !== threshold || !Array.isArray(findings.items)) {
          throw new Error('GIRA: Contract cảnh báo không hợp lệ.');
        }
        const lines = source.content.split(/\r\n|\n|\r/).length;
        for (const f of findings.items as Finding[]) {
          if (!f || !['GIRA_SYNTAX_ERROR', 'GIRA_COMPLEX_FUNCTION', 'GIRA_UNREACHABLE_CODE', 'GIRA_NESTED_TEST'].includes(f.rule_id) ||
              f.severity !== (f.rule_id === 'GIRA_SYNTAX_ERROR' ? 'error' : 'warning') ||
              !Number.isSafeInteger(f.start_line) || !Number.isSafeInteger(f.end_line) ||
              f.start_line < 1 || f.end_line < f.start_line || f.end_line > lines ||
              typeof f.message !== 'string' || f.message.length > 5000) { throw new Error('GIRA: Vị trí cảnh báo không hợp lệ.'); }
        }
        return { content: source.content, items: findings.items as Finding[] };
      } finally { clearTimeout(timer); }
    })();
    this.cache.set(relative, request);
    try { return await request; } catch (error) { if (this.cache.get(relative) === request) { this.cache.delete(relative); } throw error; }
  }

  private apply(editor: vscode.TextEditor, bundle: Bundle): void {
    if (editor.document.isClosed) { return; }
    if (!sameSnapshotText(editor.document.getText(), bundle.content)) { this.clear(editor); this.diagnostics.delete(editor.document.uri); return; }
    const markers = bundle.items.map(f => ({ finding: f, range: new vscode.Range(f.start_line - 1, 0,
      f.end_line - 1, editor.document.lineAt(f.end_line - 1).text.length) }));
    for (const severity of ['warning', 'error'] as const) {
      editor.setDecorations(severity === 'warning' ? this.warning : this.error, markers.filter(m => m.finding.severity === severity).map(m => {
        const hover = new vscode.MarkdownString(); hover.appendText(m.finding.message);
        return { range: m.range, hoverMessage: hover };
      }));
    }
    this.diagnostics.set(editor.document.uri, markers.map(m => {
      const d = new vscode.Diagnostic(m.range, m.finding.message,
        m.finding.severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
      d.source = 'GIRA'; d.code = m.finding.rule_id; return d;
    }));
  }

  private async refresh(editor: vscode.TextEditor): Promise<void> {
    const generation = this.generation;
    const snapshot = this.snapshots.get(editor.document.uri.toString());
    let relative = snapshot?.path;
    if (!relative && editor.document.uri.scheme === 'file' && this.access?.root) {
      relative = path.relative(this.access.root.fsPath, editor.document.uri.fsPath).split(path.sep).join('/');
    }
    if (!relative || !this.report?.files.some(f => f.path === relative)) { return; }
    try {
      const bundle = await this.bundle(relative);
      if (generation === this.generation && !editor.document.isClosed) {
        const key = editor.document.uri.toString();
        if (!sameSnapshotText(editor.document.getText(), bundle.content) && !this.stale.has(key)) {
          this.stale.add(key);
          vscode.window.setStatusBarMessage('GIRA: Edited content differs from scanned snapshot; markers hidden. Rescan or open the pinned snapshot.', 6000);
        } else if (sameSnapshotText(editor.document.getText(), bundle.content)) { this.stale.delete(key); }
        this.apply(editor, bundle);
      }
    } catch { /* Việc mở một tập tin sẽ báo lỗi rõ ràng; quá trình làm mới nền diễn ra mà không gây ra lỗi nào. */ }
  }

  async open(relative?: string, line = 1): Promise<void> {
    const report = this.report, generation = this.generation;
    if (!report || !this.access) { void vscode.window.showInformationMessage('GIRA: Chạy Scan thật trước khi xem cảnh báo.'); return; }
    if (!relative) {
      const pick = await vscode.window.showQuickPick(report.files.map(f => ({ label: f.path,
        description: f.function_analysis_status === 'failed' ? 'Phân tích Python thất bại' : `${f.function_count ?? 0} hàm` })), { title: 'GIRA: Chọn file để xem cảnh báo tại snapshot' });
      if (!pick || generation !== this.generation) { return; } relative = pick.label;
    }
    if (!report.files.some(f => f.path === relative)) { return; }
    try {
      const bundle = await this.bundle(relative); if (generation !== this.generation) { return; }
      const uri = vscode.Uri.from({ scheme: 'gira-snapshot', path: `/${report.full_commit_hash}/${relative}`, query: report.scan_id });
      this.snapshots.set(uri.toString(), { path: relative, content: bundle.content });
      const doc = await vscode.workspace.openTextDocument(uri);
      await vscode.languages.setTextDocumentLanguage(doc, 'python');
      if (generation !== this.generation) { return; }
      const target = Math.min(Math.max(Number.isSafeInteger(line) ? line : 1, 1), doc.lineCount) - 1;
      const editor = await vscode.window.showTextDocument(doc, { preview: false, selection: new vscode.Range(target, 0, target, 0) });
      if (generation !== this.generation) { this.clear(editor); return; }
      this.apply(editor, bundle);
      if (!bundle.items.length) { void vscode.window.showInformationMessage('GIRA: Không có cảnh báo theo các rule hiện tại; không có nghĩa file chắc chắn sạch lỗi.'); }
    } catch (error) { void vscode.window.showWarningMessage(error instanceof Error ? error.message : 'GIRA: Không mở được cảnh báo.'); }
  }

  dispose(): void {
    this.generation++; this.report = undefined; this.access = undefined;
    this.cache.clear(); this.snapshots.clear(); this.diagnostics.dispose(); this.warning.dispose(); this.error.dispose();
    for (const d of this.disposables) { d.dispose(); }
  }
}
