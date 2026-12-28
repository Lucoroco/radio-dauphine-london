import test from 'node:test';
import assert from 'node:assert/strict';
import {studioAction,studioHistory,memberSelection} from '../server/studio.mjs';
import {studioPdf} from '../server/studio-pdf.mjs';
const date=new Date('2027-01-03T11:00:00Z');
const booking={kind:'Studio',id:4,owner:9,starts:new Date(+date-3600000),ends:new Date(+date+3600000),actual:date,details:{participants:[]},status:'Confirmed'};
const member={id:9,president:false};
function fake(a=null,r=booking){const calls=[];return {calls,one:async(sql,v)=>{calls.push([sql,v]);if(sql.includes('clock_timestamp'))return r;if(sql.includes('SELECT * FROM studio_attendance'))return a;if(sql.includes('UPDATE requests'))return {revision:2};},all:async(sql,v)=>{calls.push([sql,v]);return [];}}}
test('check-in records the database timestamp and rejects unassigned people',async()=>{
 const db=fake();await studioAction(db,member,{action:'studioCheckin',id:4});
 assert.deepEqual(db.calls.find(([sql])=>sql.includes('INSERT INTO studio_attendance'))[1],[4,9,date]);
 await assert.rejects(studioAction(fake(null,null),member,{action:'studioCheckin',id:4}),/not assigned/);
});
test('booking lead checks out and releases unused time atomically',async()=>{
 const db=fake({checked_in:booking.starts});await studioAction(db,member,{action:'studioCheckout',id:4});
 assert.deepEqual(db.calls.find(([sql])=>sql.includes('UPDATE requests'))[1],[4,date]);
 assert.ok(db.calls.some(([sql])=>sql.includes("VALUES('calendar'")));
 assert.ok(db.calls.some(([sql])=>sql.includes('DELETE FROM waitlist')));
});
test('participant checkout does not end the booking',async()=>{
 const db=fake({checked_in:booking.starts});await studioAction(db,{id:5},{action:'studioCheckout',id:4});
 assert.ok(!db.calls.some(([sql])=>sql.includes('UPDATE requests')));
});
test('studio reports reject invalid photos, history is president-only',async()=>{
 await assert.rejects(studioAction(fake(),member,{action:'studioReport',id:4,description:'Broken mic',photo:'data:image/svg+xml;base64,xxx'}),/JPEG/);
 await assert.rejects(studioHistory(fake(),member,[]),/Permission denied/);
 assert.deepEqual(memberSelection(['4',4,9]),[4,9]);
});
test('studio PDF is a real PDF and only contains authorised filtered records',async()=>{
 const row={...booking,title:'News',requester:'Test',scheduled_start:booking.starts,scheduled_end:booking.ends,expected:[],attendance:[],reports:[]};
 const db={all:async(sql)=>sql.includes('SELECT r.id')?[row]:[]};
 assert.equal((await studioHistory(db,{president:true},[10])).bookings.length,0);
 const pdf=await studioPdf(db,{president:true},[9]);assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
});
