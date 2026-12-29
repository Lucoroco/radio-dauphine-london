import {attachTools,bubble} from './chat-tools.js';
import {compressPhoto} from './photo.js';
import {avatar} from './ui.js';
import {$,esc,icon,modal,flash,short,time} from './ui.js';
const dialog=typeof document==='undefined'?null:$('dialog');
const qrIcon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M7 7h3v3H7zm7 0h3v3h-3zm-7 7h3v3H7zm7 0h3v3h-3z"/></svg>';
export const scanButton=()=>'<button class="btn primary" type="button" data-act="scanEquipment">'+qrIcon+' Scan equipment</button>';
let camera=null,scanGeneration=0,decoderPromise;
export function stopScanner(){
  scanGeneration++;
  if(camera){camera.getTracks().forEach(t=>t.stop());camera=null;}
}
if(dialog){
dialog.addEventListener('close',stopScanner);
new MutationObserver(()=>{if(!dialog.querySelector('#asset-video'))stopScanner();}).observe(dialog,{childList:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopScanner();});
window.addEventListener('pagehide',stopScanner);
}
function decodeLibrary(){
  if(window.jsQR)return Promise.resolve(window.jsQR);
  if(!decoderPromise)decoderPromise=new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src='/portal/qr-decoder.js';
    s.onload=()=>resolve(window.jsQR);s.onerror=()=>{decoderPromise=null;s.remove();reject(Error('QR decoder unavailable.'));};document.head.append(s);
  });return decoderPromise;
}
const errorText=(el,e)=>{if(el?.isConnected)el.textContent=e.message||'Something went wrong.';};
export function scanner(api,refresh){
  stopScanner();
  modal('Scan equipment',`<div class="scan-preview"><video id="asset-video" muted playsinline autoplay aria-label="Equipment QR camera"></video><div class="scan-frame"></div></div>
    <p id="camera-state" role="status">Point the camera at the RDL label.</p><button class="btn primary" id="start-camera" type="button">${qrIcon} Start camera</button>
    <div class="scan-manual"><label>Or enter the label code<input id="asset-code" placeholder="Enter code" inputmode="numeric" autocomplete="off" autocapitalize="characters" maxlength="28"></label>
    <button class="btn" type="button" id="lookup-asset">Look up</button><div class="hex-keys" aria-label="Letters for printed equipment codes"><button type="button" class="btn" data-hex="A">A</button><button type="button" class="btn" data-hex="B">B</button><button type="button" class="btn" data-hex="C">C</button><button type="button" class="btn" data-hex="D">D</button><button type="button" class="btn" data-hex="E">E</button><button type="button" class="btn" data-hex="F">F</button></div></div><p class="error" id="asset-error" role="alert"></p>`);
  const error=$('#asset-error'),input=$('#asset-code'),video=$('#asset-video'),start=$('#start-camera'),lookup=$('#lookup-asset');
  let looking=false;
  async function find(code){
    if(looking||!video.isConnected)return;
    looking=true;stopScanner();video.srcObject=null;start.disabled=true;lookup.disabled=true;error.textContent='';
    try{const asset=await api({action:'assetScan',code});if(video.isConnected&&dialog.open)assetDetails(asset,api,refresh);}
    catch(e){errorText(error,e);if(video.isConnected)$('#camera-state').textContent='Try scanning again or enter the printed label code.';}
    finally{looking=false;start.disabled=false;lookup.disabled=false;}
  }
  input.oninput=()=>{const code=input.value.toUpperCase().replace(/^RDL-?/,'').replace(/[^0-9A-F]/g,'').slice(0,24);input.value=code?'RDL-'+code:'';};
  for(const key of dialog.querySelectorAll('[data-hex]'))key.onclick=()=>{input.value+=key.dataset.hex;input.oninput();input.focus();};
  lookup.onclick=()=>find(input.value);
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();find(input.value);}};
  start.onclick=async()=>{
    stopScanner();const generation=scanGeneration;start.disabled=true;error.textContent='';
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera unavailable. Enter the label code instead.');
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      if(generation!==scanGeneration||!video.isConnected||!dialog.open){stream.getTracks().forEach(t=>t.stop());return;}
      camera=stream;video.srcObject=stream;await video.play();
      // Native detector when available, local decoder for iOS and other browsers.
      let detector=null;try{if('BarcodeDetector' in window&&(await BarcodeDetector.getSupportedFormats()).includes('qr_code'))detector=new BarcodeDetector({formats:['qr_code']});}catch{}
      let decode=detector?null:await decodeLibrary();
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
      const tick=async()=>{
        if(generation!==scanGeneration||!video.isConnected||!dialog.open)return;
        try{
          if(video.readyState>=2&&video.videoWidth){
            let result;
            if(detector){try{result=(await detector.detect(video))[0]?.rawValue;}catch{detector=null;decode=await decodeLibrary();}}
            else if(decode){const ratio=Math.min(1,640/video.videoWidth);canvas.width=Math.round(video.videoWidth*ratio);canvas.height=Math.round(video.videoHeight*ratio);ctx.drawImage(video,0,0,canvas.width,canvas.height);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);result=decode(pixels.data,pixels.width,pixels.height,{inversionAttempts:'dontInvert'})?.data;}
            if(result&&generation===scanGeneration){await find(result);return;}
          }
          setTimeout(tick,180);
        }catch(e){if(generation===scanGeneration){stopScanner();errorText(error,e);start.disabled=false;}}
      };tick();
    }catch(e){if(generation===scanGeneration){stopScanner();errorText(error,Error('Unable to access the camera. Allow camera access, or enter the label code.'));}}
    finally{if(start.isConnected)start.disabled=false;}
  };
  if(navigator.mediaDevices?.getUserMedia)start.click();
}
function assetDetails(a,api,refresh){
  const state=a.checkedOut?'Checked out':a.issue?'Problem reported':a.active?'Available':'Inactive';
  modal('Equipment label',`<div class="asset-summary"><span class="disc">${qrIcon}</span><div><h3>${esc(a.name)} · Unit ${a.unit}</h3><small>${esc(a.code)}</small></div><span class="tag">${state}</span></div>
   ${a.info?.photo?'<img style="width:100%;max-height:200px;object-fit:contain" alt="Equipment" src="'+esc(a.info.photo)+'">':''}
   ${a.board?'<details><summary>Equipment details</summary><label>Photo<input id="gear-photo" type="file" accept="image/*"></label><label>Purchased<input id="gear-date" type="date" value="'+esc(a.info?.purchased?.slice(0,10)||'')+'"></label><label>Cost (£)<input id="gear-cost" type="number" step=".01" min="0" value="'+esc(a.info?.cost||'')+'"></label><button class="btn" id="gear-save">Save details</button></details>':''}
   <details><summary>Incident history (${a.issues.length})</summary>${a.issues.map(i=>'<p>'+short(i.created_at)+' · '+(i.resolved_at?'Resolved':'Open')+'<br>'+esc(i.description)+'</p>').join('')}</details>
   ${a.borrower?'<p>Borrowed by '+esc(a.borrower)+'</p>':''}
   ${a.issue?'<p class="notice">A problem has been reported. Check-out is blocked until the equipment team resolves it.</p>':''}
   ${a.requests.length?`<label>Approved reservation<select id="asset-request">${a.requests.map(r=>`<option value="${r.id}">#${r.id} · ${esc(r.requester)} · ${short(r.starts)} · Due ${short(r.ends)} ${time(r.ends)} · ${r.collected}/${r.quantity} collected</option>`).join('')}</select></label>`:!a.checkedOut&&!a.issue&&a.active?'<p>No approved reservation in the collection window. Request equipment first.</p>':''}
   <div class="actions"><button type="button" class="btn primary" id="asset-out" ${a.requests.length?'':'disabled'}>Check out</button><button type="button" class="btn" id="asset-in" ${a.allowReturn?'':'disabled'}>Check in</button><button type="button" class="btn" id="asset-report">Report a problem</button></div>
   <div id="asset-report-form" hidden><label>Describe the problem<textarea id="asset-description" maxlength="1200" rows="3" placeholder="Damage, missing accessories, malfunction…"></textarea></label><button type="button" class="btn primary" id="asset-send-report">Submit report</button></div>
   ${a.history?.length?`<details class="asset-history"><summary>Loan history</summary>${a.history.map(h=>`<p><b>${esc(h.borrower)} · #${h.request}</b><small>Out: ${short(h.out_at)} · ${time(h.out_at)}${h.in_at?' / In: '+short(h.in_at)+' · '+time(h.in_at):' · Not returned'}</small></p>`).join('')}</details>`:''}
   <p class="error" id="asset-error" role="alert"></p><button class="btn" type="button" id="scan-another">Scan another item</button>`);
  const error=$('#asset-error');let busy=false;
  async function save(action,extra={}){
    if(busy)return;busy=true;const buttons=[...dialog.querySelectorAll('button:not([disabled])')];buttons.forEach(b=>b.disabled=true);
    try{const r=await api({action,code:a.code,...extra});if(!error.isConnected)return;modal('Done',`<div class="asset-done"><span aria-hidden="true">✓</span><h3>${esc(r.message)}</h3></div><button type="button" class="btn primary" id="scan-another">Scan another item</button>`);$('#scan-another').onclick=()=>scanner(api,refresh);refresh().catch(()=>{});}
    catch(e){errorText(error,e);buttons.forEach(b=>b.disabled=false);}finally{busy=false;}
  }
  if(a.board)$('#gear-save').onclick=async()=>{try{await save('gearSave',{photo:await compressPhoto($('#gear-photo').files[0]),purchased:$('#gear-date').value,cost:$('#gear-cost').value})}catch(e){errorText(error,e)}};
  $('#asset-out').onclick=()=>save('assetCheckout',{request:Number($('#asset-request').value)});
  $('#asset-in').onclick=()=>save('assetCheckin');
  $('#asset-report').onclick=()=>{$('#asset-report-form').hidden=false;$('#asset-description').focus();};
  $('#asset-send-report').onclick=()=>save('assetReport',{description:$('#asset-description').value});
  $('#scan-another').onclick=()=>scanner(api,refresh);
}
export async function showLabels(item,api){
  modal('Equipment QR labels','<p role="status">Preparing printable labels…</p>');const marker=dialog.firstElementChild;
  try{
    const r=await api({action:'assetLabels',item});if(!marker.isConnected||!dialog.open)return;
    modal('Print QR labels',`<p>Attach one label to each physical unit. Reprinting preserves the original codes.</p><button class="btn primary" id="print-qr" type="button">Print labels</button>
      <div id="rdl-qr-labels">${r.labels.map(a=>`<div class="qr-label"><b>Radio Dauphine London</b><img src="${esc(a.image)}" alt="QR code for unit ${a.unit}" width="200" height="200"><strong>${esc(r.name)} · ${a.unit}</strong><small>${esc(a.code)}</small></div>`).join('')}</div>`);$('#print-qr').onclick=()=>window.print();
  }catch(e){if(marker.isConnected)modal('QR labels','<p role="alert">'+esc(e.message)+'</p>');}
}
export async function showIssues(api,refresh){
  modal('Equipment issues','<p role="status">Loading reports…</p>');const marker=dialog.firstElementChild;
  try{const r=await api({action:'assetIssues'});if(!marker.isConnected||!dialog.open)return;
    modal('Equipment issues',r.issues.length?r.issues.map(i=>`<article class="asset-issue"><b>${esc(i.name)} · Unit ${i.unit}</b><small>${esc(i.reporter)} · ${short(i.created_at)}</small><p class="pre">${esc(i.description)}</p><button type="button" class="btn" data-resolve-issue="${i.id}">Mark resolved</button></article>`).join('')+'<p class="error" id="issue-error" role="alert"></p>':'<p>No open equipment issues.</p>');
    dialog.querySelectorAll('[data-resolve-issue]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api({action:'assetResolve',id:Number(b.dataset.resolveIssue)});await showIssues(api,refresh);refresh().catch(()=>{});}catch(e){errorText($('#issue-error'),e);b.disabled=false;}});
  }catch(e){if(marker.isConnected)modal('Equipment issues','<p role="alert">'+esc(e.message)+'</p>');}
}

const chatAvatar=p=>avatar({...p,profile_photo:p.photo_version?'/api/portal?avatar='+Number(p.id)+'&v='+encodeURIComponent(p.photo_version):null});
const chatIcon='<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.8-4A8.5 8.5 0 1 1 20 11.5Z"/><path d="M8 10h8m-8 4h5"/></svg>';
let chat=null;
export function removeChat(){if(chat){chat.destroy();chat=null;}}
export function mountChat(api,user,unread,open=false){
  if(chat?.user!==user.id){removeChat();chat=makeChat(api,user);}
  chat.badge(unread||0);if(open)chat.open();
}
function makeChat(api,user){
  const dock=document.createElement('div');dock.className='rdl-chat';
  dock.innerHTML=`<button class="chat-launch" type="button" aria-expanded="false">${chatIcon}<span>Messages</span><b hidden class="chat-badge"></b></button>
    <section class="chat-panel" hidden aria-label="Private messages"><div class="chat-head"><strong>Messages</strong><div><button class="chat-enlarge" type="button" aria-label="Expand messages" title="Expand">⤢</button><button class="chat-close" type="button" aria-label="Minimise messages" title="Minimise">−</button></div></div>
    <div class="chat-layout"><section class="chat-directory"><label class="chat-search"><span class="sr-only">Search members</span><input type="search" placeholder="Find a group or member"></label><div class="chat-members"></div></section>
    <section class="chat-conversation"><div class="chat-peer"><button class="chat-back" type="button" aria-label="Back to members">‹</button><b>Select a member</b></div><button class="chat-older" type="button" hidden>Load earlier messages</button><div class="chat-history" role="log" aria-live="polite"><p class="chat-empty">Choose an active RDL member to start a private conversation.</p></div>
    <div class="chat-compose" hidden><textarea rows="2" maxlength="2000" aria-label="Write a message" placeholder="Write a message…"></textarea><button type="button" class="btn primary">Send</button></div><p class="chat-error" role="status"></p></section></div></section>`;
  document.body.append(dock);
  const el=s=>dock.querySelector(s),panel=el('.chat-panel'),history=el('.chat-history'),text=el('textarea'),launch=el('.chat-launch'),badge=el('.chat-badge');
  let peer=null,members=[],messages=[],more=false,alive=true,loading=false,sending=false,sequence=0,unreadCount=0,retry=null,readThrough=0;
  let drafts=new Map();
  function setBadge(n){unreadCount=n;badge.textContent=n>99?'99+':n;badge.hidden=!n;launch.setAttribute('aria-label','Messages'+(n?', '+n+' unread':''));}
  function list(){
    const q=el('input').value.trim().toLowerCase();
    const matches=members.filter(m=>m.name.toLowerCase().includes(q));
    const section=(name,items)=>items.length?'<h4>'+name+'</h4>'+items.map(m=>`<button type="button" class="chat-member ${peer===m.id?'selected':''}" data-peer="${m.id}">${chatAvatar(m)}<span><b>${esc(m.name)}</b><small>${esc(m.id<0?'Group · ':'')}${esc(m.preview||(!m.active?'Account unavailable':m.position||'RDL member'))}</small></span>${m.unread?'<b class="chat-count">'+m.unread+'</b>':''}</button>`).join(''):'';
    el('.chat-members').innerHTML=section('Unread',matches.filter(m=>m.unread))+section('Groups',matches.filter(m=>!m.unread&&m.id<0))+section('Direct messages',matches.filter(m=>!m.unread&&m.id>0))||'<p class="chat-empty">No matches.</p>';
  }
  const tools=attachTools(el,api,()=>({peer,members,messages}),force=>{if(force==='search'){sequence++;messages=[];more=false;history.innerHTML=''}update(!!force)},select);
  function showMessages(scrollBottom=false,prepend=false){
    const previous=history.scrollHeight,top=history.scrollTop;
    const near=previous-top-history.clientHeight<60;
    history.innerHTML=messages.map(m=>bubble(m,user,peer<0)).join('')||'<p class="chat-empty">No messages here yet.</p>';
    el('.chat-older').hidden=!more;
    if(prepend)history.scrollTop=history.scrollHeight-previous+top;
    else if(scrollBottom||near)history.scrollTop=history.scrollHeight;
  }
  async function readVisible(){
    const last=messages.filter(m=>m.sender!==user.id).at(-1)?.id;
    if(!tools.query.value&&last&&last>readThrough&&!document.hidden&&!panel.hidden){const p=peer;await api({action:'chatRead',peer:p,through:last});if(peer===p&&alive){readThrough=last;const m=members.find(x=>x.id===p);if(m){setBadge(Math.max(0,unreadCount-m.unread));m.unread=0;list();}}}
  }
  async function update(force=false){
    if(!alive||panel.hidden||document.hidden||loading)return;
    loading=true;const seq=sequence,p=peer;
    try{
      const [inbox,thread]=await Promise.all([api({action:'chatIndex'}),p?api({action:'chatThread',search:tools.query.value,peer:p}):null]);
      if(!alive||seq!==sequence||p!==peer||panel.hidden)return;
      if(JSON.stringify(members)!==JSON.stringify(inbox.members)){members=inbox.members;list();}
      setBadge(members.reduce((n,m)=>n+m.unread,0));
      if(thread){tools.feedback(thread);const peerHeader=el('.chat-peer b'),peerMarkup=chatAvatar(thread.person)+esc(thread.person.name);if(peerHeader.innerHTML!==peerMarkup)peerHeader.innerHTML=peerMarkup;el('.chat-compose').hidden=!thread.person.active;
        const old=messages;const map=new Map([...old,...thread.messages].map(m=>[m.id,m]));messages=[...map.values()].sort((a,b)=>a.id-b.id);
        if(!old.length)more=thread.more;
        if(force||JSON.stringify(old)!==JSON.stringify(messages))showMessages(force);
        await readVisible();
      }
      el('.chat-error').textContent='';
    }catch(e){if(alive&&seq===sequence){if(e.status===403&&peer<0){messages=[];history.innerHTML='';tools.reset(false);el('.chat-compose').hidden=true}errorText(el('.chat-error'),e)}}finally{loading=false;if(alive&&seq!==sequence&&!panel.hidden)update(true);}
  }
  function select(id){
    tools.reset(true);if(peer)drafts.set(peer,text.value);
    peer=id;sequence++;messages=[];more=false;readThrough=0;retry=null;text.value=drafts.get(id)||'';
    dock.classList.add('chat-thread-open');history.innerHTML='<p class="chat-empty">Loading conversation…</p>';el('.chat-older').hidden=true;el('.chat-peer b').textContent=members.find(m=>m.id===id)?.name||'Conversation';el('.chat-compose').hidden=true;list();update(true);
  }
  function open(){
    panel.hidden=false;launch.hidden=true;launch.setAttribute('aria-expanded','true');update(true);
  }
  function close(){panel.hidden=true;launch.hidden=false;launch.setAttribute('aria-expanded','false');sequence++;launch.focus();}
  launch.onclick=open;el('.chat-close').onclick=close;
  el('.chat-enlarge').onclick=()=>{const expanded=dock.classList.toggle('chat-expanded');el('.chat-enlarge').setAttribute('aria-label',expanded?'Restore messages':'Expand messages');};
  el('.chat-back').onclick=()=>{tools.reset(true);if(peer)drafts.set(peer,text.value);tools.reset(false);peer=null;sequence++;dock.classList.remove('chat-thread-open');el('.chat-peer b').textContent='Select a member';el('.chat-compose').hidden=true;el('.chat-older').hidden=true;history.innerHTML='<p class="chat-empty">Choose a member.</p>';list();};
  el('input').oninput=list;
  el('.chat-members').onclick=e=>{const b=e.target.closest('[data-peer]');if(b&&!sending)select(Number(b.dataset.peer));};
  el('.chat-older').onclick=async()=>{const p=peer,seq=sequence,b=el('.chat-older');if(!messages.length)return;b.disabled=true;try{const r=await api({action:'chatThread',search:tools.query.value,peer:p,before:messages[0].id});if(alive&&seq===sequence){messages=[...r.messages,...messages];more=r.more;showMessages(false,true);}}catch(e){errorText(el('.chat-error'),e);}finally{b.disabled=false;}};
  async function send(){
    const extras=tools.values(),body=text.value.trim()||extras.file?.name,p=peer,seq=sequence,b=el('.chat-compose button.primary');
    if(!body||!p||sending)return;
    sending=true;b.disabled=true;text.disabled=true;
    const clientId=retry?.peer===p&&retry.body===body&&retry.file===extras.file&&retry.reply===extras.reply?retry.id:crypto.randomUUID();retry={peer:p,body,id:clientId,...extras};
    try{await api({action:'chatSend',peer:p,body,clientId,...extras});if(alive&&peer===p){tools.reset(true);messages=[];text.value='';drafts.delete(p);retry=null;
      // Refresh preceding messages and the just-sent message from durable storage.
      if(loading){sequence++;}else await update(true);}}
    catch(e){if(alive&&seq===sequence){if(e.status===403&&peer<0){messages=[];history.innerHTML='';tools.reset(false);el('.chat-compose').hidden=true}errorText(el('.chat-error'),e)}}finally{sending=false;b.disabled=false;text.disabled=false;if(alive&&peer===p)text.focus();}
  }
  el('.chat-compose button.primary').onclick=send;text.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send();}};
  const timer=setInterval(()=>update(),3000);
  const visible=()=>{if(!document.hidden)update();};document.addEventListener('visibilitychange',visible);
  dock.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close();}});
  return {user:user.id,badge:setBadge,open,destroy(){alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',visible);dock.remove();drafts.clear();}};
}
