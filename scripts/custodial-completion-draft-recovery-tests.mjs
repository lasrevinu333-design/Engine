#!/usr/bin/env node

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const syncSource = readFileSync(new URL('../memphis-scan-sync.js', import.meta.url), 'utf8');
const server = createServer((request, response) => {
  if (request.url === '/memphis-scan-sync.js') {
    response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
    response.end(syncSource);
    return;
  }
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(`<!doctype html><script>
    let protectedTail = Promise.resolve();
    const principal = {schema_version:'custodial-protected-principal.v1',device_id:'KIOSK_08',employee_id:'33333333-3333-4333-8333-333333333333',credential_id:'44444444-4444-4444-8444-444444444444',assignment_epoch:1};
    window.MemphisMobile = {principalIdentity:()=>JSON.stringify(principal)};
    window.MemphisCustodialSecurity = {
      native: true,
      getStatus: () => ({ ready: true, available: true, quarantined: false, state:'enrolled',generation:1,principal, deviceId: 'KIOSK_08' }),
      waitForStableState: async () => true,
      mutateProtectedWork: async (operation) => {
        const previous = protectedTail;
        let releaseAdmission;
        protectedTail = new Promise((resolve) => { releaseAdmission = resolve; });
        await previous;
        window.__draftAdmissionActive = (window.__draftAdmissionActive || 0) + 1;
        window.__draftAdmissionMax = Math.max(window.__draftAdmissionMax || 0, window.__draftAdmissionActive);
        window.__draftAdmissionCount = (window.__draftAdmissionCount || 0) + 1;
        window.__draftOwnerCheckCount = 0;
        try {
          return await operation({
            deviceId: 'KIOSK_08', generation: 1, state: 'ready',
            assertCurrent: () => {
              window.__draftOwnerCheckCount += 1;
              if (window.__draftOwnerCurrent === false || window.__draftOwnerCheckCount === window.__draftOwnerFailAt) {
                throw Object.assign(new Error('owner changed'), { code: 'custodial_security_generation_changed' });
              }
            },
          });
        } finally {
          window.__draftAdmissionActive -= 1;
          releaseAdmission();
        }
      },
    };
    window.MemphisDeviceIdentity = { resolve: () => ({ deviceId: 'KIOSK_08' }) };
    window.fetch = async () => ({ ok: false, status: 503, json: async () => null, headers: new Headers() });
  </script><script src="/memphis-scan-sync.js"></script>`);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${address.port}/`);
  assert.equal(await page.evaluate(() => window.MemphisScanSync.ready), true);

  const identity = {
    contract_version: 'scan.v4.snapshot-bound-authority',
    session_uuid: '11111111-1111-4111-8111-111111111111',
    client_completion_id: '22222222-2222-4222-8222-222222222222',
    device_id: 'KIOSK_08',
    employee_id: '33333333-3333-4333-8333-333333333333',
    location_code: 'NOCX',
  };
  // Exercise the actual page writer, the real IndexedDB worker, and a renderer restart.
  const scanHtml=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const writer=scanHtml.slice(scanHtml.indexOf('    async function saveCompletionDraft(sessionUuid,form)'),scanHtml.indexOf('    async function clearCompletionDraft('));
  const installForm=async()=>{
    await page.evaluate(input=>{window.testBinding=input;},{...identity,session_uuid:'55555555-5555-4555-8555-555555555555',client_completion_id:'66666666-6666-4666-8666-666666666666'});
    await page.addScriptTag({content:`const completionDraftWrites=new Map();
      const completionDraftBinding=async()=>window.testBinding,completionDraftKey=id=>'mz_scan_completion_draft:'+id;
      const captureCompletionDraft=form=>Object.fromEntries(new FormData(form)),managerRecoveryError=msg=>new Error(msg);
      const mutateCustodialWork=callback=>window.MemphisCustodialSecurity.mutateProtectedWork(callback);
      const form=document.body.appendChild(document.createElement('form'));const note=form.appendChild(document.createElement('input'));note.name='note';
      ${writer}
      window.saveForm=async text=>{note.value=text;await saveCompletionDraft(testBinding.session_uuid,form);};
      window.restoreForm=async()=>{await restoreCompletionDraft(testBinding.session_uuid,form);return note.value;};`});
  };
  await installForm();
  await page.evaluate(()=>saveForm('original fixture answer'));
  const interrupted=await page.evaluate(async()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){if(key===completionDraftKey(testBinding.session_uuid))throw new Error('interrupted mirror write');return original.call(this,key,value);};
    try{await saveForm('newer fixture answer');return null;}catch(e){return e.message;}finally{Storage.prototype.setItem=original;}
  });
  assert.equal(interrupted,'interrupted mirror write');
  await page.reload();await page.evaluate(()=>window.MemphisScanSync.ready);await installForm();
  assert.equal(await page.evaluate(()=>restoreForm()),'newer fixture answer');
  const conflict=await page.evaluate(async()=>{
    const key=completionDraftKey(testBinding.session_uuid),prior=localStorage.getItem(key);
    localStorage.setItem(key,JSON.stringify({...JSON.parse(prior),location_code:'UNRELATED'}));
    const conflicting=localStorage.getItem(key);
    try{await saveForm('must not replace');return null;}catch(e){return [e.message,localStorage.getItem(key)===conflicting,(await MemphisScanSync.loadCompletionDraft(testBinding)).draft.note];}
  });
  assert.deepEqual(conflict,['Saved answers need manager recovery.',true,'newer fixture answer']);
  if (process.argv.includes('--completion-draft-leaf-focus')) {
    assert.equal(await page.evaluate((id) => window.MemphisScanSync.completionDraftExists(id), identity.session_uuid), false,
      'readonly existence on a missing database must report absent');
    assert.equal(await page.evaluate(async () => (await indexedDB.databases()).some((entry) => entry.name === 'mz_scan_completion_drafts')), false,
      'readonly calls must not create the completion-draft database');
    assert.equal(await page.evaluate((input) => window.MemphisScanSync.loadCompletionDraft(input), identity), null,
      'readonly load on a missing database must report absent');
    assert.equal(await page.evaluate(async () => (await indexedDB.databases()).some((entry) => entry.name === 'mz_scan_completion_drafts')), false,
      'readonly load must leave the missing database absent');

    await page.evaluate(() => { window.__draftOwnerFailAt = 4; });
    const staleUpgradeOwner = await page.evaluate(async (input) => {
      try { await window.MemphisScanSync.saveCompletionDraft({ ...input, draft: { work_result: 'details' } }); return null; }
      catch (error) { return error?.code || ''; }
    }, identity);
    assert.equal(staleUpgradeOwner, 'custodial_security_generation_changed', 'a changed owner during database upgrade must refuse the write');
    assert.equal(await page.evaluate(async () => (await indexedDB.databases()).some((entry) => entry.name === 'mz_scan_completion_drafts')), false,
      'a refused upgrade must leave the database absent');
    await page.evaluate(() => { window.__draftOwnerFailAt = null; });

    await page.evaluate(() => { window.__draftOwnerCurrent = false; });
    const forgedContext = await page.evaluate(async (input) => {
      try {
        await window.MemphisScanSync.loadCompletionDraft(input, { assertCurrent() {} });
        return null;
      } catch (error) { return error?.code || ''; }
    }, identity);
    assert.equal(forgedContext, 'custodial_security_generation_changed',
      'an exported load call must ignore a caller-supplied fake owner and consult protected admission');
    await page.evaluate(() => { window.__draftOwnerCurrent = true; });

    const serialized = await page.evaluate(async (input) => {
      const admissionsBefore = window.__draftAdmissionCount;
      const save = window.MemphisScanSync.saveCompletionDraft({
        ...input, draft: { work_result: 'details', issues: ['Sink'], note: 'Slow drain' },
      });
      const concurrentRead = window.MemphisScanSync.loadCompletionDraft(input);
      const [saved, read] = await Promise.all([save, concurrentRead]);
      return {
        saved: saved.draft, read: read.draft,
        additionalAdmissions: window.__draftAdmissionCount - admissionsBefore,
        maxConcurrentAdmissions: window.__draftAdmissionMax,
      };
    }, identity);
    const saved = { draft: serialized.saved };
    assert.deepEqual(serialized.read, serialized.saved, 'a concurrent public read waits behind save and sees its completed draft');
    assert.equal(serialized.additionalAdmissions, 2, 'save uses one admission and the concurrent public read gets its own queued admission');
    assert.equal(serialized.maxConcurrentAdmissions, 1, 'the test fixture serializes protected-work admissions');
    assert.deepEqual(saved.draft, { issues: ['Sink'], note: 'Slow drain', work_result: 'details' },
      'the owned save/read path preserves the exact draft content');
    assert.equal(await page.evaluate((id) => window.MemphisScanSync.completionDraftExists(id), identity.session_uuid), true);
    await page.evaluate((id) => window.MemphisScanSync.deleteCompletionDraft(id), identity.session_uuid);
    assert.equal(await page.evaluate((input) => window.MemphisScanSync.loadCompletionDraft(input), identity), null,
      'the owned delete path removes only the selected completion draft');

    await page.evaluate(() => { window.__draftOwnerCurrent = false; });
    const staleOwner = await page.evaluate(async (input) => {
      try { await window.MemphisScanSync.saveCompletionDraft({ ...input, draft: { work_result: 'details' } }); return null; }
      catch (error) { return error?.code || ''; }
    }, identity);
    assert.equal(staleOwner, 'custodial_security_generation_changed', 'a changed protected owner must refuse the draft write');
    await page.evaluate(() => { window.__draftOwnerCurrent = true; });
    assert.equal(await page.evaluate((id) => window.MemphisScanSync.completionDraftExists(id), identity.session_uuid), false,
      'a refused owner must cause no draft mutation');
    console.log('CUSTODIAL_COMPLETION_DRAFT_LEAF_FOCUS_PASS');
  } else {
  const saved = await page.evaluate((input) => window.MemphisScanSync.saveCompletionDraft({
    ...input,
    draft: { work_result: 'details', issues: ['Sink'], note: 'Slow drain' },
  }), identity);
  assert.match(saved.integrity_sha256, /^[a-f0-9]{64}$/);

  await page.evaluate(() => localStorage.clear());
  const recovered = await page.evaluate((input) => window.MemphisScanSync.loadCompletionDraft(input), identity);
  assert.deepEqual(recovered.draft, { issues: ['Sink'], note: 'Slow drain', work_result: 'details' },
    'the completion answers must survive browser-local storage loss');

  await page.reload();
  assert.equal(await page.evaluate(() => window.MemphisScanSync.ready), true);
  const recoveredAfterProcessRecreation = await page.evaluate((input) => window.MemphisScanSync.loadCompletionDraft(input), identity);
  assert.deepEqual(recoveredAfterProcessRecreation.draft, recovered.draft,
    'the durable draft must survive renderer/process recreation');

  await page.evaluate((record) => {
    localStorage.setItem(`mz_scan_completion_draft:${record.session_uuid}`, JSON.stringify(record));
  }, recoveredAfterProcessRecreation);
  await page.evaluate(async (sessionUuid) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('mz_scan_completion_drafts', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', 'readwrite');
      tx.objectStore('drafts').delete(sessionUuid);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, identity.session_uuid);
  assert.equal(await page.evaluate((input) => window.MemphisScanSync.loadCompletionDraft(input), identity), null,
    'clearing IndexedDB must not fabricate completion answers from a weaker browser copy');
  assert.ok(await page.evaluate((sessionUuid) => localStorage.getItem(`mz_scan_completion_draft:${sessionUuid}`), identity.session_uuid),
    'the surviving weaker copy remains available for the application to quarantine for manager recovery');

  await page.evaluate((input) => window.MemphisScanSync.saveCompletionDraft({
    ...input,
    draft: { work_result: 'details', issues: ['Sink'], note: 'Slow drain' },
  }), identity);

  const mismatch = await page.evaluate(async (input) => {
    try {
      await window.MemphisScanSync.loadCompletionDraft({ ...input, location_code: 'AQUARIUM' });
      return null;
    } catch (error) { return { code: error?.code || '', message: error?.message || '' }; }
  }, identity);
  assert.equal(mismatch.code, 'custodial_storage_unavailable');

  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('mz_scan_completion_drafts', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', 'readwrite');
      const store = tx.objectStore('drafts');
      const request = store.get('11111111-1111-4111-8111-111111111111');
      request.onsuccess = () => store.put({ ...request.result, draft: { work_result: 'full' } });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  const tampered = await page.evaluate(async (input) => {
    try { await window.MemphisScanSync.loadCompletionDraft(input); return null; }
    catch (error) { return { code: error?.code || '', message: error?.message || '' }; }
  }, identity);
  assert.equal(tampered.code, 'custodial_storage_unavailable');
  assert.match(tampered.message, /integrity check failed/);

  const refusedDeletion=await page.evaluate(async(sessionUuid)=>{try{await window.MemphisScanSync.deleteCompletionDraft(sessionUuid);return null;}catch(error){return{code:error.code,message:error.message};}},identity.session_uuid);
  assert.equal(refusedDeletion.code,'custodial_storage_unavailable');
  assert.match(refusedDeletion.message,/integrity check failed/,'damaged original cannot silently be cleared by an ordinary delete');
  const retainedDamage=await page.evaluate(async()=>{const request=indexedDB.open('mz_scan_completion_drafts',1);const db=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});try{return await new Promise((resolve,reject)=>{const r=db.transaction('drafts','readonly').objectStore('drafts').get('11111111-1111-4111-8111-111111111111');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db.close();}});
  assert.deepEqual(retainedDamage.draft,{work_result:'full'},'exact tampered original remains available for explicit recovery');
  console.log('CUSTODIAL_COMPLETION_DRAFT_RECOVERY_PASS');
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
