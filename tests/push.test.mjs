import test from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {validSubscription,pushConfig,subscribePush,queuePush,pushCopy} from '../server/push.mjs';
import {change} from '../server/portal.mjs';

function example(endpoint='https://fcm.googleapis.com/fcm/send/test') {
  const e=createECDH('prime256v1');e.generateKeys();
  return {endpoint,keys:{p256dh:e.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
}
test('push subscriptions restrict requests to allowed browser push services and valid cryptographic keys',()=>{
  assert.equal(validSubscription(example()),true);
  assert.equal(validSubscription(example('https://web.push.apple.com/Qtest')),true);
  assert.equal(validSubscription(example('https://updates.push.services.mozilla.com/wpush/v2/x')),true);
  for(const endpoint of ['http://fcm.googleapis.com/x','https://fcm.googleapis.com.evil.example/x','https://fcm.googleapis.com@evil.example/x','https://127.0.0.1/x','https://fcm.googleapis.com:444/x','https://push.apple.com.evil.example/x'])assert.equal(validSubscription(example(endpoint)),false);
  assert.equal(validSubscription({...example(),keys:{p256dh:'abc',auth:'bad'}}),false);
});
test('VAPID private key stays in server-only storage, public key is returned',async()=>{
  let generated;
  const db={one:async(sql,params)=>{
    if(sql.startsWith('SELECT'))return null;
    generated=params;return {public_key:params[1]};
  }};
  const result=await pushConfig(db,'https://example.test');
  assert.equal(result.publicKey,generated[1]);assert.equal(result.publicKey.length,87);
  assert.equal(generated[2].length,43);assert.deepEqual(Object.keys(result),['publicKey']);
});
test('subscription identity is derived from the session and login revokes the correct subscription only',async()=>{
  const ops=[],db={one:async()=>({origin:'https://example.test'}),all:async(sql,args)=>ops.push({sql,args})};
  const s=example();
  await subscribePush(db,{id:5},{subscription:s,person:99},'https://example.test','session-token');
  assert.equal(ops[0].args[2],5);assert.notEqual(ops[0].args[3],'session-token');
  assert.ok(ops[1].sql.includes('LIMIT 10'));
  ops.length=0;await change(db,{id:5},{action:'signout'},'https://example.test','session-token');
  assert.deepEqual(ops[0].args.slice(0,1),[5]);assert.match(ops[0].sql,/session_token/);
  await assert.rejects(change(db,{id:5,must_change_password:true},{action:'subscribePush',subscription:s},'https://example.test','session-token'),e=>e.status===403);
});
test('push copy contains no personal data, and reminder has a future due date',async()=>{
  const ops=[],db={all:async(sql,args)=>ops.push({sql,args})};
  const payload=pushCopy('Appointment','Confirmed');assert.deepEqual(payload,{title:'Appointment confirmed',body:'Open RDL to view the details.',url:'/appointments'});
  const due=new Date(Date.now()+3600000);
  await queuePush(db,5,12,2,{...pushCopy('Studio','Confirmed',true),reminder:true},due);
  assert.deepEqual(ops[0].args.slice(0,3),[5,12,2]);assert.equal(ops[0].args[4],due);
});
test('worker handles push and safe same-origin navigation without any private fetch cache',async()=>{
  const handlers={},notices=[],windows=[];
  const self={location:{origin:'https://rdl.example'},addEventListener:(name,fn)=>handlers[name]=fn,registration:{showNotification:async(...a)=>notices.push(a)},clients:{matchAll:async()=>[],openWindow:async url=>windows.push(url)}};
  vm.runInNewContext(readFileSync(new URL('../sw.js',import.meta.url),'utf8'),{self,URL});
  let pending;handlers.push({data:{json:()=>({title:'Appointment confirmed',body:'Open RDL.',url:'https://evil.example'})},waitUntil:p=>pending=p});await pending;
  assert.equal(notices[0][1].data.url,'/notifications');assert.equal(handlers.fetch,undefined);
  handlers.notificationclick({notification:{close(){},data:{url:'/appointments'}},waitUntil:p=>pending=p});await pending;
  assert.deepEqual(windows,['https://rdl.example/appointments']);
});
test('persistent and flash announcements notify active members; flash does not overwrite dashboard',async()=>{
 const ops=[];
 const db={all:async(sql,args)=>ops.push({sql,args}),one:async()=>({members:3,connected:2})};
 const president={id:1,president:true};
 await change(db,president,{action:'announce',mode:'persistent',announcement:'Team meeting'},'https://rdl.example','session');
 assert.match(ops[0].sql,/UPDATE settings/);
 assert.equal(ops[1].args[0],'Announcement: Team meeting');
 assert.match(ops[2].sql,/push_subscriptions/);
 assert.equal(ops[2].args[0].body,'Team meeting');
 assert.equal(ops[2].args[0].url,'/announcements');
 ops.length=0;
 const result=await change(db,president,{action:'announce',mode:'flash',announcement:'Studio open'},'https://rdl.example','session');
 assert.ok(ops.every(o=>!o.sql.includes('UPDATE settings')));
 assert.equal(ops[0].args[0],'Flash announcement: Studio open');
 assert.equal(ops[1].args[0].url,'/notifications');
 assert.equal(ops[1].args[0].ttl,3600);
 assert.match(result.message,/3 members, 2 with registered/);
 await assert.rejects(change(db,president,{action:'announce',mode:'flash',announcement:' '},'https://rdl.example','session'),e=>e.status===400);
 await assert.rejects(change(db,{id:2,president:false,permissions:[]},{action:'announce',mode:'flash',announcement:'No'},'https://rdl.example','session'),e=>e.status===403);
});

test('notification taps focus a running app before navigation, and reopen its inbox on repeated taps',async()=>{
  const handlers={},calls=[];
  const client={url:'https://rdl.example/dashboard',focus:async()=>{calls.push('focus');return client;},navigate:async url=>{calls.push(url);client.url=url;return client;},postMessage:msg=>calls.push(msg.type+':'+msg.path)};
  const self={location:{origin:'https://rdl.example'},addEventListener:(name,fn)=>handlers[name]=fn,clients:{matchAll:async()=>[client],openWindow:async url=>calls.push('open:'+url)}};
  vm.runInNewContext(readFileSync(new URL('../sw.js',import.meta.url),'utf8'),{self,URL});
  let pending;const tap=()=>handlers.notificationclick({notification:{close(){},data:{url:'/dashboard?chat=1'}},waitUntil:p=>pending=p});
  tap();await pending;
  assert.deepEqual(calls,['focus','https://rdl.example/dashboard?chat=1','focus']);
  calls.length=0;tap();await pending;
  assert.deepEqual(calls,['focus','RDL_NOTIFICATION_CLICK:/dashboard?chat=1']);
});
test('notification taps launch the application when an existing client cannot navigate or focus',async()=>{
  for(const failure of ['null navigation','focus rejection','match rejection']){
    const handlers={},calls=[];
    const client={url:'https://rdl.example/dashboard',focus:async()=>{if(failure==='focus rejection')throw Error('window unavailable');},navigate:async()=>null};
    const self={location:{origin:'https://rdl.example'},addEventListener:(name,fn)=>handlers[name]=fn,clients:{matchAll:async()=>{if(failure==='match rejection')throw Error('unavailable');return [client];},openWindow:async url=>calls.push(url)}};
    vm.runInNewContext(readFileSync(new URL('../sw.js',import.meta.url),'utf8'),{self,URL});
    let pending;handlers.notificationclick({notification:{close(){},data:{url:'/dashboard?chat=1'}},waitUntil:p=>pending=p});await pending;
    assert.deepEqual(calls,['https://rdl.example/dashboard?chat=1']);
  }
});
import {reminders} from '../server/studio-reminders.mjs';
test('studio alerts skip past deadlines and expire before the next reminder',()=>{
 const start=Date.UTC(2027,1,1,10),end=start+5400000;
 const alerts=reminders(start,end,start-90000000);
 assert.deepEqual(alerts.map(x=>+x.due),[start-86400000,start-3600000,end-600000]);
 assert.ok(alerts.slice(0,2).every(x=>x.payload.body.includes('check in')));
 assert.equal(alerts[2].payload.silent,true);
 assert.equal(reminders(start,end,start-2000).length,1);
 assert.equal(reminders(start,end,end).length,0);
});
