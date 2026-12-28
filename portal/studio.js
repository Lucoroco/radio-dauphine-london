import {$,esc,button,modal,form,area,submit,short,time,empty,london} from './ui.js';
const stamp=v=>v?london(v,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'}):'Not recorded';
const names=arr=>(arr||[]).map(p=>esc(p.name)+(p.external?' (guest)':'')).join(', ')||'None recorded';
let current,selected=new Set(),historyKey='',historyData=null,historyError='',loading=null,owner=null;
export function liveBanner(D){
 const main=$('.workspace main');if(!main)return;
 let host=$('#studio-live');if(!host){host=document.createElement('div');host.id='studio-live';main.prepend(host);}
 current=D;
 const now=Date.now();
 const rows=(D.live_sessions||[]).filter(r=>Date.parse(r.starts)<=now&&((!r.closed_at&&Date.parse(r.ends)>now)||r.checked_in&&!r.checked_out&&now-Date.parse(r.closed_at||r.ends)<86400000));
 const signature=JSON.stringify(rows.map(r=>[r.id,r.title,r.checked_in,r.checked_out,r.ends,r.closed_at,Math.max(0,Math.ceil((Date.parse(r.ends)-now)/60000))]));
 if(host.dataset.signature===signature)return;
 host.dataset.signature=signature;
 host.innerHTML=rows.map(r=>{
  const min=Math.max(0,Math.ceil((Date.parse(r.ends)-now)/60000)),active=!r.closed_at&&Date.parse(r.ends)>now;
  return `<section class="live-banner ${min<=10?'ending':''}" aria-label="Studio session"><div class="live-info"><span class="live-wave" aria-hidden="true"><img src="/portal/icon-192.png" alt=""></span><div><strong>${active?'LIVE':'Session ended'} ${active?'· '+min+' min left':''}</strong><b>${esc(r.title||'Studio recording')}</b><small>${r.checked_out?'Checked out at '+time(r.checked_out):r.checked_in?'Checked in at '+time(r.checked_in):'Check in on arrival'}${active&&min<=10?' · Please tidy and release the studio.':''}</small></div></div><div class="live-actions">${active&&!r.checked_in?button('studioCheckin:'+r.id,'Check-in','','check'):''}${r.checked_in&&!r.checked_out?button('studioCheckout:'+r.id,'Check-out','','logout'):''}${active?button('studioReport:'+r.id,'Report'):''}</div></section>`;
 }).join('');
}
setInterval(()=>{if(current&&$('#studio-live')&&!document.hidden)liveBanner(current)},10000);
export function reportForm(id){
 modal('Report a studio issue',form('studioReport:'+id,area('description','What happened?','','required maxlength="2000" rows="5"')+
 '<label>Photo (optional)<input name="studioPhoto" type="file" accept="image/*" capture="environment"></label><small>Use your camera or submit the description without a photo. Your report will be linked to this session.</small>',submit('Submit report')));
}
export async function compressReport(file){
 if(!file?.size)return '';
 if(file.size>25000000)throw Error('Choose a photo under 25 MB.');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  const c=document.createElement('canvas'),scale=Math.min(1,720/Math.max(img.width,img.height));
  c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
  const ctx=c.getContext('2d');ctx.drawImage(img,0,0,c.width,c.height);
  for(const q of [.75,.55,.35,.2]){const data=c.toDataURL('image/jpeg',q);if(data.length<=48000)return data;}
  c.width=Math.max(1,Math.round(c.width*.55));c.height=Math.max(1,Math.round(c.height*.55));c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  const data=c.toDataURL('image/jpeg',.45);if(data.length<=48000)return data;
  throw Error('Choose a smaller photo.');
 }finally{URL.revokeObjectURL(url);}
}
export function analyticsScope(D){
 const excluded=new Set((D.excluded_members||[]).map(p=>p.id));
 return {...D,members:D.members.filter(p=>!excluded.has(p.id)&&(!selected.size||selected.has(p.id))),requests:D.requests.filter(r=>!excluded.has(r.owner)&&!excluded.has(r.host)&&(!selected.size||selected.has(r.owner)||selected.has(r.host)||(r.details?.participants||[]).some(a=>!a.external&&D.members.some(p=>selected.has(p.id)&&p.email?.toLowerCase()===a.email?.toLowerCase()))))};
}
export function resetStudioAnalytics(D){if(owner!==D.user.id){selected=new Set();historyKey='';historyData=null;historyError='';owner=D.user.id;}}
export function historySection(D){
 resetStudioAnalytics(D);
 const query=new URLSearchParams({studioHistoryPdf:'1'});for(const id of selected)query.append('member',String(id));
 return `<section class="studio-history"><div class="row"><h2>Studio attendance & incident history</h2><a class="btn primary" href="/api/portal?${query}" download>Export PDF</a></div>
 <details class="studio-filters" ${selected.size?'open':''}><summary>Filter members · ${selected.size?selected.size+' selected':'All members'}</summary><div class="studio-members">${D.members.map(p=>`<label class="check"><input type="checkbox" name="studioMemberFilter" value="${p.id}" ${selected.has(p.id)?'checked':''}>${esc(p.name)}</label>`).join('')}</div><div class="actions">${button('studioClearFilter','Clear selection')}${button('studioRefresh','Refresh history')}</div></details><div id="studio-history-list" aria-live="polite"></div></section>`;
}
export function toggleFilter(id,checked){if(checked)selected.add(Number(id));else selected.delete(Number(id));}
export function clearFilter(){selected.clear();}
function paint(){
 const el=$('#studio-history-list');if(!el)return;
 if(historyError){el.innerHTML='<p class="error">'+esc(historyError)+'</p>';return;}
 if(!historyData){el.innerHTML='<p class="muted">Loading session history…</p>';return;}
 el.innerHTML=historyData.bookings.map(r=>`<article class="studio-record"><div class="row"><h3>${esc(r.title||'Studio booking')}</h3><span class="tag">${esc(r.status)}</span></div><p class="muted">#${r.id} · ${esc(r.requester)} · ${esc(r.group||'')}</p><dl><dt>Reserved</dt><dd>${stamp(r.scheduled_start)} - ${stamp(r.scheduled_end)}</dd><dt>Session closed</dt><dd>${stamp(r.closed_at)}</dd><dt>Expected members</dt><dd>${names(r.expected)}</dd></dl><h4>Attendance (${r.attendance.length})</h4>${r.attendance.map(a=>`<div class="attendance-row"><b>${esc(a.name)}</b><small>In: ${stamp(a.checked_in)}</small><small>Out: ${stamp(a.checked_out)}</small></div>`).join('')||empty('No check-ins recorded.')}<h4>Reports (${r.reports.length})</h4>${r.reports.map(x=>`<div class="incident"><b>${esc(x.author||'Deleted account')} · ${stamp(x.created_at)}</b><p class="pre">${esc(x.description)}</p><small>Checked in at report time: ${names(x.present)}</small><small>Expected: ${names(x.expected)}</small>${x.has_photo?button('studioPhoto:'+x.id,'View photo'):''}</div>`).join('')||empty('No incidents reported.')}</article>`).join('')||empty('No studio bookings match this selection.');
}
export async function loadHistory(D,api,force=false){
 resetStudioAnalytics(D);const key=D.user.id+':'+[...selected].sort().join(',');
 if(historyKey===key&&!force&&(historyData||historyError||loading)){paint();return;}
 historyKey=key;historyData=null;historyError='';paint();
 const task=api({action:'studioHistory',members:[...selected]});loading=task;
 try{const result=await task;if(loading===task&&historyKey===key)historyData=result;}
 catch(err){if(loading===task&&historyKey===key)historyError=err.message;}
 finally{if(loading===task){loading=null;paint();}}
}
