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
