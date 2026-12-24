// First start on a new machine, using the files of a built VSIX and nothing else (no VS Code needed):
//   python -m zipfile -e gira.vsix unpacked
//   node tools/smoke_vsix.cjs unpacked/extension [path to python]
// It creates the private environment, starts the service for a small repository, scans it, opens every tab's data,
// restarts, and checks that the service stops when VS Code goes away. Any failure ends with exit code 1.
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const extension = path.resolve(process.argv[2] ?? '');
const pythonPath = process.argv[3];
const L = require(path.join(extension, 'out', 'backendLauncher.js'));
const { findGitRoot } = require(path.join(extension, 'out', 'gitRoot.js'));

const wait = ms => new Promise(done => setTimeout(done, ms));
const step = (name, detail = '') => console.log(`ok  ${name} ${detail}`);
const children = [];

function freePort() {
  return new Promise((done, fail) => {
    const server = net.createServer().on('error', fail);
    server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => done(port)); });
  });
}

/** Exit code of `child`, or undefined when it still runs after `ms`. */
function exited(child, ms) {
  if (child.exitCode !== null || child.signalCode !== null) { return Promise.resolve(child.exitCode ?? child.signalCode); }
  return Promise.race([new Promise(done => child.once('exit', (code, signal) => done(code ?? signal))), wait(ms).then(() => undefined)]);
}

function makeRepository(folder) {
  const git = (...args) => execFileSync('git', ['-C', folder, '-c', 'user.name=T', '-c', 'user.email=t@example.test', ...args], { stdio: 'pipe' });
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  git('init', '-q');
  for (let i = 1; i <= 3; i++) {
    fs.writeFileSync(path.join(folder, 'src', 'tệp.py'), `def f(x):\n${'    if x:\n        return 1\n'.repeat(i)}    return 2\n`);
    fs.writeFileSync(path.join(folder, 'data.py'), `D = "${'0123456789abcdef'.repeat(240)}"\n`.repeat(40 * i)); // long hex lines
    git('add', '.'); git('commit', '-q', '-m', `fix bug ${i}`);
  }
}

async function main() {
  // A space and non-ASCII letters, as in many Windows user names.
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gira Nguyễn Văn Á '));
  const repository = path.join(home, 'dự án');
  makeRepository(repository);
  const root = await findGitRoot(repository);
  assert.equal(root.kind, 'ok');

  const found = await L.findPython(L.pythonCandidates(pythonPath));
  step('python', found.version);
  const storage = path.join(home, 'Code storage'), log = [], secrets = new Map();
  const endpoint = `http://127.0.0.1:${await freePort()}`;
  const manager = new L.BackendManager({
    storageDir: storage, backendRoot: path.join(extension, 'backend-bundle'), log: line => log.push(line), pythonPath: () => pythonPath,
    secrets: { get: async key => secrets.get(key), store: async (key, value) => { secrets.set(key, value); } },
    spawner: (command, args, options) => {
      options.env.LOCALAPPDATA = options.env.HOME = path.join(home, 'data');
      const child = spawn(command, args, options); children.push(child); return child;
    },
  });
  try {
    let started = Date.now();
    assert.equal(await manager.ensure(endpoint, root.root), 'started');
    step('first start', `${Date.now() - started} ms`);

    const call = async (route, body) => {
      const response = await fetch(endpoint + route, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
        headers: { Authorization: `Bearer ${secrets.get(`session:${endpoint}`)}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(120000) });
      return { status: response.status, body: await response.json() };
    };
    const { body: info } = await call('/api/v1/repository');
    const submitted = await call('/api/v1/scans', { repository_id: info.repository_id, revision: 'HEAD', reuse_completed: false });
    assert.equal(submitted.status, 202, JSON.stringify(submitted.body));
    const scan = `/api/v1/scans/${submitted.body.scan_id}`;
    let state; started = Date.now();
    do { await wait(200); state = (await call(scan)).body; }
    while (['accepted', 'running'].includes(state.status) && Date.now() - started < 120000);
    assert.equal(state.status, 'completed', JSON.stringify(state));
    step('scan', `${Date.now() - started} ms`);

    // A three-commit repository is too small for the rankings; a clear 409 is the right answer there.
    const routes = { '/result': 200, '/functions?limit=100': 200, '/code-health': 200, '/security': 200, '/bugfix-candidates': 200,
      '/review-priority': 200, '/ml-ranking': 409, '/defect-probability': 409,
      [`/source?path=${encodeURIComponent('src/tệp.py')}`]: 200, [`/findings?path=${encodeURIComponent('src/tệp.py')}`]: 200 };
    await Promise.all(Object.entries(routes).map(async ([route, expected]) => {
      const answer = await call(scan + route);
      assert.equal(answer.status, expected, `${route}: ${JSON.stringify(answer.body).slice(0, 300)}`);
      if (route === '/security') { assert.equal(answer.body.error, null, JSON.stringify(answer.body.error)); }
    }));
    step('every tab has data');
    const many = await Promise.all(Array.from({ length: 100 }, () => call(`${scan}/code-health`)));
    assert.ok(many.every(answer => answer.status === 200));
    step('100 parallel requests');

    assert.equal(await manager.ensure(endpoint, root.root), 'running');
    for (let i = 0; i < 3; i++) { assert.equal(await manager.restart(endpoint, root.root), 'started'); }
    step('3 restarts');

    // numpy loading while the parent pipe is watched froze 0.5.4 on Windows.
    const python = await L.ensureVenv(storage, found, path.join(extension, 'backend-bundle', 'requirements.txt'), () => {});
    const numpy = spawn(python, ['-c', 'import time; from types import SimpleNamespace; from backend.sprint2_api import watch_parent; '
      + 'watch_parent(SimpleNamespace(should_exit=False)); time.sleep(0.5); import numpy'],
    { cwd: storage, stdio: ['pipe', 'ignore', 'inherit'], env: { ...process.env, PYTHONPATH: path.join(extension, 'backend-bundle') } });
    children.push(numpy);
    assert.equal(await exited(numpy, 60000), 0, 'numpy froze or crashed while stdin was watched');
    step('numpy loads while the parent is watched');

    const service = children[children.length - 2];
    service.stdin.destroy(); // what the OS does when the extension host dies
    assert.equal(await exited(service, 20000), 0, 'the service must stop when VS Code goes away');
    step('the service stops with VS Code');
    assert.ok(!log.some(line => /Traceback|Fatal Python error/.test(line)), 'traceback in the service log');
  } catch (error) {
    console.error(log.slice(-60).join('\n'));
    throw error;
  } finally {
    for (const child of children) { if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await exited(child, 5000); } }
    try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* temporary folder; nothing to fail for */ }
  }
}

main().then(() => { console.log('VSIX smoke test passed'); process.exit(0); }, error => { console.error(error); process.exit(1); });
