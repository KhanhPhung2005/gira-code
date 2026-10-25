/**
 * GIRA VS Code Extension Entry Point
 * Implements FR-14, FR-16, FR-17 for Sprint 1
 * Connects VS Code UI to Python Backend (127.0.0.1:8765)
 */

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

let backendProcess: any = null;

export function activate(context: vscode.ExtensionContext) {
  console.log('GIRA Defect Intelligence extension is active.');

  // Register command to open Webview Report
  const openReportCommand = vscode.commands.registerCommand('gira.showReport', () => {
    GiraReportPanel.createOrShow(context.extensionUri);
  });

  // Register command to trigger Scan
  const scanCommand = vscode.commands.registerCommand('gira.scan', async () => {
    vscode.window.showInformationMessage('GIRA: Starting analysis scan on current workspace...');
    GiraReportPanel.createOrShow(context.extensionUri);
    if (GiraReportPanel.currentPanel) {
      GiraReportPanel.currentPanel.postMessage({ command: 'triggerScan' });
    }
  });

  context.subscriptions.push(openReportCommand, scanCommand);
}

export function deactivate() {
  if (backendProcess) {
    try {
      backendProcess.kill();
    } catch (e) {
      // ignore
    }
  }
}

/**
 * Manages the Webview Panel
 */
class GiraReportPanel {
  public static currentPanel: GiraReportPanel | undefined;
  public static readonly viewType = 'giraReport';

  private readonly _panel: vscode.WebviewPanel;
  private readonly _extensionUri: vscode.Uri;
  private _disposables: vscode.Disposable[] = [];

  public static createOrShow(extensionUri: vscode.Uri) {
    const column = vscode.window.activeTextEditor
      ? vscode.window.activeTextEditor.viewColumn
      : undefined;

    if (GiraReportPanel.currentPanel) {
      GiraReportPanel.currentPanel._panel.reveal(column);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      GiraReportPanel.viewType,
      'GIRA — Defect Intelligence Report',
      column || vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'dist')]
      }
    );

    GiraReportPanel.currentPanel = new GiraReportPanel(panel, extensionUri);
  }

  private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri) {
    this._panel = panel;
    this._extensionUri = extensionUri;

    this._update();

    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

    this._panel.webview.onDidReceiveMessage(
      message => {
        switch (message.command) {
          case 'alert':
            vscode.window.showInformationMessage(message.text);
            return;
          case 'openFile':
            if (message.path) {
              const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
              if (workspaceFolder) {
                const targetUri = vscode.Uri.joinPath(workspaceFolder.uri, message.path);
                vscode.workspace.openTextDocument(targetUri).then(doc => {
                  vscode.window.showTextDocument(doc, {
                    selection: message.line ? new vscode.Range(message.line - 1, 0, message.line - 1, 0) : undefined
                  });
                });
              }
            }
            return;
        }
      },
      null,
      this._disposables
    );
  }

  public postMessage(message: any) {
    this._panel.webview.postMessage(message);
  }

  public dispose() {
    GiraReportPanel.currentPanel = undefined;
    this._panel.dispose();
    while (this._disposables.length) {
      const x = this._disposables.pop();
      if (x) {
        x.dispose();
      }
    }
  }

  private _update() {
    this._panel.webview.html = this._getHtmlForWebview(this._panel.webview);
  }

  private _getHtmlForWebview(webview: vscode.Webview) {
    const distPath = path.join(this._extensionUri.fsPath, 'dist');
    const indexPath = path.join(distPath, 'index.html');

    if (fs.existsSync(indexPath)) {
      let html = fs.readFileSync(indexPath, 'utf8');
      // Convert asset links to webview uris
      html = html.replace(/(src|href)="\/assets\/([^"]+)"/g, (match, p1, p2) => {
        const assetUri = webview.asWebviewUri(vscode.Uri.file(path.join(distPath, 'assets', p2)));
        return `${p1}="${assetUri}"`;
      });
      return html;
    }

    return `<!DOCTYPE html>
      <html>
      <body style="background: #0b0f17; color: white; font-family: sans-serif; padding: 20px;">
        <h2>GIRA Frontend Build Pending</h2>
        <p>Run <code>npm run build</code> in the frontend directory to compile the UI.</p>
      </body>
      </html>`;
  }
}
