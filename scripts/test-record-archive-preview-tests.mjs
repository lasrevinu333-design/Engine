import assert from 'node:assert/strict';
import {prepareTestRecordArchivePreview as preview}from'../manager-test-record-archive-preview.mjs';
const id=n=>`ba000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const selection={session_id:id(1),session_uuid:'synthetic-original'};
const truth={...selection,status:'completed',correction_id:null,current_started_at:'2026-11-14T12:00:00Z',current_ended_at:'2026-11-14T12:05:00Z',current_employee_id:id(2),current_location_id:id(3),current_device_id:id(4),current_employee_name:'Synthetic',current_location_name:'Fixture',raw_private_mail:'MUST_NOT_COPY'};
let checks=0;const run=async patch=>preview({selections:[selection],reason:'Explicit synthetic test record',readTruth:async()=>({...truth}),assertCurrent(){},...patch});
const packet=await run();assert.equal(packet.state,'PREVIEW_ONLY');assert.equal(packet.archive_ready,false);assert.equal(packet.records.length,1);assert.equal(packet.records[0].raw_private_mail,undefined);assert.ok(Object.isFrozen(packet)&&Object.isFrozen(packet.records[0]));assert.ok(packet.preservation_required.includes('native history and queued work'));checks++;
for(const selections of [[],[selection,selection],[{...selection,session_id:'not-id'}],[{...selection,extra:true}]]){await assert.rejects(run({selections}));checks++;}
for(const change of [{status:'active'},{session_uuid:'successor'},{current_employee_id:{}},{current_ended_at:'2026-11-14T11:00:00Z'},{correction_id:'invalid'}]){await assert.rejects(run({readTruth:async()=>({...truth,...change})}));checks++;}
let calls=0;await assert.rejects(run({readTruth:async()=>({...truth,correction_id:++calls===1?null:id(5)})}),/changed/);checks++;
let valid=true;await assert.rejects(run({assertCurrent(){if(!valid)throw Error('withdrawn');},readTruth:async()=>{valid=false;return truth;}}),/withdrawn/);checks++;
const mutable={...selection};const stable=await run({selections:[mutable],readTruth:async()=>{mutable.session_uuid='changed-by-caller';return truth;}});assert.equal(stable.records[0].session_uuid,selection.session_uuid);checks++;
await assert.rejects(run({reason:' '}));checks++;
console.log(JSON.stringify({status:'PASS',checks,actual_writes:0,real_records_selected:0,archive_execution:false,scope:'read-only exact-record preview contract with synthetic data'}));

import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const page=readFileSync(new URL('../operational-insights.js',import.meta.url),'utf8');
const start=page.indexOf('  const archivePanel='),end=page.indexOf("  window.addEventListener('focus'",start);
assert.ok(start>0&&end>start);
const buttons=new Map(),stored=new Map(),requests=[];
const node=()=>({hidden:false,disabled:false,textContent:'',value:'',children:[],append(child){this.children.push(child);},addEventListener(){}});
function element(id){if(!buttons.has(id))buttons.set(id,node());return buttons.get(id);}
const original=id(10),digest='9'.repeat(64),ownerA='fixture-A',expected={preview_id:original,preview_digest:digest};
const selected=new Map([[selection.session_id,selection]]);
let owner=ownerA,reply,refreshes=0;
const context={
 document:{getElementById:element,createElement:node},crypto:{randomUUID:()=>original},
 sessionStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},
 correctionRecoveryBinding:()=>owner,canCorrect:()=>Boolean(owner),archiveSelections:selected,
 dateTime:x=>x,safe:error=>error.message,loadAll:async()=>{refreshes++;},setStatus(){},
 correctionEnvelope:async(path,input)=>{requests.push([path.split('/').at(-1),input.body]);return reply(input.body);}
};
function openPage(){
 return runInNewContext('let archiveGeneration=0,reviewedArchive=null,archiveBusy=false,pageClosed=false;'+page.slice(start,end)+
 ';({act:archiveAction,resume:showPendingArchive,change:()=>archiveGeneration++})',{...context});
}
let ui=openPage();
const prepared={...expected,state:'PREVIEW',reason:'Fixture reason',records:[selection],expires_at:new Date(Date.now()+120000).toISOString()};
element('test-archive-reason').value=prepared.reason;
reply=()=>({...prepared,records:[{...selection,session_uuid:'other'}]});
await ui.act('preview');assert.match(element('test-archive-status').textContent,/does not match/);
await ui.act('confirm');assert.equal(requests.length,1);
reply=()=>prepared;
await ui.act('preview');assert.equal(element('confirm-test-archive').hidden,false);assert.equal(stored.size,0);
ui.change();await ui.act('confirm');assert.equal(requests.length,2);
await ui.act('preview');
owner='fixture-B';await ui.act('confirm');assert.equal(requests.length,3);
owner=ownerA;await ui.act('preview');
reply=()=>{throw Error('unavailable');};await ui.act('confirm');
assert.equal(stored.size,1);assert.match(element('test-archive-status').textContent,/verification/);
assert.deepEqual(JSON.parse([...stored.values()][0]),expected);
ui=openPage();ui.resume();assert.equal(element('check-test-archive').hidden,false);
reply=()=>({...expected,state:'ARCHIVED',archived_count:1});await ui.act('check');
assert.equal(requests.at(-1)[0],'status');assert.equal(requests.filter(([action])=>action==='confirm').length,1);
assert.equal(stored.size,0);assert.equal(refreshes,1);assert.match(element('test-archive-status').textContent,/1 selected/);
console.log('PASS selected-record preview, explicit confirmation, selection and manager changes, interrupted reply and original status after reopen');
