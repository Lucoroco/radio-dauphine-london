import {scanButton} from './operations.js';
import {$,esc,icon,button,solo,area,field,check,select,submit,form,modal,status,empty,title,day,time,today,short,hh,mins,shift,when,london} from './ui.js';

export const can=(user,p)=>user.president||user.permissions.includes(p);
export const review=(u,r)=>u.president||u.id===r.host||((r.kind==='Studio'||r.kind==='Block')&&can(u,'studio'))||(r.kind==='Equipment'&&can(u,'equipment'));
export const canRequest=(u,kind)=>['Appointment','Street Interview'].includes(kind)||u.president||
  (kind==='Block'?can(u,'studio'):!can(u,'no'+kind)&&(can(u,kind==='Equipment'?'equipment':'studio')||can(u,'booking')||can(u,'request'+kind)||
    u.roles.some(r=>['Executive Board','Head of Show'].includes(r))));
const label=r=>r.details.title||r.equipment||r.kind;
const kindLabel={Studio:'Studio booking',Block:'Studio block',Appointment:'Appointment',Equipment:'Equipment', 'Street Interview':'Street interviews'};
const kindIcon={Equipment:'equipment',Studio:'mic',Appointment:'appointments',Block:'lock','Street Interview':'mic'};
const current=r=>r.status==='Collected'&&Date.parse(r.ends)<Date.now()?'Overdue':r.status;
export const rows=(requests,msg='No requests yet.')=>requests.length?requests.map(r=>`<button class="entry" data-act="detail:${r.id}">
<span class="disc">${icon(kindIcon[r.kind])}</span><span class="stretch"><b>${esc(label(r))}</b><small>${esc(kindLabel[r.kind]||r.kind)} · ${esc(r.details.group||r.requester)} · ${when(r)}</small></span>${status(current(r))}</button>`).join(''):empty(msg);
export const open=r=>['Pending','Changes requested','Proposed'].includes(r.status);
export function list(D,which){
 const items=D.requests.filter(r=>!which||r.kind===which).reverse();
 return `${title(which?'Appointments':'Requests',which?button('new:Appointment','Request appointment','primary','plus'):button('new:Street Interview','Request street interviews','primary','plus'))}
 <div class="filters">${select('scope','View',['All','Awaiting review','My requests','Upcoming','Past'],'All')}
 ${select('state','Status',['Any status',...new Set(items.map(current))])}${which?'':select('kindFilter','Type',['All types',...Object.entries(kindLabel)])}${field('search','Search requests','','search','placeholder="Title, show, member"')}</div><section id="requests">${rows(items)}</section>`;
}
export function filterRequests(D,which){
 const scope=$('[name=scope]').value,state=$('[name=state]').value,kind=$('[name=kindFilter]')?.value||'All types',q=($('[name=search]')?.value||'').trim().toLowerCase();
 $('#requests').innerHTML=rows(D.requests.filter(r=>(!which||r.kind===which)&&(kind==='All types'||r.kind===kind)&&[label(r),r.requester,r.details.group,r.host_name,r.kind].join(' ').toLowerCase().includes(q)&&(state==='Any status'||current(r)===state)&&(
 scope==='All'||scope==='Awaiting review'&&open(r)||scope==='My requests'&&r.owner===D.user.id||
 scope==='Upcoming'&&Date.parse(r.starts)>Date.now()||scope==='Past'&&Date.parse(r.ends)<=Date.now())).reverse(),'No matching requests.');
}
export function detail(D,r){
 const d=r.details, u=D.user, admin=review(u,r), owner=u.id===r.owner, pending=open(r);
 const values=[
 ['Requested by',r.requester],['Show or division',d.group],['Meeting with',r.host_name],['Equipment',r.item?r.quantity+' × '+r.equipment:null],
 ['Location',d.location],['Purpose',d.purpose],['Extended booking',d.extension],['Technical needs',d.technical],['Notes',d.notes],
 ['Participants',d.participants?.map(p=>p.first+' '+p.last+(p.external?' (guest)':'')+' · '+p.email).join('\n')],
 ['Response',r.response],['Approved by',r.approver_name]
 ].filter(([,v])=>v);
 const action=(s,l=s,cls='')=>`<button type="submit" class="btn ${cls}" value="${s}">${l}</button>`;
 let actions='';
 if((admin&&r.status==='Pending')||(r.status==='Proposed'&&(owner||u.president))) actions+=action('Confirmed','Confirm','primary');
 if(admin&&pending){
  if(r.status!=='Changes requested')actions+=action('Changes requested','Request changes');
  if(r.host)actions+=button('propose:'+r.id,'Propose a time');
  actions+=action('Declined','Decline','danger');
 }
 if(r.kind==='Equipment'&&admin){
  if(r.status==='Confirmed')actions+=D.equipment.find(e=>e.id===r.item)?.tagged?scanButton():action('Collected','Mark collected','primary');
  if(r.status==='Collected')actions+=action('Returned','Mark returned','primary');
 }
 if(pending||['Blocked','Confirmed'].includes(r.status)){
  if(canRequest(u,r.kind)&&(admin&&!r.host||owner||u.president)&&Date.parse(r.starts)>Date.now())actions+=button('edit:'+r.id,'Edit');
  if(admin||owner&&Date.parse(r.starts)>Date.now())actions+=action('Cancelled',r.kind==='Block'?'Unblock':'Cancel request','danger');
 }
 if(!D.demo&&(u.president||owner||d.participants?.some(p=>!p.external&&p.email?.toLowerCase()===u.email?.toLowerCase()))&&r.kind==='Studio'&&r.status==='Confirmed')actions+=`<a class="btn" href="/api/portal?confirmation=${r.id}">${icon('download')} Download booking confirmation</a>`;
 if(r.status==='Confirmed'&&['Studio','Appointment','Street Interview'].includes(r.kind))actions+=button('exportCalendar:'+r.id,'Add to my calendar','','download');
 const events=D.activity.filter(a=>a.request===r.id).slice().reverse();
 const timeline=events.length?events.map(e=>'<li><b>'+esc(e.message)+'</b><small>'+short(e.created_at)+' · '+time(e.created_at)+'</small></li>').join(''):
 (r.created_at?'<li><b>Request submitted</b><small>'+short(r.created_at)+' · '+time(r.created_at)+'</small></li>':'')+'<li><b>Current status: '+esc(current(r))+'</b></li>';
 modal(kindLabel[r.kind]||r.kind,`<div class="row"><h3>${esc(label(r))}</h3>${status(current(r))}</div><p>${when(r)} · London</p>
 <dl>${values.map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl><h3>Request history</h3><ol class="timeline">${timeline}</ol>
 ${actions?form('decide:'+r.id,actions.includes('type="submit"')?area('response','Response or cancellation note'):'',actions):''}`);
}
export function propose(r){
 modal('Propose a new time',form('decide:'+r.id,`<div class="grid">${field('date','Date',day(r.starts),'date')+field('start','London time',time(r.starts),'time')}</div>`+area('response','Message'),submit('Send proposal','Proposed')));
}
export function inventory(D){
 return title('Equipment', (!D.demo?scanButton()+(can(D.user,'equipment')?button('assetIssues','Equipment issues'):''):'')+ (D.user.president?button('item','Add equipment','','plus'):'')+ (canRequest(D.user,'Equipment')?button('new:Equipment','Request equipment','primary','plus'):''))+`<section><h2>Inventory</h2>`+
 (D.equipment.map(e=>{
 const out=D.loans.filter(l=>l.item===e.id&&(l.status==='Collected'||Date.parse(l.starts)<=Date.now())).reduce((s,l)=>s+l.quantity,0);
 return `<div class="entry"><span class="disc">${icon('equipment')}</span><span class="stretch"><b>${esc(e.name)}</b><small>${e.active?Math.max(0,e.quantity-out-(e.issue_units||0))+' of '+e.quantity+' available now':'Inactive'}</small>${e.issue_units?'<small>'+e.issue_units+' unit(s) blocked by a reported problem</small>':''}<small>${D.loans.filter(l=>l.item===e.id&&l.status==='Collected'&&Date.parse(l.ends)<Date.now()).length?'Return overdue':''}</small></span><div class="actions">${!D.demo&&e.active&&e.quantity&&can(D.user,'equipment')?button('assetLabels:'+e.id,'QR labels'):''}${D.user.president?button('item:'+e.id,'Edit'):''}</div></div>`;
 }).join('')||empty('No equipment listed yet.'))+'</section><section><h2>Loans</h2>'+rows(D.requests.filter(r=>r.kind==='Equipment').reverse())+'</section>';
}
export function item(e={}){
 modal(e.id?'Edit equipment':'Add equipment',form('item:'+(e.id||''),field('name','Equipment name',e.name)+field('quantity','Units in stock',e.quantity??1,'number','required min="0"')+(e.id?check('active','Available for requests',e.active):''),submit('Save equipment')));
}
const durations=(min,max)=>Array.from({length:Math.floor((max-min)/30)+1},(_,i)=>[min+i*30,(min+i*30)+' min']);
export function participant(p={}){
 return `<fieldset class="participant"><div class="row"><b>Participant</b>${solo('remove','Remove participant','close')}</div>
 <div class="grid">${field('first','First name',p.first)+field('last','Last name',p.last)}</div>
 ${field('contact','Email',p.email,'email')+check('external','External guest',p.external)}</fieldset>`;
}
export function requestForm(D,kind,r={},date,start){
 const d=r.details||{},u=D.user,S=D.settings;
 const studio=kind==='Studio',equipment=kind==='Equipment',meeting=kind==='Appointment',block=kind==='Block',street=kind==='Street Interview';
 const groups=[...u.shows,...u.teams];
 const length=r.id?(Date.parse(r.ends)-Date.parse(r.starts))/60000:block?S.closing-S.opening:studio?Math.min(90,S.closing-(start?mins(start):S.opening)):30;
 const extended=length>120;
 const initialDate=r.id?day(r.starts):date||shift(today(),1);
 const initialStart=r.id?time(r.starts):start||hh(block?S.opening:Math.max(600,S.opening));
 const times=`<div class="grid">${field('date',equipment?'Collection date':'Date',initialDate,'date')+field('start',equipment?'Collection time':'Start time',initialStart,'time',(meeting||street)?'required':'required step="1800"')}</div>`;
 const title=block?'Block studio':(r.id?'Edit ':'Request ')+({Studio:'studio booking',Equipment:'equipment',Appointment:'appointment','Street Interview':'street interviews'})[kind];
 const fullName=u.name.split(/\s+/);
 const people=d.participants||[{first:fullName[0],last:fullName.slice(1).join(' '),email:u.email}];
 let body=`<p>${studio||block?esc(S.studio)+' · ':''}London time</p>`;
 if(meeting)body+=select('host','Meet with',D.board.filter(b=>b.id!==(r.owner||u.id)).map(b=>[b.id,b.name+' · '+(b.position||'Board')]),r.host);
 if(equipment)body+=`<div class="grid">${select('item','Equipment',D.equipment.filter(e=>e.active).map(e=>[e.id,e.name]),r.item)+field('quantity','Quantity',r.quantity||1,'number','min="1" required')}</div>`;
 if(studio||equipment||street)body+=field('group','Show or division',d.group||groups[0],'text','required list="groups"')+`<datalist id="groups">${groups.map(g=>`<option value="${esc(g)}"></option>`).join('')}</datalist>`;
 if(!equipment)body+=field('title',meeting?'Meeting subject':block?'Reason':street?'Interview topic':'Recording title',d.title);
 if(street)body+=field('location','Interview location',d.location);
 if(!block)body+=area('purpose',meeting?'Reason for meeting':'Purpose',d.purpose,'required');
 const detailsStep=body;
 body+=times;
 if(equipment)body+=`<div class="grid">${field('returnDate','Return date',r.id?day(r.ends):shift(initialDate,1),'date')+field('returnTime','Return time',r.id?time(r.ends):initialStart,'time','required step="1800"')}</div><small>24 hours recommended · 48 hours maximum from collection.</small><p id="stock-check" role="status"></p>`;
 else {
  body+=`<div class="grid" id="duration">${select('duration','Duration',durations(extended&&studio?150:30,block||extended?S.closing-S.opening:120),length)}<label>End time<output id="end"></output></label></div>`;
  if(studio)body+=check('extended','Request an extended booking',extended)+`<div id="extension" ${extended?'':'hidden'}>${area('extension','Why do you need more than two hours?',d.extension,extended?'required':'')}</div>`;
 }
 const timingsStep=body.slice(detailsStep.length);
 if(studio) body+=`<div class="row"><h3 id="count">Participants</h3></div><div id="people">${people.map(participant).join('')}</div>`+button('add','Add participant','','plus')+area('technical','Technical requirements',d.technical);
 const participantsStep=body.slice(detailsStep.length+timingsStep.length);
 body+=area('notes','Additional information',d.notes);
 if(studio&&!r.id){
  const steps=[detailsStep,timingsStep,participantsStep,body.slice(detailsStep.length+timingsStep.length+participantsStep.length)+'<div id="booking-summary" class="notice"></div>'];
  const wizard='<div id="booking-progress" class="step-label" aria-live="polite"></div>'+steps.map((v,i)=>'<div class="booking-step" data-step="'+i+'" '+(i?'hidden':'')+'>'+v+'</div>').join('');
  modal(title,form('request:Studio:',wizard,button('bookingPrev','Back')+button('bookingNext','Continue','primary')+submit('Submit request')));
  bookingStep(0);updateFields(D);return;
 }
 if(r.status==='Confirmed')body+='<p>Saving this change will send the request back for approval.</p>';
 if(meeting&&!D.board.some(b=>b.id!==(r.owner||u.id)))return modal(title,empty('Another Board member must activate their account before you can meet with them.'));
 if(equipment&&!D.equipment.some(e=>e.active))return modal(title,empty('No equipment available. Check with the president.'));
 modal(title,form('request:'+kind+':'+(r.id||''),body,submit(block?'Block time':r.id?'Save changes':'Submit request')));
 updateFields(D);
}
export function updateFields(D,change){
 const f=$('dialog form');
 if(!f)return;
 if(change==='extended'){
  const ext=f.elements.extended.checked;
  $('#extension').hidden=!ext;
  f.elements.extension.required=ext;
  const s=D.settings;
  $('#duration label').outerHTML=select('duration','Duration',ext?durations(150,s.closing-s.opening):durations(30,120),ext?150:90);
 }
 if($('#end')&&f.elements.start.value){
  const n=mins(f.elements.start.value)+Number(f.elements.duration.value);
  $('#end').value=hh(n%1440)+(n>=1440?' (+1 day)':'');
 }
 if($('#stock-check')&&f.elements.item&&f.elements.returnDate){
  const item=D.equipment.find(e=>e.id===Number(f.elements.item.value));
  if(f.dataset.action==='request:Equipment:'&&['date','start'].includes(change)&&f.elements.date.value){
    f.elements.returnDate.value=shift(f.elements.date.value,1);
    f.elements.returnTime.value=f.elements.start.value;
  }
  const from=f.elements.date.value+'T'+f.elements.start.value,to=f.elements.returnDate.value+'T'+f.elements.returnTime.value;
  const local=v=>day(v)+'T'+time(v);
  if(!item||from>=to){$('#stock-check').textContent='Choose a return time after collection.';}
  else {
    const matches=D.loans.filter(l=>l.item===item.id&&local(l.starts)<to&&local(l.ends)>from);
    const points=[from,...matches.map(l=>local(l.starts)).filter(x=>x>from)];
    const peak=Math.max(0,...points.map(x=>matches.filter(l=>local(l.starts)<=x&&local(l.ends)>x).reduce((n,l)=>n+l.quantity,0)));
    const remaining=Math.max(0,item.quantity-peak);
    $('#stock-check').textContent=f.dataset.action.split(':')[2]?'Stock availability will be checked when saving.':remaining+' of '+item.quantity+' units available for this period · subject to final validation.';
  }
 }
 if($('#count'))$('#count').textContent='Participants ('+document.querySelectorAll('.participant').length+')';
}
export function findSlot(D,focus=today(),now=Date.now()){
 const S=D.settings,from=focus<day(now)?day(now):focus;
 const current=day(now)+'T'+time(now);
 const blocked=new Set();
 for(const r of D.slots)for(let ms=Date.parse(r.starts),end=Date.parse(r.ends);ms<end;ms+=1800000)blocked.add(day(ms)+'T'+time(ms));
 for(let d=0;d<21;d++){
   const date=shift(from,d);
   for(let m=S.opening;m+90<=S.closing;m+=30){
     if(date+'T'+hh(m)<=current)continue;
     if([0,30,60].every(o=>!blocked.has(date+'T'+hh(m+o))))return {date,start:hh(m)};
   }
 }
 return null;
}
const localKey=(date,t)=>date+'T'+t;
export function calendar(D,focus,daily){
 const S=D.settings,from=shift(focus,-((new Date(focus+'T12:00Z').getUTCDay()+6)%7));
 const dates=daily?[focus]:Array.from({length:7},(_,i)=>shift(from,i));
 const meetings=D.requests.filter(r=>r.kind==='Appointment'&&r.status==='Confirmed'&&day(r.starts)<=dates.at(-1)&&day(r.ends)>=dates[0]);
 const busy=new Map();
 for(const s of D.slots){
   if(day(s.starts)<dates[0]||day(s.starts)>dates.at(-1))continue;
   for(let ms=Math.floor(Date.parse(s.starts)/1800000)*1800000;ms<Date.parse(s.ends);ms+=1800000)
     busy.set(localKey(day(ms),time(ms)),{status:s.status,starts:new Date(ms).toISOString(),requester:s.requester});
 }
 const now=localKey(today(),time(Date.now()));
 let table='<div class="calendar '+(daily?'daily':'')+'"><b>London time</b>'+dates.map(d=>`<b class="${d===today()?'today':''}">${london(d+'T12:00Z',{weekday:'short',day:'numeric'})}</b>`).join('');
 for(let i=S.opening;i<S.closing;i+=30){
   const t=hh(i);
   table+=`<small>${t}</small>`;
   for(const date of dates){
     const key=localKey(date,t),info=busy.get(key),state=info?.status||(key<=now?'Unavailable':'Available');
     const mine=D.requests.find(r=>['Studio','Block'].includes(r.kind)&&['Blocked','Confirmed','Pending'].includes(r.status)&&day(r.starts)===date&&mins(time(r.starts))<i+30&&mins(time(r.ends))>i);
     const act=mine?'detail:'+mine.id:!canRequest(D.user,'Studio')?'':state==='Available'?'slot:'+date+':'+i:['Pending','Confirmed'].includes(state)&&key>now?'wait:'+Date.parse(info.starts):'';
     const appointments=meetings.filter(r=>day(r.starts)===date&&mins(time(r.starts))>=i&&mins(time(r.starts))<i+30);
     table+=`<div class="calendar-cell"><button data-act="${act}" ${act?'':'disabled'} class="${state}" aria-label="${date} ${t} ${state}">${info?.status==='Confirmed'&&info.requester?esc(info.requester):mine?'View':state==='Available'?(act?'+':'Free'):state==='Unavailable'?'':state}</button>${appointments.map(r=>`<button class="appointment-marker" data-act="detail:${r.id}" aria-label="Appointment ${time(r.starts)}">Meeting ${time(r.starts)}</button>`).join('')}</div>`;
   }
 }

 const currentPeriod=dates.includes(today());
 const todayLabel=currentPeriod?'Today':'Reset';
 const controls=solo('prev','Previous period','back')+
   `<button type="button" class="btn calendar-today${currentPeriod?' is-current':''}" data-act="today" aria-label="${currentPeriod?'Today':'Return to today'}" title="Return to today">${todayLabel}</button>`+
   solo('next','Next period','arrow');
 return title('RDL calendar',(can(D.user,'studio')?button('new:Block','Block time','','lock'):''))+
 `<div class="studio-logos"><img src="/assets/rdl-nav-270.v1.webp" srcset="/assets/rdl-nav-270.v1.webp 2x, /assets/10171a2c5898.png 4x" alt="Radio Dauphine London"><img src="/portal/ey.webp" alt="EY"></div><section class="studio-calendar">
 <div class="row calendar-navigation"><div class="actions calendar-arrows">${controls}</div><b class="calendar-period" aria-live="polite">${short(dates[0])}${daily?'':' - '+short(dates.at(-1))}</b><div class="actions calendar-view">${button('toggle',daily?'Week view':'Day view')}</div></div><div class="calendar-tools">${field('calendarDate','Jump to date',focus,'date','')}</div>
 <div class="legend" aria-label="Calendar status legend">${['Available','Pending','Confirmed','Blocked','Unavailable'].map(status).join('')}<span class="tag meeting-tag">Appointment</span></div>
 <div class="scroll">${table}</div></div></section><section><div class="row"><h2>Confirmed appointments</h2>${button('new:Appointment','Request appointment','','plus')}</div>${rows(meetings,'No confirmed appointments in this period.')}</section><section><h2>Studio requests</h2>${rows(D.requests.filter(r=>['Studio','Block'].includes(r.kind)))}</section>`;
}

export function bookingStep(step){
 const f=$('dialog form'),steps=[...f.querySelectorAll('.booking-step')];if(!steps.length)return;
 const i=Math.max(0,Math.min(3,step));f.dataset.bookingStep=i;
 steps.forEach((s,n)=>s.hidden=n!==i);
 $('#booking-progress').textContent='Step '+(i+1)+' of 4 · '+['Episode details','Date and time','Participants','Review & send'][i];
 f.querySelector('[data-act=bookingPrev]').hidden=i===0;
 f.querySelector('[data-act=bookingNext]').hidden=i===3;
 f.querySelector('[type=submit]').hidden=i!==3;
 if(i===3){const v=k=>esc(f.elements[k]?.value);$('#booking-summary').innerHTML='<b>'+v('title')+'</b><br>'+v('group')+' · '+v('date')+' · '+v('start')+' ('+v('duration')+' min London time)<br>'+f.querySelectorAll('.participant').length+' participant(s) · Subject to approval';}
 $('dialog').scrollTop=0;
}
export function bookingAdvance(D,direction=1){
 const f=$('dialog form'),i=Number(f.dataset.bookingStep);
 if(direction>0){
   const fields=f.querySelectorAll('.booking-step[data-step="'+i+'"] input,.booking-step[data-step="'+i+'"] textarea,.booking-step[data-step="'+i+'"] select');
   for(const el of fields)if(!el.closest('[hidden]')&&!el.reportValidity())return;
   if(i===2&&!f.querySelector('.participant')){f.querySelector('.error').textContent='Add at least one participant.';return;}
 }
 bookingStep(i+direction);updateFields(D);
}
