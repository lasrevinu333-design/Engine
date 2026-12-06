import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {withoutRemovalTransport} from './native-removal-source-boundary.mjs';
import {assertNativeBaseline,sourceSha256} from './native-source-baselines.mjs';
import {withoutProviderInterval} from './provider-interval-source-boundary.mjs';
import {normalizeCurrentFirstAudio} from './native-first-audio-source-boundary.mjs';
import {assertBoundCurrentProviderSource} from './current-provider-comparison-source-boundary.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const base='df679151ac0384fb6974c6eab2aba07a210d7b9f';
const path='mobile/plugins/custodial-native-vault/android/src/main/java/org/memphiszoo/custodial/vault/VaultEngine.java';
// Historical destructive/expiry mutations keep their genuine F6 source view.
// Actual current Java is bound first; current removal-refusal cases run below.
const currentEngine=readFileSync(new URL('../'+path,import.meta.url),'utf8');
assertBoundCurrentProviderSource('VaultEngine.java',currentEngine);
const engine=normalizeCurrentFirstAudio('VaultEngine.java',currentEngine);
if (process.argv.includes('--new-removal-preflight-only')) {
 const bridge=readFileSync(new URL('../mobile/src/custodial/bridge.js',import.meta.url),'utf8');
 const security=readFileSync(new URL('../mobile/src/custodial/native-security.js',import.meta.url),'utf8');
 const plugin=readFileSync(new URL('../mobile/plugins/custodial-native-vault/android/src/main/java/org/memphiszoo/custodial/vault/CustodialNativeVaultPlugin.java',import.meta.url),'utf8');
 const start=bridge.indexOf('  async function removeEnrollment() {'),end=bridge.indexOf('  async function cancelPendingEnrollment()',start);
 assert(start>=0&&end>start);
 const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
 const run=new AsyncFunction('credentialStore','nativeVault','nativeCustodialRemovalPreflight',
   'nativeCustodialRemoveEnrollment','browserCredentialTransport','responseError',
   'let removalInFlight=null;'+bridge.slice(start,end)+'return removeEnrollment();');
 let intents=0,effects=0;const error=Object.assign(Error('Original admission required'),{code:'custodial_native_removal_inventory_admission_required'});
 await assert.rejects(run({removeEnrollment(){intents++;}},true,async()=>{throw error},async()=>{effects++},null,()=>{}),e=>e===error);
 assert.equal(intents,0);assert.equal(effects,0);
 const wrapperStart=security.indexOf('export async function nativeCustodialRemovalPreflight() {'),wrapperEnd=security.indexOf('export async function nativeCustodialRemoveEnrollment(',wrapperStart);
 assert(wrapperStart>=0&&wrapperEnd>wrapperStart);
 const wrapper=new AsyncFunction('isCustodialNativeVaultPlatform','CustodialNativeVault','securityError',
   security.slice(wrapperStart,wrapperEnd).replace('export ','')+'return nativeCustodialRemovalPreflight();');
 const failure=code=>Object.assign(Error(code),{code});
 await assert.rejects(wrapper(()=>true,{},failure),e=>e.code===error.code);
 await assert.rejects(wrapper(()=>false,{},failure),e=>e.code==='custodial_native_vault_required');
 await assert.rejects(wrapper(()=>true,{checkRemovalAdmission:async()=>{throw error}},failure),e=>e===error);
 const native=plugin.slice(plugin.indexOf('public void checkRemovalAdmission('),plugin.indexOf('public void removeEnrollment('));
 assert.match(native,/engine\.requireOriginalRemovalAdmission\(\);[\s\S]*resolve\(call/);
 assert.doesNotMatch(native,/getState\(|recoverLegacy\(|transport\.|gate\.confirm|persistence\.|cipher\./);
 console.log(JSON.stringify({scope:'New exact source bridge/wrapper rejection lifecycle and plugin wiring, not compiled native/manager/physical admission',
   passed:5,failed:0,local_removal_intents:0,removal_effects:0,old_groups_replayed:0,whole_A2_ready:false}));
 process.exit(0);
}
let checks=0;
assertNativeBaseline(base,path,withoutRemovalTransport(withoutProviderInterval('VaultEngine.java',engine)),'removal');checks++;
// Frozen section rejects either a safety mutation or new unreviewed bytes;
// all other engine bytes (including finalization and Start) remain compared.
for(const [from,to] of [
 ['if (Thread.holdsLock(this)) throw concurrent();',''],
 ['if (REMOVAL_FLIGHTS.containsKey(expected)) throw concurrent();',''],
 ['if (!state.equals(persistence.load())) throw concurrent();',''],
 ['if (!latest.equals(state)) throw concurrent();',''],
 ['if (latest.equals(tombstone))','if (latest.removalOperationId.equals(requested))'],
 ['VaultValidation.wipe(credential);','/* omitted */'],
]) {
 const at=engine.indexOf('    /** Removal-only capture/send/settle boundary.');
 assert.ok(engine.slice(at).includes(from));
 assert.throws(()=>withoutRemovalTransport(engine.slice(0,at)+engine.slice(at).replace(from,to)));checks++;
}
for(const [from,to] of [['cipher.destroyKey();','/* no finalization wipe */'],['recoverExpiry(recoverLegacy())','recoverLegacy()']]){
 assert.ok(engine.includes(from));assert.throws(()=>assertNativeBaseline(base,path,withoutRemovalTransport(withoutProviderInterval('VaultEngine.java',engine.replace(from,to))),'removal'));checks++;
}
assert.throws(()=>assertNativeBaseline('unknown',path,engine));checks++;
// Real portable execution of all affected source suites. PATH is empty: a
// local Git-object dependency fails instead of silently using this worktree.
const portableChecks = [
  ['native-readiness-observation-tests.mjs', 'NATIVE_READONLY_READINESS_SOURCE_WIRE_PASS'],
  ['provider-local-owner-contract-tests.mjs', 'PROVIDER_LOCAL_OWNER_SOURCE_CONTRACT_PASS'],
  ['provider-runtime-construction-tests.mjs', 'PROVIDER_RUNTIME_CONSTRUCTION_SOURCE_CONTRACT_PASS'],
  ['provider-registration-contract-tests.mjs', 'PROVIDER_REGISTRATION_SOURCE_CONTRACT_PASS'],
  ['provider-component-contract-tests.mjs', 'PROVIDER_COMPONENT_SOURCE_CONTRACT_PASS'],
  ['cleaning-provider-isolation-tests.mjs', 'PASS_CLEANING_PROVIDER_SOURCE_ISOLATION'],
];
// Each read-only proof still runs in its own process with an empty PATH.
// Bound concurrent inventory reads even when the composition suite calls us.
const execute = promisify(execFile);
const portable = [];
for (let i = 0; i < portableChecks.length; i += 3) {
  const results = await Promise.allSettled(portableChecks.slice(i, i + 3).map(async ([script, marker]) => {
    const {stdout} = await execute(process.execPath, ['scripts/' + script], {
      cwd: root, env: {...process.env, PATH: ''}, encoding: 'utf8',
    });
    assert.ok(stdout.includes(marker), script + ' did not complete its portable proof');
    return script;
  }));
  for (const result of results) {
    if (result.status === 'rejected') throw result.reason;
    portable.push(result.value);
    checks++;
  }
}
const currentRemoval=JSON.parse(execFileSync(process.execPath,['scripts/native-removal-contract-tests.mjs','--new-removal-preflight-only'],{cwd:root,env:{...process.env,PATH:''},encoding:'utf8'}));
assert.equal(currentRemoval.passed,5);assert.equal(currentRemoval.local_removal_intents,0);assert.equal(currentRemoval.removal_effects,0);checks+=5;
console.log(JSON.stringify({status:'NATIVE_REMOVAL_SOURCE_PORTABILITY_PASS',checks,base,
 engine_sha256:sourceSha256(engine),portable,limits:'Bounded source and synthetic concurrency proof only; no policy or provider activation.'}));
