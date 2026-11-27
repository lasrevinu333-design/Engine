import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';

const source=readFileSync(new URL('../gemini-console.js',import.meta.url),'utf8');
const stop=source.slice(source.indexOf('  function stopResponse()'),source.indexOf('  function toggleBusy('));
for(const [status,saved,expected] of [
  [200,'cancelled','Cancellation confirmed.'],[409,'completed','The saved response is completed.'],
  [409,'failed','The saved response is failed.'],[409,'queued','The saved response is queued.'],
  [503,'generating','Cancellation unconfirmed.'],[200,'wrong original','Cancellation unconfirmed.'],
  [200,'new manager',null],[200,'new stream',null],[403,'revoked','locked'],
]){
  test('original cancellation receipt '+status+' '+saved,async()=>{
    const controller=new AbortController(),binding={},response=Promise.withResolvers();
    let session=binding,requests=0,refresh=0;const statuses=[];
    const state={abort:controller,streamBinding:binding,userMessageId:'fixture-123'};
    const ctx={state,API:'http://localhost/synthetic',sameOriginalManager:b=>b===session,
      originalManagerChanged:()=>new Error('fixture identity changed'),originalStreamHeaders:async()=>({}),
      lock:()=>statuses.push('locked'),setStatus:s=>statuses.push(s),refreshMessages:async guard=>{guard();refresh++;},
      fetch:async(url,init)=>{assert.equal(url,'http://localhost/synthetic/messages/fixture-123/cancel');assert.equal(init.method,'POST');requests++;return response.promise;}};
    const invoke=runInNewContext(stop+'\nstopResponse;',ctx);
    invoke();invoke();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(controller.signal.aborted,true);assert.equal(requests,1);assert.deepEqual(statuses,[]);
    if(saved==='new manager')session={};
    if(saved==='new stream')state.stopAttempt=null;
    response.resolve({status,json:async()=>({ok:status===200,code:status===409?'turn_not_cancelled':'',
      data:{message_id:saved==='wrong original'?'wrong':'fixture-123',state:status===200?'cancelled':saved}})});
    await new Promise(resolve=>setImmediate(resolve));
    if(expected===null)assert.deepEqual(statuses,[]);
    else{assert.equal(statuses.length,1);assert.ok(statuses[0].startsWith(expected));}
    assert.equal(refresh,expected&&expected!=='locked'&&!expected.includes('unconfirmed')?1:0);
  });
}
