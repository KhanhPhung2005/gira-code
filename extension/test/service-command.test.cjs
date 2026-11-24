const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const { ServiceError } = require('../out/client');
const fixture = require('../../backend/fixtures/api-v1/result-success.json');

test('service command stores token securely, uses workspace/revision, preserves stale report and aborts on cancellation', async () => {
  const commands = new Map(), secrets = new Map(), panels = [], errors = [], infos = [], calls = [];
  let state = 'success', cancel;
  const controllerToken = { isCancellationRequested: false, onCancellationRequested: listener => { cancel = listener; return { dispose() {} }; } };
  const api = {
    workspace: { isTrusted: true, workspaceFolders: [{ name: 'real repo', uri: { scheme: 'file', fsPath: '/repo' } }],
      getConfiguration: () => ({ get: (key, fallback) => key === 'revision' ? 'develop' : fallback }),
      onDidChangeConfiguration: () => ({ dispose() {} }) },
    commands: { registerCommand: (id, callback) => { commands.set(id, callback); return { dispose() {} }; } },
    ProgressLocation: { Notification: 15 }, ViewColumn: { One: 1 },
    window: {
      showQuickPick: async () => 'Workspace local',
      createOutputChannel: () => ({ appendLine() {}, dispose() {} }),
      showInputBox: async options => { assert.equal(options.password, true); return 'test-secret'; },
      showInformationMessage: async message => infos.push(message),
      showWarningMessage: async message => infos.push(message),
      showErrorMessage: async message => errors.push(message),
      withProgress: async (options, run) => { assert.equal(options.cancellable, true); return run({ report() {} }, controllerToken); },
      createWebviewPanel: () => { const panel = { webview: { html: '' }, reveal() {}, dispose() {}, onDidDispose() {} }; panels.push(panel); return panel; },
    },
  };
  const client = { ...require('../out/client'), scanService: async (options, folder, revision, update, signal) => {
    calls.push({ options, folder, revision });
    update({ message: 'Checking repository…' });
    if (state === 'failure') throw new ServiceError('WORKER_FAILED');
    if (state === 'cancel') { cancel(); assert.equal(signal.aborted, true); throw new ServiceError('CANCELLED'); }
    return structuredClone(fixture);
  } };
  const original = Module._load;
  const modulePath = require.resolve('../out/extension'); delete require.cache[modulePath];
  let activate;
  try {
    Module._load = function(name, ...args) { return name === 'vscode' ? api : name === './client' ? client : original.call(this, name, ...args); };
    ({ activate } = require(modulePath));
  } finally { Module._load = original; }
  const subscriptions = [];
  activate({ extensionPath: path.resolve(__dirname, '..'), subscriptions,
    secrets: { get: async key => secrets.get(key), store: async (key, value) => secrets.set(key, value) } });
  await commands.get('gira.scan')();
  assert.equal(secrets.get('session:http://127.0.0.1:8765'), 'test-secret');
  assert.equal(calls[0].options.token, 'test-secret');
  assert.equal(calls[0].folder, '/repo'); assert.equal(calls[0].revision, 'develop');
  assert.doesNotMatch(panels[0].webview.html, /DEMO \/ STUB|test-secret/);
  state = 'failure'; await commands.get('gira.scan')();
  assert.match(panels[0].webview.html, /previous scan/); assert.equal(errors.length, 1);
  state = 'cancel'; await commands.get('gira.scan')();
  assert.match(infos.at(-1), /Stopped waiting/);
  state = 'success'; await commands.get('gira.scan')();
  assert.doesNotMatch(panels[0].webview.html, /previous scan/);
  api.window.showQuickPick = async () => 'GitHub URL';
  api.window.showInputBox = async () => 'https://github.com/pallets/jinja';
  api.workspace.workspaceFolders = undefined;
  await commands.get('gira.scan')();
  assert.equal(calls.at(-1).options.githubUrl, 'https://github.com/pallets/jinja');
  assert.equal(calls.at(-1).folder, '');
  api.workspace.isTrusted = false;
  const before = calls.length; await commands.get('gira.scan')(); assert.equal(calls.length, before);
});
