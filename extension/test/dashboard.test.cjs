const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const messages = [];
const commands = [];
const opened = [];
const notices = [];
let receive;
const webview = {
  html: '',
  asWebviewUri: uri => `vscode-resource:${uri.fsPath}`,
  postMessage: message => { messages.push(message); return Promise.resolve(true); },
  onDidReceiveMessage: handler => { receive = handler; },
};
const vscode = {
  ViewColumn: { One: 1 },
  Uri: {
    file: fsPath => ({ fsPath }),
    joinPath: (base, ...parts) => ({ fsPath: path.join(base.fsPath, ...parts) }),
  },
  Range: class { constructor(line) { this.line = line; } },
  workspace: {
    workspaceFolders: [{ uri: { fsPath: 'D:\\work\\repo' } }],
    openTextDocument: async uri => { opened.push(uri.fsPath); return uri; },
  },
  commands: { executeCommand: async (...args) => { commands.push(args); } },
  window: {
    activeTextEditor: undefined,
    createWebviewPanel: () => ({ webview, reveal() {}, onDidDispose() {} }),
    showTextDocument: async (_document, options) => { opened.push(options.selection.line); },
    showInformationMessage: message => { notices.push(message); },
    showWarningMessage: () => {},
  },
};
const original = Module._load;
Module._load = function (name, ...args) { return name === 'vscode' ? vscode : original.call(this, name, ...args); };
const { DashboardPanel } = require('../out/dashboard.js');
Module._load = original;

test('dashboard loads built assets and routes Scan through the extension host', async () => {
  const root = path.resolve(__dirname, '..');
  const panel = DashboardPanel.show({ fsPath: root });
  assert.match(webview.html, /vscode-resource:/);
  assert.doesNotMatch(webview.html, /src="\.\/assets\//);
  await receive({ command: 'ready' });
  assert.equal(messages.at(-1).command, 'workspace');
  await receive({ command: 'scan', revision: 'HEAD' });
  assert.deepEqual(commands.at(-1), ['gira.scan', 'HEAD']);
  panel.result({ scan_id: 'test', files: [] }, { fsPath: 'D:\\work\\repo' });
  assert.equal(messages.at(-1).command, 'result');
  await receive({ command: 'openFile', path: '../outside.py', line: 1 });
  assert.deepEqual(commands.at(-1), ['gira.scan', 'HEAD']);
});

for (const session of ['', '/github/' + 'b'.repeat(32)]) {
test('inspection requests only scanned paths and validates pinned source identity', async () => {
  const panel = DashboardPanel.show({ fsPath: path.resolve(__dirname, '..') });
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ scan_id: 'scan-1', full_commit_hash: 'a'.repeat(40),
      path: 'sample.py', content: 'x = 1\n' }) };
  };
  try {
    panel.result({ scan_id: 'scan-1', full_commit_hash: 'a'.repeat(40), files: [{ path: 'sample.py' }] },
      session ? undefined : { fsPath: 'D:\\work\\repo' }, { endpoint: 'http://127.0.0.1:8765' + session, token: 'secret' });
    await receive({ command: 'source', path: '../secret.py' });
    assert.equal(calls.length, 0);
    await receive({ command: 'source', path: 'sample.py' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'http://127.0.0.1:8765' + session + '/api/v1/scans/scan-1/source?path=sample.py');
    assert.match(calls[0].url, /\/api\/v1\/scans\/scan-1\/source\?path=sample.py$/);
    assert.equal(calls[0].options.headers.Authorization, 'Bearer secret');
    assert.equal(messages.at(-1).command, 'source');
    assert.equal(messages.at(-1).scanId, 'scan-1');
  } finally { global.fetch = originalFetch; }
});

}
test('dashboard keeps local Open separate from pinned Code Warnings',async()=>{
  const panel=DashboardPanel.show({fsPath:path.resolve(__dirname,'..')});
  panel.result({scan_id:'local',files:[{path:'sample.py'}]}, {fsPath:'D:\\work\\repo'});
  await receive({command:'openFile',path:'sample.py',line:7});
  assert.equal(opened.at(-2),path.join('D:\\work\\repo','sample.py'));
  assert.equal(opened.at(-1),6);
  const count=commands.length;
  await receive({command:'openFile',path:'../secret.py',line:1});
  assert.equal(commands.length,count);
  assert.equal(opened.length,2);
  await receive({command:'codeWarnings'});
  assert.deepEqual(commands.at(-1),['gira.showCodeWarnings']);
  panel.result({scan_id:'remote',files:[{path:'sample.py'}]},undefined,
    {endpoint:'http://127.0.0.1:8765/github/'+'c'.repeat(32),token:'secret'});
  await receive({command:'openFile',path:'sample.py',line:7});
  assert.equal(opened.length,2);
  assert.match(notices.at(-1),/Code Warnings/);
});
