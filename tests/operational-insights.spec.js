const {currentLeadershipSession}=require('./helpers/current-leadership-session.cjs');
const { test, expect } = require('./helpers/isolated-browser-test.cjs');

const employeeTammy = '00000000-0000-4000-8000-000000000111';
const employeeSherita = '00000000-0000-4000-8000-000000000112';
const locationTeton = '00000000-0000-4000-8000-000000000211';
const locationCatHouse = '00000000-0000-4000-8000-000000000212';
const sessionTammy = '00000000-0000-4000-8000-000000000311';
const sessionSherita = '00000000-0000-4000-8000-000000000312';
const eligibleSessionEndedAt = new Date(Date.now() - (15 * 60 * 1000)).toISOString();
const eligibleSessionStartedAt = new Date(Date.parse(eligibleSessionEndedAt) - (45 * 60 * 1000)).toISOString();
const eligibleUntil = new Date(Date.parse(eligibleSessionEndedAt) + (24 * 60 * 60 * 1000)).toISOString();

function authPayload(){return currentLeadershipSession({deviceId:'ui-audit-browser',managerId:'00000000-0000-4000-8000-000000000901',credentialId:'00000000-0000-4000-8000-000000000902',displayName:'Synthetic selected insights manager'});}

const performance = [
  {
    employee_id: employeeTammy, employee_code: 'EMP004', employee_name: 'Tammy Miller',
    location_id: locationTeton, location_code: 'TETX', location_name: 'Teton',
    cleaning_count: 5, cleanings_last_30_days: 5, average_duration_minutes: 45,
    median_duration_minutes: 44, duration_delta_from_location_minutes: -19.3,
    inspection_count: 4, average_inspection_score: 96, inspection_pass_rate_pct: 100,
    maintenance_ticket_count: 0, latest_cleaning_at: '2026-07-22T14:45:00Z',
  },
  {
    employee_id: employeeSherita, employee_code: 'EMP007', employee_name: 'Sherita James',
    location_id: locationTeton, location_code: 'TETX', location_name: 'Teton',
    cleaning_count: 4, cleanings_last_30_days: 4, average_duration_minutes: 90,
    median_duration_minutes: 88, duration_delta_from_location_minutes: 25.7,
    inspection_count: 3, average_inspection_score: 72, inspection_pass_rate_pct: 0,
    maintenance_ticket_count: 1, latest_cleaning_at: '2026-07-21T16:30:00Z',
  },
];

const sessions = [
  {
    session_id: sessionTammy, status: 'closed', employee_id: employeeTammy, employee_code: 'EMP004', employee_name: 'Tammy Miller',
    location_id: locationTeton, location_code: 'TETX', location_name: 'Teton', started_at: eligibleSessionStartedAt, ended_at: eligibleSessionEndedAt,
    duration_minutes: 45, services_performed: ['Floors', 'Glass', 'Trash'], maintenance_ticket_count: 0, open_maintenance_ticket_count: 0,
    inspection_count: 4, latest_inspection_score: 96, cleaning_note: 'Inspection-ready finish.',
    inspection_eligible: true, inspection_eligible_until: eligibleUntil, inspection_freshness_window_hours: 24,
  },
  {
    session_id: sessionSherita, status: 'closed', employee_id: employeeSherita, employee_code: 'EMP007', employee_name: 'Sherita James',
    location_id: locationTeton, location_code: 'TETX', location_name: 'Teton', started_at: '2026-07-21T15:00:00Z', ended_at: '2026-07-21T16:30:00Z',
    duration_minutes: 90, services_performed: ['Floors', 'Trash'], maintenance_ticket_count: 1, open_maintenance_ticket_count: 1,
    inspection_count: 3, latest_inspection_score: 72, cleaning_note: 'Detail work needs coaching.',
    inspection_eligible: false, inspection_eligible_until: '2026-07-22T16:30:00Z', inspection_freshness_window_hours: 24,
  },
];

const tickets = [{
  location_id: locationCatHouse, location_code: 'CATHOUSE_CAFE_W', location_name: "Cat House Café Women's Restroom",
  issue_category: 'Plumbing', issue_category_key: 'plumbing', fixture_type: 'Stall', fixture_identifier: 'Stall 2',
  ticket_count_last_7_days: 3, ticket_count_last_30_days: 3, ticket_count_last_90_days: 3,
  total_ticket_count: 3, open_ticket_count: 1, recurrence_status: 'hotspot', average_resolution_hours: 18.4,
  first_reported_at: '2026-07-16T15:00:00Z', latest_reported_at: '2026-07-22T13:00:00Z', issue_signature: 'stall2-plumbing-hotspot',
}];

const inspections = [{
  id: '00000000-0000-4000-8000-000000000411', session_id: sessionTammy, inspection_type: 'manager_spot_check',
  location_name_snapshot: 'Teton', employee_name_snapshot: 'Tammy Miller', inspector_name_snapshot: 'Eric Operle',
  session_duration_minutes: 45, overall_score: 96, appearance_score: 100, sanitation_score: 95, detail_score: 95,
  passed: true, critical_failure: false, follow_up_required: false, inspected_at: '2026-07-22T15:00:00Z', notes: 'Excellent result.',
}];

const inspectionCoverage = {
  completed_session_count: 10,
  inspected_session_count: 4,
  uninspected_session_count: 6,
  inspection_coverage_pct: 40,
  inspection_coverage_target_pct: 0,
  needs_attention: false,
  window_days: 30,
};

async function installBackend(context, capture = {}) {
  await context.route('https://memphis-zoo-mcp.onrender.com/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const auth = request.headers().authorization || '';
    if (url.pathname === '/custodial-leadership-api/session') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(authPayload()) });
    if (url.pathname.startsWith('/analytics-api/') && !auth.startsWith('Bearer ')) {
      return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Custodial Manager access is required.' }) });
    }
    if (url.pathname === '/analytics-api/cleaning-performance') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: performance }) });
    if (url.pathname === '/analytics-api/session-facts') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: sessions }) });
    if (url.pathname === '/analytics-api/ticket-trends') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: tickets }) });
    if (url.pathname === '/analytics-api/inspections' && request.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: inspections }) });
    if (url.pathname === '/analytics-api/inspection-coverage') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: inspectionCoverage }) });
    if (url.pathname === '/analytics-api/inspections' && request.method() === 'POST') {
      capture.payload = request.postDataJSON();
      capture.idempotencyKey = request.headers()['idempotency-key'];
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { ...capture.payload, id: 'saved-inspection' } }) });
    }
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Not found.' }) });
  });
}

for (const viewport of [
  { name: 'Samsung phone', width: 390, height: 667 },
  { name: 'desktop', width: 1440, height: 900 },
]) {
  test(`${viewport.name}: insights are readable, comparable, and clear of the viewport`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
    await installBackend(context);
    const page = await context.newPage();
    await page.goto('/operational-insights.html');
    await expect(page.getByRole('heading', { name: 'Operational Insights' })).toBeVisible();
    const performanceList = page.locator('#performance-list');
    await expect(performanceList.getByText('Tammy Miller · Teton', { exact: true })).toBeVisible();
    await expect(performanceList.getByText('Sherita James · Teton', { exact: true })).toBeVisible();
    await expect(performanceList.getByText('45 min', { exact: true })).toBeVisible();
    await expect(performanceList.getByText('1h 30m', { exact: true })).toBeVisible();
    await expect(performanceList.getByText('96.0%', { exact: true })).toBeVisible();
    await expect(performanceList.getByText('72.0%', { exact: true })).toBeVisible();
    await expect(page.locator('#summary-coverage')).toHaveText('4');
    await expect(page.locator('#summary-coverage-detail')).toHaveText('4 of 10 sessions sampled · no quota');
    await expect(page.locator('#inspection-coverage-card')).not.toHaveClass(/needsAttention/);

    const back = page.getByRole('link', { name: 'Back' });
    const box = await back.boundingBox();
    expect(Math.round(box.width)).toBe(116);
    expect(Math.round(box.height)).toBe(52);
    const headerBox = await page.locator('.insightsHeader').boundingBox();
    expect(headerBox).not.toBeNull();
    expect(box.x).toBeGreaterThanOrEqual(headerBox.x);
    expect(box.x - headerBox.x).toBeLessThan(24);
    expect(box.x + box.width).toBeLessThanOrEqual(headerBox.x + headerBox.width);
    const brandBox = await page.locator('.insightsBrand').boundingBox();
    expect(brandBox).not.toBeNull();
    expect(box.y).toBeGreaterThanOrEqual(headerBox.y);
    expect(Math.abs((box.y + (box.height / 2)) - (brandBox.y + (brandBox.height / 2)))).toBeLessThanOrEqual(1);
    expect(box.y + box.height).toBeLessThanOrEqual(headerBox.y + headerBox.height);

    const geometry = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(geometry.scroll).toBeLessThanOrEqual(geometry.client + 2);

    await page.getByRole('tab', { name: 'Ticket Trends' }).click();
    await expect(page.getByText("Cat House Café Women's Restroom")).toBeVisible();
    await expect(page.getByText('Plumbing · Stall · Stall 2')).toBeVisible();
    await expect(page.getByText('3 in 7 days')).toBeVisible();
    await expect(page.getByText('hotspot', { exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`operational-insights-${viewport.name.replaceAll(' ', '-').toLowerCase()}.png`), fullPage: true });
    await context.close();
  });
}

// Original recording cases are retained in the frozen baseline. The supplied
// current page keeps historical evidence readable and retires new recording.
test('cleaning history preserves exact employee/session attribution while new inspection recording stays retired',async({browser})=>{
 const capture={},context=await browser.newContext({viewport:{width:390,height:844}});try{
  await installBackend(context,capture);const page=await context.newPage();await page.goto('/operational-insights.html');await page.getByRole('tab',{name:'Cleanings'}).click();
  for(const [id,name]of [[sessionTammy,'Tammy Miller'],[sessionSherita,'Sherita James']])await expect(page.locator('[data-session-id="'+id+'"]').filter({hasText:name})).toBeVisible();
  await expect(page.getByRole('button',{name:'Inspect',exact:true})).toHaveCount(0);await expect(page.locator('#inspection-overlay')).toHaveCount(0);expect(capture.payload).toBeUndefined();
 }finally{await context.close();}
});
test('expired historical eligibility cannot reopen retired inspection recording or send a write',async({browser})=>{
 const capture={},context=await browser.newContext();try{await installBackend(context,capture);const page=await context.newPage();await page.goto('/operational-insights.html');await page.getByRole('tab',{name:'Cleanings'}).click();
  await expect(page.locator('[data-session-id="'+sessionTammy+'"]').filter({hasText:'Tammy Miller'})).toBeVisible();await page.evaluate(deadline=>{Date.now=()=>Date.parse(deadline)+1;},eligibleUntil);
  await expect(page.getByRole('button',{name:'Save Inspection',exact:true})).toHaveCount(0);await expect(page.getByRole('dialog')).toHaveCount(0);expect(capture.payload).toBeUndefined();
 }finally{await context.close();}
});
test('insights keyboard focus follows the active history tab without a retired recording dialog',async({browser})=>{
 const context=await browser.newContext({viewport:{width:1440,height:900}});try{await installBackend(context);const page=await context.newPage();await page.goto('/operational-insights.html');const tab=page.getByRole('tab',{name:'Performance'});await tab.focus();
  await page.keyboard.press('ArrowRight');await expect(page.getByRole('tab',{name:'Cleanings'})).toBeFocused();await expect(page.getByRole('tabpanel',{name:'Cleanings'})).toBeVisible();await page.keyboard.press('End');await expect(page.getByRole('tab').last()).toBeFocused();
  await page.keyboard.press('Home');await expect(tab).toBeFocused();await expect(page.getByRole('tabpanel',{name:'Performance'})).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('#insights-main')).not.toHaveAttribute('aria-hidden','true');
 }finally{await context.close();}
});

test('selected archive can check each held request even when the first stays unavailable',async({browser})=>{
 const context=await browser.newContext({serviceWorkers:'block'});
 try{
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'
    ?route.continue():route.abort('blockedbyclient'));
  await installBackend(context);
  const first={preview_id:'00000000-0000-4000-8000-000000000001',preview_digest:'a'.repeat(64)};
  const second={preview_id:'00000000-0000-4000-8000-000000000002',preview_digest:'b'.repeat(64)};
  const auth=authPayload();
  auth.session.managerSession.claimed_manager_id=auth.session.claimedAccount.accountId;
  await context.route('**/custodial-leadership-api/session',route=>route.fulfill({status:200,json:auth}));
  const calls=[];let secondState='PREVIEW';
  await context.route('**/admin-api/custodial/insights/archive/*',async route=>{
   const req=route.request(),body=req.postDataJSON();
   expect(new URL(req.url()).pathname.endsWith('/status')).toBe(true);
   expect(req.headers()['idempotency-key']).toBe(body.preview_id);
   calls.push(body);
   if(body.preview_id===first.preview_id)return route.fulfill({status:503,json:{ok:false}});
   expect(body).toEqual(second);
   const data={...body,state:secondState,reason:'Synthetic test',expires_at:new Date(Date.now()+60000).toISOString(),
    records:[{session_id:sessionTammy,session_uuid:'synthetic-session',current_location_name:'Synthetic archive room'}]};
   return route.fulfill({status:200,json:{ok:true,contract_version:'insights.archive.v1',data}});
  });
  const page=await context.newPage();
  await page.goto('/operational-insights.html#panel-cleanings');
  await expect(page.locator('#test-archive-controls')).toBeVisible();
  await page.evaluate(refs=>{
   const session=window.MemphisAuth.readSession();
   const owner=JSON.stringify([session.role,session.manager_id,session.claimed_manager_id,session.credential_id,session.device_id,session.auth_mode]);
   for(const ref of refs)localStorage.setItem('custodial.insights.original-archive.v2.'+encodeURIComponent(owner)+'.'+ref.preview_id,JSON.stringify(ref));
  },[second,first]);
  await page.reload();
  const choice=page.getByRole('combobox',{name:'Pending archive request'});
  const check=page.getByRole('button',{name:'Check archive status'});
  const confirm=page.getByRole('button',{name:'Archive these test records'});
  const status=page.locator('#test-archive-status');
  await expect(choice).toBeVisible();await expect(choice).toHaveValue(first.preview_id);
  expect(calls).toHaveLength(0);
  await check.click();await expect(status).toHaveText('The original archive needs verification. Check its status.');
  await choice.selectOption(second.preview_id);await check.click();
  await expect(page.locator('#test-archive-content')).toContainText('Synthetic archive room');
  await expect(confirm).toBeVisible();await expect(choice).toBeVisible();
  await choice.selectOption(first.preview_id);
  await expect(confirm).toBeHidden();await expect(page.locator('#test-archive-content')).toBeEmpty();
  secondState='EXPIRED';
  await choice.selectOption(second.preview_id);await check.click();
  await expect(status).toHaveText('The archive preview expired. Select and review the records again.');
  await expect(choice).toBeHidden();await expect(check).toBeVisible();
  const retained=await page.evaluate(()=>Object.entries(localStorage).filter(([key])=>key.startsWith('custodial.insights.original-archive.v2.')).map(([,v])=>JSON.parse(v)));
  expect(retained).toEqual([first]);
  await check.click();await expect(status).toHaveText('The original archive needs verification. Check its status.');
  expect(calls).toEqual([first,second,second,first]);
 }finally{await context.close();}
});

for(const terminalState of ['ARCHIVED','STALE','EXPIRED']){
 test(`selected archive recovers after closing the original tab and checks ${terminalState} without replay`,async({browser})=>{
  const context=await browser.newContext({serviceWorkers:'block'});
  let finishConfirm,recordConfirm;
  const confirmGate=new Promise(resolve=>{finishConfirm=resolve;});
  const confirmed=new Promise(resolve=>{recordConfirm=resolve;});
  try{
   await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'
     ?route.continue():route.abort('blockedbyclient'));
   await installBackend(context);
   const auth=authPayload(), account=auth.session.claimedAccount.accountId;
   const otherAccount='00000000-0000-4000-8000-000000000909';
   let claimed=account, tokenRound=0;
   const backend='https://memphis-zoo-mcp.onrender.com';
   const fulfill=(route,data,status=200)=>route.fulfill({status,json:data});
   await context.route(backend+'/custodial-leadership-api/session',route=>fulfill(route,{...auth,session:{
    ...auth.session,claimedAccount:{...auth.session.claimedAccount,accountId:claimed},
    managerSession:{...auth.session.managerSession,claimed_manager_id:claimed,token:'synthetic-archive-token-'+tokenRound},
   }}));
   const original={...sessions[0],employee_name:'Synthetic archive subject',location_name:'Synthetic archive location',
    session_uuid:'synthetic-archive-session',device_id:'00000000-0000-4000-8000-000000000915'};
   await context.route(backend+'/analytics-api/session-facts**',route=>fulfill(route,{ok:true,data:[original]}));
   const archiveCalls=[],digest='a'.repeat(64);
   let statusMode='unavailable';
   await context.route(backend+'/admin-api/custodial/insights/archive/*',async route=>{
    const request=route.request(),action=new URL(request.url()).pathname.split('/').at(-1);
    expect(request.method()).toBe('POST');
    expect(request.headers().authorization).toBe('Bearer synthetic-archive-token-'+tokenRound);
    const body=request.postDataJSON();
    expect(request.headers()['idempotency-key']).toBe(body.preview_id);
    archiveCalls.push({action,body});
    const reply=data=>fulfill(route,{ok:true,contract_version:'insights.archive.v1',data});
    if(action==='preview')return reply({state:'PREVIEW',preview_id:body.preview_id,preview_digest:digest,
     expires_at:new Date(Date.now()+60000).toISOString(),reason:body.reason,
     records:[{session_id:original.session_id,session_uuid:original.session_uuid,
      current_employee_name:original.employee_name,current_location_name:original.location_name}]});
    if(action==='confirm'){recordConfirm(body);await confirmGate;return;}
    expect(action).toBe('status');
    if(statusMode==='unavailable')return fulfill(route,{ok:false},503);
    return reply({state:terminalState,preview_id:body.preview_id,preview_digest:statusMode==='mismatch'?'b'.repeat(64):digest,
     ...(terminalState==='ARCHIVED'?{archived_count:1}:{})});
   });
   const open=async()=>{
    const page=await context.newPage();
    await page.goto('/operational-insights.html#panel-cleanings');
    await expect(page.locator('#cleanings-list')).toContainText(original.employee_name);
    return page;
   };
   const first=await open();
   await expect(first.getByRole('button',{name:'Check archive status'})).toBeHidden();
   await first.getByRole('checkbox',{name:'Select as a test record'}).check();
   await first.getByRole('textbox',{name:'Reason for selecting these test records'}).fill('Synthetic fixture reason');
   await first.getByRole('button',{name:'Preview selected test records'}).click();
   await expect(first.locator('#test-archive-content')).toContainText(original.employee_name);
   await first.getByRole('button',{name:'Archive these test records'}).click();
   const reference=await confirmed;
   expect(Object.keys(reference).sort()).toEqual(['preview_digest','preview_id']);
   expect(await first.evaluate(()=>{const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);return event.defaultPrevented;})).toBe(true);
   const savedReferences=page=>page.evaluate(()=>Object.entries(localStorage)
     .filter(([key])=>key.startsWith('custodial.insights.original-archive.v2.')).map(([,value])=>JSON.parse(value)));
   expect(await savedReferences(first)).toEqual([reference]);
   await first.close();
   finishConfirm();

   claimed=otherAccount;tokenRound++;
   const other=await open();
   await expect(other.getByRole('button',{name:'Check archive status'})).toBeHidden();
   expect(archiveCalls.map(call=>call.action)).toEqual(['preview','confirm']);
   await other.close();

   claimed=account;tokenRound++;
   const reopened=await open(),status=reopened.locator('#test-archive-status');
   expect(await reopened.evaluate(()=>Object.keys(sessionStorage)
     .filter(key=>key.startsWith('custodial.insights.original-archive.')))).toEqual([]);
   const check=reopened.getByRole('button',{name:'Check archive status'});
   await expect(check).toBeVisible();
   await expect(status).toHaveText('A previous archive needs verification.');
   expect(archiveCalls.map(call=>call.action)).toEqual(['preview','confirm']);
   for(const mode of ['unavailable','mismatch']){
    statusMode=mode;
    await check.click();
    await expect(status).toHaveText('The original archive needs verification. Check its status.');
    expect(await savedReferences(reopened)).toEqual([reference]);
    await expect(reopened.getByRole('button',{name:'Archive these test records'})).toBeHidden();
   }
   statusMode='matched';
   await check.click();
   await expect(status).toHaveText({
    ARCHIVED:'1 selected test record(s) archived from Insights. Their history is preserved.',
    STALE:'The selected records changed. Review a new selection.',
    EXPIRED:'The archive preview expired. Select and review the records again.',
   }[terminalState]);
   expect(await savedReferences(reopened)).toEqual([]);
   await expect(check).toBeHidden();
   expect(archiveCalls.map(call=>call.action)).toEqual(['preview','confirm','status','status','status']);
   for(const call of archiveCalls.slice(2))expect(call.body).toEqual(reference);
  }finally{finishConfirm();await context.close();}
 });
}

test('archive confirmation checks expiry again before saving or posting',async({page,baseURL})=>{
  await page.route('**/*',route=>new URL(route.request().url()).origin===baseURL?route.continue():route.abort());
  await installBackend(page);
  const auth=authPayload();auth.session.managerSession.claimed_manager_id=auth.session.claimedAccount.accountId;
  await page.route('**/custodial-leadership-api/session',route=>route.fulfill({json:auth}));
  const original={...sessions[0],session_uuid:'synthetic-expiring-preview',device_id:'00000000-0000-4000-8000-000000000915'};
  await page.route('**/analytics-api/session-facts**',route=>route.fulfill({json:{ok:true,data:[original]}}));
  const actions=[],expiresAt=Date.now()+60000;
  await page.route('**/admin-api/custodial/insights/archive/*',route=>{
    actions.push(new URL(route.request().url()).pathname.split('/').at(-1));
    const req=route.request().postDataJSON();
    return route.fulfill({json:{ok:true,contract_version:'insights.archive.v1',data:{
      ...req,state:'PREVIEW',preview_digest:'c'.repeat(64),expires_at:new Date(expiresAt).toISOString(),records:req.selections
    }}});
  });
  await page.goto(baseURL+'/operational-insights.html#panel-cleanings');
  await page.locator('[data-test-record-select]').first().check();
  await page.locator('#test-archive-reason').fill('Synthetic test cleaning');
  await page.locator('#preview-test-archive').click();
  await expect(page.locator('#confirm-test-archive')).toBeVisible();
  await page.evaluate(expiresAt=>{
    const realNow=Date.now;
    try {Date.now=()=>expiresAt;document.getElementById('confirm-test-archive').click();}
    finally {Date.now=realNow;}
  },expiresAt);
  await expect(page.locator('#confirm-test-archive')).toBeHidden();
  await expect(page.locator('#test-archive-status')).toContainText('expired');
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('custodial.insights.original-archive.v2.')))).toEqual([]);
  expect(actions).toEqual(['preview']);
});

test('held request reviewed in one tab after a matching terminal check in another tab',async({browser,baseURL})=>{
 const ctx=await browser.newContext({serviceWorkers:'block'});
 try{
  await ctx.route('**/*',route=>new URL(route.request().url()).origin===baseURL?route.continue():route.abort());
  await installBackend(ctx);
  const auth=authPayload();auth.session.managerSession.claimed_manager_id=auth.session.claimedAccount.accountId;
  await ctx.route('**/custodial-leadership-api/session',route=>route.fulfill({status:200,json:auth}));
  const ref={preview_id:'a5555555-5555-4555-8555-555555555555',preview_digest:'a'.repeat(64)};
  let terminal=false;const calls=[];
  await ctx.route('**/admin-api/custodial/insights/archive/*',route=>{
   const action=new URL(route.request().url()).pathname.split('/').at(-1);const req=route.request(),body=req.postDataJSON();
   expect(body).toEqual(ref);calls.push({action,original:body.preview_id,held:terminal?'terminal':'preview'});
   const data=terminal?{...ref,state:'ARCHIVED',archived_count:1}:{...ref,state:'PREVIEW',reason:'Synthetic',expires_at:new Date(Date.now()+60000).toISOString(),records:[{session_id:sessionTammy,session_uuid:'synthetic-case',current_location_name:'Synthetic archive room'}]};
   return route.fulfill({status:200,json:{ok:true,contract_version:'insights.archive.v1',data}});
  });
  const open=async()=>{const p=await ctx.newPage();await p.goto(baseURL+'/operational-insights.html#panel-cleanings');await expect(p.locator('#test-archive-controls')).toBeVisible();return p;};
  const one=await open();
  await one.evaluate(ref=>{
   const s=window.MemphisAuth.readSession();const owner=JSON.stringify([s.role,s.manager_id,s.claimed_manager_id,s.credential_id,s.device_id,s.auth_mode]);
   localStorage.setItem('custodial.insights.original-archive.v2.'+encodeURIComponent(owner)+'.'+ref.preview_id,JSON.stringify(ref));
  },ref);
  await one.reload();const two=await open();
  const check=p=>p.getByRole('button',{name:'Check archive status'});
  await check(one).click();
  const confirm=one.getByRole('button',{name:'Archive these test records'});await expect(confirm).toBeVisible();
  await one.evaluate(()=>{window.__archivedReleaseSeen=false;window.addEventListener('storage',e=>{if(e.key?.startsWith('custodial.insights.original-archive.v2.')&&e.newValue===null)window.__archivedReleaseSeen=true;});});
  const otherId='b5555555-5555-4555-8555-555555555555';
  await two.evaluate(({ref,otherId})=>{
   const originalKey=Object.keys(localStorage).find(key=>key.endsWith(ref.preview_id));
   localStorage.setItem(originalKey.replace(ref.preview_id,otherId),JSON.stringify({preview_id:otherId,preview_digest:'b'.repeat(64)}));
  },{ref,otherId});
  const selector=one.locator('#test-archive-request');
  await expect(selector).toBeVisible();
  await expect(selector.locator('option')).toHaveText([ref.preview_id,otherId]);
  await expect(confirm).toBeVisible();
  terminal=true;await check(two).click();await expect(two.locator('#test-archive-status')).toContainText('archived from Insights');
  await expect.poll(()=>one.evaluate(()=>window.__archivedReleaseSeen)).toBe(true);
  const saved=await one.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('custodial.insights.original-archive.v2.')).length);
  expect(saved).toBe(1);await expect(selector.locator('option')).toHaveText([otherId]);await expect(confirm).toBeHidden();
  await one.locator('#confirm-test-archive').dispatchEvent('click');
  expect(calls.map(v=>v.action)).toEqual(['status','status']);
 }finally{await ctx.close();}
});
