import {queuePush} from './push.mjs';
import {check} from './db.mjs';
import {count,release} from './requests.mjs';
import {string} from './members.mjs';

// Booking access is derived from the authenticated account, never the incoming form.
export const participantSQL=(r='r',person='p')=>`(${r}.owner=${person}.id OR EXISTS(
 SELECT 1 FROM jsonb_array_elements(COALESCE(${r}.details->'participants','[]'::jsonb)) t
 WHERE t->>'external' IS DISTINCT FROM 'true' AND lower(t->>'email')=lower(${person}.email)))`;
export const studioReads=['studioPulse','studioHistory','studioPhoto'];
export const studioActions=[...studioReads,'studioCheckin','studioCheckout','studioReport'];
const id=v=>count(v,2147483647);
const validPhoto=photo=>typeof photo==='string' && photo.length<=48000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo) && Buffer.from(photo.split(',')[1],'base64').subarray(0,3).equals(Buffer.from([255,216,255]));
async function expected(db,request){
 return db.all(`SELECT p.id,p.name,p.analytics_excluded FROM people p JOIN requests r ON r.id=$1 WHERE ${participantSQL()} ORDER BY p.name`,[request]);
}
export async function studioAction(db,user,data){
 const action=data.action;
 if(action==='studioPulse'){
  const row=await db.one(`SELECT r.ends,r.status,(SELECT json_agg(json_build_object('name',v.name,'left',a.checked_out is not null) ORDER BY a.checked_in) FROM studio_attendance a JOIN people v ON v.id=a.person WHERE a.request=r.id) AS present
    FROM requests r JOIN people p ON p.id=$2 WHERE r.id=$1 AND r.kind='Studio' AND ${participantSQL()}`,[id(data.id),user.id]);
  check(row);return row;
 }
 if(action==='studioHistory')return studioHistory(db,user,data.members);
 if(action==='studioPhoto'){
  check(user.president);
  const row=await db.one(`SELECT x.photo FROM studio_reports x JOIN requests r ON r.id=x.request JOIN people p ON p.id=r.owner
    LEFT JOIN people a ON a.id=x.author WHERE x.id=$1 AND NOT p.analytics_excluded AND NOT COALESCE(a.analytics_excluded,false)`,[id(data.id)]);
  check(row?.photo,'Photo not available.',404);return row;
 }
 const r=await db.one(`SELECT r.*,s.closed_at,s.scheduled_end,clock_timestamp() AS actual
 FROM requests r JOIN people p ON p.id=$2 LEFT JOIN studio_sessions s ON s.request=r.id
 WHERE r.id=$1 AND r.kind='Studio' AND r.status='Confirmed' AND ${participantSQL()}`,[id(data.id),user.id]);
 check(r,'You are not assigned to this confirmed studio booking.');
 const a=await db.one('SELECT * FROM studio_attendance WHERE request=$1 AND person=$2',[r.id,user.id]);
 const live=!r.closed_at&&r.actual>=r.starts&&r.actual<r.ends;
 const late=action==='studioCheckout'&&a&&!a.checked_out&&(r.closed_at||r.actual>=r.ends)&&(+r.actual-+(r.closed_at||r.ends))<86400000;
 check(live||late,'This studio session is no longer live.',409);
 await db.all('INSERT INTO studio_sessions(request,scheduled_start,scheduled_end) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[r.id,r.starts,r.ends]);
 if(action==='studioCheckin'){
  check(!a,'Your check-in has already been recorded.',409);
  await db.all('INSERT INTO studio_attendance(request,person,checked_in) VALUES($1,$2,$3)',[r.id,user.id,r.actual]);
  await db.all('INSERT INTO productions(request,stage) VALUES($1,1) ON CONFLICT(request) DO UPDATE SET stage=greatest(productions.stage,1)',[r.id]);
  await queuePush(db,user.id,r.id,null,{title:'Forgot to check out?',body:'Please confirm your departure in Studio mode.',url:'/dashboard',reminder:true,departure:true,expires:+r.ends+3600000},new Date(+r.ends+120000));
  return {wake:r.id,message:'Check-in recorded.'};
 }
 if(action==='studioCheckout'){
  check(a&&!a.checked_out,'Check in first, or refresh if you have already checked out.',409);
  await db.all('UPDATE studio_attendance SET checked_out=$3 WHERE request=$1 AND person=$2',[r.id,user.id,r.actual]);
  if(user.id!==r.owner||r.closed_at)return {message:'Your check-out has been recorded.'};
  await db.all('UPDATE studio_sessions SET closed_at=$2,closed_by=$3 WHERE request=$1',[r.id,r.actual,user.id]);
  await db.all('INSERT INTO productions(request,stage) VALUES($1,2) ON CONFLICT(request) DO UPDATE SET stage=greatest(productions.stage,2)',[r.id]);
  if(r.actual<r.ends){
   const saved=await db.one('UPDATE requests SET ends=GREATEST(starts+interval \'1 millisecond\',$2::timestamptz),revision=revision+1 WHERE id=$1 RETURNING revision',[r.id,r.actual]);
   await db.all("DELETE FROM jobs WHERE request=$1 AND payload->>'departure' IS DISTINCT FROM 'true' AND (kind='reminder' OR (kind='push' AND payload->>'reminder'='true'))",[r.id]);
   await db.all('DELETE FROM notifications WHERE request=$1 AND created_at>now()',[r.id]);
   await db.all("INSERT INTO jobs(kind,request,revision) VALUES('calendar',$1,$2)",[r.id,saved.revision]);
   await release(db,r);
  }
  return {id:r.id,message:'Check-out recorded. Studio session closed.'};
 }
 check(action==='studioReport','Unknown studio action.',400);
 const description=string(data.description,'description',2000);
 const photo=data.photo||null;
 check(!photo||validPhoto(photo),'Choose a valid, smaller JPEG photo.',400);
 const all=await expected(db,r.id);
 const present=await db.all(`SELECT p.id,p.name FROM studio_attendance a JOIN people p ON p.id=a.person
 WHERE a.request=$1 AND a.checked_in<=$2 AND (a.checked_out IS NULL OR a.checked_out>$2) ORDER BY p.name`,[r.id,r.actual]);
 // Store a snapshot of actual checked-in members separately from the planned guest list.
 const planned=[...all.map(({id,name})=>({id,name})),...(r.details.participants||[]).filter(p=>p.external).map(p=>({name:p.first+' '+p.last,external:true}))];
 await db.all('INSERT INTO studio_reports(request,author,description,photo,created_at,present,expected) VALUES($1,$2,$3,$4,$5,$6,$7)',[r.id,user.id,description,photo,r.actual,JSON.stringify(present),JSON.stringify(planned)]);
 return {message:'Report submitted. Thank you.'};
}
export function memberSelection(values){
 check(values===undefined||Array.isArray(values)&&values.length<=200,'Invalid member filter.',400);
 return [...new Set((values||[]).map(id))];
}
export async function studioHistory(db,user,values,photos=false){
 check(user.president);
 const members=memberSelection(values);
 const excluded=new Set((await db.all('SELECT id FROM people WHERE analytics_excluded')).map(p=>p.id));
 const bookings=await db.all(`SELECT r.id,r.owner,r.status,r.starts,r.ends,r.details->>'title' AS title,r.details->>'group' AS "group",p.name AS requester,
 COALESCE(s.scheduled_start,r.starts) AS scheduled_start,COALESCE(s.scheduled_end,r.ends) AS scheduled_end,s.closed_at,
 COALESCE((SELECT json_agg(json_build_object('id',m.id,'name',m.name)) FROM people m WHERE NOT m.analytics_excluded AND ${participantSQL('r','m')}),'[]') AS expected,
 COALESCE((SELECT json_agg(json_build_object('id',m.id,'name',m.name,'checked_in',a.checked_in,'checked_out',a.checked_out) ORDER BY a.checked_in) FROM studio_attendance a JOIN people m ON m.id=a.person WHERE a.request=r.id AND NOT m.analytics_excluded),'[]') AS attendance,
 COALESCE((SELECT json_agg(json_build_object('id',x.id,'author',m.name,'author_id',x.author,'description',x.description,'created_at',x.created_at,'present',x.present,'expected',x.expected,'has_photo',x.photo IS NOT NULL${photos?",'photo',x.photo":""}) ORDER BY x.created_at) FROM studio_reports x LEFT JOIN people m ON m.id=x.author WHERE x.request=r.id AND NOT COALESCE(m.analytics_excluded,false)),'[]') AS reports
 FROM requests r JOIN people p ON p.id=r.owner LEFT JOIN studio_sessions s ON s.request=r.id
 WHERE r.kind='Studio' AND NOT p.analytics_excluded ORDER BY r.starts DESC,r.id DESC`);
 const out=bookings.filter(r=>!members.length||[r.owner,...r.expected.map(p=>p.id),...r.attendance.map(p=>p.id),...r.reports.map(p=>p.author_id)].some(p=>members.includes(p)));
 for(const r of out)for(const x of r.reports){x.present=x.present.filter(p=>!excluded.has(p.id));x.expected=x.expected.filter(p=>!excluded.has(p.id));}
 return {bookings:out};
}
