import {check} from './db.mjs';

export const sessionLifetime=400*24*60*60; // Browser cap; renew on authenticated use.
export async function audit(db,person,category,event,page=null){
 await db.all('INSERT INTO audit_events(person,category,event,page) VALUES($1,$2,$3,$4)',[person,category,event,page]);
}
const actions=/^[a-zA-Z][a-zA-Z0-9]{0,47}$/;
const pages=new Set(['dashboard','bookings','equipment','appointments','requests','notifications','resources','admin','settings','groups','announcements','analytics','login']);
export async function logInteractions(db,user,data){
 check(data.consent===true&&Array.isArray(data.events)&&data.events.length>0&&data.events.length<=30,'Invalid diagnostics batch.',400);
 const rows=data.events.filter(e=>typeof e?.event==='string'&&actions.test(e.event)&&pages.has(e.page));
 if(!rows.length)return {};
 const rate=await db.one("SELECT count(*)::int AS n FROM audit_events WHERE person=$1 AND category='interaction' AND occurred_at>now()-interval '1 minute'",[user.id]);
 if(rate.n>=120)return {};
 const batch=rows.slice(0,120-rate.n);
 await db.all("INSERT INTO audit_events(person,category,event,page) SELECT $1,'interaction',event,page FROM unnest($2::text[],$3::text[]) t(event,page)",[user.id,batch.map(e=>e.event),batch.map(e=>e.page)]);
 return {};
}
