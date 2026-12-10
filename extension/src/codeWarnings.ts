import * as vscode from 'vscode';
import * as path from 'node:path';
import { ScanResult } from './stub';
import { byReviewTier, tierText, type FileContext } from './fileContext';
import { findingHint, hintText, type Hint } from './hints';
import { type SecretItem, type SecurityItem, type SecurityLevel } from './client';
import { secretText, securityText, visibleSecrets, visibleSecurity } from './security';

type Finding = { rule_id: string; severity: 'error' | 'warning'; start_line: number; end_line: number; message: string; complexity?: number; threshold?: number };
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
  // Bandit security warnings of the current scan, by file (advisory).
  private security = new Map<string, SecurityItem[]>();
  private diagnostics = vscode.languages.createDiagnosticCollection('gira');
  // Leaked secrets can be in any file (.env, YAML...), so they point at workspace files, not at the Python snapshot.
  private secrets: SecretItem[] = [];
  private secretDiagnostics = vscode.languages.createDiagnosticCollection('gira-secrets');
  private warning = vscode.window.createTextEditorDecorationType({ isWholeLine: true,
    backgroundColor: 'rgba(255, 191, 0, 0.14)', overviewRulerColor: '#d29922' });
  private error = vscode.window.createTextEditorDecorationType({ isWholeLine: true,
    backgroundColor: 'rgba(248, 81, 73, 0.18)', overviewRulerColor: '#f85149' });
  private secure = vscode.window.createTextEditorDecorationType({ isWholeLine: true,
    backgroundColor: 'rgba(163, 113, 247, 0.16)', overviewRulerColor: '#a371f7' });
  // Body of a complex function: a faint tint and a thin left bar, so its extent shows without hiding the code.
  private body = vscode.window.createTextEditorDecorationType({ isWholeLine: true,
    backgroundColor: 'rgba(255, 191, 0, 0.05)', borderColor: 'rgba(210, 153, 34, 0.55)', borderStyle: 'solid', borderWidth: '0 0 0 2px' });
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
      if (event.affectsConfiguration('gira.security') || event.affectsConfiguration('gira.highlightComplexFunctionBody')) {
        this.showSecrets();
        for (const e of vscode.window.visibleTextEditors) { void this.refresh(e); }
      }
      if (event.affectsConfiguration('gira.complexityWarningThreshold')) {
        this.generation++; this.cache.clear(); this.diagnostics.clear();
        for (const e of vscode.window.visibleTextEditors) { this.clear(e); void this.refresh(e); }
      }
    }));
  }

  setReport(report: ScanResult | undefined, access?: Access): void {
    this.generation++; this.report = report; this.access = access; this.contexts = new Map(); this.security = new Map();
    this.secrets = []; this.secretDiagnostics.clear();
    this.cache.clear(); this.stale.clear(); this.snapshots.clear(); this.diagnostics.clear();
    for (const e of vscode.window.visibleTextEditors) { this.clear(e); void this.refresh(e); }
  }

  /** Rankings arrive after the scan; they only apply to the scan they were computed for. */
  setRanking(scanId: string, contexts: Map<string, FileContext>): void {
    if (this.report?.scan_id !== scanId) { return; }
    this.contexts = contexts;
    for (const e of vscode.window.visibleTextEditors) { void this.refresh(e); }
  }

  /** Security warnings arrive after the scan; they only apply to the scan they were computed for. */
  setSecurity(scanId: string, items: SecurityItem[], secrets: SecretItem[] = []): void {
    if (this.report?.scan_id !== scanId) { return; }
    this.security = new Map();
    for (const item of items) { this.security.set(item.path, [...(this.security.get(item.path) ?? []), item]); }
    this.secrets = secrets; this.showSecrets();
    for (const e of vscode.window.visibleTextEditors) { void this.refresh(e); }
  }

  /** Problems entries for leaked secrets in the local workspace (a GitHub URL scan has no local files). */
  private showSecrets(): void {
    this.secretDiagnostics.clear();
    const root = this.access?.root;
    if (!root || !vscode.workspace.getConfiguration('gira').get<boolean>('security.enabled', true)) { return; }
    const byFile = new Map<string, vscode.Diagnostic[]>();
    for (const item of visibleSecrets(this.secrets, vscode.workspace.getConfiguration('gira').get<boolean>('security.includeTestFiles', false))) {
      const d = new vscode.Diagnostic(new vscode.Range(item.line - 1, 0, item.line - 1, Number.MAX_SAFE_INTEGER), secretText(item),
        item.severity === 'high' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
      d.source = 'GIRA secrets'; d.code = item.kind;
      byFile.set(item.path, [...(byFile.get(item.path) ?? []), d]);
    }
    for (const [relative, list] of byFile) { this.secretDiagnostics.set(vscode.Uri.joinPath(root, ...relative.split('/')), list); }
  }

  private clear(editor: vscode.TextEditor): void {
    editor.setDecorations(this.warning, []); editor.setDecorations(this.error, []); editor.setDecorations(this.secure, []); editor.setDecorations(this.body, []);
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
    const context = this.contexts.get(bundle.path);
    const facts = context ? { changesOften: context.churnTop, health: context.health, healthLevel: context.healthLevel, hotspot: context.hotspot } : undefined;
    const threshold = vscode.workspace.getConfiguration('gira').get<number>('complexityWarningThreshold', 15);
    const hint = (f: Finding): Hint => findingHint(f, threshold, facts);
    const text = (f: Finding) => hintText(hint(f));
    // A complex function gets its warning (squiggle, colour, hint) on the def line only; the body gets the faint tint.
    const markers = bundle.items.map(f => {
      const end = f.rule_id === 'GIRA_COMPLEX_FUNCTION' ? f.start_line : f.end_line;
      return { finding: f, range: new vscode.Range(f.start_line - 1, 0, end - 1, editor.document.lineAt(end - 1).text.length) };
    });
    // Colour only: the Problems diagnostic on the same range already shows the hint when hovered, so a decoration
    // hover would repeat it.
    for (const severity of ['warning', 'error'] as const) {
      editor.setDecorations(severity === 'warning' ? this.warning : this.error,
        markers.filter(m => m.finding.severity === severity).map(m => ({ range: m.range })));
    }
    const tintBody = vscode.workspace.getConfiguration('gira').get<boolean>('highlightComplexFunctionBody', true);
    editor.setDecorations(this.body, !tintBody ? [] : markers.filter(m => m.finding.rule_id === 'GIRA_COMPLEX_FUNCTION' && m.finding.end_line > m.finding.start_line
      && m.finding.end_line <= editor.document.lineCount).map(m => ({ range: new vscode.Range(m.finding.start_line, 0, m.finding.end_line - 1, 0) })));
    const settings = vscode.workspace.getConfiguration('gira');
    const lineCount = editor.document.lineCount;
    const security = visibleSecurity(this.security.get(bundle.path) ?? [], settings.get<SecurityLevel>('security.editorMinSeverity', 'medium'),
      settings.get<boolean>('security.includeTestFiles', false)).filter(i => i.end_line <= lineCount).map(i => ({ item: i,
      range: new vscode.Range(i.line - 1, 0, i.end_line - 1, editor.document.lineAt(i.end_line - 1).text.length) }));
    // The security diagnostic carries the text and the link to the Bandit rule.
    editor.setDecorations(this.secure, security.map(s => ({ range: s.range })));
    this.diagnostics.set(editor.document.uri, [...markers.map(m => {
      const d = new vscode.Diagnostic(m.range, text(m.finding),
        m.finding.severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
      d.source = 'GIRA'; d.code = m.finding.rule_id; return d;
    }), ...security.map(s => {
      const d = new vscode.Diagnostic(s.range, securityText(s.item),
        s.item.severity === 'high' ? vscode.DiagnosticSeverity.Error : s.item.severity === 'medium' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information);
      d.source = 'GIRA security';
      d.code = s.item.more_info ? { value: s.item.rule_id, target: vscode.Uri.parse(s.item.more_info) } : s.item.rule_id;
      return d;
    })]);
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
    this.cache.clear(); this.snapshots.clear(); this.diagnostics.dispose(); this.secretDiagnostics.dispose(); this.warning.dispose(); this.error.dispose(); this.secure.dispose(); this.body.dispose();
    for (const d of this.disposables) { d.dispose(); }
  }
}
