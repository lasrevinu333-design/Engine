import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {nativeAudioSequencePins as pins,validateNativeAudioSequencePins,withoutNativeAudioSequence,normalizeCurrentNativeAudioSequence} from './native-audio-sequence-source-boundary.mjs';
import {withoutPairedAudioRegistry} from './paired-audio-registry-source-boundary.mjs';
import {normalizeCurrentNativeScheduleWire} from './native-schedule-wire-source-boundary.mjs';
import {normalizeClockNavigationForComparison} from './current-gps-qualification-source-boundary.mjs';
import {readReviewedProviderRelease} from '../mobile/scripts/custodial-provider-release-policy.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');let checks=0;
// These later reviewed owners changed beyond the frozen audio-sequence delta.
// Match their complete comparison input; the original delta must still refuse
// those bytes. The SDK/registry assertions below use the shipping sources.
const laterInputs=Object.freeze({
  "mobile/scripts/custodial-android-manifest-security.mjs": "d96f80a4966758cd01e4963352b5c968edc45594adde3b471c2dff3a9b423929",
  "mobile/scripts/custodial-provider-storage-tests.mjs": "e9fef56361232f0185b7507993cb07b8e06df485f98efdf0e988ca1ac1ccae35",
  "mobile/plugins/custodial-native-vault/android/src/main/java/org/memphiszoo/custodial/vault/NativeProviderAudioSequence.java": "242fbb1e09138a864c77bdbb6b35d1cbf920cecc80d719a3664674eff67a2833",
  "mobile/plugins/custodial-native-vault/android/src/main/java/org/memphiszoo/custodial/vault/AndroidProviderAudioSurface.java": "16f6e3d7b580f9c8af8451c98ba5e01e7d2ac7ab8ab61fc9fe857e61674f080b",
  "mobile/plugins/custodial-native-vault/android/src/main/java/org/memphiszoo/custodial/vault/CustodialProviderAudioService.java": "f70e12fe07dfe633582bfbe2e23933e087eeb98df3a4f524a978282cdb813903"
});
function checkLater(path,source){
 assert.equal(sha(source),laterInputs[path],path);checks++;
 assert.notEqual(sha(source+' '),laterInputs[path]);checks++;
}
for(const row of pins.files){
 const current=normalizeCurrentNativeScheduleWire(row.path,normalizeClockNavigationForComparison(row.path,read(row.path)));if(laterInputs[row.path]){
  checkLater(row.path,current);assert.throws(()=>withoutNativeAudioSequence(row.path,current));checks++;
  continue;
 }assert.equal(sha(current),row.current_sha256);checks++;
 const prior=withoutNativeAudioSequence(row.path,current);assert.equal(sha(prior),row.prior_sha256);checks++;
 assert.equal(withoutNativeAudioSequence(row.path,prior),prior);checks++;
 assert.equal(normalizeCurrentNativeAudioSequence(row.path,current),prior);checks++;
 for(const bad of [current+' ',current.slice(1),current.replace(row.hunks[0].after[0],row.hunks[0].after[0]+' ')]){
  assert.notEqual(bad,current,'negative mutation actually applied');checks++;
  assert.throws(()=>withoutNativeAudioSequence(row.path,bad));checks++;
  assert.equal(normalizeCurrentNativeAudioSequence(row.path,bad),bad);checks++;
 }
}
for(const row of pins.additions){
 const source=normalizeCurrentNativeScheduleWire(row.path,normalizeClockNavigationForComparison(row.path,read(row.path)));
 if(laterInputs[row.path])checkLater(row.path,source);
 else {assert.equal(sha(withoutPairedAudioRegistry(row.path,source)),row.sha256);checks++;}
}
for(const edit of [x=>x.extra=true,x=>x.files.reverse(),x=>x.files.pop(),x=>x.files[0].current_sha256='a'.repeat(64),x=>x.additions.pop(),x=>x.files[0].hunks.pop()]){const bad=structuredClone(pins);edit(bad);assert.throws(()=>validateNativeAudioSequencePins(bad));checks++;}
const dir='mobile/plugins/custodial-native-vault/android/src/main/java/org/memphiszoo/custodial/vault/';
const sdk=read(dir+'AndroidProviderAudioSurface.java'),host=read(dir+'CustodialProviderAudioService.java'),runtime=read(dir+'CustodialNativeRuntime.java'),owner=read(dir+'NativeProviderRuntimeOwner.java');
for(const regex of [/isIgnoringBatteryOptimizations\(app.getPackageName\(\)\)/,/info.getForegroundServiceType\(\)!=ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK/,/setOnUtteranceProgressListener[\s\S]*!=TextToSpeech.SUCCESS/,/int result=manager\.requestAudioFocus\(focus\);\s*focused=result==AudioManager\.AUDIOFOCUS_REQUEST_GRANTED/,/authority.perform\(\(\)->/,/manager\.abandonAudioFocusRequest\(focus\)==AudioManager\.AUDIOFOCUS_REQUEST_GRANTED/,/speechPending\|\|!u.equals\(utterance\)/]){assert.match(sdk,regex);checks++;}
assert.doesNotMatch(sdk,/setStreamVolume|setStreamMute|turnScreenOn|bringToForeground|requestIgnoreBatteryOptimizations|setDefaultEngine|ACTION_INSTALL_TTS_DATA/);checks++;
assert.match(host,/startForeground\(ID,notice,ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK\)/);checks++;
assert.match(host,/return START_NOT_STICKY/);checks++;
assert.match(read(dir+'NativeProviderAudioAdmission.java'),/REVIEWED_AUDIO_RELEASES=NativeProviderReviewedAudioReleases.entries\(\)/);checks++;
const releases=JSON.parse(read('mobile/plugins/custodial-native-vault/android/src/provider-reviewed-releases.json')).releases;
assert.deepEqual(releases.map(r=>r.version_code),[81,82,83,84,85,86,87,88]);checks++;
for(const r of releases){const ticket=readReviewedProviderRelease('mobile/plugins/custodial-native-vault',{versionCode:r.version_code,versionName:r.version_name,required:true});assert.equal(ticket.audioProfileCount,1);checks++;}
assert.match(runtime,/NativeProviderAudioAdmission.compiled\(app,clock\)==null/);checks++;
assert.match(owner,/new NativeProviderClaims\(journal,audio==null,owner->attachmentEpoch\(/);checks++;
assert.match(read(dir+'AndroidProviderNotifications.java'),/nativeAudio&&\(actual.getSound\(\)!=null\|\|actual.shouldVibrate\(\)\)/);checks++;
console.log(JSON.stringify({status:'NATIVE_AUDIO_SEQUENCE_COMPLETE_SOURCE_PASS',checks,pairedReleases:releases.length,actualPlayback:false,apk:false,independentReview:false}));
