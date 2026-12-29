import {driveRoster} from '../server/drive.mjs';
import {audit,sessionLifetime,logInteractions} from '../server/security.mjs';
import {studioReads} from '../server/studio.mjs';
import {readOperations} from '../server/operations.mjs';
import {waitUntil} from '@vercel/functions';
import {check,PortalError,transaction} from '../server/db.mjs';
import {session,signIn} from '../server/members.mjs';
import {overview,change} from '../server/portal.mjs';
import {canonicalPortalOrigin,requestPortalOrigin} from '../server/origin.mjs';



const cookie='__Host-rdl';
function setLogin(res,key){
  const lifetime=key?sessionLifetime:0;
  res.setHeader('Set-Cookie',[
    cookie+'='+key+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+lifetime,
    '__Host-rdl-menu='+(key?'1':'')+'; Path=/; Secure; SameSite=Lax; Max-Age='+lifetime
  ]);
}
export default async function handle(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('X-Content-Type-Options','nosniff');
  function json(body,status=200){
    res.statusCode=status;
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(JSON.stringify(body));
  }
  try {
    const origin=requestPortalOrigin(req.headers.host);
    check(origin && process.env.DATABASE_URL,'Member access is awaiting database setup.',503);
    const url=new URL(req.url,origin);
    const key=(req.headers.cookie||'').split(/;\s*/).find(pair=>pair.startsWith(cookie+'='))?.slice(cookie.length+1);
    if(req.method==='GET'){
      if(url.searchParams.has('driveSync'))return json(await transaction(db=>driveRoster(db,req.headers.authorization),false),200);
      if(url.searchParams.has('worker')){
        check(process.env.CRON_SECRET && req.headers.authorization==='Bearer '+process.env.CRON_SECRET);
        const {deliver}=await import('../server/delivery.mjs');
        await transaction(async db=>{await db.all("DELETE FROM audit_events WHERE occurred_at<now()-interval '90 days'");}).catch(()=>console.warn("Audit retention unavailable."));
        await deliver(null,false,true);
        return json({ok:true});
      }
      if(url.searchParams.has('avatar')){
        const photo=await transaction(async db=>{
          const user=await session(db,key);check(!user.must_change_password);
          const id=Number(url.searchParams.get('avatar')),version=url.searchParams.get('v');
          check(Number.isSafeInteger(id)&&id>0&&/^[a-f0-9]{32}$/.test(version||''),'Invalid photo.',400);
          return db.one(`SELECT profile_photo FROM people p WHERE p.id=$1 AND md5(p.profile_photo)=$2
          AND (p.id=$3 OR (p.status='Active' AND NOT p.must_change_password) OR EXISTS(SELECT 1 FROM direct_messages WHERE (sender=$3 AND recipient=p.id) OR (recipient=$3 AND sender=p.id)))`,[id,version,user.id]);
        },false);
        check(photo?.profile_photo,'Photo unavailable.',404);
        const match=photo.profile_photo.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);check(match,'Photo unavailable.',404);
        res.setHeader('Content-Type',match[1]);return res.end(Buffer.from(match[2],'base64'));
      }
      const pdf=url.searchParams.get('confirmation'),studioPdf=url.searchParams.has('studioHistoryPdf');
      const result=await transaction(async db=>{
        const user=await session(db,key);
        if(pdf||studioPdf)check(!user.must_change_password,'Change your temporary password first.',403);
        if(studioPdf)return (await import('../server/studio-pdf.mjs')).studioPdf(db,user,url.searchParams.getAll('member'));
        return pdf?(await import('../server/confirmation.mjs')).confirmation(db,user,Number(pdf)):overview(db,user);
      },false);
      if(key)setLogin(res,key);
      if(!pdf&&!studioPdf) return json(result);
      res.setHeader('Content-Type','application/pdf');
      res.setHeader('Content-Disposition',studioPdf?'attachment; filename="RDL-Studio-Analytics.pdf"':'attachment; filename="RDL-Booking-'+Number(pdf)+'.pdf"');
      return res.end(result);
    }
    check(req.method==='POST','Method not allowed.',405);
    check(req.headers.origin===origin && req.headers['content-type']?.split(';')[0]==='application/json');
    const data=req.body;
    check(data && typeof data.action==='string' && JSON.stringify(data).length<=(data.action==='chatSend'?2900000:65536),'Invalid input.',400);
    if(['forgot','idea'].includes(data.action)){
      const {intake}=await import('../server/hub.mjs');
      const send=await intake(data,req.headers['x-vercel-forwarded-for']||req.socket.remoteAddress,canonicalPortalOrigin());
      if(send)waitUntil(send());
      return json({ok:true});
    }
    if(['login','activate'].includes(data.action)){
      const ip=req.headers['x-vercel-forwarded-for']||req.socket.remoteAddress;
      setLogin(res,await signIn(data,ip));
      return json({ok:true});
    }
    const read=[...readOperations,...studioReads].includes(data.action);
    const result=await transaction(async db=>{
      const user=await session(db,key);
      if(data.action==='logInteractions'){check(!user.must_change_password);return logInteractions(db,user,data);}
      const result=await change(db,user,data,origin,key,canonicalPortalOrigin());
      if(!read)await audit(db,user.id,['signout','changePassword','setTemporaryPassword','disable','invite','deleteMember'].includes(data.action)?'security':'action',data.action);
      return result;
    },!read);
    if(data.action==='signout') setLogin(res,'');else if(key)setLogin(res,key);
    if(['sendInvite','batchInvite'].includes(data.action)){
      const {sendInvitation}=await import('../server/delivery.mjs');
      check(await sendInvitation(result.recipient,result.invite,data.action==='batchInvite'?undefined:{subject:result.subject,text:result.text}),
        'Email was not accepted by Resend. Check the RDL email connection and try again. Your draft is still available.',502);
      return json({message:'Invitation email accepted for delivery.'});
    }
    if(process.env.VERCEL==='1'&&result.wake)waitUntil(import('../server/studio-reminders.mjs').then(m=>m.scheduleWakeups(result.wake)).catch(()=>console.warn('Reminder scheduling unavailable')));
    if(['bulk','request','decide','emailMember','retryDelivery','announce','chatSend','assetReport','studioCheckout'].includes(data.action)) {
      if(process.env.VERCEL==='1'&&result.kind==='Studio'&&result.status==='Confirmed')
        waitUntil(import('../server/studio-reminders.mjs').then(m=>m.scheduleWakeups(result.id)).catch(err=>console.error('Studio timer unavailable',err.name,err.statusCode)));
      const task=import('../server/delivery.mjs').then(({deliver})=>deliver(result.id&&['request','decide','studioCheckout'].includes(data.action)?result.id:null,data.action==='retryDelivery')).catch(()=>console.warn('Pending delivery will be retried.'));
      // Delivery is durable and must not postpone the request completion animation.
      if(process.env.VERCEL==='1')waitUntil(task);else await task;
    }
    return json(result);
  } catch(error) {
    if(error instanceof PortalError){
      if(error.status===401) setLogin(res,'');
      return json({error:error.message},error.status);
    }
    if(['22P02','22003','22007'].includes(error.code)) return json({error:'Invalid form value.'},400);
    console.error('Portal error',error.code||error.name);
    json({error:'Unable to complete this request. Please try again.'},500);
  }
}
