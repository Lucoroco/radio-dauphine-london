import {audit} from './security.mjs';
import {check, token, digest, matches, passwordHash, transaction} from './db.mjs';

export const publicFields = 'id,name,email,position,roles,teams,shows,status,permissions,president';
export const can = (user, permission) => user.president || user.permissions.includes(permission);
export function string(value, label, max=200, required=true) {
  const clean = typeof value === 'string' ? value.trim() : '';
  check((!required || clean) && clean.length<=max, 'Check '+label+'.',400);
  return clean;
}
export function emailAddress(value) {
  const email=string(value,'email',254).toLowerCase();
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a valid email address.',400);
  return email;
}
export async function session({one},key) {
  const user = key && await one(`SELECT ${publicFields},profile_age,profile_gender,profile_photo,profile_completed,must_change_password FROM people WHERE id=(
    SELECT person FROM sessions WHERE token=$1 AND expires>now()) AND status='Active'`,[digest(key)]);
  check(user,'Sign in to continue.',401);
  return user;
}
export async function signIn(data,ip) {
  const invite = data.action==='activate';
  const email = invite ? null : emailAddress(data.email);
  const allowed = await transaction(async ({one,all})=>{
    await all('DELETE FROM limits WHERE until_time<=now()');
    await all('DELETE FROM sessions WHERE expires<=now()');
    for (const [bucket,max] of [['ip:'+ip,60],['login:'+(email||digest(String(data.key))),10]]) {
      const row = await one(`INSERT INTO limits VALUES($1,1,now()+interval '15 minutes')
        ON CONFLICT(bucket) DO UPDATE SET attempts=limits.attempts+1 RETURNING attempts`,[digest(bucket)]);
      if(row.attempts>max) return false;
    }
    return true;
  });
  check(allowed,'Too many attempts. Try again in 15 minutes.',429);
  const secret = invite ? digest(string(data.key,'invitation',64)) : null;
  let existing,hash;
  if (invite) hash=await passwordHash(data.password);
  else {
    existing=await transaction(({one})=>one("SELECT id,password_hash FROM people WHERE email=$1 AND status='Active'",[email]),false);
    check(await matches(data.password,existing?.password_hash),'Incorrect email or password.',401);
  }
  return transaction(async ({one,all})=>{
    const recovery=invite&&await one("DELETE FROM recovery WHERE hash=$1 AND expires>now() RETURNING person",[secret]);
    const account=recovery?await one("UPDATE people SET password_hash=$1,must_change_password=false WHERE id=$2 AND status='Active' RETURNING id",[hash,recovery.person]):invite
      ? await one(`UPDATE people SET password_hash=$1,status='Active',invite_hash=null,invite_until=null,must_change_password=false
        WHERE invite_hash=$2 AND invite_until>now() AND status='Invited' RETURNING id`,[hash,secret])
      : await one("SELECT id FROM people WHERE id=$1 AND email=$2 AND password_hash=$3 AND status='Active'",
          [existing.id,email,existing.password_hash]);
    check(account,'This link or login is no longer valid.',401);
    if(recovery){
      await all('DELETE FROM push_subscriptions WHERE person=$1',[account.id]);
      await all('DELETE FROM sessions WHERE person=$1',[account.id]);
      await audit({all},account.id,'security','resetPassword');
    }else if(invite) await all("INSERT INTO activity(actor,person,message) VALUES($1,$1,'Account activated')",[account.id]);
    const key=token();
    await all("INSERT INTO sessions VALUES($1,$2,'infinity')",[digest(key),account.id]);
    await audit({all},account.id,'security',invite?'activate':'login');
    await all('DELETE FROM limits WHERE bucket=$1',[digest('login:'+(email||secret))]);
    return key;
  });
}
function list(values, choices) {
  check(Array.isArray(values) && values.length<=32,'Check profile fields.',400);
  return [...new Set(values.map(value=>{
    const entry=string(value,'profile field',120);
    check(!choices||choices.includes(entry),'Invalid role or permission.',400);
    return entry;
  }))];
}
// Permanently remove a member after unfinished operational commitments are cleared.
// The caller holds the portal write transaction, so bookings and loans cannot race this operation.
export async function deleteMember(db,user,data){
  check(user.president);
  check(Number.isSafeInteger(data.id)&&data.id>0&&data.id!==user.id,'The president account cannot be deleted.',403);
  const p=await db.one('SELECT id,president FROM people WHERE id=$1 FOR UPDATE',[data.id]);
  check(p,'Member not found.',404);
  check(!p.president,'The president account cannot be deleted.',403);
  check(data.confirmation==='DELETE','Type DELETE to confirm permanent deletion.',400);
  const args=[p.id];
  check(!await db.one(`SELECT id FROM requests WHERE (owner=$1 OR host=$1) AND
    (status IN ('Pending','Proposed','Changes requested','Collected') OR
      (status IN ('Confirmed','Blocked') AND ends>now())) LIMIT 1`,args),
    'Cancel pending or upcoming requests and return borrowed equipment before deleting this account.',409);
  check(!await db.one(`SELECT l.id FROM asset_loans l JOIN requests r ON r.id=l.request
    WHERE (r.owner=$1 OR l.out_by=$1 OR l.in_by=$1) AND (l.in_at IS NULL OR r.status='Collected' OR (r.status='Confirmed' AND r.ends>now())) LIMIT 1`,args),
    'Return outstanding QR-tagged equipment before deleting this account.',409);
  check(!await db.one('SELECT id FROM asset_issues WHERE reporter=$1 AND resolved_at IS NULL LIMIT 1',args),
    'Resolve this member’s open equipment reports first.',409);
  check(!await db.one(`SELECT j.id FROM jobs j LEFT JOIN requests r ON r.id=j.request
    WHERE (j.person=$1 OR r.owner=$1 OR r.host=$1)
    AND ((j.kind='calendar' AND r.owner=$1) OR j.leased_until>now()) LIMIT 1`,args),
    'Wait for pending calendar updates or in-progress notifications to finish, then retry.',409);
  // Owned historical requests and their dependencies are deleted. Other members'
  // requests remain; references to the deleted account are detached.
  await db.all('DELETE FROM direct_messages WHERE sender=$1 OR recipient=$1',args);
  await db.all('DELETE FROM push_subscriptions WHERE person=$1',args);
  await db.all('DELETE FROM sessions WHERE person=$1',args);
  await db.all('DELETE FROM waitlist WHERE person=$1',args);
  await db.all('DELETE FROM jobs WHERE person=$1 OR request IN (SELECT id FROM requests WHERE owner=$1)',args);
  await db.all('DELETE FROM notifications WHERE person=$1 OR request IN (SELECT id FROM requests WHERE owner=$1)',args);
  await db.all('DELETE FROM activity WHERE actor=$1 OR person=$1 OR request IN (SELECT id FROM requests WHERE owner=$1)',args);
  await db.all('DELETE FROM asset_loans WHERE out_by=$1 OR in_by=$1 OR request IN (SELECT id FROM requests WHERE owner=$1)',args);
  await db.all('DELETE FROM asset_issues WHERE reporter=$1',args);
  await db.all('UPDATE asset_issues SET resolved_by=NULL WHERE resolved_by=$1',args);
  await db.all('DELETE FROM requests WHERE owner=$1',args);
  await db.all('UPDATE requests SET host=NULL WHERE host=$1',args);
  await db.all('UPDATE requests SET approver=NULL WHERE approver=$1',args);
  await db.all('DELETE FROM people WHERE id=$1',args);
  await db.all("INSERT INTO activity(actor,message) VALUES($1,'Member account permanently deleted')",[user.id]);
  return {message:'Member account permanently deleted.'};
}
export async function manageMember(db,user,data,origin) {
  check(user.president);
  if(data.action==='deleteMember')return deleteMember(db,user,data);
  let profile=data.id && await db.one('SELECT * FROM people WHERE id=$1',[data.id]);
  check(!data.id||profile,'Member not found.',404);
  let message,link,recipient,reset;
  if(data.action==='saveMember') {
    const name=string(data.name,'full name',120);
    const email=data.email ? emailAddress(data.email) : null;
    const position=string(data.position,'position',120,false);
    const roles=list(data.roles,['Executive Board','Head of Show','Head of Team','Team Member','Community Member','Active Member']);
    const permissions=list(data.permissions,['booking','studio','equipment','announcements','requestStudio','requestEquipment','production','noStudio','noEquipment']);
    const teams=list(data.teams), shows=list(data.shows);
    if(profile?.president) check(email===profile.email && roles.includes('Executive Board') && !permissions.length,
      'The president’s login and authority are protected.',400);
    check(roles.length, 'Select at least one role.',400);
    const revoke=profile && email!==profile.email;
    const args=[name,email,position,roles,teams,shows,permissions];
    if(profile){
      if(revoke) await revokeAccess(db,profile.id,'Directory');
      profile=await db.one(`UPDATE people SET name=$1,email=$2,position=$3,roles=$4,teams=$5,shows=$6,
        permissions=$7 WHERE id=$8 RETURNING id`,[...args,profile.id]);
      message=revoke?'Profile updated · login cleared':'Profile updated';
    } else {
      profile=await db.one(`INSERT INTO people(name,email,position,roles,teams,shows,permissions)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,args);
      message='Member added';
    }
  } else {
    check(profile && !profile.president);
    if(data.action==='disable'){
      await revokeAccess(db,profile.id,'Disabled');
      message='Account disabled';
    } else if(data.action==='setTemporaryPassword'){
      check(profile.email && profile.roles.length,'Add a login email and role first.',400);
      const hash=await passwordHash(data.password);
      await db.all('DELETE FROM push_subscriptions WHERE person=$1',[profile.id]);
      await db.all('DELETE FROM sessions WHERE person=$1',[profile.id]);
      await db.all("UPDATE people SET password_hash=$1,invite_hash=null,invite_until=null,status='Active',must_change_password=true WHERE id=$2",[hash,profile.id]);
      message='Temporary password set · previous sessions ended';
    } else if(data.action==='invite') {
      check(profile.email && profile.roles.length, 'Add a verified login email and a role first.',400);
      reset=profile.status==='Active';
      await revokeAccess(db,profile.id,'Invited');
      const code=token();
      await db.all("UPDATE people SET invite_hash=$1,invite_until=now()+interval '24 hours' WHERE id=$2",[digest(code),profile.id]);
      link=origin+'/login#invite='+code;
      recipient=profile.email;
      message=reset?'Password reset link created':'One-time dashboard invitation created';
    } else if(data.action==='sendInvite'){
      check(process.env.RESEND_API_KEY && process.env.MAIL_FROM,'Email delivery is not connected. Configure RESEND_API_KEY and MAIL_FROM in Vercel.',409);
      const invite=string(data.invite,'private link',500);
      const code=invite.split('#invite=')[1];
      check(code && /^[a-f0-9]{64}$/.test(code) && invite===origin+'/login#invite='+code, 'Invalid invitation link.',400);
      check(profile.status==='Invited' && profile.invite_hash===digest(code) && new Date(profile.invite_until)>Date.now() && profile.email===data.recipient,'This invitation is no longer valid. Prepare a new one.',409);
      const subject=string(data.subject,'subject',140), text=string(data.text,'message',5000);
      check(!/[\r\n]/.test(subject) && text.includes(invite),'Keep the private activation link in the email.',400);
      return {id:profile.id, recipient:profile.email, subject, text, invite};
    } else {
      check(data.action==='emailMember' && profile.email && process.env.RESEND_API_KEY && process.env.MAIL_FROM,
        'Email delivery is not connected. Configure RESEND_API_KEY and MAIL_FROM in Vercel.',409);
      const subject=string(data.subject,'subject',140);
      check(!/[\r\n]/.test(subject),'Invalid subject.',400);
      await db.all(`INSERT INTO jobs(kind,person,payload) VALUES('direct',$1,$2)`,
        [profile.id,{subject,text:string(data.text,'message',5000),recipient:profile.email}]);
      message='Email queued';
    }
  }
  await db.all('INSERT INTO activity(actor,person,message) VALUES($1,$2,$3)',[user.id,profile.id,message]);
  if(data.action==='saveMember'&&data.prepareInvite===true)return manageMember(db,user,{action:'invite',id:profile.id},origin);
  return {link,recipient,message,reset,id:profile.id};
}
async function revokeAccess(db,id,status) {
  await db.all('DELETE FROM push_subscriptions WHERE person=$1',[id]);
  await db.all('DELETE FROM sessions WHERE person=$1',[id]);
  await db.all('UPDATE people SET password_hash=null,invite_hash=null,invite_until=null,must_change_password=false,status=$2 WHERE id=$1',[id,status]);
}

export async function updateOwnProfile(db,user,data){
  const age=data.age===''||data.age==null?null:Number(data.age);
  check(age===null||(Number.isInteger(age)&&age>=13&&age<=120),'Enter a valid age or leave blank.',400);
  const gender=data.gender||null;
  check(gender===null||['Female','Male','Non-binary','Other','Prefer not to say'].includes(gender),'Invalid gender.',400);
  let photo=data.photo||null;
  if(photo){
    check(typeof photo==='string'&&photo.length<=48000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo),'Choose a smaller JPEG photo.',400);
    const bytes=Buffer.from(photo.split(',')[1],'base64');
    check(bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217,'Invalid JPEG photo.',400);
  }
  await db.all('UPDATE people SET profile_age=$1,profile_gender=$2,profile_photo=$3,profile_completed=true WHERE id=$4',[age,gender,photo,user.id]);
  return {message:'Profile saved'};
}
export async function changeOwnPassword(db,user,data,key){
  const account=await db.one('SELECT password_hash FROM people WHERE id=$1',[user.id]);
  check(await matches(data.current,account.password_hash),'Incorrect current password.',400);
  check(data.current!==data.password,'Choose a different password.',400);
  const hash=await passwordHash(data.password);
  await db.all('UPDATE people SET password_hash=$1,must_change_password=false WHERE id=$2',[hash,user.id]);
  await db.all('DELETE FROM push_subscriptions WHERE person=$1 AND session_token<>$2',[user.id,digest(key)]);
  await db.all('DELETE FROM sessions WHERE person=$1 AND token<>$2',[user.id,digest(key)]);
  return {message:'Password changed'};
}
