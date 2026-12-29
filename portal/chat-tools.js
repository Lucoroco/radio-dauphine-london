import {esc,short,time,icon} from './ui.js';
import {compressPhoto} from './photo.js';
const choices=['👍','❤️','😂','🔥','👏','✅',''];
const action=(a,t)=>'<button type="button" data-tool="'+a+'">'+esc(t)+'</button>';
export function bubble(m,u,group){
 const drive=/^https:\/\/(docs|drive)\.google\.com\/\S+$/i.test(m.body);
 return '<div class="chat-message '+(u.id===m.sender?'mine':'')+'" data-msg="'+m.id+'">'+
 '<button type="button" class="more-chat" aria-label="Message options" data-tool="options">•••</button>'+
 (group?'<b>'+esc(m.name)+'</b>':'')+(m.quote?'<blockquote>'+esc(m.quote.slice(0,120))+'</blockquote>':'')+
 (drive?'<a target="_blank" rel="noopener noreferrer" href="'+esc(m.body)+'">Open Google Drive ↗</a>':'<p>'+esc(m.body)+'</p>')+
 (m.filename?action('download','↓ '+m.filename):'')+'<small>'+short(m.sent_at)+' · '+time(m.sent_at)+
 (u.id===m.sender?(group?(m.readers?' · Seen by '+m.readers:' · Sent'):m.read_at?' · Read ✓✓':' · Sent ✓'):'')+
 (m.pinned?' · Pinned':'')+'</small>'+(m.reactions||[]).map(esc).join('')+'</div>';
}
export function attachTools(el,api,state,update,select){
 const history=el('.chat-history'),text=el('textarea'),header=el('.chat-peer'),compose=el('.chat-compose');
 header.insertAdjacentHTML('beforeend','<button class="glass" type="button" aria-label="Search conversation" hidden><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="M15 15L22 22"/></svg></button>');
 header.insertAdjacentHTML('afterend','<div class="thread-tools"><input hidden type="search" placeholder="Search conversation"><small></small></div>');
 compose.insertAdjacentHTML('beforebegin','<div class="chat-tools"><div class="context"></div><div class="tool-picker"></div></div>');
 compose.insertAdjacentHTML('afterbegin','<button class="attach" type="button" aria-label="Add attachment">+</button>');
 const picker=el('.tool-picker'),context=el('.context'),query=el('.thread-tools input'),feedback=el('.chat-error');
 let reply=null,file=null,lastTyping=0,target=null,debounce;
 const note=()=>{context.innerHTML=(reply?'Reply · '+esc(reply.body.slice(0,65)):'')+(file?' 📎 '+esc(file.name):'')+(reply||file?action('clear','×'):'')};
 function clear(){reply=file=null;picker.innerHTML='';note()}
 function reset(open){clear();query.value='';query.hidden=true;el('.glass').hidden=!open;el('.thread-tools small').textContent='';clearTimeout(debounce)}
 function respond(m){reply=m;picker.innerHTML='';note();text.focus()}
 function options(m){
  target=m;
  picker.innerHTML=action('copy','Copy')+action('reply','Reply')+action('forward','Forward')+action('pin',m.pinned?'Unpin':'Pin')+choices.map((e,i)=>action('emoji'+i,e||'Remove')).join('')+action('cancel','Close');
 }
 let start;
 history.addEventListener('touchstart',e=>{start=[e.touches[0].clientX,e.touches[0].clientY,e.target.closest('[data-msg]')]},{passive:true});
 history.addEventListener('touchend',e=>{const t=e.changedTouches[0];if(start?.[2]&&t.clientX-start[0]>56&&Math.abs(t.clientY-start[1])<30){const m=state().messages.find(x=>x.id===+start[2].dataset.msg);if(m)respond(m)}start=null},{passive:true});
 el('.glass').onclick=()=>{query.hidden=!query.hidden;if(query.hidden){query.value='';update('search')}else query.focus()};
 query.oninput=()=>{clearTimeout(debounce);debounce=setTimeout(()=>update('search'),300)};
 text.addEventListener('input',()=>{if(state().peer&&Date.now()-lastTyping>3000){lastTyping=Date.now();api({action:'chatTyping',peer:state().peer}).catch(()=>{})}});
 el('.attach').onclick=()=>{picker.innerHTML=['Camera','Photos','File'].map((l,i)=>'<label>'+l+'<input type="file" hidden '+(i===0?'accept="image/*" capture="environment"':i===1?'accept="image/*"':'')+'></label>').join('')+action('drive','Drive link')+action('cancel','Close')};
 picker.onchange=async e=>{
  const f=e.target.files?.[0],p=state().peer;if(!f)return;
  try{
   const image=f.type.startsWith('image/');
   if(!image&&f.size>2000000)throw Error('Files up to 2 MB. Share larger files using Drive.');
   const raw=image?await compressPhoto(f,{max:1600,limit:1000000}):await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f)});
   if(p!==state().peer)return;
   file={name:image?'Photo.jpg':f.name,data:raw.split(',')[1]};note();picker.innerHTML='';
  }catch(err){feedback.textContent=err.message}
 };
 el('.chat-conversation').addEventListener('click',async e=>{
  const a=e.target.closest('[data-tool]')?.dataset.tool;if(!a)return;
  const {peer,messages,members}=state(),m=messages.find(x=>x.id===Number(e.target.closest('[data-msg]')?.dataset.msg))||target;
  try{
   if(a==='clear')return clear();
   if(a==='options')return options(m);
   if(a==='reply')return respond(m);
   if(a==='forward'){picker.innerHTML='<small>Forward to</small>'+members.filter(p=>p.active&&p.id!==peer).map(p=>action('to'+p.id,p.name)).join('')+action('cancel','Close');return}
   if(a==='drive'){text.value='https://drive.google.com/';text.focus();text.select()}
   if(a==='copy')await navigator.clipboard.writeText(m.body);
   if(a==='pin')await api({action:'chatPin',id:m.id,peer,pin:!m.pinned});
   if(a.startsWith('emoji'))await api({action:'chatReact',peer,id:m.id,emoji:choices[+a.slice(5)]});
   if(a==='download'||a.startsWith('to')){
    const f=m.filename?await api({action:'chatFile',peer,id:m.id}):null;
    if(state().peer!==peer)return;
    if(a==='download'){
     const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(f.attachment),x=>x.charCodeAt(0))],{type:'application/octet-stream'}));
     const link=document.createElement('a');link.href=url;link.download=f.filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),20000);
    }else{
     select(Number(a.slice(2)));text.value=m.body;if(f)file={name:f.filename,data:f.attachment};note();text.focus();
    }
   }
   picker.innerHTML='';update();
  }catch(err){feedback.textContent=err.message}
 });
 return {clear,reset,query,values:()=>({reply:reply?.id,file}),feedback:t=>{el('.thread-tools small').textContent=[t.pin?'Pinned · '+t.pin.slice(0,90):'',t.typing?'Typing…':''].filter(Boolean).join(' · ')}};
}
