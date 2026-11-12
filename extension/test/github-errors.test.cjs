const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {once}=require('node:events');
const {scanService,explainError}=require('../out/client');
for(const status of [404,405,500]){
 test('GitHub import reports HTTP '+status,async t=>{
  const server=http.createServer((req,res)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify({detail:'Unavailable'}));});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
  await assert.rejects(scanService({endpoint:'http://127.0.0.1:'+server.address().port,token:'test',githubUrl:'https://github.com/pallets/jinja',requestTimeoutMs:1000,scanTimeoutMs:2000,pollIntervalMs:1},'','HEAD',()=>{},new AbortController().signal),e=>e.code===(status===500?'INVALID_RESPONSE':'GITHUB_IMPORT_UNAVAILABLE') && explainError(e).includes(status+' /api/v1/github/repositories'));
 });
}
