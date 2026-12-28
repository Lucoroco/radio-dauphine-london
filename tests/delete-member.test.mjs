import test from 'node:test';
import assert from 'node:assert/strict';
import {change} from '../server/portal.mjs';
const actor={id:1,president:true};
const data={action:'deleteMember',id:7,confirmation:'DELETE'};
function dbWith(block){
 const writes=[];
 return {writes,one:async(sql)=>sql.startsWith('SELECT id,president')?{id:7,president:false}:block&&sql.includes(block)?{id:3}:null,all:async(sql,args)=>{writes.push({sql,args});return []}};
}
test('permanent account removal is president only and needs explicit confirmation',async()=>{
 const db=dbWith();
 await assert.rejects(change(db,{...actor,president:false},data),e=>e.status===403);
 await assert.rejects(change(db,actor,{...data,id:1}),e=>e.status===403);
 await assert.rejects(change(db,actor,{...data,confirmation:'delete'}),e=>e.status===400);
 assert.equal(db.writes.length,0);
});
test('unfinished reservations, equipment and calendar work block deletion before any writes',async()=>{
 for(const block of ['SELECT id FROM requests','SELECT l.id FROM asset_loans','SELECT id FROM asset_issues','SELECT j.id FROM jobs']){
   const db=dbWith(block);
   await assert.rejects(change(db,actor,data),e=>e.status===409);
   assert.equal(db.writes.length,0);
 }
});
test('permanent removal clears all foreign-key dependencies but keeps other members’ requests',async()=>{
 const db=dbWith();
 const r=await change(db,actor,data);
 assert.match(r.message,/permanently deleted/);
 const sql=db.writes.map(x=>x.sql);
 for(const t of ['direct_messages','sessions','push_subscriptions','waitlist','jobs','notifications','activity','asset_loans','asset_issues','requests','people'])assert.ok(sql.some(s=>s.startsWith('DELETE FROM '+t+' ')),t);
 assert.equal(sql.find(s=>s.startsWith('DELETE FROM requests')),'DELETE FROM requests WHERE owner=$1');
 assert.ok(sql.includes('UPDATE requests SET host=NULL WHERE host=$1'));
 assert.ok(sql.includes('UPDATE requests SET approver=NULL WHERE approver=$1'));
 assert.equal(sql.at(-2),'DELETE FROM people WHERE id=$1');
 assert.deepEqual(db.writes.at(-2).args,[7]);assert.deepEqual(db.writes.at(-1).args,[1]);
});

test('permanent deletion with real isolated PostgreSQL foreign keys',{skip:!process.env.RDL_PGLITE_MODULE},async()=>{
 const {PGlite}=await import(process.env.RDL_PGLITE_MODULE);
 const {readFile}=await import('node:fs/promises');
 const pg=new PGlite();
 try{
  await pg.exec(await readFile(new URL('../server/schema.sql',import.meta.url),'utf8'));
  const all=async(q,a=[])=> (await pg.query(q,a)).rows;
  const one=async(...a)=>(await all(...a))[0];
  const db={all,one};
  const admin=await one("INSERT INTO people(name,president) VALUES('Admin',true) RETURNING id,president");
  const target=await one("INSERT INTO people(name,email) VALUES('Test','deleted@example.invalid') RETURNING id");
  const other=await one("INSERT INTO people(name) VALUES('Other') RETURNING id");
  const own=await one("INSERT INTO requests(kind,owner,starts,ends,status,details) VALUES('Studio',$1,now()-interval '2 hours',now()-interval '1 hour','Cancelled','{}') RETURNING id",[target.id]);
  const kept=await one("INSERT INTO requests(kind,owner,host,approver,starts,ends,status,details) VALUES('Appointment',$1,$2,$2,now()-interval '2 hours',now()-interval '1 hour','Confirmed','{}') RETURNING id",[other.id,target.id]);
  await all("INSERT INTO direct_messages(sender,recipient,body,client_id) VALUES($1,$2,'test','test')",[target.id,other.id]);
  await all("INSERT INTO sessions VALUES('test',$1,now()+interval '1 day')",[target.id]);
  await all("INSERT INTO notifications(person,request,message) VALUES($1,$2,'test')",[other.id,own.id]);
  await change(db,admin,{action:'deleteMember',id:target.id,confirmation:'DELETE'});
  assert.equal(await one('SELECT 1 FROM people WHERE id=$1',[target.id]),undefined);
  assert.equal(await one('SELECT 1 FROM requests WHERE id=$1',[own.id]),undefined);
  assert.deepEqual(await one('SELECT owner,host,approver FROM requests WHERE id=$1',[kept.id]),{owner:other.id,host:null,approver:null});
  assert.equal((await all('SELECT * FROM direct_messages')).length,0);
 }finally{await pg.close();}
});
