import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {authFixture, snapshot} from './fixtures/helper-current-staffing-fill-page-fixture.mjs';

const root=process.argv[2] || fileURLToPath(new URL('..', import.meta.url));
const session=authFixture(false).auth.readSession();
const admitted=new Set(['staffing-management.html','manager-staffing-actions.mjs',
  'manager-staffing-page.mjs','manager-staffing-runtime.mjs','memphis-scheduler-actions.js']);
const stub=`
  const session=${JSON.stringify(session)};
  window.reads=0;
  window.authChecks=0;
  window.writes=0;
  window.fromCache=false;
  addEventListener('pageshow',e=>{window.fromCache=e.persisted;});
  window.MemphisAuth={
    requireOpsManagerSession:async()=>{window.authChecks++;if(sessionStorage.denied)throw Error('Access expired');return session;},
    readSession:()=>sessionStorage.denied?null:session,
    getCSTDateString:()=> '2026-10-11',
    opsManagerAuthHeaders:async()=>({'Authorization':'Bearer synthetic-fixture'})
  };
  window.fetch=async(url,opts={})=>{
    if((opts.method||'GET')!=='GET'){window.writes++;throw Error('Unexpected mutation');}
    let data;
    if(url==='https://memphis-zoo-mcp.onrender.com/scheduler-runtime-config')data={public_url:'https://scheduler-fixture.onrender.com'};
    else if(url==='https://scheduler-fixture.onrender.com/static-weekly/manager-snapshot?week_start=2026-10-05'){window.reads++;data=${JSON.stringify(snapshot())};}
    else throw Error('Unexpected service read');
    return {ok:true,status:200,json:async()=>({ok:true,data})};
  };
`;
const server=createServer(async(req,res)=>{
  const file=new URL(req.url,'http://localhost').pathname.slice(1);
  if(file==='next.html'){res.setHeader('content-type','text/html');return res.end('<title>Next</title>');}
  if(file==='memphis-auth.js'||file==='memphis-ui.js'){
    res.setHeader('content-type','text/javascript');return res.end(file==='memphis-auth.js'?stub:'');
  }
  if(!admitted.has(file)){res.writeHead(404);return res.end();}
  try{const data=await readFile(resolve(root,file));res.setHeader('content-type',file.endsWith('.html')?'text/html':'text/javascript');res.end(data);}
  catch{res.writeHead(500);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({channel:'chromium',ignoreDefaultArgs:['--disable-back-forward-cache'],args:['--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  const page=await browser.newPage();
  page.setDefaultTimeout(6000);
  const origin='http://127.0.0.1:'+server.address().port;
  const state=()=>page.evaluate(()=>({reads,authChecks,writes,fromCache,count:document.querySelectorAll('.staffing-card').length,refresh:!document.querySelector('#staffing-refresh').disabled}));
  await page.goto(origin+'/staffing-management.html');
  await page.waitForSelector('.staffing-card');
  assert.deepEqual(await state(),{reads:1,authChecks:1,writes:0,fromCache:false,count:1,refresh:true});
  await page.goto(origin+'/next.html');
  await page.goBack({waitUntil:'commit'});
  await page.waitForSelector('.staffing-card');
  assert.deepEqual(await state(),{reads:2,authChecks:2,writes:0,fromCache:true,count:1,refresh:true});
  await page.click('#staffing-refresh');
  await page.waitForFunction(()=>reads===3);
  await page.goto(origin+'/next.html');
  await page.evaluate(()=>sessionStorage.denied='1');
  await page.goBack({waitUntil:'commit'});
  await page.waitForFunction(()=>window.fromCache&&window.authChecks===3);
  assert.deepEqual(await page.evaluate(()=>[reads,writes,document.querySelectorAll('.staffing-card').length,document.querySelector('#staffing-form').hidden]),[3,0,0,true]);
  console.log('PASS actual Chromium cached Back, authenticated refresh, revoked return and zero writes');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
}
