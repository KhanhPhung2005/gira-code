const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const sha = 'a'.repeat(40);
let provider, change, configChange, visibleChange, closeDocument;
let threshold = 15, fetches = [], warnings = [], infos = [], status = [], diagnostics, opened = [];
const disposable = () => ({ dispose() {} });
function uri(scheme, p, query='') { return { scheme, path:p, fsPath:p, query,
  toString() { return scheme + ':' + p + '?' + query; } }; }
function document(u, content) { return { uri:u, text:content, isClosed:false, getText(){return this.text;},
  get lineCount(){return this.text.split('\n').length;}, lineAt(i){return {text:this.text.split('\n')[i]};} }; }
function editor(doc) { return { document:doc, marks:new Map(), setDecorations(type, values){this.marks.set(type,values);} }; }
const vscode = {
 Uri:{from:v=>uri(v.scheme,v.path,v.query),file:p=>uri('file',p)},
 Range:class {constructor(sl,sc,el,ec){Object.assign(this,{sl,sc,el,ec});}},
 MarkdownString:class {constructor(value){if(value!==undefined){this.value=value;}}appendText(text){this.value=text;return this;}appendMarkdown(text){this.value=(this.value??'')+text;return this;}},
 Diagnostic:class {constructor(range,message,severity){Object.assign(this,{range,message,severity});}},
 DiagnosticSeverity:{Error:0,Warning:1},
 languages:{
  createDiagnosticCollection(){diagnostics=new Map();return {set:(u,v)=>diagnostics.set(u.toString(),v),delete:u=>diagnostics.delete(u.toString()),clear:()=>diagnostics.clear(),dispose:()=>diagnostics.clear()};},
  setTextDocumentLanguage:async d=>d,
 },
 workspace:{
  registerTextDocumentContentProvider(s,p){assert.equal(s,'gira-snapshot');provider=p;return disposable();},
  onDidChangeTextDocument(fn){change=fn;return disposable();},
  onDidCloseTextDocument(fn){closeDocument=fn;return disposable();},
  onDidChangeConfiguration(fn){configChange=fn;return disposable();},
  getConfiguration(){return {get:()=>threshold};},
  async openTextDocument(u){return document(u,provider.provideTextDocumentContent(u));},
 },
 window:{
  visibleTextEditors:[],
  createTextEditorDecorationType(options){return {...options,dispose(){}};},
  onDidChangeVisibleTextEditors(fn){visibleChange=fn;return disposable();},
  async showTextDocument(doc){const e=editor(doc);opened.push(e);vscode.window.visibleTextEditors=[e];return e;},
  showWarningMessage:m=>warnings.push(m), showInformationMessage:m=>infos.push(m),
  setStatusBarMessage:m=>{status.push(m);return disposable();},
  showQuickPick:async items=>items[0],
 },
};
const originalLoad=Module._load;
Module._load=function(name,...args){return name==='vscode'?vscode:originalLoad.call(this,name,...args);};
const {CodeWarnings,sameSnapshotText}=require('../out/codeWarnings.js');Module._load=originalLoad;
const originalFetch=global.fetch;
const content='def f(x):\n    if x:\n        return 1\n    return 0\n';
const report={scan_id:'scan-1',full_commit_hash:sha,files:[{path:'sample.py',function_count:1,function_analysis_status:'completed'}]};
const root=path.resolve('fixture-repo');
function reset(){threshold=15;fetches=[];warnings=[];infos=[];status=[];opened=[];vscode.window.visibleTextEditors=[];}
function installFetch(options={}){
 global.fetch=async (url,init)=>{
  fetches.push(url);assert.equal(init.headers.Authorization,'Bearer secret');assert.equal(init.redirect,'error');
  const source=url.includes('/source?');
  const result={scan_id:'scan-1',full_commit_hash:options.badHash?'b'.repeat(40):sha,path:'sample.py',
    ...(source?{content}:{findings_schema_version:'code-findings-v1',complexity_threshold:threshold,
      items:[{rule_id:options.rule??(options.syntax?'GIRA_SYNTAX_ERROR':'GIRA_COMPLEX_FUNCTION'),severity:options.syntax?'error':'warning',
        start_line:options.invalidRange?999:1,end_line:options.invalidRange?1000:4,message:options.syntax?'invalid syntax':'Prioritize review; not a confirmed defect.'}]})};
  return {ok:true,json:async()=>result};
 };
}
const flush=async()=>{for(let i=0;i<6;i++)await new Promise(resolve=>setImmediate(resolve));};

test('snapshot markers use GitHub session, readonly provider, hover and Problems',async()=>{
 reset();installFetch();const c=new CodeWarnings();
 try{
  c.setReport(report,{endpoint:'http://127.0.0.1:8765/github/'+'b'.repeat(32),token:'secret'});
  await c.open('sample.py',3);
  assert.equal(opened.length,1);assert.equal(opened[0].document.uri.scheme,'gira-snapshot');
  assert.equal(opened[0].document.getText(),content);
  assert.ok(fetches.every(u=>u.includes('/github/'+'b'.repeat(32)+'/api/v1/scans/scan-1/')));
  const d=diagnostics.get(opened[0].document.uri.toString());assert.equal(d[0].severity,1);assert.equal(d[0].code,'GIRA_COMPLEX_FUNCTION');
  assert.equal(d[0].range.el,0);  // a complex function is marked on its first line only
  const marks=[...opened[0].marks.entries()].filter(([,v])=>v.length);assert.equal(marks.length,2);
  const [line]=marks.find(([t])=>t.backgroundColor==='rgba(255, 191, 0, 0.14)')[1];assert.deepEqual([line.range.sl,line.range.el],[0,0]);assert.equal(line.hoverMessage,undefined);  // colour only: the diagnostic carries the hint
  const [body]=marks.find(([t])=>t.borderWidth==='0 0 0 2px')[1];assert.deepEqual([body.range.sl,body.range.el],[1,3]);  // faint tint on the body below the def line
  const before=fetches.length;await c.open('../secret.py');assert.equal(fetches.length,before);
 }finally{c.dispose();global.fetch=originalFetch;}
});

test('local edits hide annotations; undo restores only exact snapshot text',async()=>{
 reset();installFetch();const c=new CodeWarnings();const local=editor(document(uri('file',path.join(root,'sample.py')),content));
 vscode.window.visibleTextEditors=[local];
 try{
  c.setReport(report,{endpoint:'http://127.0.0.1:8765',token:'secret',root:uri('file',root)});await flush();
  assert.equal(diagnostics.get(local.document.uri.toString()).length,1);
  local.document.text='# inserted\n'+content;change({document:local.document,contentChanges:[{}]});await flush();
  assert.equal(diagnostics.has(local.document.uri.toString()),false);assert.equal([...local.marks.values()].flat().length,0);assert.equal(status.length,1);
  local.document.text=content;change({document:local.document,contentChanges:[{}]});await flush();
  assert.equal(diagnostics.get(local.document.uri.toString()).length,1);
  assert.equal(fetches.length,2);
 }finally{c.dispose();global.fetch=originalFetch;}
});

for(const mode of ['badHash','invalidRange'])test('reject '+mode+' without opening or marking another source',async()=>{
 reset();installFetch({[mode]:true});const c=new CodeWarnings();
 try{c.setReport(report,{endpoint:'http://127.0.0.1:8765',token:'secret'});await c.open('sample.py');assert.equal(opened.length,0);assert.equal(warnings.length,1);assert.equal(diagnostics.size,0);}
 finally{c.dispose();global.fetch=originalFetch;}
});

test('syntax findings are errors while changing threshold reloads cached rules',async()=>{
 reset();installFetch({syntax:true});const c=new CodeWarnings();
 try{
  c.setReport(report,{endpoint:'http://127.0.0.1:8765',token:'secret'});await c.open('sample.py');
  assert.equal(diagnostics.get(opened[0].document.uri.toString())[0].severity,0);
  threshold=20;configChange({affectsConfiguration:()=>true});await flush();
  assert.equal(fetches.length,4);assert.ok(fetches.at(-1).includes('complexity_threshold=20'));
 }finally{c.dispose();global.fetch=originalFetch;}
});

test('late source response cannot mark a newer scan',async()=>{
 reset();installFetch();const fetchNow=global.fetch;const gates=[];
 global.fetch=(url,options)=>new Promise(resolve=>gates.push(async()=>resolve(await fetchNow(url,options))));
 const c=new CodeWarnings();
 try{
  c.setReport(report,{endpoint:'http://127.0.0.1:8765',token:'secret'});
  const pending=c.open('sample.py');c.setReport({...report,scan_id:'scan-2'},{endpoint:'http://127.0.0.1:8765',token:'secret'});
  await Promise.all(gates.map(release=>release()));await pending;
  assert.equal(opened.length,0);assert.equal(diagnostics.size,0);
 }finally{c.dispose();global.fetch=originalFetch;}
});

test('newline normalization keeps line ranges valid on Windows without ignoring code edits',()=>{
 assert.equal(sameSnapshotText('a\r\nb\r\n','a\nb\n'),true);
 assert.equal(sameSnapshotText('a\rb\r','a\nb\n'),true);
 assert.equal(sameSnapshotText('a\nb\n','a\n# new\nb\n'),false);
});

for(const rule of ['GIRA_UNREACHABLE_CODE','GIRA_NESTED_TEST'])test('display '+rule+' independently of complexity threshold',async()=>{
 reset();installFetch({rule});const c=new CodeWarnings();
 try{
  c.setReport(report,{endpoint:'http://127.0.0.1:8765',token:'secret'});await c.open('sample.py');
  const items=diagnostics.get(opened[0].document.uri.toString());
  assert.equal(items[0].code,rule);assert.equal(items[0].severity,1);
 }finally{c.dispose();global.fetch=originalFetch;}
});


test('closing removes Problems; external edits while closed are revalidated on reopen',async()=>{
 reset();installFetch();const c=new CodeWarnings();
 const u=uri('file',path.join(root,'sample.py'));
 const local=editor(document(u,content));vscode.window.visibleTextEditors=[local];
 try{
  c.setReport(report,{endpoint:'http://127.0.0.1:8765',token:'secret',root:uri('file',root)});await flush();
  assert.equal(diagnostics.get(u.toString()).length,1);
  local.document.isClosed=true;closeDocument(local.document);
  vscode.window.visibleTextEditors=[];
  assert.equal(diagnostics.has(u.toString()),false);
  assert.equal([...local.marks.values()].flat().length,0);
  // Các thay đổi trên ổ đĩa ngoài không tạo ra sự kiện onDidChangeTextDocument đối với một tập tin đã đóng.
  const reopened=editor(document(u,'# changed outside editor\n'+content));
  vscode.window.visibleTextEditors=[reopened];visibleChange([reopened]);await flush();
  assert.equal(diagnostics.has(u.toString()),false);
  assert.equal([...reopened.marks.values()].flat().length,0);
  reopened.document.isClosed=true;closeDocument(reopened.document);
  const restored=editor(document(u,content));
  vscode.window.visibleTextEditors=[restored];visibleChange([restored]);await flush();
  assert.equal(diagnostics.get(u.toString()).length,1);
 }finally{c.dispose();global.fetch=originalFetch;}
});

test('late response for closed document cannot overwrite reopened document diagnostics',async()=>{
 reset();installFetch();const fetchNow=global.fetch;const gates=[];
 global.fetch=(url,options)=>new Promise(resolve=>gates.push(async()=>resolve(await fetchNow(url,options))));
 const c=new CodeWarnings();const u=uri('file',path.join(root,'sample.py'));
 const local=editor(document(u,content));vscode.window.visibleTextEditors=[local];
 try{
  c.setReport(report,{endpoint:'http://127.0.0.1:8765',token:'secret',root:uri('file',root)});
  local.document.isClosed=true;closeDocument(local.document);vscode.window.visibleTextEditors=[];
  await Promise.all(gates.map(release=>release()));await flush();
  assert.equal(diagnostics.has(u.toString()),false);
  assert.equal([...local.marks.values()].flat().length,0);
  const reopened=editor(document(u,content));
  vscode.window.visibleTextEditors=[reopened];visibleChange([reopened]);await flush();
  assert.equal(diagnostics.get(u.toString()).length,1);
  // Hàm gọi lại của trình chỉnh sửa cũ không được phép xóa các thông tin chẩn đoán hợp lệ của tài liệu mới.
  visibleChange([local]);await flush();
  assert.equal(diagnostics.get(u.toString()).length,1);
 }finally{c.dispose();global.fetch=originalFetch;}
});

test('warnings carry file-level ranking context and the picker lists Tier 1 first', async () => {
  reset(); installFetch(); const c = new CodeWarnings();
  const { fileContexts } = require('../out/fileContext.js');
  const two = { ...report, files: [{ path: 'other.py', function_count: 0, function_analysis_status: 'completed' }, ...report.files] };
  let picked;
  vscode.window.showQuickPick = async (items, options) => { picked = { items, options }; return items[0]; };
  try {
    c.setReport(two, { endpoint: 'http://127.0.0.1:8765', token: 'secret' });
    const contexts = fileContexts({ 'sample.py': { rank: 1, top: true }, 'other.py': { rank: 2, top: false } },
      { files: { 'sample.py': { rank: 2, top: true, top_factor: 'executable_loc' }, 'other.py': { rank: 1, top: false, top_factor: 'churn' } } });
    c.setRanking('older-scan', new Map());  // ignored: belongs to another scan
    c.setRanking('scan-1', contexts);
    await c.open();
    assert.deepEqual(picked.items.map(i => i.label), ['sample.py', 'other.py']);
    assert.match(picked.items[0].description, /^Tier 1 \(churn \+ ML agree\) · 1 functions$/);
    const d = diagnostics.get(opened[0].document.uri.toString());
    assert.equal(d[0].message, 'Complex function\n• Prioritize review; not a confirmed defect.\n• File: changes often.');
    const markers = [...opened[0].marks.values()].flat();
    assert.ok(markers.every(m => m.hoverMessage === undefined));  // one hint only, from the diagnostic
    c.setReport(two, { endpoint: 'http://127.0.0.1:8765', token: 'secret' });  // a new scan drops the old context
    await c.open('sample.py');
    assert.doesNotMatch(diagnostics.get(opened.at(-1).document.uri.toString())[0].message, /File-level/);
  } finally { c.dispose(); global.fetch = originalFetch; vscode.window.showQuickPick = async items => items[0]; }
});
