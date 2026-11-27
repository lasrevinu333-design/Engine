const {test,expect}=require('./helpers/isolated-browser-test.cjs');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const vm=require('node:vm');

test('event workbook parsing stays local and the manager can cancel a busy worker',async({page,context})=>{
  const vendor={};
  vm.runInNewContext(readFileSync(resolve(__dirname,'../vendor/xlsx-0.20.3.full.min.js'),'utf8'),vendor);
  const xlsx=vendor.XLSX;
  function workbook(references){
    const book=xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet([['Event Name','Employee contact'],['Garden walk','private contact']]),'Events');
    const reference=xlsx.utils.aoa_to_sheet([['Event Name'],...Array.from({length:references},(_,i)=>['hidden '+i+'r'.repeat(5000)])]);
    xlsx.utils.book_append_sheet(book,reference,'Reference');xlsx.utils.book_set_sheet_visibility(book,'Reference',1);
    return Buffer.from(xlsx.write(book,{type:'array',bookType:'xlsx',compression:true})).toString('base64');
  }
  const local=[];
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='127.0.0.1')return route.continue();
    local.push(url.pathname);
    return route.fulfill({json:{ok:true,data:[]}});
  });
  const cdp=await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  await page.goto('/events-admin.html');
  const files=[workbook(1),workbook(200),workbook(1024)];
  const result=await page.evaluate(async inputs=>{
    function file(i){const bytes=Uint8Array.from(atob(inputs[i]),v=>v.charCodeAt(0));return new File([bytes],'events.xlsx');}
    const rows=await readImportRows(file(0));
    const medium=await readImportRows(file(1));
    let rejected='';
    try{await readImportRows(file(2));}catch(error){rejected=error.message;}
    const started=readImportRows(file(1));
    // A new event-loop turn can invalidate and terminate the pending worker.
    setTimeout(()=>invalidateIntake(),0);
    let canceled='';
    try{await started;}catch(error){canceled=error.message;}
    return {rows,medium,rejected,canceled,active:Boolean(state.cancelImport)};
  },files);
  expect(result.rows.map(r=>r.text)).toEqual(['Event Name: Garden walk']);
  expect(result.medium).toEqual(result.rows);
  expect(result.rejected).toContain('expansion limit');
  expect(result.canceled).toBe('Import canceled.');
  expect(result.active).toBe(false);
  expect(local.filter(p=>p.endsWith('/parse'))).toEqual([]);
});
