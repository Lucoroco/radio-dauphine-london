import test from 'node:test';
import assert from 'node:assert/strict';
import {driveFolders,authorizeDriveSync} from '../server/drive.mjs';
import {logInteractions,sessionLifetime} from '../server/security.mjs';
test('Drive shows remain private to assigned heads and president',()=>{
 const ordinary=driveFolders({roles:[],teams:[],shows:['Red Wax Music'],president:false});
 assert.equal(ordinary.length,3);
 const head=driveFolders({roles:['Head of Show'],teams:['Partnerships, Sponsorships & Guest Relations'],shows:['Red Wax Music'],president:false});
 assert.ok(head.some(f=>f.name==='Red Wax Music'&&f.role==='writer'));
 assert.ok(head.some(f=>f.name==='Partnerships & Guest Relations'));
 assert.ok(!head.some(f=>f.name==='Fashion & Culture'||f.name==='Executive Board'));
 assert.equal(driveFolders({roles:[],teams:[],shows:[],president:true}).length,20);
});
test('Drive endpoint rejects missing or incorrect credentials',()=>{
 const old=process.env.RDL_DRIVE_SYNC_KEY;try{
 process.env.RDL_DRIVE_SYNC_KEY='a'.repeat(40);
 assert.throws(()=>authorizeDriveSync('Bearer invalid'));
 assert.doesNotThrow(()=>authorizeDriveSync('Bearer '+process.env.RDL_DRIVE_SYNC_KEY));
 }finally{if(old===undefined)delete process.env.RDL_DRIVE_SYNC_KEY;else process.env.RDL_DRIVE_SYNC_KEY=old;}
});
test('Diagnostics require consent and discard arbitrary page or button values',async()=>{
 const writes=[],db={one:async()=>({n:119}),all:async(q,p)=>writes.push(p)};
 await assert.rejects(logInteractions(db,{id:5},{consent:false,events:[{event:'open',page:'dashboard'}]}));
 await logInteractions(db,{id:5},{consent:true,events:[{event:'user@example.com',page:'dashboard'},{event:'open',page:'dashboard'},{event:'other',page:'dashboard'}]});
 assert.deepEqual(writes,[[5,['open'],['dashboard']]]);
 assert.equal(sessionLifetime,34560000);
});
