import {canonicalPortalOrigin} from './origin.mjs';
import {sendPush} from './push.mjs';
import {transaction,digest} from './db.mjs';

import {GoogleAuth} from 'google-auth-library';

async function syncCalendar(job) {
  const request = await transaction(({one})=>one('SELECT * FROM requests WHERE id=$1',[job.request]),false);
  if(!request || !['Studio','Appointment'].includes(request.kind)) return;
  const auth=new GoogleAuth({credentials:JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON),
    scopes:['https://www.googleapis.com/auth/calendar.events']});
  const api=await auth.getClient();
  const url='https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(process.env.GOOGLE_CALENDAR_ID)+'/events';
  const id='bd1a0'+request.id;
  const send=async(method,path,data)=>api.request({url:url+path,method,data,timeout:6000,retry:false});
  if(request.status!=='Confirmed'){
    try { await send('DELETE','/'+id); }
    catch(error){ if(![404,410].includes(error.response?.status)) throw error; }
    return;
  }
  const body={status:'confirmed',summary:'RDL · '+(request.kind==='Appointment'?'Appointment':'Studio recording')+' #'+request.id,visibility:'private',
    ...(request.kind==='Appointment'?{transparency:'transparent'}:{}),
    start:{dateTime:request.starts.toISOString()},end:{dateTime:request.ends.toISOString()}};
  try { await send('PUT','/'+id,body); }
  catch(error){
    if(error.response?.status!==404) throw error;
    await send('POST','',{id,...body});
  }
}
// A shared, public RDL logo (not a tracking image). Preserve the plain-text
// alternative, escape edited text, and turn HTTPS links into clickable links.
const htmlEscape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function brandedEmail(text){
  const content=String(text).split(/(https:\/\/[^\s<>"']+)/g).map((part,i)=>{
    const escaped=htmlEscape(part);
    return i%2?'<a href="'+escaped+'" style="color:#173ad1;word-break:break-all">'+escaped+'</a>':escaped.replace(/\r?\n/g,'<br>');
  }).join('');
  return '<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#f4f7fc;font-family:Arial,sans-serif;color:#102047">'+
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">'+
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #dce4ef;border-radius:16px">'+
    '<tr><td style="padding:24px 28px;border-bottom:1px solid #dce4ef">'+
    '<img src="https://rdl-dauphine.com/rdl-social.png" width="160" alt="Radio Dauphine London" style="display:block;width:160px;max-width:100%;height:auto"></td></tr>'+
    '<tr><td style="padding:28px;font-size:16px;line-height:1.6;overflow-wrap:anywhere">'+content+'</td></tr>'+
    '<tr><td style="padding:18px 28px;background:#f4f7fc;font-size:12px;color:#586884">Radio Dauphine London | Members Portal</td></tr>'+
    '</table></td></tr></table></body></html>';
}
export function dashboardLink(env=process.env){
  const origin=canonicalPortalOrigin(env);
  if(!origin)throw Error('Missing canonical portal origin');
  return origin+'/dashboard';
}
async function sendEmail(job){
  const person=await transaction(async ({one})=>{
    if(job.payload.confirmation && !await one("SELECT id FROM requests WHERE id=$1 AND revision=$2 AND status='Confirmed' AND ends>now()",[job.request,job.revision]))return null;
    return one('SELECT email,president,status FROM people WHERE id=$1',[job.person]);
  },false);
  if(!person?.email) return;
  const direct=job.kind==='direct';
  if(direct ? person.email!==job.payload.recipient : person.status!=='Active') return;
  const to=person.email;
  const text=job.payload.text||job.payload.message+'\n\n'+dashboardLink();
  const response=await fetch('https://api.resend.com/emails',{
    method:'POST',signal:AbortSignal.timeout(6000),
    headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json',
      'Idempotency-Key':'rdl-'+job.id},
    body:JSON.stringify({from:process.env.MAIL_FROM,to:[to],subject:job.payload.subject||'RDL · Request update',
      text,html:brandedEmail(text)})
  });
  if(!response.ok) throw Error('Email delivery failed');
}
// Invitation secrets are never persisted in the mail queue. Send only after the
// account transaction commits; retain the private manual link if delivery fails.
export async function sendInvitation(recipient,link,draft){
  if(!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) return false;
  try {
    const text=draft?.text||'Welcome to Radio Dauphine London!\n\nActivate your dashboard and choose your password using this private link (valid for 24 hours):\n'+link+'\n\nRadio Dauphine London';
    const response=await fetch('https://api.resend.com/emails',{
      method:'POST',signal:AbortSignal.timeout(6000),
      headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json',
        'Idempotency-Key':'rdl-invite-'+digest(link)},
      body:JSON.stringify({from:process.env.MAIL_FROM,to:[recipient],subject:draft?.subject||'Activate your RDL dashboard',
        text,html:brandedEmail(text)})
    });
    return response.ok;
  } catch { return false; }
}
async function claim(requestId=null, retry=false, scheduled=false){
  const mailReady=!!(process.env.RESEND_API_KEY && process.env.MAIL_FROM), calendarReady=!!(process.env.GOOGLE_CALENDAR_ID && process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  return transaction(async db=>{
    const reminders=mailReady?await db.all(`DELETE FROM jobs WHERE kind='reminder' AND due<=now() RETURNING *`):[];
    for(const job of reminders){
      const current=await db.one("SELECT id FROM requests WHERE id=$1 AND revision=$2 AND status='Confirmed' AND starts>now()",
        [job.request,job.revision]);
      if(current) await db.all("INSERT INTO jobs(kind,person,request,payload) VALUES('mail',$1,$2,$3)",
        [job.person,job.request,{message:'Upcoming studio booking #'+job.request+' · check your recording time'}]);
    }
    return db.all(`UPDATE jobs SET leased_until=now()+interval '2 minutes' WHERE id IN (
      SELECT id FROM jobs j WHERE (due<=now() OR ($5 AND kind='push' AND payload->>'reminder'='true' AND due<=now()+interval '12 hours') OR ($4 AND kind<>'reminder' AND NOT (kind='push' AND COALESCE(payload->>'reminder','false')='true'))) AND kind<>'reminder' AND (leased_until IS NULL OR leased_until<now())
        AND ((kind='push' AND attempts<8) OR (kind='calendar' AND $2) OR (kind IN ('mail','direct') AND $3))
        AND (kind<>'calendar' OR NOT EXISTS (SELECT 1 FROM jobs older WHERE older.kind='calendar' AND older.request=j.request AND older.id<j.id))
      ORDER BY (j.request IS NOT DISTINCT FROM $1::int) DESC,id LIMIT 50 FOR UPDATE SKIP LOCKED) RETURNING *`,[requestId,calendarReady,mailReady,retry,scheduled]);
  });
}
export async function deliver(requestId=null,retry=false,scheduled=false){
  const jobs=await claim(requestId,retry,scheduled);
  await Promise.all(jobs.map(async job=>{
    try {
      if(job.kind==='calendar') await syncCalendar(job);
      else if(job.kind==='push')await sendPush(job);
      else await sendEmail(job);
      await transaction(({all})=>all('DELETE FROM jobs WHERE id=$1',[job.id]));
    } catch {
      await transaction(({all})=>all(`UPDATE jobs SET attempts=attempts+1,leased_until=null,
        due=now()+interval '1 minute'*least(360,2^least(attempts,10)) WHERE id=$1`,[job.id]));
    }
  }));
}
