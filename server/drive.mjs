import {createHash,timingSafeEqual} from 'node:crypto';
import {check} from './db.mjs';
const hash=v=>createHash('sha256').update(v).digest();
export function authorizeDriveSync(header){
 const secret=process.env.RDL_DRIVE_SYNC_KEY;
 check(secret&&secret.length>=32&&typeof header==='string'&&timingSafeEqual(hash(header),hash('Bearer '+secret)),'Drive sync not authorised.',403);
}
export async function driveRoster(db,header){
 authorizeDriveSync(header);
 // No personal profiles, contact addresses, password hashes, or messages leave Neon.
 const members=await db.all("SELECT id,name,email,roles,teams,shows,president FROM people WHERE status='Active' AND NOT must_change_password ORDER BY id");
 return {version:1,members:members.map(p=>({id:p.id,name:p.name,president:p.president,folders:driveFolders(p).map(({id,role})=>({id,role}))}))};
}
const common=[['Community','1ThmX-VhR5z9CmBQjqfsV1cv1j_WbaHMr'],['Brand Assets','1TKybla4qu7wNzlKSirGzW8Se-D_t_khy'],['Studio & Equipment','1fAnuIeiTx7Bvwf6tCWf8sGaFKrkwFT96']];
const shows=[["Alizée's Show","1Y15UqbbxhTyyJUV2Dmx4oDNIXbOmOh3t"],["Camille's Show","1FOiUPc9t0HgO5YjKCaNOZRTIaqcEnPlk"],["Eudes' Show","1HOQaFKhMC-qZf3XcUWDC6P6ZD1B6ECMF"],["News at the Table","1tNIjtsHw5WsffESaWrrXVNC_AcY2TuVb"],["Politics Around the Table","1hcPgSLnibmG9MSdfWwkNWlHOsN23OBNr"],["Fashion & Culture","1h4n8Cm2P1V40gBc6RJd-pdWClbsQlz4h"],["Red Wax Music","1_ABs7Wo54XVr7V5jz-9mMB2SH_dTTBVX"],["Campus Around the Table","19w-8TQuQbQFFgZdMbT8i19LCPbJu-Pxe"],["Around the Table","1umelDzBmJwfAVcRloXJkZ2PWiNgW3ysK"],["Alumni Stories","1VCCgQAvZYLmCAmhYmr__a6Z6AgwwqqCY"],["Professionals at the Table","1sKYGPDGpoG_AAtMPtrsHywfVTTmjBm5x"]];
const teams=[["Partnerships & Guest Relations","10R_8U6ROtnG0gJtn6qFsS5_1IqWTuTF6"],["News","1TLoJ-zIE1HGc7Xn-2jTxf63t3sQUy2pH"],["Events","1UYZ80C0a-0QXoyhr6BI5xR1iL39EqMEK"],["Editorial & Production","1Cnn6bDH0WMzCEtInk6Q-ynDqXJHOsFT6"],["Communication & Design","1KJGVcQwgLmQuC8T-9Ja3YsKafM7t-K4W"]];
const board=['Executive Board','1z8Vllbc-pNKe-csk7axBBWv5Ni85QENk'];
const norm=v=>String(v).normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[’']/g,'').trim().toLowerCase();
const aliases={"partnerships & sponsorships":'partnerships & guest relations',"partnerships, sponsorships & guest relations":'partnerships & guest relations',"partnerships and guest relations":'partnerships & guest relations'};
const match=(a,b)=>{const x=norm(a);return (aliases[x]||x)===norm(b);};
export function driveFolders(user){
 const list=[...common,...shows.filter(([name])=>user.president||user.roles.includes('Head of Show')&&user.shows.some(s=>match(s,name))),...teams.filter(([name])=>user.president||user.teams.some(s=>match(s,name)))];
 if(user.president||user.roles.includes('Executive Board'))list.push(board);
 return list.map(([name,id])=>({name,id,url:'https://drive.google.com/drive/folders/'+id,role:user.president||name===board[0]||shows.some(([n])=>n===name)||teams.some(([n])=>n===name)?'writer':'reader'}));
}
