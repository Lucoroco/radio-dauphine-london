import test from 'node:test';
import assert from 'node:assert/strict';
import {hub} from '../server/hub.mjs';
import {operate} from '../server/operations.mjs';
import {canRequest,loanAlerts} from '../server/requests.mjs';
import {studioAction} from '../server/studio.mjs';
import {confirmation} from '../server/confirmation.mjs';

const member={id:5,roles:['Head of Show'],teams:[],permissions:[]};
const denied={status:403};
const empty={one:async()=>undefined,all:async()=>{throw Error('unexpected write or query')}};
test('no group access without current membership, even with known message IDs',async()=>{
 for(const action of ['chatThread','chatRead','chatTyping','chatPin','chatReact','chatSend','chatFile'])
  await assert.rejects(operate(empty,member,{action,peer:-2,id:9,through:9}),denied);
});
test('direct replies, files and reactions must belong to this conversation',async()=>{
 for(const action of ['chatSend','chatFile','chatReact','chatPin'])
  await assert.rejects(operate(empty,member,{action,peer:6,id:2,reply:2}),denied);
});
test('personal request restrictions override role defaults independently',()=>{
 const u={...member,permissions:['noStudio','booking']};
 assert.equal(canRequest(u,'Studio'),false);
 assert.equal(canRequest(u,'Equipment'),true);
 assert.equal(canRequest({...u,president:true},'Studio'),true);
});
test('checklists are per person, attendees cannot change the editing stage',async()=>{
 let args;
 const db={one:async()=>({owner:1,attending:true,stage:2}),all:async(_,params)=>{args=params}};
 await hub(db,member,{action:'prep',id:10,list:[true,false,true]});
 assert.deepEqual(args,[10,member.id,[true,false,true]]);
 await assert.rejects(hub(db,member,{action:'stage',id:10,stage:3}),denied);
 await assert.rejects(hub(db,member,{action:'bulk',field:'teams',ids:[5]}),denied);
 await assert.rejects(hub(db,member,{action:'ideaDone',id:1}),denied);
});
test('production cannot skip editing, fake a recording early, or link a lookalike Drive domain',async()=>{
 let stage=2;
 const db={one:async()=>({owner:5,attending:true,stage,ends:new Date(Date.now()+3600000)}),all:async()=>[]};
 await hub(db,member,{action:'stage',id:1,stage:3});
 await assert.rejects(hub(db,member,{action:'stage',id:1,stage:6}),{status:409});
 await assert.rejects(hub(db,member,{action:'driveLink',id:1,url:'https://drive.google.com.invalid/link'}),{status:400});
 stage=0;await assert.rejects(hub(db,member,{action:'stage',id:1,stage:2}),{status:409});
});
test('loan deadline hard cap and exact reminder offsets',async()=>{
 const jobs=[],db={all:async(_,args)=>jobs.push(args)};
 const r={owner:5,id:14,ends:new Date(Date.now()+49*3600000)};
 await assert.rejects(loanAlerts(db,r),{status:409});
 r.ends=new Date(Date.now()+24*3600000);await loanAlerts(db,r);
 assert.deepEqual(jobs.map(x=>(x[4]-r.ends)/60000),[-60,-15,1,120]);
});
test('studio attendance and PDF are restricted',async()=>{
 await assert.rejects(studioAction(empty,member,{action:'studioPulse',id:11}),denied);
 await assert.rejects(confirmation(empty,member,11),{status:404});
});
test('a confirmed EY booking produces a PDF',async()=>{
 const db={one:async()=>({studio:'EY Studio',starts:new Date(),ends:new Date(Date.now()+5400000),responsible:'Test',details:{group:'Sample show',title:'Preview',participants:[]}})};
 const pdf=await confirmation(db,member,9);
 assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
});
