// Exact CURRENT GPS source binding and explicit historical comparison only.
// This is not runtime authority, release admission, or physical-phone proof.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,lstatSync} from 'node:fs';
import {resolve,relative,dirname,basename,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const PROFILE_SHA='5b2d3aad3c8b8de8407a34ceec154bcddbfa14a832fd95dee48ab31fda8592c9';
const DIAGNOSTIC_PROFILE_SHA='3babce12abdf25ee017b5ea03d886ca307a554dad04cbe48720d8ff96b93977f';
const PRESENTATION_PROFILE_SHA='80edd54a897086075c8c07107b11d1a2880056aa323550ece1216b4e31487bc7';
const TERRACOTTA_PROFILE_SHA='a6c9588bc591a676792ceb4376944dd34b01c367cd8519a25a0e8b46ad49c740';
const TIMING_PROFILE_SHA='3ecfd3bcaead83f945fbd86bacc7999097c0f0d7c9d4b117d3cd06651e21a1a7';
const WEB_READINESS_PROFILE_SHA='0a9b95a37e141f71fd89602a1da6ac85c9ebe1c5af1add09fbfe45e77c097dbf';
const STARTUP_MESSENGER_PROFILE_SHA='595a7b1d644d0e4b81ba19b2b1dfa3ede8c6758f9646c748582289b7d23d6149';
const STARTUP_MESSENGER_R21_PROFILE_SHA='1b9b0e0c133fa48cc6e809f85f05fd2d44c5277beb3be2b8a4ec7398a57caea9';
const STARTUP_MESSENGER_R22_PROFILE_SHA='d92fdc03487f177f59ca2abcb18aa3f56830dc7687ea70311d0a55dfe2fee34a';
const BASECAMP_R29_PROFILE_SHA='fea6fea2cd5a080b95e0a0254a821b4b2b5896aa7a47e0e163c088121ebf9ab9';
const BASECAMP_R30_PROFILE_SHA='660a09472a0ac1e3bfb30b0e353f7c86d3f8fea9b81cc7aec0b2582168745acb';
const BASECAMP_R31_PROFILE_SHA='15dce457e6670af79f19743ef5dc1bf1774c47ce188ddc16a5d42b0681965362';
const BASECAMP_R32_PROFILE_SHA='b91700e14714eeb5a51c6bb7bf55c69bc70bd2ea5f93410ef49d005dc87280fd';
const BASECAMP_R33_PROFILE_SHA='89adf20e4c7113ac0f501c0fdf2280d9984452fc8abbcfad0fbe5f7d0bde4e28';
const AUDIT_R42_PROFILE_SHA='df08cff1d914b2a223f52359853c188067d8ae2d3ca37bbc382c4c835d2b7345';
const AUDIT_R44_PROFILE_SHA='b43059ae3b9df60a4718f36d4174ab988d806697e4277d81fda6a0d49ecd805a';
const AUDIT_R44B_PROFILE_SHA='8a924201806837329c1aca9b36de6155c8e80374ba85c1413a9fac88f4f37445';
const AUDIT_R61_PROFILE_SHA='f8471dc55a01ca9ecf3ebe19740371f02bf0ff32587d2726071c3c67ec7e2e10';
const AUDIT_R63_PROFILE_SHA='1a358efdbb52fc2bee116ee1c9ac8bc0d55f844b4c1c96a924e546f4ccd5fe15';
const REPAIR_R79_PROFILE_SHA='534db852fd98c629009207c260ceab485739c2aba5798da55d7cb6fe686baf0f';
const WEEK_PERIMETER_PROFILE_SHA='ca51d5e7df56675d03cf655414a72a001c541fdfa0125b4baf99fabeca0c592c';
const NOTIFICATION_DEADLINE_PROFILE_SHA='8748eeab52880f3edbd3a06a68c7ba91de36448d029fcba2f216d9734b69a5ad';
const NOTIFICATION_PRESENTATION_PROFILE_SHA='002b97402c22029e91bd108a77a191eec11d9d55ea0df05510abf6c772f4c941';
const PROVIDER_STORAGE_PROFILE_SHA='166016cfdf0bb7218ccc6a99ca65f9fc700da9963670d11b9c9a7082ba18443c';
const MESSENGER_VOICE_PROFILE_SHA='8205da75d596a8606ccb32e5c1f22b28325c0c2da5e09e450ec427c836c63d4a';
const MESSENGER_EXPEDITED_PROFILE_SHA='c11825f767737556de3109058085a04a9829f1520c9a7290afb092ad56a21d34';
const INTEGRATION_REPAIR_PROFILE_SHA='4a1829b74c4c68077d8b7b681dda8ec4224cf0906db818217103dacb6242ea46';
const CLOCK_NAVIGATION_PROFILE_SHA='0a79cfcb4b8457a67a0924035b1bfbb2111b4d65bbe60c8a88daaa0bd8fd78f8';
const RETAINED_FEEDBACK_PROFILE_SHA='bfa5fa1084c8953a9243e8469742383717d2b5ec4b8400f0661fe6ff5d5e34cb';
const WEB_LIFECYCLE_PROFILE_SHA='a414732e10fde9ddf4978fd67985984573588198e2c48bbad7181b2b3556dbb3';
const MANAGER_RECOVERY_PROFILE_SHA='190aad455944e05763a647ce2313257a94107f800f7095837afab4c6677a4670';
const STAFFING_TRANSITION_PROFILE_SHA='36197b398477eb4f42fa22d3ca1beeae15eba900e6ce3b2be48eb1b3588d509d';
const PHONE_SETUP_REPAIRS_PROFILE_SHA='2854ee28ab41b016fc2f5ced5f4e74e53b46ce2a34959b1bfd43ee20f109a9b9';
const REMOVAL_PROOFS_PROFILE_SHA='202aa305d7b118f8e05a912c2cac9fe6e1d88245f323e059b029a242c47b271d';
const PILOT_TRANSPORT_PROFILE_SHA='aaf951dab4e7a48fe68c8b67689760b94063a7c7ce60867e02908d32a4db6f4a';
const TEMPLATE_EXTRACTOR_PROFILE_SHA='b21911510a23a08531f73b2ac9039e4e13db1c04c7fc76118be9b3e88d27a350';
const RELEASE_DEPENDENCY_PROFILE_SHA='7bf6fb020819f2d7f9a2bb8dade04b46d9b93da758ad1c9b67398a8906512a18';
const PORTABLE_PROOF_PROFILE_SHA='444dbe75c2fc526e1c0733aaf63990304b2f4a8d46032efff710d780ad0b5776';
const INSPECTION_PRIVACY_PROFILE_SHA='04b81524cb3c98342aa13a2bc0aea080f30a4b3a9577510f33585faf4571614e';
const OWNER_TEST_V89_PROFILE_SHA='e57068cbe15160d0d25a1ee2552a32965139388110e280a9fca9bcdb7e9de4b8';
const CAPTURE_BINDING_PROFILE_SHA='a56823f846fa0d3f6bf0c0ef4834525b9ce2993bc738dd4f218335c00228a458';
const QUEUE_ADMISSION_PROFILE_SHA='3ef81c94f30a86a2bc08eea6f5b741921d86bff585c581c86776ee3761d45c60';
const ACKNOWLEDGED_CAPTURE_PROFILE_SHA='a496e6bffae8dfec0bf39698583db7beae244902720af41eb03db06183169cd9';
const VERIFIED_CAPTURE_PROFILE_SHA='8d9aefd0bd7090c83ce61296f493dabbd5c61816cf24392b7460c646bde578f5';
const POSTREPAIR_DASHBOARD_PROFILE_SHA='9f603eb540b261e97b4d23735ba38b10c5300c9ec4406f7d78483bb65d1f4a25';
const INSIGHTS_ARCHIVE_PROFILE_SHA='eb5af67cb7d2e5e10a292f014bbd9402f40c23fa0aae1b528a263c40d14e9eb0';
const CALLBACK_POLICY_PROFILE_SHA='1b1fa49b44019158475fa9e36f3a700aec2876daab52932f620b9603f3bee82b';
const REMAINING_WEB_PROFILE_SHA='4be25e3adba1a689b9cb19bc094177f36b480a674a412f150a05f211f7a4d8af';
const REMAINING_NATIVE_PROFILE_SHA='dcc0181a68f82b0d80f7186908d98cdb2069bc4313c1f3d357dd739714dd9acb';
const RETIRED_JOBS_PROFILE_SHA='984eecb6a809043e8b2714d611ae0eab10791e9d2ec43ed2090766c074bae016';
const CHECK_ONLY_VISIT_PROFILE_SHA='c97777396935d981e84f3d4aa8e2de7a8501095af7454a012d2b38899f5d794d';
const QUEUE_RECOVERY_PROFILE_SHA='d58b1e39f0f2fd7466621ad7e8b73ada4e768a827fec4f39ffa5c7cc94b10658';
const ENROLLMENT_CLEANUP_PROFILE_SHA='399eadcabb4d432eb65674b31e98906a9dc4eb72071787a62ee31c4f7639f193';
const NFC_HANDOFF_PROFILE_SHA='ee1e8db15852891effbe9ba7bd32ee79d564525f558569035ff8b396f5828518';
const FORM_READINESS_PROFILE_SHA='08bcd91c6a6a5caeed5e1bb3b5d31a403be949caf9ea97d626844787f92bf2f4';
const DASHBOARD_CLOSURE_PROFILE_SHA='a7252a0b3777de9cf5aed4864958a679c861f04f67991e10e38e5af0c111de6c';
const ADMIN_SESSION_PROFILE_SHA='55d2963a08a84613d738d507a7d0f770ba0a0326aaa77d09449d9e22e3e3a850';
const GUEST_ISSUES_PROFILE_SHA='b85be1c4a7a294f5316c90ac8450a636fa86cb766e7c1640a374b422624b31d4';
const EVENTS_VIEW_PROFILE_SHA='f22efbd00228861bc6970cb4eaef1e667883490ea9ab4a8fe1e1801cb891a141';
const WEEKLY_SESSION_PROFILE_SHA='d7a5b48fb64dff35b7b0340216c6a482e42e0da25872fd258c4c3a424e3dbdb2';
const CREDENTIAL_AND_HANDOUT_PROFILE_SHA='82add0f1d7ab9718b97d27a78aeece380cde120e81467664246859913da4efca';
const REMINDER_OPEN_PROFILE_SHA='c028fa7859b3e364a1fcbe463e4e1415a80e2968e06328272bd78a536c801d6e';
const AUDITED_V88_PROFILE_SHA='99f1427db52fa0dd8ba7207464b545145043a03ecd2d7e37aaf63ea276d2ef91';
const BASECAMP_R34_PROFILE_SHA='113e0647421cfbb6b3dc8cfc2a21757e15446f27bd65c64bc150ba41af4a2f36';
const sha=value=>createHash('sha256').update(value).digest('hex');
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export function validateCurrentGpsQualification(value){
 const integrationRepair=[INTEGRATION_REPAIR_PROFILE_SHA,CLOCK_NAVIGATION_PROFILE_SHA,RETAINED_FEEDBACK_PROFILE_SHA,WEB_LIFECYCLE_PROFILE_SHA,MANAGER_RECOVERY_PROFILE_SHA,STAFFING_TRANSITION_PROFILE_SHA,AUDITED_V88_PROFILE_SHA,PHONE_SETUP_REPAIRS_PROFILE_SHA,REMINDER_OPEN_PROFILE_SHA,CREDENTIAL_AND_HANDOUT_PROFILE_SHA,WEEKLY_SESSION_PROFILE_SHA,EVENTS_VIEW_PROFILE_SHA,GUEST_ISSUES_PROFILE_SHA,ADMIN_SESSION_PROFILE_SHA,DASHBOARD_CLOSURE_PROFILE_SHA,FORM_READINESS_PROFILE_SHA,NFC_HANDOFF_PROFILE_SHA,ENROLLMENT_CLEANUP_PROFILE_SHA,QUEUE_RECOVERY_PROFILE_SHA,CHECK_ONLY_VISIT_PROFILE_SHA,RETIRED_JOBS_PROFILE_SHA,REMAINING_NATIVE_PROFILE_SHA,REMAINING_WEB_PROFILE_SHA,CALLBACK_POLICY_PROFILE_SHA,INSIGHTS_ARCHIVE_PROFILE_SHA,POSTREPAIR_DASHBOARD_PROFILE_SHA,VERIFIED_CAPTURE_PROFILE_SHA,ACKNOWLEDGED_CAPTURE_PROFILE_SHA,QUEUE_ADMISSION_PROFILE_SHA,CAPTURE_BINDING_PROFILE_SHA,OWNER_TEST_V89_PROFILE_SHA,INSPECTION_PRIVACY_PROFILE_SHA,PORTABLE_PROOF_PROFILE_SHA,RELEASE_DEPENDENCY_PROFILE_SHA,TEMPLATE_EXTRACTOR_PROFILE_SHA,PILOT_TRANSPORT_PROFILE_SHA,REMOVAL_PROOFS_PROFILE_SHA].includes(sha(JSON.stringify(value)));
 assert.ok(integrationRepair||[PROFILE_SHA,DIAGNOSTIC_PROFILE_SHA,PRESENTATION_PROFILE_SHA,TERRACOTTA_PROFILE_SHA,TIMING_PROFILE_SHA,WEB_READINESS_PROFILE_SHA,STARTUP_MESSENGER_PROFILE_SHA,STARTUP_MESSENGER_R21_PROFILE_SHA,STARTUP_MESSENGER_R22_PROFILE_SHA,BASECAMP_R29_PROFILE_SHA,BASECAMP_R30_PROFILE_SHA,BASECAMP_R31_PROFILE_SHA,BASECAMP_R32_PROFILE_SHA,BASECAMP_R33_PROFILE_SHA,BASECAMP_R34_PROFILE_SHA,AUDIT_R42_PROFILE_SHA,AUDIT_R44_PROFILE_SHA,AUDIT_R44B_PROFILE_SHA,AUDIT_R61_PROFILE_SHA,AUDIT_R63_PROFILE_SHA,REPAIR_R79_PROFILE_SHA,WEEK_PERIMETER_PROFILE_SHA,NOTIFICATION_DEADLINE_PROFILE_SHA,NOTIFICATION_PRESENTATION_PROFILE_SHA,PROVIDER_STORAGE_PROFILE_SHA,MESSENGER_VOICE_PROFILE_SHA,MESSENGER_EXPEDITED_PROFILE_SHA].includes(sha(JSON.stringify(value))),'Exact registered source profile; independent review and runtime admission remain separate');
 assert.equal(value.schema,'custodial.current-gps-source-qualification.v1');
 for(const key of ['runtime_admission','release_admission','native_authority','hardware_acceptance','historical_pins_rewritten'])assert.equal(value[key],false);
 for(const rows of [value.main_java,value.test_java,value.auxiliary,value.legacy_proofs,value.core_sources,...(value.presentation_sources?[value.presentation_sources]:[])]){
  assert.equal(new Set(rows.map(row=>row.path)).size,rows.length,'No duplicate source identity');
  for(const row of rows){assert.ok(!isAbsolute(row.path)&&!row.path.split('/').some(x=>!x||x==='.'||x==='..'));
   assert.match(row.sha256,/^[0-9a-f]{64}$/);assert.ok(Number.isSafeInteger(row.bytes)&&row.bytes>0);}
 }
 assert.equal(value.main_java.length,integrationRepair?195:194);assert.equal(value.test_java.length,integrationRepair||[TIMING_PROFILE_SHA,WEB_READINESS_PROFILE_SHA,STARTUP_MESSENGER_PROFILE_SHA,STARTUP_MESSENGER_R21_PROFILE_SHA,STARTUP_MESSENGER_R22_PROFILE_SHA,BASECAMP_R29_PROFILE_SHA,BASECAMP_R30_PROFILE_SHA,BASECAMP_R31_PROFILE_SHA,BASECAMP_R32_PROFILE_SHA,BASECAMP_R33_PROFILE_SHA,BASECAMP_R34_PROFILE_SHA,AUDIT_R42_PROFILE_SHA,AUDIT_R44_PROFILE_SHA,AUDIT_R44B_PROFILE_SHA,AUDIT_R61_PROFILE_SHA,AUDIT_R63_PROFILE_SHA,REPAIR_R79_PROFILE_SHA,WEEK_PERIMETER_PROFILE_SHA,NOTIFICATION_DEADLINE_PROFILE_SHA,NOTIFICATION_PRESENTATION_PROFILE_SHA,PROVIDER_STORAGE_PROFILE_SHA,MESSENGER_VOICE_PROFILE_SHA,MESSENGER_EXPEDITED_PROFILE_SHA].includes(sha(JSON.stringify(value)))?209:208);
 assert.equal(value.deltas.filter(row=>row.kind==='added'&&row.path.endsWith('.java')).length,integrationRepair||[TIMING_PROFILE_SHA,WEB_READINESS_PROFILE_SHA,STARTUP_MESSENGER_PROFILE_SHA,STARTUP_MESSENGER_R21_PROFILE_SHA,STARTUP_MESSENGER_R22_PROFILE_SHA,BASECAMP_R29_PROFILE_SHA,BASECAMP_R30_PROFILE_SHA,BASECAMP_R31_PROFILE_SHA,BASECAMP_R32_PROFILE_SHA,BASECAMP_R33_PROFILE_SHA,BASECAMP_R34_PROFILE_SHA,AUDIT_R42_PROFILE_SHA,AUDIT_R44_PROFILE_SHA,AUDIT_R44B_PROFILE_SHA,AUDIT_R61_PROFILE_SHA,AUDIT_R63_PROFILE_SHA,REPAIR_R79_PROFILE_SHA,WEEK_PERIMETER_PROFILE_SHA,NOTIFICATION_DEADLINE_PROFILE_SHA,NOTIFICATION_PRESENTATION_PROFILE_SHA,PROVIDER_STORAGE_PROFILE_SHA,MESSENGER_VOICE_PROFILE_SHA,MESSENGER_EXPEDITED_PROFILE_SHA].includes(sha(JSON.stringify(value)))?2:1);
 return value;
}
const originalProfile=JSON.parse(readFileSync(new URL('./fixtures/current-gps-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(originalProfile)),PROFILE_SHA,'Original v78 qualification pin preserved');
const diagnosticProfile=JSON.parse(readFileSync(new URL('./fixtures/current-schedule-diagnostic-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(diagnosticProfile)),DIAGNOSTIC_PROFILE_SHA,'Only exact separately reviewed diagnostic candidate is current');
const presentationProfile=JSON.parse(readFileSync(new URL('./fixtures/current-v80-presentation-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(presentationProfile)),PRESENTATION_PROFILE_SHA,'Exact separately reviewed v80 profile required');
const terracottaProfile=JSON.parse(readFileSync(new URL('./fixtures/current-terracotta-departure-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(terracottaProfile)),TERRACOTTA_PROFILE_SHA,'Exact Terracotta/departure source candidate required');
const timingProfile=JSON.parse(readFileSync(new URL('./fixtures/current-reminder-timing-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(timingProfile)),TIMING_PROFILE_SHA,'Exact reminder successor inputs');
const webReadinessProfile=JSON.parse(readFileSync(new URL('./fixtures/current-web-readiness-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(webReadinessProfile)),WEB_READINESS_PROFILE_SHA,'Exact website-readiness successor inputs');
const startupMessengerProfile=JSON.parse(readFileSync(new URL('./fixtures/current-program-startup-messenger-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(startupMessengerProfile)),STARTUP_MESSENGER_PROFILE_SHA,'Exact additive Messenger/startup successor inputs');
const startupMessengerR21Profile=JSON.parse(readFileSync(new URL('./fixtures/current-program-startup-messenger-r21-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(startupMessengerR21Profile)),STARTUP_MESSENGER_R21_PROFILE_SHA,'Exact additive resume/source-test repair inputs');
const startupMessengerR22Profile=JSON.parse(readFileSync(new URL('./fixtures/current-program-startup-messenger-r22-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(startupMessengerR22Profile)),STARTUP_MESSENGER_R22_PROFILE_SHA,'Exact additive removal owner/source-test repair inputs');
const basecampR29Profile=JSON.parse(readFileSync(new URL('./fixtures/current-basecamp-hub-r29-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(basecampR29Profile)),BASECAMP_R29_PROFILE_SHA,'Exact additive private Basecamp and Hub successor inputs');
const basecampR30Profile=JSON.parse(readFileSync(new URL('./fixtures/current-basecamp-cache-r30-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(basecampR30Profile)),BASECAMP_R30_PROFILE_SHA,'Exact additive supplemental cache-parent repair inputs');
const basecampR31Profile=JSON.parse(readFileSync(new URL('./fixtures/current-basecamp-display-r31-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(basecampR31Profile)),BASECAMP_R31_PROFILE_SHA,'Exact additive supplemental snapshot presentation repair inputs');
const basecampR32Profile=JSON.parse(readFileSync(new URL('./fixtures/current-basecamp-assignment-r32-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(basecampR32Profile)),BASECAMP_R32_PROFILE_SHA,'Exact additive supplemental assignment-frame repair inputs');
const basecampR33Profile=JSON.parse(readFileSync(new URL('./fixtures/current-hub-entry-contract-r33-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(basecampR33Profile)),BASECAMP_R33_PROFILE_SHA,'Exact additive noninteractive Hub entry contract input');
const basecampR34Profile=JSON.parse(readFileSync(new URL('./fixtures/current-manager-home-bfcache-r34-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(basecampR34Profile)),BASECAMP_R34_PROFILE_SHA,'Exact additive manager Home history fixture contract inputs');
const auditR42Profile=JSON.parse(readFileSync(new URL('./fixtures/current-audit-repairs-r42-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(auditR42Profile)),AUDIT_R42_PROFILE_SHA,'Exact additive audit fixture repairs; all prior profiles retained');
const auditR44Profile=JSON.parse(readFileSync(new URL('./fixtures/current-audit-repairs-r44-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(auditR44Profile)),AUDIT_R44_PROFILE_SHA,'Exact additive r44 audit repairs; all historical profiles retained');
const auditR44bProfile=JSON.parse(readFileSync(new URL('./fixtures/current-audit-repairs-r44b-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(auditR44bProfile)),AUDIT_R44B_PROFILE_SHA,'Exact additive fixture-only successor; all previous profiles retained');
const auditR61Profile=JSON.parse(readFileSync(new URL('./fixtures/current-audit-repairs-r61-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(auditR61Profile)),AUDIT_R61_PROFILE_SHA,'Exact additive source-only r61 CI qualification; all historical profiles and ancestors retained');
const auditR63Profile=JSON.parse(readFileSync(new URL('./fixtures/current-audit-repairs-r63-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(auditR63Profile)),AUDIT_R63_PROFILE_SHA,'Exact additive canonical comparison caller repair; every historical profile and ancestor retained');
const repairR79Profile=JSON.parse(readFileSync(new URL('./fixtures/current-phone-repairs-r79-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(repairR79Profile)),REPAIR_R79_PROFILE_SHA,'Exact additive root-repaired candidate; no independent audit or runtime admission');
const weekPerimeterProfile=JSON.parse(readFileSync(new URL('./fixtures/current-gps-week-perimeter-20261119-source-qualification.json',import.meta.url),'utf8'));
assert.equal(sha(JSON.stringify(weekPerimeterProfile)),WEEK_PERIMETER_PROFILE_SHA,'Exact Root-authored source-only Map, Messenger, phone and perimeter successor; historical pins retained');
// Bind each successor to its full inventory hash without rewriting the prior
// profile. Explicit source differences preserve the genuine historical view.
function applyNotificationOverlay(profile,relativePath,expected){
 const overlay=JSON.parse(readFileSync(new URL(relativePath,import.meta.url),'utf8'));
 const result={...profile};
 for(const key of ['main_java','test_java','auxiliary','core_sources','deltas','legacy_proofs','presentation_sources']){
  if(!overlay[key])continue;
  const rows=new Map(profile[key].map(row=>[row.path,row]));
  for(const row of overlay[key]||[])rows.set(row.path,row);
  result[key]=[...rows.values()];
 }
 result.basename_aliases={...profile.basename_aliases,...overlay.basename_aliases};
 if(overlay.legacy_execution_sources)result.legacy_execution_sources=[...profile.legacy_execution_sources,...overlay.legacy_execution_sources];
 if(overlay.presentationHistory)result.presentationHistory=overlay.presentationHistory;
 if(overlay.voiceHistory)result.voiceHistory=overlay.voiceHistory;
 if(overlay.clockHistory)result.clockHistory=overlay.clockHistory;
 if(overlay.retainedFeedbackHistory)result.retainedFeedbackHistory=overlay.retainedFeedbackHistory;
 if(overlay.webHistory)result.webHistory=overlay.webHistory;
 if(overlay.releaseRepairHistory)result.releaseRepairHistory=overlay.releaseRepairHistory;
 if(overlay.removalProofHistory)result.removalProofHistory=overlay.removalProofHistory;
 if(overlay.pilotTransportHistory)result.pilotTransportHistory=overlay.pilotTransportHistory;
 if(overlay.templateExtractorHistory)result.templateExtractorHistory=overlay.templateExtractorHistory;
 if(overlay.releaseDependencyHistory)result.releaseDependencyHistory=overlay.releaseDependencyHistory;
 if(overlay.portableProofHistory)result.portableProofHistory=overlay.portableProofHistory;
 if(overlay.inspectionPrivacyHistory)result.inspectionPrivacyHistory=overlay.inspectionPrivacyHistory;
 if(overlay.ownerTestV89History)result.ownerTestV89History=overlay.ownerTestV89History;
 if(overlay.captureBindingHistory)result.captureBindingHistory=overlay.captureBindingHistory;
 if(overlay.queueAdmissionHistory)result.queueAdmissionHistory=overlay.queueAdmissionHistory;
 if(overlay.acknowledgedCaptureHistory)result.acknowledgedCaptureHistory=overlay.acknowledgedCaptureHistory;
 if(overlay.verifiedCaptureHistory)result.verifiedCaptureHistory=overlay.verifiedCaptureHistory;
 if(overlay.postrepairDashboardHistory)result.postrepairDashboardHistory=overlay.postrepairDashboardHistory;
 if(overlay.insightsArchiveHistory)result.insightsArchiveHistory=overlay.insightsArchiveHistory;
 if(overlay.callbackPolicyHistory)result.callbackPolicyHistory=overlay.callbackPolicyHistory;
 if(overlay.remainingWebHistory)result.remainingWebHistory=overlay.remainingWebHistory;
 if(overlay.remainingNativeHistory)result.remainingNativeHistory=overlay.remainingNativeHistory;
 if(overlay.retiredJobsHistory)result.retiredJobsHistory=overlay.retiredJobsHistory;
 if(overlay.checkOnlyVisitHistory)result.checkOnlyVisitHistory=overlay.checkOnlyVisitHistory;
 if(overlay.queueRecoveryHistory)result.queueRecoveryHistory=overlay.queueRecoveryHistory;
 if(overlay.enrollmentCleanupHistory)result.enrollmentCleanupHistory=overlay.enrollmentCleanupHistory;
 if(overlay.nfcHandoffHistory)result.nfcHandoffHistory=overlay.nfcHandoffHistory;
 if(overlay.formReadinessHistory)result.formReadinessHistory=overlay.formReadinessHistory;
 if(overlay.dashboardClosureHistory)result.dashboardClosureHistory=overlay.dashboardClosureHistory;
 if(overlay.adminSessionHistory)result.adminSessionHistory=overlay.adminSessionHistory;
 if(overlay.guestIssuesHistory)result.guestIssuesHistory=overlay.guestIssuesHistory;
 if(overlay.eventsViewHistory)result.eventsViewHistory=overlay.eventsViewHistory;
 if(overlay.weeklySessionHistory)result.weeklySessionHistory=overlay.weeklySessionHistory;
 if(overlay.credentialAndHandoutHistory)result.credentialAndHandoutHistory=overlay.credentialAndHandoutHistory;
 if(overlay.reminderOpenHistory)result.reminderOpenHistory=overlay.reminderOpenHistory;
 if(overlay.phoneSetupRepairHistory)result.phoneSetupRepairHistory=overlay.phoneSetupRepairHistory;
 if(overlay.staffingTransitionHistory)result.staffingTransitionHistory=overlay.staffingTransitionHistory;
 if(overlay.managerRecoveryHistory)result.managerRecoveryHistory=overlay.managerRecoveryHistory;
 if(overlay.auditRepairHistory){
  for(const group of ['main_java','test_java'])if(overlay[group])
   result[group].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  result.auditRepairHistory=overlay.auditRepairHistory;
 }
 assert.equal(sha(JSON.stringify(result)),expected,'Exact notification repair successor inventory');
 return result;
}
const deadlineProfile=applyNotificationOverlay(weekPerimeterProfile,
 './fixtures/current-gps-notification-deadline-v83-overlay.json',NOTIFICATION_DEADLINE_PROFILE_SHA);
const presentationProfileV84=applyNotificationOverlay(deadlineProfile,
 './fixtures/current-gps-notification-presentation-v84-overlay.json',NOTIFICATION_PRESENTATION_PROFILE_SHA);
const providerStorageProfile=applyNotificationOverlay(presentationProfileV84,
 './fixtures/current-gps-provider-storage-v85-overlay.json',PROVIDER_STORAGE_PROFILE_SHA);
const messengerVoiceProfile=applyNotificationOverlay(providerStorageProfile,
 './fixtures/current-gps-messenger-voice-v86-overlay.json',MESSENGER_VOICE_PROFILE_SHA);
const messengerExpeditedProfile=applyNotificationOverlay(messengerVoiceProfile,
 './fixtures/current-gps-messenger-audio-gap-v87-overlay.json',MESSENGER_EXPEDITED_PROFILE_SHA);
const integrationRepairProfile=applyNotificationOverlay(messengerExpeditedProfile,
 './fixtures/current-gps-integration-repairs-overlay.json',INTEGRATION_REPAIR_PROFILE_SHA);
const clockNavigationProfile=applyNotificationOverlay(integrationRepairProfile,
 './fixtures/current-gps-clock-navigation-overlay.json',CLOCK_NAVIGATION_PROFILE_SHA);
const retainedFeedbackProfile=applyNotificationOverlay(clockNavigationProfile,
 './fixtures/current-gps-retained-feedback-overlay.json',RETAINED_FEEDBACK_PROFILE_SHA);
const webLifecycleProfile=applyNotificationOverlay(retainedFeedbackProfile,
 './fixtures/current-gps-web-lifecycle-overlay.json',WEB_LIFECYCLE_PROFILE_SHA);
const managerRecoveryProfile=applyNotificationOverlay(webLifecycleProfile,
 './fixtures/current-gps-manager-recovery-overlay.json',MANAGER_RECOVERY_PROFILE_SHA);
const staffingTransitionProfile=applyNotificationOverlay(managerRecoveryProfile,
 './fixtures/current-gps-staffing-transition-overlay.json',STAFFING_TRANSITION_PROFILE_SHA);
const auditedV88Profile=applyNotificationOverlay(staffingTransitionProfile,
 './fixtures/current-gps-audited-v88-overlay.json',AUDITED_V88_PROFILE_SHA);
const phoneSetupRepairsProfile=applyNotificationOverlay(auditedV88Profile,
 './fixtures/current-gps-phone-setup-repairs-overlay.json',PHONE_SETUP_REPAIRS_PROFILE_SHA);
const reminderOpenProfile=applyNotificationOverlay(phoneSetupRepairsProfile,'./fixtures/current-gps-reminder-open-recovery-overlay.json',REMINDER_OPEN_PROFILE_SHA);
const credentialAndHandoutProfile=applyNotificationOverlay(reminderOpenProfile,'./fixtures/current-gps-credential-and-handout-overlay.json',CREDENTIAL_AND_HANDOUT_PROFILE_SHA);
const weeklySessionProfile=applyNotificationOverlay(credentialAndHandoutProfile,'./fixtures/current-gps-weekly-session-overlay.json',WEEKLY_SESSION_PROFILE_SHA);
const eventsViewProfile=applyNotificationOverlay(weeklySessionProfile,'./fixtures/current-gps-events-view-overlay.json',EVENTS_VIEW_PROFILE_SHA);
const guestIssuesProfile=applyNotificationOverlay(eventsViewProfile,'./fixtures/current-gps-guest-issues-overlay.json',GUEST_ISSUES_PROFILE_SHA);
const adminSessionProfile=applyNotificationOverlay(guestIssuesProfile,'./fixtures/current-gps-admin-session-overlay.json',ADMIN_SESSION_PROFILE_SHA);
const dashboardClosureProfile=applyNotificationOverlay(adminSessionProfile,'./fixtures/current-gps-dashboard-closure-overlay.json',DASHBOARD_CLOSURE_PROFILE_SHA);
const formReadinessProfile=applyNotificationOverlay(dashboardClosureProfile,'./fixtures/current-gps-form-readiness-overlay.json',FORM_READINESS_PROFILE_SHA);
const nfcHandoffProfile=applyNotificationOverlay(formReadinessProfile,'./fixtures/current-gps-nfc-handoff-overlay.json',NFC_HANDOFF_PROFILE_SHA);
const enrollmentCleanupProfile=applyNotificationOverlay(nfcHandoffProfile,'./fixtures/current-gps-enrollment-cleanup-overlay.json',ENROLLMENT_CLEANUP_PROFILE_SHA);
const queueRecoveryProfile=applyNotificationOverlay(enrollmentCleanupProfile,'./fixtures/current-gps-queue-recovery-overlay.json',QUEUE_RECOVERY_PROFILE_SHA);
const checkOnlyVisitProfile=applyNotificationOverlay(queueRecoveryProfile,'./fixtures/current-gps-check-only-visit-overlay.json',CHECK_ONLY_VISIT_PROFILE_SHA);
const retiredJobsProfile=applyNotificationOverlay(checkOnlyVisitProfile,'./fixtures/current-gps-retired-jobs-overlay.json',RETIRED_JOBS_PROFILE_SHA);
const remainingNativeProfile=applyNotificationOverlay(retiredJobsProfile,'./fixtures/current-gps-remaining-native-overlay.json',REMAINING_NATIVE_PROFILE_SHA);
const remainingWebProfile=applyNotificationOverlay(remainingNativeProfile,'./fixtures/current-gps-remaining-web-overlay.json',REMAINING_WEB_PROFILE_SHA);
const callbackPolicyProfile=applyNotificationOverlay(remainingWebProfile,'./fixtures/current-gps-callback-policy-overlay.json',CALLBACK_POLICY_PROFILE_SHA);
const insightsArchiveProfile=applyNotificationOverlay(callbackPolicyProfile,'./fixtures/current-gps-insights-archive-overlay.json',INSIGHTS_ARCHIVE_PROFILE_SHA);
const postrepairDashboardProfile=applyNotificationOverlay(insightsArchiveProfile,'./fixtures/current-gps-postrepair-dashboard-overlay.json',POSTREPAIR_DASHBOARD_PROFILE_SHA);
const verifiedCaptureProfile=applyNotificationOverlay(postrepairDashboardProfile,'./fixtures/current-gps-reconciled-capture-overlay.json',VERIFIED_CAPTURE_PROFILE_SHA);
const acknowledgedCaptureProfile=applyNotificationOverlay(verifiedCaptureProfile,'./fixtures/current-gps-acknowledged-capture-overlay.json',ACKNOWLEDGED_CAPTURE_PROFILE_SHA);
const queueAdmissionProfile=applyNotificationOverlay(acknowledgedCaptureProfile,'./fixtures/current-gps-queue-admission-overlay.json',QUEUE_ADMISSION_PROFILE_SHA);
const captureBindingProfile=applyNotificationOverlay(queueAdmissionProfile,'./fixtures/current-gps-capture-binding-overlay.json',CAPTURE_BINDING_PROFILE_SHA);
const ownerTestV89Profile=applyNotificationOverlay(captureBindingProfile,'./fixtures/current-gps-owner-test-v89-overlay.json',OWNER_TEST_V89_PROFILE_SHA);
const inspectionPrivacyProfile=applyNotificationOverlay(ownerTestV89Profile,'./fixtures/current-gps-inspection-privacy-overlay.json',INSPECTION_PRIVACY_PROFILE_SHA);
const portableProofProfile=applyNotificationOverlay(inspectionPrivacyProfile,'./fixtures/current-gps-portable-proofs-overlay.json',PORTABLE_PROOF_PROFILE_SHA);
const releaseDependencyProfile=applyNotificationOverlay(portableProofProfile,'./fixtures/current-gps-release-dependencies-overlay.json',RELEASE_DEPENDENCY_PROFILE_SHA);
const templateExtractorProfile=applyNotificationOverlay(releaseDependencyProfile,'./fixtures/current-gps-template-extractor-overlay.json',TEMPLATE_EXTRACTOR_PROFILE_SHA);
const pilotTransportProfile=applyNotificationOverlay(templateExtractorProfile,'./fixtures/current-gps-pilot-transport-overlay.json',PILOT_TRANSPORT_PROFILE_SHA);
const removalProofProfile=applyNotificationOverlay(pilotTransportProfile,'./fixtures/current-gps-removal-proofs-overlay.json',REMOVAL_PROOFS_PROFILE_SHA);
export const currentGpsQualification=freeze(validateCurrentGpsQualification(removalProofProfile));
const all=[...currentGpsQualification.main_java,...currentGpsQualification.test_java,...currentGpsQualification.auxiliary,...currentGpsQualification.core_sources,...(currentGpsQualification.presentation_sources||[])];
const byPath=new Map(all.map(row=>[row.path,row]));
const aliases=new Map(Object.entries(currentGpsQualification.basename_aliases));
function canonical(name){
 assert.equal(typeof name,'string');assert.ok(!isAbsolute(name)&&!name.split('/').some(x=>!x||x==='.'||x==='..'),'Canonical source path or explicit unique basename required');
 if(byPath.has(name))return name;
 if(!name.includes('/')&&aliases.has(name)){assert.ok(aliases.get(name),'Ambiguous source basename');return aliases.get(name);}
 if(name.includes('/')&&aliases.has(basename(name)))throw Error('Unregistered source suffix alias');
 return null;
}
function bytesAt(base,path){
 let p=base;const parts=path.split('/');for(const [i,part]of parts.entries()){
  p=resolve(p,part);const stat=lstatSync(p);assert.equal(stat.isSymbolicLink(),false,'No source symlinks: '+path);
  assert.equal(i===parts.length-1?stat.isFile():stat.isDirectory(),true,'Regular source ownership: '+path);
 }return readFileSync(p);
}
function observeJava(base,folder){
 let checked=base;
 for(const part of ['',...folder.split('/')]){
  if(part)checked=resolve(checked,part);const metadata=lstatSync(checked);
  assert.equal(metadata.isSymbolicLink(),false,'No Java traversal-root or ancestor symlink');
  assert.equal(metadata.isDirectory(),true,'Regular Java traversal directory');
 }
 const rows=[];
 function walk(dir){for(const name of readdirSync(dir).sort()){
  const p=resolve(dir,name),info=lstatSync(p);assert.equal(info.isSymbolicLink(),false,'Unknown/symlink Java input');
  if(info.isDirectory())walk(p);else if(name.endsWith('.java')){assert.equal(info.isFile(),true);const bytes=readFileSync(p);rows.push({path:relative(base,p),bytes:bytes.length,sha256:sha(bytes)});}
 }}walk(resolve(base,folder));return rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export function assertCurrentGpsInventory(){
 // Deliberately re-read/hash at every owning acceptance. No boolean acceptance
 // cache can conceal a later filesystem mutation or newly added caller.
 for(const [key,folder]of [['main_java','main'],['test_java','test']]){
  assert.deepEqual(observeJava(root,`mobile/plugins/custodial-native-vault/android/src/${folder}/java`),currentGpsQualification[key],'Complete actual GPS Java set, including new callers: '+key);
 }
 assert.deepEqual(observeJava(root,'scripts/fixtures/current-gps-lifecycle'),currentGpsQualification.auxiliary.filter(row=>row.path.startsWith('scripts/fixtures/current-gps-lifecycle/')&&row.path.endsWith('.java')),'Exact lifecycle fixture Java closure; no unlisted stubs');
 for(const row of [...currentGpsQualification.auxiliary,...currentGpsQualification.legacy_proofs,...currentGpsQualification.core_sources,...(currentGpsQualification.presentation_sources||[])]){
  const bytes=bytesAt(root,row.path);assert.equal(bytes.length,row.bytes,'Bound source length: '+row.path);assert.equal(sha(bytes),row.sha256,'Bound source hash: '+row.path);
 }
 for(const folder of currentGpsQualification.presentation_namespace_roots||[]){
  const observed=[];function walk(dir){for(const name of readdirSync(dir).sort()){
   const path=resolve(dir,name),stat=lstatSync(path);assert.equal(stat.isSymbolicLink(),false,'No presentation symlink');
   if(stat.isDirectory())walk(path);else{assert.equal(stat.isFile(),true);observed.push(relative(root,path));}
  }}
  const base=resolve(root,folder);assert.equal(lstatSync(base).isSymbolicLink(),false);walk(base);
  assert.deepEqual(observed.sort(),currentGpsQualification.presentation_sources.filter(r=>r.path.startsWith(folder+'/')).map(r=>r.path).sort(),'Complete presentation namespace, no unknown asset');
 }
 return {main:currentGpsQualification.main_java.length,tests:currentGpsQualification.test_java.length,auxiliary:currentGpsQualification.auxiliary.length};
}
export function assertBoundCurrentGpsSource(name,source){
 const path=canonical(name);assert.ok(path,'Known current GPS source required');assertCurrentGpsInventory();
 const row=byPath.get(path);assert.equal(Buffer.byteLength(source),row.bytes);assert.equal(sha(source),row.sha256,'Actual current bytes required; predecessor is comparison only');return source;
}
// Transform only complete, pinned bytes. Each public comparison below freshly
// verifies the entire tree before returning a transformed view.
function normalizeClockNavigation(path,source){
 const histories=[
  currentGpsQualification.removalProofHistory,
  currentGpsQualification.pilotTransportHistory,
  currentGpsQualification.templateExtractorHistory,currentGpsQualification.releaseDependencyHistory,currentGpsQualification.portableProofHistory,currentGpsQualification.inspectionPrivacyHistory,currentGpsQualification.ownerTestV89History,currentGpsQualification.captureBindingHistory,currentGpsQualification.queueAdmissionHistory,currentGpsQualification.acknowledgedCaptureHistory,currentGpsQualification.verifiedCaptureHistory,currentGpsQualification.postrepairDashboardHistory,currentGpsQualification.insightsArchiveHistory,currentGpsQualification.callbackPolicyHistory,currentGpsQualification.remainingWebHistory,currentGpsQualification.remainingNativeHistory,currentGpsQualification.retiredJobsHistory,currentGpsQualification.checkOnlyVisitHistory,currentGpsQualification.queueRecoveryHistory,currentGpsQualification.enrollmentCleanupHistory,currentGpsQualification.nfcHandoffHistory,currentGpsQualification.formReadinessHistory,currentGpsQualification.dashboardClosureHistory,currentGpsQualification.adminSessionHistory,currentGpsQualification.guestIssuesHistory,currentGpsQualification.eventsViewHistory,currentGpsQualification.weeklySessionHistory,currentGpsQualification.credentialAndHandoutHistory,currentGpsQualification.reminderOpenHistory,currentGpsQualification.phoneSetupRepairHistory,currentGpsQualification.releaseRepairHistory,currentGpsQualification.staffingTransitionHistory,
  currentGpsQualification.managerRecoveryHistory,currentGpsQualification.webHistory,
  currentGpsQualification.retainedFeedbackHistory,currentGpsQualification.clockHistory,
 ];
 for(const history of histories){
  const row=history.find(candidate=>candidate.path===path);
  if(row&&row.kind!=='added'&&sha(source)===row.current_sha256)source=reverseGps(row,source);
 }
 return source;
}
export function normalizeClockNavigationForComparison(name,source){
 const prior=normalizeClockNavigation(canonical(name),source);
 if(prior!==source)assertCurrentGpsInventory();
 return prior;
}
function normalizeIntegrationRepair(path,source){
 source=normalizeClockNavigation(path,source);
 const row=currentGpsQualification.auditRepairHistory.find(candidate=>candidate.path===path);
 return row?.kind==='changed'&&sha(source)===row.current_sha256?reverseGps(row,source):source;
}
// Reverse only exact successor bytes for the previous presentation contracts.
export function normalizeNotificationPresentationForComparison(name,source){
 let prior=normalizeIntegrationRepair(canonical(name),source);
 for(const history of [currentGpsQualification.voiceHistory,currentGpsQualification.presentationHistory]){
  const row=history.find(candidate=>candidate.path===name||basename(candidate.path)===name);
  if(row&&sha(prior)===row.current_sha256)prior=reverseGps(row,prior);
 }
 if(prior!==source)assertCurrentGpsInventory();
 return prior;
}
export function normalizeCurrentGpsForHistoricalComparison(name,source){
 const path=canonical(name);if(!path)return source;
 let prior=normalizeIntegrationRepair(path,source);
 const row=currentGpsQualification.deltas.find(candidate=>candidate.path===path);
 if(row?.kind==='added'){
  assert.equal(sha(prior),row.current_sha256,'New GPS type must remain actual; never invent an absent predecessor');
  if(prior!==source)assertCurrentGpsInventory();
  return source;
 }
 if(row&&sha(prior)===row.current_sha256)prior=reverseGps(row,prior);
 if(prior!==source)assertCurrentGpsInventory();
 return prior;
}
function reverseGps(row,source){
 assert.equal(sha(source),row.current_sha256);
 const lines=source.split('\n');
 for(const h of [...row.hunks].reverse()){
  assert.equal(h.before.length,h.old_count);assert.equal(h.after.length,h.new_count);
  const start=h.new_count===0?h.new_start:h.new_start-1;
  assert.deepEqual(lines.slice(start,start+h.new_count),h.after,'Exact GPS reverse hunk');lines.splice(start,h.new_count,...h.before);
 }
 const prior=lines.join('\n');assert.equal(Buffer.byteLength(prior),row.prior_bytes);assert.equal(sha(prior),row.prior_sha256,'Every genuine pre-GPS byte preserved');return prior;
}
export function assertGpsHistoricalInventoryProjection(oldMain,oldTests,oldAuxiliary){
 assertCurrentGpsInventory();
 function projected(rows){
  const added=new Set([...currentGpsQualification.deltas,...currentGpsQualification.auditRepairHistory,...currentGpsQualification.releaseRepairHistory,...currentGpsQualification.ownerTestV89History]
   .filter(d=>d.kind==='added').map(d=>d.path));
  return rows.filter(row=>!added.has(row.path)).map(row=>{
  const delta=currentGpsQualification.deltas.find(d=>d.path===row.path);
  // The complete inventory was verified above. Rebind the exact bytes
  // consumed here too, since this read takes place after that traversal.
  const bytes=bytesAt(root,row.path);
  assert.equal(bytes.length,row.bytes,'Bound historical projection input length: '+row.path);
  assert.equal(sha(bytes),row.sha256,'Bound historical projection input hash: '+row.path);
  const source=normalizeIntegrationRepair(row.path,bytes.toString('utf8'));
  const prior=delta?reverseGps(delta,source):source;
  return {path:row.path,bytes:Buffer.byteLength(prior),sha256:sha(prior)};
 });}
 assert.deepEqual(projected(currentGpsQualification.main_java),oldMain,'Explicit historical main inventory, not actual current count');
 assert.deepEqual(projected(currentGpsQualification.test_java),oldTests,'Explicit historical test inventory');
 const oldPaths=new Set(oldAuxiliary.map(row=>row.path));
 assert.deepEqual(projected(currentGpsQualification.auxiliary.filter(row=>oldPaths.has(row.path))).sort((a,b)=>a.path.localeCompare(b.path)),oldAuxiliary.map(({path,bytes,sha256})=>({path,bytes,sha256})).sort((a,b)=>a.path.localeCompare(b.path)),'Explicit historical auxiliary inventory');
 return {actual_main:currentGpsQualification.main_java.length,historical_main:oldMain.length,historical_projection_only:true};
}
