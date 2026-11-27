import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import * as fs from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {webcrypto as crypto} from 'node:crypto';
import {publishMessengerAssets} from '../mobile/scripts/publish-messenger-assets.mjs';
const src=name=>fs.readFile(new URL('../'+name,import.meta.url),'utf8');

test('either both complete Messenger assets replace their originals or both originals survive',async()=>{
 for(const failure of ['stage-css','rename-css','none']){
  const directory=await fs.mkdtemp(join(tmpdir(),'messenger-assets-'));
  const names=['chatscope-messenger.js','chatscope-messenger.css'];
  const files=names.map(name=>({path:join(directory,name),contents:Buffer.from(name+'-new')}));
  try{
   for(const name of names)await fs.writeFile(join(directory,name),name+'-old');
   const io={...fs,async writeFile(path,...args){if(failure==='stage-css'&&path.endsWith('.css'))throw Error('test staging failure');return fs.writeFile(path,...args);},
     async rename(from,to){if(failure==='rename-css'&&from.endsWith('.css'))throw Error('test replacement failure');return fs.rename(from,to);}};
   const attempt=publishMessengerAssets(directory,files,io);
   if(failure==='none')await attempt;else await assert.rejects(attempt);
   for(const name of names)assert.equal(await fs.readFile(join(directory,name),'utf8'),name+(failure==='none'?'-new':'-old'));
  }finally{await fs.rm(directory,{recursive:true,force:true});}
 }
});

test('only the current manager can discard their own saved deletion',async()=>{
 const code=await src('mobile/src/chatscope/app.jsx');
 const fn=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)+1));
 const c=vm.createContext({DELETE_OUTBOX_SCHEMA:'chatscope-delete-outbox.v2',hasEmployeeMessagePins:row=>!!row.expected_employee_id});
 vm.runInContext(fn('function deleteOutboxKey','function expectedGenerationOptions'),c);
 const id='c0000000-0000-4000-8000-000000000007',key=c.deleteOutboxKey(id),manager={msg_user_id:id};
 const row={schema_version:'chatscope-delete-outbox.v2',id,user_id:id,device_id:'original'};
 const check=(raw,owner=manager,device='original',name=key)=>c.ownsSavedManagerDeletion(name,raw,owner,device);
 assert.equal(check(JSON.stringify(row)),true);
 for(const value of ['invalid','null','{}',JSON.stringify({...row,expected_employee_id:id}),JSON.stringify({...row,schema_version:'unknown'})])assert.equal(check(value),false);
 assert.equal(check(JSON.stringify(row),{msg_user_id:'other'}),false);
 assert.equal(check(JSON.stringify(row),manager,'other'),false);
 assert.equal(check(JSON.stringify(row),manager,'original',key+'x'),false);
 const discard=fn('  const discardDeleteRecovery','  const deleteThread');
 assert.equal(discard.split('ownsSavedManagerDeletion(').length,3);
 assert.match(discard,/localStorage\.getItem\(key\) !== raw/);
 assert.match(code,/hasPendingDeletion: \(mapped\) => pendingDeletedThreadIds\(mapped\.msg_user_id, currentDeviceId, mapped\)/);
});

test('manager package uses named-manager transport, missing or contradictory native identity holds employee work',async()=>{
 const code=await src('mobile/src/chatscope/app.jsx'),a=code.indexOf('function custodialNativeWriterRequired('),b=code.indexOf('function custodialWorkUnavailable',a);
 const manager={MemphisMobileBuildIdentity:{edition:'manager'},MemphisMobile:{handlesManagerAuthenticationRetry:true,readSession(){}},Capacitor:{isNativePlatform:()=>true}};
 for(const [window,expected] of [[manager,false],[{...manager,MemphisMobile:{}},true],[{...manager,MemphisCustodialSecurity:{native:true}},true],[{...manager,MemphisMobileBuildIdentity:{edition:'custodial'}},true]]){
  const c=vm.createContext({window});assert.equal(vm.runInContext(code.slice(a,b)+'\ncustodialNativeWriterRequired()',c),expected);
 }
});

test('a guest can check an uncertain original after reload and a changed form cannot reuse its ID',async()=>{
 const html=await src('guest-report.html'),start=html.indexOf('    function reportKey('),end=html.indexOf('    function setStatus(',start);
 const saved=new Map(),calls=[],buttons=new Map();let accepted=false,receiptAvailable=false,drop=true;const messages=[];
 const store={getItem:key=>saved.get(key)??null,setItem:(key,v)=>saved.set(key,v),removeItem:key=>saved.delete(key)};
 function open(){
  const fields={};for(const key of ['notes','name','phone','email','severity','issueType'])fields[key]={value:''};
  fields.notes.value='SYNTHETIC ONLY';fields.issueType.value='Litter';fields.form={reset(){}};
  const c=vm.createContext({crypto,TextEncoder,Date,Uint8Array,CONFIG:{API_BASE:'https://fixture.invalid'},
   state:{featureEnabled:true,locationCode:'TEST',lastSubmitAt:0,submitting:false},els:fields,sessionStorage:store,
   document:{getElementById(id){if(!buttons.has(id))buttons.set(id,{disabled:false});return buttons.get(id);}},
   setStatus:(_,message)=>messages.push(message),safe:e=>e.message,loadIssues:async()=>{},fetch:async(url,options)=>{
    const body=JSON.parse(options.body);calls.push({url,body});
    if(url.endsWith('report-status'))return {ok:true,json:async()=>({ok:true,data:{operation_id:body.operation_id,accepted:receiptAvailable&&accepted}})};
    accepted=true;if(drop)throw Error('response lost');
    return {ok:true,json:async()=>({ok:true,data:{report:{operation_id:body.operation_id}}})};
   }});
  vm.runInContext(html.slice(start,end),c);return c;
 }
 const event={preventDefault(){}},first=open();await first.submitReport(event);
 assert.equal(calls.length,1);const original=calls[0].body;assert.ok(saved.size);
 assert.ok(![...saved.values()][0].includes('SYNTHETIC'));
 const next=open();next.els.notes.value='CHANGED';await next.submitReport(event);assert.equal(calls.length,1);
 await next.checkReport();assert.equal(calls.length,2);assert.ok(saved.size);assert.equal(calls[1].body.operation_id,original.operation_id);
 receiptAvailable=true;await next.checkReport();assert.equal(saved.size,0);assert.equal(calls.filter(x=>x.url.endsWith('report-cleanliness')).length,1);assert.match(messages.at(-1),/accepted/);
 const originalTab=open();await originalTab.submitReport(event);const again=calls.at(-1).body;
 drop=false;await open().submitReport(event);assert.deepEqual(calls.at(-1).body,again);assert.equal(saved.size,0);
});


test('a busy thread starts at its current visible horizon and keeps the next tombstone', async () => {
  const source = await src('mobile/src/chatscope/app.jsx');
  const first = source.indexOf('  useEffect(() => {\n    if (!identity?.msg_user_id || !selectedId) return undefined;\n    let stopped = false;');
  const last = source.indexOf('  useEffect(', first + 15);
  assert.ok(first >= 0 && last > first);
  const identity = {msg_user_id:'user'};
  const selectedId = 'thread';
  const history = Array.from({length:2500},(_,i)=>({id:String(i+1)}));
  const cursor = {after:'2026-11-01T08:00:00.123456Z',after_id:'2500'};
  const newer = {after:'2026-11-01T08:00:00.123457Z',after_id:'2499'};
  const reads = [], rendered = [], saved = [];
  let stop, snapshots = 0;
  let complete;
  const observed = new Promise(resolve => { complete=resolve; });
  const c = {
    identity, selectedId, currentDeviceId:'fixture', EMPLOYEE_CONTEXT:true, AbortController,
    ZERO_ID:'0', ZERO_TIME:'1970-01-01', selectedRef:{current:selectedId},identityRef:{current:identity},
    accessEpoch:{current:1},messageCursor:{current:null},mergePendingMessages:rows=>rows,
    setMessages:rows=>rendered.push(...rows), historyRef:{current:{threadId:selectedId,mapped:identity,epoch:1,
      state:{updates(rows){saved.push(...rows);return rows;}}}},
    useEffect(fn){stop=fn();}, async loadMessages(id){assert.equal(id,selectedId);snapshots++;return history.slice(-200);},
    async api(path) {
      const url = new URL(path,'https://fixture.invalid');reads.push(url.searchParams);
      if (reads.length===1) return {meta:{bootstrap:true,next_cursor:cursor},data:[]};
      if (reads.length===2) return {meta:{next_cursor:newer},data:[{id:'2499',is_deleted:true}]};
      complete();return new Promise(()=>{});
    },
  };
  vm.runInNewContext(source.slice(first,last),c);
  await observed;stop();
  assert.equal(reads.length,3);
  assert.equal(reads[0].get('bootstrap'),'1');
  assert.equal(reads[1].has('bootstrap'),false);
  assert.equal(reads[1].get('after'),cursor.after);assert.equal(reads[1].get('after_id'),cursor.after_id);
  assert.equal(reads[2].get('after'),newer.after);assert.equal(reads[2].get('after_id'),newer.after_id);
  assert.equal(snapshots,2);assert.deepEqual(saved,[{id:'2499',is_deleted:true}]);assert.deepEqual(rendered,saved);
});
