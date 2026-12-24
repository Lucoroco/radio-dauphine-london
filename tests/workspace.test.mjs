import test from 'node:test';
import assert from 'node:assert/strict';
import {findSlot} from '../portal/requests.js';
import {analyticsData,calendarEvent,pendingReview,upcoming,groupsView,memberCounts} from '../portal/workspace.js';
import {sampleWorkspace} from '../portal/demo-data.js';

test('next slot avoids the past and each occupied half hour',()=>{
 const D={settings:{opening:480,closing:720},slots:[{starts:'2027-01-20T09:00:00Z',ends:'2027-01-20T10:00:00Z',status:'Pending'}]};
 assert.deepEqual(findSlot(D,'2027-01-20',Date.parse('2027-01-20T08:15:00Z')),{date:'2027-01-20',start:'10:00'});
 assert.equal(findSlot({...D,settings:{opening:480,closing:540}},'2027-01-20',Date.parse('2027-01-20T08:15:00Z')),null);
});
test('calendar export has UTC timestamps and escapes event text',()=>{
 const r={id:4,starts:'2027-06-20T09:00:00Z',ends:'2027-06-20T10:30:00Z',kind:'Studio',details:{title:'a,b;\nnext'}};
 const file=calendarEvent(r);
 assert.match(file,/DTSTART:20270620T090000Z/);assert.match(file,/SUMMARY:RDL · a\\,b\\;\\nnext/);assert.match(file,/END:VCALENDAR/);
});
test('president analytics counts confirmed bookings not pending or blocked slots',()=>{
 const D={requests:[{kind:'Studio',status:'Confirmed',starts:'2027-01-20T09:00:00Z',ends:'2027-01-20T10:30:00Z',details:{group:'News'}},{kind:'Studio',status:'Pending',starts:'2027-01-21T09:00:00Z',ends:'2027-01-21T10:30:00Z',details:{group:'News'}},{kind:'Block',status:'Blocked'}]};
 const a=analyticsData(D,Date.parse('2027-01-01T10:00:00Z'));
 assert.equal(a.current,1);assert.equal(a.hours,1.5);assert.deepEqual(a.groups,[['News',1.5]]);assert.equal(a.counts.Blocked,undefined);
});
test('group workspace uses only visible assigned records and member role',()=>{
 const D=sampleWorkspace(true);
 assert.match(groupsView(D),/Red Wax Music/);assert.doesNotMatch(groupsView(D),/Alumni interview/);
 assert.equal(pendingReview(D.user,D.requests.find(r=>r.status==='Pending')),false);
 assert.equal(upcoming(D.requests).length,2);
});
test('member metrics keep all account states distinct',()=>{
 const D=sampleWorkspace(false);
 assert.deepEqual(memberCounts(D.members),{Active:3,Invited:0,Directory:3,Disabled:0});
});
