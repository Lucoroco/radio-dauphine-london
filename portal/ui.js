export const $=s=>document.querySelector(s);
export const esc=v=>String(v??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'})[c]);
const paths={
  dashboard:'M3 3h7v8H3z M14 3h7v5h-7z M3 15h7v6H3z M14 12h7v9h-7z',
  bookings:'M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4 M8 14h2 M14 14h2 M8 17h2',
  equipment:'M2 6h13v13H2z M15 10l7-4v13l-7-4z',
  appointments:'M21 11a9 9 0 0 1-13 8l-5 2 1-5a9 9 0 1 1 17-5M8 10h8M8 14h4',
  admin:'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 21v-2a7 5 0 1 1 14 0v2M17 4q6 4 0 8M19 15q3 1 3 6',
  requests:'M8 5H4v16h16V5h-4M8 3h8v4H8z M8 14l3 3 5-6',
  notifications:'M5 10a7 7 0 1 1 14 0q0 5 2 7H3q2-2 2-7M10 20q2 2 4 0',
  resources:'M4 3h11l5 5v13H4z M14 3v6h6M8 12h8M8 16h6',
  groups:'M3 5h7l2 3h9v12H3z', announcements:'M3 10h5l11-6v16l-11-6H3z M8 14l2 7',analytics:'M4 20V4m0 16h17M8 16v-5m5 5V7m5 9V3',
  settings:'M3 7h3m5 0h10M6 4h5v6H6zM3 17h10m5 0h3m-8-3h5v6h-5z',
  mic:'M8 6a4 4 0 0 1 8 0v6a4 4 0 1 1-8 0zM5 11a7 7 0 0 0 14 0M12 18v4M9 22h6',
  plus:'M5 12h14M12 5v14', arrow:'M4 12h16m-7-7 7 7-7 7',back:'M20 12H4m7-7-7 7 7 7',
  close:'M6 6l12 12M6 18 18 6', logout:'M10 3H4v18h6M9 12h12l-5-5m5 5-5 5',
  menu:'M3 6h18M3 12h18M3 18h18',lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
  mail:'M3 5h18v14H3z M3 5l9 8 9-8', check:'M4 12l5 5L20 6',
  download:'M4 17v4h16v-4M12 3v13l-5-5m5 5 5-5'
};
export const icon=k=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
// Preserve the original artwork: each concentric arc is isolated, not redrawn.
const logoRingClip=(id,outer,inner)=>`<clipPath id="rdl-logo-${id}"><path clip-rule="evenodd" d="M${147+outer} 130.5 A${outer} ${outer} 0 1 0 ${147-outer} 130.5 A${outer} ${outer} 0 1 0 ${147+outer} 130.5 Z M${147+inner} 130.5 A${inner} ${inner} 0 1 0 ${147-inner} 130.5 A${inner} ${inner} 0 1 0 ${147+inner} 130.5 Z"/></clipPath>`;
const logoRings=()=>['outer','middle','inner'].map(r=>`<g class="rdl-logo-orbit rdl-logo-${r}"><g clip-path="url(#rdl-logo-${r})"><use href="#rdl-logo-art" clip-path="url(#rdl-logo-symbol)"/></g></g>`).join('');
export const logo=`<a href="/" class="logo" aria-label="Radio Dauphine London home"><svg class="rdl-animated-logo" viewBox="0 0 534 280" width="534" height="280" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
<defs>
 <image id="rdl-logo-art" href="/assets/10171a2c5898.png" width="534" height="280"/>
 <clipPath id="rdl-logo-symbol"><rect width="232" height="280"/></clipPath>
 <clipPath id="rdl-logo-dot"><rect x="113" y="95" width="69" height="71"/></clipPath>
 <clipPath id="rdl-logo-wordmark"><rect x="232" width="302" height="280"/></clipPath>
 ${logoRingClip('outer',128,107)}${logoRingClip('middle',98,78)}${logoRingClip('inner',69,47)}
 <linearGradient id="rdl-logo-sharp" gradientUnits="userSpaceOnUse" x1="230" x2="246" y1="0" y2="0"><stop stop-color="white"/><stop offset="1" stop-color="black"/></linearGradient>
 <linearGradient id="rdl-logo-soft" gradientUnits="userSpaceOnUse" x1="230" x2="246" y1="0" y2="0"><stop stop-color="black"/><stop offset="1" stop-color="white"/></linearGradient>
 <mask id="rdl-logo-front-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="534" height="280"><rect width="534" height="280" fill="url(#rdl-logo-sharp)"/></mask>
 <mask id="rdl-logo-back-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="534" height="280"><rect width="534" height="280" fill="url(#rdl-logo-soft)"/></mask>
 <filter id="rdl-logo-defocus" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="4.8"/></filter>
</defs>
<g mask="url(#rdl-logo-front-mask)">${logoRings()}</g>
<g mask="url(#rdl-logo-back-mask)" opacity=".38"><g filter="url(#rdl-logo-defocus)">${logoRings()}</g></g>
<use href="#rdl-logo-art" clip-path="url(#rdl-logo-dot)"/>
<use href="#rdl-logo-art" clip-path="url(#rdl-logo-wordmark)"/>
</svg></a>`;
export const london=(date,opts)=>new Date(date).toLocaleString('en-GB',{...opts,timeZone:'Europe/London'});
export const day=d=>london(d,{year:'numeric',month:'2-digit',day:'2-digit'}).split('/').reverse().join('-');
export const time=d=>london(d,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const short=d=>london(d,{day:'numeric',month:'short',year:'numeric'});
export const today=()=>day(Date.now());
export const shift=(d,n)=>new Date(Date.parse(d+'T12:00Z')+n*86400000).toISOString().slice(0,10);
export const hh=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
export const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(-2));
export const when=r=>short(r.starts)+' · '+time(r.starts)+' - '+(day(r.ends)!==day(r.starts)?short(r.ends)+' · ':'')+time(r.ends);
export const button=(act,label,cls='',symbol='')=>`<button type="button" class="btn ${cls}" data-act="${esc(act)}">${symbol?icon(symbol):''}${esc(label)}</button>`;
export const solo=(act,title,symbol)=>`<button class="solo" type="button" data-act="${esc(act)}" aria-label="${esc(title)}" title="${esc(title)}">${icon(symbol)}</button>`;
export const field=(name,label,value='',type='text',extra='required')=>`<label>${esc(label)}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
export const area=(name,label,value='',extra='')=>`<label>${esc(label)}<textarea rows="3" name="${name}" ${extra}>${esc(value)}</textarea></label>`;
export const select=(name,label,opts,value)=>`<label>${esc(label)}<select required name="${name}">${opts.map(v=>{
 const [key,title]=Array.isArray(v)?v:[v,v];
 return `<option value="${esc(key)}" ${String(value)===String(key)?'selected':''}>${esc(title)}</option>`
}).join('')}</select></label>`;
export const check=(name,title,active=false,value='on')=>`<label class="check"><input type="checkbox" name="${name}" value="${esc(value)}" ${active?'checked':''}>${esc(title)}</label>`;
export const submit=(text,action='')=>`<button type="submit" class="btn primary" value="${esc(action)}">${esc(text)}</button>`;
export const form=(action,body,end)=>`<form data-action="${esc(action)}">${body}<div class="error" role="alert"></div><div class="actions">${end}</div></form>`;
export const modal=(title,body)=>{
 const dialog=$('dialog');
 delete dialog.dataset.onboarding;
 dialog.innerHTML=`<div class="row"><h2 id="modal-title">${esc(title)}</h2>${solo('close','Close','close')}</div>${body}`;
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;
};
export const status=s=>`<span class="tag ${esc(s.split(' ')[0])}">${esc(s)}</span>`;
let timer;
export function flash(message){
 $('#toast').textContent=message;
 clearTimeout(timer);
 timer=setTimeout(()=>$('#toast').textContent='',3500);
}
export const empty=msg=>`<p class="empty">${esc(msg)}</p>`;
export const title=(name,action='')=>`<div class="row heading"><h1>${esc(name)}</h1><div class="actions">${action}</div></div>`;
export const role=p=>p.position||p.roles.join(' · ')||'RDL member';
export const initials=p=>p.name.split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase();
export const avatar=p=>`<span class="avatar">${p.profile_photo?'<img alt="" src="'+esc(p.profile_photo)+'">':esc(initials(p))}</span>`;
export const person=p=>`<span class="person">${avatar(p)}<span><b>${esc(p.name)}</b><small>${esc(role(p))}</small></span></span>`;

export function requestReceipt(kind,updated=false){
 const subject=kind==='Studio'?'studio booking':kind==='Street Interview'?'street interview':'appointment';
 modal(updated?'Request updated':'Request sent',`<div class="request-receipt" role="status">
 <svg class="receipt-check" viewBox="0 0 84 84" width="84" height="84" aria-hidden="true"><circle cx="42" cy="42" r="39" fill="#e1f6e8" stroke="#199557" stroke-width="2"/><path d="M25 42l11 11 23-25" fill="none" stroke="#14864a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/></svg>
 <h3>${updated?'Your request has been updated.':'Your request has been sent successfully!'}</h3>
 <p>Your ${subject} request is awaiting review. We'll get back to you soon.</p>
 <span class="tag Pending">Pending approval</span>
 <div class="actions">${button('close','Done','primary')}</div></div>`);
}

// Separate top-layer confirmation, preserving any open form and its values.
export function askConfirm(message){
 return new Promise(resolve=>{
  const box=document.createElement('dialog');box.className='rdl-confirm';box.setAttribute('aria-label','Confirm action');
  box.innerHTML='<h2>Confirm action</h2><p>'+esc(message)+'</p><div class="actions"><button type="button" class="btn" data-answer="no">Go back</button><button type="button" class="btn primary" data-answer="yes">Confirm</button></div>';
  document.body.append(box);
  let accepted=false;
  box.addEventListener('click',e=>{const a=e.target.closest('[data-answer]');if(a){accepted=a.dataset.answer==='yes';box.close();}});
  box.addEventListener('close',()=>{box.remove();resolve(accepted);},{once:true});box.showModal();
 });
}
