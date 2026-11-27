const {test,expect}=require('./helpers/isolated-browser-test.cjs');
const {currentLeadershipSession}=require('./helpers/current-leadership-session.cjs');
const ticket='98000000-0000-4000-8000-000000000003';
const build='release-2026.07.19.custodial-v3.12';

async function dashboard(page,mismatch){
  const identity=currentLeadershipSession();
  const manager=identity.session.managerSession;
  const f={summaries:0,eligible:true,posts:[],navigations:0,capabilities:0};
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.hostname==='127.0.0.1'){
      if(request.isNavigationRequest()&&url.pathname==='/dashboard.html')f.navigations++;
      return route.continue();
    }
    if(url.hostname!=='memphis-zoo-mcp.onrender.com')return route.abort();
    let data;
    if(url.pathname==='/custodial-leadership-api/session')data=identity;
    else if(url.pathname==='/version')data={ok:true,contracts:{dashboard:mismatch==='version'?'wrong':'dashboard.v1'}};
    else if(url.pathname==='/dashboard-api/summary'){
      f.summaries++;
      data={ok:true,data:{meta:{contracts:{dashboard:mismatch==='summary'?'wrong':'dashboard.v1'}},
        restrooms:[],exhibits:[],open_tickets:[{ticket_id:ticket,location_name:'Synthetic area',maintenance_issue:'Fixture issue'}]}};
    }else if(url.pathname==='/dashboard-api/ticket-capabilities'){
      f.capabilities++;
      data={ok:true,data:{schema:'custodial.ticket-capabilities.v1',manager_id:manager.manager_id,credential_id:manager.credential_id,
        tickets:[{ticket_id:ticket,status:'open',found:true,scan_session_verified:true,can_close:f.eligible}]}};
    }else if(url.pathname==='/dashboard-api/close-ticket'){
      const body=request.postDataJSON();
      f.posts.push(body);
      data={ok:true,data:{...body,status:'closed',closed_at:'2026-11-27T14:00:00Z',closed_by:'Fixture manager'}};
    }else data={ok:true,data:[]};
    return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.goto('/dashboard.html?build='+build,{waitUntil:'commit'});
  return f;
}
for(const mismatch of ['version','summary']){
  test('persistent '+mismatch+' mismatch permits one corrective navigation and stops reading',async({page})=>{
    const f=await dashboard(page,mismatch);
    await expect(page).toHaveURL(/dashboard_contract_retry=/);
    await expect(page.locator('#refresh-status')).toContainText('Dashboard update required');
    const reads=f.summaries;
    await page.evaluate(async()=>{await refreshData();await refreshData();refreshGpsFreshness();});
    expect(f.navigations).toBe(2);
    expect(f.summaries).toBe(reads);
    expect(f.summaries).toBe(mismatch==='version'?0:2);
    expect(f.capabilities).toBe(0);
    await expect(page.locator('#tickets-wrap')).not.toContainText('Fixture issue');
    expect(f.posts).toEqual([]);
  });
}
for(const eligible of [true,false]){
  test('the scheduled refresh '+(eligible?'preserves the selected closure':'withdraws eligibility with a reason'),async({page})=>{
    await page.clock.install();
    const f=await dashboard(page);
    await expect(page.locator('#refresh-status')).toContainText('Last refresh');
    await page.locator('.closeBtn').click();
    await page.selectOption('#ticket-close-outcome','work_order_sent');
    await page.fill('#ticket-close-reference','Fixture WO 27');
    await page.fill('#ticket-close-notes','Fixture closure notes');
    f.eligible=eligible;
    await page.clock.fastForward(30000);
    await expect.poll(()=>f.capabilities).toBe(2);
    await expect(page.locator('#refresh-status')).toContainText('Last refresh');
    await expect(page.locator('#ticket-close-reference')).toHaveValue('Fixture WO 27');
    await page.click('#ticket-close-confirm');
    if(eligible){
      await expect(page.locator('#refresh-status')).toHaveText('Ticket closure verified.');
      expect(f.posts).toEqual([{ticket_id:ticket,outcome:'work_order_sent',external_work_order_reference:'Fixture WO 27',close_notes:'Fixture closure notes'}]);
    }else{
      await expect(page.locator('#refresh-status')).toContainText('ticket is no longer available to close');
      expect(f.posts).toEqual([]);
    }
  });
}
