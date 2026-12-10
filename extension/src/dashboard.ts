import * as vscode from 'vscode';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { fetchCandidates, fetchProbability, labelMessage, putLabel } from './labels';
import { buildCsv, csvFileName, type CsvInput } from './csv';
import { buildRoleCsv, roleCsvFileName, ROLE_TITLES, type CsvRole, type RoleCsvInput } from './roleCsv';

/** Hosts the 0.2 dashboard. API calls and the session token stay in the extension host. */
export class DashboardPanel {
  static current: DashboardPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private lastResult: unknown;
  private scannedRoot: vscode.Uri | undefined;
  private sourceAccess: { endpoint: string; token: string; scanId: string; hash: string; paths: Set<string> } | undefined;

  static show(extensionUri: vscode.Uri): DashboardPanel {
    if (DashboardPanel.current) {
      DashboardPanel.current.panel.reveal();
      return DashboardPanel.current;
    }
    const panel = vscode.window.createWebviewPanel('gira.dashboard', 'GIRA Inspector',
      vscode.ViewColumn.One, {
        enableScripts: true, retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'dist')],
      });
    DashboardPanel.current = new DashboardPanel(panel, extensionUri);
    return DashboardPanel.current;
  }

  private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri) {
    this.panel = panel;
    panel.webview.html = this.html(extensionUri);
    panel.onDidDispose(() => { DashboardPanel.current = undefined; });
    panel.webview.onDidReceiveMessage(async message => {
      if (!message || typeof message.command !== 'string') { return; }
      switch (message.command) {
        case 'ready':
          this.post({ command: 'workspace', path: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '' });
          if (this.lastResult) { this.post({ command: 'result', result: this.lastResult }); }
          void vscode.commands.executeCommand('gira.refreshContext');
          break;
        case 'scan':
          if (typeof message.revision === 'string') {
            await vscode.commands.executeCommand('gira.scan', message.revision);
          }
          break;
        case 'cancel':
          await vscode.commands.executeCommand('gira.cancelScan');
          break;
        case 'setToken':
          await vscode.commands.executeCommand('gira.setSessionToken');
          break;
        case 'codeWarnings':
          await vscode.commands.executeCommand('gira.showCodeWarnings');
          break;
        case 'openFile': {
          const folder = this.scannedRoot;
          const relative = message.path;
          const report = this.lastResult as { files?: Array<{ path: string }>; security?: { secrets?: { items?: Array<{ path: string }> } } } | undefined;
          if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) ||
              relative.includes('\\') || relative.split('/').some((part: string) => part === '..' || part === '.') ||
              !(report?.files?.some(file => file.path === relative) || report?.security?.secrets?.items?.some(item => item.path === relative))) { return; }
          if (!folder) {
            void vscode.window.showInformationMessage('GIRA: Open uses local workspace files. Use Code Warnings for the pinned snapshot.');
            return;
          }
          const uri = vscode.Uri.joinPath(folder, ...relative.split('/'));
          try {
            const document = await vscode.workspace.openTextDocument(uri);
            const line = Number.isSafeInteger(message.line) && message.line > 0 ? message.line - 1 : 0;
            await vscode.window.showTextDocument(document, { selection: new vscode.Range(line, 0, line, 0) });
          } catch { void vscode.window.showWarningMessage(`GIRA: Could not open ${relative}.`); }
          break;
        }
        case 'exportCsv':
          await this.exportCsv(['lead', 'dev', 'qa', 'full'].includes(message.role) ? message.role as CsvRole : undefined);
          break;
        case 'aiSuggestions': {
          const report = this.lastResult as { demo?: boolean; functions?: Array<{ file_path: string; qualified_name: string; start_line: number }> } | undefined;
          const fn = report?.functions?.find(f => f.file_path === message.path && f.qualified_name === message.name && f.start_line === message.line);
          if (fn && !report?.demo) { await vscode.commands.executeCommand('gira.aiSuggestions', fn); }
          break;
        }
        case 'bugfixCandidates': {
          const access = this.sourceAccess;
          if (!access) { this.post({ command: 'labelsError', message: 'Scan a real repository before labeling.' }); return; }
          const result = await fetchCandidates(access);
          this.post(result.ok ? { command: 'bugfixCandidates', scanId: access.scanId, candidates: result.value }
            : { command: 'labelsError', scanId: access.scanId, code: result.error.code, message: result.error.message });
          break;
        }
        case 'labelCommit': {
          const access = this.sourceAccess;
          const label = message.label;
          if (!access || typeof message.commit !== 'string' || !(label === null || label === 'bugfix' || label === 'not_bugfix')) { return; }
          let githubToken: string;
          try {
            // VS Code's built-in GitHub sign-in; the backend uses the token only to verify push permission.
            const session = await vscode.authentication.getSession('github', ['repo'], { createIfNone: true });
            githubToken = session.accessToken;
          } catch {
            this.post({ command: 'labelError', commit: message.commit, message: labelMessage('GITHUB_TOKEN_REQUIRED') });
            return;
          }
          const result = await putLabel(access, message.commit, label, githubToken);
          this.post(result.ok ? { command: 'labelSaved', scanId: access.scanId, ...result.value }
            : { command: 'labelError', commit: message.commit, code: result.error.code, message: result.error.message });
          break;
        }
        case 'defectProbability': {
          const access = this.sourceAccess;
          if (!access) { return; }
          const result = await fetchProbability(access);
          this.post(result.ok ? { command: 'defectProbability', scanId: access.scanId, probability: result.value }
            : { command: 'defectProbabilityError', scanId: access.scanId, code: result.error.code, message: result.error.message,
                details: result.error.details ?? {} });
          break;
        }
        case 'source': {
          const access = this.sourceAccess;
          const relative = message.path;
          if (!access || typeof relative !== 'string' || !access.paths.has(relative)) { return; }
          try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 10000);
            let response: Response;
            try {
              response = await fetch(`${access.endpoint}/api/v1/scans/${access.scanId}/source?path=${encodeURIComponent(relative)}`, {
                headers: { Authorization: `Bearer ${access.token}` }, redirect: 'error', signal: controller.signal,
              });
            } finally { clearTimeout(timeout); }
            const payload: unknown = await response.json();
            if (!response.ok || !payload || typeof payload !== 'object') { throw new Error('SOURCE_UNAVAILABLE'); }
            const source = payload as Record<string, unknown>;
            if (source.scan_id !== access.scanId || source.full_commit_hash !== access.hash ||
                source.path !== relative || typeof source.content !== 'string' || source.content.length > 262144) {
              throw new Error('INVALID_RESPONSE');
            }
            this.post({ command: 'source', scanId: access.scanId, path: relative, content: source.content });
          } catch {
            this.post({ command: 'sourceError', scanId: access.scanId, path: relative, message: 'Could not read the source at the scanned commit. Check the backend or scan again.' });
          }
          break;
        }
      }
    });
  }

  /** PB11: save the last result as CSV via the native Save dialog (outside the repo by default). Asks for the role when not given. */
  async exportCsv(role?: CsvRole): Promise<void> {
    const result = this.lastResult as (RoleCsvInput & { workspace_path?: string }) | undefined;
    if (!result || !Array.isArray(result.files) || typeof result.full_commit_hash !== 'string') {
      this.post({ command: 'exportError', message: 'There is no scan result to export.' });
      return;
    }
    const repository = this.scannedRoot ? path.basename(this.scannedRoot.fsPath)
      : (result.workspace_path ?? '').replace(/\/+$/, '').split('/').pop() ?? 'repo';
    if (!role) {
      const pick = await vscode.window.showQuickPick((Object.keys(ROLE_TITLES) as CsvRole[]).map(key => ({ label: ROLE_TITLES[key], role: key })),
        { title: 'GIRA: Export CSV for…' });
      if (!pick) { this.post({ command: 'exportCancelled' }); return; }
      role = pick.role;
    }
    const chosen = role;
    const target = await vscode.window.showSaveDialog({
      title: `GIRA: Export CSV — ${ROLE_TITLES[chosen]}`, saveLabel: 'Save CSV', filters: { CSV: ['csv'] },
      defaultUri: vscode.Uri.file(path.join(os.homedir(), roleCsvFileName(csvFileName(repository, result.full_commit_hash), chosen))),
    });
    if (!target) { this.post({ command: 'exportCancelled' }); return; }
    try {
      const threshold = vscode.workspace.getConfiguration('gira').get<number>('complexityWarningThreshold', 15);
      const content = chosen === 'full' ? buildCsv(result as CsvInput)
        : buildRoleCsv(result, chosen, { repository, complexityThreshold: Number.isInteger(threshold) ? threshold : 15 });
      await vscode.workspace.fs.writeFile(target, Buffer.from(content, 'utf8'));
      const rows = content.split('\r\n').length - 2;
      this.post({ command: 'exportDone', path: target.fsPath, rows });
      void vscode.window.showInformationMessage(`GIRA: Saved CSV (${rows} rows) to ${target.fsPath}`);
    } catch {
      this.post({ command: 'exportError', message: 'Could not write the CSV file. Choose another folder or check write permission.' });
    }
  }

  post(message: unknown): void { void this.panel.webview.postMessage(message); }
  navigate(tab: string): void { this.panel.reveal(); this.post({ command: 'navigate', tab }); }
  result(result: unknown, root: vscode.Uri | undefined, access?: { endpoint: string; token: string }): void {
    this.scannedRoot = root;
    this.lastResult = result;
    const report = result as { scan_id: string; full_commit_hash: string; files: Array<{ path: string }> };
    this.sourceAccess = access && report?.scan_id && report?.full_commit_hash && Array.isArray(report.files)
      ? { ...access, scanId: report.scan_id, hash: report.full_commit_hash, paths: new Set(report.files.map(file => file.path)) }
      : undefined;
    this.post({ command: 'result', result });
  }

  private html(extensionUri: vscode.Uri): string {
    const root = path.join(extensionUri.fsPath, 'dist');
    const entry = path.join(root, 'extension.html');
    if (!fs.existsSync(entry)) {
      return '<html><body>The GIRA dashboard has not been built. Run npm --prefix frontend run build:extension.</body></html>';
    }
    const webview = this.panel.webview;
    const nonce = Math.random().toString(36).slice(2);
    let html = fs.readFileSync(entry, 'utf8');
    html = html.replace(/(src|href)="(?:\.\/|\/)?assets\/([^"]+)"/g, (_match, attr: string, asset: string) => {
      const uri = webview.asWebviewUri(vscode.Uri.file(path.join(root, 'assets', asset)));
      return `${attr}="${uri}"`;
    });
    html = html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; font-src ${webview.cspSource};">`);
    html = html.replace(/<script type="module"/g, `<script nonce="${nonce}" type="module"`);
    return html;
  }
}
