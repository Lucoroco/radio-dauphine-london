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
  const user = key && await one(`SELECT ${publicFields} FROM people WHERE id=(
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
    const account=invite
      ? await one(`UPDATE people SET password_hash=$1,status='Active',invite_hash=null,invite_until=null
        WHERE invite_hash=$2 AND invite_until>now() AND status='Invited' RETURNING id`,[hash,secret])
      : await one("SELECT id FROM people WHERE id=$1 AND email=$2 AND password_hash=$3 AND status='Active'",
          [existing.id,email,existing.password_hash]);
    check(account,'This link or login is no longer valid.',401);
    if(invite) await all("INSERT INTO activity(actor,person,message) VALUES($1,$1,'Account activated')",[account.id]);
    const key=token();
    await all("INSERT INTO sessions VALUES($1,$2,now()+interval '12 hours')",[digest(key),account.id]);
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
export async function manageMember(db,user,data,origin) {
  check(user.president);
  let profile=data.id && await db.one('SELECT * FROM people WHERE id=$1',[data.id]);
  check(!data.id||profile,'Member not found.',404);
  let message,link,recipient,reset;
  if(data.action==='saveMember') {
    const name=string(data.name,'full name',120);
    const email=data.email ? emailAddress(data.email) : null;
    const position=string(data.position,'position',120,false);
    const roles=list(data.roles,['Executive Board','Head of Show','Head of Team','Team Member','Community Member','Active Member']);
    const permissions=list(data.permissions,['booking','studio','equipment','announcements']);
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
      check(process.env.RESEND_API_KEY && process.env.MAIL_FROM,'Email delivery is not configured.',409);
      const invite=string(data.invite,'private link',500);
      const code=invite.split('#invite=')[1];
      check(code && /^[a-f0-9]{64}$/.test(code) && invite===origin+'/login#invite='+code, 'Invalid invitation link.',400);
      check(profile.status==='Invited' && profile.invite_hash===digest(code) && new Date(profile.invite_until)>Date.now() && profile.email===data.recipient,'This invitation is no longer valid. Prepare a new one.',409);
      const subject=string(data.subject,'subject',140), text=string(data.text,'message',5000);
      check(!/[\r\n]/.test(subject) && text.includes(invite),'Keep the private activation link in the email.',400);
      return {id:profile.id, recipient:profile.email, subject, text, invite};
    } else {
      check(data.action==='emailMember' && profile.email && process.env.RESEND_API_KEY && process.env.MAIL_FROM,
        'Email delivery is not configured.',409);
      const subject=string(data.subject,'subject',140);
      check(!/[\r\n]/.test(subject),'Invalid subject.',400);
      await db.all(`INSERT INTO jobs(kind,person,payload) VALUES('direct',$1,$2)`,
        [profile.id,{subject,text:string(data.text,'message',5000),recipient:profile.email}]);
      message='Email queued';
    }
  }
  await db.all('INSERT INTO activity(actor,person,message) VALUES($1,$2,$3)',[user.id,profile.id,message]);
  return {link,recipient,message,reset,id:profile.id};
}
async function revokeAccess(db,id,status) {
  await db.all('DELETE FROM sessions WHERE person=$1',[id]);
  await db.all('UPDATE people SET password_hash=null,invite_hash=null,invite_until=null,status=$2 WHERE id=$1',[id,status]);
}
