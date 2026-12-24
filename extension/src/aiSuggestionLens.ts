import * as vscode from 'vscode';
import { randomUUID } from 'crypto';
import { relativeScanPath, snapshotState } from './annotations';
import {
  AI_KEY_SECRET, AiAccess, aiErrorMessage, AiFunction, AiSuggestionError, AiSuggestionResult,
  lowScoringFunctions, lowScoringReasons, proxyUrl, renderAiSuggestions, requestAiSuggestions,
} from './aiSuggestions';

export interface AiScan {
  access: AiAccess; commit: string; functions: AiFunction[];
  /** Local workspace root; undefined for a GitHub URL scan (no CodeLens, the command still works). */
  root?: vscode.Uri; files: { path: string; blob_id?: string }[];
}

const CONSENT_KEY = 'gira.ai.consentToSendSource';
const PROXY_CONSENT_KEY = 'gira.ai.consentToSendSourceViaProxy';
const INSTALL_ID_KEY = 'gira.ai.installId';

/** CodeLens "AI fix suggestions" on low-scoring functions, the command behind it and the result panel. */
export class AiSuggestions implements vscode.Disposable, vscode.CodeLensProvider {
  private scan: AiScan | undefined;
  private panel: vscode.WebviewPanel | undefined;
  private running = false;
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this.changed.event;
  private readonly disposables: vscode.Disposable[] = [this.changed];

  constructor(private readonly secrets: vscode.SecretStorage, private readonly state: vscode.Memento) {
    this.disposables.push(
      vscode.languages.registerCodeLensProvider({ scheme: 'file', language: 'python' }, this),
      vscode.workspace.onDidSaveTextDocument(() => this.changed.fire()),
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration('gira.ai') || event.affectsConfiguration('gira.complexityWarningThreshold')) { this.changed.fire(); }
      }));
  }

  set(scan: AiScan | undefined): void { this.scan = scan; this.changed.fire(); }

  private threshold(): number {
    const value = vscode.workspace.getConfiguration('gira').get<number>('complexityWarningThreshold', 15);
    return Number.isInteger(value) && value >= 1 && value <= 1000 ? value : 15;
  }

  async provideCodeLenses(document: vscode.TextDocument): Promise<vscode.CodeLens[]> {
    const scan = this.scan;
    if (!scan?.root || !vscode.workspace.getConfiguration('gira').get<boolean>('ai.codeLens', true)) { return []; }
    const relative = relativeScanPath(scan.root.fsPath, document.uri.fsPath);
    const file = relative ? scan.files.find(f => f.path === relative) : undefined;
    if (!file) { return []; }
    // Line numbers are only right when the file is the scanned snapshot.
    let bytes: Uint8Array | undefined;
    try { bytes = await vscode.workspace.fs.readFile(document.uri); } catch { bytes = undefined; }
    if (snapshotState(bytes, file.blob_id, document.isDirty) !== 'match') { return []; }
    const threshold = this.threshold();
    return scan.functions.filter(fn => fn.file_path === relative && fn.start_line <= document.lineCount)
      .map(fn => ({ fn, reasons: lowScoringReasons(fn, threshold) })).filter(item => item.reasons.length)
      .map(({ fn, reasons }) => new vscode.CodeLens(new vscode.Range(fn.start_line - 1, 0, fn.start_line - 1, 0), {
        title: '$(sparkle) GIRA AI: suggest fixes', tooltip: `Ask DeepSeek for refactoring suggestions (${reasons.join(', ')})`,
        command: 'gira.aiSuggestions', arguments: [fn],
      }));
  }

  async setKey(): Promise<boolean> {
    const key = await vscode.window.showInputBox({
      title: 'GIRA: DeepSeek API key', password: true, ignoreFocusOut: true,
      prompt: 'Enter your DeepSeek API key. It is kept in VS Code SecretStorage and only sent to the local GIRA backend, which passes it to api.deepseek.com.',
      validateInput: value => !value.trim() || /\s/.test(value.trim()) ? 'The key must not be empty or contain spaces.' : undefined,
    });
    if (key === undefined) { return false; }
    await this.secrets.store(AI_KEY_SECRET, key.trim());
    void vscode.window.showInformationMessage('GIRA: DeepSeek API key saved.');
    return true;
  }

  async clearKey(): Promise<void> {
    await this.secrets.delete(AI_KEY_SECRET);
    void vscode.window.showInformationMessage('GIRA: DeepSeek API key removed from VS Code.');
  }

  private proxy(): string | undefined { return proxyUrl(vscode.workspace.getConfiguration('gira').get<string>('ai.proxyUrl', '')); }

  /** A random id for this VS Code install, used only to count free suggestions per day on the GIRA AI service. */
  private async installId(): Promise<string> {
    let id = this.state.get<string>(INSTALL_ID_KEY);
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) { id = randomUUID(); await this.state.update(INSTALL_ID_KEY, id); }
    return id;
  }

  private async consent(viaProxy: string | undefined): Promise<boolean> {
    const key = viaProxy ? PROXY_CONSENT_KEY : CONSENT_KEY;
    if (this.state.get<boolean>(key)) { return true; }
    const always = 'Send and don\'t ask again', once = 'Send once';
    const where = viaProxy
      ? `the free GIRA AI service (${new URL(viaProxy).host}), which forwards them to DeepSeek (api.deepseek.com) and does not store them,`
      : 'DeepSeek (api.deepseek.com)';
    const choice = await vscode.window.showWarningMessage(
      `GIRA will send the source code of this function and its GIRA scores to ${where} to get refactoring suggestions. Continue?`,
      { modal: true }, once, always);
    if (choice === always) { await this.state.update(key, true); }
    return choice === once || choice === always;
  }

  /** Command `gira.aiSuggestions`: from a CodeLens (with the function) or the palette (pick one). */
  async run(target?: AiFunction): Promise<void> {
    const scan = this.scan;
    if (!scan) { void vscode.window.showInformationMessage('GIRA: Run a real scan first; AI suggestions use the functions of the last scan.'); return; }
    if (this.running) { void vscode.window.showInformationMessage('GIRA: AI suggestions are already being generated.'); return; }
    const threshold = this.threshold();
    let fn = target && scan.functions.find(f => f.file_path === target.file_path && f.qualified_name === target.qualified_name && f.start_line === target.start_line);
    if (!fn) {
      const candidates = lowScoringFunctions(scan.functions, threshold);
      if (!candidates.length) { void vscode.window.showInformationMessage('GIRA: No function in the last scan is rated poorly under the current complexity threshold.'); return; }
      const pick = await vscode.window.showQuickPick(candidates.map(f => ({ label: f.qualified_name,
        description: `${f.file_path}:${f.start_line}`, detail: lowScoringReasons(f, threshold).join(' · '), fn: f })),
      { title: 'GIRA: Choose a function for AI fix suggestions', matchOnDescription: true });
      if (!pick || this.scan !== scan) { return; }
      fn = pick.fn;
    }
    const ownKey = await this.secrets.get(AI_KEY_SECRET);
    const proxy = ownKey ? undefined : this.proxy();
    if (!await this.consent(proxy)) { return; }
    const installId = proxy ? await this.installId() : undefined;
    const chosen = fn;
    this.running = true;
    try {
      let result: AiSuggestionResult | undefined;
      for (let attempt = 0; attempt < 2 && !result; attempt++) {
        const apiKey = attempt === 0 ? ownKey : await this.secrets.get(AI_KEY_SECRET);
        try {
          result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, cancellable: true,
            title: `GIRA: Asking DeepSeek about ${chosen.qualified_name}…` }, (_progress, cancellation) => {
            const controller = new AbortController();
            cancellation.onCancellationRequested(() => controller.abort());
            return requestAiSuggestions(scan.access, chosen, { apiKey, proxyUrl: apiKey ? undefined : proxy, installId,
              complexityThreshold: threshold, signal: controller.signal,
              timeoutMs: vscode.workspace.getConfiguration('gira').get<number>('ai.requestTimeoutMs', 120000) });
          });
        } catch (error) {
          if (error instanceof AiSuggestionError && error.code === 'CANCELLED') { return; }
          if (error instanceof AiSuggestionError && ['AI_KEY_MISSING', 'AI_AUTH_FAILED', 'AI_KEY_INVALID', 'AI_QUOTA_EXCEEDED',
            'AI_SERVICE_BUSY', 'AI_PROXY_UNAVAILABLE'].includes(error.code) && attempt === 0) {
            const message = error.code === 'AI_KEY_MISSING' && !proxy ? aiErrorMessage('AI_KEY_MISSING_NO_PROXY') : error.message;
            const choice = await vscode.window.showErrorMessage(`GIRA: ${message}`, 'Set API Key');
            if (choice && await this.setKey()) { continue; }
            return;
          }
          throw error;
        }
      }
      if (result) { this.show(result); }
    } catch (error) {
      void vscode.window.showErrorMessage(`GIRA: ${error instanceof Error ? error.message : 'AI suggestions failed.'}`);
    } finally { this.running = false; }
  }

  private show(result: AiSuggestionResult): void {
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel('gira.aiSuggestions', 'GIRA — AI suggestions', vscode.ViewColumn.Beside,
        { enableScripts: false, enableCommandUris: ['gira.openReviewedSource'], localResourceRoots: [] });
      this.panel.onDidDispose(() => { this.panel = undefined; });
    }
    this.panel.title = `GIRA AI — ${result.qualified_name.split('.').pop() ?? result.qualified_name}`;
    this.panel.webview.html = renderAiSuggestions(result, this.panel.webview.cspSource);
    this.panel.reveal(vscode.ViewColumn.Beside, true);
  }

  dispose(): void { this.panel?.dispose(); for (const d of this.disposables) { d.dispose(); } }
}
