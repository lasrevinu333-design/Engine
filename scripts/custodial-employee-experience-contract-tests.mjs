import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './feedback-outbox-binding-tests.mjs';
// Current native clock presentation and the stale browser-storage regression.
import './v80-correction-tests/phone-lock-tests.mjs';
// Existing actual-owner suite covers exact send acknowledgements AND deletion receipts.
import './message-send-receipt-tests.mjs';
import './nonemployee-capacity-headcount-tests.mjs';
import {custodialInitialReleaseHome,cleaningFirstDeferredPage,CLEANING_FIRST_DEFERRED_PAGES} from '../mobile/scripts/custodial-initial-release-pages.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const home = read('mobile/src/custodial/index.html');
const homeApp = read('mobile/src/custodial/app.js');
const custodialBridge = read('mobile/src/custodial/bridge.js');
const sharedUi = read('memphis-ui.js');
const schedule = read('employee-schedule.html');
const events = read('events.html');
const feedback = read('employee-feedback.html');
const feedbackOutbox = read('mobile/src/custodial/feedback-outbox.js');
const messages = read('messages.html');
const messenger = read('mobile/src/chatscope/app.jsx');
const messengerMobile = read('chatscope-mobile-overrides.css');
const nativeVault = read('mobile/plugins/custodial-native-vault/android/src/main/java/org/memphiszoo/custodial/vault/CustodialNativeVaultPlugin.java');
const nativeJournalStore = read('mobile/plugins/custodial-native-vault/android/src/main/java/org/memphiszoo/custodial/vault/AndroidOfflineAuthorityTimeStore.java');
const nativeRuntimeTests = read('mobile/plugins/custodial-native-vault/android/src/androidTest/java/org/memphiszoo/custodial/vault/VaultAndroidRuntimeTest.java');
const scan = read('index.html');
const scanSync = read('memphis-scan-sync.js');
const reminders = read('memphis-device-reminders.js');
const shell = read('mobile/src/shell/AppShell.tsx');
const routes = read('mobile/src/shell/roles/custodial/routes.ts');
const build = read('mobile/scripts/build.mjs');

const homeLabels = [...home.matchAll(/class="homeLabel">([^<]+)<\/span>/g)].map((match) => match[1].trim());
assert.deepEqual(homeLabels, ['Memphis Messenger', 'My Schedule', 'Upcoming Events', 'Program Feedback', 'Supplies']);
assert.equal([...home.matchAll(/class="homeButton"/g)].length,5);
assert.match(home, /href="\.\/supply-coming-soon\.html"/);
const supplyPlaceholder=read('supply-coming-soon.html');
assert.match(supplyPlaceholder,/Supplies are coming soon/);
assert.match(supplyPlaceholder,/connect-src 'none'; form-action 'none'/);
assert.doesNotMatch(supplyPlaceholder,/<(?:form|input|button|script)\b/i);
// Positive full-system Source stays literal. Explicit pure cleaning transform
// must retain ONLY the local placeholder, never enable the deferred producers.
assert.equal(custodialInitialReleaseHome(home,{cleaningFirst:false}),home);
const cleaningHome=custodialInitialReleaseHome(home,{cleaningFirst:true});
assert.deepEqual([...cleaningHome.matchAll(/class="homeLabel">([^<]+)<\/span>/g)].map(match=>match[1].trim()),['Supplies']);
for(const path of ['employee-schedule.html','messages.html','events.html','employee-feedback.html'])
  assert.equal(cleaningHome.includes(`class="homeButton" href="./${path}`),false,path+' is not a new cleaning-scope entry');
assert.match(home,/Today’s Weather/);assert.match(home,/aria-label="Current zoo gate count"/);assert.doesNotMatch(home,/Today’s Guest Entries/);assert.match(home,/id="home-clock"/);
// September 21: retain the original menu, plus approved shift/lunch and full hourly facts.
for(const id of ['home-shift','home-lunch','home-weather-hours','home-weather-alerts'])assert.ok(home.includes(`id="${id}"`),`Required Home fact ${id}`);
assert.match(home, /dashboard-bg_optimized\.webp/);
assert.match(home, /id="employee-name"/);
assert.match(home, /id="employee-role"/);
assert.doesNotMatch(home, /time-attendance|Time &amp; Attendance|timekeeping provider/i);
assert.match(homeApp, /function employeeRole\(value\)/);
assert.match(home, /id="phone-lock-name"/);
assert.match(home, /id="phone-unlock"/);
assert.match(homeApp, /els\.phoneLockName\.textContent = name/);
assert.doesNotMatch(homeApp, /PHONE_UNLOCKED_KEY|mz_custodial_phone_unlocked_since_wake_v1/);
assert.match(homeApp, /createPhonePresentation\(\{\s*principal: readinessPrincipal,\s*read: window\.MemphisMobile\?\.phonePresentation/);
assert.match(homeApp, /bindPhoneUnlock\(els\.phoneLock, els\.phoneUnlock, unlockPhone\)/);
assert.match(homeApp, /App\.addListener\('pause', \(\) => \{ relockPhone\(\); \}\)/);
assert.doesNotMatch(home, /Karen Robinson|Daniel Morgan|NOCX/);
assert.match(home, /You are cleaning|id="active-cleaning-text"/);
assert.match(home, /memphis-ui\.js/);
assert.doesNotMatch(home, /Assigned Areas|bottomNav|navLabel|Scanner|Diagnostics|Refresh|employee-phone|areas-list/);
assert.doesNotMatch(homeApp, /loadAreas|all_items|display_sections|included_locations/);
assert.match(homeApp, /Phone setup needs repair/);
assert.doesNotMatch(homeApp, /This phone needs a manager|Ask a manager/);
assert.match(homeApp, /restore\(\{ quiet: !els\.home\.hidden \}\)/);
assert.doesNotMatch(home, /boot-retry|>Try Again</);
assert.doesNotMatch(homeApp, /Tap Try Again/);
assert.match(homeApp, /Custodial has not verified this phone’s employee identity yet\. Verification will retry automatically\. Your saved work is retained\./);
assert.match(homeApp, /restoreRetryTimer = window\.setTimeout\(\(\) => void restore\(\), 5000\)/);
assert.match(homeApp, /function resumeProtectedCleaning\(\)/);
assert.match(homeApp, /resolveOpenScanSession/);
assert.match(homeApp, /Cleaning did not start at \$\{location\}\. Tap the location tag again\./);
assert.match(homeApp, /You are cleaning \$\{location\}\. Tap the same physical tag when you are done\./);
assert.match(homeApp, /reconcileStartupRecovery/);
assert.match(custodialBridge, /reconcileRecoveredPreStart/);
assert.doesNotMatch(homeApp, /localStorage\.length|Math\.min\(localStorage\.length,\s*250\)|window\.location\.replace\(scan/);
assert.match(custodialBridge, /custodial-home-cache\.v4/);
assert.match(custodialBridge, /principalIdentity\(record\.principal\) !== identity/);
assert.match(homeApp, /currentProfile\(cached\)/);
assert.match(custodialBridge, /24 \* 60 \* 60 \* 1000/);
assert.match(custodialBridge, /record\.profile\.authenticated !== true/);
assert.match(homeApp, /const cached = showCachedPhoneIdentity\(\);[\s\S]*profile = await request/,
  'a current protected cached identity must render before the network profile returns');
assert.match(homeApp, /Number\(error\?\.status \|\| 0\) === 401 \|\| Number\(error\?\.status \|\| 0\) === 403\) return showSetupRepairRequired\(\);[\s\S]*if \(cached && employeeName\(cached\) && currentProfile\(cached\)\)/,
  'an explicit authorization failure must still fail closed before the cached offline fallback');
assert.match(homeApp, /if \(resumeProtectedCleaning\(\)\) return;/);
// Manager-side assignment resumes the same protected startup, without an employee enrollment form.
const startupStart = homeApp.indexOf('async function restoreNow(');
const startupEnd = homeApp.indexOf('function restore(options', startupStart);
assert.ok(startupStart >= 0 && startupEnd > startupStart);
const assignedStartupBody = homeApp.slice(startupStart, startupEnd);
assert.match(assignedStartupBody, /await saveProfile\(\);[\s\S]*if \(resumeProtectedCleaning\(\)\) return;[\s\S]*showHome\(profile\)/);
assert.doesNotMatch(homeApp, /async function enroll\(event\)|els\.code|els\.form/);
assert.match(sharedUi, /SCAN_RESUME_SCHEMA_VERSION = 2/);
assert.match(sharedUi, /function resolveOpenScanSession/);
assert.match(sharedUi, /function isUnstartedScanSession/);
assert.match(sharedUi, /state: "ambiguous"/);
assert.match(sharedUi, /localStorage\.getItem\(`session:\$\{entry\.session_uuid\}`\)/);
assert.doesNotMatch(sharedUi, /function scanSessionRows/);

for (const [name, source] of [['Schedule', schedule], ['Events', events], ['Feedback', feedback]]) {
  assert.match(source, /memphis-auth\.js/, `${name} must load the build-time native bridge placeholder`);
  if(name!=='Events')assert.match(source, /memphis-scan-sync\.js/, `${name} must keep saved cleaning work moving without adding employee UI`);
  else {assert.match(build,/entry\.name === 'events\.html'/);assert.match(build,/memphis-scan-sync\.js/);}
}
assert.match(home, /memphis-scan-sync\.js/);
assert.match(build, /'events\.html'/);
assert.match(build, /'events-view\.js'/);
assert.match(build, /employee-feedback\.html/);
assert.match(build, /employee-hub\.html/);
assert.doesNotMatch(build, /cp\(join\(dist, 'employee-events\.html'/);
assert.match(build, /cp\(join\(dist, 'employee-feedback\.html'\), join\(dist, 'system-feedback\.html'\)\)/);

assert.match(schedule, />Your areas now</);
assert.match(schedule, /Array\.isArray\(data\?\.current_items\)/);
assert.doesNotMatch(schedule, /display_sections|all_items/);
assert.doesNotMatch(schedule, />Refresh<|Assigned Areas|practical cleaning order/);
assert.match(schedule, /No current areas can be confirmed from the saved schedule\./);
assert.match(schedule, /els\.notice\.textContent=!offline&&sameDay/);
assert.match(schedule, /if\(usable&&cached\?\.data\)render\(cached\.data,\{offline:true/);
assert.match(schedule, /id="lunch-areas"/);
assert.match(schedule, /clock.seconds<end/);
assert.match(schedule, /memphis:schedule-refresh/);

assert.match(messages, /<title>Messages<\/title>/);
assert.match(messages, /chatscope-messenger\.css\?v=release-2026\.09\.16\.chatscope-v2/);
assert.match(messages, /chatscope-mobile-overrides\.css\?v=2026\.11\.14\.messenger-toolbar-r53/);
const messengerRevision=createHash('sha256').update(read('chatscope-messenger.js')).digest('hex').slice(0,12);
assert.ok(messages.includes(`src="./chatscope-messenger.js?v=${messengerRevision}"`),'Messages loads the exact registered Messenger bundle');
assert.match(messenger, /<h2>\{EMPLOYEE_CONTEXT \? 'New Message' : 'Start Conversation'\}<\/h2>/);
assert.match(messenger, /Tap the person you want to message/);
assert.match(messenger, /\/thread\/direct/);
assert.match(messenger, /!EMPLOYEE_CONTEXT && selected\.size > 1/);
assert.match(messenger, /!EMPLOYEE_CONTEXT && <button className="mz-button primary"/);
assert.match(messenger, /disabled=\{busy \|\| pendingGroup\.held \|\| \(pendingGroup\.legacyRaw !== null && pendingGroup\.raw === null\) \|\| !selected\.size\}>\{selected\.size>1\?'Open group':'Open conversation'\}<\/button>/);
assert.doesNotMatch(messenger, /Create Group|selectedUserIds|openMemphis/);
assert.match(messenger, /function SwipeConversation/);
assert.match(messenger, />Delete<\/button>/);
assert.match(messenger, /<button className="mz-button primary" type="button" disabled=\{!identity\?\.msg_user_id \|\| identity\.read_only \|\| accessBlocked\} onClick=\{\(\) => void openNewConversation\(\)\}>New<\/button>/);
assert.match(messenger, /!EMPLOYEE_CONTEXT && <ConversationHeader\.Back/);
assert.match(messenger, /!EMPLOYEE_CONTEXT && <button className="mz-button mz-chat-mobile-back"/);
assert.match(messenger, /info=\{EMPLOYEE_CONTEXT \? ''/);
assert.match(messengerMobile, /\.mz-chat-swipe-content\{position:relative;background:#0c1622;/);
assert.match(messengerMobile, /\.cs-conversation-header__content \.cs-conversation-header__user-name,\.cs-conversation-header__content \.cs-conversation-header__info\{background-color:transparent!important\}/);
assert.match(messengerMobile, /\.mz-chat-new-list>\.mz-chat-empty\{height:auto;min-height:112px;/);
assert.match(messengerMobile, /grid-template-areas:'back brand new assistant'!important/);
assert.match(messengerMobile, /\.mz-chat-shell\{width:100%;max-width:1100px;min-width:0;display:grid;grid-template-columns:minmax\(0,1fr\);grid-template-rows:auto minmax\(0,1fr\)/);
assert.match(messengerMobile, /\.mz-chat-toolbar\{height:auto!important;min-height:80px;min-width:0;max-width:100%/);
assert.match(messengerMobile, /\.mz-chat-stage\{height:auto!important;min-height:0;min-width:0;max-width:100%\}/);
assert.match(messengerMobile, /\.cs-conversation__last-activity-time\{flex:0 0 auto!important;white-space:nowrap!important\}/);
assert.match(messengerMobile, /\.mz-chat-shell:not\(\.mobile-thread\) \.cs-search\{display:flex!important;[^}]*max-width:calc\(100% - 16px\)!important;[^}]*margin:8px!important\}/);
assert.match(messengerMobile, /\.mz-chat-shell:not\(\.mobile-thread\) \.cs-conversation__content\{display:flex!important;flex:1 1 0!important;min-width:0!important;margin-right:8px!important\}/);
assert.match(messengerMobile, /\.mz-chat-shell:not\(\.mobile-thread\) \.cs-conversation__last-activity-time\{display:flex!important;flex:0 0 auto!important;white-space:nowrap!important\}/);
assert.doesNotMatch(messengerMobile, /grid-template-areas:'back brand new' 'memphis memphis memphis'/);
assert.match(messenger, /mz_chatscope_delete_outbox:/);
assert.match(messenger, /setMessages\(\[\]\);\s*setLoadingMessages\(true\)/);
assert.match(messenger, /<strong>\{EMPLOYEE_CONTEXT \? 'Messages' : 'Memphis Messenger'\}<\/strong>/);
assert.match(messenger, /setTimeout\(\(\) => controller\.abort\(\), 15000\)/);
assert.match(messenger, /People could not load\./);
assert.match(messenger, />Try Again<\/button>/);
assert.doesNotMatch(messenger, /Secure Zoo messaging|Protected phone identity is not ready/);
assert.match(nativeVault, /new ThreadPoolExecutor\(/);
assert.match(nativeVault, /AUTHORIZED_REQUEST_THREADS = 6/);
assert.match(nativeVault, /AUTHORIZED_REQUEST_QUEUE = 24/);
assert.match(nativeVault, /public void authorizedRequest\(PluginCall call\) \{\s*executeAuthorizedRequest/);
assert.match(nativeVault, /preserveUnreadableScanJournal\(error\.code\)/);
assert.match(nativeVault, /scan_journal_state", scanJournalReady \? "READY" : "CORRUPTED_PRESERVED"/);
assert.doesNotMatch(nativeVault, /catch \(VaultFailure error\) \{[\s\S]{0,220}saveScanEntries\(copyScanEntriesLocked\(\)\)[\s\S]{0,100}scanJournalReady = true/);
assert.match(nativeJournalStore, /SCAN_JOURNAL_QUARANTINE_PREFIX/);
assert.match(nativeJournalStore, /protectedRecord\.equals\(preferences\.getString\(SCAN_ENTRIES_KEY, null\)\)/);
assert.match(nativeJournalStore, /manager_recovery_required/);
assert.match(nativeJournalStore, /resolvePreservedScanJournal/);
assert.match(nativeJournalStore, /SCAN_JOURNAL_DISPOSITION_PREFIX/);
assert.match(custodialBridge, /custodial-prestart-recovery\.v1/);
assert.match(custodialBridge, /custodial-interrupted-start-recovery\.v2/);
assert.match(custodialBridge, /preserved_native_journal_manager_recovery/);
assert.match(scanSync, /completionDraftExists/);
assert.match(custodialBridge, /const queuedActionCount = queueActions\.length/);
assert.match(custodialBridge, /queued_action_count: queuedActionCount/);
assert.match(scanSync, /startupRecoveryPending: typeof window\.MemphisMobile\?\.reconcileRecoveredPreStart === 'function'/);
assert.match(scanSync, /releaseStartupRecoveryGate/);
assert.match(homeApp, /const preStart = await reconcileProtectedStartup\(\);\s*if \(preStart\?\.state === 'connection_required'\) return showSavedWorkConnectionRequired\(\);\s*if \(preStart\?\.state === 'manager_required'\) return showSetupRepairRequired\('startup_reconciliation'\);\s*const requestedDevice = deviceId\(\);\s*if \(!requestedDevice\) return showAssignmentNeeded\(\);\s*try \{\s*profile = await request/);
assert.match(nativeRuntimeTests, /malformedScanJournalIsPreservedAndNeverReplacedWithEmptyState/);
assert.match(nativeRuntimeTests, /laterExactManagerRecoveryPreservesCorruptJournalAndStartsNewJournalExactlyOnce/);
assert.match(nativeRuntimeTests, /corruptionAfterManagerRecoveryRequiresAnotherManagerRecovery/);

// The owner replaced the independent employee Events page with the single
// scrolling renderer. Its actual executable identity/offline/time/privacy
// tests replace obsolete assumptions about a second inline controller.
assert.match(events, /<h1[^>]*>Events<\/h1>/);
assert.match(events, /events-view\.js/);
const sharedEvents=read('events-view.js');
assert.match(sharedEvents, /employee-events-api/);
assert.match(sharedEvents, /shared-events-snapshot\.v2/);
assert.match(sharedEvents, /mz_employee_events_snapshot:/);
assert.match(sharedEvents, /mutateProtectedWork/);
assert.match(sharedEvents, /same\(r\.owner,owner\)/);
assert.match(sharedEvents, /\[401,403\]\.includes\(r\.status\)/);
assert.doesNotMatch(sharedEvents,/method:\s*['"](?:POST|PUT|PATCH|DELETE)/i);
assert.doesNotMatch(custodialBridge, /publicUnauthenticatedRoute[\s\S]{0,500}dashboard-api\/events/,
  'Employee Events must not bypass enrolled-phone authentication');
await import('./shared-events-view-tests.mjs');

assert.deepEqual(
  [...feedback.matchAll(/name="category" value="[^"]+" required><span>([^<]+)<\/span>/g)].map((match) => match[1]),
  ['Something is broken', 'I need help', 'The app confused me'],
);
assert.match(feedback, /Tell us more \(optional\)/);
// Retain original feedback/attachments Source; actual cleaning packaging replaces
// BOTH feedback entry paths with the maintained non-producing deferred page.
for(const path of ['employee-feedback.html','system-feedback.html'])assert.ok(CLEANING_FIRST_DEFERRED_PAGES.includes(path));
const deferredFeedback=cleaningFirstDeferredPage();
assert.match(deferredFeedback,/Other modules are not enabled in this release/);
assert.doesNotMatch(deferredFeedback,/<(?:form|input|button)\b|Add Photo|saveEmployeeFeedback|image_attachment|type=["']file["']/i);
assert.match(build,/if\(edition==='custodial'&&isCleaningScope\(newProducerScope\)\)await deferCleaningFirstPackagedPages\(dist\)/);
assert.match(feedbackOutbox, /mz_employee_feedback_outbox:/);
assert.match(feedbackOutbox, /Idempotency-Key/);
assert.match(feedback, /Saved on this phone\. It will retry automatically\./);
assert.match(feedback, /Saved in the program\./);
assert.match(feedback, /Array\.isArray\(ids\)&&ids\.includes\(operation\)/);
assert.doesNotMatch(feedback, /setStatus\('Sent\./);

assert.match(scan, /<h1 class="title-green">Start Cleaning<\/h1>/);
assert.match(scan, /Check the location and your name/);
assert.match(scan, /Cleaning in Progress/);
assert.match(scan, /Tap this same physical tag again when you are done/);
assert.match(scan, /indexScanSession/);
assert.doesNotMatch(scan, /function findAnyOpenLocalSessionForDevice\(deviceId\)\{cleanupStaleLocalSessions\(\);const sessions=\[\]/);
assert.match(scan, /<h1 class="title-amber">Finish Cleaning<\/h1>/);
// Owner-restored original checkbox presentation preserves explicit completion outcomes.
assert.match(scan, /Services Performed/);
assert.match(scan, /Maintenance Issues Found/);
assert.match(scan, /Submit Completion/);
assert.doesNotMatch(scan, /<section id="completion-issues" hidden/);
assert.match(scan, /hasIssueEvidence/);
assert.match(scan, /Your answers have not been cleared/);
assert.doesNotMatch(scan, /Saved selection: checked—no cleaning needed|name="retained_check_only"/);
assert.match(scan, /Saved work must finish sending before new cleaning can start/);
assert.match(scan, /getSystemSettingsSafe\(\)\{try\{return await rpcOne\("tool_get_system_settings"\)\}catch\{return null\}\}/);
assert.match(scan, /getActiveEmployeesSafe\(\)\{try\{return await rpcArray\("tool_list_active_employees"\)\}catch\{throw Object\.assign\(new Error\("Active employee list unavailable\."\),\{code:"employee_list_unavailable"\}\)\}\}/);
assert.match(scan, /No cleaning was started\. Try again when the connection returns\./);
assert.match(scan, /No cleaning was started\. The phone will try again\./);
assert.doesNotMatch(scan, /id="retry-backend"/);
assert.doesNotMatch(scan, /retryStuckQueue|Tap to try again|role","button"/);
assert.match(scan, /Saved work needs review/);
assert.match(scan, /savedScanDisplay/);
assert.match(scan, /scanLocationDisplayFallback/);
assert.match(scan, /NOCX:"Nocturnal"/);
assert.match(scan, /readCustodialHomeCache/);
assert.doesNotMatch(scan, /catch\{return\[\{display_name:"Alijah Collins"\}/);
assert.match(scan, /completionDraftBinding/);
assert.match(scan, /MemphisScanSync\.saveCompletionDraft/);
assert.match(scan, /await restoreCompletionDraft/);
assert.match(scanSync, /COMPLETION_DRAFT_DB_NAME: 'mz_scan_completion_drafts'/);
assert.match(scanSync, /custodial-native-start-transport\.v1/);
assert.match(scanSync, /custodial-native-completion-transport\.v1/);
assert.match(scanSync, /originalNativeStartAttestation/);
assert.match(scanSync, /originalNativeCompletionAttestation/);
assert.match(scan, /Phone verification could not finish\. Your saved work has not been erased/);
assert.match(scan, /storage_unavailable\|manager_recovery/);
assert.match(scan, /manager recovery\|saved answers/);
assert.ok(scan.indexOf('/binding_missing|device_binding_mismatch') < scan.indexOf('/queue|saved(?: cleaning)? work'));
assert.match(scan, /function managerRecoveryError\(message\)\{return Object\.assign\(new Error\(message\),\{code:"custodial_manager_recovery_required"\}\)\}/);
assert.match(scan, /throw managerRecoveryError\("Saved cleaning work needs manager recovery\."\)/);
assert.match(scan, /throw managerRecoveryError\("Saved answers need manager recovery\."\)/);
assert.match(scan, /\.debugPanel\{display:none !important\}/);
assert.match(scan, /\.eyebrow\{display:none\}/);
assert.doesNotMatch(scan, />Pre-Scan|>Scanner|>Server|>Device ID|>Session ID/);

assert.match(reminders, /for \(let cycle = 0; cycle < 2; cycle \+= 1\)/);
assert.match(reminders, /playOneRingtone\(\)[\s\S]*speakOnce\(normalized\)/);
assert.match(reminders, /currentAlertIds/);
assert.match(reminders, /closeActiveAlert\(\{ stopSpeech: true \}\)/);
assert.match(read('mobile/src/custodial/bridge.js'), /get nativeNotifications\(\) \{ return notificationPresentation\.native; \}/);
assert.doesNotMatch(read('mobile/src/custodial/bridge.js'), /nativeNotifications:\s*(?:true|false)/,
  'notification ownership must use the source-owned live mode, not a fixed flag');

assert.doesNotMatch(shell, /compileProofRequested[\s\S]*shouldStayInShell/);
for (const route of ['employee-schedule.html', 'messages.html', 'events.html', 'employee-feedback.html']) {
  assert.match(routes, new RegExp(route.replace('.', '\\.')));
}
assert.doesNotMatch(routes, /navigation:\s*true/);

await import('./feedback-delivery-status-tests.mjs');
await import('./memphis-home-entry-tests.mjs');
console.log('CUSTODIAL_EMPLOYEE_EXPERIENCE_CONTRACT_PASS');

const orderedHomeSections=['class="hubTitle"','class="employeeCard"','class="attendanceCard"','class="weatherCard"','class="homeMenu"'].map(value=>home.indexOf(value));
assert.ok(orderedHomeSections.every((position,index)=>position>=0&&(!index||position>orderedHomeSections[index-1])),'Home follows header, actual employee, guests, weather and apps');
assert.match(home,/class="homeIcon supplyIcon"[^]*?assets\/trail-v1\/supplies-320\.webp/);
assert.doesNotMatch(home,/>Ask Memphis</);
assert.match(home,/<p class="weatherSources">[\s\S]*?Open-Meteo[\s\S]*?CC BY 4.0/);
assert.match(home,/<div class="shiftFacts" hidden>/);
assert.match(home,/<ul id="home-weather-hours"[^>]*hidden/);
