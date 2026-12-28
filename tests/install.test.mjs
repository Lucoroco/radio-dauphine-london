import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync(new URL('../portal/install.js',import.meta.url),'utf8');

function page({ios=false,standalone=false,desktop=false}={}){
  const events={},timers=new Map(),storage=new Map();let current=null,next=0;
  let swRegistration;
  const makeCard=()=>{
    const fields=new Map();
    const card={remove(){if(current===this)current=null},setAttribute(){},querySelector(sel){
      if(!fields.has(sel))fields.set(sel,{textContent:'',innerHTML:'',disabled:false});
      return fields.get(sel);
    }};return card;
  };
  const ctx={
    navigator:{userAgent:ios?'iPhone':'Android Chrome',standalone,serviceWorker:{register:async(...a)=>{swRegistration=a;}}},
    matchMedia:(q)=>({matches:q.includes('standalone')?standalone:!desktop}),
    window:{isSecureContext:true,addEventListener:(type,fn)=>events[type]=fn},
    document:{createElement:makeCard,querySelector:()=>current,body:{append:node=>current=node}},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    setTimeout:fn=>{timers.set(++next,fn);return next},clearTimeout:id=>timers.delete(id),
    console:{warn(){}}
  };
  vm.runInNewContext(script,ctx);
  const event=(opts={})=>{
    const data={preventDefault(){this.prevented=true},prompt:async()=>{},userChoice:Promise.resolve({outcome:'accepted'}),...opts};
    events.beforeinstallprompt(data);return data;
  };
  return {event,events,storage,reg:()=>swRegistration,runTimers:()=>{for(const fn of timers.values())fn();timers.clear()},card:()=>current,button:()=>current?.querySelector('.rdl-pwa-primary'),instructions:()=>current?.querySelector('.rdl-pwa-instructions')};
}

test('all pages with PWA manifests include credentials for protected previews',()=>{
  const files=[...readdirSync(new URL('../',import.meta.url)).filter(p=>p.endsWith('.html')),'portal/index.html'];
  for(const path of files){
    const html=readFileSync(new URL('../'+path,import.meta.url),'utf8');
    assert.match(html,/<link rel="manifest" href="\/portal\/manifest\.webmanifest" crossorigin="use-credentials">/,path);
  }
  const manifest=JSON.parse(readFileSync(new URL('../portal/manifest.webmanifest',import.meta.url),'utf8'));
  assert.equal(manifest.id,'/dashboard');
  assert.equal(manifest.start_url,'/dashboard');
});
test('Android waits for native prompt and then calls it directly from the click',async()=>{
  const p=page();p.runTimers();
  assert.equal(p.button().textContent,'Installation help');
  await p.button().onclick();
  assert.match(p.instructions().innerHTML,/not made its direct installation prompt available/);
  let calls=0;
  const e=p.event({prompt:async()=>{calls++}});
  assert.equal(e.prevented,true);
  assert.equal(p.button().textContent,'Install RDL App');
  const promise=p.button().onclick();
  assert.equal(calls,1);
  await promise;
  assert.match(p.instructions().innerHTML,/Installation requested/);
  assert.ok(p.card(),'acceptance is not confirmation from Android');
  p.events.appinstalled();
  assert.match(p.card().innerHTML,/RDL is installed/);
  assert.match(p.card().innerHTML,/Open member dashboard/);
});
test('native prompt rejection is displayed as help, not a dead or hidden button',async()=>{
  const p=page();p.event({prompt:async()=>{throw Error('not available')}});
  await p.button().onclick();
  assert.equal(p.button().disabled,false);
  assert.equal(p.button().textContent,'Installation help');
  assert.match(p.instructions().innerHTML,/did not complete/);
});
test('iPhone manual steps, standalone and desktop visibility',async()=>{
  const p=page({ios:true});p.runTimers();
  assert.equal(p.button().textContent,'How to install on iPhone');
  await p.button().onclick();
  assert.match(p.instructions().innerHTML,/Add to Home Screen/);
  for(const opts of [{standalone:true},{desktop:true}]){
    const other=page(opts);other.runTimers();other.event();
    assert.equal(other.card(),null);
  }
});
