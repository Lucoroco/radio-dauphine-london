import test from 'node:test';
import assert from 'node:assert/strict';
import {DateTime} from 'luxon';
import {randomUUID} from 'node:crypto';
import {transaction,token} from '../server/db.mjs';
import {change,overview} from '../server/portal.mjs';
import {signIn,session} from '../server/members.mjs';
import {confirmation} from '../server/confirmation.mjs';

const local=process.env.RDL_DISPOSABLE_TEST==='yes'&&['localhost','127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname);
const run=(fn)=>transaction(fn);
test('portal integration in an isolated local database',{skip:!local},async t=>{
  const pass=randomUUID();
  const key=token();
  const president=await run(db=>db.one(`INSERT INTO people(name,email,roles,status,password_hash,president)
    VALUES('Test President','p@rdl.test','{"Executive Board"}','Active','test',true) RETURNING *`));
  const perform=(user,action,params={})=>run(db=>change(db,user,{action,...params},'http://localhost:3811',key));
  const state=u=>run(db=>overview(db,u));
  const denied=(p,status=403)=>assert.rejects(p,e=>e.status===status);
  const profile={name:'Test Head',roles:['Head of Team','Head of Show'],shows:['News'],teams:['Editorial'],email:'head@rdl.test',permissions:[]};
  const {id}=await perform(president,'saveMember',profile);
  const {link}=await perform(president,'invite',{id});
  const activation={action:'activate',key:link.split('=')[1],password:pass};
  const headKey=await signIn(activation,'test');
  const head=await run(db=>session(db,headKey));
  const date=DateTime.now().setZone('Europe/London').plus({days:3}).toISODate();
  const data={date,start:'10:00',duration:90,group:'News',kind:'Studio',purpose:'Pilot',title:'Programme',
    participants:[{first:'Test',last:'Head',email:head.email,external:false}]};
  await t.test('invitation is single-use, correct credentials sign in',async()=>{
    await denied(signIn(activation,'test'),401);
    const sk=await signIn({...profile,action:'login',password:pass},'test');
    assert.equal((await run(db=>session(db,sk))).id,head.id);
  });
  await t.test('profile privacy and administrative permissions',async()=>{
    assert.equal((await state(head)).members.length,0);
    assert.ok((await state(head)).resources.drive);
    assert.equal((await state(head)).resources.boardDrive,null);
    assert.ok((await state(president)).resources.boardDrive);
    await denied(perform(head,'saveMember',profile));
    await denied(perform(head,'invite',{id}));
    await denied(perform(head,'request',{...data,kind:'Block'}));
    await denied(perform(head,'settings'));
    await denied(perform(president,'disable',{id:president.id}));
  });
  await t.test('extended sessions need justification',async()=>{
    await denied(perform(head,'request',{...data,duration:150}),400);
  });
  const result=await Promise.allSettled([perform(head,'request',data),perform(head,'request',{...data,start:'10:30'})]);
  const booking=result.find(v=>v.status==='fulfilled')?.value?.id;
  await t.test('concurrent overlapping bookings cannot both be held',async()=>{
    assert.equal(result.filter(v=>v.status==='fulfilled').length,1);
    assert.equal(result.find(v=>v.reason)?.reason.status,409);
    await denied(perform(president,'request',{...data,kind:'Block',start:'11:00'}),409);
  });
  const decision={id:booking,status:'Confirmed',revision:1};
  await t.test('only designated approver can confirm and export a PDF',async()=>{
    await denied(perform(head,'decide',decision));
    await perform(president,'decide',decision);
    await denied(perform(president,'decide',decision),409);
    assert.equal((await run(db=>confirmation(db,head,booking))).toString('ascii',0,4),'%PDF');
    const pdf=await run(db=>confirmation(db,president,booking));
    assert.equal(pdf.toString('ascii',0,4),'%PDF');
  });
  await t.test('cancellation notifies waiting members and releases time',async()=>{
    await perform(president,'wait',{starts:(await state(head)).slots[0].starts});
    await perform(head,'decide',{...decision,status:'Cancelled',revision:2});
    const s=await state(president);
    assert.equal(s.waiting.length,0);assert.equal(s.slots.length,0);
    assert.ok(s.notifications.some(n=>n.message.includes('released')));
  });
  await t.test('change request, edit, extension and approval',async()=>{
    const r=await perform(head,'request',data);
    await perform(president,'decide',{id:r.id,revision:1,status:'Changes requested',response:'Extend'});
    await perform(head,'request',{...data,id:r.id,revision:2,duration:150,extension:'Guest'});
    await perform(president,'decide',{id:r.id,revision:3,status:'Confirmed'});
    const s=await state(head);
    assert.equal(s.slots[0].status,'Confirmed');
    assert.deepEqual(Object.keys(s.slots[0]).sort(),['ends','requester','starts','status']);
    await perform(president,'settings',{opening:'08:00',closing:'22:00',studio:'Studio'});
    await denied(perform(president,'settings',{opening:'12:00',closing:'22:00',studio:'Studio'}),409);
  });
  await t.test('loan stock, collection and return',async()=>{
    await perform(president,'item',{name:'Camera',quantity:1});
    const item=(await state(head)).equipment[0].id;
    const loan={...data,item,quantity:1,returnDate:date,returnTime:'15:00',kind:'Equipment'};
    const r=await perform(head,'request',loan);
    await denied(perform(head,'request',loan),409);
    await denied(perform(president,'item',{id:item,name:'Camera',quantity:'0',active:false}),409);
    let revision=1;
    for(const status of ['Confirmed','Collected','Returned'])await perform(president,'decide',{id:r.id,status,revision:revision++});
    assert.equal((await state(head)).loans.length,0);
  });
  await t.test('board meeting time proposal and acceptance',async()=>{
    const r=await perform(head,'request',{...data,kind:'Appointment',host:president.id});
    await perform(president,'decide',{id:r.id,status:'Proposed',revision:1,date,start:'14:30'});
    await perform(head,'decide',{id:r.id,status:'Confirmed',revision:2});
  });
  await t.test('all members can activate; booking access is separate from dashboard access',async()=>{
    const memberProfile={...profile,email:'directory@example.test',roles:['Team Member']};
    const r=await perform(president,'saveMember',memberProfile);
    assert.equal((await state(president)).members.find(m=>m.id===r.id).status,'Directory');
    const invitation=await perform(president,'invite',{id:r.id});
    assert.equal(invitation.recipient,memberProfile.email);
    const memberKey=await signIn({...activation,key:invitation.link.split('=')[1]},'test');
    const member=await run(db=>session(db,memberKey));
    await denied(perform(member,'request',{...data,start:'20:00'}));
    await denied(perform(member,'wait',{starts:(await state(head)).slots[0].starts}));
    assert.equal((await state(member)).members.length,0);
    await perform(president,'saveMember',{...memberProfile,id:r.id,permissions:['booking']});
    const delegate=await run(db=>session(db,memberKey));
    const req=await perform(delegate,'request',{...data,start:'20:00'});
    await denied(perform(delegate,'decide',{id:req.id,status:'Confirmed',revision:1}));
    await perform(delegate,'decide',{id:req.id,status:'Cancelled',revision:1});
    await perform(president,'saveMember',{...memberProfile,id:r.id,permissions:[]});
    const updated=await run(db=>session(db,memberKey));
    await denied(perform(updated,'request',{...data,start:'20:00'}));
    await perform(president,'disable',{id:r.id});
    await denied(run(db=>session(db,memberKey)),401);
  });
  await t.test('scheduled notification cannot be read in advance',async()=>{
    const s=await state(head);
    assert.ok(!s.notifications.some(n=>n.message.includes('24 hours')));
    const queued=await run(db=>db.one("SELECT count(*)::int AS num FROM notifications WHERE person=$1 AND created_at>now()",[head.id]));
    assert.equal(queued.num,1);
  });
  await t.test('a member cannot read private details of another recording',async()=>{
    await perform(president,'request',{...data,start:'16:00',title:'Private studio session'});
    const s=await state(head);
    assert.ok(!s.requests.some(r=>r.details.title==='Private studio session'));
    assert.equal(s.slots.length,2);
  });
  await t.test('changing login email and disabling revoke sessions',async()=>{
    await perform(president,'saveMember',{...profile,id,email:'edited@rdl.test'});
    await denied(run(db=>session(db,headKey)),401);
    const invite=await perform(president,'invite',{id});
    const newKey=await signIn({...activation,key:invite.link.split('=')[1]},'test');
    await perform(president,'disable',{id});
    await denied(run(db=>session(db,newKey)),401);
  });
});
