import * as vscode from 'vscode';
import * as path from 'node:path';
import { ScanResult } from './stub';
import { byReviewTier, fileContextText, tierText, type FileContext } from './fileContext';

type Finding = { rule_id: string; severity: 'error' | 'warning'; start_line: number; end_line: number; message: string };
type Bundle = { path: string; content: string; items: Finding[] };
type Access = { endpoint: string; token: string; root?: vscode.Uri };

export function sameSnapshotText(a: string, b: string): boolean {
  return a.replace(/\r\n?/g, '\n') === b.replace(/\r\n?/g, '\n');
}

/** Every marker is tied to the pinned scan; local text must match the snapshot. */
export class CodeWarnings implements vscode.Disposable {
  private report?: ScanResult;
  private access?: Access;
  private generation = 0;
  private stale = new Set<string>();
  private cache = new Map<string, Promise<Bundle>>();
  private snapshots = new Map<string, { path: string; content: string }>();
  // File-level ranking context of the current scan (review tier, churn rank, experimental ML rank).
  private contexts = new Map<string, FileContext>();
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
        if (!source) { throw new Error('GIRA: Snapshot is no longer available in this session. Reopen it from the report.'); }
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
      // Closed local files can change on disk without a text-document event.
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
    this.generation++; this.report = report; this.access = access; this.contexts = new Map();
    this.cache.clear(); this.stale.clear(); this.snapshots.clear(); this.diagnostics.clear();
    for (const e of vscode.window.visibleTextEditors) { this.clear(e); void this.refresh(e); }
  }

  /** Rankings arrive after the scan; they only apply to the scan they were computed for. */
  setRanking(scanId: string, contexts: Map<string, FileContext>): void {
    if (this.report?.scan_id !== scanId) { return; }
    this.contexts = contexts;
    for (const e of vscode.window.visibleTextEditors) { void this.refresh(e); }
  }

  private clear(editor: vscode.TextEditor): void {
    editor.setDecorations(this.warning, []); editor.setDecorations(this.error, []);
  }

  private async bundle(relative: string): Promise<Bundle> {
    const report = this.report, access = this.access;
    if (!report || !access || !report.files.some(f => f.path === relative)) { throw new Error('GIRA: File is not part of this scan.'); }
    const cached = this.cache.get(relative); if (cached) { return cached; }
    const threshold = vscode.workspace.getConfiguration('gira').get<number>('complexityWarningThreshold', 15);
    if (!Number.isInteger(threshold) || threshold < 1 || threshold > 1000) { throw new Error('GIRA: Complexity threshold must be an integer from 1 to 1000.'); }
    const request = (async (): Promise<Bundle> => {
      const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const base = `${access.endpoint}/api/v1/scans/${encodeURIComponent(report.scan_id)}`;
        const options = { headers: { Authorization: `Bearer ${access.token}` }, redirect: 'error' as const, signal: controller.signal };
        const responses = await Promise.all([
          fetch(`${base}/source?path=${encodeURIComponent(relative)}`, options),
          fetch(`${base}/findings?path=${encodeURIComponent(relative)}&complexity_threshold=${threshold}`, options),
        ]);
        if (responses.some(r => !r.ok)) { throw new Error('GIRA: Could not load findings. Restart the updated backend or scan again.'); }
        const [source, findings] = await Promise.all(responses.map(r => r.json())) as Record<string, unknown>[];
        for (const payload of [source, findings]) {
          if (payload.scan_id !== report.scan_id || payload.full_commit_hash !== report.full_commit_hash || payload.path !== relative) {
            throw new Error('GIRA: Findings do not match the snapshot.');
          }
        }
        if (typeof source.content !== 'string' || source.content.length > 262144 ||
            findings.findings_schema_version !== 'code-findings-v1' || findings.complexity_threshold !== threshold || !Array.isArray(findings.items)) {
          throw new Error('GIRA: Invalid findings contract.');
        }
        const lines = source.content.split(/\r\n|\n|\r/).length;
        for (const f of findings.items as Finding[]) {
          if (!f || !['GIRA_SYNTAX_ERROR', 'GIRA_COMPLEX_FUNCTION', 'GIRA_UNREACHABLE_CODE', 'GIRA_NESTED_TEST'].includes(f.rule_id) ||
              f.severity !== (f.rule_id === 'GIRA_SYNTAX_ERROR' ? 'error' : 'warning') ||
              !Number.isSafeInteger(f.start_line) || !Number.isSafeInteger(f.end_line) ||
              f.start_line < 1 || f.end_line < f.start_line || f.end_line > lines ||
              typeof f.message !== 'string' || f.message.length > 5000) { throw new Error('GIRA: Invalid finding location.'); }
        }
        return { path: relative, content: source.content, items: findings.items as Finding[] };
      } finally { clearTimeout(timer); }
    })();
    this.cache.set(relative, request);
    try { return await request; } catch (error) { if (this.cache.get(relative) === request) { this.cache.delete(relative); } throw error; }
  }

  private apply(editor: vscode.TextEditor, bundle: Bundle): void {
    if (editor.document.isClosed) { return; }
    if (!sameSnapshotText(editor.document.getText(), bundle.content)) { this.clear(editor); this.diagnostics.delete(editor.document.uri); return; }
    const context = fileContextText(this.contexts.get(bundle.path));
    const text = (f: Finding) => context ? `${f.message}\n${context}` : f.message;
    const markers = bundle.items.map(f => ({ finding: f, range: new vscode.Range(f.start_line - 1, 0,
      f.end_line - 1, editor.document.lineAt(f.end_line - 1).text.length) }));
    for (const severity of ['warning', 'error'] as const) {
      editor.setDecorations(severity === 'warning' ? this.warning : this.error, markers.filter(m => m.finding.severity === severity).map(m => {
        const hover = new vscode.MarkdownString(); hover.appendText(text(m.finding));
        return { range: m.range, hoverMessage: hover };
      }));
    }
    this.diagnostics.set(editor.document.uri, markers.map(m => {
      const d = new vscode.Diagnostic(m.range, text(m.finding),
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
    } catch { /* Opening a file reports errors; background refresh stays silent. */ }
  }

  async open(relative?: string, line = 1): Promise<void> {
    const report = this.report, generation = this.generation;
    if (!report || !this.access) { void vscode.window.showInformationMessage('GIRA: Run a real scan before reviewing code warnings.'); return; }
    if (!relative) {
      // Review tier 1 first when rankings are known; otherwise the scan order.
      const pick = await vscode.window.showQuickPick(byReviewTier(report.files, this.contexts).map(f => ({ label: f.path,
        description: [tierText(this.contexts.get(f.path)),
          f.function_analysis_status === 'failed' ? 'Python analysis failed' : `${f.function_count ?? 0} functions`].filter(Boolean).join(' · ') })),
        { title: 'GIRA: Select a file to review warnings at the snapshot (Tier 1 = churn + ML agree, file-level)' });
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
      if (!bundle.items.length) { void vscode.window.showInformationMessage('GIRA: No findings under the current rules; this does not prove the file is defect-free.'); }
    } catch (error) { void vscode.window.showWarningMessage(error instanceof Error ? error.message : 'GIRA: Could not open code warnings.'); }
  }

  dispose(): void {
    this.generation++; this.report = undefined; this.access = undefined;
    this.cache.clear(); this.snapshots.clear(); this.diagnostics.dispose(); this.warning.dispose(); this.error.dispose();
    for (const d of this.disposables) { d.dispose(); }
  }
}
