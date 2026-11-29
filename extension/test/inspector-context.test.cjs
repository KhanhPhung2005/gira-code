const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

test('Inspector sidebar navigates and host sends repository metadata without token', async () => {
  const commands = new Map(), panelMessages = [], sidebarMessages = [];
  let sidebarProvider, sidebarReceive, configListener, configuredRevision = 'c8ff4e17';
  const webview = {
    html: '', asWebviewUri: uri => `vscode-resource:${uri.fsPath}`,
    postMessage: message => { panelMessages.push(message); return Promise.resolve(true); },
    onDidReceiveMessage() {},
  };
  const api = {
    ViewColumn: { One: 1 },
    Uri: { file: fsPath => ({ fsPath }), joinPath: (uri, ...parts) => ({ fsPath: path.join(uri.fsPath, ...parts) }) },
    workspace: {
      workspaceFolders: [{ name: 'repo', uri: { fsPath: 'D:\\repo', scheme: 'file' } }],
      getConfiguration: () => ({ get: (key, fallback) => key === 'serviceUrl' ? 'http://127.0.0.1:8765' : key === 'revision' ? configuredRevision : fallback }),
      onDidChangeConfiguration: listener => { configListener = listener; return { dispose() {} }; },
    },
    commands: {
      registerCommand: (name, handler) => { commands.set(name, handler); return { dispose() {} }; },
      executeCommand: async (name, ...args) => commands.get(name)?.(...args),
    },
    window: {
      createOutputChannel: () => ({ appendLine() {}, dispose() {} }),
      createWebviewPanel: () => ({ webview, reveal() {}, onDidDispose() {} }),
      registerWebviewViewProvider: (_, provider) => { sidebarProvider = provider; return { dispose() {} }; },
    },
  };
  const originalLoad = Module._load;
  const originalFetch = global.fetch;
  const modulePath = require.resolve('../out/extension');
  delete require.cache[modulePath];
  let activate;
  try {
    Module._load = function (name, ...args) { return name === 'vscode' ? api : originalLoad.call(this, name, ...args); };
    ({ activate } = require(modulePath));
  } finally { Module._load = originalLoad; }
  global.fetch = async url => ({ ok: true, status: 200, json: async () =>
    url.endsWith('/health') ? { status: 'ready', engine_mode: 'git-python-sprint2', pilot_model_enabled: false, ml_ranking: 'experimental' } :
      { root_path: 'D:\\repo', full_commit_hash: 'a'.repeat(40), branch: 'main', shallow: false,
        configuration: { exclusions: ['.venv'], max_files: 2000 }, warnings: [] } });
  try {
    activate({ subscriptions: [], extensionUri: { fsPath: path.resolve(__dirname, '..') },
      secrets: { get: async () => 'private-token', store: async () => {} } });
    await commands.get('gira.showReport')();
    await commands.get('gira.refreshContext')();
    const context = panelMessages.find(message => message.command === 'repository' && message.status === 'ready');
    assert.equal(context.branch, 'main');
    assert.equal(context.fullCommitHash, 'a'.repeat(40));
    assert.doesNotMatch(JSON.stringify(context), /private-token/);
    // The dashboard Revision box starts from gira.revision and follows a changed setting.
    assert.ok(panelMessages.some(message => message.command === 'configuredRevision' && message.revision === 'c8ff4e17'));
    configuredRevision = 'b6a75dcb';
    configListener({ affectsConfiguration: section => section === 'gira.revision' });
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(panelMessages.some(message => message.command === 'configuredRevision' && message.revision === 'b6a75dcb'));
    const sidebarWebview = { html: '', options: {}, postMessage: message => { sidebarMessages.push(message); return Promise.resolve(true); },
      onDidReceiveMessage: handler => { sidebarReceive = handler; } };
    sidebarProvider.resolveWebviewView({ webview: sidebarWebview });
    await sidebarReceive({ command: 'ready' });
    assert.ok(sidebarMessages.some(message => message.command === 'workspace' && message.path === 'D:\\repo'));
    // Before any scan the sidebar says the rankings are ready, not that a ranking is being shown.
    assert.equal(sidebarMessages.filter(message => message.command === 'state').at(-1).ml, 'available');
    assert.match(sidebarWebview.html, /Rankings ready: scan to view/);
    await sidebarReceive({ command: 'navigate', tab: 'inspection' });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(panelMessages.at(-1), { command: 'navigate', tab: 'inspection' });
  } finally { global.fetch = originalFetch; }
});
