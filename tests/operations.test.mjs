import test from 'node:test';
import assert from 'node:assert/strict';
import {assetCode,operate,readOperations} from '../server/operations.mjs';
import {change} from '../server/portal.mjs';
const user={id:1,president:false,roles:[],permissions:[],must_change_password:false};
const code='RDL-0123456789ABCDEF01234567';
test('scanner accepts only RDL equipment labels, never arbitrary URLs',()=>{
 assert.equal(assetCode(' '+code.toLowerCase()+' '),code);
 for(const bad of ['https://example.com','RDL-123','<script>',null])assert.throws(()=>assetCode(bad),e=>e.status===400);
});
test('equipment administrator only can create labels or resolve reports',async()=>{
 for(const action of ['assetLabels','assetIssues','assetResolve'])await assert.rejects(operate({},user,{action,item:3,id:2}),e=>e.status===403);
});
test('a different borrower cannot check in an item, and their identity is not disclosed',async()=>{
 const db={one:async()=>({code,item:3,unit:1,name:'Mic',active:true,issue:false,loan:2,owner:9,borrower:'Other member'}),all:async()=>[]};
 const view=await operate(db,user,{action:'assetScan',code});
 assert.equal(view.allowReturn,false);assert.equal(view.borrower,null);
 await assert.rejects(operate(db,user,{action:'assetCheckin',code}),e=>e.status===403);
});
test('check out denied without approved reservation or when equipment is under repair',async()=>{
 const db={one:async()=>({code,item:3,unit:1,name:'Mic',active:true,issue:true,loan:null})};
 await assert.rejects(operate(db,user,{action:'assetCheckout',code,request:12}),e=>e.status===409);
});
test('private conversation queries are limited to signed-in participant, not requested actor',async()=>{
 const calls=[];const db={one:async()=>({id:9,name:'Member 9',active:true}),all:async(sql,args)=>{calls.push({sql,args});return [];}};
 await operate(db,user,{action:'chatThread',peer:9,sender:42});
 assert.deepEqual(calls[0].args,[1,9,null]);
 assert.match(calls[0].sql,/sender=\$1 AND recipient=\$2/);
 assert.match(calls[0].sql,/sender=\$2 AND recipient=\$1/);
 await assert.rejects(change(db,user,{action:'chatThread',peer:9,actor:42}),e=>e.status===409);
 await assert.rejects(change(db,{...user,must_change_password:true},{action:'chatThread',peer:9}),e=>e.status===403);
});
test('disabled members cannot receive a new message',async()=>{
 const db={one:async()=>({id:9,name:'Other',active:false})};
 await assert.rejects(operate(db,user,{action:'chatSend',peer:9,body:'Hi',clientId:'1'}),e=>e.status===403);
});
test('message read receipt affects only incoming messages from selected peer',async()=>{
 const db={one:async()=>({id:9,name:'Other',active:true}),all:async(sql,args)=>{assert.match(sql,/sender=\$1 AND recipient=\$2 AND id<=\$3/);assert.deepEqual(args,[9,1,7]);return [];}};
 await operate(db,user,{action:'chatRead',peer:9,through:7});
 assert.ok(!readOperations.includes('chatRead'));
});
test('message retry is idempotent and a conflicting retry is rejected',async()=>{
 const db={one:async(sql)=>sql.startsWith('SELECT id,name')?{id:9,name:'Other',active:true}:{id:4,recipient:9,body:'Hi'}};
 assert.deepEqual(await operate(db,user,{action:'chatSend',peer:9,body:'Hi',clientId:'same'}),{id:4});
 await assert.rejects(operate(db,user,{action:'chatSend',peer:9,body:'Different',clientId:'same'}),e=>e.status===409);
});

test('QR labels, loan lifecycle, issue quarantine and private messages in isolated PostgreSQL',{skip:!process.env.RDL_PGLITE_MODULE},async()=>{
 const {PGlite}=await import(process.env.RDL_PGLITE_MODULE);
 const {readFile}=await import('node:fs/promises');
 const dbInstance=new PGlite();
 try{
  await dbInstance.exec(await readFile(new URL('../server/schema.sql',import.meta.url),'utf8'));
  const all=async(sql,args=[])=> (await dbInstance.query(sql,args)).rows;
  const one=async(...args)=>(await all(...args))[0];
  const db={all,one};
  const make=async(name,admin=false)=>one("INSERT INTO people(name,email,status,password_hash,president) VALUES($1,$2,'Active','test',$3) RETURNING id,name,president,permissions,roles,must_change_password",[name,name+'@example.test',admin]);
  const admin=await make('Admin',true),a=await make('Alice'),b=await make('Bob'),c=await make('Charlie');
  const equipment=await one("INSERT INTO equipment(name,quantity) VALUES('Microphone',2) RETURNING id");
  const op=(u,action,extra={})=>operate(db,u,{action,...extra});
  const first=await op(admin,'assetLabels',{item:equipment.id});
  const second=await op(admin,'assetLabels',{item:equipment.id});
  assert.equal(first.labels.length,2);assert.notEqual(first.labels[0].code,first.labels[1].code);
  assert.deepEqual(first.labels.map(l=>l.code),second.labels.map(l=>l.code));
  assert.match(first.labels[0].image,/^data:image\/png;base64,/);
  const x=first.labels[0].code,y=first.labels[1].code;
  const r=await one("INSERT INTO requests(kind,owner,item,quantity,starts,ends,status,details) VALUES('Equipment',$1,$2,2,now()-interval '10 minutes',now()+interval '1 hour','Confirmed','{}') RETURNING id",[a.id,equipment.id]);
  assert.equal((await op(a,'assetScan',{code:x})).requests.length,1);
  assert.equal((await op(b,'assetScan',{code:x})).requests.length,0);
  await op(a,'assetCheckout',{code:x,request:r.id});
  await assert.rejects(op(a,'assetCheckout',{code:x,request:r.id}),e=>e.status===409);
  await op(a,'assetCheckout',{code:y,request:r.id});
  assert.equal((await one('SELECT status FROM requests WHERE id=$1',[r.id])).status,'Collected');
  await assert.rejects(op(b,'assetCheckin',{code:x}),e=>e.status===403);
  await op(a,'assetReport',{code:x,description:'Broken clip'});
  assert.equal((await op(admin,'assetIssues')).issues.length,1);
  await op(a,'assetCheckin',{code:x});
  assert.equal((await one('SELECT status FROM requests WHERE id=$1',[r.id])).status,'Collected');
  await op(a,'assetCheckin',{code:y});
  assert.equal((await one('SELECT status FROM requests WHERE id=$1',[r.id])).status,'Returned');
  assert.equal((await op(b,'assetScan',{code:x})).issue,true);
  await op(admin,'assetResolve',{id:(await op(admin,'assetIssues')).issues[0].id});
  assert.equal((await op(b,'assetScan',{code:x})).issue,false);
  const message=await op(a,'chatSend',{peer:b.id,body:'Private message',clientId:'test-one'});
  assert.equal((await op(a,'chatSend',{peer:b.id,body:'Private message',clientId:'test-one'})).id,message.id);
  assert.equal((await op(b,'chatThread',{peer:a.id})).messages[0].body,'Private message');
  assert.equal((await op(c,'chatThread',{peer:a.id})).messages.length,0);
  assert.equal((await op(admin,'chatThread',{peer:a.id})).messages.length,0);
  assert.equal((await op(b,'chatIndex')).members.find(p=>p.id===a.id).unread,1);
  await op(b,'chatRead',{peer:a.id,through:message.id});
  assert.equal((await op(b,'chatIndex')).members.find(p=>p.id===a.id).unread,0);
  const {overview}=await import('../server/portal.mjs');
  assert.equal((await overview(db,a)).unread_messages,0);
  assert.equal((await overview(db,admin)).equipment.length,1);
 }finally{await dbInstance.close();}
});
