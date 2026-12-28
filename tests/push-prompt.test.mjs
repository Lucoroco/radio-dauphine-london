import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync(new URL('../portal/push-client.js',import.meta.url),'utf8').replace(/export (async )?function /g,'$1function ');

function fixture({standalone=false,ios=false,installCard=false,permission='default'}={}){
 let card=installCard?{install:true}:null, calls=0, type=null;
 const session=new Map(),apiCalls=[],events=[];
 const button={hidden:true},status={textContent:''};
 const notification={permission,requestPermission:async()=>{calls++;notification.permission='granted';return 'granted';}};
 const registration={pushManager:{getSubscription:async()=>null,subscribe:async()=>({toJSON:()=>({endpoint:'test'})})}};
 const document={
  querySelector(sel){return sel==='[data-push-state]'?status:sel==='[data-act="enablePush"]'?button:sel==='.rdl-pwa-card'?card:null},
  createElement(tag){type=tag;const fields=new Map();return {className:'',innerHTML:'',setAttribute(){},remove(){if(card===this)card=null},querySelector(sel){if(!fields.has(sel))fields.set(sel,{});return fields.get(sel);}}},
  body:{append(el){card=el}}
 };
 const ctx={document,navigator:{userAgent:ios?'iPhone':'Android Chrome',standalone,serviceWorker:{register:async()=>registration,ready:Promise.resolve(registration)}},
  matchMedia:q=>({matches:q.includes('standalone')?standalone:true}),
  window:{isSecureContext:true,PushManager:function(){},Notification:notification,dispatchEvent:e=>events.push(e.type)},
  Notification:notification,Event:class{constructor(type){this.type=type}},sessionStorage:{getItem:k=>session.get(k),setItem:(k,v)=>session.set(k,v)},atob,Uint8Array};
 vm.createContext(ctx);vm.runInContext(script,ctx);
 const api=async d=>{apiCalls.push(d.action);return d.action==='pushConfig'?{publicKey:'AAAA'}:{ok:true}};
 return {ctx,api,apiCalls,events,notification,getCard:()=>card,removeInstall:()=>{card=null;},calls:()=>calls,type:()=>type,status};
}
test('first opening installed app has a visible independent permission card before sign-in',async()=>{
 const p=fixture({standalone:true});
 await p.ctx.configurePush(null,null,()=>true);
 assert.equal(p.type(),'div'); // sidebar styles must not hide this prompt
 assert.match(p.getCard().innerHTML,/Enable notifications/);
 const tap=p.getCard().querySelector('.rdl-pwa-primary').onclick();
 assert.equal(p.calls(),1); // native permission requested synchronously from tap
 await tap;
 assert.equal(p.getCard(),null);
 assert.deepEqual(p.apiCalls,[]); // no member subscription before login
 await p.ctx.configurePush(p.api,{id:5},()=>true);
 assert.deepEqual(p.apiCalls,['pushConfig','subscribePush']);
 assert.match(p.status.textContent,/active on this device/);
});
test('browser install card can finish before notification offer, and iOS requires the installed app',async()=>{
 const p=fixture({installCard:true});
 await p.ctx.configurePush(p.api,{id:5},()=>true);
 assert.ok(p.getCard().install);
 p.removeInstall();
 await p.ctx.configurePush(p.api,{id:5},()=>true);
 assert.match(p.getCard().innerHTML,/Enable notifications/);
 const safari=fixture({ios:true});
 await safari.ctx.configurePush(null,null,()=>true);
 assert.equal(safari.getCard(),null);
 assert.match(safari.status.textContent,/Home Screen/);
});
