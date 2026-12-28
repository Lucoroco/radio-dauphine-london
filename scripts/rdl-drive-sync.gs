/**
 * RDL Drive permission reconciler — run under the RDL Drive owner's account.
 * Enable Advanced Google Drive service (v3). Script Properties:
 * RDL_DRIVE_SYNC_KEY = same secret as Vercel Preview, never in source.
 * RDL_APPLY = YES only after reviewing preview and approved identities.
 * RDL_REVOKE = YES only after confirming managed revocations.
 */
const RDL_SHEET='1WJu75scW2WeHPXbpl6U8R1yO_fgc0sQ_FA7TVECf-08';
const RDL_ORIGIN='https://rdl-dauphine.co.uk/api/portal?driveSync=1';
const RDL_ROOT='14RkL0Nn2my4Uof74OT3Byxm4vXkBvGbx';
const RDL_PARENTS=['10t1m1J7zndhsbhSr6gGaW6NEU1chJisX','1Is-1a7S9OiewC8ixHRJgd-Ged1X0fmjT','1I-XBkaJWtVtiaL39InexOPSzUM1lOe8i'];
const RDL_FOLDERS=['1ThmX-VhR5z9CmBQjqfsV1cv1j_WbaHMr','1TKybla4qu7wNzlKSirGzW8Se-D_t_khy','1fAnuIeiTx7Bvwf6tCWf8sGaFKrkwFT96','1Y15UqbbxhTyyJUV2Dmx4oDNIXbOmOh3t','1FOiUPc9t0HgO5YjKCaNOZRTIaqcEnPlk','1HOQaFKhMC-qZf3XcUWDC6P6ZD1B6ECMF','1tNIjtsHw5WsffESaWrrXVNC_AcY2TuVb','1hcPgSLnibmG9MSdfWwkNWlHOsN23OBNr','1h4n8Cm2P1V40gBc6RJd-pdWClbsQlz4h','1_ABs7Wo54XVr7V5jz-9mMB2SH_dTTBVX','19w-8TQuQbQFFgZdMbT8i19LCPbJu-Pxe','1umelDzBmJwfAVcRloXJkZ2PWiNgW3ysK','1VCCgQAvZYLmCAmhYmr__a6Z6AgwwqqCY','1sKYGPDGpoG_AAtMPtrsHywfVTTmjBm5x','10R_8U6ROtnG0gJtn6qFsS5_1IqWTuTF6','1TLoJ-zIE1HGc7Xn-2jTxf63t3sQUy2pH','1UYZ80C0a-0QXoyhr6BI5xR1iL39EqMEK','1Cnn6bDH0WMzCEtInk6Q-ynDqXJHOsFT6','1KJGVcQwgLmQuC8T-9Ja3YsKafM7t-K4W','1z8Vllbc-pNKe-csk7axBBWv5Ni85QENk'];
const normName=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const normEmail=s=>String(s).trim().toLowerCase();
const isEmail=s=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
function roster_(){
 const key=PropertiesService.getScriptProperties().getProperty('RDL_DRIVE_SYNC_KEY');
 if(!key||key.length<32)throw Error('Missing private RDL_DRIVE_SYNC_KEY.');
 const res=UrlFetchApp.fetch(RDL_ORIGIN,{headers:{Authorization:'Bearer '+key},followRedirects:false,muteHttpExceptions:true});
 if(res.getResponseCode()!==200)throw Error('Portal roster unavailable; no permissions changed.');
 const data=JSON.parse(res.getContentText());
 if(data.version!==1||!Array.isArray(data.members)||!data.members.some(p=>p.president))throw Error('Invalid roster; no permissions changed.');
 return data.members;
}
function permissions_(id){
 const out=[];let pageToken;
 do{const res=Drive.Permissions.list(id,{fields:'nextPageToken,permissions(id,type,role,emailAddress,deleted,permissionDetails)',pageToken,supportsAllDrives:true});out.push(...(res.permissions||[]));pageToken=res.nextPageToken;}while(pageToken);
 return out.filter(p=>!p.deleted);
}
function input_(){
 if(permissions_(RDL_SHEET).some(p=>p.role!=='owner'))throw Error('The response spreadsheet must be private to the owner before syncing.');
 const ss=SpreadsheetApp.openById(RDL_SHEET),form=ss.getSheetByName('Form responses 1');
 if(!form)throw Error('Response tab not found.');
 const data=form.getDataRange().getDisplayValues(),headers=data.shift(),ni=headers.indexOf('Full name'),ei=headers.indexOf('Personnal email address');
 if(ni<0||ei<0)throw Error('Form headers changed.');
 const map=new Map();
 for(const r of data){const n=normName(r[ni]),email=normEmail(r[ei]);if(n&&isEmail(email)){if(!map.has(n))map.set(n,new Set());map.get(n).add(email);}}
 let approvals=ss.getSheetByName('RDL Access Approval');
 if(!approvals){approvals=ss.insertSheet('RDL Access Approval');approvals.getRange(1,1,1,5).setValues([['Portal member ID','Name','Personal email','Approved (YES)','Notes']]);approvals.setFrozenRows(1);}
 const rows=approvals.getDataRange().getDisplayValues().slice(1),approved=new Map();
 for(const row of rows){if(String(row[3]).trim().toUpperCase()!=='YES')continue;const id=Number(row[0]),email=normEmail(row[2]);if(!Number.isSafeInteger(id)||!isEmail(email)||approved.has(id))throw Error('Invalid/duplicate approved member ID.');approved.set(id,email);}
 if(new Set(approved.values()).size!==approved.size)throw Error('Two approved members share one personal address.');
 return {map,approvals,approved};
}
/** Writes candidates only to the owner's private response spreadsheet, never shares anything. */
function previewIdentities(){
 const members=roster_(),{map,approvals}=input_();
 const known=new Set(approvals.getDataRange().getDisplayValues().slice(1).map(r=>Number(r[0])));
 const newRows=[];
 for(const m of members){if(m.president||known.has(m.id))continue;const candidates=[...(map.get(normName(m.name))||[])];newRows.push([m.id,m.name,candidates.length===1?candidates[0]:'','',candidates.length===1?'Verify identity before entering YES':candidates.length?'Ambiguous responses: verify manually':'No unique response']);}
 if(newRows.length)approvals.getRange(approvals.getLastRow()+1,1,newRows.length,5).setValues(newRows.map(row=>row.map(v=>typeof v==='string'&&/^[=+\-@]/.test(v)?"'"+v:v)));
 console.log('Candidate rows added: '+newRows.length+'. Review approval tab privately.');
}
function checkParents_(){
 // Sharing a parent could give a member inherited access to every show.
 for(const id of [RDL_ROOT,...RDL_PARENTS]){if(permissions_(id).some(p=>p.role!=='owner'))throw Error('A restricted parent has non-owner sharing. Resolve inherited access before sync.');}
}
function reconcile_(apply){
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  const members=roster_(),{map,approved}=input_(),properties=PropertiesService.getScriptProperties();
  if(apply&&properties.getProperty('RDL_APPLY')!=='YES')throw Error('Apply is disabled. Preview and review before enabling.');
  checkParents_();
  const desired=new Map();
  for(const m of members){
   if(m.president)continue; // Already owns Drive; never change owner privileges.
   const email=approved.get(m.id);if(!email)continue;
   const source=map.get(normName(m.name));
   if(!source||source.size!==1||!source.has(email))throw Error('Approved identity no longer matches a unique form response; review before sync.');
   for(const f of m.folders){if(!RDL_FOLDERS.includes(f.id)||!['reader','writer'].includes(f.role))throw Error('Unknown folder or role; no permissions changed.');desired.set(f.id+'|'+email,{folder:f.id,email,role:f.role});}
  }
  const prefix='RDL_GRANT_';
  const propKey=k=>prefix+Utilities.base64EncodeWebSafe(k).replace(/=+$/,'');
  const state={};
  for(const [key,value] of Object.entries(properties.getProperties()))if(key.startsWith(prefix)){const entry=JSON.parse(value);state[entry.key]=entry;}
  const current=new Map(RDL_FOLDERS.map(id=>[id,permissions_(id)]));
  // Existing manually assigned/unexpected access is reported, not silently revoked.
  let conflicts=0;
  for(const [id,perms] of current){for(const p of perms){if(p.role==='owner')continue;const key=id+'|'+normEmail(p.emailAddress||'');if(p.type!=='user'||(!desired.has(key)&&!state[key])||(desired.has(key)&&!state[key]&&p.role!==desired.get(key).role))conflicts++;}}
  if(conflicts){console.log('Manual/unexpected permissions: '+conflicts+'. Review restricted folders.');if(apply)throw Error('Resolve manual access conflicts before applying.');}
  let adds=0,updates=0,revokes=0;
  for(const [k,d] of desired){
   const existing=current.get(d.folder).find(p=>p.type==='user'&&normEmail(p.emailAddress||'')===d.email);
   if(!existing){adds++;if(apply){const p=Drive.Permissions.create({type:'user',role:d.role,emailAddress:d.email},d.folder,{sendNotificationEmail:false,supportsAllDrives:true,fields:'id'});state[k]={key:k,folder:d.folder,permission:p.id};properties.setProperty(propKey(k),JSON.stringify(state[k]));}}
   else if(state[k]&&state[k].permission===existing.id&&existing.role!==d.role){updates++;if(apply)Drive.Permissions.update({role:d.role},d.folder,existing.id,{supportsAllDrives:true});}
  }
  for(const [k,s] of Object.entries(state)){if(desired.has(k))continue;revokes++;if(apply&&properties.getProperty('RDL_REVOKE')==='YES'){if(current.get(s.folder)?.some(p=>p.id===s.permission&&p.role!=='owner'))Drive.Permissions.remove(s.folder,s.permission,{supportsAllDrives:true});delete state[k];properties.deleteProperty(propKey(k));}}
  console.log(JSON.stringify({mode:apply?'apply':'preview',adds,updates,revokes,conflicts,approved:approved.size}));
 }finally{lock.releaseLock();}
}
function previewDriveAccess(){reconcile_(false);}
function syncDriveAccess(){reconcile_(true);}
function installDriveSync(){if(PropertiesService.getScriptProperties().getProperty('RDL_APPLY')!=='YES')throw Error('Enable RDL_APPLY only after preview.');if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='syncDriveAccess'))ScriptApp.newTrigger('syncDriveAccess').timeBased().everyHours(6).create();}
