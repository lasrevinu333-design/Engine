import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import vm from 'node:vm';

const root = new URL('../',import.meta.url);
const sourceDirectory = process.argv.find(x=>x.startsWith('--source-directory='))?.slice('--source-directory='.length);
const read = name=>readFileSync(sourceDirectory?resolve(sourceDirectory,name):new URL(name,root),'utf8');
const binding=JSON.parse(readFileSync(new URL(sourceDirectory?'scripts/fixtures/current304-schema-source-binding.json':'scripts/fixtures/current311-schema-source-binding.json',root),'utf8'));
const good={version:'release-2026.07.19.custodial-v3.12',contracts:{scan:'scan.v4.snapshot-bound-authority'},release_manifest:{schema:{fingerprint:binding.schema_fingerprint}}};
const cases=[['current',good,true],['prior302',{...good,release_manifest:{schema:{fingerprint:'04e4c3d7abaa71cdf36a164a483ee1fa5efef77ab1711b07a201f515b85248d6'}}},false],['prior298',{...good,release_manifest:{schema:{fingerprint:'432052a95830b4a8550cd6478d766bacc2bbbb4b2dd21d44544b238c70c5f001'}}},false],['missing',{},false],['unknown',{...good,release_manifest:{schema:{fingerprint:'0'.repeat(64)}}},false],['wrong-contract',{...good,contracts:{scan:'unsupported'}},false],['http-failure',good,false],['offline',good,false]];
let passed=0,failed=0;
for(const [name,file,fn] of [['page','index.html','verifyBackendCompatibility'],['worker','memphis-scan-sync.js','verifyWorkerBackendCompatibility']]) {
 const source=read(file);
 const config=name==='page'?source.match(/const CONFIG=(\{[^\n]+?\});/)[1]:source.match(/const CONFIG = (\{[\s\S]*?\n  \});/)[1];
 const body=name==='page'?source.slice(source.indexOf('    async function '+fn+'('),source.indexOf('    async function start()',source.indexOf('    async function '+fn+'('))):source.slice(source.indexOf(`  async function ${fn}(`),source.indexOf('  function resolveDeviceId('));
 assert.ok(body&&config);
 for(const [id,payload,expected] of cases) {
  const changes=[],messages=[];
  const storage={getItem:()=>null,setItem:(k,v)=>changes.push({k,v})};
  const c={URL,Date,console,navigator:{onLine:id!=='offline'},window:{location:{href:'https://fixture.invalid/index.html?backend_version='+good.version,replace:()=>{throw Error('unexpected navigation');}}},localStorage:storage,sessionStorage:storage,
   SCAN_CONTRACT_CACHE_KEY:'fixture-contract',BACKEND_REFRESH_KEY:'fixture-refresh',
   fetch:async()=>{if(id==='offline')throw Error('offline');return {ok:id!=='http-failure',json:async()=>payload};},
   setBuildStamp(){},renderMessageCard:(...args)=>messages.push(args),dispatchStatus:status=>messages.push(status),
   securityErrorIsPause:()=>false,
   safeText:v=>String(v??'').trim(),backendMeetsMinimum:v=>v===good.version,mutateCustodialWork:async task=>task()};
  vm.createContext(c);
  try {
   vm.runInContext(`const CONFIG=${config};\n${body}`,c);
   const result=await c[fn]();
   assert.equal(name==='page'?!result:result,expected,`${name} ${id} acceptance`);
   if(!expected) assert.equal(changes.length,0,'refusal cannot save a compatible cache');
   passed++;
  } catch(e){failed++;console.error(e.message);}
 }
}
const workerSource=read('memphis-scan-sync.js');
const workerBody=workerSource.slice(workerSource.indexOf('  async function verifyWorkerBackendCompatibility('),workerSource.indexOf('  function resolveDeviceId('));
for(const [label,status,error,expected] of (sourceDirectory ? [] : [
 ['HTTP timeout',408,null,'connection-paused'],['rate limit',429,null,'connection-paused'],
 ['database unavailable',500,null,'connection-paused'],['gateway unavailable',503,null,'connection-paused'],
 ['native timeout',0,{code:'custodial_native_network_unavailable'},'connection-paused'],
 ['browser transport',0,new TypeError('Failed to fetch'),'connection-paused'],
 ['owner generation changed',0,{code:'custodial_security_generation_changed'},'security-paused'],
 ['unauthorized',401,null,'compatibility-paused'],['forbidden',403,null,'compatibility-paused'],
 ['unknown code',0,{code:'custodial_storage_unavailable'},'compatibility-paused'],
 ['programming error',0,new TypeError('Cannot read undefined'),'compatibility-paused'],
])) {
 const events=[];let parsed=0;
 const c={CONFIG:{VERSION_URL:'https://fixture.invalid/version'},
  fetch:async()=>{if(error)throw error;return {status,ok:false,json:async()=>{parsed++;return {};}};},
  safeText:v=>String(v??'').trim(),backendMeetsMinimum:()=>false,
  securityErrorIsPause:e=>e?.code==='custodial_security_generation_changed',
  dispatchSecurityPause:p=>events.push({status:'security-paused',reason:p.reason}),dispatchStatus:e=>events.push(e)};
 vm.createContext(c);vm.runInContext(workerBody,c);
 try{assert.equal(await c.verifyWorkerBackendCompatibility(),false,label);assert.equal(events.length,1,label);assert.equal(events[0].status,expected,label);
  if(expected==='connection-paused')assert.equal(parsed,0,'Unavailable compatibility reads must not interpret a schema response');passed++;
 }catch(e){failed++;console.error(e.message);}
}
if (!sourceDirectory) {
 const page=read('index.html');
 const pageCheck=page.slice(page.indexOf('    async function verifyBackendCompatibility('),page.indexOf('    async function start()',page.indexOf('    async function verifyBackendCompatibility(')));
 const pageConfig=page.match(/const CONFIG=(\{[^\n]+?\});/)[1];
 const workerConfig=workerSource.match(/const CONFIG = (\{[\s\S]*?\n  \});/)[1];
 const key='mz_scan_contract_cache:'+good.version;
 const saved=new Map();
 const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
 const common={Date,URL,console:{warn:()=>{}},localStorage:storage,backendMeetsMinimum:v=>v===good.version};
 const first={...common,safeText:v=>String(v??'').trim(),mutateProtectedQueue:async cb=>cb(),
   fetch:async()=>({ok:true,status:200,json:async()=>good})};
 vm.createContext(first);vm.runInContext('const CONFIG='+workerConfig+';'+workerBody,first);
 assert.equal(await first.verifyWorkerBackendCompatibility(true),true);
 const original=saved.get(key);assert.equal(JSON.parse(original).schema_fingerprint,binding.schema_fingerprint);passed++;
 const check={...common,SCAN_CONTRACT_CACHE_KEY:key,BACKEND_REFRESH_KEY:'fixture',sessionStorage:storage,
   navigator:{onLine:true},setBuildStamp(){},renderMessageCard(){},mutateCustodialWork:async cb=>cb()};
 vm.createContext(check);vm.runInContext('const CONFIG='+pageConfig+';'+pageCheck,check);
 const failure=(status,payload=good)=>async()=>({status,ok:status===200,json:async()=>payload});
 for (const [label,fetch,onLine,blocked] of [
   ['Wi-Fi without API',async()=>{throw new TypeError('Failed to fetch');},true,false],
   ['explicit disconnect',async()=>{throw new TypeError('Failed to fetch');},false,false],
   ['native offline',async()=>{throw {code:'custodial_native_network_unavailable'};},true,false],
   ['busy backend',failure(503),true,false],['HTTP timeout',failure(408),true,false],['rate limit',failure(429),true,false],
   ['unauthorized',failure(401),true,true],['forbidden',failure(403),true,true],
   ['security failure offline',async()=>{throw {code:'custodial_security_generation_changed'};},false,true],
   ['program error',async()=>{throw new TypeError('Bad internal state');},false,true],
 ]){
   check.fetch=fetch;check.navigator.onLine=onLine;
   assert.equal(await check.verifyBackendCompatibility(),blocked,label);
   assert.equal(saved.get(key),original,label+' did not extend cache age');passed++;
 }
 for(const [label,overrides] of [['expired',{validated_at:'2000-01-01T00:00:00Z'}],['future',{validated_at:'2199-01-01T00:00:00Z'}],
   ['wrong app',{app_version:'other'}],['wrong schema',{schema_fingerprint:'0'.repeat(64)}],['wrong scan contract',{contract_version:'older'}]]){
   saved.set(key,JSON.stringify({...JSON.parse(original),...overrides}));check.fetch=failure(503);
   assert.equal(await check.verifyBackendCompatibility(),true,label);passed++;
 }
 saved.set(key,original);check.fetch=failure(200,{...good,contracts:{scan:'different'}});
 assert.equal(await check.verifyBackendCompatibility(),true);assert.equal(saved.has(key),false);
 check.fetch=failure(503);assert.equal(await check.verifyBackendCompatibility(),true);passed++;
}
console.log(JSON.stringify({passed,failed,scope:'actual page/worker compatibility functions and config with synthetic version responses; no backend/storage/HTTP/device acceptance'}));
process.exitCode=failed?1:0;
