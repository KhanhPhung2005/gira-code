const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const L = require('../out/backendLauncher');

const ENDPOINT = 'http://127.0.0.1:8765';
const REPO = path.resolve('/work/repo');

function tempBundle() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gira-launch-'));
  fs.mkdirSync(path.join(root, 'bundle', 'backend'), { recursive: true });
  fs.writeFileSync(path.join(root, 'bundle', 'backend', 'sprint2_api.py'), '');
  fs.writeFileSync(path.join(root, 'bundle', 'requirements.txt'), 'fastapi>=0.115,<1\n');
  return { storage: path.join(root, 'storage'), bundle: path.join(root, 'bundle') };
}

/** A fake backend: answers health/repository for `rootPath` once `up` is true, and checks the bearer token. */
function fakeServer(state) {
  return async (url, init) => {
    if (!state.up) { throw new TypeError('fetch failed'); }
    const auth = init.headers.Authorization;
    if (state.token && auth !== `Bearer ${state.token}`) { return new Response('{}', { status: 401 }); }
    if (url.endsWith('/api/v1/health')) { return Response.json({ status: 'ready', engine_mode: 'git-python-sprint2' }); }
    return Response.json({ root_path: state.rootPath });
  };
}

function fakeChild() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
  child.exitCode = null; child.signalCode = null;
  child.kill = () => { child.signalCode = 'SIGTERM'; child.emit('exit', null); return true; };
  return child;
}

function secretsMap(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, get: async key => map.get(key), store: async (key, value) => { map.set(key, value); } };
}

test('python candidates: explicit path wins; Windows tries py -3 first', () => {
  assert.deepEqual(L.pythonCandidates(' C:/Py/python.exe ', 'win32'), [{ command: 'C:/Py/python.exe', args: [] }]);
  assert.deepEqual(L.pythonCandidates('', 'win32')[0], { command: 'py', args: ['-3'] });
  assert.equal(L.pythonCandidates(undefined, 'linux')[0].command, 'python3');
});

test('version check needs Python 3.12 or newer (the pinned packages need it)', () => {
  assert.equal(L.versionOk('3.12.0'), true);
  assert.equal(L.versionOk('3.15.2'), true);
  assert.equal(L.versionOk('3.11.9'), false);
  assert.equal(L.versionOk('3.10.0'), false);
  assert.equal(L.versionOk('3.9.18'), false);
  assert.equal(L.versionOk('2.7.18'), false);
  assert.equal(L.versionOk('garbage'), false);
});

test('shipped backend requirements pin exact versions, so users get the tested packages', () => {
  const lines = fs.readFileSync(path.join(__dirname, '..', 'backend-requirements.txt'), 'utf8')
    .split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
  assert.ok(lines.length >= 4);
  for (const line of lines) { assert.match(line, /^[A-Za-z0-9_.-]+==[0-9][^\s;]*(\s*;.*)?$/, line); }
  for (const name of ['fastapi', 'pydantic', 'uvicorn', 'numpy']) {
    assert.ok(lines.some(line => line.startsWith(`${name}==`)), name);
  }
});

test('findPython skips missing and too-old interpreters and names them in the error', async () => {
  const runner = async command => {
    if (command === 'py') { throw new Error('ENOENT'); }
    if (command === 'python') { return { code: 0, stdout: '3.8.10\n', stderr: '' }; }
    return { code: 0, stdout: '3.12.4\n', stderr: '' };
  };
  const found = await L.findPython(L.pythonCandidates('', 'win32'), runner);
  assert.equal(found.command, 'python3'); assert.equal(found.version, '3.12.4');
  await assert.rejects(L.findPython([{ command: 'python', args: [] }], runner),
    error => error.code === 'PYTHON_NOT_FOUND' && /python \(3\.8\.10\)/.test(error.message));
});

test('findPython reads the version after the install progress of the Windows Python install manager', async () => {
  const found = await L.findPython([{ command: 'py', args: ['-3'] }],
    async () => ({ code: 0, stdout: 'Downloading: .....OK\r\nExtracting: .....OK\r\n3.15.3\r\n', stderr: '' }));
  assert.equal(found.version, '3.15.3');
});

test('Microsoft Store Python (AppData writes redirected) gets its venv in the home folder, and it is reused', async () => {
  const { storage, bundle } = tempBundle();
  const home = path.join(storage, '..', 'home', '.gira'), venvs = [];
  const runner = async (command, args) => {
    if (args.includes('venv')) {
      const dir = args[args.length - 1]; venvs.push(dir);
      if (dir.startsWith(home)) { const exe = L.venvPython(dir); fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, ''); }
    }
    return { code: 0, stdout: '', stderr: '' };
  };
  const python = { command: 'python', args: [], version: '3.13.1' }, requirements = path.join(bundle, 'requirements.txt');
  const exe = await L.ensureVenv(storage, python, requirements, () => {}, runner, process.platform, home);
  assert.ok(exe.startsWith(home)); assert.equal(venvs.length, 2);
  assert.equal(await L.ensureVenv(storage, python, requirements, () => {}, runner, process.platform, home), exe);
  assert.equal(venvs.length, 2);
});

test('a venv whose base Python was removed is built again', async () => {
  const { storage, bundle } = tempBundle();
  let broken = false, venvs = 0;
  const runner = async (command, args) => {
    if (args.includes('venv')) { venvs++; broken = false; const exe = L.venvPython(args[args.length - 1]); fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, ''); }
    return args.includes('pass') && broken ? { code: 103, stdout: '', stderr: 'No Python at ...' } : { code: 0, stdout: '', stderr: '' };
  };
  const build = () => L.ensureVenv(storage, { command: 'python', args: [], version: '3.13.1' }, path.join(bundle, 'requirements.txt'),
    () => {}, runner, process.platform, path.join(storage, 'home'));
  await build(); await build(); assert.equal(venvs, 1);
  broken = true; await build(); assert.equal(venvs, 2);
});

test('same repository ignores case and trailing separators on Windows only', () => {
  assert.equal(L.sameRepository('D:\\Work\\Repo\\', 'd:\\work\\repo', 'win32'), true);
  assert.equal(L.sameRepository('/work/Repo', '/work/repo', 'linux'), false);
});

test('first start creates the venv, installs packages, stores a new token and passes it to the backend', async () => {
  const { storage, bundle } = tempBundle();
  const calls = [], spawned = [], state = { up: false, rootPath: REPO };
  const runner = async (command, args) => {
    calls.push([command, ...args]);
    if (args.includes('-c')) { return { code: 0, stdout: '3.12.4\n', stderr: '' }; }
    if (args.includes('venv')) {
      const exe = L.venvPython(args[args.length - 1]);
      fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, '');
    }
    return { code: 0, stdout: '', stderr: '' };
  };
  const secrets = secretsMap();
  const manager = new L.BackendManager({ storageDir: storage, backendRoot: bundle, secrets, log() {}, runner, pollMs: 5,
    fetchImpl: fakeServer(state),
    spawner: (command, args, options) => {
      spawned.push({ command, args, options });
      state.token = options.env.GIRA_SESSION_TOKEN; state.up = true;
      return fakeChild();
    } });
  assert.equal(await manager.ensure(ENDPOINT, REPO), 'started');
  assert.ok(calls.some(c => c.includes('venv')), 'venv created');
  assert.ok(calls.some(c => c.includes('pip') && c.includes('install')), 'packages installed');
  const token = secrets.map.get(`session:${ENDPOINT}`);
  assert.ok(token && token.length >= 40, 'token generated and stored');
  assert.equal(spawned.length, 1);
  assert.deepEqual(spawned[0].args, ['-m', 'backend.sprint2_api', '--repository', REPO, '--port', '8765', '--exit-with-parent']);
  // stdin stays an open pipe so the backend sees EOF and stops when the extension host dies (CK-043).
  assert.equal(spawned[0].options.stdio[0], 'pipe');
  assert.equal(spawned[0].options.env.GIRA_SESSION_TOKEN, token);
  // Never inside the extension folder: Windows cannot rename a process's working directory during an update.
  assert.equal(spawned[0].options.cwd, storage);
  assert.equal(spawned[0].options.env.PYTHONPATH, bundle);
  assert.ok(spawned[0].options.env.PYTHONPYCACHEPREFIX.startsWith(storage));
  // Second call: our backend is alive and serves the same repo, nothing new is spawned.
  assert.equal(await manager.ensure(ENDPOINT, REPO), 'running');
  assert.equal(spawned.length, 1);
  // The venv is reused on a later start (marker matches), so pip is not run again.
  const pipRuns = calls.filter(c => c.includes('pip')).length;
  await L.ensureVenv(storage, { command: 'py', args: [], version: '3.12.4' }, path.join(bundle, 'requirements.txt'), () => {}, runner);
  assert.equal(calls.filter(c => c.includes('pip')).length, pipRuns);
});

test('a backend the user started for this repository is reused, not replaced', async () => {
  const { storage, bundle } = tempBundle();
  const state = { up: true, rootPath: REPO, token: 'manual' };
  const manager = new L.BackendManager({ storageDir: storage, backendRoot: bundle, secrets: secretsMap({ [`session:${ENDPOINT}`]: 'manual' }),
    log() {}, fetchImpl: fakeServer(state), runner: async () => { throw new Error('must not run python'); },
    spawner: () => { throw new Error('must not spawn'); } });
  assert.equal(await manager.ensure(ENDPOINT, REPO), 'external');
});

test('a foreign backend on the port is reported, never killed', async () => {
  const { storage, bundle } = tempBundle();
  const base = { storageDir: storage, backendRoot: bundle, log() {}, spawner: () => { throw new Error('must not spawn'); } };
  const other = new L.BackendManager({ ...base, secrets: secretsMap({ [`session:${ENDPOINT}`]: 't' }),
    fetchImpl: fakeServer({ up: true, rootPath: path.resolve('/other'), token: 't' }) });
  await assert.rejects(other.ensure(ENDPOINT, REPO), error => error.code === 'PORT_IN_USE');
  const wrongToken = new L.BackendManager({ ...base, secrets: secretsMap({ [`session:${ENDPOINT}`]: 'old' }),
    fetchImpl: fakeServer({ up: true, rootPath: REPO, token: 'manual' }) });
  await assert.rejects(wrongToken.ensure(ENDPOINT, REPO), error => error.code === 'TOKEN_MISMATCH');
});

test('a backend that exits while starting reports its last error lines', async () => {
  const { storage, bundle } = tempBundle();
  const venvExe = L.venvPython(path.join(storage, 'backend-venv'));
  const runner = async (command, args) => {
    if (args.includes('-c')) { return { code: 0, stdout: '3.12.4\n', stderr: '' }; }
    if (args.includes('venv')) { fs.mkdirSync(path.dirname(venvExe), { recursive: true }); fs.writeFileSync(venvExe, ''); }
    return { code: 0, stdout: '', stderr: '' };
  };
  const manager = new L.BackendManager({ storageDir: storage, backendRoot: bundle, secrets: secretsMap(), log() {}, runner, pollMs: 5,
    fetchImpl: fakeServer({ up: false }),
    spawner: () => {
      const child = fakeChild();
      setTimeout(() => { child.stderr.emit('data', 'ExtractionError: not a Git root\n'); child.exitCode = 1; child.emit('exit', 1); }, 1);
      return child;
    } });
  await assert.rejects(manager.ensure(ENDPOINT, REPO), error => error.code === 'BACKEND_EXITED' && /not a Git root/.test(error.message));
  assert.equal(manager.alive(), false);
});

const CRASH = ['RuntimeError: Another GIRA service is using this SQLite database', 'ERROR:    Application startup failed. Exiting.',
  'Fatal Python error: ', "_enter_buffered_busy: could not acquire lock for <_io.BufferedReader name='<stdin>'>", 'Current thread 0x00000a00'];

test('the start error names the cause, not the interpreter shutdown noise after it', () => {
  assert.match(L.startupError(CRASH), /already using this repository/);
  assert.equal(L.startupError(['Traceback (most recent call last):', 'sqlite3.OperationalError: disk is full', ...CRASH.slice(1)]),
    'sqlite3.OperationalError: disk is full');
  assert.equal(L.startupError(['something odd']), 'something odd');
});

/** Like fakeServer, but while `frozen` it accepts the connection and never answers. */
function freezingServer(state) {
  const answer = fakeServer(state);
  return (url, init) => state.frozen
    ? new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
    : answer(url, init);
}

test('a frozen backend of ours is stopped before a new one starts', async () => {
  const { storage, bundle } = tempBundle();
  const state = { up: false, frozen: false, rootPath: REPO }, children = [];
  const runner = async (command, args) => {
    if (args.includes('venv')) { const exe = L.venvPython(args[args.length - 1]); fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, ''); }
    return { code: 0, stdout: args.includes('-c') ? '3.12.4\n' : '', stderr: '' };
  };
  const manager = new L.BackendManager({ storageDir: storage, backendRoot: bundle, secrets: secretsMap(), log() {}, runner, pollMs: 2,
    probeTimeoutMs: 10, fetchImpl: freezingServer(state),
    spawner: () => {
      assert.ok(children.every(c => c.signalCode), 'the old backend must be gone before the next one starts');
      const child = fakeChild(), kill = child.kill;
      child.kill = () => { state.up = false; state.frozen = false; return kill(); };
      children.push(child); state.up = true;
      return child;
    } });
  assert.equal(await manager.ensure(ENDPOINT, REPO), 'started');
  // A short stall is waited out.
  state.frozen = true; setTimeout(() => { state.frozen = false; }, 15);
  assert.equal(await manager.ensure(ENDPOINT, REPO), 'running');
  assert.equal(children.length, 1);
  state.frozen = true;
  assert.equal(await manager.ensure(ENDPOINT, REPO), 'started');
  assert.equal(children.length, 2);
});

function readyRunner(storage) {
  return async (command, args) => {
    if (args.includes('venv')) { const exe = L.venvPython(args[args.length - 1]); fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, ''); }
    return { code: 0, stdout: args.includes('-c') ? '3.12.4\n' : '', stderr: '' };
  };
}

test('a healthy backend with slow Git calls (large repository) is kept', async () => {
  const { storage, bundle } = tempBundle();
  const children = [];
  const manager = new L.BackendManager({ storageDir: storage, backendRoot: bundle, secrets: secretsMap(), log() {}, runner: readyRunner(), pollMs: 2,
    repositoryProbeTimeoutMs: 10,
    fetchImpl: (url, init) => !children.length ? Promise.reject(new TypeError('fetch failed'))
      : url.endsWith('/health') ? Promise.resolve(Response.json({ status: 'ready', engine_mode: 'git-python-sprint2' }))
      : new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
    spawner: () => { const child = fakeChild(); children.push(child); return child; } });
  assert.equal(await manager.ensure(ENDPOINT, REPO), 'started');
  assert.equal(await manager.ensure(ENDPOINT, REPO), 'running');
  assert.equal(children.length, 1); assert.equal(children[0].signalCode, null);
});

test('a database still owned by a stopping backend is waited for, then reported', async () => {
  for (const failures of [1, Infinity]) {
    const { storage, bundle } = tempBundle();
    const state = { up: false, rootPath: REPO }; let starts = 0;
    const manager = new L.BackendManager({ storageDir: storage, backendRoot: bundle, secrets: secretsMap(), log() {}, runner: readyRunner(), pollMs: 2,
      lockRetryMs: 1000, fetchImpl: fakeServer(state),
      spawner: () => {
        const child = fakeChild();
        if (++starts > failures) { state.up = true; return child; }
        setTimeout(() => { child.stderr.emit('data', CRASH.join('\n')); child.exitCode = 3; child.emit('exit', 3); }, 1);
        return child;
      } });
    if (failures === 1) { assert.equal(await manager.ensure(ENDPOINT, REPO), 'started'); assert.equal(starts, 2); }
    else { await assert.rejects(manager.ensure(ENDPOINT, REPO), /already using this repository/); assert.ok(starts >= 2 && starts < 20); }
  }
});

test('a program that does not answer and is not ours is reported, nothing is started', async () => {
  const { storage, bundle } = tempBundle();
  const manager = new L.BackendManager({ storageDir: storage, backendRoot: bundle, secrets: secretsMap(), log() {}, pollMs: 2, probeTimeoutMs: 5,
    fetchImpl: freezingServer({ frozen: true }), spawner: () => { throw new Error('must not spawn'); } });
  await assert.rejects(manager.ensure(ENDPOINT, REPO), error => error.code === 'PORT_IN_USE' && /does not answer/.test(error.message));
});

test('missing bundled backend gives a clear error', async () => {
  const manager = new L.BackendManager({ storageDir: os.tmpdir(), backendRoot: path.join(os.tmpdir(), 'no-such-bundle'),
    secrets: secretsMap(), log() {}, fetchImpl: fakeServer({ up: false }) });
  await assert.rejects(manager.ensure(ENDPOINT, REPO), error => error.code === 'BUNDLE_MISSING');
});

test('package.json declares the auto-start settings, the restart command and ships the bundle', () => {
  const pkg = require('../package.json');
  const props = pkg.contributes.configuration.properties;
  assert.equal(props['gira.backend.autoStart'].default, true);
  assert.equal(props['gira.pythonPath'].scope, 'machine');
  assert.ok(pkg.contributes.commands.some(c => c.command === 'gira.restartBackend'));
  assert.match(pkg.scripts.compile, /copy-backend\.cjs/);
  const ignore = fs.readFileSync(path.join(__dirname, '..', '.vscodeignore'), 'utf8');
  assert.doesNotMatch(ignore, /backend-bundle/);
});
