import * as vscode from 'vscode';
import {
  AnnotatedFile, AnnotatedFunction, FileAnnotations, FileHealthNote, FilePriority, SnapshotState,
  buildAnnotations, relativeScanPath, snapshotState, staleMessage,
} from './annotations';

export interface AnnotationScan {
  root: vscode.Uri; commit: string; files: AnnotatedFile[]; functions: AnnotatedFunction[];
  priority?: Record<string, FilePriority>;
  /** Code Health per file (code-health-rules-v1), when it was loaded. */
  health?: Record<string, FileHealthNote>;
}

/** Decorations + hovers for Python files of the last local scan (PB16). */
export class AnnotationController implements vscode.Disposable {
  private scan: AnnotationScan | undefined;
  private byPath = new Map<string, AnnotatedFile>();
  private readonly cache = new Map<string, { version: number; state: SnapshotState; annotations?: FileAnnotations }>();
  private readonly disposables: vscode.Disposable[] = [];
  private readonly fileType: vscode.TextEditorDecorationType;
  private readonly topFileType: vscode.TextEditorDecorationType;
  private readonly functionType: vscode.TextEditorDecorationType;
  private readonly topFunctionType: vscode.TextEditorDecorationType;
  private readonly staleType: vscode.TextEditorDecorationType;

  constructor() {
    const after = (color: string, fontStyle = 'italic') =>
      vscode.window.createTextEditorDecorationType({ after: { margin: '0 0 0 2em', color: new vscode.ThemeColor(color), fontStyle } });
    this.fileType = after('editorCodeLens.foreground');
    this.topFileType = after('editorWarning.foreground', 'normal');
    this.functionType = after('editorCodeLens.foreground');
    this.topFunctionType = after('editorWarning.foreground', 'normal');
    this.staleType = after('editorInfo.foreground');
    this.disposables.push(this.fileType, this.topFileType, this.functionType, this.topFunctionType, this.staleType,
      vscode.languages.registerHoverProvider({ scheme: 'file', language: 'python' }, { provideHover: (doc, pos) => this.hover(doc, pos) }),
      vscode.window.onDidChangeVisibleTextEditors(() => this.refreshVisible()),
      vscode.workspace.onDidChangeTextDocument(event => { this.cache.delete(event.document.uri.toString()); this.refreshDocument(event.document); }),
      vscode.workspace.onDidSaveTextDocument(document => { this.cache.delete(document.uri.toString()); this.refreshDocument(document); }),
      vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration('gira.annotations') || event.affectsConfiguration('gira.complexityWarningThreshold')) { this.cache.clear(); this.refreshVisible(); } }));
  }

  private threshold(): number {
    const value = vscode.workspace.getConfiguration('gira').get<number>('complexityWarningThreshold', 15);
    return Number.isInteger(value) && value >= 1 && value <= 1000 ? value : 15;
  }

  private enabled(): boolean { return vscode.workspace.getConfiguration('gira').get<boolean>('annotations.enabled', true); }

  set(scan: AnnotationScan | undefined): void {
    this.scan = scan;
    this.byPath = new Map((scan?.files ?? []).map(file => [file.path, file]));
    this.cache.clear();
    this.refreshVisible();
  }

  /** Rebuild labels (for example after the UI language changes). */
  relabel(): void { this.cache.clear(); this.refreshVisible(); }

  async toggle(): Promise<boolean> {
    const config = vscode.workspace.getConfiguration('gira');
    const next = !this.enabled();
    await config.update('annotations.enabled', next, vscode.ConfigurationTarget.Global);
    this.refreshVisible();
    return next;
  }

  refreshVisible(): void { for (const editor of vscode.window.visibleTextEditors) { void this.render(editor); } }

  private refreshDocument(document: vscode.TextDocument): void {
    for (const editor of vscode.window.visibleTextEditors) {
      if (editor.document.uri.toString() === document.uri.toString()) { void this.render(editor); }
    }
  }

  private fileFor(document: vscode.TextDocument): AnnotatedFile | undefined {
    if (!this.scan || document.uri.scheme !== 'file') { return undefined; }
    const relative = relativeScanPath(this.scan.root.fsPath, document.uri.fsPath);
    return relative ? this.byPath.get(relative) : undefined;
  }

  /** Snapshot check from disk bytes (exact Git blob id); unsaved edits are stale. */
  private async state(document: vscode.TextDocument, file: AnnotatedFile) {
    const key = document.uri.toString();
    const cached = this.cache.get(key);
    if (cached && cached.version === document.version) { return cached; }
    let bytes: Uint8Array | undefined;
    try { bytes = await vscode.workspace.fs.readFile(document.uri); } catch { bytes = undefined; }
    const state = snapshotState(bytes, file.blob_id, document.isDirty);
    const scan = this.scan!;
    const entry = { version: document.version, state,
      annotations: state === 'match' ? buildAnnotations(file, scan.functions, scan.priority?.[file.path], scan.files.length, scan.commit,
        { health: scan.health?.[file.path], threshold: this.threshold() }) : undefined };
    this.cache.set(key, entry);
    return entry;
  }

  private clear(editor: vscode.TextEditor): void {
    for (const type of [this.fileType, this.topFileType, this.functionType, this.topFunctionType, this.staleType]) {
      editor.setDecorations(type, []);
    }
  }

  private async render(editor: vscode.TextEditor): Promise<void> {
    const file = this.enabled() ? this.fileFor(editor.document) : undefined;
    if (!file) { this.clear(editor); return; }
    const scan = this.scan!;
    const entry = await this.state(editor.document, file);
    if (this.scan !== scan) { return; }
    this.clear(editor);
    const at = (line: number, text: string) => {
      const safe = Math.min(Math.max(line, 0), Math.max(editor.document.lineCount - 1, 0));
      const end = editor.document.lineAt(safe).range.end;
      return { range: new vscode.Range(end, end), renderOptions: { after: { contentText: text } } };
    };
    if (entry.state === 'stale') { editor.setDecorations(this.staleType, [at(0, staleMessage(scan.commit))]); return; }
    if (!entry.annotations) { return; }
    const { file: header, functions } = entry.annotations;
    editor.setDecorations(header.emphasis ? this.topFileType : this.fileType, [at(header.line, header.label)]);
    editor.setDecorations(this.functionType, functions.filter(f => !f.emphasis).map(f => at(f.line, f.label)));
    editor.setDecorations(this.topFunctionType, functions.filter(f => f.emphasis).map(f => at(f.line, f.label)));
  }

  private async hover(document: vscode.TextDocument, position: vscode.Position): Promise<vscode.Hover | undefined> {
    const file = this.enabled() ? this.fileFor(document) : undefined;
    if (!file) { return undefined; }
    const entry = await this.state(document, file);
    if (entry.state === 'stale') {
      return position.line === 0 ? new vscode.Hover(new vscode.MarkdownString(staleMessage(this.scan!.commit))) : undefined;
    }
    if (!entry.annotations) { return undefined; }
    const target = entry.annotations.functions.find(f => f.line === position.line && !f.warned)
      ?? (position.line === 0 ? entry.annotations.file : undefined);
    return target ? new vscode.Hover(new vscode.MarkdownString(target.hover)) : undefined;
  }

  dispose(): void { for (const d of this.disposables) { d.dispose(); } this.cache.clear(); }
}
