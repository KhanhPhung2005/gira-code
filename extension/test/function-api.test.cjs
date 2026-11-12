const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const path = require('node:path');
const { scanService, parseManifest, parseFunctionPage } = require('../out/client');
const { renderReport } = require('../out/report');
const root = path.resolve(__dirname, '../..');
const id = 'd3a29b0f-2ea6-4c38-a497-30c87e441e64', repo = '5f1c2b1a-7c3e-4a5b-9d10-0a1b2c3d4e5f', sha = 'a'.repeat(40);
const policy = 'python-ast-decisions-v1';
function data() {
  const summary = { function_analysis_status: 'completed', reason: null, attempted_files: 1,
    parsed_files: 1, failed_files: 0, syntax_error_files: 0, skipped_files: 0, total_functions: 103 };
  const items = Array.from({length:103}, (_, i) => ({file_path:'sample.py', qualified_name:`f${i}`, definition_index:1,
    start_line:i*2+1, end_line:i*2+2, raw_complexity:1, priority_percentile:null, eligibility:'eligible', reason:null,
    function_policy_version:policy, evidence:[{name:'raw_complexity',value:1,unit:'decision_count_plus_one',
      definition_version:policy,source_kind:'static_analysis',source_revision:sha,window:null}]}));
  const manifest = { result_schema_version:'git-report-s2-v4',feature_schema_version:'file-python-s2-v3',
    scan_id:id,repository_id:repo,full_commit_hash:sha,revision:'HEAD',warnings:[],function_analysis:summary,
    configuration:{history_scope:'all',history_policy:'first-parent-rename50-v1',function_policy:policy},
    files:[{path:'sample.py',added_lines:1,deleted_lines:0,churn:1,touching_commits:1,contributor_count:1,
      loc:206,executable_loc:206,function_count:103,max_complexity:1,relative_churn:1/206,change_frequency:1/90,file_age_days:0,recency_days:0,
      missing_flags:{},risk_score:null,function_analysis_status:'completed'}] };
  return {manifest,items,summary};
}
async function service(t, mode='ok') {
  const {manifest,items,summary} = data(), routes=[];
  const server=http.createServer(async(req,res)=>{
    routes.push(req.url);
    assert.equal(req.headers.authorization,'Bearer test-token');
    let body;
    if(req.url.endsWith('/health')) body={status:'ready',api_version:'v1',engine_mode:'git-python-sprint2'};
    else if(req.url.endsWith('/repository')) body={repository_id:repo,root_path:root,warnings:[]};
    else if(req.method==='POST') {
      let text='';for await(const part of req) text+=part;
      assert.equal(JSON.parse(text).configuration_id,'python-sprint2-v2');
      body={scan_id:id,full_commit_hash:sha,status:'accepted',reused:false};
    } else if(req.url.endsWith('/result')) body=manifest;
    else if(req.url.includes('/functions?')) {
      const next=req.url.includes('cursor=');
      if(next && mode==='hang') return;
      body={function_page_schema_version:'function-page-v1',scan_id:id,full_commit_hash:sha,...summary,
        items:next?items.slice(100):items.slice(0,100),next_cursor:next?null:'opaque/+cursor',warnings:[]};
      if(next && mode==='repeat') {body.items=[items[100]];body.next_cursor='opaque/+cursor';}
      if(next && mode==='duplicate') body.items=[items[0],...items.slice(101)];
      if(next && mode==='short') body.items=[];
      if(next && mode==='wrong-revision') body.full_commit_hash='b'.repeat(40);
      if(next && mode==='error') {res.writeHead(422,{'Content-Type':'application/json'});res.end(JSON.stringify({error:{code:'INVALID_CURSOR'}}));return;}
    } else body={scan_id:id,status:'completed',processed_files:1,total_files:1,progress_percent:100,warnings:[]};
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(body));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  return {routes,options:{endpoint:`http://127.0.0.1:${server.address().port}`,token:'test-token',requestTimeoutMs:300,
    scanTimeoutMs:3000,pollIntervalMs:5}};
}
test('v1 loads 103 functions from separate pages and leaves manifest files unembedded',async t=>{
  const s=await service(t);
  const result=await scanService(s.options,root,'HEAD',()=>{},new AbortController().signal);
  assert.equal(result.functions.length,103);assert.equal(result.files[0].functions,undefined);
  assert.ok(s.routes.every(route=>route.startsWith('/api/v1/')));
  assert.ok(s.routes.includes(`/api/v1/scans/${id}/functions?limit=100&cursor=opaque%2F%2Bcursor`));
  assert.match(renderReport(result,'repo',false),/f102/);
});
for(const mode of ['repeat','duplicate','short','wrong-revision','error','hang']) {
  test(`v1 rejects incomplete page loading: ${mode}`,async t=>{
    const s=await service(t,mode);
    await assert.rejects(scanService(s.options,root,'HEAD',()=>{},new AbortController().signal),
      e=>e.code===(mode==='error'?'INVALID_CURSOR':mode==='hang'?'REQUEST_TIMEOUT':'INVALID_RESPONSE'));
  });
}
test('v1 cancellation stops between function pages',async t=>{
  const s=await service(t),controller=new AbortController();
  await assert.rejects(scanService(s.options,root,'HEAD',event=>{
    if(event.message.includes('100/103')) controller.abort();
  },controller.signal),e=>e.code==='CANCELLED');
  assert.equal(s.routes.filter(route=>route.includes('/functions?')).length,1);
});
test('function contract rejects invalid identity, evidence, percentile and coverage',()=>{
  for(const mutate of [p=>p.items[0].definition_index=0,p=>p.items[0].priority_percentile=98,
    p=>p.items[0].evidence[0].source_revision='b'.repeat(40),p=>p.items[0].evidence[0].value=0,
    p=>p.items[0].file_path='another.py',p=>p.failed_files=1]) {
    const {summary,items}=data();const page={function_page_schema_version:'function-page-v1',scan_id:id,
      full_commit_hash:sha,...summary,items:[items[0]],next_cursor:null,warnings:[]};mutate(page);
    assert.throws(()=>parseFunctionPage(page,id,sha,summary,new Set(['sample.py'])),e=>e.code==='INVALID_RESPONSE');
  }
  const {manifest}=data();manifest.files[0].functions=[];
  assert.throws(()=>parseManifest(manifest,id,repo,sha),e=>e.code==='INVALID_RESPONSE');
});
test('report distinguishes empty, partial, failed and skipped, and escapes warning details',()=>{
  for(const [state,reason,text] of [['completed','NO_FUNCTIONS','Không tìm thấy function'],
    ['partial','INCOMPLETE_FUNCTION_ANALYSIS','chưa đầy đủ'],['failed','ALL_FILES_SYNTAX_ERROR','Không thể phân tích'],
    ['not_run','ALL_FILES_SKIPPED','Không có file đủ điều kiện']]) {
    const {manifest}=data();manifest.functions=[];
    manifest.function_analysis={...manifest.function_analysis,function_analysis_status:state,reason,total_functions:0};
    manifest.warnings=[{message:'<script>',file_path:'<file>',next_action:'<fix>'}];
    const html=renderReport(manifest,'repo',false);
    assert.ok(html.includes(text));assert.ok(html.includes('&lt;file&gt;'));assert.ok(html.includes('&lt;fix&gt;'));
    assert.ok(!html.includes('<script>'));
  }
});
