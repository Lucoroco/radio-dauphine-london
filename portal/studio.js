import {compressPhoto} from './photo.js';
import {$,esc,button,modal,form,area,submit,short,time,empty,london} from './ui.js';
const stamp=v=>v?london(v,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'}):'Not recorded';
const names=arr=>(arr||[]).map(p=>esc(p.name)+(p.external?' (guest)':'')).join(', ')||'None recorded';
let current,selected=new Set(),historyKey='',historyData=null,historyError='',loading=null,owner=null;
// All session times are absolute instants. Only their display is localised.
export function studioBannerState(r,now=Date.now()){
 const start=Date.parse(r.starts),end=Date.parse(r.ends);
 if(!Number.isFinite(start)||!Number.isFinite(end))return null;
 if(!r.closed_at&&now<start&&start-now<=2*3600000)return {type:'upcoming',minutes:Math.ceil((start-now)/60000)};
 if(!r.closed_at&&start<=now&&now<end)return {type:'live',minutes:Math.ceil((end-now)/60000)};
 if(start<=now&&r.checked_in&&!r.checked_out&&now-Date.parse(r.closed_at||r.ends)<86400000)return {type:'ended',minutes:0};
 return null;
}
export function localStudioTimes(r,zone=Intl.DateTimeFormat().resolvedOptions().timeZone){
 const options={weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
 const fmt=(v,timeZone)=>new Date(v).toLocaleString('en-GB',{...options,timeZone});
 const londonRange=fmt(r.starts,'Europe/London')+' - '+fmt(r.ends,'Europe/London');
 const localRange=fmt(r.starts,zone)+' - '+fmt(r.ends,zone);
 return {london:londonRange,local:localRange===londonRange?'':localRange};
}
export function liveBanner(D){
 const main=$('.workspace main');if(!main)return;
 let host=$('#studio-live');if(!host){host=document.createElement('div');host.id='studio-live';main.prepend(host);}
 current=D;
 const now=Date.now();
 const rows=(D.live_sessions||[]).map(r=>({r,state:studioBannerState(r,now)})).filter(x=>x.state);
 const signature=JSON.stringify(rows.map(({r,state})=>[r.id,r.title,r.checked_in,r.checked_out,r.starts,r.ends,r.closed_at,state]));
 if(host.dataset.signature===signature)return;
 host.dataset.signature=signature;
 host.innerHTML=rows.map(({r,state})=>{
  const min=state.minutes,active=state.type==='live',upcoming=state.type==='upcoming';
  const times=localStudioTimes(r);
  const label=upcoming?'UPCOMING · Starts in '+min+' min':active?'LIVE · '+min+' min left':'Session ended';
  return `<section class="live-banner ${upcoming?'upcoming':active&&min<=10?'ending':''}" aria-label="Studio session"><div class="live-info"><span class="live-wave" aria-hidden="true"><img src="/portal/icon-192.png" alt=""></span><div><strong>${label}</strong><b>${esc(r.title||'Studio recording')}</b><small>${esc(times.london)} London time${times.local?' · '+esc(times.local)+' your device time':''}</small><small>${upcoming?'Check-in opens automatically at the reserved start time.':r.checked_out?'Checked out at '+time(r.checked_out):r.checked_in?'Checked in at '+time(r.checked_in):'Check in on arrival'}${active&&min<=10?' · Please tidy and release the studio.':''}</small></div></div><div class="live-actions">${button('mode:'+r.id,'Studio mode')}${active&&!r.checked_in?button('studioCheckin:'+r.id,'Check-in','','check'):''}${!upcoming&&r.checked_in&&!r.checked_out?button('studioCheckout:'+r.id,'Check-out','','logout'):''}${active?button('studioReport:'+r.id,'Report'):''}</div></section>`;

 }).join('');
}
setInterval(()=>{if(current&&$('#studio-live')&&!document.hidden)liveBanner(current)},10000);
let reportCamera=null,reportGeneration=0;
function stopReportCamera(){reportGeneration++;reportCamera?.getTracks().forEach(t=>t.stop());reportCamera=null;}
if(typeof document!=='undefined'){
 const dialog=$('dialog');
 dialog?.addEventListener('close',stopReportCamera);
 if(dialog)new MutationObserver(()=>{if(!dialog.querySelector('#report-video'))stopReportCamera();}).observe(dialog,{childList:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopReportCamera();});
 window.addEventListener('pagehide',stopReportCamera);
}
export function reportPhoto(f){return f?.dataset.reportPhoto||'';}
export function reportForm(id){
 stopReportCamera();
 modal('Report a studio issue',form('studioReport:'+id,area('description','What happened?','','required maxlength="2000" rows="5"')+
 '<div class="report-camera"><video id="report-video" playsinline muted autoplay hidden></video><img id="report-preview" alt="Captured report photo" hidden><div class="actions"><button type="button" class="btn" id="report-start">Take a photo</button><button type="button" class="btn primary" id="report-capture" hidden>Capture photo</button><button type="button" class="btn" id="report-remove" hidden>Remove photo</button></div><p id="report-camera-status" role="status"></p></div><small>A photo is optional. Your report will be linked to this session.</small>',submit('Submit report')));
 const f=$('dialog form'),video=$('#report-video'),preview=$('#report-preview'),start=$('#report-start'),capture=$('#report-capture'),remove=$('#report-remove'),status=$('#report-camera-status');
 start.onclick=async()=>{
  stopReportCamera();const generation=reportGeneration;start.disabled=true;status.textContent='Opening camera…';
  try{
   const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   if(generation!==reportGeneration||!video.isConnected||!$('dialog').open){stream.getTracks().forEach(t=>t.stop());return;}
   reportCamera=stream;video.srcObject=stream;video.hidden=false;preview.hidden=true;
   await video.play();capture.hidden=false;status.textContent='Frame the problem and capture the photo.';
  }catch{stopReportCamera();video.hidden=true;capture.hidden=true;preview.hidden=!f.dataset.reportPhoto;status.textContent='Camera unavailable. Allow camera access or submit your report without a photo.';}
  finally{start.disabled=false;}
 };
 capture.onclick=async()=>{
  if(!video.videoWidth)return;
  capture.disabled=true;
  try{
   const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;canvas.getContext('2d').drawImage(video,0,0);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));
   f.dataset.reportPhoto=await compressPhoto(blob,{max:900});
   preview.src=f.dataset.reportPhoto;preview.hidden=false;remove.hidden=false;start.textContent='Retake photo';status.textContent='Photo ready.';
  }catch{status.textContent='Could not capture photo. Please try again.';}
  finally{stopReportCamera();video.srcObject=null;video.hidden=true;capture.hidden=true;capture.disabled=false;}
 };
 remove.onclick=()=>{stopReportCamera();delete f.dataset.reportPhoto;preview.removeAttribute('src');preview.hidden=true;remove.hidden=true;video.hidden=true;capture.hidden=true;start.textContent='Take a photo';status.textContent='';};
}
export const compressReport=file=>compressPhoto(file,{max:900});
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
 el.innerHTML=historyData.bookings.map(r=>`<article class="studio-record"><div class="row"><h3>${esc(r.title||'Studio booking')}</h3><span class="tag">${esc(r.status)}</span></div><p class="muted">${esc(r.requester)} · ${esc(r.group||'')}</p><dl><dt>Reserved</dt><dd>${stamp(r.scheduled_start)} - ${stamp(r.scheduled_end)}</dd><dt>Session closed</dt><dd>${stamp(r.closed_at)}</dd><dt>Expected members</dt><dd>${names(r.expected)}</dd></dl><h4>Attendance (${r.attendance.length})</h4>${r.attendance.map(a=>`<div class="attendance-row"><b>${esc(a.name)}</b><small>In: ${stamp(a.checked_in)}</small><small>Out: ${stamp(a.checked_out)}</small></div>`).join('')||empty('No check-ins recorded.')}<h4>Reports (${r.reports.length})</h4>${r.reports.map(x=>`<div class="incident"><b>${esc(x.author||'Deleted account')} · ${stamp(x.created_at)}</b><p class="pre">${esc(x.description)}</p><small>Checked in at report time: ${names(x.present)}</small><small>Expected: ${names(x.expected)}</small>${x.has_photo?button('studioPhoto:'+x.id,'View photo'):''}</div>`).join('')||empty('No incidents reported.')}</article>`).join('')||empty('No studio bookings match this selection.');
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
