const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { scanStub } = require('../out/stub');
const { renderReport } = require('../out/report');
const fixtures = path.join(__dirname, '..', 'fixtures');
const immediate = async () => {};

test('success follows accepted/running/completed and returns the backend fixture without fake risk scores', async () => {
  const states = [];
  const result = await scanStub(fixtures, 'success', state => states.push(state), immediate);
  assert.deepEqual(states.map(state => state.status), ['accepted', 'running', 'completed']);
  assert.equal(states[1].progress_percent, null);
  assert.equal(result.files[0].risk_score, null);
  assert.equal(result.files[0].functions, null);
  assert.deepEqual(result, JSON.parse(fs.readFileSync(path.join(__dirname, '../../backend/fixtures/api-v1/result-success.json'), 'utf8')));
});

test('empty results render an explicit empty state', async () => {
  const states = [];
  const result = await scanStub(fixtures, 'empty', state => states.push(state), immediate);
  assert.deepEqual(result.files, []);
  assert.equal(states.at(-1).processed_files, 0);
  assert.equal(states.at(-1).total_files, 0);
  assert.match(renderReport(result, 'workspace'), /No Python files/);
});

test('worker failure reports failed and rejects instead of showing success', async () => {
  const states = [];
  await assert.rejects(scanStub(fixtures, 'failure', state => states.push(state.status), immediate), /WORKER_FAILED/);
  assert.deepEqual(states, ['accepted', 'running', 'failed']);
});

test('report escapes untrusted names and clearly labels sample data', async () => {
  const result = await scanStub(fixtures, 'success', () => {}, immediate);
  result.files[0].path = '<script>alert(1)</script>.py';
  result.warnings = [{ message: '<img src=x onerror=alert(1)>' }];
  const html = renderReport(result, '<svg onload=alert(1)>');
  assert.doesNotMatch(html, /<script>|<img|<svg/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /DEMO \/ STUB/);
  assert.doesNotMatch(html, /Risk score/);  // risk_score is hidden from users
});

test('registered command handles no workspace, success, duplicate scans, failure recovery and picker cancellation', async () => {
  const Module = require('node:module');
  const originalLoad = Module._load;
  const commands = new Map();
  const warnings = [], errors = [], notices = [], panels = [], logs = [];
  let scenario = 'success';
  let chosen;
  const folder = { name: 'demo', uri: {} };
  const api = {
    commands: { registerCommand: (name, handler) => { commands.set(name, handler); return { dispose() {} }; } },
    workspace: { workspaceFolders: undefined, getConfiguration: () => ({ get: key => key === 'mode' ? 'stub' : scenario }),
      onDidChangeConfiguration: () => ({ dispose() {} }) },
    ProgressLocation: { Notification: 15 }, ViewColumn: { One: 1 },
    window: {
      showQuickPick: async () => 'Workspace local',
      createOutputChannel: () => ({ appendLine: line => logs.push(line), dispose() {} }),
      showWarningMessage: async message => warnings.push(message),
      showErrorMessage: async message => errors.push(message),
      showInformationMessage: async message => notices.push(message),
      showWorkspaceFolderPick: async () => chosen,
      withProgress: async (_options, run) => run({ report() {} }, { onCancellationRequested: () => ({ dispose() {} }) }),
      createWebviewPanel: () => {
        const panel = { webview: { html: '' }, reveal() {}, dispose() {}, onDidDispose() {} };
        panels.push(panel);
        return panel;
      },
    },
  };
  let activate;
  try {
    Module._load = function(name, ...args) { return name === 'vscode' ? api : originalLoad.call(this, name, ...args); };
    ({ activate } = require('../out/extension'));
  } finally { Module._load = originalLoad; }
  activate({ extensionPath: path.join(__dirname, '..'), subscriptions: [] });
  const scan = commands.get('gira.scan');
  assert.equal(typeof scan, 'function');
  await scan();
  assert.equal(warnings.length, 1);
  assert.equal(panels.length, 0);
  api.workspace.workspaceFolders = [folder];
  const first = scan();
  await scan();
  await first;
  assert.equal(notices.length, 1);
  assert.equal(panels.length, 1);
  assert.match(panels[0].webview.html, /sample.py/);
  const previous = panels[0].webview.html;
  scenario = 'failure';
  await scan();
  assert.equal(errors.length, 1);
  assert.match(panels[0].webview.html, /report from the previous scan/);
  assert.match(panels[0].webview.html, /sample.py/);
  scenario = 'empty';
  await scan();
  assert.match(panels[0].webview.html, /No Python files/);
  assert.equal(panels.length, 1);
  api.workspace.workspaceFolders = [folder, { name: 'second', uri: {} }];
  const beforeCancel = logs.length;
  await scan();
  assert.equal(logs.length, beforeCancel);
  chosen = api.workspace.workspaceFolders[1];
  await scan();
  assert.match(panels[0].webview.html, /second/);
});
