import {check,transaction,digest,token} from './db.mjs';
import {string,emailAddress} from './members.mjs';
import {participantSQL} from './studio.mjs';

export async function intake(d,ip,origin){
 const forgot=d.action==='forgot';
 const email=forgot?emailAddress(d.email):null;
 if(forgot)check(process.env.RESEND_API_KEY&&process.env.MAIL_FROM&&origin,'Email recovery unavailable. Contact the president.',503);
 const link=await transaction(async db=>{
  await db.all('DELETE FROM limits WHERE until_time<=now()');
  for(const key of [d.action+ip,...(forgot?['forgot:'+email]:[])]){
   const hit=await db.one("INSERT INTO limits VALUES($1,1,now()+interval '15 minutes') ON CONFLICT(bucket) DO UPDATE SET attempts=limits.attempts+1 RETURNING attempts",[digest(key)]);
   if(hit.attempts>(key.startsWith('forgot:')?3:12)){check(forgot,'Too many ideas. Please wait 15 minutes.',429);return;}
  }
  if(!forgot){
   check(['Topic','Guest','Question','Show idea'].includes(d.topic)&&!d.website,'Invalid suggestion.',400);
   await db.all('INSERT INTO ideas(topic,body,contact) VALUES($1,$2,$3)',[d.topic,string(d.body,'idea',1200),d.contact?emailAddress(d.contact):null]);return;
  }
  const code=token();
  const hit=await db.one("INSERT INTO recovery SELECT id,$1,now()+interval '30 minutes' FROM people WHERE email=$2 AND status='Active' ON CONFLICT(person) DO UPDATE SET hash=excluded.hash,expires=excluded.expires RETURNING person",[digest(code),email]);
  return hit?origin+'/login#invite='+code:null;
 });
 return link?async()=>{const {sendInvitation}=await import('./delivery.mjs');if(!await sendInvitation(email,link,{subject:'Reset your RDL password',text:'Choose a new password within 30 minutes. This link can be used once.\n\n'+link+'\n\nIf you did not request this, ignore this email.'}))console.warn('Recovery email not accepted');}:null;
}
export const producer=u=>u.president||u.permissions.includes('production')||u.teams?.includes('Editorial & Production');
export const episodes=`SELECT r.id,r.owner,r.starts,r.ends,r.details->>'title' title,r.details->>'group' AS programme,
 coalesce(h.stage,0) stage,coalesce(h.drive,'') drive,c.checklist, ${participantSQL()} as attending,
 (select json_agg(json_build_object('name',v.name,'left',a.checked_out is not null)) from studio_attendance a join people v on v.id=a.person where a.request=r.id) as present
 FROM requests r JOIN people p ON p.id=$1 LEFT JOIN productions h ON h.request=r.id LEFT JOIN prep c ON c.request=r.id AND c.person=p.id
 WHERE r.kind='Studio' AND r.status='Confirmed' AND (p.president OR 'production'=ANY(p.permissions) OR 'Editorial & Production'=ANY(p.teams) OR ${participantSQL()} OR r.details->>'group'=ANY(p.shows)) ORDER BY r.starts DESC`;
export async function hub(db,u,d){
 if(d.action==='ideaDone'){check(u.president);await db.all('UPDATE ideas SET done=NOT done WHERE id=$1',[d.id]);return {};}
 if(d.action==='bulk'){
  check(u.president&&Array.isArray(d.ids)&&d.ids.length>0&&d.ids.length<=100&&d.ids.every(Number.isSafeInteger));
  const field=d.field;
  if(field==='notify'){
   const message=string(d.notice,'notification',250);
   await db.all("INSERT INTO notifications(person,message) SELECT id,$1 FROM people WHERE id=ANY($2::int[]) AND status='Active' AND NOT analytics_excluded",[message,d.ids]);
   await db.all("INSERT INTO jobs(kind,person,payload) SELECT 'push',id,$1 FROM people WHERE id=ANY($2::int[]) AND status='Active' AND NOT analytics_excluded",[{title:'RDL',body:'New team update',url:'/notifications'},d.ids]);
   return {message:'Notifications queued.'};
  }
  check(['permissions','teams','shows'].includes(field));
  const value=string(d.value,'assignment',100);
  if(field==='permissions')check(['booking','studio','equipment','announcements','production','requestStudio','requestEquipment','noStudio','noEquipment'].includes(value));
  else check(value!=='Executive Board'&&await db.one('SELECT 1 FROM people WHERE $1=ANY('+field+')',[value]));
  const results=await db.all('UPDATE people SET '+field+'=array_remove('+field+',$1::text)'+(d.remove?'':'||ARRAY[$1::text]')+' WHERE id=ANY($2::int[]) AND NOT president AND NOT analytics_excluded RETURNING id',[value,d.ids]);
  return {message:results.length+' profiles updated.'};
 }
 const r=await db.one(`SELECT r.owner,r.starts,r.ends,${participantSQL()} as attending,(r.details->>'group'=ANY(p.shows)) as assigned,coalesce(h.stage,0) stage FROM requests r JOIN people p ON p.id=$2 LEFT JOIN productions h ON h.request=r.id WHERE r.id=$1 AND r.kind='Studio' AND r.status='Confirmed'`,[d.id,u.id]);
 check(r&&(producer(u)||r.attending||r.assigned));
 if(d.action==='prep'){
  check(Array.isArray(d.list)&&d.list.length===3&&d.list.every(x=>typeof x==='boolean'));
  await db.all('INSERT INTO prep VALUES($1,$2,$3) ON CONFLICT(request,person) DO UPDATE SET checklist=excluded.checklist',[d.id,u.id,d.list]);return {};
 }
 check(producer(u)||r.owner===u.id);
 if(d.action==='driveLink'){
  const url=string(d.url,'Google Drive link',900,false);
  check(!url||/^https:\/\/(docs|drive)\.google\.com\//i.test(url),'Use a Google Drive or Docs link.',400);
  await db.all('INSERT INTO productions(request,drive) VALUES($1,$2) ON CONFLICT(request) DO UPDATE SET drive=excluded.drive,updated_at=now()',[d.id,url]);return {};
 }
 check((d.stage===r.stage+1&&r.stage>=2&&r.stage<6)||(r.stage<2&&d.stage===2&&r.ends<=new Date()),'Refresh this episode before continuing.',409);
 await db.all('INSERT INTO productions(request,stage) VALUES($1,$2) ON CONFLICT(request) DO UPDATE SET stage=excluded.stage,updated_at=now()',[d.id,d.stage]);return {};
}
