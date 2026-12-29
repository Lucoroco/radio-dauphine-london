import {reminders} from './studio-reminders.mjs';
import {queuePush,pushCopy} from './push.mjs';
import {DateTime} from 'luxon';
import {check} from './db.mjs';
import {can,string,emailAddress} from './members.mjs';

export const zone='Europe/London';
export function clock(value) {
  const match=/^([01]\d|2[0-3]):(00|30)$/.exec(value);
  check(match,'Select a half-hour time.',400);
  return Number(match[1])*60+Number(match[2]);
}
function london(value) {
  const date=DateTime.fromFormat(value,'yyyy-MM-dd HH:mm',{zone});
  check(date.isValid && date.toFormat('yyyy-MM-dd HH:mm')===value && date.getPossibleOffsets().length===1,
    'Choose a valid, unambiguous London time.',400);
  return date;
}
export function count(value,max=10000){
  const n=Number(value);
  check(Number.isInteger(n) && n>0 && n<=max,'Check quantity or duration.',400);
  return n;
}
export const manager=(user,kind)=>user.president || (['Studio','Block','Equipment'].includes(kind) &&
  can(user,kind==='Equipment'?'equipment':'studio'));
export const canRequest=(user,kind)=>['Appointment','Street Interview'].includes(kind) || user.president || ((!can(user,'no'+kind)) && (manager(user,kind) ||
   (['Studio','Equipment'].includes(kind) && (can(user,'booking') || can(user,'request'+kind) || user.roles.some(role=>['Executive Board','Head of Show'].includes(role))))));
const optional=value=>string(value,'notes',2000,false);
const minutesOfDay=date=>date.hour*60+date.minute;

async function buildRequest(db,user,data,old) {
  const kind=old?.kind||data.kind;
  check(['Studio','Block','Appointment','Equipment','Street Interview'].includes(kind),'Unknown request.',400);
  check(canRequest(user,kind),'You do not have permission to make this request.');
  const studio=kind==='Studio'||kind==='Block';
  const settings=await db.one('SELECT * FROM settings WHERE id=1');
  const start=london(data.date+' '+data.start);
  const duration=kind==='Equipment'?null:count(data.duration,['Appointment','Street Interview'].includes(kind)?120:1440);
  const end=kind==='Equipment'?london(data.returnDate+' '+data.returnTime):start.plus({minutes:duration});
  check(start.toMillis()>Date.now() && end>start,'Choose a future start and a later end.',400);
  const details={notes:optional(data.notes)};
  let host=null,item=null,quantity=1;
  if(studio){
    check(clock(data.start)>=settings.opening && duration%30===0 && start.hasSame(end,'day') &&
      minutesOfDay(end)<=settings.closing,'Choose a slot within studio hours.',400);
  }
  if(kind==='Block'){
    check(manager(user,kind));
    details.title=string(data.title,'reason');
  } else {
    details.purpose=string(data.purpose,'purpose',1200);
    if(kind!=='Appointment') details.group=string(data.group,'show or division',150);
    if(kind!=='Equipment') details.title=string(data.title,'title');
  }
  if(kind==='Street Interview')details.location=string(data.location,'location',200);
  if(kind==='Studio'){
    if(duration>120) details.extension=string(data.extension,'extended booking reason',1200);
    details.technical=optional(data.technical);
    check(Array.isArray(data.participants)&&data.participants.length>0&&data.participants.length<=100,
      'Add the people attending the recording.',400);
    details.participants=data.participants.map(p=>({
      first:string(p?.first,'first name',100),last:string(p?.last,'last name',100),
      email:emailAddress(p?.email),external:p.external===true
    }));
  }
  if(kind==='Appointment'){
    host=count(data.host,2147483647);
    check(host!==(old?.owner||user.id) && await db.one(`SELECT id FROM people WHERE id=$1
      AND status='Active' AND (president OR 'Executive Board'=ANY(roles))`,[host]),'Choose an active Board member.',400);
  }
  if(kind==='Equipment'){
    clock(data.start);clock(data.returnTime);
    check(end-start<=48*3600000,'Return equipment within 48 hours.',400);
    item=count(data.item,2147483647);
    quantity=count(data.quantity);
  }
  return {kind,owner:old?.owner||user.id,host,item,quantity,starts:start.toJSDate(),ends:end.toJSDate(),
    details,status:kind==='Block'?'Blocked':'Pending',response:'',approver:null};
}

// Peak usage changes only at pickup times, including the beginning of the proposed interval.
export async function peak(db,item,from,to,except=null) {
  const {used}=await db.one(`WITH loans AS (
    SELECT * FROM requests WHERE item=$1 AND id IS DISTINCT FROM $4::int
    AND status IN ('Pending','Confirmed','Collected') AND starts<$3 AND ends>$2
  ), points AS (SELECT $2::timestamptz AS at_time UNION SELECT starts FROM loans WHERE starts>$2)
  SELECT coalesce(max(used),0)::int AS used FROM (
    SELECT at_time,sum(quantity) AS used FROM points JOIN loans ON starts<=at_time AND ends>at_time GROUP BY at_time
  ) t`,[item,from,to,except]);
  return used;
}
async function checkAvailability(db,row,except) {
  if(row.kind==='Equipment' && ['Pending','Confirmed','Collected'].includes(row.status)){
    const stock=await db.one('SELECT * FROM equipment WHERE id=$1 AND active',[row.item]);
    check(stock && await peak(db,row.item,row.starts,row.ends,except)+row.quantity<=stock.quantity,
      'Insufficient equipment for this period.',409);
    if(row.status==='Collected'){
      const {out}=await db.one("SELECT coalesce(sum(quantity),0)::int AS out FROM requests WHERE item=$1 AND status='Collected'",[row.item]);
      check(out+row.quantity<=stock.quantity,'A previous loan has not been returned.',409);
    }
  }
  if(row.kind==='Appointment' && row.status==='Confirmed'){
    check(!await db.one(`SELECT id FROM requests WHERE kind='Appointment' AND status='Confirmed' AND id IS DISTINCT FROM $1
      AND (host IN ($2,$3) OR owner IN ($2,$3)) AND starts<$5 AND ends>$4`,[except,row.host,row.owner,row.starts,row.ends]),
      'There is a conflicting appointment.',409);
  }
}
function decide(user,old,data){
  const admin=manager(user,old.kind);
  const reviewer=admin||user.id===old.host;
  const owner=user.id===old.owner;
  const status=data.status;
  const row={...old,status,response:optional(data.response)};
  const open=['Pending','Proposed','Changes requested'].includes(old.status);
  if(status==='Cancelled'){
    check((admin||user.id===old.host||owner) && (open||old.status==='Confirmed'||old.status==='Blocked'));
    check(admin||old.starts>Date.now(),'Contact the president to cancel a past request.',400);
  } else if(status==='Proposed'){
    check(old.kind==='Appointment' && reviewer && open);
    const start=london(data.date+' '+data.start);
    check(start>Date.now(),'Select a future time.',400);
    row.starts=start.toJSDate();
    row.ends=new Date(+row.starts+(old.ends-old.starts));
  } else if(status==='Confirmed'){
    check((reviewer && old.status==='Pending') || ((owner||admin)&&old.status==='Proposed'));
    check(old.starts>Date.now(),'This time has already passed.',400);
    row.approver=user.id;
  } else if(status==='Declined'||status==='Changes requested'){
    check(reviewer && open && old.status!==status);
    if(status==='Changes requested') check(row.response,'Please specify the change.',400);
  } else if(status==='Collected'||status==='Returned'){
    check(old.kind==='Equipment' && admin && old.status===(status==='Collected'?'Confirmed':'Collected'));
  } else check(false,'Unsupported decision.',400);
  return row;
}
export async function notify(db,person,request,message,confirmationRevision=null,email=true,push=null,revision=null) {
  await db.all('INSERT INTO notifications(person,request,message) VALUES($1,$2,$3)',[person,request,message]);
  if(push)await queuePush(db,person,request,revision,push);
  if(email && (confirmationRevision || (process.env.RESEND_API_KEY && process.env.MAIL_FROM)))
    await db.all("INSERT INTO jobs(kind,person,request,revision,payload) VALUES('mail',$1,$2,$3,$4)",[person,request,confirmationRevision,{message,...(confirmationRevision?{subject:'RDL · '+message.split(' #')[0]+' confirmed',confirmation:true}:{})}]);
}
export async function release(db,old) {
  if(!old||!['Studio','Block'].includes(old.kind)) return;
  const waiting=await db.all(`DELETE FROM waitlist w WHERE w.starts >= $1 AND w.starts < $2 AND w.starts>now()
    AND NOT EXISTS(SELECT 1 FROM requests r WHERE r.kind IN ('Studio','Block')
      AND r.status IN ('Confirmed','Pending','Blocked') AND r.starts<=w.starts AND r.ends>w.starts)
    RETURNING person,starts`,[old.starts,old.ends]);
  for(const w of waiting) await notify(db,w.person,null,'Studio slot released · '+DateTime.fromJSDate(w.starts,{zone}).toFormat('dd LLL HH:mm'),null,true,pushCopy('Waitlist'));
}
export async function schedule(db,user,data) {
  const old=data.id && await db.one('SELECT * FROM requests WHERE id=$1',[data.id]);
  if(data.id){
    check(old && (manager(user,old.kind)||user.id===old.owner||user.id===old.host));
    check(old.revision===Number(data.revision),'This request changed. Refresh and try again.',409);
  }
  if(old?.kind==='Studio' && await db.one('SELECT request FROM studio_sessions WHERE request=$1',[old.id]))
    check(false,'A studio session with attendance or reports cannot be rescheduled or cancelled.',409);
  let row;
  if(data.action==='decide'){
    check(old);
    row=decide(user,old,data);
    if(old.kind==='Equipment'&&row.status==='Collected')check(!await db.one('SELECT code FROM equipment_assets WHERE item=$1 AND unit<=(SELECT quantity FROM equipment WHERE id=$1) LIMIT 1',[old.item]),'Use Scan equipment for QR-tagged stock.',409);
    if(old.kind==='Equipment'&&row.status==='Returned')check(!await db.one('SELECT id FROM asset_loans WHERE request=$1 AND in_at IS NULL LIMIT 1',[old.id]),'Scan all borrowed units to return them.',409);
  } else {
    if(old) check((manager(user,old.kind)||old.owner===user.id) &&
      ['Pending','Changes requested','Confirmed','Proposed','Blocked'].includes(old.status));
    row=await buildRequest(db,user,data,old);
  }
  await checkAvailability(db,row,old?.id);
  const args=[row.kind,row.owner,row.host,row.item,row.quantity,row.starts,row.ends,row.status,row.details,row.response,row.approver];
  const saved=old
    ? await db.one(`UPDATE requests SET (kind,owner,host,item,quantity,starts,ends,status,details,response,approver)=
      ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11),revision=revision+1 WHERE id=$12 RETURNING *`,[...args,old.id])
    : await db.one(`INSERT INTO requests(kind,owner,host,item,quantity,starts,ends,status,details,response,approver)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,args);
  if(row.kind==='Equipment'&&row.status==='Collected'&&old?.status!=='Collected')await loanAlerts(db,saved);
  const label=(row.details.extension?'Extended studio':row.kind)+' #'+saved.id+' · '+row.status+' · '+
    DateTime.fromJSDate(row.starts,{zone}).toFormat('dd LLL yyyy HH:mm');
  await db.all('INSERT INTO activity(actor,person,request,message) VALUES($1,$2,$3,$4)',[user.id,row.owner,saved.id,label]);
  const president=await db.one('SELECT id FROM people WHERE president');
  if(row.kind!=='Block'){
    const confirmed=row.status==='Confirmed' && old?.status!=='Confirmed';
    const notice=confirmed?label+'–'+DateTime.fromJSDate(row.ends,{zone}).toFormat('HH:mm')+' (London time)':label;
    // The requester receives an in-app receipt, not a submission email.
    // Reviewers still receive the request; approval/decline emails are unchanged.
    const submission=data.action==='request' && row.status==='Pending' && ['Studio','Appointment','Street Interview'].includes(row.kind);
    const reviewers=submission&&row.kind==='Studio'?await db.all("SELECT id FROM people WHERE status='Active' AND NOT must_change_password AND (president OR 'studio'=ANY(permissions))"):[];
    const reviewIds=new Set([president.id,row.host,...reviewers.map(p=>p.id)].filter(Boolean));
    for(const id of new Set([row.owner,...reviewIds])){
      const needsReview=submission&&reviewIds.has(id);
      const push=needsReview?{title:row.kind==='Studio'?'Studio booking to approve':row.kind+' request to approve',body:'Open RDL to review the request.',url:row.kind==='Appointment'?'/appointments':'/requests'}:submission&&id===row.owner?null:pushCopy(row.kind,row.status);
      await notify(db,id,saved.id,notice,confirmed?saved.revision:null,!(submission&&id===row.owner),push,saved.revision);
    }
  }
  if(row.kind==='Studio'){
    await db.all("DELETE FROM jobs WHERE request=$1 AND (kind='reminder' OR (kind='push' AND payload->>'reminder'='true'))",[saved.id]);
    await db.all("DELETE FROM notifications WHERE request=$1 AND created_at>now()",[saved.id]);
    if(row.status==='Confirmed' && row.starts>Date.now()+86400000)
      await db.all(`INSERT INTO notifications(person,request,message,created_at)
        VALUES($1,$2,$3,$4::timestamptz-interval '24 hours')`,
        [row.owner,saved.id,'Recording in 24 hours · '+DateTime.fromJSDate(row.starts,{zone}).toFormat('dd LLL yyyy HH:mm'),row.starts]);
    if(row.status==='Confirmed')for(const {payload,due} of reminders(row.starts,row.ends))
      await queuePush(db,row.owner,saved.id,saved.revision,payload,due);
    if(process.env.MAIL_FROM && process.env.RESEND_API_KEY && row.status==='Confirmed' && row.starts>Date.now()+86400000)
      await db.all(`INSERT INTO jobs(kind,request,revision,person,due) VALUES('reminder',$1,$2,$3,$4::timestamptz-interval '24 hours')`,
        [saved.id,saved.revision,row.owner,row.starts]);
  }
  if(['Studio','Appointment'].includes(row.kind) && (old?.status==='Confirmed'||row.status==='Confirmed'))
    await db.all("INSERT INTO jobs(kind,request,revision) VALUES('calendar',$1,$2)",[saved.id,saved.revision]);
  await release(db,old);
  return {wake:row.kind==='Equipment'&&row.status==='Collected'?saved.id:null,id:saved.id,kind:row.kind,status:row.status,message:row.status==='Pending'?'Request submitted for approval.':label};
}

export async function loanAlerts(db,r){
 check(+r.ends-Date.now()<=48*3600000 && r.ends>new Date(),'Collect within 48 hours of the agreed return time.',409);
 for(const [offset,label] of [[-60,'due in 1 hour'],[-15,'due in 15 minutes'],[1,'overdue'],[120,'still overdue']]){
  const due=+r.ends+offset*60000;
  if(due>Date.now())await queuePush(db,r.owner,r.id,null,{title:'Equipment '+label,body:'Scan each item to check it back in.',url:'/equipment',loan:true,reminder:true,expires:due+(offset<0?Math.min(-offset,40):90)*60000},new Date(due));
 }
}
