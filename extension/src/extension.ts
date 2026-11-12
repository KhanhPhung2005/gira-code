import * as vscode from 'vscode';
import { join } from 'node:path';
import { scanStub, Scenario, ScanResult } from './stub';
import { renderReport } from './report';
import { scanService, normalizeEndpoint, explainError, ServiceError, progressMessage } from './client';

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('GIRA');
  let scanning = false;
  let active: AbortController | undefined;
  let panel: vscode.WebviewPanel | undefined;
  let previous: { result: ScanResult; name: string; stub: boolean } | undefined;
  context.subscriptions.push(output, { dispose: () => { active?.abort(); panel?.dispose(); } });

  async function sessionToken(endpoint: string, replace = false): Promise<string | undefined> {
    const key = `session:${endpoint}`;
    if (!replace) {
      const stored = await context.secrets.get(key);
      if (stored) { return stored; }
    }
    const token = await vscode.window.showInputBox({
      title: 'GIRA: Session token', password: true, ignoreFocusOut: true,
      prompt: `Nhập GIRA_SESSION_TOKEN của backend ${endpoint}. Token được lưu trong SecretStorage.`,
      validateInput: value => !value.trim() || /[\r\n]/.test(value) ? 'Token không được rỗng hoặc chứa xuống dòng.' : undefined,
    });
    if (token === undefined) { return; }
    await context.secrets.store(key, token.trim());
    return token.trim();
  }
  context.subscriptions.push(vscode.commands.registerCommand('gira.setSessionToken', async () => {
    try {
      const endpoint = normalizeEndpoint(vscode.workspace.getConfiguration('gira').get<string>('serviceUrl', 'http://127.0.0.1:8765'));
      if (await sessionToken(endpoint, true)) { void vscode.window.showInformationMessage('GIRA: Đã lưu session token.'); }
    } catch (error) { void vscode.window.showErrorMessage(`GIRA: ${explainError(error)}`); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('gira.scan', async () => {
    if (scanning) { void vscode.window.showInformationMessage('GIRA: Một lượt quét đang chạy.'); return; }
    scanning = true;
    try {
      const source = await vscode.window.showQuickPick(['Workspace local', 'GitHub URL'], { title: 'GIRA: Chọn nguồn quét' });
      if (!source) { return; }
      let githubUrl: string | undefined;
      if (source === 'GitHub URL') {
        githubUrl = await vscode.window.showInputBox({ title: 'GIRA: Scan GitHub', prompt: 'URL repo public, ví dụ https://github.com/pallets/jinja', ignoreFocusOut: true,
          validateInput: value => /^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+\/?$/.test(value.trim()) ? undefined : 'Nhập URL https://github.com/owner/repo.' });
        if (!githubUrl) { return; }
        githubUrl = githubUrl.trim();
      }
      const folders = vscode.workspace.workspaceFolders;
      if (!githubUrl && !folders?.length) { void vscode.window.showWarningMessage('GIRA: Hãy mở thư mục Git root trước khi chạy Scan.'); return; }
      const folder = githubUrl ? undefined : folders?.length === 1 ? folders[0] : await vscode.window.showWorkspaceFolderPick({ placeHolder: 'Chọn repository cần quét' });
      if (!githubUrl && !folder) { return; }
      const name = githubUrl ? githubUrl.replace('https://github.com/', '') : folder!.name;
      const config = vscode.workspace.getConfiguration('gira', folder?.uri);
      const stub = !githubUrl && config.get<string>('mode', 'service') === 'stub';
      if (!stub && (!vscode.workspace.isTrusted || (folder && folder.uri.scheme !== 'file'))) {
        void vscode.window.showWarningMessage('GIRA: Quét thật cần workspace local đã được tin cậy.'); return;
      }
      const endpoint = stub ? '' : normalizeEndpoint(config.get<string>('serviceUrl', 'http://127.0.0.1:8765'));
      const token = stub ? '' : await sessionToken(endpoint);
      if (token === undefined) { return; }
      active = new AbortController();
      const controller = active;
      const result = await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: stub ? 'GIRA: Scan (giả lập)' : 'GIRA: Scan repository', cancellable: !stub,
      }, async (progress, cancellation) => {
        const listener = cancellation.onCancellationRequested(() => controller.abort());
        if (cancellation.isCancellationRequested) { controller.abort(); }
        let lastPercent = 0;
        let lastMessage = '';
        const update = (message: string, percent?: number | null) => {
          const increment = percent == null ? undefined : Math.max(0, percent - lastPercent);
          if (percent != null) { lastPercent = Math.max(lastPercent, percent); }
          progress.report({ message, ...(increment === undefined ? {} : { increment }) });
          if (message !== lastMessage) { output.appendLine(`[${stub ? 'STUB' : 'SERVICE'}] ${message}`); lastMessage = message; }
        };
        try {
          if (stub) {
            const scenario = config.get<Scenario>('stubScenario', 'success');
            if (!['success', 'empty', 'failure'].includes(scenario)) { throw new ServiceError('INVALID_CONFIG'); }
            return await scanStub(join(context.extensionPath, 'fixtures'), scenario, status => update(progressMessage(status), status.progress_percent));
          }
          return await scanService({ endpoint, token, githubUrl,
            apiVersion: config.get<'v1' | 'v2'>('apiVersion', 'v1'),
            requestTimeoutMs: config.get<number>('requestTimeoutMs', 10000),
            scanTimeoutMs: config.get<number>('scanTimeoutMs', 120000) + (githubUrl ? 100000 : 0), pollIntervalMs: 750,
          }, folder?.uri.fsPath ?? '', config.get<string>('revision', 'HEAD'),
          event => update(event.message, event.status?.progress_percent), controller.signal);
        } finally { listener.dispose(); }
      });
      if (!panel) {
        panel = vscode.window.createWebviewPanel('gira.scanReport', 'GIRA — Báo cáo', vscode.ViewColumn.One, { enableScripts: false, localResourceRoots: [] });
        panel.onDidDispose(() => { panel = undefined; previous = undefined; }, undefined, context.subscriptions);
      }
      previous = { result, name, stub };
      panel.title = stub ? 'GIRA — Kết quả giả lập' : 'GIRA — Kết quả Git';
      panel.webview.html = renderReport(result, name, stub);
      panel.reveal();
    } catch (error) {
      const message = explainError(error);
      output.appendLine(message);
      if (panel && previous) {
        panel.webview.html = renderReport(previous.result, previous.name, previous.stub, 'Lượt quét mới chưa có kết quả. Đây là báo cáo của lượt quét trước.');
      }
      if (error instanceof ServiceError && error.code === 'CANCELLED') { void vscode.window.showInformationMessage(`GIRA: ${message}`); }
      else { void vscode.window.showErrorMessage(`GIRA: ${message}`); }
    } finally { active = undefined; scanning = false; }
  }));
}
