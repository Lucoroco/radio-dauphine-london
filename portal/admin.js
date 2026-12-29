import {$,esc,icon,button,solo,area,field,check,select,submit,form,modal,status,empty,title,day,time,today,short,hh,person,role} from './ui.js';
import {rows,can} from './requests.js';

export const roles=['Executive Board','Head of Show','Head of Team','Team Member','Active Member','Community Member'];
const grants={noStudio:'Restrict studio requests (overrides role)',noEquipment:'Restrict equipment requests (overrides role)',requestStudio:'Request studio only',requestEquipment:'Request equipment only',production:'Manage all productions',booking:'Request studio bookings and equipment',studio:'Manage studio requests and blocks',equipment:'Manage equipment loans',announcements:'Publish announcements'};
const eligible=p=>p.email&&p.roles.length;
export function directory(D){
 const states=['Active','Invited','Directory','Disabled'];
 const counts=[['Total',D.members.length],...states.map(s=>[s,D.members.filter(p=>p.status===s).length])];
 return title('Members',button('batch','Bulk actions')+button('refreshMembers','Refresh','','')+button('member','Add member','primary','plus'))+
 `<div class="metric-grid member-metrics">${counts.map(([t,n])=>`<div class="metric"><strong>${n}</strong><small>${t}</small></div>`).join('')}</div><div class="filters">${field('q','Search members','','search','placeholder="Name, show, team or email"')}
 ${select('role','Role',['All roles',...roles])}${select('access','Login status',['All accounts','Directory','Invited','Active','Disabled'])}</div>
 <section id="directory">${profiles(D.members)}</section>`;
}
const profiles=list=>list.length?list.map(p=>`<button class="entry" data-act="profile:${p.id}">${person(p)}<span class="stretch teams">${esc([...p.shows,...p.teams].join(' · '))}</span>${status(p.status)}${icon('arrow')}</button>`).join(''):empty('No matching members.');
export function filterMembers(D){
 const q=$('[name=q]').value.trim().toLowerCase(), r=$('[name=role]').value,a=$('[name=access]').value;
 $('#directory').innerHTML=profiles(D.members.filter(p=>(a==='All accounts'||p.status===a)&&(r==='All roles'||p.roles.includes(r))&&
 [p.name,p.position,p.email,...p.roles,...p.shows,...p.teams].join(' ').toLowerCase().includes(q)));
}
export function editMember(p={roles:[],shows:[],teams:[],permissions:[]}){
 const project=`<p>All members can receive a dashboard invitation. Login access and booking permissions are managed separately.</p>
 ${field('name','Full name',p.name)}${field('email','Login email',p.email,'email',p.president?'readonly':'')}
 ${p.email&&!p.president?'<small>Changing the email ends all sessions. Create a new login link after saving.</small>':''}
 ${field('position','Position',p.position,'text','placeholder="e.g. Head of News"')}
 <h3>Roles</h3><div class="grid">${roles.map(r=>check('roles',r,p.roles.includes(r),r)).join('')}</div>
 ${field('teams','Divisions',p.teams.join(' / '),'text','placeholder="Separate with /"')}
 ${field('shows','Shows',p.shows.join(' / '),'text','placeholder="Separate with /"')}
 ${p.president?'':`<h3>Extra permissions</h3>${Object.entries(grants).map(([v,k])=>check('permissions',k,p.permissions.includes(v),v)).join('')}`}`;
 modal(p.id?'Edit member':'Add member',form('saveMember:'+(p.id||''),project,submit('Save member')+(!p.id?submit('Save & prepare invitation','invite'):'')));
}
export function profile(D,p){
 const actions=(p.president?'':button('asMember:'+p.id,'View as member'))+button('member:'+p.id,'Edit profile')+
 (p.president?'':(eligible(p)?button('invite:'+p.id,p.status==='Active'?'Send reset link':p.status==='Invited'?'Renew invitation':'Create dashboard','primary','lock'):'')+
 (eligible(p)?button('setTemporaryPassword:'+p.id,'Set temporary password','','lock'):'')+
 (['Active','Invited'].includes(p.status)?button('disable:'+p.id,'Disable account','danger'):'')+
 (p.email&&D.integrations.mail?button('emailMember:'+p.id,'Send an email','','mail'):'')+button('deleteMember:'+p.id,'Delete member permanently','danger'));
 const history=D.activity.filter(a=>[a.person,a.actor].includes(p.id));
 const info=[p.email,p.roles.join(', '),p.teams.join(' / '),p.shows.join(' / '),p.permissions.map(k=>grants[k]).join(', ')].filter(Boolean).map(esc);
 modal(p.name,`<div class="row"><b>${esc(role(p))}</b>${status(p.status)}</div><p>${info.join('<br>')}</p><div class="actions">${actions}</div>
 ${!eligible(p)?'<small>Enter a login email and select a role to create a dashboard.</small>':''}
 <h3>Bookings, loans and meetings</h3>${rows(D.requests.filter(r=>r.owner===p.id||r.host===p.id))}
 <h3>Activity history</h3>${history.map(e=>`<p>${esc(e.message)}<small>${esc(e.actor_name)} · ${short(e.created_at)} · ${time(e.created_at)}</small></p>`).join('')||empty('No recent activity.')}`);
}
export function manage(action,p,mailConnected){
 if(action==='deleteMember')return modal('Permanently delete member',form(action+':'+p.id,
  `<h3>${esc(p.name)}</h3><p>This permanently removes the member’s profile, login, messages (including from other members’ inboxes), personal requests, associated activity and equipment records, notifications and access. Historical equipment checkout records involving this member are also removed. It cannot be undone. Other members’ requests remain. Cancel unfinished requests, return equipment and resolve open reports first.</p><p>Google Drive sharing and previously sent emails are not removed automatically.</p>`+field('confirmation','Type DELETE to confirm','','text','required pattern="DELETE" autocomplete="off"'),
  '<button type="submit" class="btn danger">Delete member permanently</button>'));
 if(action==='emailMember')return modal('Email '+p.name,form(action+':'+p.id,`<p>To ${esc(p.email)}</p>`+field('subject','Subject')+area('text','Message','','required'),submit('Send email')));
 const inviting=action==='invite';
 modal(inviting?(p.status==='Active'?'Reset member password':'Create member dashboard'):'Disable account',form(action+':'+p.id,
 `<h3>${esc(p.name)}</h3><p>${esc(p.email)}</p><p>${inviting?'Verify the recipient email before continuing. This replaces any current credentials. The invitation expires in 24 hours and lets the member choose a password.':'Existing sessions and pending invitations will stop working. The profile and history will be kept.'}</p>`,
 inviting?submit(p.status==='Active'?'Reset password & prepare email':'Prepare invitation email'):submit('Disable account')));
}
export function settings(D){
 const s=D.settings,I=D.integrations;
 return title('Portal settings')+`<div class="split"><section><h2>Studio access</h2>${form('settings',
 field('studio','Studio name',s.studio)+`<div class="grid">${field('opening','Open from',hh(s.opening),'time','required step="1800"')+field('closing','Close at',hh(s.closing),'time','required step="1800"')}</div>`+
 area('instructions','Access instructions on confirmations',s.instructions)+area('guidelines','Studio guidelines',s.guidelines),submit('Save settings'))}</section>
 <div><section><h2>Connections</h2><p>Notification emails ${status(I.mail?'Configured':'Not configured')}</p><p>Google Calendar ${status(I.calendar?'Configured':'Not configured')}</p><small>Configured means credentials are present; delivery is not independently verified.</small><small>${I.pending??0} pending deliveries · ${I.retries} awaiting retry</small>${I.pending?button('retryDelivery','Retry deliveries','primary','mail'):''}</section>
 <section><h2>Recent changes</h2>${D.activity.slice(0,6).map(a=>`<p>${esc(a.message)}<small>${esc(a.actor_name)} · ${short(a.created_at)}</small></p>`).join('')}</section></div></div>`;
}
export function resources(D){
 const s=D.settings,R=D.resources||{};
 const external=(url,label)=>'<a class="btn" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+label+'</a>';
 const links=R.folders?.length?'<section><h2>RDL Drive folders</h2><p>Open your authorised folders with your approved personal Google account.</p><div class="actions">'+R.folders.map(f=>external(f.url,esc(f.name))).join('')+'</div></section>':R.drive?'<section><h2>Shared Drive</h2><p>Open the RDL documents using your authorised Google account.</p><div class="actions">'+external(R.drive,'Open Members Drive')+(R.boardDrive?external(R.boardDrive,'Executive Board Drive'):'')+'</div></section>':'';
 const calendar=R.calendar?'<section><h2>Google Calendar</h2><p>The RDL calendar includes studio bookings and confirmed appointments. Automatic synchronisation requires a configured Google connection.</p>'+external(R.calendar,'Open Google Calendar')+'</section>':'';
 return title('Resources',can(D.user,'announcements')?button('announce','Edit announcement','primary','mail'):'')+links+calendar+
 `<section><h2>${esc(s.studio)}</h2><p>Daily from ${hh(s.opening)} to ${hh(s.closing)} London time. Choose a start time on the hour or half hour. Include everyone attending the session. For more than two hours, explain why you need extra time.</p><p>Wait for approval before travelling to the studio.</p><p class="pre">${esc(s.guidelines)}</p></section>`+
 ((D.user.president||D.requests.some(r=>r.kind==='Studio'&&r.status==='Confirmed'&&(r.owner===D.user.id||r.details?.participants?.some(p=>!p.external&&p.email?.toLowerCase()===D.user.email?.toLowerCase()))))?'<section><h2>Booking confirmations</h2><p>Select a confirmed recording to generate its PDF.</p>'+rows(D.requests.filter(r=>r.kind==='Studio'&&r.status==='Confirmed'&&(D.user.president||r.owner===D.user.id||r.details?.participants?.some(p=>!p.external&&p.email?.toLowerCase()===D.user.email?.toLowerCase()))),'No confirmed recordings.')+'</section>':'');
}
export function notifications(D){
 return title('Notifications',button('read','Mark all as read','','check'))+(location.pathname==='/portal/preview.html'?'':'<section><h2>Phone notifications</h2><p data-push-state role="status">Checking this device…</p><button type="button" class="btn primary" data-act="enablePush" hidden>Enable notifications</button></section>')+'<section>'+(
 D.notifications.map(n=>`<div class="entry ${n.seen?'':'fresh'}"><button class="bare stretch" data-act="notice:${n.id}">${esc(n.message)}<small>${short(n.created_at)} · ${time(n.created_at)}</small></button>${button('read:'+n.id,n.seen?'Mark unread':'Mark read')}</div>`).join('')||empty('You’re all caught up.'))+'</section>';
}
