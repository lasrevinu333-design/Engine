import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {scheduleWirePins,normalizeCurrentNativeScheduleWire} from './native-schedule-wire-source-boundary.mjs';
import {normalizeCurrentLocationCueWording} from './location-cue-wording-source-boundary.mjs';
import {readReviewedProviderRelease} from '../mobile/scripts/custodial-provider-release-policy.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');let checks=0;
for(const row of scheduleWirePins.files){
 const current=readFileSync(row.path,'utf8');assert.equal(sha(normalizeCurrentLocationCueWording(row.path,current)),row.current_sha256);checks++;
 const prior=normalizeCurrentNativeScheduleWire(row.path,current);assert.equal(sha(prior),row.prior_sha256);checks++;
 assert.equal(normalizeCurrentNativeScheduleWire(row.path,prior),prior);checks++;
 assert.equal(Object.isFrozen(row.hunks),true);checks++;
 for(const changed of [current+'\n// unknown\n',current.slice(1)]){assert.equal(normalizeCurrentNativeScheduleWire(row.path,changed),changed);checks++;}
}
const dir='mobile/plugins/custodial-native-vault/android/src/main/java/org/memphiszoo/custodial/vault/';
const plugin='mobile/plugins/custodial-native-vault';
const releases=JSON.parse(readFileSync(plugin+'/android/src/provider-reviewed-releases.json')).releases;
assert.deepEqual(releases.map(r=>r.version_code),[81,82,83,84,85,86,87,88]);checks++;
for(const r of releases){
 const ticket=readReviewedProviderRelease(plugin,{versionCode:r.version_code,versionName:r.version_name,required:true});
 assert.equal(ticket.profileCount,1);assert.equal(ticket.audioProfileCount,1);checks+=2;
}
for(const versionCode of [80,89]){assert.equal(readReviewedProviderRelease(plugin,{versionCode,versionName:'1.0.0'}),null);checks++;}
assert.doesNotMatch(readFileSync(dir+'NativeProviderRuntimeOwner.java','utf8'),/new NativeProviderTime.Profile\(/);checks++;
console.log(JSON.stringify({status:'PASS',checks,exact_source_delta_only:true,old_production_parser_bytes_preserved:true,reviewed_releases:releases.length,actual_browser_or_phone:false}));
