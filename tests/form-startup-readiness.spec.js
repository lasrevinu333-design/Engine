const {test,expect}=require('./helpers/isolated-browser-test.cjs');
const {currentLeadershipSession}=require('./helpers/current-leadership-session.cjs');
test.use({hasTouch:true});
function latch(){let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};}
async function localAPI(page,handler){
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='127.0.0.1')return route.continue();
    if(url.hostname!=='memphis-zoo-mcp.onrender.com')return route.abort();
    const result=await handler(url.pathname,route.request());
    if(result===undefined)return route.abort();
    return route.fulfill({contentType:'application/json',body:JSON.stringify(result)});
  });
}
for(const entry of ['guest-qr','guest-report']){
  test(entry+' keeps entered fields while approval loads and can submit before issue history arrives',async({page})=>{
    const approval=latch(),history=latch(),posted=[];
    await localAPI(page,async(path,request)=>{
      if(path==='/guest-api/status'){await approval.promise;return {ok:true,data:{enabled:true}};}
      if(path==='/guest-api/locations/TEST')return {ok:true,data:{location_code:'TEST',location_name:'Fixture location'}};
      if(path==='/guest-api/locations/TEST/issues'){await history.promise;return {ok:true,data:[]};}
      if(path==='/guest-api/report-cleanliness'){posted.push(request.postDataJSON());return {ok:true,data:{}};}
    });
    await page.goto('/'+entry+'.html?code=TEST');
    await page.selectOption('#issue-type','Trash overflowing');
    await page.fill('#notes','Fixture note');
    await page.locator('#guest-name').press('Enter');
    await page.evaluate(()=>document.querySelector('#report-form').requestSubmit());
    await expect(page.locator('#send-report')).toBeDisabled();
    await expect(page.locator('#notes')).toHaveValue('Fixture note');
    expect(posted).toEqual([]);
    approval.resolve();
    await page.locator('#send-report').tap();
    await expect(page.locator('#status')).toContainText('accepted');
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({location_code:'TEST',notes:'Fixture note'});
    expect(new URL(page.url()).search).toBe('?code=TEST');
    history.resolve();
  });
  test(entry+' keeps an unapproved public form closed',async({page})=>{
    const paths=[];
    await localAPI(page,path=>{paths.push(path);return path==='/guest-api/status'?{ok:true,data:{enabled:false}}:undefined;});
    await page.goto('/'+entry+'.html?code=TEST');
    await expect(page.locator('#report-card')).toBeHidden();
    await expect(page.locator('#send-report')).toBeDisabled();
    expect(paths).not.toContain('/guest-api/report-cleanliness');
  });
}
test('coverage entered before the first read survives and submits against the returned revision',async({page})=>{
  const ready=latch(),changes=[];
  const initial={enabled:true,ends_at:'2032-06-01T12:00:00Z',revision:7};
  await localAPI(page,async(path,request)=>{
    if(path==='/custodial-leadership-api/session')return currentLeadershipSession();
    if(path==='/admin-api/access/coverage'){
      if(request.method()==='GET'){await ready.promise;return {ok:true,data:initial};}
      const body=request.postDataJSON();changes.push(body);return {ok:true,data:{...initial,...body,revision:8}};
    }
  });
  await page.goto('/owner-access.html');
  await expect(page.locator('#coverage-form')).toBeVisible();
  await page.fill('#coverage-end','2033-10-04T11:45');
  await page.fill('#coverage-reason','Fixture coverage note');
  await page.locator('#coverage-reason').press('Enter');
  await page.evaluate(()=>document.querySelector('#coverage-form').requestSubmit());
  await expect(page.locator('#enable')).toBeDisabled();
  expect(changes).toEqual([]);
  ready.resolve();
  await expect(page.locator('#enable')).toBeEnabled();
  await expect(page.locator('#coverage-end')).toHaveValue('2033-10-04T11:45');
  const expectedEnd=await page.locator('#coverage-end').evaluate(el=>new Date(el.value).toISOString());
  await page.locator('#enable').tap();
  await expect(page.locator('#status')).toContainText('Saved');
  expect(changes).toEqual([{enabled:true,ends_at:expectedEnd,reason:'Fixture coverage note',expected_revision:7}]);
});
test('a pending protected cleaning draft prevents default navigation and submits its recovered original once',async({page})=>{
  await localAPI(page,()=>undefined);
  await page.goto('/index.html?scan_demo=start');
  await page.evaluate(()=>{
    const context={sessionUuid:'fixture-session',locationCode:'FIX',deviceId:'fixture-device',employeeName:'Fixture employee',locationType:'restroom',formType:'restroom'};
    history.replaceState({},'', '/index.html?code=FIX&action=complete&session_uuid=fixture-session');
    window.submissions=[];
    window.restoreCompletionDraft=async(session,form)=>{
      await new Promise(done=>{window.finishDraftRead=done;});
      form.querySelector('textarea[name=note]').value='Saved fixture answers';
      form.querySelector('input[name=services]').checked=true;
    };
    window.saveCompletionDraft=async()=>{};
    window.completeSessionMaybeQueued=async(session,answers)=>{window.submissions.push({session,answers});return {status:'pending'};};
    window.rendering=renderCompletionForm(context);
  });
  const url=page.url(),form=page.locator('#completion-form'),submit=form.getByRole('button',{name:'Submit Completion'});
  await expect(form.locator('[name=note]')).toBeDisabled();
  await expect(submit).toBeDisabled();
  await submit.tap({force:true});
  await page.keyboard.press('Enter');
  await form.evaluate(el=>el.requestSubmit());
  expect(page.url()).toBe(url);
  expect(await page.evaluate(()=>window.submissions)).toEqual([]);
  await page.evaluate(async()=>{window.finishDraftRead();await window.rendering;});
  await expect(form.locator('[name=note]')).toHaveValue('Saved fixture answers');
  await submit.tap();
  await expect.poll(()=>page.evaluate(()=>window.submissions.length)).toBe(1);
  expect(await page.evaluate(()=>window.submissions[0])).toMatchObject({session:'fixture-session',answers:{note:'Saved fixture answers'}});
  expect(page.url()).toBe(url);
});

for(const kind of ['restroom','exhibit']){
  test(kind+' records an explicit check with issues and keeps conflicting choices for correction',async({page})=>{
    await localAPI(page,()=>undefined);
    await page.goto('/index.html?scan_demo=start');
    await page.evaluate(async kind=>{
      window.submissions=[];
      window.saveCompletionDraft=async()=>{};
      window.restoreCompletionDraft=async()=>{};
      window.completeSessionMaybeQueued=async(session,answers)=>{
        window.submissions.push({session,answers});return {status:'pending'};
      };
      await renderCompletionForm({sessionUuid:'fixture-session',locationCode:'FIX',deviceId:'fixture-device',
        formType:kind,locationType:kind,employeeName:'Fixture employee'});
    },kind);
    const form=page.locator('#completion-form'),check=form.getByLabel('Checked — no cleaning needed');
    const submit=form.getByRole('button',{name:'Submit Completion'});
    await submit.tap();await expect(page.locator('#completion-status')).toContainText('Select at least one');
    await check.check();const service=form.locator('input[name=services]').first();await service.check();
    await submit.tap();await expect(page.locator('#completion-status')).toContainText('have not been cleared');
    await expect(check).toBeChecked();await expect(service).toBeChecked();
    expect(await page.evaluate(()=>window.submissions)).toEqual([]);
    await service.uncheck();
    const issue=form.locator('input[name=issues]').first(),issueName=await issue.inputValue();
    await issue.check();await form.locator('[name=note]').fill('Fixture maintenance note');
    await submit.tap();
    await expect.poll(()=>page.evaluate(()=>window.submissions.length)).toBe(1);
    expect(await page.evaluate(()=>window.submissions[0])).toMatchObject({session:'fixture-session',
      answers:{work_result:'checked_no_cleaning_needed',services_performed:[],attention_needed:true,
        maintenance_issues_found:[issueName],note:'Fixture maintenance note'}});
  });
}
