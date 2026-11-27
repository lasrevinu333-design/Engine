const {test,expect}=require('./helpers/isolated-browser-test.cjs');
const {currentLeadershipSession}=require('./helpers/current-leadership-session.cjs');

const row=(name,status='open')=>({
  id:'65000000-0000-4000-8000-000000000001',location_name:name,status,
  submitted_at:'Time <unknown>',metadata_json:{reporter:{name:'Synthetic guest'}}
});
function deferred(){
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  return {promise,resolve};
}
async function setup(page,options={}){
  let identity=options.identity || currentLeadershipSession();
  let list=options.list || (()=>({ok:true,data:[row('Original report')]}));
  let resolution=()=>({ok:true});
  const writes=[];
  const reads=[];
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='127.0.0.1')return route.continue();
    if(url.hostname!=='memphis-zoo-mcp.onrender.com')return route.abort();
    let result;
    if(url.pathname==='/custodial-leadership-api/session')result=identity;
    else if(url.pathname==='/guest-api/status')result={ok:true,data:{enabled:options.enabled!==false}};
    else if(url.pathname==='/dashboard-api/guest-cleanliness-issues'){
      reads.push(url.search);
      result=await list(url.searchParams.get('status')||'');
    }else if(url.pathname==='/dashboard-api/guest-cleanliness-issues/'+row('').id+'/resolve'){
      writes.push(route.request().postDataJSON());
      result=await resolution();
    }else return route.abort();
    return route.fulfill({status:result.http||200,contentType:'application/json',body:JSON.stringify(result)});
  });
  await page.goto('/guest-issues.html');
  return {reads,writes,setIdentity(value){identity=value;},setList(fn){list=fn;},setResolution(fn){resolution=fn;}};
}
test('latest filter wins and a non-date stays literal in the Submitted cell',async({page})=>{
  const f=await setup(page);
  await expect(page.getByText('Original report')).toBeVisible();
  const cell=page.locator('tbody td').last();
  await expect(cell).toHaveText('Time <unknown>');
  expect(await cell.locator('*').count()).toBe(0);
  const old=deferred(),started=deferred();
  f.setList(async status=>{
    if(status==='open'){started.resolve();return old.promise;}
    return {ok:true,data:[row('Current resolved report','resolved')]};
  });
  await page.evaluate(()=>{document.querySelector('#status-filter').value='open';window.earlier=loadReports();});
  await started.promise;
  await page.selectOption('#status-filter','resolved');
  await expect(page.getByText('Current resolved report')).toBeVisible();
  old.resolve({ok:true,data:[row('Old open report')]});
  await page.evaluate(()=>window.earlier);
  await expect(page.getByText('Current resolved report')).toBeVisible();
  await expect(page.getByText('Old open report')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Resolve',exact:true})).toHaveCount(0);
  expect(f.writes).toEqual([]);
});
test('a change of manager removes contact details while an older response is pending',async({page})=>{
  const f=await setup(page);
  await expect(page.getByText('Synthetic guest')).toBeVisible();
  const pending=deferred(),started=deferred();
  f.setList(()=>{started.resolve();return pending.promise;});
  await page.evaluate(()=>{window.earlier=loadReports();});
  await started.promise;
  f.setIdentity(currentLeadershipSession({credentialId:'42000000-0000-4000-8000-000000000008'}));
  await page.evaluate(()=>window.MemphisAuth.refreshLeadershipSession());
  await expect(page.getByText('Synthetic guest')).toHaveCount(0);
  pending.resolve({ok:true,data:[row('Late report')]});
  await page.evaluate(()=>window.earlier);
  await expect(page.locator('#refresh-btn')).toBeDisabled();
  await expect(page.locator('#table-wrap')).toBeEmpty();
  expect(f.writes).toEqual([]);
});
for(const http of [401,403]){
  test('an HTTP '+http+' on refresh withdraws rows and disables actions',async({page})=>{
    const f=await setup(page);
    await expect(page.getByText('Synthetic guest')).toBeVisible();
    f.setList(()=>({http,ok:false}));
    await page.click('#refresh-btn');
    await expect(page.locator('#summary')).toContainText('denied');
    await expect(page.locator('#table-wrap')).toBeEmpty();
    await expect(page.locator('#status-filter')).toBeDisabled();
    expect(f.writes).toEqual([]);
  });
}
test('expired display is withdrawn without waiting for a poll',async({page})=>{
  const start=new Date('2026-11-26T12:00:00Z');
  await page.clock.install({time:start});
  const f=await setup(page,{identity:currentLeadershipSession({session:{expires_at:new Date(+start+5000).toISOString()}})});
  await expect(page.getByText('Synthetic guest')).toBeVisible();
  await page.clock.fastForward(5500);
  await expect(page.locator('#table-wrap')).toBeEmpty();
  expect(f.reads).toHaveLength(1);
});
test('hidden page scrubs immediately and denied history return cannot repaint rows',async({page})=>{
  const f=await setup(page);
  await expect(page.getByText('Synthetic guest')).toBeVisible();
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  await expect(page.locator('#table-wrap')).toBeEmpty();
  f.setIdentity({http:403,ok:false});
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await expect(page.locator('#summary')).toContainText('denied');
  expect(f.reads).toHaveLength(1);
});
test('an authorized resolution sends the original note once and reloads the list',async({page})=>{
  const f=await setup(page);
  await expect(page.getByText('Synthetic guest')).toBeVisible();
  f.setList(()=>({ok:true,data:[]}));
  page.once('dialog',dialog=>dialog.accept('Synthetic resolution'));
  await page.getByRole('button',{name:'Resolve',exact:true}).click();
  await expect(page.locator('#summary')).toHaveText('0 reports');
  expect(f.writes).toEqual([{notes:'Synthetic resolution'}]);
});
test('unapproved guest reporting displays the existing hold without a list read',async({page})=>{
  const f=await setup(page,{enabled:false});
  await expect(page.locator('#summary')).toHaveText('Awaiting zoo approval');
  expect(f.reads).toEqual([]);
  expect(f.writes).toEqual([]);
});
