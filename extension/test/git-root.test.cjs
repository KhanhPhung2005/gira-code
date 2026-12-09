const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { findGitRoot, GIT_ROOT_MESSAGES } = require('../out/gitRoot.js');

const real = p => fs.realpathSync.native(p);
const same = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
function git(cwd, ...args) {
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args],
    { stdio: 'ignore' });
}

test('a repository root, a subfolder of it, a folder without Git and a repository without commits', async () => {
  const base = real(fs.mkdtempSync(path.join(os.tmpdir(), 'gira-root-')));
  const repo = path.join(base, 'repo'), sub = path.join(repo, 'pkg', 'inner'), plain = path.join(base, 'plain'), empty = path.join(base, 'empty');
  for (const dir of [sub, plain, empty]) { fs.mkdirSync(dir, { recursive: true }); }
  git(repo, 'init', '-q');
  fs.writeFileSync(path.join(sub, 'a.py'), 'x = 1\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'first');
  git(empty, 'init', '-q');
  try {
    const atRoot = await findGitRoot(repo);
    assert.equal(atRoot.kind, 'ok');
    assert.ok(same(atRoot.root, repo)); assert.equal(atRoot.subfolder, false);
    const inSub = await findGitRoot(sub);
    assert.equal(inSub.kind, 'ok');
    assert.ok(same(inSub.root, repo), 'a subfolder resolves to its repository root'); assert.equal(inSub.subfolder, true);
    assert.equal((await findGitRoot(plain)).kind, 'not_repo');
    const none = await findGitRoot(empty);
    assert.equal(none.kind, 'no_commits'); assert.ok(same(none.root, empty));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('a missing Git executable is reported as such, not as "not a repository"', async () => {
  const runner = async () => ({ code: null, stdout: '', stderr: 'spawn git ENOENT' });
  assert.equal((await findGitRoot('/any', runner)).kind, 'git_missing');
  const notRepo = async () => ({ code: 128, stdout: '', stderr: 'fatal: not a git repository' });
  assert.equal((await findGitRoot('/any', notRepo)).kind, 'not_repo');
});

test('read-only Git calls disable hooks and fsmonitor', async () => {
  const calls = [];
  await findGitRoot('/any', async (command, args) => { calls.push([command, ...args]); return { code: 128, stdout: '', stderr: '' }; });
  assert.equal(calls[0][0], 'git');
  assert.ok(calls[0].includes('core.fsmonitor=false'));
  assert.ok(calls[0].some(a => a.startsWith('core.hooksPath=')));
  assert.ok(calls[0].includes('rev-parse') && calls[0].includes('--show-toplevel'));
});

test('every problem has a message that says what to do next', () => {
  for (const kind of ['git_missing', 'not_repo', 'no_commits']) {
    assert.match(GIT_ROOT_MESSAGES[kind], /Restart Backend/);
  }
  assert.match(GIT_ROOT_MESSAGES.not_repo, /git clone/);
});

test('a backend that answers 422 on /repository is explained in the dashboard, not shown as unreachable', async () => {
  const Module = require('node:module');
  const commands = new Map(), panelMessages = [];
  const webview = { html: '', asWebviewUri: uri => `vscode-resource:${uri.fsPath}`,
    postMessage: message => { panelMessages.push(message); return Promise.resolve(true); }, onDidReceiveMessage() {} };
  const api = {
    ViewColumn: { One: 1 },
    Uri: { file: fsPath => ({ fsPath }), joinPath: (uri, ...parts) => ({ fsPath: path.join(uri.fsPath, ...parts) }) },
    workspace: {
      workspaceFolders: [{ name: 'repo', uri: { fsPath: 'D:\\repo', scheme: 'file' } }],
      getConfiguration: () => ({ get: (key, fallback) => key === 'serviceUrl' ? 'http://127.0.0.1:8765' : fallback }),
      onDidChangeConfiguration: () => ({ dispose() {} }),
    },
    commands: { registerCommand: (name, handler) => { commands.set(name, handler); return { dispose() {} }; },
      executeCommand: async (name, ...args) => commands.get(name)?.(...args) },
    window: { createOutputChannel: () => ({ appendLine() {}, dispose() {} }),
      createWebviewPanel: () => ({ webview, reveal() {}, onDidDispose() {} }),
      registerWebviewViewProvider: () => ({ dispose() {} }) },
  };
  const originalLoad = Module._load, originalFetch = global.fetch;
  const modulePath = require.resolve('../out/extension');
  delete require.cache[modulePath];
  let activate;
  try {
    Module._load = function (name, ...args) { return name === 'vscode' ? api : originalLoad.call(this, name, ...args); };
    ({ activate } = require(modulePath));
  } finally { Module._load = originalLoad; }
  let code = 'WORKSPACE_NOT_GIT';
  global.fetch = async url => url.endsWith('/health')
    ? { ok: true, status: 200, json: async () => ({ status: 'ready', engine_mode: 'git-python-sprint2' }) }
    : { ok: false, status: 422, json: async () => ({ error: { code, message: 'x' } }) };
  try {
    activate({ subscriptions: [], extensionUri: { fsPath: path.resolve(__dirname, '..') },
      secrets: { get: async () => 'private-token', store: async () => {} } });
    await commands.get('gira.showReport')();
    const last = () => panelMessages.filter(m => m.command === 'repository').pop();
    await commands.get('gira.refreshContext')();
    assert.equal(last().status, 'not_repo'); assert.match(last().message, /git clone/);
    code = 'REVISION_INVALID';
    await commands.get('gira.refreshContext')();
    assert.equal(last().status, 'no_commits'); assert.match(last().message, /no commits/);
    code = 'REPOSITORY_MISMATCH';
    await commands.get('gira.refreshContext')();
    assert.equal(last().status, 'offline'); assert.match(last().message, /Git root/);
  } finally { global.fetch = originalFetch; }
});
