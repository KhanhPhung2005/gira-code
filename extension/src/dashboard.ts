import * as vscode from 'vscode';
import * as fs from 'node:fs';
import * as path from 'node:path';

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
        case 'scan': {
          const payload = message as { command: string; revision?: string; githubUrl?: string };
          await vscode.commands.executeCommand('gira.scan', {
            revision: typeof payload.revision === 'string' ? payload.revision : 'HEAD',
            githubUrl: typeof payload.githubUrl === 'string' && payload.githubUrl.trim() ? payload.githubUrl.trim() : undefined,
            fromDashboard: true,
          });
          break;
        }
        case 'cancel':
          await vscode.commands.executeCommand('gira.cancelScan');
          break;
        case 'setToken':
          await vscode.commands.executeCommand('gira.setSessionToken');
          break;
        case 'openFile': {
          const folder = this.scannedRoot;
          const relative = message.path;
          if (!folder || typeof relative !== 'string' || !relative || path.isAbsolute(relative) ||
              relative.includes('\\') || relative.split('/').some((part: string) => part === '..' || part === '.')) { return; }
          const uri = vscode.Uri.joinPath(folder, ...relative.split('/'));
          try {
            const document = await vscode.workspace.openTextDocument(uri);
            const line = Number.isSafeInteger(message.line) && message.line > 0 ? message.line - 1 : 0;
            await vscode.window.showTextDocument(document, { selection: new vscode.Range(line, 0, line, 0) });
          } catch { void vscode.window.showWarningMessage(`GIRA: Không mở được ${relative}.`); }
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
            this.post({ command: 'sourceError', scanId: access.scanId, path: relative, message: 'Không đọc được mã nguồn tại commit đã quét. Kiểm tra backend hoặc quét lại.' });
          }
          break;
        }
      }
    });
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
      return '<html><body>GIRA dashboard chưa được build. Chạy npm --prefix frontend run build:extension.</body></html>';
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
