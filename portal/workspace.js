import {esc,icon,button,title,status,empty,short,time,when,london} from './ui.js';
import {rows,open,review,canRequest} from './requests.js';

export const pendingReview=(u,r)=>r.status==='Proposed'?r.owner===u.id||u.president:r.status==='Pending'&&review(u,r);
export const upcoming=(rs,now=Date.now())=>rs.filter(r=>r.status==='Confirmed'&&Date.parse(r.ends)>now).sort((a,b)=>Date.parse(a.starts)-Date.parse(b.starts));
export function metrics(D){
 const rs=D.requests.filter(r=>r.kind!=='Block');
 return {total:rs.length,pending:rs.filter(open).length,confirmed:rs.filter(r=>r.status==='Confirmed').length,cancelled:rs.filter(r=>r.status==='Cancelled').length};
}
export function memberCounts(members){
 return Object.fromEntries(['Active','Invited','Directory','Disabled'].map(s=>[s,members.filter(x=>x.status===s).length]));
}
export function groupsView(D){
 const u=D.user,groups=[...new Set([...u.shows,...u.teams])];
 const match=r=>r.owner===u.id||r.host===u.id||review(u,r);
 const cards=groups.map(g=>{
   const records=D.requests.filter(r=>r.details.group===g&&match(r));
   return '<section><div class="row"><h2>'+esc(g)+'</h2>'+status(u.shows.includes(g)?'Show':'Division')+'</div><p>'+esc(u.position||u.roles.join(' · '))+'</p><div class="actions">'+
     (canRequest(u,'Studio')?button('groupStudio:'+groups.indexOf(g),'View calendar','primary','mic'):'')+button('groupRequests:'+groups.indexOf(g),'View requests','','requests')+'</div><h3 class="subheading">Upcoming sessions</h3>'+rows(upcoming(records).slice(0,5),'No confirmed sessions for this workspace.')+'</section>';
 }).join('');
 return title('My team & show')+(cards||'<section>'+empty('No show or division assigned yet. Contact the president to update your profile.')+'</section>')+
  '<p class="muted small-note">Only requests you are authorised to view are shown here. Shared documents remain subject to Google Drive permissions.</p>';
}
export function announcementsView(D){
 const s=D.settings;
 return title('Announcements',D.user.president||D.user.permissions.includes('announcements')?button('announce','Publish announcement','primary','mail')+button('announceFlash','Send notification only','','notifications'):'')+
 '<section><div class="row"><h2>Latest RDL announcement</h2>'+ (s.announcement?status('Current'):'')+'</div>'+
 (s.announcement?'<p class="pre">'+esc(s.announcement)+'</p>':empty('No announcements at the moment.'))+'</section>';
}
export function analyticsData(D,now=Date.now()){
 const month=london(now,{year:'numeric',month:'2-digit'}).split('/').reverse().join('-');
 // Scheduled bookings are not proof that an episode was recorded or published.
 const studio=D.requests.filter(r=>r.kind==='Studio'&&r.status==='Confirmed');
 const current=studio.filter(r=>london(r.starts,{year:'numeric',month:'2-digit'}).split('/').reverse().join('-')===month);
 const hours=r=>(Date.parse(r.ends)-Date.parse(r.starts))/3600000;
 const sums={};for(const r of current){const g=r.details.group||'Unassigned';sums[g]=(sums[g]||0)+hours(r);}
 const counts={};for(const r of D.requests.filter(r=>r.kind!=='Block'))counts[r.status]=(counts[r.status]||0)+1;
 return {current:current.length,hours:current.reduce((s,r)=>s+hours(r),0),upcoming:upcoming(studio,now).length,groups:Object.entries(sums).sort((a,b)=>b[1]-a[1]),counts};
}
const number=n=>new Intl.NumberFormat('en-GB',{maximumFractionDigits:1}).format(n);
export function analytics(D){
 const a=analyticsData(D);
 const cards=[['Confirmed bookings this month',a.current],['Studio hours booked this month',number(a.hours)+' h'],['Upcoming recordings',a.upcoming],['Registered members',D.members.length]];
 return title('Activity analytics',button('printAnalytics','Print / save PDF','','download'))+
 '<p class="muted">Based on requests currently recorded in the portal. Confirmed bookings do not imply completed recordings or published episodes.</p><div class="metric-grid">'+cards.map(([t,n])=>'<div class="metric"><strong>'+esc(n)+'</strong><small>'+esc(t)+'</small></div>').join('')+'</div>'+
 '<section><h2>Studio hours by show / division · '+esc(london(Date.now(),{month:'long',year:'numeric'}))+'</h2>'+
 (a.groups.map(([g,h])=>'<div class="bar-row"><div class="row"><b>'+esc(g)+'</b><small>'+number(h)+' h</small></div><progress max="'+Math.max(a.hours,1)+'" value="'+h+'" aria-label="'+esc(g)+' studio hours"></progress></div>').join('')||empty('No confirmed studio bookings this month.'))+'</section>'+
 '<section><h2>Request status</h2>'+ (Object.entries(a.counts).map(([s,n])=>'<div class="entry"><span class="stretch">'+status(s)+'</span><b>'+n+'</b></div>').join('')||empty('No requests yet.'))+'</section>';
}
export function calendarEvent(r){
 const safe=s=>String(s??'').replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
 const dt=v=>new Date(v).toISOString().replace(/[-:]|\.\d{3}/g,'');
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//RDL//Members Portal//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH','BEGIN:VEVENT','UID:rdl-request-'+r.id+'@rdl-dauphine.com','DTSTAMP:'+dt(Date.now()),'DTSTART:'+dt(r.starts),'DTEND:'+dt(r.ends),'SUMMARY:'+safe('RDL · '+(r.details.title||r.kind)),'DESCRIPTION:'+safe('Confirmed RDL '+r.kind+' · London time'+(r.kind==='Studio'?' · Check in on arrival. Tidy up before leaving.':'')),'STATUS:CONFIRMED','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
