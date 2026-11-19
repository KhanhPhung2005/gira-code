const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const items = [];
const config = { mode: 'service', serviceUrl: 'http://127.0.0.1:8765' };
const vscode = {
  StatusBarAlignment: { Left: 1 },
  window: { createStatusBarItem: () => {
    const item = { text: '', show() {}, dispose() {} };
    items.push(item);
    return item;
  } },
  workspace: {
    workspaceFolders: [{ uri: { fsPath: 'D:\\repo' } }],
    getConfiguration: () => ({ get: (key, fallback) => config[key] ?? fallback }),
    onDidChangeConfiguration: () => ({ dispose() {} }),
    onDidChangeWorkspaceFolders: () => ({ dispose() {} }),
  },
};
const originalLoad = Module._load;
Module._load = function (name, ...args) { return name === 'vscode' ? vscode : originalLoad.call(this, name, ...args); };
const { GiraStatusBar } = require('../out/status.js');
Module._load = originalLoad;

test('status bar reports verified backend connection, token error and disconnect', async () => {
  const originalFetch = global.fetch;
  let response = { ok: true, status: 200, json: async () => ({ status: 'ready', engine_mode: 'git-python-sprint2' }) };
  global.fetch = async () => response;
  const bar = new GiraStatusBar({ get: async () => 'test-token' });
  try {
    await bar.refresh();
    assert.match(items.at(-1).text, /Connected/);
    bar.scanning();
    assert.match(items.at(-2).text, /Scanning/);
    bar.ready();
    assert.match(items.at(-2).text, /Ready/);
    response = { ok: false, status: 401 };
    await bar.refresh();
    assert.match(items.at(-1).text, /Invalid Token/);
    global.fetch = async () => { throw new Error('offline'); };
    await bar.refresh();
    assert.match(items.at(-1).text, /Disconnected/);
  } finally { bar.dispose(); global.fetch = originalFetch; }
});
