import * as vscode from 'vscode';

export class GiraSidebarProvider implements vscode.WebviewViewProvider {
  static readonly viewType = 'gira.sidebarView';
  private view: vscode.WebviewView | undefined;
  private lastState: unknown;

  post(message: unknown): void {
    if (message && typeof message === 'object' && (message as {command?: string}).command === 'state') { this.lastState = message; }
    void this.view?.webview.postMessage(message);
  }

  /** Re-render after the UI language changes; the view replays its last state on 'ready'. */
  rerender(): void { if (this.view) { this.render(this.view); } }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    this.render(view);
    view.webview.onDidReceiveMessage(message => {
      if (message?.command === 'ready') {
        this.post({ command: 'workspace', path: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '' });
        if (this.lastState) { this.post(this.lastState); }
      }
      if (message?.command === 'navigate' && ['setup', 'progress', 'report', 'inspection', 'diagnostics', 'labels', 'security'].includes(message.tab)) {
        void vscode.commands.executeCommand('gira.showReport').then(() => {
          vscode.commands.executeCommand('gira.navigate', message.tab);
        });
      }
    });
  }

  private render(view: vscode.WebviewView): void {
    // 'ranking' = rankings of the last scan are shown; 'available' = the backend can rank, nothing scanned yet.
    const L = { noWorkspace: 'No workspace open', ranking: 'Churn (official) + ML rank_v6 (experimental)',
      available: 'Rankings ready: scan to view', pilot: 'Unvalidated pilot', off: 'ML ranking unavailable' };
    const nonce = Math.random().toString(36).slice(2);
    view.webview.options = { enableScripts: true };
    view.webview.html = `<!doctype html><html lang="en"><head><meta charset="UTF-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
      <style>body{font-family:var(--vscode-font-family);padding:8px;color:var(--vscode-foreground);background:var(--vscode-sideBar-background)}
      h2{font-size:12px;letter-spacing:.08em;margin:2px 0 13px}h3{font-size:10px;letter-spacing:.1em;color:var(--vscode-descriptionForeground);margin:18px 0 7px}
      button{display:flex;align-items:center;justify-content:space-between;width:100%;padding:9px 8px;border:0;border-radius:2px;text-align:left;background:transparent;color:var(--vscode-foreground);cursor:pointer;font-size:11px}
      button:hover{background:var(--vscode-list-hoverBackground)}button.active{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}
      small{font-size:9px;opacity:.7;font-family:monospace}#workspace{font:10px monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:8px;border:1px solid var(--vscode-panel-border)}
      footer{position:fixed;bottom:8px;left:8px;right:8px;border-top:1px solid var(--vscode-panel-border);padding-top:10px;color:var(--vscode-descriptionForeground);font-size:10px}
      footer div{display:flex;justify-content:space-between;margin:3px 0}</style></head><body>
      <h2>GIRA INSPECTOR</h2><div id="workspace">${L.noWorkspace}</div><h3>WEBVIEW MODULES</h3>
      <button data-tab="setup" class="active"><span>1. Setup &amp; Scan</span><small id="setup-state">CONFIG</small></button>
      <button data-tab="progress"><span>2. Scan Progress</span><small id="progress-state">—</small></button>
      <button data-tab="report"><span>3. Analysis Report</span><small id="report-state">—</small></button>
      <button data-tab="inspection"><span>4. Code &amp; Inspection</span><small id="inspection-state">—</small></button>
      <button data-tab="diagnostics"><span>5. Diagnostics &amp; Warnings</span><small id="diagnostics-state">—</small></button>
      <button data-tab="labels"><span>${'6. Confirm bug fixes'}</span><small>LABEL</small></button>
      <button data-tab="security"><span>${'7. Security warnings'}</span><small>BANDIT</small></button>
      <footer><div><span>ENGINE</span><span>Git + Python AST</span></div><div><span>ML</span><span id="ml-state">${L.off}</span></div></footer>
      <script nonce="${nonce}">const vscode=acquireVsCodeApi();const L=${JSON.stringify(L).replace(/</g, '\\u003c')};
      document.querySelectorAll('[data-tab]').forEach(button=>button.onclick=()=>{document.querySelectorAll('[data-tab]').forEach(item=>item.classList.remove('active'));button.classList.add('active');vscode.postMessage({command:'navigate',tab:button.dataset.tab})});
      window.addEventListener('message',event=>{const m=event.data;if(!m||!m.command)return;
      if(m.command==='workspace')document.getElementById('workspace').textContent=m.path||L.noWorkspace;
      if(m.command==='state'){document.getElementById('progress-state').textContent=m.scanning?'RUNNING':m.error?'ERROR':m.hasResult?'DONE':'—';
      document.getElementById('report-state').textContent=m.files==null?'—':m.files+' FILES';
      document.getElementById('inspection-state').textContent=m.functions==null?'—':m.functions+' FUNCS';
      document.getElementById('diagnostics-state').textContent=m.warnings+' ISSUES';
      document.getElementById('ml-state').textContent=m.ml==='ranking'?L.ranking:m.ml==='available'?L.available:m.ml==='pilot'?L.pilot:L.off;}});
      vscode.postMessage({command:'ready'});</script></body></html>`;
  }
}
