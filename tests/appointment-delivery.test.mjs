import test from 'node:test';
import assert from 'node:assert/strict';
import {schedule} from '../server/requests.mjs';
import {change} from '../server/portal.mjs';

// Model the confirmed appointment transaction with two real roles but no external services.
test('appointment confirmation queues both parties and calendar even before integration setup',async()=>{
  const starts=new Date(Date.now()+3600000),ends=new Date(+starts+1800000);
  const old={id:81,kind:'Appointment',owner:33,host:32,status:'Pending',revision:1,starts,ends,details:{title:'Private discussion'},quantity:1};
  const writes=[];
  const db={one:async(sql,args)=>{
    if(sql.startsWith('SELECT * FROM requests'))return old;
    if(sql.startsWith('SELECT id FROM requests'))return undefined;
    if(sql.startsWith('UPDATE requests'))return {...old,status:'Confirmed',revision:2};
    if(sql.startsWith('SELECT id FROM people'))return {id:32};
    assert.fail(sql);
  },all:async(sql,args)=>{writes.push({sql,args});return []}};
  const user={id:32,president:true};
  await schedule(db,user,{action:'decide',id:81,revision:1,status:'Confirmed'});
  const mails=writes.filter(w=>w.sql.includes("VALUES('mail'"));
  assert.deepEqual(mails.map(w=>w.args[0]).sort(),[32,33]);
  assert.ok(mails.every(w=>w.args[2]===2&&w.args[3].confirmation===true&&w.args[3].subject.includes('Appointment confirmed')));
  assert.ok(!mails.some(w=>JSON.stringify(w).includes('Private discussion')));
  assert.deepEqual(writes.find(w=>w.sql.includes("VALUES('calendar'")).args,[81,2]);
});
test('stale tab cannot perform a write under a different signed-in account',async()=>{
  await assert.rejects(change({}, {id:33,president:false},{action:'saveMember',actor:32},'https://example.invalid',''),e=>e.status===409);
  await assert.rejects(change({}, {id:33,president:false},{action:'retryDelivery',actor:33},'https://example.invalid',''),e=>e.status===403);
});

test('submitting an appointment or studio request sends an in-app receipt only to the requester',async()=>{
 const originalKey=process.env.RESEND_API_KEY,originalFrom=process.env.MAIL_FROM;
 process.env.RESEND_API_KEY='test';process.env.MAIL_FROM='test@example.invalid';
 try{
  for(const kind of ['Appointment','Studio']){
   const writes=[];
   const db={one:async(sql,args)=>{
    if(sql.startsWith('SELECT * FROM settings'))return {opening:480,closing:1320};
    if(sql.includes('SELECT id FROM people'))return {id:32};
    if(sql.startsWith('INSERT INTO requests'))return {id:81,revision:1};
    assert.fail(sql);
   },all:async(sql,args)=>{writes.push({sql,args});return []}};
   const tomorrow=new Date(Date.now()+48*3600000).toISOString().slice(0,10);
   const result=await schedule(db,{id:33,president:false,roles:['Head of Show'],permissions:[]},{
     action:'request',kind,date:tomorrow,start:'10:00',duration:'60',host:'32',
     title:'Test session',purpose:'Test',group:'Test group',participants:[{first:'Test',last:'Member',email:'test@example.invalid'}]
   });
   assert.equal(result.status,'Pending');
   assert.equal(result.kind,kind);
   const recipients=writes.filter(w=>w.sql.includes("VALUES('mail'")).map(w=>w.args[0]);
   assert.deepEqual(recipients,[32]);
   assert.ok(writes.some(w=>w.sql.startsWith('INSERT INTO notifications')&&w.args[0]===33));
   const pushes=writes.filter(w=>w.sql.includes("SELECT 'push'"));
   assert.ok(pushes.some(w=>w.args[0]===32&&w.args[3].title.includes('approve')));
   assert.ok(!pushes.some(w=>w.args[0]===33));
  }
 }finally{
  if(originalKey===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=originalKey;
  if(originalFrom===undefined)delete process.env.MAIL_FROM;else process.env.MAIL_FROM=originalFrom;
 }
});

test('street interviews can be requested by any active member, require a location and never reserve studio or calendar',async()=>{
 const writes=[];
 let savedRow;
 const db={one:async(sql,args)=>{
  if(sql.startsWith('SELECT * FROM settings'))return {opening:480,closing:1320};
  if(sql.startsWith('INSERT INTO requests')){
   savedRow={id:501,kind:args[0],owner:args[1],host:args[2],item:args[3],quantity:args[4],starts:args[5],ends:args[6],status:args[7],details:args[8],revision:1};return savedRow;
  }
  if(sql.startsWith('SELECT * FROM requests'))return savedRow;
  if(sql.startsWith('UPDATE requests'))return {...savedRow,status:'Confirmed',revision:2};
  if(sql.includes('SELECT id FROM people'))return {id:32};
  assert.fail(sql);
 },all:async(sql,args)=>{writes.push({sql,args});return []}};
 const member={id:33,president:false,roles:['Team Member'],permissions:[]};
 const data={action:'request',kind:'Street Interview',date:new Date(Date.now()+48*3600000).toISOString().slice(0,10),start:'10:00',duration:'60',title:'Campus life',purpose:'Interviews',group:'News',location:'London campus'};
 const result=await schedule(db,member,data);
 assert.equal(result.kind,'Street Interview');assert.equal(result.status,'Pending');
 assert.equal(savedRow.details.location,'London campus');assert.equal(savedRow.host,null);assert.equal(savedRow.item,null);
 await assert.rejects(schedule(db,member,{...data,location:''}),e=>e.status===400);
 await assert.rejects(schedule(db,member,{action:'decide',id:501,revision:1,status:'Confirmed'}),e=>e.status===403);
 await schedule(db,{id:32,president:true},{action:'decide',id:501,revision:1,status:'Confirmed'});
 assert.ok(!writes.some(w=>w.sql.includes("VALUES('calendar'")));
});
