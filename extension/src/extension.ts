import * as vscode from 'vscode';
import { join } from 'node:path';
import { scanStub, Scenario, ScanResult } from './stub';
import { renderReport } from './report';
import { scanService, fetchPilotScores, fetchReviewPriority, fetchMlRanking, fetchCodeHealth, fetchSecurity, normalizeEndpoint, explainError, ServiceError, progressMessage } from './client';
import { DashboardPanel } from './dashboard';
import { GiraSidebarProvider } from './sidebar';
import { GiraStatusBar } from './status';
import { AnnotationController } from './editorAnnotations';
import { CodeWarnings } from './codeWarnings';
import { AiSuggestions } from './aiSuggestionLens';
import { fileContexts } from './fileContext';
import { BackendManager } from './backendLauncher';
import { findGitRoot, GIT_ROOT_MESSAGES } from './gitRoot';

let backend: BackendManager | undefined;

export function deactivate(): Promise<void> | undefined {
  return backend?.stop();
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('GIRA');
  const codeWarnings = typeof vscode.workspace.registerTextDocumentContentProvider === 'function' && typeof vscode.languages?.createDiagnosticCollection === 'function'
    && typeof vscode.window.createTextEditorDecorationType === 'function' ? new CodeWarnings() : undefined;
  if (codeWarnings) { context.subscriptions.push(codeWarnings); }
  context.subscriptions.push(vscode.commands.registerCommand('gira.showCodeWarnings', () => codeWarnings?.open()));
  context.subscriptions.push(vscode.commands.registerCommand('gira.openReviewedSource', (file: string, line?: number) => codeWarnings?.open(file, line)));
  // AI fix suggestions (DeepSeek) for low-scoring functions; test stubs of `vscode` may not provide CodeLens.
  const ai = typeof vscode.languages?.registerCodeLensProvider === 'function' && typeof vscode.EventEmitter === 'function'
    ? new AiSuggestions(context.secrets, context.globalState) : undefined;
  if (ai) { context.subscriptions.push(ai); }
  context.subscriptions.push(vscode.commands.registerCommand('gira.aiSuggestions', (fn?: Parameters<AiSuggestions['run']>[0]) => ai?.run(fn)));
  context.subscriptions.push(vscode.commands.registerCommand('gira.setDeepSeekApiKey', () => ai?.setKey()));
  context.subscriptions.push(vscode.commands.registerCommand('gira.clearDeepSeekApiKey', () => ai?.clearKey()));

  let scanning = false;
  let active: AbortController | undefined;
  let panel: vscode.WebviewPanel | undefined;
  let previous: { result: ScanResult; name: string; stub: boolean } | undefined;
  // Sidebar ML line: 'ranking' = within-repo review priority (evaluated on holdout v6), 'pilot' = unvalidated pilot model.
  let mlState: 'off' | 'pilot' | 'ranking' = 'off';
  const statusBar = typeof vscode.window.createStatusBarItem === 'function' ? new GiraStatusBar(context.secrets) : undefined;
  if (statusBar) { context.subscriptions.push(statusBar); }
  context.subscriptions.push(output, { dispose: () => { active?.abort(); panel?.dispose(); } });

  // The extension starts the bundled backend itself (gira.backend.autoStart). Test hosts without global storage skip it.
  const backendOutput = context.globalStorageUri ? vscode.window.createOutputChannel('GIRA Backend') : undefined;
  backend = context.globalStorageUri && backendOutput ? new BackendManager({
    storageDir: context.globalStorageUri.fsPath,
    backendRoot: join(context.extensionPath, 'backend-bundle'),
    secrets: context.secrets,
    log: line => backendOutput.appendLine(line),
    pythonPath: () => vscode.workspace.getConfiguration('gira').get<string>('pythonPath', '') || undefined,
  }) : undefined;
  if (backendOutput) { context.subscriptions.push(backendOutput, { dispose: () => { void backend?.stop(); } }); }

  function autoStartFor(folderPath: string | undefined): string | undefined {
    const config = vscode.workspace.getConfiguration('gira');
    if (!backend || !folderPath || !vscode.workspace.isTrusted || config.get<string>('mode', 'service') === 'stub'
        || !config.get<boolean>('backend.autoStart', true)) { return; }
    return normalizeEndpoint(config.get<string>('serviceUrl', 'http://127.0.0.1:8765'));
  }

  /** Starts (or reuses) the backend for this folder. Returns false only when auto-start was attempted and failed. */
  async function ensureBackend(folderPath: string | undefined, interactive: boolean, restart = false): Promise<boolean> {
    let endpoint: string | undefined;
    try { endpoint = autoStartFor(folderPath); } catch { return true; }  // invalid serviceUrl is reported by the caller
    if (!endpoint || !backend) { return true; }
    const manager = backend, target = endpoint;
    // The backend serves one Git root: start it for the repository that contains the folder, or explain the problem
    // instead of letting /api/v1/repository answer 422 (no Git, no repository, no commits).
    const repo = await findGitRoot(folderPath!);
    if (repo.kind !== 'ok') {
      const message = GIT_ROOT_MESSAGES[repo.kind];
      backendOutput?.appendLine(`${folderPath}: ${message}`);
      if (interactive) {
        void vscode.window.showErrorMessage(`GIRA: ${message}`, 'Show log').then(choice => { if (choice) { backendOutput?.show(); } });
      }
      return false;
    }
    if (repo.subfolder) { backendOutput?.appendLine(`The open folder ${folderPath} is inside the Git repository ${repo.root}; GIRA analyzes the repository root.`); }
    const root = repo.root;
    try {
      const outcome = await vscode.window.withProgress({
        location: interactive ? vscode.ProgressLocation.Notification : vscode.ProgressLocation.Window, title: 'GIRA: Starting backend…',
      }, () => restart ? manager.restart(target, root) : manager.ensure(target, root));
      if (outcome === 'started') { void statusBar?.refresh(); }
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      backendOutput?.appendLine(message);
      if (interactive) {
        void vscode.window.showErrorMessage(`GIRA: ${message}`, 'Show log').then(choice => { if (choice) { backendOutput?.show(); } });
      }
      return false;
    }
  }
  context.subscriptions.push(vscode.commands.registerCommand('gira.restartBackend', async () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) { void vscode.window.showWarningMessage('GIRA: Open a Git root folder first.'); return; }
    if (!autoStartFor(folder.uri.fsPath)) { void vscode.window.showWarningMessage('GIRA: Turn on gira.backend.autoStart (and service mode) to let GIRA manage the backend.'); return; }
    if (await ensureBackend(folder.uri.fsPath, true, true)) {
      void vscode.window.showInformationMessage('GIRA: Backend restarted.');
      void refreshContext();
    }
  }));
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
    // When GIRA manages the backend, check the folder first; a backend started by hand reports the same problems
    // through /api/v1/repository (handled below).
    if (backend && workspacePath && vscode.workspace.workspaceFolders?.[0]?.uri.scheme === 'file') {
      const repo = await findGitRoot(workspacePath);
      if (repo.kind !== 'ok') {
        panel.post({ command: 'repository', status: repo.kind, workspacePath, endpoint, message: GIT_ROOT_MESSAGES[repo.kind] });
        return;
      }
    }
    await ensureBackend(workspacePath || undefined, false);
    const token = await context.secrets.get(`session:${endpoint}`);
    if (!token) { panel.post({ command: 'repository', status: 'missing_token', workspacePath, endpoint }); return; }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);  // `git status` of a very large repository takes long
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
      if (response.status === 422) {
        // The backend serves a folder that is not a usable Git root: show why instead of "Backend unreachable".
        const body = await response.json().catch(() => undefined) as { error?: { code?: unknown } } | undefined;
        const code = typeof body?.error?.code === 'string' ? body.error.code : '';
        const status = code === 'WORKSPACE_NOT_GIT' ? 'not_repo' : code === 'REVISION_INVALID' ? 'no_commits' : undefined;
        if (status) { panel.post({ command: 'repository', status, workspacePath, endpoint, message: GIT_ROOT_MESSAGES[status] }); return; }
        panel.post({ command: 'repository', status: 'offline', workspacePath, endpoint, message: explainError(new ServiceError(code || 'REPOSITORY_FAILED')) });
        return;
      }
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
        mlRankingAvailable: health.ml_ranking === 'experimental' });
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
  const startForWorkspace = () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (folder?.uri.scheme === 'file') { void ensureBackend(folder.uri.fsPath, false).then(() => refreshContext()); }
  };
  if (backend) {
    startForWorkspace();
    if (typeof vscode.workspace.onDidChangeWorkspaceFolders === 'function') {
      context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(startForWorkspace));
    }
    if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') {
      context.subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(startForWorkspace));
    }
  }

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
      // A GitHub URL scan runs on the backend of the open workspace, so it is started for that folder too.
      if (!stub && !await ensureBackend((folder ?? folders?.[0])?.uri.fsPath, true)) { return; }
      const token = stub ? '' : await sessionToken(endpoint);
      if (token === undefined) { return; }
      // A subfolder of a repository is scanned as its repository root (the folder the backend serves).
      let repositoryPath = folder?.uri.fsPath ?? '';
      if (!stub && folder) {
        const repo = await findGitRoot(folder.uri.fsPath);
        if (repo.kind === 'ok') { repositoryPath = repo.root; }
      }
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
          }, repositoryPath, requestedRevision ?? config.get<string>('revision', 'HEAD'),
          event => {
            if (event.githubSessionId) { githubSessionId = event.githubSessionId; }
            update(event.message, event.status?.progress_percent);
          }, controller.signal);
        } finally { listener.dispose(); }
      });
      previous = { result, name, stub };
      let reviewPriority: Awaited<ReturnType<typeof fetchReviewPriority>>;
      let codeHealth: Awaited<ReturnType<typeof fetchCodeHealth>>;
      codeWarnings?.setReport(stub ? undefined : result, stub ? undefined : {
        endpoint: githubSessionId ? endpoint + `/github/${githubSessionId}` : endpoint, token,
        root: folder ? (repositoryPath === folder.uri.fsPath ? folder.uri : vscode.Uri.file(repositoryPath)) : undefined,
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
        codeHealth = stub ? undefined : await fetchCodeHealth({ endpoint, token, githubSessionId,
          requestTimeoutMs: config.get<number>('requestTimeoutMs', 10000),
          scanTimeoutMs: config.get<number>('scanTimeoutMs', 120000), pollIntervalMs: 750,
        }, result.scan_id, result.files.map(file => file.path));
        const security = stub || !config.get<boolean>('security.enabled', true) ? undefined : await fetchSecurity({ endpoint, token, githubSessionId,
          requestTimeoutMs: config.get<number>('requestTimeoutMs', 10000),
          scanTimeoutMs: config.get<number>('scanTimeoutMs', 120000), pollIntervalMs: 750,
        }, result.scan_id, result.files.map(file => file.path)) ?? { error: 'The security check returned an invalid response.' };
        mlState = reviewPriority || mlRanking ? 'ranking' : pilotScores ? 'pilot' : 'off';
        if (!stub) { codeWarnings?.setRanking(result.scan_id, fileContexts(reviewPriority, mlRanking, codeHealth)); }
        if (!stub) { codeWarnings?.setSecurity(result.scan_id, security && 'items' in security ? security.items : [],
          security && 'items' in security ? security.secrets.items : []); }
        sidebar.post({ command: 'state', scanning: false, hasResult: true, files: result.files.length,
          functions: result.functions?.length ?? null, warnings: result.warnings.length, ml: mlState });
        DashboardPanel.current.result({ ...result, demo: stub, pilot_scores: pilotScores, review_priority: reviewPriority, ml_ranking: mlRanking, code_health: codeHealth, security,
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
      ai?.set(stub ? undefined : { access: { endpoint: githubSessionId ? endpoint + `/github/${githubSessionId}` : endpoint, token, scanId: result.scan_id },
        commit: result.full_commit_hash, functions: result.functions ?? [], files: result.files,
        root: !githubUrl && folder ? (repositoryPath === folder.uri.fsPath ? folder.uri : vscode.Uri.file(repositoryPath)) : undefined });
      annotations?.set(!stub && !githubUrl && folder ? { root: folder.uri, commit: result.full_commit_hash,
        files: result.files, functions: result.functions ?? [], priority: reviewPriority, health: codeHealth?.files } : undefined);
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
