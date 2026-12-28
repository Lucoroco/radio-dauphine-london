import test from 'node:test';
import assert from 'node:assert/strict';
const original=globalThis.setInterval;
globalThis.setInterval=()=>0;
const {studioBannerState,localStudioTimes}=await import('../portal/studio.js');
globalThis.setInterval=original;
const r={starts:'2026-12-28T22:00:00Z',ends:'2026-12-28T23:00:00Z',closed_at:null};
test('confirmed studio reservation becomes live at its actual London start',()=>{
 assert.deepEqual(studioBannerState(r,Date.parse('2026-12-28T21:02:00Z')),{type:'upcoming',minutes:58});
 assert.deepEqual(studioBannerState(r,Date.parse(r.starts)),{type:'live',minutes:60});
 assert.deepEqual(studioBannerState(r,Date.parse('2026-12-28T22:50:00Z')),{type:'live',minutes:10});
 assert.equal(studioBannerState(r,Date.parse(r.ends)),null);
 assert.equal(studioBannerState({...r,closed_at:'2026-12-28T22:10:00Z'},Date.parse('2026-12-28T22:20:00Z')),null);
});
test('France local times account for midnight while London remains authoritative',()=>{
 const times=localStudioTimes(r,'Europe/Paris');
 assert.match(times.london,/22:00.*23:00/);
 assert.match(times.local,/23:00.*Tue.*00:00/);
 assert.equal(localStudioTimes(r,'Europe/London').local,'');
});
test('open attendance remains available for checkout after end',()=>{
 assert.deepEqual(studioBannerState({...r,checked_in:r.starts},Date.parse(r.ends)),{type:'ended',minutes:0});
});
test('rendered banner switches from upcoming to controls and hides after end',async()=>{
 const {liveBanner}=await import('../portal/studio.js');
 const host={id:'studio-live',dataset:{},innerHTML:''};
 const oldDoc=globalThis.document,oldNow=Date.now;
 globalThis.document={querySelector:s=>s==='.workspace main'?{prepend:()=>{}}:s==='#studio-live'?host:null};
 const D={live_sessions:[{...r,id:4,title:'Recording'}]};
 try{
  Date.now=()=>Date.parse('2026-12-28T21:59:00Z');
  liveBanner(D);assert.match(host.innerHTML,/UPCOMING · Starts in 1 min/);assert.doesNotMatch(host.innerHTML,/studioCheckin/);
  Date.now=()=>Date.parse(r.starts);liveBanner(D);assert.match(host.innerHTML,/LIVE · 60 min left/);assert.match(host.innerHTML,/studioCheckin:4/);assert.match(host.innerHTML,/studioReport:4/);
  Date.now=()=>Date.parse(r.ends);liveBanner(D);assert.equal(host.innerHTML,'');
 }finally{Date.now=oldNow;if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;}
});
