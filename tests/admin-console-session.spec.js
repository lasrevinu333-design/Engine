const {test,expect}=require('./helpers/isolated-browser-test.cjs');
const {currentLeadershipSession}=require('./helpers/current-leadership-session.cjs');

function deferred(){
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  return {promise,resolve};
}
function bundle(employee){
  return {ok:true,data:{snapshot:{open_ticket_count:31},devices:[{device_id:'Fixture phone',assigned_employee_name:employee}]}};
}
const auditId='65000000-0000-4000-8000-000000000023';
function receipt(paused,replayed=false){
  return {ok:true,canary_paused:paused,device_identifier:'KIOSK_08',audit_id:auditId,replayed};
}
async function setup(page){
  let identity=currentLeadershipSession();
  const handlers={bundle:()=>bundle('Initial employee'),health:()=>({ok:true,authenticated:true}),control:()=>receipt(true)};
  const actions=[];
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='127.0.0.1')return route.continue();
    if(url.hostname!=='memphis-zoo-mcp.onrender.com')return route.abort();
    let response;
    if(url.pathname==='/custodial-leadership-api/session')response=identity;
    else if(url.pathname==='/admin-api/health')response=await handlers.health();
    else if(url.pathname==='/admin-api/bundle')response=await handlers.bundle();
    else if(url.pathname==='/admin-api/release-canary-rollback'){
      actions.push({body:route.request().postDataJSON(),id:route.request().headers()['idempotency-key']});
      response=await handlers.control();
    }else return route.abort();
    return route.fulfill({status:response.http||200,contentType:'application/json',body:response.raw??JSON.stringify(response)});
  });
  await page.goto('/admin.html');
  await expect(page.getByText('Initial employee',{exact:true})).toBeVisible();
  return {handlers,actions,changeManager(){identity=currentLeadershipSession({credentialId:'42000000-0000-4000-8000-000000000007'});}};
}
async function openControl(page,mode){
  await page.click('#'+mode+'-release-canary-btn');
  await page.fill('#modal-textarea','Synthetic fixture reason');
}
test('clearing during a read withdraws all rows and modal details until fresh admission',async({page})=>{
  const {handlers}=await setup(page);
  const pending=deferred(),started=deferred();
  handlers.bundle=()=>{started.resolve();return pending.promise;};
  await page.evaluate(()=>{window.oldRead=refreshAdmin();});
  await started.promise;
  await openControl(page,'pause');
  await page.evaluate(()=>document.querySelector('#forget-key-btn').click());
  await expect(page.locator('#modal-textarea')).toHaveValue('');
  await expect(page.locator('#modal-ticket-id')).toBeEmpty();
  await expect(page.locator('#release-canary-controls')).toBeHidden();
  await expect(page.getByText('Initial employee',{exact:true})).toHaveCount(0);
  pending.resolve(bundle('Late employee'));
  await page.evaluate(()=>window.oldRead);
  await expect(page.getByText('Late employee')).toHaveCount(0);
  await expect(page.locator('#devices-count')).toHaveText('0 devices');
  await expect(page.locator('#last-refresh-pill')).toHaveText(/never/);
  expect(await page.evaluate(()=>[state.bundle,Boolean(window.MemphisAuth.readSession())])).toEqual([null,true]);
  handlers.bundle=()=>bundle('Readmitted employee');
  await page.click('#unlock-btn');
  await expect(page.getByText('Readmitted employee',{exact:true})).toBeVisible();
});
test('clearing while verification is pending cannot reopen the console',async({page})=>{
  const {handlers}=await setup(page);
  const pending=deferred(),started=deferred();
  handlers.health=()=>{started.resolve();return pending.promise;};
  await page.evaluate(()=>{window.oldHealth=authenticateAndRefresh(true);});
  await started.promise;
  await page.click('#forget-key-btn');
  pending.resolve({ok:true,authenticated:true});
  await page.evaluate(()=>window.oldHealth);
  await expect(page.locator('#auth-pill')).toHaveText('Unavailable');
  expect(await page.evaluate(()=>state.bundle)).toBeNull();
});
for(const status of [401,403,503]){
  test('bundle HTTP '+status+' distinguishes denied access from a transient error',async({page})=>{
    const {handlers}=await setup(page);
    handlers.bundle=()=>({http:status,ok:false,error:'Fixture error'});
    await page.click('#refresh-btn');
    await expect(page.locator('#message-pill')).toContainText(status===503?'Refresh failed':'session rejected');
    await expect(page.getByText('Initial employee',{exact:true})).toHaveCount(status===503?1:0);
  });
}
test('changing manager during a release action withdraws old rows and the late receipt',async({page})=>{
  const f=await setup(page);
  const pending=deferred(),started=deferred();
  f.handlers.control=()=>{started.resolve();return pending.promise;};
  await openControl(page,'pause');
  await page.evaluate(()=>{window.oldAction=confirmActionModal();});
  await started.promise;
  f.changeManager();
  await page.evaluate(()=>window.MemphisAuth.refreshLeadershipSession());
  pending.resolve(receipt(true));
  await page.evaluate(()=>window.oldAction);
  await expect(page.locator('#release-canary-controls')).toBeHidden();
  expect(await page.evaluate(()=>[state.bundle,state.lastReleaseCanaryResult])).toEqual([null,null]);
  expect(f.actions.length).toBe(1);
});
test('incomplete and contradictory receipts leave the original action unconfirmed',async({page})=>{
  const f=await setup(page);
  await openControl(page,'pause');
  for(const bad of [{raw:''},{raw:'<html>'},{ok:true},receipt(false),{...receipt(true),audit_id:''},{...receipt(true),device_identifier:''},{...receipt(true),replayed:null}]){
    f.handlers.control=()=>bad;
    await page.click('#modal-confirm-btn');
    await expect(page.locator('#message-pill')).toContainText('could not be confirmed');
    await expect(page.locator('#release-canary-status')).toContainText('unconfirmed');
    expect(await page.evaluate(()=>state.lastReleaseCanaryResult)).toBeNull();
  }
  f.handlers.control=()=>receipt(true,true);
  await page.click('#modal-confirm-btn');
  await expect(page.locator('#release-canary-status')).toHaveText(/recorded as paused.*Existing audit record/);
  expect(new Set(f.actions.map(a=>a.id)).size).toBe(1);
  expect(f.actions.every(a=>a.id===a.body.operation_id&&a.body.action==='pause_canary')).toBe(true);
  f.handlers.control=()=>receipt(false);
  await openControl(page,'resume');
  await page.click('#modal-confirm-btn');
  await expect(page.locator('#release-canary-status')).toHaveText(/recorded as active.*New audit record/);
  expect(f.actions.at(-1).id).not.toBe(f.actions[0].id);
});
