import * as vscode from 'vscode';
import { normalizeEndpoint } from './client';

/** VS Code status items; health checks never expose the session token to a webview. */
export class GiraStatusBar implements vscode.Disposable {
  private readonly activity: vscode.StatusBarItem;
  private readonly backend: vscode.StatusBarItem;
  private readonly subscriptions: vscode.Disposable[] = [];
  private readonly timer: NodeJS.Timeout;
  private generation = 0;

  constructor(private readonly secrets: vscode.SecretStorage) {
    this.activity = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    this.backend = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
    this.activity.command = 'gira.showReport';
    this.backend.command = 'gira.showReport';
    this.activity.tooltip = 'Open GIRA Dashboard';
    this.activity.show();
    this.backend.show();
    this.ready();
    this.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('gira')) { void this.refresh(); }
    }));
    this.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => {
      this.ready(); void this.refresh();
    }));
    this.timer = setInterval(() => { void this.refresh(); }, 15000);
    void this.refresh();
  }

  ready(): void {
    this.activity.text = vscode.workspace.workspaceFolders?.length ? '$(shield) GIRA: Ready' : '$(shield) GIRA: Open Git root';
  }

  scanning(): void { this.activity.text = '$(sync~spin) GIRA: Scanning'; }
  failed(): void { this.activity.text = '$(warning) GIRA: Scan Error'; }

  async refresh(): Promise<void> {
    const generation = ++this.generation;
    const config = vscode.workspace.getConfiguration('gira');
    if (config.get<string>('mode', 'service') === 'stub') {
      this.backend.text = '$(beaker) BE: Demo';
      this.backend.tooltip = 'Using mock data; backend not connected';
      return;
    }
    let endpoint: string;
    try { endpoint = normalizeEndpoint(config.get<string>('serviceUrl', 'http://127.0.0.1:8765')); }
    catch {
      this.backend.text = '$(error) BE: Config Error';
      this.backend.tooltip = 'Check gira.serviceUrl';
      return;
    }
    this.backend.text = '$(sync~spin) BE: Checking...';
    this.backend.tooltip = endpoint;
    const token = await this.secrets.get(`session:${endpoint}`);
    if (generation !== this.generation) { return; }
    if (!token) {
      this.backend.text = '$(key) BE: Enter Token';
      this.backend.tooltip = `No session token saved for ${endpoint}`;
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(`${endpoint}/api/v1/health`, {
        headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: controller.signal,
      });
      if (generation !== this.generation) { return; }
      if (response.status === 401) {
        this.backend.text = '$(key) BE: Invalid Token';
        this.backend.tooltip = `Token rejected by ${endpoint}`;
      } else if (response.ok) {
        const health: unknown = await response.json();
        if (generation !== this.generation) { return; }
        if (health && typeof health === 'object' &&
            (health as Record<string, unknown>).status === 'ready' &&
            (health as Record<string, unknown>).engine_mode === 'git-python-sprint2') {
          this.backend.text = '$(plug) BE: Connected';
          this.backend.tooltip = `GIRA backend ready at ${endpoint}`;
        } else {
          this.backend.text = '$(warning) BE: Version Mismatch';
          this.backend.tooltip = 'Health endpoint is not current backend.sprint2_api';
        }
      } else {
        this.backend.text = '$(warning) BE: Response Error';
        this.backend.tooltip = `${endpoint} returned HTTP ${response.status}`;
      }
    } catch {
      if (generation !== this.generation) { return; }
      this.backend.text = '$(debug-disconnect) BE: Disconnected';
      this.backend.tooltip = `Cannot reach ${endpoint}`;
    } finally { clearTimeout(timeout); }
  }

  dispose(): void {
    this.generation++;
    clearInterval(this.timer);
    for (const item of this.subscriptions) { item.dispose(); }
    this.activity.dispose();
    this.backend.dispose();
  }
}
