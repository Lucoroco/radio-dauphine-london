import {$,esc,button,modal,form,field,submit,time,short,today,day,when,flash,check,select,london,icon,askConfirm} from './ui.js';
import {rows,canRequest} from './requests.js';
const stages=['Booked','Recording','Recorded','Editing','Edited','Publishing','Published'];
const steps=['Brief and questions ready','Participants and access confirmed','Recording equipment checked'];
const progress=e=>'<div class="episode-progress" aria-label="'+stages[e.stage]+'"><i class="step-'+e.stage+'"></i></div>';
export function greet(){
 const h=Number(time(Date.now()).slice(0,2));return h<12?'Good morning':h<18?'Good afternoon':'Good evening';
}
export function home(D,future,ownNext){
 const p=D.user.president;
 const schedule=future.filter(r=>(p||r!==ownNext)&&day(r.starts)===today()&&(p||r.owner===D.user.id||r.host===D.user.id||D.episodes?.some(e=>e.id===r.id&&e.attending)));
 const ideas=D.ideas?.filter(i=>!i.done).length||0;
 const overdue=D.requests.filter(r=>r.status==='Collected'&&Date.parse(r.ends)<Date.now());
 return '<div class="hub-links">'+button('hub','Production Hub · '+(D.episodes?.length||0),'primary','mic')+
 (p?button('ideas','Ideas · '+ideas)+button('assetIssues','Equipment issues · '+(D.issues||0)):'')+'</div>'+
 (overdue.length?'<section><h2>Overdue returns</h2>'+rows(overdue)+'</section>':'')+
 (schedule.length?'<section><h2>Today in London</h2>'+rows(schedule)+'</section>':'');
}
export function animate(main,navigation){
 if(!navigation||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
 for(const n of main.querySelectorAll('.stats strong,.metric strong')){
  const target=Number(n.textContent);if(!Number.isFinite(target))continue;
  const start=performance.now();
  function frame(t){if(!n.isConnected)return;const x=Math.min(1,Math.max(0,(t-start)/440));n.textContent=Math.round(target*(1-(1-x)**3));if(x<1)requestAnimationFrame(frame)}
  requestAnimationFrame(frame);
 }
}
export function clocks(){
 for(const n of document.querySelectorAll('[data-countdown]')){
  const seconds=Math.max(0,Math.ceil((Date.parse(n.dataset.countdown)-Date.now())/1000));
  const parts=[Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60];
  n.textContent=parts.map(x=>String(x).padStart(2,'0')).join(':');
  n.classList.toggle('last-ten',seconds<=600);
 }
}
setInterval(()=>{if(!document.hidden)clocks()},1000);
function hub(D){
 const episodes=D.episodes||[];
 modal('Production Hub',episodes.map(e=>'<button class="entry" data-act="episode:'+e.id+'"><span class="stretch"><small>'+esc(e.programme)+' · '+short(e.starts)+'</small><b>'+esc(e.title)+'</b>'+progress(e)+'</span><span class="tag">'+stages[e.stage]+'</span></button>').join('')||'<p>Your episodes appear here once a studio request is approved.</p>');
}
function episode(D,e,studio){
 if(!e)throw Error('Refresh to view this session.');
 const active=Date.parse(e.starts)<=Date.now()&&Date.parse(e.ends)>Date.now();
 const s=D.live_sessions?.find(r=>r.id===e.id);
 const manage=D.user.president||e.owner===D.user.id||D.user.permissions.includes('production')||D.user.teams.includes('Editorial & Production');
 const next=e.stage<2?2:e.stage+1;
 const people=(e.present||[]).map(p=>'<p>'+esc(p.name)+' · '+(p.left?'Checked out':'In studio')+'</p>').join('');
 const clock='<div class="record-clock"><small>'+(active?'LIVE · Time remaining':'Starts in')+'</small><strong data-countdown="'+(active?e.ends:e.starts)+'"></strong></div>';
 const controls=s?'<div class="actions">'+(active&&!s.checked_in?button('studioCheckin:'+e.id,'Check-in','primary'):'')+(s.checked_in&&!s.checked_out?button('studioCheckout:'+e.id,'Check-out'):'')+(active?button('studioReport:'+e.id,'Report'):'')+'</div>':'';
 const timeline='<ol class="timeline">'+stages.map((t,i)=>'<li class="'+(i===e.stage?'current':i<e.stage?'complete':'')+'">'+t+'</li>').join('')+'</ol>';
 const ready=form('prep:'+e.id,steps.map((t,i)=>check('prep'+i,t,e.checklist?.[i])).join(''),submit('Save checklist'));
 modal(studio?'Studio mode':'Production Hub', '<div class="episode"><small>'+esc(e.programme)+' · '+esc(when(e))+' London</small><h2>'+esc(e.title)+'</h2>'+
 (Date.parse(e.ends)>Date.now()?clock:'')+controls+
 (active?'<h3>Attendance</h3><div id="presence" data-session="'+ (e.attending&&!D.demo?e.id:'') +'">'+(people||'<p>Waiting for check-ins</p>')+'</div><p class="pre">'+esc(D.settings.instructions||'')+'</p>':'')+
 progress(e)+timeline+
 (manage&&next<=6&&(e.stage>=2||Date.parse(e.ends)<=Date.now())?button('advance:'+e.id+':'+next,['','','Confirm recording','Start editing','Mark edited','Start publishing','Mark published'][next],'primary'):'')+
 (e.stage<2?'<h3>My studio checklist</h3>'+ready:'')+
 (e.drive?'<a class="btn" target="_blank" rel="noopener" href="'+esc(e.drive)+'">Open production files ↗</a>':'')+
 (manage?'<details><summary>Script or Drive folder</summary>'+form('driveLink:'+e.id,field('url','Google Drive or Docs',e.drive,'url',''),submit('Save link'))+'</details>':'')+
 (!D.demo&&(e.attending||D.user.president)?'<a class="btn" href="/api/portal?confirmation='+e.id+'">Booking PDF</a>':'')+button('hub','All episodes')+'</div>');
 clocks();
}
export async function extra(act,arg,val,D,api,refresh,dashboard){
 if(act==='forgot'){modal('Forgot password',form('forgot',field('email','Account email','','email'),submit('Send reset link')));return true}
 if(act==='hub'){hub(D);return true}
 if(act==='episode'||act==='mode'){episode(D,D.episodes?.find(e=>e.id===+arg),act==='mode');return true}
 if(act==='advance'||act==='ideaDone'){
  if(act==='advance'&&!await askConfirm('Move this episode to '+stages[+val]+'?'))return true;
  await api({action:act==='advance'?'stage':'ideaDone',id:+arg,stage:+val});
  $('dialog').close();D=await refresh();flash('Saved',true);
  return extra(act==='advance'?'episode':'ideas',arg,val,D,api,refresh);
 }
 if(!D?.user.president)return false;
 if(act==='ideas'){
  modal('Community ideas',D.ideas.map(i=>'<article><small>'+esc(i.topic)+' · '+short(i.created)+'</small><p class="pre">'+esc(i.body)+'</p><p>'+esc(i.contact||'Anonymous')+'</p>'+button('ideaDone:'+i.id,i.done?'Reopen':'Mark reviewed')+'</article>').join('')||'<p>No suggestions yet.</p>');return true;
 }
 if(act==='asMember'){
  const p=D.members.find(m=>m.id===+arg);
  if(!p||p.president)return true;
  const attending=r=>r.owner===p.id||!!p.email&&r.details?.participants?.some(t=>!t.external&&t.email?.toLowerCase()===p.email.toLowerCase());
  const requests=D.requests.filter(r=>attending(r)||r.host===p.id||(r.kind==='Studio'&&p.permissions.includes('studio'))||(r.kind==='Equipment'&&p.permissions.includes('equipment')));
  const episodes=D.episodes.filter(e=>p.permissions.includes('production')||p.teams.includes('Editorial & Production')||p.shows.includes(e.programme)||requests.some(r=>r.id===e.id&&attending(r))).map(e=>({...e,attending:requests.some(r=>r.id===e.id&&attending(r))}));
  const sample=dashboard({user:p,requests,episodes,settings:D.settings,notifications:[]});
  modal('View as member','<p class="notice">Read-only preview · '+esc(p.status)+' · Private inbox and alerts omitted.</p>'+['Studio','Equipment','Appointment'].map(k=>'<p>'+k+' requests · '+(canRequest(p,k)?'Allowed':'View only')+'</p>').join('')+'<p>Extra permissions · '+esc(p.permissions.join(', ')||'None')+'</p><div class="member-preview" inert>'+sample+'</div>');return true;
 }
 if(act==='batch'){
  const people=D.members.filter(p=>!p.president);
  const ops=['permissions','teams','shows'].flatMap(k=>[...new Set(k==='permissions'?['noStudio','noEquipment','booking','requestStudio','requestEquipment','production','equipment','studio','announcements']:people.flatMap(p=>p[k]))].map(v=>[k+':'+v,k+' · '+v]));
  modal('Bulk actions',form('bulk',select('assignment','Permission or group',[...ops,['invite:Directory','Email invitations · Directory accounts only'],['notify:Active','Notify active members']])+field('notice','Notification text (for Notify only)','','text','maxlength=250')+select('mode','Action',['Add','Remove'])+'<div class="pick-list">'+people.map(p=>check('ids',p.name,false,p.id)).join('')+'</div>',submit('Review changes')));return true;
 }
 return false;
}

