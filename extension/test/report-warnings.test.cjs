const test=require('node:test');
const assert=require('node:assert/strict');
const {renderReport}=require('../out/report.js');
const result={scan_id:'scan',revision:'HEAD',full_commit_hash:'a'.repeat(40),feature_schema_version:'file-python-s2-v3',files:[],warnings:[],
 functions:[{file_path:'discount.py',qualified_name:'calculate_discount',start_line:1,end_line:7,raw_complexity:3}]};
test('legacy report links to allowed snapshot commands with encoded arguments',()=>{
 const html=renderReport(result,'repo',false);
 assert.match(html,/href="command:gira.showCodeWarnings"/);
 const url=html.match(/href="command:gira.openReviewedSource\?([^"]+)"/)[1];
 assert.deepEqual(JSON.parse(decodeURIComponent(url)),['discount.py',1]);
 assert.doesNotMatch(renderReport(result,'repo',true),/href="command:/);
 assert.doesNotMatch(renderReport(result,'repo',false,'Old report'),/href="command:/);
});
