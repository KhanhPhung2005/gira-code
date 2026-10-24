import * as vscode from 'vscode';
import { join } from 'node:path';
import { scanStub, Scenario } from './stub';
import { renderReport } from './report';

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('GIRA');
  let scanning = false;
  let panel: vscode.WebviewPanel | undefined;
  context.subscriptions.push(output, { dispose: () => panel?.dispose() });
  context.subscriptions.push(vscode.commands.registerCommand('gira.scan', async () => {
    if (scanning) {
      void vscode.window.showInformationMessage('GIRA: Một lượt quét giả lập đang chạy.');
      return;
    }
    scanning = true;
    try {
      const folders = vscode.workspace.workspaceFolders;
      if (!folders?.length) {
        void vscode.window.showWarningMessage('GIRA: Hãy mở một thư mục workspace trước khi chạy Scan.');
        return;
      }
      const folder = folders.length === 1 ? folders[0] : await vscode.window.showWorkspaceFolderPick({
        placeHolder: 'Chọn workspace cho GIRA Scan (giả lập)',
      });
      if (!folder) { return; }
      const scenario = vscode.workspace.getConfiguration('gira', folder.uri).get<Scenario>('stubScenario', 'success');
      if (!['success', 'empty', 'failure'].includes(scenario)) {
        throw new Error('gira.stubScenario phải là success, empty hoặc failure.');
      }
      output.appendLine(`[STUB] Scan: ${folder.name}; scenario=${scenario}. Dữ liệu mẫu, không quét repo thật.`);
      const result = await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: 'GIRA: Scan (giả lập)',
        cancellable: false,
      }, async progress => scanStub(join(context.extensionPath, 'fixtures'), scenario, status => {
        output.appendLine(`[STUB] ${status.status}; progress=${status.progress_percent ?? 'unknown'}`);
        progress.report({
          message: status.status === 'running' ? 'Đang nhận dữ liệu mẫu…' : status.status,
          ...(status.progress_percent === 100 ? { increment: 100 } : {}),
        });
      }));
      if (!panel) {
        panel = vscode.window.createWebviewPanel('gira.scanReport', 'GIRA — Kết quả giả lập', vscode.ViewColumn.One, {
          enableScripts: false,
          localResourceRoots: [],
        });
        panel.onDidDispose(() => { panel = undefined; }, undefined, context.subscriptions);
      }
      panel.webview.html = renderReport(result, folder.name);
      panel.reveal();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      output.appendLine(`[STUB] Failed: ${message}`);
      void vscode.window.showErrorMessage(`GIRA: Quét giả lập thất bại. ${message}`);
    } finally {
      scanning = false;
    }
  }));
}
