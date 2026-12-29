import {messaging} from './chat.mjs';
import {loanAlerts} from './requests.mjs';
import {randomBytes} from 'node:crypto';
import {check} from './db.mjs';
import {string} from './members.mjs';
import {manager,count,notify} from './requests.mjs';
import {queuePush} from './push.mjs';

export const readOperations=['chatFile','assetScan','assetIssues','chatIndex','chatThread'];
export const operations=[...readOperations,'chatTyping','chatPin','chatReact','gearSave','assetLabels','assetCheckout','assetCheckin','assetReport','assetResolve','chatSend','chatRead'];
const equipmentAdmin=u=>manager(u,'Equipment');
const id=v=>count(v,2147483647);
export function assetCode(input){
  const code=typeof input==='string'?input.trim().toUpperCase():'';
  check(/^RDL-[0-9A-F]{24}$/.test(code),'This is not an RDL equipment QR code.',400);
  return code;
}
async function scan(db,user,code){
  const asset=await db.one(`SELECT a.code,a.item,a.unit,e.name,e.quantity,
    (e.active AND a.unit<=e.quantity) AS active,
    EXISTS(SELECT 1 FROM asset_issues i WHERE i.code=a.code AND i.resolved_at IS NULL) AS issue,
    l.id AS loan,l.request,r.owner,l.out_at,p.name AS borrower
    FROM equipment_assets a JOIN equipment e ON e.id=a.item
    LEFT JOIN asset_loans l ON l.code=a.code AND l.in_at IS NULL
    LEFT JOIN requests r ON r.id=l.request LEFT JOIN people p ON p.id=r.owner
    WHERE a.code=$1`,[code]);
  check(asset,'Unknown equipment label.',404);
  const allowReturn=!!asset.loan&&(asset.owner===user.id||equipmentAdmin(user));
  const requests=asset.active&&!asset.issue&&!asset.loan?await db.all(`SELECT r.id,r.owner,r.quantity,r.starts,r.ends,p.name AS requester,
      (SELECT count(*)::int FROM asset_loans l WHERE l.request=r.id) AS collected
    FROM requests r JOIN people p ON p.id=r.owner
    WHERE r.item=$1 AND r.kind='Equipment' AND (r.owner=$2 OR $3)
    AND r.status IN ('Confirmed','Collected') AND r.starts<=now()+interval '30 minutes' AND r.ends>now()
    AND (r.status='Confirmed' OR EXISTS(SELECT 1 FROM asset_loans WHERE request=r.id))
    AND (SELECT count(*) FROM asset_loans WHERE request=r.id)<r.quantity ORDER BY r.starts`,[asset.item,user.id,equipmentAdmin(user)]):[];
  return {code:asset.code,item:asset.item,unit:asset.unit,name:asset.name,active:asset.active,issue:asset.issue,
    checkedOut:!!asset.loan,allowReturn,borrower:allowReturn?asset.borrower:null,
    requests};
}
async function activity(db,user,request,message){
  await db.all('INSERT INTO activity(actor,request,message) VALUES($1,$2,$3)',[user.id,request,message]);
}
async function changeAsset(db,user,data){
  const code=assetCode(data.code);
  const view=await scan(db,user,code);
  const board=equipmentAdmin(user)||user.roles.includes('Executive Board');
  if(data.action==='gearSave'){
    check(board);
    check(!data.photo||(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data.photo)&&data.photo.length<=50000));
    check(!data.cost||(+data.cost>=0&&+data.cost<1e8),'Check the price.',400);
    await db.all('INSERT INTO gear_info(code,photo,purchased,cost) VALUES($1,$2,$3,$4) ON CONFLICT(code) DO UPDATE SET photo=coalesce(excluded.photo,gear_info.photo),purchased=excluded.purchased,cost=excluded.cost',[code,data.photo||null,data.purchased||null,data.cost||null]);
    return {message:'Equipment details saved.'};
  }
  if(data.action==='assetScan'){
    const history=await db.all(`SELECT l.out_at,l.in_at,r.id AS request,p.name AS borrower
      FROM asset_loans l JOIN requests r ON r.id=l.request JOIN people p ON p.id=r.owner
      WHERE l.code=$1 AND (r.owner=$2 OR $3) ORDER BY l.id DESC LIMIT 25`,[code,user.id,board]);
    const issues=await db.all('SELECT description,created_at,resolved_at FROM asset_issues WHERE code=$1 ORDER BY id DESC',[code]);
    const info=await db.one('SELECT photo'+(board?',purchased,cost':'')+' FROM gear_info WHERE code=$1',[code]);
    return {...view,history,board,issues,info};
  }
  if(data.action==='assetReport'){
    const description=string(data.description,'problem description',1200);
    check(!await db.one("SELECT id FROM asset_issues WHERE reporter=$1 AND code=$2 AND resolved_at IS NULL",[user.id,code]),'You have already reported an unresolved problem for this unit.',409);
    await db.all('INSERT INTO asset_issues(code,reporter,description) VALUES($1,$2,$3)',[code,user.id,description]);
    await activity(db,user,null,'Equipment issue reported · '+view.name+' #'+view.unit);
    for(const p of await db.all("SELECT id FROM people WHERE status='Active' AND (president OR 'equipment'=ANY(permissions))"))
      await notify(db,p.id,null,'Equipment issue · '+view.name+' #'+view.unit,null,false,{title:'Equipment issue',body:'Open Equipment to review the report.',url:'/equipment'});
    return {message:'Problem reported. The equipment team has been notified.'};
  }
  if(data.action==='assetCheckout'){
    const r=view.requests.find(r=>r.id===id(data.request));
    check(r,'No eligible approved reservation for this unit.',409);
    const stock=await db.one(`SELECT e.quantity,
      (SELECT coalesce(sum(quantity),0)::int FROM requests WHERE item=e.id AND status='Collected' AND id<>$2) AS reserved
      FROM equipment e WHERE e.id=$1 AND e.active`,[view.item,r.id]);
    check(stock&&stock.reserved+r.quantity<=stock.quantity,'A previous loan has not been returned.',409);
    if(!Number(r.collected))await loanAlerts(db,r);
    await db.all('INSERT INTO asset_loans(code,request,out_by) VALUES($1,$2,$3)',[code,r.id,user.id]);
    await db.all("UPDATE requests SET status='Collected',revision=revision+1 WHERE id=$1",[r.id]);
    await activity(db,user,r.id,'Checked out · '+view.name+' #'+view.unit);
    return {wake:r.id,message:'Check-out recorded. Remember to scan again when returning it.'};
  }
  check(data.action==='assetCheckin'&&view.allowReturn,'Only the borrower or equipment team may return this unit.',403);
  const loan=await db.one('UPDATE asset_loans SET in_at=now(),in_by=$2 WHERE code=$1 AND in_at IS NULL RETURNING request',[code,user.id]);
  check(loan,'This unit has already been returned.',409);
  await db.all(`UPDATE requests SET status='Returned',revision=revision+1 WHERE id=$1
    AND NOT EXISTS(SELECT 1 FROM asset_loans WHERE request=$1 AND in_at IS NULL)`,[loan.request]);
  await activity(db,user,loan.request,'Checked in · '+view.name+' #'+view.unit);
  return {message:'Check-in recorded. Thank you for returning the equipment.'};
}
async function labels(db,user,data){
  check(equipmentAdmin(user));
  const stock=await db.one('SELECT * FROM equipment WHERE id=$1 AND active',[id(data.item)]);
  check(stock&&stock.quantity>0&&stock.quantity<=200,'Choose an active equipment item with 1–200 units.',400);
  const existing=await db.all('SELECT code,unit FROM equipment_assets WHERE item=$1',[stock.id]);
  const units=new Set(existing.map(a=>a.unit));
  const missing=Array.from({length:stock.quantity},(_,i)=>i+1).filter(u=>!units.has(u));
  if(missing.length)await db.all(`INSERT INTO equipment_assets(code,item,unit)
    SELECT code,$1,unit FROM unnest($2::text[],$3::int[]) AS x(code,unit) ON CONFLICT(item,unit) DO NOTHING`,
    [stock.id,missing.map(()=> 'RDL-'+randomBytes(12).toString('hex').toUpperCase()),missing]);
  const assets=await db.all('SELECT code,unit FROM equipment_assets WHERE item=$1 AND unit<=$2 ORDER BY unit',[stock.id,stock.quantity]);
  const {default:QR}=await import('qrcode');
  return {name:stock.name,labels:await Promise.all(assets.map(async a=>({...a,image:await QR.toDataURL(a.code,{width:200,margin:4,errorCorrectionLevel:'M'})})))};
}
async function chat(db,u,d){
  if(d.action==='chatIndex')return {members:await db.all(`SELECT p.id,p.name,p.position,md5(p.profile_photo) AS photo_version,p.status='Active' AND NOT p.must_change_password AS active,
    last.body AS preview,last.sent_at,coalesce(unread.n,0)::int AS unread
    FROM people p
    LEFT JOIN LATERAL (SELECT body,sent_at FROM direct_messages WHERE (sender=$1 AND recipient=p.id) OR (sender=p.id AND recipient=$1) ORDER BY id DESC LIMIT 1) last ON true
    LEFT JOIN LATERAL (SELECT count(*) AS n FROM direct_messages WHERE sender=p.id AND recipient=$1 AND read_at IS NULL) unread ON true
    WHERE p.id<>$1 AND NOT p.analytics_excluded AND ((p.status='Active' AND NOT p.must_change_password) OR last.sent_at IS NOT NULL)
    ORDER BY last.sent_at DESC NULLS LAST,p.name`,[u.id])};
  const peer=id(d.peer);
  check(peer!==u.id,'Choose another member.',400);
  const person=await db.one("SELECT id,name,md5(profile_photo) AS photo_version,status='Active' AND NOT must_change_password AS active FROM people WHERE id=$1",[peer]);
  check(person,'Member not found.',404);
  if(d.action==='chatThread'){
    const before=d.before==null?null:id(d.before);
    const rows=await db.all(`SELECT id,sender,body,sent_at,read_at FROM direct_messages
      WHERE ((sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1)) AND ($3::int IS NULL OR id<$3)
      ORDER BY id DESC LIMIT 51`,[u.id,peer,before]);
    check(person.active||rows.length||before,'Member unavailable.',403);
    return {person,messages:rows.slice(0,50).reverse(),more:rows.length>50};
  }
  if(d.action==='chatRead'){
    await db.all('UPDATE direct_messages SET read_at=now() WHERE sender=$1 AND recipient=$2 AND id<=$3 AND read_at IS NULL',[peer,u.id,id(d.through)]);
    return {};
  }
  check(d.action==='chatSend'&&person.active,'This member is not available for messaging.',403);
  const body=string(d.body,'message',2000);
  const client=string(d.clientId,'message identifier',80);
  const prior=await db.one('SELECT id,recipient,body FROM direct_messages WHERE sender=$1 AND client_id=$2',[u.id,client]);
  if(prior){check(prior.recipient===peer&&prior.body===body,'Message identifier conflict.',409);return {id:prior.id};}
  const rate=await db.one("SELECT count(*)::int AS n FROM direct_messages WHERE sender=$1 AND sent_at>now()-interval '1 minute'",[u.id]);
  check(rate.n<20,'Please wait before sending more messages.',429);
  const sent=await db.one('INSERT INTO direct_messages(sender,recipient,body,client_id) VALUES($1,$2,$3,$4) RETURNING id',[u.id,peer,body,client]);
  await queuePush(db,peer,null,null,{title:'New inbox message',body:'Open RDL',url:'/dashboard?chat=1'});
  return {id:sent.id};
}
export async function operate(db,user,data){
  if(data.action.startsWith('chat'))return messaging(db,user,data,chat);
  if(data.action==='assetLabels')return labels(db,user,data);
  if(data.action==='assetIssues'){
    check(equipmentAdmin(user));
    return {issues:await db.all(`SELECT i.id,i.description,i.created_at,a.code,a.unit,e.name,p.name AS reporter
      FROM asset_issues i JOIN equipment_assets a ON a.code=i.code JOIN equipment e ON e.id=a.item
      JOIN people p ON p.id=i.reporter WHERE i.resolved_at IS NULL ORDER BY i.created_at DESC LIMIT 200`)};
  }
  if(data.action==='assetResolve'){
    check(equipmentAdmin(user));
    check(await db.one('UPDATE asset_issues SET resolved_at=now(),resolved_by=$2 WHERE id=$1 AND resolved_at IS NULL RETURNING id',[id(data.id),user.id]),'Report already resolved.',409);
    await activity(db,user,null,'Equipment issue resolved #'+id(data.id));
    return {message:'Report marked resolved.'};
  }
  return changeAsset(db,user,data);
}
