import test from 'node:test';
import assert from 'node:assert/strict';
import {manageMember,updateOwnProfile,changeOwnPassword} from '../server/members.mjs';
import {change,overview} from '../server/portal.mjs';
import {matches,passwordHash} from '../server/db.mjs';
test('only president can set a temporary password, which is hashed and revokes sessions',async()=>{
 const ops=[], person={id:4,email:'demo@example.invalid',roles:['Team Member'],president:false};
 const db={one:async()=>person,all:async(q,args)=>{ops.push([q,args]);}};
 const data={action:'setTemporaryPassword',id:4,password:'temporary-test-1234'};
 await assert.rejects(manageMember(db,{president:false},data,''),e=>e.status===403);
 await manageMember(db,{president:true,id:1},data,'');
 assert.match(ops[0][0],/DELETE FROM sessions/);
 assert.match(ops[1][0],/must_change_password=true/);
 assert.ok(await matches(data.password,ops[1][1][0]));
 assert.ok(!JSON.stringify(ops).includes(data.password));
 person.president=true;
 await assert.rejects(manageMember(db,{president:true,id:1},data,''),e=>e.status===403);
});
test('temporary password blocks workspace and all other mutations',async()=>{
 const u={id:4,must_change_password:true};
 assert.deepEqual(await overview({},u),{user:u});
 await assert.rejects(change({},u,{action:'request'},''),e=>e.status===403);
});
test('personal details are optional, private and validated',async()=>{
 let args;const db={all:async(q,a)=>{args=a;assert.match(q,/WHERE id=\$4/);}};
 await updateOwnProfile(db,{id:4},{age:'',gender:'',photo:'',id:999});
 assert.deepEqual(args,[null,null,null,4]);
 await assert.rejects(updateOwnProfile(db,{id:4},{age:-1}),e=>e.status===400);
 await assert.rejects(updateOwnProfile(db,{id:4},{photo:'data:image/svg+xml;base64,abc='}),e=>e.status===400);
});
test('member changes own password and closes other sessions',async()=>{
 const current='temporary-test-1234',next='member-new-secret-987';
 const ops=[],db={one:async()=>({password_hash:await passwordHash(current)}),all:async(q,a)=>ops.push([q,a])};
 await changeOwnPassword(db,{id:4},{current,password:next},'session-token');
 assert.ok(await matches(next,ops[0][1][0]));
 assert.match(ops[0][0],/must_change_password=false/);
 assert.match(ops[1][0],/token<>/);
});
test('confirmed appointments have a distinct calendar marker, independent of studio availability',async()=>{
 const {calendar}=await import('../portal/requests.js');
 const D={user:{president:true,permissions:[],roles:[]},settings:{studio:'Test',opening:540,closing:660},slots:[],requests:[{kind:'Appointment',id:1,status:'Confirmed',starts:'2027-01-20T10:00:00Z',ends:'2027-01-20T10:30:00Z',details:{title:'Meeting'}}]};
 const html=calendar(D,'2027-01-20',true);
 assert.match(html,/class="appointment-marker" data-act="detail:1"/);
 assert.match(html,/class="Available" aria-label="2027-01-20 10:00 Available"/);
 assert.match(html,/Confirmed appointments/);
});
