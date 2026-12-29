import {check} from './db.mjs';
import {string} from './members.mjs';
import {queuePush} from './push.mjs';
const number=x=>{check(Number.isSafeInteger(x)&&x>0,'Invalid message.',400);return x};
const groupPeople="SELECT p.id FROM people p JOIN roster t ON t.person=p.id JOIN channels c ON c.label=t.label WHERE c.id=$1 AND p.status='Active' AND NOT p.must_change_password AND p.id<>$2";
export async function messaging(db,u,d,direct){
 const me=u.id;
 if(d.action==='chatIndex'){
  const index=await direct(db,u,d);
  const groups=await db.all(`SELECT -c.id AS id,c.label AS name,true AS active,'Group' AS position,
   last.body AS preview,last.sent_at,(SELECT count(*)::int FROM group_posts g WHERE g.channel=c.id AND g.sender<>$1 AND g.id>coalesce(s.seen,0)) AS unread
   FROM channels c JOIN roster t ON t.label=c.label AND t.person=$1
   LEFT JOIN room_state s ON s.room='g'||c.id AND s.person=$1
   LEFT JOIN LATERAL (SELECT body,sent_at FROM group_posts WHERE channel=c.id ORDER BY id DESC LIMIT 1) last ON true`,[me]);
  return {members:groups.concat(index.members).sort((a,b)=>(Date.parse(b.sent_at)||0)-(Date.parse(a.sent_at)||0)||a.name.localeCompare(b.name))};
 }
 const group=d.peer<0,peer=number(Math.abs(d.peer));
 check(group||peer!==me);
 const room=group?'g'+peer:'d'+Math.min(me,peer)+':'+Math.max(me,peer);
 const person=group?await db.one("SELECT -c.id id,c.label name,true active FROM channels c JOIN roster t ON t.label=c.label WHERE c.id=$1 AND t.person=$2",[peer,me]):null;
 if(group)check(person);
 const source=group?'group_posts':'direct_messages';
 const where=group?'channel=$2 AND $1::int>0':'((sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1))';
 const verify=async id=>{const row=await db.one('SELECT id FROM '+source+' WHERE '+where+' AND id=$3',[me,peer,number(id)]);check(row);};
 if(d.action==='chatThread'){
  const search=string(d.search,'search',120,false);
  let result;
  if(group||search){
   const rows=await db.all('SELECT id,sender,body,sent_at'+(group?'':',read_at')+' FROM '+source+' WHERE '+where+" AND ($3::int IS NULL OR id<$3) AND strpos(lower(body),lower($4))>0 ORDER BY id DESC LIMIT 51",[me,peer,d.before||null,search||'']);
   result={person:person||await db.one("SELECT id,name,status='Active' AND NOT must_change_password AS active FROM people WHERE id=$1",[peer]),messages:rows.slice(0,50).reverse(),more:rows.length>50};
  }else result=await direct(db,u,d);
  
  const meta=await db.all(`SELECT m.id,p.name,e.filename,e.pinned,q.body AS quote,
    (SELECT json_agg(emoji) FROM reactions WHERE room=$1 AND post=m.id) AS reactions,
    (SELECT count(*)::int FROM room_state WHERE room=$1 AND person<>$3 AND seen>=m.id) AS readers
    FROM ${source} m JOIN people p ON p.id=m.sender LEFT JOIN message_extras e ON e.room=$1 AND e.post=m.id
    LEFT JOIN ${source} q ON q.id=e.reply WHERE m.id=ANY($2::int[])`,[room,result.messages.map(m=>m.id),me]);
  for(const m of result.messages)Object.assign(m,meta.find(e=>e.id===m.id));
  const state=await db.one(`SELECT EXISTS(SELECT 1 FROM room_state WHERE room=$1 AND person<>$2 AND typing>now()-interval '5 seconds') typing,
  (SELECT m.body FROM message_extras e JOIN ${source} m ON m.id=e.post WHERE e.room=$1 AND e.pinned ORDER BY e.post DESC LIMIT 1) pin`,[room,me]);
  return {...result,...state};
 }
 if(d.action==='chatTyping'){
  await db.all('INSERT INTO room_state(room,person,typing) VALUES($1,$2,now()) ON CONFLICT(room,person) DO UPDATE SET typing=now()',[room,me]);return {};
 }
 if(d.action==='chatRead'){
  if(!group)return direct(db,u,d);
  await verify(d.through);
  await db.all('INSERT INTO room_state(room,person,seen) VALUES($1,$2,$3) ON CONFLICT(room,person) DO UPDATE SET seen=greatest(room_state.seen,excluded.seen)',[room,me,d.through]);return {};
 }
 if(d.action==='chatSend'){
  const filename=d.file&&string(d.file.name,'filename',150);
  if(filename)check(typeof d.file.data==='string'&&d.file.data.length<2800000&&/^[a-zA-Z0-9+/]+=*$/.test(d.file.data)&&/\.(jpe?g|png|webp|pdf|docx|xlsx|pptx|txt|mp3|wav|mp4|mov|m4a|csv|zip)$/i.test(filename)&&!/[\\/\x00-\x1f\u202e]/.test(filename),'Unsupported file. Use a photo, PDF, Office file, text, ZIP, audio or video under 2 MB.',400);
  if(d.reply)await verify(d.reply);
  let sent;
  if(group){
   const body=string(d.body,'message',2000),key=string(d.clientId,'identifier',80);
   const rate=await db.one("SELECT count(*)::int n FROM group_posts WHERE sender=$1 AND sent_at>now()-interval '1 minute'",[me]);check(rate.n<20,'Please wait before posting.',429);
   sent=await db.one('INSERT INTO group_posts(channel,sender,body,client_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',[peer,me,body,key]);
   if(!sent){sent=await db.one('SELECT id FROM group_posts WHERE channel=$1 AND sender=$2 AND body=$3 AND client_id=$4',[peer,me,body,key]);check(sent);return sent}
   for(const p of await db.all(groupPeople,[peer,me]))await queuePush(db,p.id,null,null,{title:'New group message',body:'Open RDL',url:'/dashboard?chat=1'});
  }else sent=await direct(db,u,d);
  if(filename||d.reply)await db.all('INSERT INTO message_extras(room,post,reply,filename,attachment) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[room,sent.id,d.reply||null,filename||null,d.file?.data||null]);
  return sent;
 }
 await verify(d.id);
 if(d.action==='chatFile')return await db.one('SELECT filename,attachment FROM message_extras WHERE room=$1 AND post=$2',[room,d.id])||{};
 if(d.action==='chatPin'){
  await db.all('UPDATE message_extras SET pinned=false WHERE room=$1 AND pinned',[room]);
  if(d.pin)await db.all('INSERT INTO message_extras(room,post,pinned) VALUES($1,$2,true) ON CONFLICT(room,post) DO UPDATE SET pinned=true',[room,d.id]);
 }else{
  check(['👍','❤️','😂','🔥','👏','✅',''].includes(d.emoji));
  await db.all('DELETE FROM reactions WHERE room=$1 AND post=$2 AND person=$3',[room,d.id,me]);
  if(d.emoji)await db.all('INSERT INTO reactions VALUES($1,$2,$3,$4)',[room,d.id,me,d.emoji]);
 }
 return {};
}
