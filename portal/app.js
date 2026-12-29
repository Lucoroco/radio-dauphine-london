import {extra,animate,clocks,greet,home} from './hub.js';
import {configureAudit} from './audit.js';
import {liveBanner,reportForm,reportPhoto,analyticsScope,resetStudioAnalytics,historySection,toggleFilter,clearFilter,loadHistory} from './studio.js';
import {mountChat,removeChat,scanner,stopScanner,showLabels,showIssues,scanButton} from './operations.js';
import {configurePush,activatePush,clearPushPrompt,logoutPush} from './push-client.js';
import {$,esc,icon,logo,button,solo,field,area,submit,form,modal,status,empty,title,person,avatar,role,flash,askConfirm,requestReceipt,short,time,day,today,shift,hh,london} from './ui.js';
import {rows,open,review,can,canRequest,findSlot,bookingAdvance,calendar,inventory,item,requestForm,participant,updateFields,list,filterRequests,detail,propose} from './requests.js';
import {profileWizard,profileAction,photoChange,passwordForm,accountModal} from './profile.js';
import {pendingReview,upcoming,groupsView,announcementsView,analytics,calendarEvent} from './workspace.js';
import {directory,profile,editMember,manage,notifications,resources,settings,filterMembers} from './admin.js';

const offered=new Set();
const root=$('#app'),dialog=$('dialog');
const demo=location.pathname==='/portal/preview.html';
const query=new URLSearchParams(location.search);
// Use the same explicit motion preference as the public site, while respecting the OS by default.
try{
 if(query.get('animations')==='on')localStorage.setItem('rdl-animations','on');
 if(query.get('animations')==='auto')localStorage.removeItem('rdl-animations');
 if(localStorage.getItem('rdl-animations')==='on')document.documentElement.dataset.rdlLogoMotion='full';
}catch{if(query.get('animations')==='on')document.documentElement.dataset.rdlLogoMotion='full';}
const notificationRoutes=new Set(['/dashboard','/dashboard?chat=1','/requests','/appointments','/equipment','/bookings','/notifications','/announcements']);
const afterLogin=notificationRoutes.has(location.pathname+location.search)?location.pathname+location.search:'/dashboard';
const demoRole=query.get('view')==='member'?'member':'president';
const navPath=k=>demo?'/portal/preview.html?section='+encodeURIComponent(k)+'&view='+demoRole:'/'+k;
let D,page=location.pathname.slice(1),date=today(),daily=matchMedia('(max-width:760px)').matches;
if(demo) {
  page=query.get('section')||'dashboard';
  date=shift(today(),1);
  document.body.classList.add('sample');
}
let key=demo?null:new URLSearchParams(location.hash.slice(1)).get('invite');
if(key)history.replaceState(null,'','/login');
const byId=(a,id)=>a.find(p=>p.id===Number(id));
const head=(side='')=>`<header>${logo}<span class="brand">Members Portal</span><div class="push"></div>${side}</header>`;
const routes={dashboard:'Overview',bookings:'Studio bookings',equipment:'Equipment',appointments:'Appointments',requests:'Requests',notifications:'Notifications',resources:'Resources',admin:'Members',settings:'Settings',groups:'My team & show',announcements:'Announcements',analytics:'Analytics'};
const link=(k,name=routes[k])=>`<a href="${navPath(k)}" ${k===page?'aria-current="page"':''}>${icon(k)}${name}</a>`;
const wave=()=>`<svg class="wave" aria-hidden="true" viewBox="0 0 360 180" fill="none">${[31,53,75,97,119,141,163].map(r=>`<circle cx="211" cy="90" r="${r}" stroke="currentColor" stroke-width="1.5"/>`).join('')}<circle cx="211" cy="90" r="52" fill="#ffffff"/><g stroke="#183ddd" stroke-linecap="round" stroke-width="6">${[15,32,55,26,40,18,8].map((h,i)=>`<path d="M${178+i*11} ${90-h/2}v${h}"/>`).join('')}</g></svg>`;
function login(issue='',sessionExpired=false){
 clearPushPrompt();removeChat();stopScanner();
 ++serial;lastRefresh=0;scrollPositions.clear();D=null;dialog.close();dialog.innerHTML='';delete dialog.dataset.onboarding;
 const activation=!!key;
 root.innerHTML=head('<a class="exit" href="/">Back to RDL '+icon('arrow')+'</a>')+`<main class="auth">
 <div class="intro">${wave()}<span class="overline">Radio Dauphine London</span><h1>Members Portal</h1><p>Book the studio, request equipment and follow your sessions.</p></div>
 <div class="credentials"><span class="disc">${icon('lock')}</span><h2>${activation?'Set your password':'Member login'}</h2>
 ${sessionExpired?'<p role="status">Your session has ended. Please sign in again.</p>':''}
 ${issue?`<p role="alert">${esc(issue)}</p>`:form(activation?'activate':'login',
 (activation?'<p>Use at least 12 characters. Your link works once.</p>':field('email','Email address','','email','required autocomplete="username"'))+
 field('password',activation?'New password':'Password','','password','required minlength="12" maxlength="256" autocomplete="'+(activation?'new':'current')+'-password"')+
 (activation?field('repeat','Confirm password','','password','required autocomplete="new-password"'):''),
 submit(activation?'Save password':'Sign in'))}
 ${activation?'':button('forgot','Forgot password?')}<small>Need access? Contact the RDL president.</small></div></main>`;
 if(!demo)configurePush(null,null,()=>!D).catch(()=>{});
}
const tile=(k,copy,t)=>`<a class="tile" href="${navPath(k)}"><span class="disc">${icon(k)}</span><div><h3>${t||routes[k]}</h3><small>${copy}</small></div>${icon('arrow')}</a>`;
function dashboard(snapshot=D){return dashboardBody(snapshot)}
function dashboardBody(D){
 const u=D.user,p=u.president,rs=D.requests;
 const future=upcoming(rs.filter(r=>r.kind!=='Block')),pending=rs.filter(r=>r.kind!=='Block'&&open(r));
 const actionItems=p?pending.filter(r=>pendingReview(u,r)):pending.filter(r=>r.owner===u.id||r.host===u.id);
 const ownNext=future.find(r=>r.owner===u.id||r.host===u.id||D.episodes?.some(e=>e.id===r.id&&e.attending));
 const excluded=new Set((D.excluded_members||[]).map(x=>x.id)),included=r=>!excluded.has(r.owner)&&!excluded.has(r.host);
 const stats=[['requests',actionItems.filter(included).length,p?'Awaiting your review':'Pending requests'],['bookings',future.filter(r=>r.kind==='Studio'&&included(r)).length,'Upcoming recordings'],['appointments',future.filter(r=>r.kind==='Appointment'&&included(r)).length,'Appointments']];
 if(p)stats.unshift(['admin',D.members.length,'Registered members']);
 const note=D.settings.announcement;
 const shortcuts=(!demo?scanButton()+button('openMessages','Messages','','mail'):'')+
 button('new:Appointment','Request appointment','','appointments')+
 (p?button('announce','Publish announcement','','mail')+button('new:Block','Block studio','','lock')+button('item','Add equipment','','plus'):button('new:Street Interview','Request street interviews','','mic'));
 return `<div class="kicker"><i></i>${p?'President dashboard':'Member dashboard'}</div>
 ${title(greet()+', '+u.name.split(' ')[0]+'.',p?button('member','Add member','','plus'):'')}
 <p class="workspace-subtitle">${esc([role(u),...u.shows,...u.teams].filter(Boolean).join(' · '))}</p>
 ${note?`<p class="notice pre">${esc(note)}</p>`:''}
 <div class="stats ${p?'four':''}">${stats.map(([k,n,t])=>`<a href="${navPath(k)}"><strong>${n}</strong>${t}</a>`).join('')}</div>
 ${p?`<section class="attention"><div class="row"><h2>Command centre</h2><a href="${navPath('requests')}">View requests</a></div>${rows(actionItems.slice(0,5),'No requests awaiting your review.')}</section>`:ownNext?`<section class="next-session"><div class="row"><h2>My next session</h2>${status('Confirmed')}</div>${rows([ownNext])}${Date.parse(ownNext.starts)>Date.now()?'<small>Starts in <b data-countdown="'+ownNext.starts+'"></b></small>':''}</section>`:''}
 ${home(D,future,ownNext)}
 <div class="feature"><div><span class="overline">${esc(D.settings.studio)}</span><h2>Studio bookings</h2><a href="${navPath('bookings')}" class="btn">View calendar ${icon('arrow')}</a></div>${wave()}</div>
 <div class="quick-actions"><h2>Quick actions</h2><div class="actions">${shortcuts}</div></div>
 <div class="grid tiles">${tile('equipment','Check availability and loans')+tile('appointments','Meet the Executive Board')+(p?tile('admin','Manage logins and permissions','Members'):tile('groups','Your shows and divisions'))+tile('resources','Shared documents and guidelines')}</div>
 <div class="split"><section><div class="row"><h2>${p?'Recent requests':'My requests'}</h2><a href="${navPath('requests')}">View all</a></div>${rows((p?rs.filter(r=>r.kind!=='Block').slice().sort((a,b)=>Date.parse(b.created_at||b.starts)-Date.parse(a.created_at||a.starts)):actionItems).slice(0,4),'No requests yet.')}</section>
 <section><h2>Upcoming sessions</h2>${rows(future.filter(r=>day(r.starts)!==today()&&(p||r!==ownNext)).slice(0,4),'No other confirmed sessions.')}</section></div>
 ${D.notifications.length?`<section><div class="row"><h2>Recent activity</h2><a href="${navPath('notifications')}">View notifications</a></div>${D.notifications.slice(0,3).map(n=>`<button class="entry" data-act="notice:${n.id}"><span class="disc">${icon('notifications')}</span><span class="stretch"><b>${esc(n.message)}</b><small>${short(n.created_at)} · ${time(n.created_at)}</small></span>${!n.seen?status('New'):''}</button>`).join('')}</section>`:''}`;
}
function render(navigation=false,keepMain=false){
 const u=D.user;
 if(u.must_change_password){
   removeChat();stopScanner();
   root.innerHTML=head()+`<main class="auth"><div class="credentials"><h2>Choose your new password</h2><p>Your temporary password must be changed before accessing your dashboard.</p>${passwordForm(false)}${button('logout','Sign out')}</div></main>`;
   return;
 }
 const views={dashboard,bookings:()=>calendar(D,date,daily),equipment:()=>inventory(D),appointments:()=>list(D,'Appointment'),requests:()=>list(D),notifications:()=>notifications(D),resources:()=>resources(D),groups:()=>groupsView(D),announcements:()=>announcementsView(D)};
 if(u.president)Object.assign(views,{admin:()=>directory(D),settings:()=>settings(D),analytics:()=>{resetStudioAnalytics(D);return analytics(analyticsScope(D))+(!demo?historySection(D):'');}});
 if(!Object.hasOwn(views,page)){
   page='dashboard';history.replaceState(null,'',navPath('dashboard'));
 }
 document.title=routes[page]+' | RDL Members Portal';
 const unread=D.notifications.filter(n=>!n.seen).length;
 const sampleBanner=demo?`<div class="sample-banner"><div><b>Interactive preview</b><small>Fictional data · no changes saved</small><a class="sample-login" href="/login">Sign in to the real portal</a></div><div class="sample-switch"><a href="/portal/preview.html?section=dashboard&view=president" ${demoRole==='president'?'aria-current="true"':''}>President</a><a href="/portal/preview.html?section=dashboard&view=member" ${demoRole==='member'?'aria-current="true"':''}>Member</a></div></div>`:'';
 const nav=['dashboard','bookings','equipment','appointments','requests','notifications','announcements','resources','groups','admin','analytics','settings'].filter(k=>Object.hasOwn(views,k)).map(k=>(k==='notifications'?'<small>Community</small>':k==='admin'?'<small>Administration</small>':'')+link(k)).join('');
 const bottom=`<nav class="mobile-nav" aria-label="Quick navigation">${['dashboard','bookings','requests','notifications'].map((k,i)=>`<a href="${navPath(k)}" ${page===k?'aria-current="page"':''}>${icon(k)}<span>${['Home','Calendar','Requests','Alerts'][i]}</span></a>`).join('')}${!demo?'<button data-act="openMessages">'+icon('mail')+'<span>Inbox</span></button>':''}<button data-act="menu" aria-label="More navigation">${icon('menu')}<span>More</span></button></nav>`;
 const bell=icon('notifications')+(unread?'<i></i>':'');
 const userContent=person(u);
 let workspace=$('.workspace');
 // Keep the header and sidebar mounted while moving between portal sections.
 if(!workspace||workspace.dataset.owner!==String(u.id)||workspace.dataset.admin!==String(!!u.president)){
   root.innerHTML=sampleBanner+head(`<a class="bell solo" href="${navPath('notifications')}" aria-label="Notifications, ${unread} unread">${bell}</a>
   <button class="bare profile" data-act="me" aria-label="My profile and account settings" title="My profile and account settings">${userContent}</button><button type="button" class="solo compact" data-act="menu" aria-label="Toggle navigation" aria-expanded="false">${icon('menu')}</button>`)+
   `<div id="sync-state" class="sync-state" role="status" hidden>Connection interrupted. Showing last available data. Reconnecting…</div><div class="workspace"><aside><nav aria-label="Portal"><small>Workspace</small>${nav}</nav>
   <a href="/">${icon('back')} Public site</a><button type="button" data-act="logout">${icon('logout')} Sign out</button></aside><main tabindex="-1"></main></div>`+bottom;
   workspace=$('.workspace');workspace.dataset.owner=String(u.id);workspace.dataset.admin=String(!!u.president);
 }else{
   const badge=$('.bell'),account=$('.profile');
   if(badge.innerHTML!==bell)badge.innerHTML=bell;
   badge.setAttribute('aria-label','Notifications, '+unread+' unread');
   if(account.innerHTML!==userContent)account.innerHTML=userContent;
   root.querySelectorAll('nav a').forEach(a=>{
     if(a.getAttribute('href')===navPath(page))a.setAttribute('aria-current','page');
     else a.removeAttribute('aria-current');
   });
 }
 if(!demo){const openChat=query.has('chat');mountChat(api,u,D.unread_messages,openChat);if(openChat)query.delete('chat');}
 const main=workspace.querySelector('main');
 if(!keepMain){
   const content=views[page]();
   if(main.innerHTML!==content||navigation)main.innerHTML=content;
 }
 animate(main,navigation||!main.dataset.counted);main.dataset.counted="1";clocks();
 if(!demo){liveBanner(D);if(page==='analytics')loadHistory(D,api,navigation).catch(()=>{});}
 if(!demo)configurePush(api,u,()=>D?.user.id===u.id&&!D.user.must_change_password).catch(()=>{});


}
async function api(data){
 if(demo) {
   if(data)throw Error('Preview only. This action is available after account activation.');
   return D;
 }
 if(data&&D&&!['login','activate'].includes(data.action))data={...data,actor:D.user.id};
 const slow=(!D||busy)&&!document.querySelector('.slow-rdl')?setTimeout(showSlow,550):null;
 // Bound dashboard reads so a broken connection never leaves retry hanging.
 // Mutations retain their existing handling to avoid ambiguous duplicate submissions.
 const controller=data?null:new AbortController();
 const timeout=controller?setTimeout(()=>controller.abort(),15000):null;
 let res;try{res=await fetch('/api/portal',data?{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store',signal:controller.signal});
 if(!res.headers.get('content-type')?.includes('application/json'))throw Error('The portal is temporarily unavailable.');
 var body=await res.json();}catch(e){if(controller?.signal.aborted)throw Object.assign(Error('The connection timed out. Please try again.'),{status:408});throw e;}
 finally{if(timeout)clearTimeout(timeout);if(slow){clearTimeout(slow);document.querySelector('.slow-rdl')?.remove()}}
 if(!res.ok){
   if(res.status===401&&data&&D)login('',true);
   if(res.status===409&&body.error==='Your signed-in account changed. Refresh and try again.'){await refresh();}
   throw Object.assign(Error(body.error),{status:res.status});
 }
 return body;
}
let serial=0,lastRefresh=0,inflight=null;
const scrollPositions=new Map();
const desktopLayout=matchMedia('(min-width:981px)');
// Desktop scroll belongs to the content pane; mobile retains normal page scrolling.
const contentScroll=()=>desktopLayout.matches&&$('.workspace main')?$('.workspace main').scrollTop:window.scrollY;
function scrollContent(top){
 const main=$('.workspace main');
 if(desktopLayout.matches&&main)main.scrollTo({top,behavior:'instant'});
 else window.scrollTo({top,behavior:'instant'});
}
if('scrollRestoration' in history)history.scrollRestoration='manual';
function syncState(stale){const el=$('#sync-state');if(el)el.hidden=!stale;}
const FRESH_MS=10000;
function refresh(auto=false,force=false){
 // All views share the same authenticated snapshot. Coalesce background refreshes.
 if(auto){
   if(inflight)return inflight;
   if(!force&&Date.now()-lastRefresh<FRESH_MS)return Promise.resolve();
 }
 const attempt=++serial;
 const work=(async()=>{
   let current;
   try{current=await api();}
   catch(e){
     if(attempt!==serial)return;
     if(e.status===401&&D){login('',true);return;}
     if(D)syncState(true);
     throw e;
   }
   if(attempt!==serial)return;
   const changed=D&&current.user.id!==D.user.id;
   const accessChanged=D&&JSON.stringify([current.user.president,current.user.roles,current.user.permissions,current.user.must_change_password])!==JSON.stringify([D.user.president,D.user.roles,D.user.permissions,D.user.must_change_password]);
   if(changed||accessChanged){
     clearPushPrompt();
     dialog.close();dialog.innerHTML='';delete dialog.dataset.onboarding;D=current;lastRefresh=Date.now();
     if(changed){scrollPositions.clear();page='dashboard';history.replaceState(null,'','/dashboard');}
     render();
     if(changed)flash('Signed-in account changed in another tab. Open a separate browser profile to use two accounts.');
     return;
   }
   if(auto&&(dialog.open||!D||busy))return;
   lastRefresh=Date.now();syncState(false);
   if(auto&&JSON.stringify(current)===JSON.stringify(D))return;
   // Preserve the administrator's filters while refreshing in the background.
   const directoryFilters=auto&&page==='admin'&&$('#directory')?['q','role','access'].map(k=>[k,$('[name='+k+']').value]):null;
   const requestFilters=auto&&['requests','appointments'].includes(page)&&$('#requests')?['scope','state','kindFilter','search'].filter(k=>$('[name='+k+']')).map(k=>[k,$('[name='+k+']').value]):null;
   const prev=$('.scroll')?.scrollTop;
   D=current;render(false,!!directoryFilters);
   if(directoryFilters&&$('#directory')){
     directoryFilters.forEach(([k,v])=>{$('[name='+k+']').value=v;});filterMembers(D);
   }
   if(requestFilters&&$('#requests')){
     requestFilters.forEach(([k,v])=>{const el=$('[name='+k+']');if(el&&(!el.options||[...el.options].some(o=>o.value===v)))el.value=v;});
     filterRequests(D,page==='appointments'?'Appointment':null);
   }
   if(!auto&&!D.user.must_change_password&&D.user.profile_completed===false&&!dialog.open)profileWizard(D.user,true);
   offerCalendar();
   if($('.scroll')){
     const currentSlot=$('.daily .Available:not(.tag)');
     if(prev!==undefined)$('.scroll').scrollTop=prev;
     else if(currentSlot)$('.scroll').scrollTop=Math.max(0,currentSlot.offsetTop-88);
   }
 })();
 inflight=work;
 const clear=()=>{if(inflight===work)inflight=null;};
 work.then(clear,clear);
 return work;
}
function routeOf(url){
 if(url.origin!==location.origin||url.hash)return null;
 if(demo){
   if(url.pathname!=='/portal/preview.html'||url.searchParams.get('view')!==demoRole)return null;
   const k=url.searchParams.get('section')||'dashboard';return Object.hasOwn(routes,k)?k:null;
 }
 if(url.search)return null;
 const k=url.pathname.slice(1);return Object.hasOwn(routes,k)?k:null;
}
function allowedRoute(k){return !['admin','settings','analytics'].includes(k)||D.user.president;}
function closeMenu(){
 $('aside')?.classList.remove('expanded');
 const toggle=$('header [data-act=menu]');
 if(toggle&&toggle.getAttribute('aria-expanded')==='true'){toggle.setAttribute('aria-expanded','false');toggle.innerHTML=icon('menu');}
}
function backgroundRefresh(){
 if(!demo&&D&&!busy&&!dialog.open&&!document.hidden)refresh(true).catch(()=>syncState(true));
}
function navigate(k,{historyEntry=true}={}){
 if(!D||D.user.must_change_password||!allowedRoute(k))return false;
 if(busy||dialog.open)return false;
 closeMenu();
 if(k!==page){
   scrollPositions.set(page,contentScroll());
   page=k;
   if(historyEntry)history[history.state?.portalMenu?'replaceState':'pushState'](null,'',navPath(k));
   render(true);
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches)$('.workspace main').animate([{opacity:.76,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:150,easing:'ease-out'});
   scrollContent(historyEntry?0:(scrollPositions.get(page)||0));
   const main=$('.workspace main');
   main.focus({preventScroll:true});
   const slot=$('.daily .Available:not(.tag)');
   if(slot&&$('.scroll'))$('.scroll').scrollTop=Math.max(0,slot.offsetTop-88);
 }
 if(historyEntry&&history.state?.portalMenu)history.back();
 if(!demo&&historyEntry&&['dashboard','bookings','notifications','admin','requests','appointments'].includes(k))refresh(true,true).catch(()=>syncState(true));else backgroundRefresh();
 return true;
}
document.addEventListener('click',e=>{
 const a=e.target.closest('a[href]');
 if(!a||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||a.hasAttribute('download')||a.target&&a.target!=='_self'||!D||D.user.must_change_password)return;
 const k=routeOf(new URL(a.href));
 if(!k)return;
 e.preventDefault();
 if(allowedRoute(k))navigate(k);
});
// The initial snapshot already preloads every section. Only revalidate it on
// navigation intent when stale; no speculative API traffic on fresh data.
for(const type of ['pointerover','focusin'])document.addEventListener(type,e=>{
 const a=e.target.closest('a[href]');
 if(a&&D&&!D.user.must_change_password&&routeOf(new URL(a.href)))backgroundRefresh();
});
window.addEventListener('popstate',()=>{
 if(!D)return;
 if($('.chat-panel:not([hidden])')){$('.chat-close').click();if(location.pathname===navPath(page))return;}
 if($('aside.expanded')){closeMenu();return;}
 if(history.state?.portalMenu){$('aside').classList.add('expanded');const toggle=$('header [data-act=menu]');if(toggle){toggle.setAttribute('aria-expanded','true');toggle.innerHTML=icon('close');}return;}
 const k=routeOf(new URL(location.href));
 if(k&&allowedRoute(k)){
   if(dialog.open&&!busy&&dialog.dataset.onboarding!=='true'){dialog.close();dialog.innerHTML='';}
   if(!navigate(k,{historyEntry:false}))history.replaceState(null,'',navPath(page));
 }else location.reload();
});

function error(e){
 const target=$(dialog.open?'dialog .error':'#app .error');
 if(target){target.textContent=e.message;target.scrollIntoView({block:'nearest'});}
 else if(dialog.open){
  const msg=document.createElement('p');msg.className='error';msg.textContent=e.message;dialog.prepend(msg);dialog.scrollTop=0;
 }else flash(e.message);
}
async function save(data){
 const actor=D?.user.id;
 ++serial;
 const result=await api(data);
 if(data.action==='forgot'){modal('Check your inbox','<p>If this email belongs to an active member, a reset link will be sent. It expires in 30 minutes.</p>'+button('close','Done'));return;}
 if(data.action==='signout'){await logoutPush();location.replace('/members');return;}
 if(['login','activate'].includes(data.action)){key=null;location.replace(afterLogin);return;}
 dialog.close();dialog.innerHTML='';delete dialog.dataset.onboarding;
 if(data.action==='request'&&['Studio','Appointment','Street Interview'].includes(result.kind)&&result.status==='Pending'){
  requestReceipt(result.kind,!!data.id);
  // A committed request is successful even if the following refresh fails.
  // Refresh independently; never reopen the submitted form or imply it failed.
  refresh().catch(()=>{});
  return;
 }
 await refresh();
 if(actor!==undefined&&D?.user.id!==actor)return;
 if(['driveLink','prep'].includes(data.action)){await extra('episode',data.id,null,D,api,refresh);return}
 if(result.link){
  const reset=result.reset===true;
  const subject=reset?'Reset your RDL password':'Activate your RDL dashboard';
  const body=(reset?'A password reset has been requested for your Radio Dauphine London account.':'Welcome to the Radio Dauphine London Members Portal!')+'\n\nChoose your password using this private link (valid for 24 hours):\n'+result.link+'\n\nRadio Dauphine London';
  modal(reset?'Password reset email':'Dashboard invitation email',form('sendInvite:'+result.id,
    `<p>Review and edit your email before sending. The private link expires in 24 hours and works once.</p>${field('recipient','To',result.recipient,'email','readonly')}${field('subject','Subject',subject,'text','required maxlength="140"')}${area('text','Message',body,'required maxlength="5000" rows="8"')}${field('invite','Private link',result.link,'text','readonly')}<small>${D.integrations.mail?'Send directly from this dashboard via RDL email.':'Direct sending is awaiting the RDL email connection. Your draft will stay here if sending fails.'}</small>`,
    submit('Send email')+button('copyEmail','Copy email','','mail')+button('copy','Copy link'))+'<small id="copied" aria-live="polite"></small>');
 }else if(['saveMember','disable','setTemporaryPassword'].includes(data.action)){
  page='admin';history.replaceState(null,'','/admin');render();profile(D,byId(D.members,result.id));
 }else if(result.message)flash(result.message,true);
}
function payload(f,submitter){
 const fd=new FormData(f);
 const [action,arg,id]=f.dataset.action.split(':');
 const data={...Object.fromEntries(fd),action};
 if(['setTemporaryPassword','changePassword'].includes(action)){if(data.password!==data.repeat)throw Error('The passwords do not match.');delete data.repeat;}
 if(action==='activate'){
  if(data.password!==data.repeat)throw Error('The passwords do not match.');
  data.key=key;delete data.repeat;
 }
 if(action==='saveMember'){
   data.prepareInvite=submitter?.value==='invite';
   for(const k of ['roles','permissions'])data[k]=fd.getAll(k);
   for(const k of ['shows','teams'])data[k]=data[k].split('/').map(s=>s.trim()).filter(Boolean);
 }
 if(action==='request'){
  data.kind=arg;
  data.participants=Array.from(f.querySelectorAll('.participant'),el=>{
    const value=k=>el.querySelector('[name="'+k+'"]').value;
    return {first:value('first'),last:value('last'),email:value('contact'),external:el.querySelector('input[type=checkbox]').checked};
  });
  for(const k of ['first','last','contact','external'])delete data[k];
  if(arg==='Studio'&&!data.participants.length)throw Error('Add at least one participant.');
 }
 if(action==='decide')data.status=submitter?.value;
 if(action==='wait'){data.starts=new Date(Number(arg)).toISOString();data.remove=id==='remove';}
 else if(action==='request'?id:arg)data.id=Number(action==='request'?id:arg);
 if(['request','decide'].includes(action)&&data.id)data.revision=byId(D.requests,data.id).revision;
 return data;
}
document.addEventListener('click',e=>{const a=e.target.closest('a[href="/"]');if(a)try{sessionStorage.setItem('rdl-return-from-portal','1');}catch{}},true);
document.addEventListener('invalid',e=>{e.preventDefault();const f=e.target.form;const out=f?.querySelector('.error');if(out){out.textContent=e.target.validationMessage;out.scrollIntoView({block:'nearest'});}else flash(e.target.validationMessage);},true);
let busy=false,pulsing=false;
setInterval(async()=>{
 const n=dialog.querySelector('#presence[data-session]');
 if(!n?.dataset.session||demo||document.hidden||!dialog.open||busy||pulsing)return;
 pulsing=true;
 try{
  const result=await api({action:'studioPulse',id:Number(n.dataset.session)});
  if(!n.isConnected||!dialog.open||busy)return;
  if(result.status!=='Confirmed'||Date.parse(result.ends)<=Date.now()){
   n.dataset.session='';dialog.close();await refresh();flash('Studio session ended.');return;
  }
  n.innerHTML=(result.present||[]).map(p=>'<p>'+esc(p.name)+' · '+(p.left?'Checked out':'In studio')+'</p>').join('')||'<p>Waiting for check-ins</p>';
 }catch{if(n.isConnected)n.textContent='Attendance unavailable. Reconnecting…'}
 finally{pulsing=false}
},12000);
document.addEventListener('submit',async e=>{
 e.preventDefault();
 if(busy)return;
 if(e.target.dataset.bookingStep!==undefined&&e.target.dataset.bookingStep!=='3'){bookingAdvance(D);return;}
 const label=e.submitter?.textContent;
 try{
  let data=payload(e.target,e.submitter);
  if(data.action==='prep')data.list=[0,1,2].map(i=>!!data['prep'+i]);
  if(data.action==='bulk'){
    const ids=new FormData(e.target).getAll('ids').map(Number);
    if(!ids.length)throw Error('Choose at least one member.');
    const [field,...bits]=data.assignment.split(':'),value=bits.join(':');
    if(!await askConfirm((field==='invite'?'Send invitations to eligible accounts':field==='notify'?'Send notification: '+data.notice:data.mode+' '+value)+' · '+ids.length+' selected?'))return;
    if(field==='invite'){
      busy=true;let sent=0;
      for(const p of D.members.filter(p=>ids.includes(p.id)&&p.status==='Directory'&&p.email&&p.roles.length)){
        try{await api({action:'batchInvite',id:p.id});sent++}catch{}
      }
      dialog.close();await refresh();modal('Invitation results','<p>'+sent+' accepted for delivery · '+(ids.length-sent)+' skipped or failed. Check individual accounts before retrying.</p>');return;
    }
    data={action:'bulk',field,value,ids,remove:data.mode==='Remove',notice:data.notice};
  }
  if(data.action==='studioReport'){busy=true;e.submitter.disabled=true;data.photo=reportPhoto(e.target);}
  if(data.status==='Cancelled'&&!await askConfirm('Cancel this request and release its reservation?'))return;
  busy=true;e.submitter.disabled=true;
  if(data.action==='request'){e.submitter.textContent='Sending…';e.target.setAttribute('aria-busy','true');}
  await save(data);
 }catch(e){error(e)}finally{busy=false;if(e.submitter){e.submitter.disabled=false;e.submitter.textContent=label;}e.target.removeAttribute('aria-busy');}
});
document.addEventListener('click',async e=>{
 const target=e.target.closest('[data-act]');
 if(!target||target.disabled||busy)return;
 const [act,arg,val]=target.dataset.act.split(':');
 try{
  if(['hub','mode','asMember','episode','advance','forgot','ideas','ideaDone','batch'].includes(act)){
   busy=true;try{await extra(act,arg,val,D,api,async()=>{await refresh();return D},dashboard)}finally{busy=false}return;
  }
  if(act==='close'){if(dialog.dataset.onboarding==='true'){busy=true;try{await profileAction('profileWizardSkipAll',save)}finally{busy=false}return;}dialog.close();dialog.innerHTML='';if(!demo&&page==='admin')await refresh(true,true);return;}
  if(act==='logout'){if(demo){location.assign('/members');return;} await save({action:'signout'});return;}
  if(act==='menu'){
    const expanded=$('aside').classList.toggle('expanded');
    if(expanded&&!history.state?.portalMenu)history.pushState({portalMenu:true},'',location.href);
    else if(!expanded&&history.state?.portalMenu)history.back();
    const toggle=$('header [data-act=menu]');toggle.setAttribute('aria-expanded',expanded);toggle.innerHTML=icon(expanded?'close':'menu');return;
  }
  if(act==='studioCheckin'||act==='studioCheckout'){
    const r=D.live_sessions?.find(r=>r.id===Number(arg));if(!r)return;
    if(act==='studioCheckout'&&r.owner===D.user.id&&!await askConfirm('Check out and close the studio session for everyone? Any unused time will be released.'))return;
    busy=true;target.disabled=true;try{await save({action:act,id:r.id});}finally{busy=false;target.disabled=false;}return;
  }
  if(act==='studioReport')return reportForm(Number(arg));
  if(act==='studioClearFilter'){clearFilter();render();return;}
  if(act==='studioRefresh')return loadHistory(D,api,true);
  if(act==='studioPhoto'){const result=await api({action:'studioPhoto',id:Number(arg)});modal('Incident photo','<img class="incident-photo" alt="Reported studio issue" src="'+esc(result.photo)+'">');return;}
  if(act==='me')return accountModal(D.user);
  if(act==='editOwnProfile')return profileWizard(D.user,false);
  if(act==='changeOwnPassword')return modal('Change password',passwordForm(false));
  if(act==='setTemporaryPassword')return modal('Set temporary password',passwordForm(true,byId(D.members,arg)));
  if(act==='revealPassword'){const field=target.parentElement.querySelector('input');field.type=field.type==='password'?'text':'password';target.textContent=field.type==='password'?'Show':'Hide';return;}
  if(act.startsWith('profileWizard')||act.startsWith('profileEditor')){busy=true;try{await profileAction(act,save)}finally{busy=false}return;}
  if(act==='syncNow'){await refresh(true,true);return;}
  if(act==='refreshMembers'){await refresh(true,true);return;}
  if(act==='retryDelivery'){await save({action:'retryDelivery'});return;}
  if(act==='member')editMember(byId(D.members,arg));
  if(act==='profile')profile(D,byId(D.members,arg));
  if(act==='invite'){
   const p=byId(D.members,arg);
   if(['Active','Invited'].includes(p.status))manage(act,p,D.integrations.mail);
   else {busy=true;try{await save({action:'invite',id:p.id})}finally{busy=false}}
   return;
  }
  if(['emailMember','disable','deleteMember'].includes(act))manage(act,byId(D.members,arg),D.integrations.mail);
  if(act==='copyEmail'){
   const input=$('[name=text]');input.select();
   try{await navigator.clipboard.writeText(input.value);$('#copied').textContent='Email copied. Paste it into Gmail.'}catch{$('#copied').textContent='Copy the selected message manually.'}
  }
  if(act==='copy'){
   const input=$('[name=invite]');input.select();
   try{await navigator.clipboard.writeText(input.value);$('#copied').textContent='Copied.'}catch{$('#copied').textContent='Copy the selected link manually.'}
  }
  if(act==='openMessages')return mountChat(api,D.user,D.unread_messages,true);
  if(act==='enablePush'){const u=D.user;return activatePush(api,u,()=>D?.user.id===u.id&&!D.user.must_change_password);}
  if(act==='scanEquipment')return scanner(api,refresh);
  if(act==='assetLabels')return showLabels(Number(arg),api);
  if(act==='assetIssues')return showIssues(api,refresh);
  if(act==='item')item(byId(D.equipment,arg));
  if(act==='detail')detail(D,byId(D.requests,arg));
  if(act==='propose')propose(byId(D.requests,arg));
  if(act==='bookingNext'||act==='bookingPrev'){bookingAdvance(D,act==='bookingNext'?1:-1);return;}
  if(act==='printAnalytics')window.print();
  if(act==='exportCalendar'){const r=byId(D.requests,arg);if(r?.status==='Confirmed'){
    const url=URL.createObjectURL(new Blob([calendarEvent(r)],{type:'text/calendar'}));const a=document.createElement('a');a.href=url;a.download='rdl-session.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }return;}
  if(act==='findSlot'){const slot=findSlot(D,date);if(!slot){flash('No available 90-minute studio slot in the next 21 days.');return;}date=slot.date;daily=true;render();requestForm(D,'Studio',{},slot.date,slot.start);return;}
  if(act==='groupStudio')return navigate('bookings');
  if(act==='groupRequests'){const g=[...new Set([...D.user.shows,...D.user.teams])][Number(arg)];navigate('requests');const input=$('[name=search]');if(input&&g){input.value=g;filterRequests(D);}return;}
  if(act==='new')requestForm(D,arg,{},page==='bookings'&&date>today()?date:undefined);
  if(act==='edit'){const r=byId(D.requests,arg);requestForm(D,r.kind,r);}
  if(act==='slot')requestForm(D,'Studio',{},arg,hh(+val));
  if(act==='wait'){
   const remove=D.waiting.some(w=>Date.parse(w.starts)===+arg);
   modal('Studio waiting list',form('wait:'+arg+':'+(remove?'remove':'add'),`<p>${short(+arg)} · ${time(+arg)} London time</p><p>Get a notification if this half hour becomes available.</p>`,submit(remove?'Leave waiting list':'Join waiting list')));
  }
  if(act==='add'){$('#people').insertAdjacentHTML('beforeend',participant());$('#people fieldset:last-child input').focus();updateFields(D)}
  if(act==='remove'){target.closest('fieldset').remove();updateFields(D)}
  if(['prev','next','today','toggle'].includes(act)){
    if(act==='toggle')daily=!daily;
    else date=act==='today'?today():shift(date,(act==='next'?1:-1)*(daily?1:7));
    render();
  }
  if(act==='announce')modal('Dashboard announcement',form('announce','<input type="hidden" name="mode" value="persistent"><p>Publish on the dashboard and notify all active members. The message may appear on their lock screens. Leave blank to remove the current announcement.</p>'+area('announcement','Announcement',D.settings.announcement,'maxlength="1500"'),submit('Publish update')));
  if(act==='announceFlash')modal('Send a flash announcement',form('announce','<input type="hidden" name="mode" value="flash"><p>Send a phone and inbox notification without changing the dashboard announcement. The message may appear on members’ lock screens.</p>'+area('announcement','Message','','required maxlength="1500"'),submit('Send notification')));
  if(['read','notice'].includes(act)){
    const n=byId(D.notifications,arg);
    if(!demo)await save({action:'read',id:n?.id,seen:act==='notice'||!n?.seen});
    else if(act==='read')throw Error('Preview only. No changes saved.');
    if(act==='notice'){
     const r=byId(D.requests,n.request);
     if(r)detail(D,r);else if(n.message.startsWith('Announcement: '))navigate('announcements');else if(!n.message.startsWith('Flash announcement: '))navigate(n.request?'requests':'dashboard');
    }
  }
 }catch(e){error(e)}
});
document.addEventListener('input',e=>{
 if(e.target.closest('dialog')){
  return updateFields(D,e.target.name);
 }
 if(e.target.name==='calendarDate'&&e.target.value){date=e.target.value;render();return;}
 if($('#directory'))filterMembers(D);
 if($('#requests'))filterRequests(D,page==='appointments'?'Appointment':null);
});
document.addEventListener('change',async e=>{
 if(e.target.name==='studioMemberFilter'&&!busy){toggleFilter(e.target.value,e.target.checked);render();return;}
 if(e.target.name==='profilePhoto'&&!busy){
   const controls=[...dialog.querySelectorAll('button')];busy=true;controls.forEach(b=>b.disabled=true);
   try{await photoChange(e.target)}catch(err){error(err)}finally{busy=false;controls.forEach(b=>b.disabled=false);}
 }
});
dialog.addEventListener('cancel',e=>{if(dialog.dataset.onboarding==='true'){e.preventDefault();return;}dialog.innerHTML=''});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
if(!demo&&'serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',event=>{
 if(event.data?.type!=='RDL_NOTIFICATION_CLICK'||event.data.path!=='/dashboard?chat=1')return;
 if(D&&!D.user.must_change_password){mountChat(api,D.user,D.unread_messages,true);return;}
 // If signed out or still loading, retain the inbox destination through login.
 if(!query.has('chat'))location.assign('/dashboard?chat=1');
});
if(!demo)configureAudit(api,()=>D?.user);
function showSlow(){
 const n=document.createElement('div');n.className='slow-rdl';n.setAttribute('role','status');n.setAttribute('aria-label','Loading RDL');
 n.innerHTML='<svg viewBox="0 0 295 265" width="70" height="66"><circle cx="147" cy="130.5" r="23" fill="#00077a"/>'+logo.match(/<g fill="none"[^]*?<\/g>/)[0]+'</svg>';
 (dialog.open?dialog:document.body).append(n);
}
document.addEventListener('click',e=>{if(e.isTrusted&&e.target.closest('.btn.primary,[data-act=studioCheckout],[data-act=studioCheckin]')&&matchMedia('(pointer:coarse) and (prefers-reduced-motion:no-preference)').matches)navigator.vibrate?.(9)},true);
if(demo){
 import('./demo-data.js').then(({sampleWorkspace})=>{D=sampleWorkspace(demoRole==='member');D.demo=true;D.episodes=D.requests.filter(r=>r.kind==='Studio'&&r.status==='Confirmed').map(r=>({...r,stage:0,programme:r.details.group,title:r.details.title,attending:r.owner===D.user.id}));D.ideas=[];render()}).catch(e=>{root.textContent='Preview unavailable.'});
}
else if(key)login();
else {
 let starting=false;
 const start=async()=>{
  if(starting)return;
  starting=true;
  const retry=$('#retry-load');
  if(retry){retry.disabled=true;retry.textContent='Connecting…';$('#retry-status').textContent='Checking your connection and loading your workspace.';}
  try{await refresh();}
  catch(e){
   if(e.status===401){login();return;}
   // A partial render is not a usable workspace. Stop its background refreshes.
   ++serial;D=null;removeChat();dialog.close();dialog.innerHTML='';
   const detail=e.status===408?'The connection timed out.':e.status>=500?'The server is temporarily unable to load your workspace.':!navigator.onLine?'Your device is offline.':'We could not load your workspace.';
   console.warn('RDL workspace load failed',e.status||e.name||'Error');
   root.innerHTML='<main class="auth"><div class="credentials"><h2>Connection unavailable</h2><p id="retry-status" role="status">'+esc(detail)+' Your session has not been signed out.</p><button class="btn primary" type="button" id="retry-load">Try again</button></div></main>';
   $('#retry-load').onclick=start;
  }finally{starting=false;}
 };
 window.addEventListener('online',()=>{if($('#retry-load'))start();});
 start();
}
setInterval(()=>{
 backgroundRefresh();
},15000);
window.addEventListener('focus',backgroundRefresh);
window.addEventListener('offline',()=>syncState(true));
window.addEventListener('online',backgroundRefresh);
document.addEventListener('visibilitychange',backgroundRefresh);
function refreshPushPrompt(){
 if(demo||document.hidden)return;
 const user=D?.user;
 if(user?.must_change_password)return;
 if(user)configurePush(api,user,()=>D?.user.id===user.id&&!D.user.must_change_password).catch(()=>{});
 else if($('.auth'))configurePush(null,null,()=>!D).catch(()=>{});
}
window.addEventListener('rdl:install-card-closed',refreshPushPrompt);
window.addEventListener('rdl:push-card-closed',refreshPushPrompt);
window.addEventListener('appinstalled',refreshPushPrompt);
window.addEventListener('focus',refreshPushPrompt);
document.addEventListener('visibilitychange',refreshPushPrompt);
matchMedia('(display-mode: standalone)').addEventListener?.('change',refreshPushPrompt);


function offerCalendar(){
 if(demo||!D||D.user.must_change_password||dialog.open||document.hidden||busy||key||$('.chat-panel:not([hidden])'))return;
 for(const r of D.requests){
  if(r.kind!=='Studio'||r.status!=='Confirmed'||r.owner!==D.user.id||Date.parse(r.starts)<=Date.now())continue;
  const id='rdl-calendar-'+D.user.id+'-'+r.id+'-'+r.starts+'-'+r.ends;
  if(offered.has(id))continue;
  try{if(localStorage.getItem(id))continue;}catch{}
  offered.add(id);
  const stamp=d=>new Date(d).toISOString().replace(/[-:]|\.\d{3}/g,'');
  const params=new URLSearchParams({action:'TEMPLATE',text:'RDL · '+(r.details.title||'Studio'),dates:stamp(r.starts)+'/'+stamp(r.ends),details:'Check in on arrival. Tidy up before leaving.',location:D.settings.studio||''});
  modal('Studio confirmed','<p><b>'+esc(r.details.title||'Studio')+'</b><br>'+short(r.starts)+' · '+time(r.starts)+' - '+time(r.ends)+' London time</p><p>Add this session to your calendar?</p><div class="actions">'+button('exportCalendar:'+r.id,'Apple Calendar (.ics)','primary','download')+'<a class="btn" target="_blank" rel="noopener noreferrer" href="https://calendar.google.com/calendar/render?'+esc(params.toString())+'">Google Calendar</a>'+button('close','Later')+'</div>');
  try{localStorage.setItem(id,'1');}catch{}
  break;
 }
}
dialog.addEventListener('close',()=>setTimeout(offerCalendar,150));

if(!demo){
 const observeChat=new MutationObserver(()=>{
  const visible=!!$('.chat-panel:not([hidden])');
  if(visible&&!history.state?.chatPanel)history.pushState({chatPanel:true},'',location.href);
  if(!visible&&history.state?.chatPanel)history.back();
 });
 observeChat.observe(document.body,{subtree:true,attributes:true,attributeFilter:['hidden'],childList:true});
}
