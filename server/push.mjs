import webpush from 'web-push';
import {ECDH} from 'node:crypto';
import {check,digest,transaction} from './db.mjs';

// Only established browser push endpoints. Prevent arbitrary server-side requests.
export function validSubscription(s){
  if(!s || typeof s.endpoint!=='string' || s.endpoint.length>2048) return false;
  try {
    const u=new URL(s.endpoint);
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash) return false;
    if(!['fcm.googleapis.com','updates.push.services.mozilla.com','push.services.mozilla.com','web.push.apple.com'].includes(u.hostname)
      && !u.hostname.endsWith('.push.apple.com')) return false;
    const k=s.keys;
    if(!k || !/^[A-Za-z0-9_-]{87}$/.test(k.p256dh)||! /^[A-Za-z0-9_-]{22}$/.test(k.auth))return false;
    const point=Buffer.from(k.p256dh,'base64url');
    if(point.length!==65||point[0]!==4||Buffer.from(k.auth,'base64url').length!==16)return false;
    ECDH.convertKey(point,'prime256v1',undefined,undefined,'uncompressed');
    return true;
  }catch{return false;}
}
export async function pushConfig(db,origin){
  let keys=await db.one('SELECT public_key FROM push_keys WHERE origin=$1',[origin]);
  if(!keys){
    const generated=webpush.generateVAPIDKeys();
    keys=await db.one('INSERT INTO push_keys(origin,public_key,private_key) VALUES($1,$2,$3) ON CONFLICT(origin) DO UPDATE SET origin=EXCLUDED.origin RETURNING public_key',
      [origin,generated.publicKey,generated.privateKey]);
  }
  return {publicKey:keys.public_key};
}
export async function subscribePush(db,user,data,origin,key){
  check(validSubscription(data.subscription),'Unsupported notification service. Try Safari or Chrome.',400);
  const s=data.subscription;
  check(await db.one('SELECT origin FROM push_keys WHERE origin=$1',[origin]),'Open the RDL app again.',409);
  await db.all(`INSERT INTO push_subscriptions(endpoint,origin,person,session_token,p256dh,auth)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(endpoint) DO UPDATE SET origin=EXCLUDED.origin,person=EXCLUDED.person,
    session_token=EXCLUDED.session_token,p256dh=EXCLUDED.p256dh,auth=EXCLUDED.auth,updated_at=now()`,
    [s.endpoint,origin,user.id,digest(key),s.keys.p256dh,s.keys.auth]);
  // Bound abandoned/rotated devices without affecting current subscription.
  await db.all(`DELETE FROM push_subscriptions WHERE person=$1 AND endpoint NOT IN
    (SELECT endpoint FROM push_subscriptions WHERE person=$1 ORDER BY updated_at DESC LIMIT 10)`,[user.id]);
  return {ok:true};
}
export function pushCopy(kind,status,reminder=false){
  if(reminder)return {title:'Recording reminder',body:'You have an upcoming studio session.',url:'/bookings'};
  if(kind==='Announcement')return {title:'New RDL announcement',body:'The RDL team has published an update.',url:'/announcements'};
  if(kind==='Waitlist')return {title:'Studio slot available',body:'Open RDL to check availability.',url:'/bookings'};
  const label=kind==='Studio'?'Studio booking':kind==='Street Interview'?'Street interview':kind==='Equipment'?'Equipment request':kind==='Appointment'?'Appointment':'Request';
  return {title:label+(status==='Pending'?' request':status?' '+status.toLowerCase():' update'),
    body:'Open RDL to view the details.',url:kind==='Appointment'?'/appointments':kind==='Equipment'?'/equipment':'/requests'};
}
export async function queuePush(db,person,request,revision,payload,due=null){
  await db.all(`INSERT INTO jobs(kind,person,request,revision,payload,due)
    SELECT 'push',$1,$2,$3,$4,COALESCE($5::timestamptz,now())
    WHERE $5::timestamptz IS NOT NULL OR EXISTS(SELECT 1 FROM push_subscriptions WHERE person=$1)`,[person,request,revision,payload,due]);
}
export async function sendPush(job){
  if(job.payload.expires && job.payload.expires<=Date.now())return;
  // Ignore out-of-date, cancelled and disabled-account events. No customer data
  // is included in private-message or booking previews; only explicitly broadcast announcements show their text.
  const subscriptions=await transaction(async db=>{
    if(job.payload.departure&&!await db.one("SELECT 1 FROM studio_attendance WHERE request=$1 AND person=$2 AND checked_out IS NULL",[job.request,job.person]))return [];
    if(job.payload.loan&&!await db.one("SELECT 1 FROM requests WHERE id=$1 AND owner=$2 AND status='Collected'",[job.request,job.person]))return [];
    if(job.request && job.revision && !await db.one(
      'SELECT id FROM requests WHERE id=$1 AND revision=$2 AND ($3::boolean=false OR (status=\'Confirmed\' AND CASE WHEN $4::boolean THEN ends ELSE starts END>now()))',
      [job.request,job.revision,!!job.payload.reminder,!!job.payload.silent]))return [];
    return db.all(`SELECT s.endpoint,s.p256dh,s.auth,k.public_key,k.private_key FROM push_subscriptions s
      JOIN push_keys k ON k.origin=s.origin JOIN people p ON p.id=s.person
      WHERE s.person=$1 AND p.status='Active' AND NOT p.must_change_password`,
      [job.person]);
  },false);
  let failed=false;
  await Promise.all(subscriptions.map(async s=>{
    const sub={endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}};
    if(!validSubscription(sub))return;
    try{
      await webpush.sendNotification(sub,JSON.stringify({title:job.payload.title,body:job.payload.body,url:job.payload.url,silent:!!job.payload.silent,tag:'rdl-'+job.id}),{
        vapidDetails:{subject:'https://rdl-dauphine.com',publicKey:s.public_key,privateKey:s.private_key},
        TTL:job.payload.expires?Math.max(1,Math.min(900,Math.floor((job.payload.expires-Date.now())/1000))):job.payload.ttl===3600?3600:86400,timeout:4500,urgency:job.payload.silent?'normal':'high'
      });
    }catch(error){
      if([404,410].includes(error.statusCode)) {
        await transaction(db=>db.all('DELETE FROM push_subscriptions WHERE endpoint=$1 AND p256dh=$2 AND auth=$3',[s.endpoint,s.p256dh,s.auth]));
      } else if(![400,401,403,413].includes(error.statusCode))failed=true;
    }
  }));
  if(failed)throw Error('Push delivery will retry');
}
