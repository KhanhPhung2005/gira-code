// Starts the local GIRA backend for the open repository, so users do not run it by hand.
// The backend source ships inside the VSIX (backend-bundle/); on first use a private venv is created in the
// extension's global storage and the pinned runtime packages are installed into it. This module does not import
// `vscode`, so it can be tested with plain Node.
import { spawn as nodeSpawn, execFile, ChildProcess, SpawnOptions } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, rmSync, mkdirSync, realpathSync } from 'node:fs';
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
      const result = await runner(candidate.command, [...candidate.args, '-c', 'import sys; print("%d.%d.%d" % sys.version_info[:3])'], 20000);
      const version = result.stdout.trim();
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

/** Creates (or reuses) the private venv. It is rebuilt when the requirements or the Python minor version change. */
export async function ensureVenv(storageDir: string, python: FoundPython, requirementsPath: string,
  log: (line: string) => void, runner: Runner = runProcess, platform: NodeJS.Platform = process.platform): Promise<string> {
  const minor = python.version.split('.').slice(0, 2).join('.');
  const stamp = createHash('sha256').update(readFileSync(requirementsPath)).update(`python-${minor}`).digest('hex');
  const venvDir = join(storageDir, 'backend-venv');
  const marker = join(venvDir, 'gira-requirements.sha256');
  const exe = venvPython(venvDir, platform);
  if (existsSync(exe) && existsSync(marker) && readFileSync(marker, 'utf8').trim() === stamp) { return exe; }
  log(`Preparing the backend environment with Python ${python.version} (first run only; needs internet)…`);
  rmSync(venvDir, { recursive: true, force: true });
  mkdirSync(storageDir, { recursive: true });
  const created = await runner(python.command, [...python.args, '-m', 'venv', venvDir], 180000);
  if (created.code !== 0 || !existsSync(exe)) {
    throw new LauncherError('VENV_FAILED', `Could not create the Python environment: ${tail(created.stderr || created.stdout)}`);
  }
  log('Installing backend packages (fastapi, pydantic, uvicorn, numpy)…');
  const installed = await runner(exe, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', '-r', requirementsPath], 900000);
  if (installed.code !== 0) {
    throw new LauncherError('PIP_FAILED', `Installing backend packages failed: ${tail(installed.stderr || installed.stdout)}`);
  }
  writeFileSync(marker, stamp + '\n', 'utf8');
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

export type Probe = { state: 'none' } | { state: 'unauthorized' } | { state: 'ready'; rootPath: string } | { state: 'other' };

/** What is listening on the endpoint: nothing, a GIRA backend we can use (and for which repository), or something else. */
export async function probe(endpoint: string, token: string | undefined, fetchImpl: typeof fetch = fetch): Promise<Probe> {
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const get = async (path: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try { return await fetchImpl(`${endpoint}${path}`, { headers, redirect: 'error', signal: controller.signal }); }
    finally { clearTimeout(timer); }
  };
  let health: Response;
  try { health = await get('/api/v1/health'); } catch { return { state: 'none' }; }
  if (health.status === 401) { return { state: 'unauthorized' }; }
  if (!health.ok) { return { state: 'other' }; }
  try {
    const body = await health.json() as Record<string, unknown>;
    if (body.engine_mode !== 'git-python-sprint2') { return { state: 'other' }; }
    const repository = await get('/api/v1/repository');
    if (repository.status === 401) { return { state: 'unauthorized' }; }
    const info = await repository.json() as Record<string, unknown>;
    return typeof info.root_path === 'string' ? { state: 'ready', rootPath: info.root_path } : { state: 'other' };
  } catch { return { state: 'other' }; }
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
}

export type EnsureOutcome = 'external' | 'running' | 'started';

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
    const run = this.ensureOnce(endpoint, repository);
    this.pending = run;
    try { return await run; } finally { if (this.pending === run) { this.pending = undefined; } }
  }

  async restart(endpoint: string, repository: string): Promise<EnsureOutcome> {
    await this.stop(endpoint);
    return this.ensure(endpoint, repository);
  }

  async stop(endpoint?: string): Promise<void> {
    const child = this.child;
    this.child = undefined;
    if (!child || child.exitCode !== null) { return; }
    child.kill();
    if (endpoint) { await this.waitUntilFree(endpoint); }
  }

  private async ensureOnce(endpoint: string, repository: string): Promise<EnsureOutcome> {
    const { secrets, log } = this.options;
    const platform = this.options.platform ?? process.platform;
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const key = `session:${endpoint}`;
    let token = await secrets.get(key);
    const ours = this.alive();
    const found = await probe(endpoint, token, fetchImpl);
    if (found.state === 'ready' && sameRepository(found.rootPath, repository, platform)) { return ours ? 'running' : 'external'; }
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
        throw new LauncherError('PORT_IN_USE', `Another program is using ${endpoint}. Free the port or change gira.serviceUrl.`);
      }
      log(`Restarting the backend for ${repository}…`);
      await this.stop(endpoint);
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
        if (keep) { this.stderr.push(line); if (this.stderr.length > 20) { this.stderr.shift(); } }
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
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const deadline = Date.now() + (this.options.startTimeoutMs ?? 60000);
    const poll = this.options.pollMs ?? 500;
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) {
        this.child = undefined;
        throw new LauncherError('BACKEND_EXITED', `The backend stopped while starting. ${tail(this.stderr.join('\n'), 6)}`.trim());
      }
      const found = await probe(endpoint, token, fetchImpl);
      if (found.state === 'ready' && sameRepository(found.rootPath, repository, this.options.platform ?? process.platform)) { return; }
      await delay(poll);
    }
    child.kill();
    this.child = undefined;
    throw new LauncherError('BACKEND_TIMEOUT', 'The backend did not become ready in time. See the "GIRA Backend" output for details.');
  }

  private async waitUntilFree(endpoint: string): Promise<void> {
    const fetchImpl = this.options.fetchImpl ?? fetch;
    for (let i = 0; i < 20; i++) {
      if ((await probe(endpoint, undefined, fetchImpl)).state === 'none') { return; }
      await delay(this.options.pollMs ?? 250);
    }
  }
}
