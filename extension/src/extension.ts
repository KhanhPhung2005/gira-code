import * as vscode from 'vscode';
import { join } from 'node:path';
import { scanStub, Scenario, ScanResult } from './stub';
import { renderReport } from './report';
import { scanService, fetchPilotScores, fetchReviewPriority, fetchMlRanking, fetchCodeHealth, normalizeEndpoint, explainError, ServiceError, progressMessage } from './client';
import { DashboardPanel } from './dashboard';
import { GiraSidebarProvider } from './sidebar';
import { GiraStatusBar } from './status';
import { AnnotationController } from './editorAnnotations';
import { CodeWarnings } from './codeWarnings';
import { fileContexts } from './fileContext';

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('GIRA');
  const codeWarnings = typeof vscode.workspace.registerTextDocumentContentProvider === 'function' && typeof vscode.languages?.createDiagnosticCollection === 'function'
    && typeof vscode.window.createTextEditorDecorationType === 'function' ? new CodeWarnings() : undefined;
  if (codeWarnings) { context.subscriptions.push(codeWarnings); }
  context.subscriptions.push(vscode.commands.registerCommand('gira.showCodeWarnings', () => codeWarnings?.open()));
  context.subscriptions.push(vscode.commands.registerCommand('gira.openReviewedSource', (file: string, line?: number) => codeWarnings?.open(file, line)));

  let scanning = false;
  let active: AbortController | undefined;
  let panel: vscode.WebviewPanel | undefined;
  let previous: { result: ScanResult; name: string; stub: boolean } | undefined;
  // Sidebar ML line: 'ranking' = within-repo review priority (evaluated on holdout v6), 'pilot' = unvalidated pilot model.
  let mlState: 'off' | 'pilot' | 'ranking' = 'off';
  const statusBar = typeof vscode.window.createStatusBarItem === 'function' ? new GiraStatusBar(context.secrets) : undefined;
  if (statusBar) { context.subscriptions.push(statusBar); }
  context.subscriptions.push(output, { dispose: () => { active?.abort(); panel?.dispose(); } });
  // PB16 editor decorations/hovers; test stubs of `vscode` may not provide the decoration API.
  const annotations = typeof vscode.window.createTextEditorDecorationType === 'function' ? new AnnotationController() : undefined;
  if (annotations) { context.subscriptions.push(annotations); }
  context.subscriptions.push(vscode.commands.registerCommand('gira.toggleAnnotations', async () => {
    if (!annotations) { return; }
    const enabled = await annotations.toggle();
    void vscode.window.showInformationMessage(enabled ? 'GIRA: Editor annotations turned on.' : 'GIRA: Editor annotations turned off.');
  }));
  const sidebar = new GiraSidebarProvider();
  if (typeof vscode.window.registerWebviewViewProvider === 'function') {
    context.subscriptions.push(vscode.window.registerWebviewViewProvider(
      GiraSidebarProvider.viewType, sidebar));
  }
  context.subscriptions.push(vscode.commands.registerCommand('gira.navigate', (tab: string) => DashboardPanel.current?.navigate(tab)));
  context.subscriptions.push(vscode.commands.registerCommand('gira.showReport', () => {
    DashboardPanel.show(context.extensionUri);
  }));
  context.subscriptions.push(vscode.commands.registerCommand('gira.cancelScan', () => active?.abort()));
  context.subscriptions.push(vscode.commands.registerCommand('gira.exportCsv', async () => {
    if (!DashboardPanel.current) { void vscode.window.showWarningMessage('GIRA: Open the dashboard and scan a repository before exporting CSV.'); return; }
    await DashboardPanel.current.exportCsv();
  }));

  async function refreshContext(): Promise<void> {
    const panel = DashboardPanel.current;
    if (!panel) { return; }
    const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
    const config = vscode.workspace.getConfiguration('gira');
    // The dashboard's Revision box starts from gira.revision instead of a hard-coded HEAD.
    panel.post({ command: 'configuredRevision', revision: config.get<string>('revision', 'HEAD') || 'HEAD' });
    if (config.get<string>('mode', 'service') === 'stub') {
      panel.post({ command: 'repository', status: 'demo', workspacePath });
      return;
    }
    let endpoint: string;
    try { endpoint = normalizeEndpoint(config.get<string>('serviceUrl', 'http://127.0.0.1:8765')); }
    catch { panel.post({ command: 'repository', status: 'invalid_config', workspacePath }); return; }
    const token = await context.secrets.get(`session:${endpoint}`);
    if (!token) { panel.post({ command: 'repository', status: 'missing_token', workspacePath, endpoint }); return; }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const healthResponse = await fetch(`${endpoint}/api/v1/health`, { headers, redirect: 'error', signal: controller.signal });
      if (healthResponse.status === 401) { panel.post({ command: 'repository', status: 'token_invalid', workspacePath, endpoint }); return; }
      if (!healthResponse.ok) { throw new Error('HEALTH_FAILED'); }
      const health = await healthResponse.json() as Record<string, unknown>;
      if (health.status !== 'ready' || health.engine_mode !== 'git-python-sprint2') {
        panel.post({ command: 'repository', status: 'wrong_backend', workspacePath, endpoint }); return;
      }
      const response = await fetch(`${endpoint}/api/v1/repository`, { headers, redirect: 'error', signal: controller.signal });
      if (!response.ok) { throw new Error('REPOSITORY_FAILED'); }
      const repository = await response.json() as Record<string, unknown>;
      if (typeof repository.root_path !== 'string' || typeof repository.full_commit_hash !== 'string' ||
          !Array.isArray(repository.warnings) || !repository.configuration || typeof repository.configuration !== 'object') {
        throw new Error('INVALID_REPOSITORY');
      }
      panel.post({ command: 'repository', status: 'ready', workspacePath, endpoint,
        rootPath: repository.root_path, branch: typeof repository.branch === 'string' ? repository.branch : null,
        fullCommitHash: repository.full_commit_hash, shallow: repository.shallow === true,
        configuration: repository.configuration, warnings: repository.warnings,
        pilotModelEnabled: health.pilot_model_enabled === true,
        probabilityEnabled: health.defect_probability === undefined ? null : health.defect_probability !== 'off',
        mlRankingAvailable: health.ml_ranking === 'experimental',
        riskScoreEnabled: health.official_risk_score === undefined ? null : health.official_risk_score === true,
        riskScorePolicy: typeof health.risk_score_policy === 'string' ? health.risk_score_policy : null });
      sidebar.post({ command: 'state', scanning, hasResult: !!previous, files: previous?.result.files.length ?? null,
        functions: previous?.result.functions?.length ?? null, warnings: previous?.result.warnings.length ?? 0,
        ml: mlState !== 'off' ? mlState : health.ml_ranking === 'experimental' ? 'available' : health.pilot_model_enabled === true ? 'pilot' : 'off' });
    } catch {
      panel.post({ command: 'repository', status: 'offline', workspacePath, endpoint });
    } finally { clearTimeout(timeout); }
  }
  context.subscriptions.push(vscode.commands.registerCommand('gira.refreshContext', refreshContext));
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (event.affectsConfiguration('gira.revision')) { void refreshContext(); }
  }));

  async function sessionToken(endpoint: string, replace = false): Promise<string | undefined> {
    const key = `session:${endpoint}`;
    if (!replace) {
      const stored = await context.secrets.get(key);
      if (stored) { return stored; }
    }
    const token = await vscode.window.showInputBox({
      title: 'GIRA: Session token', password: true, ignoreFocusOut: true,
      prompt: `Enter GIRA_SESSION_TOKEN for backend ${endpoint}. The token is kept in SecretStorage.`,
      validateInput: value => !value.trim() || /[\r\n]/.test(value) ? 'The token must not be empty or contain line breaks.' : undefined,
    });
    if (token === undefined) { return; }
    await context.secrets.store(key, token.trim());
    return token.trim();
  }
  context.subscriptions.push(vscode.commands.registerCommand('gira.setSessionToken', async () => {
    try {
      const endpoint = normalizeEndpoint(vscode.workspace.getConfiguration('gira').get<string>('serviceUrl', 'http://127.0.0.1:8765'));
      if (await sessionToken(endpoint, true)) {
        void vscode.window.showInformationMessage('GIRA: Session token saved.');
        void statusBar?.refresh();
        void refreshContext();
      }
    } catch (error) { void vscode.window.showErrorMessage(`GIRA: ${explainError(error)}`); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('gira.scan', async (requestedRevision?: string) => {
    if (scanning) { void vscode.window.showInformationMessage('GIRA: A scan is already running.'); return; }
    scanning = true;
    let scanSucceeded = false;
    let scanFailed = false;
    try {
      const localSource = 'Local workspace';
      const source = await vscode.window.showQuickPick([localSource, 'GitHub URL'], { title: 'GIRA: Choose scan source' });
      if (!source) { return; }
      let githubUrl: string | undefined;
      let githubSessionId: string | undefined;
      if (source === 'GitHub URL') {
        githubUrl = await vscode.window.showInputBox({ title: 'GIRA: Scan GitHub', prompt: 'Public repository URL, e.g. https://github.com/pallets/jinja', ignoreFocusOut: true,
          validateInput: value => /^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+\/?$/.test(value.trim()) ? undefined : 'Enter a URL like https://github.com/owner/repo.' });
        if (!githubUrl) { return; }
        githubUrl = githubUrl.trim();
      }
      const folders = vscode.workspace.workspaceFolders;
      if (!githubUrl && !folders?.length) { void vscode.window.showWarningMessage('GIRA: Open a Git root folder before scanning.'); return; }
      const folder = githubUrl ? undefined : folders?.length === 1 ? folders[0] : await vscode.window.showWorkspaceFolderPick({ placeHolder: 'Choose the repository to scan' });
      if (!githubUrl && !folder) { return; }
      const name = githubUrl ? githubUrl.replace('https://github.com/', '') : folder!.name;
      const config = vscode.workspace.getConfiguration('gira', folder?.uri);
      const stub = !githubUrl && config.get<string>('mode', 'service') === 'stub';
      if (!stub && (!vscode.workspace.isTrusted || (folder && folder.uri.scheme !== 'file'))) {
        void vscode.window.showWarningMessage('GIRA: A real scan needs a trusted local workspace.'); return;
      }
      const endpoint = stub ? '' : normalizeEndpoint(config.get<string>('serviceUrl', 'http://127.0.0.1:8765'));
      const token = stub ? '' : await sessionToken(endpoint);
      if (token === undefined) { return; }
      active = new AbortController();
      const controller = active;
      statusBar?.scanning();
      sidebar.post({ command: 'state', scanning: true, hasResult: !!previous, files: previous?.result.files.length ?? null,
        functions: previous?.result.functions?.length ?? null, warnings: previous?.result.warnings.length ?? 0, ml: mlState });
      DashboardPanel.current?.post({ command: 'scanning', revision: requestedRevision ?? config.get<string>('revision', 'HEAD') });
      const result = await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: stub ? 'GIRA: Scan (simulated)' : 'GIRA: Scan repository', cancellable: !stub,
      }, async (progress, cancellation) => {
        const listener = cancellation.onCancellationRequested(() => controller.abort());
        if (cancellation.isCancellationRequested) { controller.abort(); }
        let lastPercent = 0;
        let lastMessage = '';
        const update = (message: string, percent?: number | null) => {
          const increment = percent == null ? undefined : Math.max(0, percent - lastPercent);
          if (percent != null) { lastPercent = Math.max(lastPercent, percent); }
          progress.report({ message, ...(increment === undefined ? {} : { increment }) });
          DashboardPanel.current?.post({ command: 'progress', message, percent: percent ?? null });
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
            scanTimeoutMs: config.get<number>('scanTimeoutMs', 120000) + (githubUrl ? 610000 : 0), pollIntervalMs: 750,
          }, folder?.uri.fsPath ?? '', requestedRevision ?? config.get<string>('revision', 'HEAD'),
          event => {
            if (event.githubSessionId) { githubSessionId = event.githubSessionId; }
            update(event.message, event.status?.progress_percent);
          }, controller.signal);
        } finally { listener.dispose(); }
      });
      previous = { result, name, stub };
      let reviewPriority: Awaited<ReturnType<typeof fetchReviewPriority>>;
      codeWarnings?.setReport(stub ? undefined : result, stub ? undefined : {
        endpoint: githubSessionId ? endpoint + `/github/${githubSessionId}` : endpoint, token, root: folder?.uri,
      });
      sidebar.post({ command: 'state', scanning: false, hasResult: true, files: result.files.length,
        functions: result.functions?.length ?? null, warnings: result.warnings.length, ml: mlState });
      // A real scan (local or GitHub URL) always shows the full dashboard: review priority, ML ranking, tiers and
      // code health. The plain HTML report, which only has the Git counts, stays for stub (demo) scans.
      if (!stub && !DashboardPanel.current) { DashboardPanel.show(context.extensionUri); }
      if (DashboardPanel.current) {
        const pilotScores = stub ? undefined : await fetchPilotScores({ endpoint, token, githubSessionId,
          requestTimeoutMs: config.get<number>('requestTimeoutMs', 10000),
          scanTimeoutMs: config.get<number>('scanTimeoutMs', 120000), pollIntervalMs: 750,
        }, result.scan_id, result.files.map(file => file.path));
        reviewPriority = stub ? undefined : await fetchReviewPriority({ endpoint, token, githubSessionId,
          requestTimeoutMs: config.get<number>('requestTimeoutMs', 10000),
          scanTimeoutMs: config.get<number>('scanTimeoutMs', 120000), pollIntervalMs: 750,
        }, result.scan_id, result.files.map(file => file.path));
        const mlRanking = stub ? undefined : await fetchMlRanking({ endpoint, token, githubSessionId,
          requestTimeoutMs: config.get<number>('requestTimeoutMs', 10000),
          scanTimeoutMs: config.get<number>('scanTimeoutMs', 120000), pollIntervalMs: 750,
        }, result.scan_id, result.files.map(file => file.path));
        const codeHealth = stub ? undefined : await fetchCodeHealth({ endpoint, token, githubSessionId,
          requestTimeoutMs: config.get<number>('requestTimeoutMs', 10000),
          scanTimeoutMs: config.get<number>('scanTimeoutMs', 120000), pollIntervalMs: 750,
        }, result.scan_id, result.files.map(file => file.path));
        mlState = reviewPriority || mlRanking ? 'ranking' : pilotScores ? 'pilot' : 'off';
        if (!stub) { codeWarnings?.setRanking(result.scan_id, fileContexts(reviewPriority, mlRanking, codeHealth)); }
        sidebar.post({ command: 'state', scanning: false, hasResult: true, files: result.files.length,
          functions: result.functions?.length ?? null, warnings: result.warnings.length, ml: mlState });
        DashboardPanel.current.result({ ...result, demo: stub, pilot_scores: pilotScores, review_priority: reviewPriority, ml_ranking: mlRanking, code_health: codeHealth,
          workspace_path: githubUrl ?? folder!.uri.fsPath }, folder?.uri, stub ? undefined : { endpoint: githubSessionId ? endpoint + `/github/${githubSessionId}` : endpoint, token });
      } else {
        if (!panel) {
          panel = vscode.window.createWebviewPanel('gira.scanReport', 'GIRA — Report', vscode.ViewColumn.One, { enableScripts: false, enableCommandUris: ['gira.showCodeWarnings', 'gira.openReviewedSource'], localResourceRoots: [] });
          panel.onDidDispose(() => { panel = undefined; previous = undefined; }, undefined, context.subscriptions);
        }
        panel.title = stub ? 'GIRA — Simulated result' : 'GIRA — Git result';
        panel.webview.html = renderReport(result, name, stub);
        panel.reveal();
      }
      // Only a local, real scan maps onto files in this workspace; GitHub URL and stub scans clear annotations.
      annotations?.set(!stub && !githubUrl && folder ? { root: folder.uri, commit: result.full_commit_hash,
        files: result.files, functions: result.functions ?? [], priority: reviewPriority } : undefined);
      scanSucceeded = true;
      if (!githubUrl) { void refreshContext(); }
    } catch (error) {
      scanFailed = true;
      statusBar?.failed();
      const message = explainError(error);
      output.appendLine(message);
      DashboardPanel.current?.post({ command: 'error', message });
      if (panel && previous) {
        panel.webview.html = renderReport(previous.result, previous.name, previous.stub, 'The new scan has no result. This is the report from the previous scan.');
      }
      if (error instanceof ServiceError && error.code === 'CANCELLED') { void vscode.window.showInformationMessage(`GIRA: ${message}`); }
      else { void vscode.window.showErrorMessage(`GIRA: ${message}`); }
    } finally {
      active = undefined; scanning = false;
      if (scanSucceeded) { statusBar?.ready(); }
      sidebar.post({ command: 'state', scanning: false, error: scanFailed, hasResult: !!previous,
        files: previous?.result.files.length ?? null, functions: previous?.result.functions?.length ?? null,
        warnings: previous?.result.warnings.length ?? 0, ml: mlState });
      void statusBar?.refresh();
    }
  }));
}
