import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './operations-dashboard-tests.mjs';

const stamp='2026-10-05T17:00:00Z';
const response=value=>({ok:true,json:async()=>value});
const gate=()=>{let release;const promise=new Promise(resolve=>{release=resolve;});return{promise,release};};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const operations=({city=[],events=[],schools=[]}={})=>({ok:true,data:{schema:'custodial.operations-board.v1',timezone:'America/Chicago',generated_at:stamp,events,
 manager_on_duty:{schema:'custodial.manager-on-duty.v1',state:'confirmed',service_date:'2026-10-05',manager_id:null,name:'Eric McKenney'},
 schools:{state:'current',generated_at:stamp,rows:schools},city:{state:'current',coverage:'city_active_zoo',generated_at:stamp,rows:city},
 spiceworks_activity:{state:'snapshot',coverage:'imported_only',mailbox_completeness_verified:false,generated_at:stamp,rows:[]}}});
const attendance={ok:true,data:{attendance:12,stale:false,source_timestamp:stamp}};
const weather={current:{time:Date.parse(stamp)/1000,temperature_2m:64},current_units:{temperature_2m:'°F'}};
const fetchFor=value=>async url=>response(url.endsWith('/operations')?value:url.includes('attendance')?attendance:weather);

for(const audience of ['manager','public_readonly']){
 test(`${audience}: unresolved Chicago event starts are marked for review across Map views`,async()=>{
  const f=fixture({audience});
  try{
   for(const [day,time,at] of [['2026-03-08','02:30','2026-03-08T06:05:00Z'],['2026-11-01','01:30','2026-11-01T05:05:00Z']]){
    f.setNow(Date.parse(at));
    const unresolved={id:'unresolved',date:day,start_time:time,status:'SCHEDULED',name:'Unresolved clock'};
    const ordinary={...unresolved,id:'ordinary',name:'Ordinary clock',start_time:'03:30'};
    const refresh=events=>f.controller.refresh({isCurrent:()=>true,summary:{open_tickets:[]},fetchImpl:fetchFor(operations({events}))});
    await refresh([unresolved]);
    assert.equal(f.elements['ops-events-next'].dataset.state,'review');
    assert.match(f.text(f.elements['ops-events-ticker']),/1 event needs source review/);
    assert.doesNotMatch(f.text(f.elements['ops-events-ticker']),/Unresolved clock|No upcoming events/);
    f.controller.openBoard('events');
    assert.match(f.text(f.content),/Unresolved clock/);assert.match(f.text(f.content),/Needs review/);
    f.controller.closeBoard();
    await refresh([unresolved,ordinary]);
    assert.equal(f.elements['ops-events-next-title'].textContent,ordinary.name);
    assert.match(f.text(f.elements['ops-events-ticker']),/Ordinary clock/);
    assert.match(f.text(f.elements['ops-events-ticker']),/1 event needs source review/);
   }
  }finally{f.clean();}
 });
 test(`${audience}: initial and deferred boxes say loading without claiming unavailable or empty`,async()=>{
  const f=fixture({audience}),wait=gate();
  try{
   for(const id of ['ops-city-ticker','ops-events-ticker','ops-schools-ticker','ops-tickets-ticker','ops-spiceworks-ticker','ops-mod','ops-attendance','ops-weather','ops-events-next-title','ops-schools-next-title']){
    assert.match(f.text(f.elements[id]),/Loading/);assert.doesNotMatch(f.text(f.elements[id]),/unavailable|No upcoming|No open/i);
   }
   assert.equal(f.elements['ops-locations-ticker'].children.length,47,'all approved locations stay visible');
   f.controller.openBoard('city');assert.match(f.elements['operations-board-note'].textContent,/Loading city work orders…/);
   assert.doesNotMatch(f.text(f.content),/No active|unavailable/i);
   const run=f.controller.refresh({summary:{open_tickets:[]},isCurrent:()=>true,fetchImpl:async url=>{if(url.endsWith('/operations'))await wait.promise;return fetchFor(operations())(url);}});
   await turn();assert.equal(f.elements['ops-attendance'].textContent,'12');assert.equal(f.elements['ops-mod'].textContent,'Loading…');
   assert.match(f.text(f.elements['ops-city-ticker']),/Loading city work orders/);
   wait.release();await run;
   assert.equal(f.elements['ops-mod'].textContent,'Eric McKenney');
   assert.match(f.text(f.elements['ops-city-ticker']),/0 Zoo work orders/);
   assert.match(f.text(f.elements['ops-events-ticker']),/No upcoming events loaded/);
   assert.match(f.text(f.elements['ops-schools-ticker']),/No upcoming school visits loaded/);
   assert.equal(f.elements['ops-events-next-title'].textContent,'No upcoming events loaded');assert.equal(f.elements['ops-schools-next-title'].textContent,'No upcoming school visits loaded');
   for(const kind of ['events','schools']){assert.equal(f.elements['ops-'+kind+'-next'].dataset.state,'empty');assert.equal(f.elements['ops-'+kind+'-next-headcount'].textContent,'');}
   assert.doesNotMatch(f.elements['ops-source-status'].textContent,/loading|Updating/i);
  }finally{wait.release();f.clean();}
 });
 test(`${audience}: real request failure ends loading and retains truthful unavailable states`,async()=>{
  const f=fixture({audience});try{
   await f.controller.refresh({isCurrent:()=>true,summary:null,fetchImpl:async()=>{throw Error('Actual synthetic network failure');}});
   for(const id of ['ops-city-ticker','ops-events-ticker','ops-schools-ticker','ops-tickets-ticker','ops-spiceworks-ticker','ops-mod','ops-attendance','ops-weather']){
    assert.match(f.text(f.elements[id]),/unavailable/i);assert.doesNotMatch(f.text(f.elements[id]),/Loading|No upcoming|0 Zoo/);
   }
   for(const kind of ['city','events','schools','tickets']){
    f.controller.openBoard(kind);assert.match(f.elements['operations-board-note'].textContent,/unavailable/i);f.controller.closeBoard();
   }
   for(const kind of ['events','schools']){assert.equal(f.elements['ops-'+kind+'-next'].dataset.state,'unavailable');assert.match(f.elements['ops-'+kind+'-next-title'].textContent,/unavailable/i);assert.equal(f.elements['ops-'+kind+'-next-headcount'].textContent,'');}
   assert.doesNotMatch(f.elements['ops-source-status'].textContent,/loading|Updating/i);
  }finally{f.clean();}
 });
 test(`${audience}: refreshing and failure keep records/scroll and explicitly label last received data`,async()=>{
  const f=fixture({audience}),wait=gate();
  const data=operations({city:[{id:'1',work_order_id:'101',facility:'15Z05 Birdhouse',status:'Approved',description:'Original repair'}]});
  try{
   await f.controller.refresh({isCurrent:()=>true,summary:{open_tickets:[]},fetchImpl:fetchFor(data)});
   const track=f.elements['ops-city-ticker'],original=track.children[0];f.controller.openBoard('city');f.content.scrollTop=99;
   const run=f.controller.refresh({isCurrent:()=>true,preserveSummary:true,fetchImpl:async()=>{await wait.promise;throw Error('Failed update');}});
   assert.equal(track.children[0],original);assert.equal(f.content.scrollTop,99);
   assert.match(f.elements['ops-source-status'].textContent,/Updating.*last received/i);
   assert.match(f.elements['operations-board-note'].textContent,/Updating.*last received/i);
   wait.release();await run;
   assert.equal(track.children[0],original);assert.match(f.elements['operations-board-note'].textContent,/Update delayed.*last received/i);
   assert.equal(f.elements['ops-mod'].textContent,'Unavailable','a failed refresh cannot retain the manager as current');
   assert.match(f.elements['ops-attendance-note'].textContent,/Update delayed/);
  }finally{wait.release();f.clean();}
 });
 test(`${audience}: obsolete response cannot finish a replacement request's loading state`,async()=>{
  const f=fixture({audience}),old=gate(),next=gate();try{
   const a=f.controller.refresh({isCurrent:()=>true,summary:{open_tickets:[]},fetchImpl:async()=>{await old.promise;return response(operations());}});
   const b=f.controller.refresh({isCurrent:()=>true,summary:{open_tickets:[]},fetchImpl:async url=>{await next.promise;return fetchFor(operations())(url);}});
   old.release();await a;assert.equal(f.elements['ops-mod'].textContent,'Loading…');assert.match(f.text(f.elements['ops-city-ticker']),/Loading/);
   next.release();await b;assert.equal(f.elements['ops-mod'].textContent,'Eric McKenney');
  }finally{old.release();next.release();f.clean();}
 });
 test(`${audience}: malformed success remains a failure, never successful empty`,async()=>{
  const f=fixture({audience});try{
   await f.controller.refresh({isCurrent:()=>true,summary:{open_tickets:[]},fetchImpl:fetchFor({ok:true,data:{schema:'wrong'}})});
   assert.match(f.text(f.elements['ops-city-ticker']),/unavailable/i);assert.match(f.text(f.elements['ops-events-ticker']),/unavailable/i);
   assert.doesNotMatch(f.text(f.elements['ops-city-ticker']),/0 Zoo|Loading/);assert.equal(f.elements['ops-mod'].textContent,'Unavailable');
  }finally{f.clean();}
 });
 test(`${audience}: an Events outage leaves fresh school, Spiceworks and City rows visible`,async()=>{
  const f=fixture({audience});
  const event={id:'prior-event',name:'Prior event',date:'2026-10-05',start_at:'2026-10-05T18:00:00Z',status:'SCHEDULED'};
  const school={id:'school',name:'Synthetic school',date:'2026-10-05',arrival_at:'2026-10-05T19:00:00Z',status:'SCHEDULED'};
  const city={id:'city',work_order_id:'101',facility:'15Z Synthetic',status:'Approved'};
  const board=({mark='available',events=[],suffix=''})=>{
   const value=operations({events,schools:[{...school,name:school.name+suffix}],city:[{...city,facility:city.facility+suffix}]});
   value.data.events_state=mark;
   value.data.spiceworks_activity.rows=[{ticket_id:'101',kind:'opened',title:'Synthetic notice'+suffix,at:stamp}];
   return value;
  };
  const refresh=value=>f.controller.refresh({isCurrent:()=>true,summary:{open_tickets:[]},fetchImpl:fetchFor(value)});
  const ticker=kind=>f.text(f.elements['ops-'+kind+'-ticker']);
  try{
   await refresh(board({mark:'unavailable',events:null,suffix:' cold'}));
   assert.match(ticker('events'),/Events unavailable/);
   assert.match(ticker('schools'),/Synthetic school cold/);
   assert.match(ticker('spiceworks'),/Synthetic notice cold/);
   assert.match(ticker('city'),/15Z Synthetic cold/);
   assert.equal(f.elements['ops-events-next'].dataset.state,'unavailable');
   f.controller.openBoard('events');
   assert.match(f.elements['operations-board-note'].textContent,/Structured event feed unavailable/);
   f.controller.closeBoard();
   await refresh(board({events:[event]}));
   assert.match(ticker('events'),/Prior event/);
   await refresh(board({mark:'unavailable',events:null,suffix:' updated'}));
   assert.match(ticker('events'),/Prior event/);
   assert.match(f.elements['ops-events-next-when'].textContent,/Update delayed/);
   assert.doesNotMatch(f.elements['ops-schools-next-when'].textContent,/Update delayed/);
   assert.match(ticker('schools'),/Synthetic school updated/);
   assert.match(ticker('spiceworks'),/Synthetic notice updated/);
   assert.match(ticker('city'),/15Z Synthetic updated/);
   f.controller.openBoard('events');
   assert.match(f.elements['operations-board-note'].textContent,/Update delayed/);
   f.controller.closeBoard();
   await refresh(board({}));
   assert.match(ticker('events'),/No upcoming events loaded/);
   assert.equal(f.elements['ops-events-next'].dataset.state,'empty');
   assert.doesNotMatch(f.elements['ops-events-next-when'].textContent,/Update delayed/);
  }finally{f.clean();}
 });
}
