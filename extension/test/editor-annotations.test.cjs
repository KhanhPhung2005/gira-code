const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const disk = new Map();
let hoverProvider;
let enabled = true;
const listeners = {};
const on = name => handler => { listeners[name] = handler; return { dispose() {} }; };
let typeId = 0;
const vscode = {
  ThemeColor: class { constructor(id) { this.id = id; } },
  Range: class { constructor(start, end) { this.start = start; this.end = end; } },
  Hover: class { constructor(contents) { this.contents = contents; } },
  MarkdownString: class { constructor(value) { this.value = value; } },
  ConfigurationTarget: { Global: 1 },
  window: {
    visibleTextEditors: [],
    createTextEditorDecorationType: () => ({ id: ++typeId, dispose() {} }),
    onDidChangeVisibleTextEditors: on('visible'),
  },
  languages: { registerHoverProvider: (_selector, provider) => { hoverProvider = provider; return { dispose() {} }; } },
  workspace: {
    onDidChangeTextDocument: on('change'), onDidSaveTextDocument: on('save'), onDidChangeConfiguration: on('config'),
    getConfiguration: () => ({ get: (_key, fallback) => enabled ?? fallback, update: async (_k, value) => { enabled = value; } }),
    fs: { readFile: async uri => { if (!disk.has(uri.fsPath)) { throw new Error('ENOENT'); } return disk.get(uri.fsPath); } },
  },
};
const original = Module._load;
Module._load = function (name, ...args) { return name === 'vscode' ? vscode : original.call(this, name, ...args); };
const { AnnotationController } = require('../out/editorAnnotations.js');
Module._load = original;
const { gitBlobId } = require('../out/annotations.js');

const root = path.resolve('/tmp/gira-repo');
function editorFor(relative, text, { dirty = false, version = 1 } = {}) {
  const fsPath = path.join(root, ...relative.split('/'));
  const lines = text.split('\n');
  const decorations = new Map();
  const document = {
    uri: { scheme: 'file', fsPath, toString: () => `file://${fsPath}` }, isDirty: dirty, version,
    lineCount: lines.length, lineAt: i => ({ range: { end: { line: i, character: lines[i].length } } }),
  };
  return { document, decorations, setDecorations(type, items) { decorations.set(type.id, items); } };
}
const flush = () => new Promise(resolve => setTimeout(resolve, 10));
const texts = editor => [...editor.decorations.values()].flat().map(d => d.renderOptions.after.contentText);
const source = 'import os\ndef run(x):\n    if x:\n        return 1\n    return 0\n';
const scan = blob => ({
  root: { fsPath: root }, commit: 'f'.repeat(40),
  files: [{ path: 'pkg/a.py', blob_id: blob, churn: 50, touching_commits: 4, contributor_count: 2 }],
  functions: [{ file_path: 'pkg/a.py', qualified_name: 'run', start_line: 2, end_line: 5, raw_complexity: 2, priority_percentile: 1 }],
  priority: { 'pkg/a.py': { rank: 1, top: true } },
});

test('matching snapshot shows file and function annotations plus hovers', async () => {
  const editor = editorFor('pkg/a.py', source);
  disk.set(editor.document.uri.fsPath, Buffer.from(source.replace(/\n/g, '\r\n')));  // CRLF checkout
  vscode.window.visibleTextEditors = [editor];
  const controller = new AnnotationController();
  controller.set(scan(gitBlobId(Buffer.from(source))));
  await flush();
  const shown = texts(editor);
  assert.ok(shown.some(t => /GIRA #1\/1 · Top 20%, review first · churn 50/.test(t)), shown.join(' | '));
  assert.ok(shown.some(t => t === 'GIRA: complexity 2 · top 10% of functions'));
  const hover = await hoverProvider.provideHover(editor.document, { line: 1 });
  assert.equal(hover.contents.value, "**Simple function: complexity 2 (limit 15)**\n\n- File: changes often.");
  assert.equal(await hoverProvider.provideHover(editor.document, { line: 3 }), undefined);
  controller.dispose();
});

test('edited or unsaved files hide line annotations and explain why', async () => {
  const blob = gitBlobId(Buffer.from(source));
  const edited = editorFor('pkg/a.py', 'x = 1\n' + source);
  disk.set(edited.document.uri.fsPath, Buffer.from('x = 1\n' + source));
  vscode.window.visibleTextEditors = [edited];
  const controller = new AnnotationController();
  controller.set(scan(blob));
  await flush();
  assert.deepEqual(texts(edited), [`GIRA: this file differs from scanned commit ${'f'.repeat(12)}; annotations are hidden. Save the file or scan again to update.`]);
  assert.equal(await hoverProvider.provideHover(edited.document, { line: 1 }), undefined);

  const dirty = editorFor('pkg/a.py', source, { dirty: true, version: 2 });
  disk.set(dirty.document.uri.fsPath, Buffer.from(source));
  vscode.window.visibleTextEditors = [dirty];
  listeners.change({ document: dirty.document });
  await flush();
  assert.equal(texts(dirty).length, 1);
  assert.match(texts(dirty)[0], /annotations are hidden/);
  controller.dispose();
});

test('files outside the scan, a cleared scan, or disabled setting show nothing', async () => {
  const outside = editorFor('../elsewhere/a.py', source);
  const unscanned = editorFor('pkg/b.py', source);
  vscode.window.visibleTextEditors = [outside, unscanned];
  const controller = new AnnotationController();
  controller.set(scan(gitBlobId(Buffer.from(source))));
  await flush();
  assert.deepEqual([...texts(outside), ...texts(unscanned)], []);

  const editor = editorFor('pkg/a.py', source);
  disk.set(editor.document.uri.fsPath, Buffer.from(source));
  vscode.window.visibleTextEditors = [editor];
  controller.refreshVisible();
  await flush();
  assert.ok(texts(editor).length > 0);
  assert.equal(await controller.toggle(), false);
  await flush();
  assert.deepEqual(texts(editor), []);
  enabled = true;
  controller.set(undefined);
  await flush();
  assert.deepEqual(texts(editor), []);
  controller.dispose();
});
