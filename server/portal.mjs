import {hub,episodes} from './hub.mjs';
import {driveFolders} from './drive.mjs';
import {participantSQL,studioAction,studioActions} from './studio.mjs';
import {operate,operations} from './operations.mjs';
import {pushConfig,subscribePush,pushCopy} from './push.mjs';
import {check,digest} from './db.mjs';
import {publicFields,manageMember,string,can,updateOwnProfile,changeOwnPassword} from './members.mjs';
import {schedule,count,clock,peak,manager,canRequest} from './requests.mjs';

export async function overview(db,user) {
  if(user.must_change_password)return {user};
  // One snapshot query instead of a network round trip for every section.
  // Correlated data remains server-filtered; the browser never receives other
  // members' private requests or president-only directory/activity data.
  const aggregate=(sql)=>"COALESCE((SELECT json_agg(q) FROM ("+sql+") q),'[]'::json)";
  const snapshot=await db.one(`SELECT
    ${aggregate(episodes)} AS episodes,
    ${user.president?aggregate("SELECT * FROM ideas ORDER BY done,created DESC LIMIT 100"):"'[]'::json"} AS ideas,
    ${user.president?"(SELECT count(*)::int FROM asset_issues WHERE resolved_at IS NULL)":"0"} AS issues,
    ${user.president?aggregate('SELECT '+publicFields+' FROM people WHERE NOT analytics_excluded ORDER BY name'):"'[]'::json"} AS members,
    ${aggregate("SELECT id,name,position FROM people WHERE NOT analytics_excluded AND status='Active' AND (president OR 'Executive Board'=ANY(roles)) ORDER BY president DESC,name")} AS board,
    ${user.president?aggregate('SELECT id FROM people WHERE analytics_excluded'):"'[]'::json"} AS excluded_members,
    ${aggregate(`SELECT r.id,r.owner,r.starts,r.ends,r.details->>'title' AS title,s.closed_at,a.checked_in,a.checked_out
      FROM requests r JOIN people p ON p.id=$1 LEFT JOIN studio_sessions s ON s.request=r.id
      LEFT JOIN studio_attendance a ON a.request=r.id AND a.person=$1
      WHERE r.kind='Studio' AND r.status='Confirmed' AND ((s.closed_at IS NULL AND r.ends>now() AND r.starts<now()+interval '1 day') OR (a.checked_in IS NOT NULL AND a.checked_out IS NULL AND COALESCE(s.closed_at,r.ends)>now()-interval '1 day'))
      AND ${participantSQL()} ORDER BY r.starts`)} AS live_sessions,
    (SELECT row_to_json(s) FROM settings s WHERE id=1) AS settings,
    ${aggregate(`SELECT r.*,p.name AS requester,h.name AS host_name,e.name AS equipment,a.name AS approver_name
      FROM requests r JOIN people p ON p.id=r.owner LEFT JOIN people h ON h.id=r.host
      LEFT JOIN equipment e ON e.id=r.item LEFT JOIN people a ON a.id=r.approver
      WHERE r.owner=$1 OR r.host=$1 OR $2 OR ($3 AND r.kind IN ('Studio','Block')) OR ($4 AND r.kind='Equipment') OR (r.kind='Studio' AND r.status='Confirmed' AND EXISTS (SELECT 1 FROM people viewer WHERE viewer.id=$1 AND ${participantSQL('r','viewer')}))
      ORDER BY r.starts ASC,r.id ASC`)} AS requests,
    ${aggregate(`SELECT starts,ends,status,CASE WHEN kind='Studio' AND status='Confirmed' THEN (SELECT name FROM people WHERE id=requests.owner) END AS requester FROM requests WHERE kind IN ('Studio','Block')
      AND status IN ('Pending','Blocked','Confirmed') AND ends>now()-interval '31 days' ORDER BY starts,id`)} AS slots,
    ${aggregate('SELECT starts FROM waitlist WHERE person=$1 AND starts>now() ORDER BY starts')} AS waiting,
    ${aggregate(`SELECT e.*,
      EXISTS(SELECT 1 FROM equipment_assets a WHERE a.item=e.id AND a.unit<=e.quantity) AS tagged,
      (SELECT count(DISTINCT a.code)::int FROM equipment_assets a JOIN asset_issues i ON i.code=a.code AND i.resolved_at IS NULL
        WHERE a.item=e.id AND a.unit<=e.quantity AND NOT EXISTS(SELECT 1 FROM asset_loans l WHERE l.code=a.code AND l.in_at IS NULL)) AS issue_units
      FROM equipment e WHERE e.active OR $2 ORDER BY e.name`)} AS equipment,
    (SELECT count(*)::int FROM direct_messages m JOIN people author ON author.id=m.sender WHERE m.recipient=$1 AND m.read_at IS NULL AND NOT author.analytics_excluded)+(SELECT count(*)::int FROM group_posts g JOIN channels c ON c.id=g.channel JOIN roster t ON t.label=c.label AND t.person=$1 LEFT JOIN room_state z ON z.room='g'||g.channel AND z.person=$1 WHERE g.sender<>$1 AND g.id>coalesce(z.seen,0)) AS unread_messages,
    ${aggregate(`SELECT item,quantity,starts,ends,status FROM requests WHERE kind='Equipment'
      AND status IN ('Pending','Confirmed','Collected') AND (ends>now() OR status='Collected') ORDER BY id`)} AS loans,
    ${aggregate('SELECT * FROM notifications WHERE person=$1 AND created_at<=now() ORDER BY created_at DESC,id DESC LIMIT 200')} AS notifications,
    ${user.president?aggregate(`SELECT a.*,p.name AS actor_name FROM activity a
      LEFT JOIN people p ON a.actor=p.id WHERE NOT COALESCE(p.analytics_excluded,false) AND NOT EXISTS(SELECT 1 FROM people x WHERE x.id=a.person AND x.analytics_excluded) ORDER BY a.id DESC LIMIT 1000`):"'[]'::json"} AS activity,
    ${user.president?"(SELECT count(*)::int FROM jobs WHERE attempts>0)":"0"} AS retries,
    ${user.president?"(SELECT count(*)::int FROM jobs WHERE kind<>'reminder' AND due<=now())":"0"} AS pending
    `,[user.id,user.president,manager(user,'Studio'),manager(user,'Equipment')]);
  const {retries,pending,...data}=snapshot;
  const integrations=user.president?{
    mail:!!(process.env.MAIL_FROM&&process.env.RESEND_API_KEY),
    calendar:!!(process.env.GOOGLE_CALENDAR_ID&&process.env.GOOGLE_SERVICE_ACCOUNT_JSON),
    retries,pending
  }:{};
  // Drive folders are private; Google still enforces account-specific sharing.
  // Never send the Board folder identifier to non-Board users.
  const boardAccess=user.president||user.roles.includes('Executive Board');
  const resources={folders:driveFolders({...user,teams:user.teams||[],shows:user.shows||[]}),drive:'https://drive.google.com/drive/folders/14RkL0Nn2my4Uof74OT3Byxm4vXkBvGbx',boardDrive:boardAccess?'https://drive.google.com/drive/folders/1z8Vllbc-pNKe-csk7axBBWv5Ni85QENk':null,
    calendar:boardAccess?'https://calendar.google.com/calendar/u/0/r':null};
  return {user,...data,integrations,resources};
}

export async function change(db,user,data,origin,key,linkOrigin=origin) {
  const action=data.action;
  check(data.actor===undefined || data.actor===user.id,'Your signed-in account changed. Refresh and try again.',409);
  if(action==='batchInvite'){
    check(!user.must_change_password&&user.president&&process.env.RESEND_API_KEY&&process.env.MAIL_FROM);
    const p=await db.one("SELECT email FROM people WHERE id=$1 AND status='Directory' AND NOT president AND NOT analytics_excluded",[data.id]);check(p?.email);
    const {link}=await manageMember(db,user,{action:'invite',id:data.id},linkOrigin);
    return {recipient:p.email,invite:link};
  }
  if(action==='retryDelivery'){check(user.president);return {message:'Delivery retry requested. Check the connection status.'};}
  if(action==='signout'){
    await db.all('DELETE FROM push_subscriptions WHERE person=$1 AND session_token=$2',[user.id,digest(key)]);
    await db.all('DELETE FROM sessions WHERE token=$1',[digest(key)]);
    return {};
  }
  if(action==='changePassword')return changeOwnPassword(db,user,data,key);
  check(!user.must_change_password,'Change your temporary password first.',403);
  if(['prep','stage','driveLink','ideaDone','bulk'].includes(action))return hub(db,user,data);
  if(studioActions.includes(action))return studioAction(db,user,data);
  if(operations.includes(action))return operate(db,user,data);
  if(action==='pushConfig')return pushConfig(db,origin);
  if(action==='subscribePush')return subscribePush(db,user,data,origin,key);
  if(action==='saveProfile')return updateOwnProfile(db,user,data);
  if(['saveMember','invite','sendInvite','disable','emailMember','setTemporaryPassword','deleteMember'].includes(action)) return manageMember(db,user,data,linkOrigin);
  if(['request','decide'].includes(action)) return schedule(db,user,data);
  if(action==='read'){
    await db.all('UPDATE notifications SET seen=$1 WHERE person=$2 AND created_at<=now() AND ($3::int IS NULL OR id=$3)',
      [!!data.seen,user.id,data.id||null]);
    return {};
  }
  if(action==='wait'){
    const date=new Date(data.starts);
    check(date>Date.now() && !date.getUTCSeconds() && !date.getUTCMilliseconds() && date.getUTCMinutes()%30===0,
      'Check the start time.',400);
    if(data.remove) await db.all('DELETE FROM waitlist WHERE person=$1 AND starts=$2',[user.id,date]);
    else {
      check(canRequest(user,'Studio'));
      check(await db.one(`SELECT id FROM requests WHERE starts<=$1 AND ends>$1 AND kind='Studio'
        AND status IN ('Pending','Confirmed')`,[date]),'The slot has changed.',409);
      await db.all('INSERT INTO waitlist VALUES($1,$2) ON CONFLICT DO NOTHING',[user.id,date]);
    }
    return {message:data.remove?'Removed from waiting list.':'We’ll notify you if this slot opens.'};
  }
  let message;
  if(action==='item'){
    check(user.president);
    const name=string(data.name,'item name',100);
    const quantity=data.quantity==='0'?0:count(data.quantity);
    if(data.id){
      const inUse=await peak(db,data.id,new Date(),'infinity');
      const {out}=await db.one("SELECT coalesce(sum(quantity),0)::int AS out FROM requests WHERE item=$1 AND status='Collected'",[data.id]);
      check(!await db.one('SELECT 1 FROM asset_loans l JOIN equipment_assets a ON a.code=l.code WHERE a.item=$1 AND l.in_at IS NULL AND (a.unit>$2 OR NOT $3::boolean) LIMIT 1',[data.id,quantity,!!data.active]),'Return the affected QR-tagged units before reducing stock.',409);
      check(Math.max(inUse,out)<=(data.active?quantity:0),'Resolve outstanding loans before reducing stock.',409);
      await db.all('UPDATE equipment SET name=$1,quantity=$2,active=$3 WHERE id=$4',[name,quantity,!!data.active,data.id]);
    } else await db.all('INSERT INTO equipment(name,quantity) VALUES($1,$2)',[name,quantity]);
    message='Updated inventory · '+name;
  } else if(action==='settings'){
    check(user.president);
    const start=clock(data.opening),end=clock(data.closing);
    check(end>start,'Closing must follow opening.',400);
    check(!await db.one(`SELECT id FROM requests WHERE kind IN ('Studio','Block') AND status IN ('Pending','Confirmed','Blocked')
      AND ends>now() AND ((starts AT TIME ZONE 'Europe/London')::time < time '00:00'+$1*interval '1 minute'
        OR (ends AT TIME ZONE 'Europe/London')::time > time '00:00'+$2*interval '1 minute')`,[start,end]),
      'These hours conflict with an existing booking or block.',409);
    await db.all('UPDATE settings SET opening=$1,closing=$2,studio=$3,instructions=$4,guidelines=$5 WHERE id=1',
      [start,end,string(data.studio,'location',120),string(data.instructions,'instructions',1800,false),
       string(data.guidelines,'guidelines',6000,false)]);
    message='Studio settings saved';
  } else if(action==='announce'){
    check(can(user,'announcements'));
    const mode=data.mode||'persistent';
    check(['persistent','flash'].includes(mode),'Invalid announcement mode.',400);
    const announcement=string(data.announcement,'announcement',1500,mode==='flash');
    if(mode==='persistent')await db.all('UPDATE settings SET announcement=$1 WHERE id=1',[announcement]);
    if(announcement){
      const prefix=mode==='flash'?'Flash announcement: ':'Announcement: ';
      await db.all(`INSERT INTO notifications(person,message) SELECT id,$1 FROM people WHERE status='Active' AND NOT must_change_password`,[prefix+announcement]);
      // Announcements are explicitly broadcast to all active members. Longer messages remain in the inbox.
      const copy={...(mode==='flash'?{title:'RDL flash announcement',url:'/notifications',ttl:3600}:pushCopy('Announcement')),body:announcement.length>180?announcement.slice(0,177)+'…':announcement};
      await db.all(`INSERT INTO jobs(kind,person,payload)
        SELECT 'push',p.id,$1 FROM people p WHERE p.status='Active' AND NOT p.must_change_password
        AND EXISTS(SELECT 1 FROM push_subscriptions s WHERE s.person=p.id)`,[copy]);
      const counts=await db.one(`SELECT count(*) FILTER(WHERE NOT analytics_excluded)::int AS members,count(*) FILTER(WHERE NOT analytics_excluded AND EXISTS(SELECT 1 FROM push_subscriptions s WHERE s.person=p.id))::int AS connected FROM people p WHERE p.status='Active' AND NOT p.must_change_password`);
      message=(mode==='flash'?'Flash announcement queued':'Announcement published')+' · '+counts.members+' members, '+counts.connected+' with registered push devices';
    }else message='Announcement removed';
  } else check(false,'Unknown action.',400);
  await db.all('INSERT INTO activity(actor,message) VALUES($1,$2)',[user.id,message]);
  return {message};
}
