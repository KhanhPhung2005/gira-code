// Starts the local GIRA backend for the open repository, so users do not run it by hand.
// The backend source ships inside the VSIX (backend-bundle/); on first use a private venv is created in the
// extension's global storage and the pinned runtime packages are installed into it. This module does not import
// `vscode`, so it can be tested with plain Node.
import { spawn as nodeSpawn, execFile, ChildProcess, SpawnOptions } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, rmSync, mkdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export const MIN_PYTHON: readonly [number, number] = [3, 12]; // pinned backend-requirements.txt needs 3.12 (numpy 2.5)

export type LauncherCode = 'PYTHON_NOT_FOUND' | 'VENV_FAILED' | 'PIP_FAILED' | 'PORT_IN_USE' | 'TOKEN_MISMATCH'
  | 'BACKEND_EXITED' | 'BACKEND_TIMEOUT' | 'BUNDLE_MISSING';

export class LauncherError extends Error {
  constructor(readonly code: LauncherCode, message: string) { super(message); this.name = 'LauncherError'; }
}

export interface PythonCommand { command: string; args: string[] }
export interface FoundPython extends PythonCommand { version: string }
export interface RunResult { code: number | null; stdout: string; stderr: string }
export type Runner = (command: string, args: string[], timeoutMs: number) => Promise<RunResult>;
export type Spawner = (command: string, args: string[], options: SpawnOptions) => ChildProcess;

export const runProcess: Runner = (command, args, timeoutMs) => new Promise(done => {
  execFile(command, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
    const code = error ? (typeof (error as NodeJS.ErrnoException).code === 'number' ? (error as unknown as { code: number }).code : null) : 0;
    done({ code, stdout: String(stdout), stderr: String(stderr || (error && !stderr ? error.message : '')) });
  });
});

/** Interpreters to try, in order. An explicit gira.pythonPath wins and is the only candidate. */
export function pythonCandidates(configured: string | undefined, platform: NodeJS.Platform = process.platform): PythonCommand[] {
  if (configured && configured.trim()) { return [{ command: configured.trim(), args: [] }]; }
  return platform === 'win32'
    ? [{ command: 'py', args: ['-3'] }, { command: 'python', args: [] }, { command: 'python3', args: [] }]
    : [{ command: 'python3', args: [] }, { command: 'python', args: [] }];
}

export function versionOk(version: string, minimum: readonly [number, number] = MIN_PYTHON): boolean {
  const match = /^(\d+)\.(\d+)/.exec(version.trim());
  if (!match) { return false; }
  const [major, minor] = [Number(match[1]), Number(match[2])];
  return major > minimum[0] || (major === minimum[0] && minor >= minimum[1]);
}

export async function findPython(candidates: PythonCommand[], runner: Runner = runProcess): Promise<FoundPython> {
  const tried: string[] = [];
  for (const candidate of candidates) {
    const label = [candidate.command, ...candidate.args].join(' ');
    try {
      const result = await runner(candidate.command, [...candidate.args, '-c', 'import sys; print("%d.%d.%d" % sys.version_info[:3])'], 180000);
      // Last line only: the Windows Python install manager may first install Python and print its progress here.
      const version = result.stdout.trim().split(/[\r\n]+/).pop()?.trim() ?? '';
      if (result.code === 0 && versionOk(version)) { return { ...candidate, version }; }
      tried.push(result.code === 0 ? `${label} (${version})` : `${label} (not runnable)`);
    } catch { tried.push(`${label} (not found)`); }
  }
  throw new LauncherError('PYTHON_NOT_FOUND', `Python ${MIN_PYTHON.join('.')} or newer was not found (tried: ${tried.join(', ')}). `
    + 'Install Python, or set gira.pythonPath to python.exe / python3.');
}

export function venvPython(venvDir: string, platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? join(venvDir, 'Scripts', 'python.exe') : join(venvDir, 'bin', 'python');
}

function tail(text: string, lines = 8): string {
  return text.trim().split(/\r?\n/).slice(-lines).join('\n');
}

const DATABASE_IN_USE = /Another GIRA service is using this SQLite database/;

/** The line that explains why the backend stopped. Python prints more lines after it (shutdown noise), so the tail alone can hide it. */
export function startupError(stderr: string[]): string {
  const text = stderr.join('\n');
  if (DATABASE_IN_USE.test(text)) {
    return 'Another GIRA backend is already using this repository\'s data. Close other VS Code windows with this repository, '
      + 'or end the leftover python.exe (backend.sprint2_api) in Task Manager, then run "GIRA: Restart Backend".';
  }
  const fatal = stderr.findIndex(line => line.startsWith('Fatal Python error'));
  const useful = fatal > 0 ? stderr.slice(0, fatal) : stderr;
  const errors = useful.filter(line => /^[\w.]*(Error|Exception|Exit)\b.*:/.test(line));
  return errors.length ? errors[errors.length - 1] : tail(useful.join('\n'), 6);
}

/** Creates (or reuses) the private venv. It is rebuilt when the requirements or the Python minor version change. */
export async function ensureVenv(storageDir: string, python: FoundPython, requirementsPath: string,
  log: (line: string) => void, runner: Runner = runProcess, platform: NodeJS.Platform = process.platform,
  fallbackDir: string = join(homedir(), '.gira')): Promise<string> {
  const minor = python.version.split('.').slice(0, 2).join('.');
  const stamp = createHash('sha256').update(readFileSync(requirementsPath)).update(`python-${minor}`).digest('hex');
  const markerOf = (dir: string) => join(dir, 'gira-requirements.sha256');
  let venvDir = join(storageDir, 'backend-venv');
  const fallbackVenv = join(fallbackDir, 'backend-venv');
  for (const dir of [venvDir, fallbackVenv]) {
    const ready = venvPython(dir, platform);
    if (!existsSync(ready) || !existsSync(markerOf(dir)) || readFileSync(markerOf(dir), 'utf8').trim() !== stamp) { continue; }
    // A venv stops working when the Python it was made from is removed or replaced; build it again then.
    const check = await runner(ready, ['-c', 'pass'], 60000);
    if (check.code === 0 || /timed out|ETIMEDOUT/i.test(check.stderr)) { return ready; }
    log('The Python this environment was made with is gone. Preparing it again…');
  }
  let exe = venvPython(venvDir, platform);
  log(`Preparing the backend environment with Python ${python.version} (first run only; needs internet)…`);
  rmSync(venvDir, { recursive: true, force: true });
  mkdirSync(storageDir, { recursive: true });
  let created = await runner(python.command, [...python.args, '-m', 'venv', venvDir], 180000);
  if (created.code === 0 && !existsSync(exe)) {
    // Python from the Microsoft Store: Windows redirects what it writes under AppData to a private folder, so the
    // environment is not where VS Code looks for it. The home folder is not redirected.
    log(`Python wrote the environment to a private folder; using ${fallbackVenv} instead.`);
    venvDir = fallbackVenv;
    exe = venvPython(venvDir, platform);
    rmSync(venvDir, { recursive: true, force: true });
    mkdirSync(fallbackDir, { recursive: true });
    created = await runner(python.command, [...python.args, '-m', 'venv', venvDir], 180000);
  }
  if (created.code !== 0 || !existsSync(exe)) {
    throw new LauncherError('VENV_FAILED', `Could not create the Python environment: ${tail(created.stderr || created.stdout)}`);
  }
  log('Installing backend packages (fastapi, pydantic, uvicorn, numpy)…');
  const installed = await runner(exe, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', '-r', requirementsPath], 900000);
  if (installed.code !== 0) {
    throw new LauncherError('PIP_FAILED', `Installing backend packages failed: ${tail(installed.stderr || installed.stdout)}`);
  }
  writeFileSync(markerOf(venvDir), stamp + '\n', 'utf8');
  log('Backend environment ready.');
  return exe;
}

export function sameRepository(a: string, b: string, platform: NodeJS.Platform = process.platform): boolean {
  const norm = (value: string) => {
    let full = resolve(value);
    try { full = realpathSync.native(full); } catch { /* path not on this machine (tests); compare as given */ }
    full = full.replace(/[\\/]+$/, '');
    return platform === 'win32' ? full.toLowerCase() : full;
  };
  return norm(a) === norm(b);
}

export type Probe = { state: 'none' } | { state: 'busy' } | { state: 'slow' } | { state: 'unauthorized' } | { state: 'ready'; rootPath: string } | { state: 'other' };

/** What is listening on the endpoint: nothing, something that accepts connections but does not answer (busy),
 * a healthy GIRA backend whose Git commands take long, as in a very large repository (slow), a GIRA backend we can use (and for which repository), or something else. */
export async function probe(endpoint: string, token: string | undefined, fetchImpl: typeof fetch = fetch, timeoutMs = 3000,
  repositoryTimeoutMs = 20000): Promise<Probe> {
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const get = async (path: string, limit: number) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), limit);
    try { return await fetchImpl(`${endpoint}${path}`, { headers, redirect: 'error', signal: controller.signal }); }
    finally { clearTimeout(timer); }
  };
  let health: Response;
  try { health = await get('/api/v1/health', timeoutMs); } catch (error) {
    return { state: (error as Error | undefined)?.name === 'AbortError' ? 'busy' : 'none' };
  }
  if (health.status === 401) { return { state: 'unauthorized' }; }
  if (!health.ok) { return { state: 'other' }; }
  try {
    const body = await health.json() as Record<string, unknown>;
    if (body.engine_mode !== 'git-python-sprint2') { return { state: 'other' }; }
    const repository = await get('/api/v1/repository', repositoryTimeoutMs);
    if (repository.status === 401) { return { state: 'unauthorized' }; }
    const info = await repository.json() as Record<string, unknown>;
    return typeof info.root_path === 'string' ? { state: 'ready', rootPath: info.root_path } : { state: 'other' };
  } catch (error) { return { state: (error as Error | undefined)?.name === 'AbortError' ? 'slow' : 'other' }; }
}

export interface SecretStore { get(key: string): PromiseLike<string | undefined>; store(key: string, value: string): PromiseLike<void> }

export interface ManagerOptions {
  storageDir: string;
  /** Folder that contains the `backend` package and requirements.txt. */
  backendRoot: string;
  secrets: SecretStore;
  log: (line: string) => void;
  pythonPath?: () => string | undefined;
  runner?: Runner;
  spawner?: Spawner;
  fetchImpl?: typeof fetch;
  platform?: NodeJS.Platform;
  startTimeoutMs?: number;
  pollMs?: number;
  probeTimeoutMs?: number;
  repositoryProbeTimeoutMs?: number;
  /** How long to keep trying while a stopping backend still owns the database. */
  lockRetryMs?: number;
}

export type EnsureOutcome = 'external' | 'running' | 'started';

/** Unanswered probes in a row before a backend counts as frozen (about 15 s). */
const FROZEN_AFTER = 5;

const delay = (ms: number) => new Promise(done => setTimeout(done, ms));

export class BackendManager {
  private child: ChildProcess | undefined;
  private repository: string | undefined;
  private pending: Promise<EnsureOutcome> | undefined;
  private stderr: string[] = [];

  constructor(private readonly options: ManagerOptions) {}

  get managedRepository(): string | undefined { return this.alive() ? this.repository : undefined; }

  alive(): boolean { return !!this.child && this.child.exitCode === null && this.child.signalCode === null; }

  /** Make sure a GIRA backend for `repository` answers on `endpoint`, starting one if needed. Concurrent calls share one start. */
  async ensure(endpoint: string, repository: string): Promise<EnsureOutcome> {
    while (this.pending) {
      try { await this.pending; } catch { /* the next attempt reports its own error */ }
    }
    const run = this.ensureRetrying(endpoint, repository);
    this.pending = run;
    try { return await run; } finally { if (this.pending === run) { this.pending = undefined; } }
  }

  /**
   * A backend that is shutting down closes its port first and gives up the database up to 10 s later (it finishes the
   * running scan); two windows can also start at the same moment. Both look like "database in use" and pass by themselves.
   */
  private async ensureRetrying(endpoint: string, repository: string): Promise<EnsureOutcome> {
    const deadline = Date.now() + (this.options.lockRetryMs ?? 15000);
    for (;;) {
      try { return await this.ensureOnce(endpoint, repository); } catch (error) {
        const locked = error instanceof LauncherError && error.code === 'BACKEND_EXITED' && this.stderr.some(line => DATABASE_IN_USE.test(line));
        if (!locked || Date.now() >= deadline) { throw error; }
        this.options.log('Another GIRA backend still owns the database; trying again…');
        await delay(Math.min(2000, this.options.lockRetryMs ?? 2000));
      }
    }
  }

  async restart(endpoint: string, repository: string): Promise<EnsureOutcome> {
    await this.stop(endpoint);
    return this.ensure(endpoint, repository);
  }

  async stop(endpoint?: string): Promise<void> {
    const child = this.child;
    this.child = undefined;
    if (!child || child.exitCode !== null || child.signalCode !== null) { return; }
    const ended = new Promise<void>(done => child.once('exit', () => done()));
    child.kill();
    // Outside Windows the first signal asks politely and a running scan can hold the process; then end it for good.
    const timer = setTimeout(() => { child.kill('SIGKILL'); }, 5000);
    await Promise.race([ended, delay(8000)]);
    clearTimeout(timer);
    if (endpoint) { await this.waitUntilFree(endpoint); }
  }

  private probe(endpoint: string, token: string | undefined): Promise<Probe> {
    return probe(endpoint, token, this.options.fetchImpl ?? fetch, this.options.probeTimeoutMs, this.options.repositoryProbeTimeoutMs);
  }

  private async ensureOnce(endpoint: string, repository: string): Promise<EnsureOutcome> {
    const { secrets, log } = this.options;
    const platform = this.options.platform ?? process.platform;
    const key = `session:${endpoint}`;
    let token = await secrets.get(key);
    const ours = this.alive();
    let found = await this.probe(endpoint, token);
    for (let i = 1; found.state === 'busy' && i < FROZEN_AFTER; i++) {
      await delay(this.options.pollMs ?? 500);
      found = await this.probe(endpoint, token);
    }
    if (found.state === 'ready' && sameRepository(found.rootPath, repository, platform)) { return ours ? 'running' : 'external'; }
    // Healthy, only its Git calls are slow: never stop it for that.
    if (found.state === 'slow' && ours && this.repository && sameRepository(this.repository, repository, platform)) { return 'running'; }
    if (found.state !== 'none') {
      if (!ours) {
        if (found.state === 'ready') {
          throw new LauncherError('PORT_IN_USE', `Another GIRA backend on ${endpoint} serves ${found.rootPath}, not this workspace. `
            + 'Stop it, or turn off gira.backend.autoStart to use it.');
        }
        if (found.state === 'unauthorized') {
          throw new LauncherError('TOKEN_MISMATCH', `A GIRA backend you started yourself is running on ${endpoint} with a different token. `
            + 'Stop it so GIRA can start its own, or run "GIRA: Set Session Token".');
        }
        if (found.state === 'busy' || found.state === 'slow') {
          throw new LauncherError('PORT_IN_USE', `The program on ${endpoint} does not answer. If it is a leftover GIRA backend, `
            + 'end python.exe (backend.sprint2_api) in Task Manager, then run "GIRA: Restart Backend".');
        }
        throw new LauncherError('PORT_IN_USE', `Another program is using ${endpoint}. Free the port or change gira.serviceUrl.`);
      }
      log(found.state === 'busy' ? `The backend stopped answering. Restarting it for ${repository}…` : `Restarting the backend for ${repository}…`);
      await this.stop(endpoint);
    } else if (ours) {
      await this.stop(endpoint); // running but not listening: never start a second one beside it
    }
    const bundle = join(this.options.backendRoot, 'backend', 'sprint2_api.py');
    const requirements = join(this.options.backendRoot, 'requirements.txt');
    if (!existsSync(bundle) || !existsSync(requirements)) {
      throw new LauncherError('BUNDLE_MISSING', `The backend files are missing from the extension (${this.options.backendRoot}). Reinstall GIRA.`);
    }
    const python = await findPython(pythonCandidates(this.options.pythonPath?.(), platform), this.options.runner);
    const exe = await ensureVenv(this.options.storageDir, python, requirements, log, this.options.runner, platform);
    if (!token) {
      token = randomBytes(32).toString('base64url');
      await secrets.store(key, token);
    }
    const port = new URL(endpoint).port || '80';
    log(`Starting backend for ${repository} on ${endpoint}…`);
    this.stderr = [];
    const spawner = this.options.spawner ?? nodeSpawn;
    const child = spawner(exe, ['-m', 'backend.sprint2_api', '--repository', repository, '--port', port, '--exit-with-parent'], {
      // Run outside the extension folder: on Windows a process's working directory cannot be renamed, so a backend started
      // in the extension folder blocks installing a new version (EPERM). Bytecode caches also go to the storage folder.
      // stdin is a pipe we never write to: when the extension host ends, even by a crash or a kill, the OS closes it and
      // the backend (--exit-with-parent) stops instead of holding the port.
      cwd: this.options.storageDir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, GIRA_SESSION_TOKEN: token, PYTHONPATH: this.options.backendRoot, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8',
        PYTHONPYCACHEPREFIX: join(this.options.storageDir, 'pycache') },
    });
    this.child = child;
    this.repository = repository;
    const forward = (chunk: Buffer | string, keep: boolean) => {
      for (const line of String(chunk).split(/\r?\n/)) {
        if (!line.trim()) { continue; }
        log(line);
        if (keep) { this.stderr.push(line); if (this.stderr.length > 60) { this.stderr.shift(); } }
      }
    };
    child.stdin?.on('error', () => { /* the backend exited first; nothing to report here */ });
    child.stdout?.on('data', chunk => forward(chunk, false));
    child.stderr?.on('data', chunk => forward(chunk, true));
    child.on('exit', code => { log(`Backend stopped (exit code ${code ?? 'signal'}).`); });
    child.on('error', error => { log(`Backend could not start: ${error.message}`); });
    await this.waitUntilReady(endpoint, token, repository, child);
    log('Backend ready.');
    return 'started';
  }

  private async waitUntilReady(endpoint: string, token: string, repository: string, child: ChildProcess): Promise<void> {
    const deadline = Date.now() + (this.options.startTimeoutMs ?? 180000);
    const poll = this.options.pollMs ?? 500;
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) {
        this.child = undefined;
        throw new LauncherError('BACKEND_EXITED', `The backend stopped while starting. ${startupError(this.stderr)}`.trim());
      }
      const found = await this.probe(endpoint, token);
      if (found.state === 'slow' || (found.state === 'ready' && sameRepository(found.rootPath, repository, this.options.platform ?? process.platform))) { return; }
      await delay(poll);
    }
    child.kill();
    this.child = undefined;
    throw new LauncherError('BACKEND_TIMEOUT', 'The backend did not become ready in time. See the "GIRA Backend" output for details.');
  }

  private async waitUntilFree(endpoint: string): Promise<void> {
    for (let i = 0; i < 20; i++) {
      if ((await this.probe(endpoint, undefined)).state === 'none') { return; }
      await delay(this.options.pollMs ?? 250);
    }
  }
}
