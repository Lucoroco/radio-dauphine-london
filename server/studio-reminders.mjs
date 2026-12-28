import {transaction} from './db.mjs';
export function reminders(starts,ends,now=Date.now()){
 const start=+new Date(starts),end=+new Date(ends);
 return [
  [start-86400000,start-3600000,'Studio in 24 hours','Remember to check in when you arrive at the studio.'],
  [start-3600000,start,'Studio in 1 hour','Remember to check in when you arrive at the studio.'],
  [end-600000,end,'10 minutes left','Please tidy up and leave the studio on time.',true]
 ].filter(([due])=>due>now&&due>=start-86400000).map(([due,expires,title,body,silent=false])=>({due:new Date(due),payload:{title,body,silent,expires,reminder:true,url:'/bookings'}}));
}
// Only job identifiers travel through the queue. Re-read Neon at every wake-up.
export async function scheduleWakeups(request,jobId=null){
 const jobs=await transaction(db=>db.all(`SELECT id,due FROM jobs WHERE kind='push' AND payload->>'reminder'='true'
 AND request=$1 AND ($2::bigint IS NULL OR id=$2) AND attempts<8`,[request,jobId]),false);
 if(!jobs.length)return;
 const {send}=await import('@vercel/queue');
 await Promise.all(jobs.map(({id,due})=>{
   const seconds=Math.max(1,Math.ceil((+new Date(due)-Date.now())/1000));
   const hop=Math.ceil(seconds/432000);
   return send('studio-reminders',{request,id},{delaySeconds:Math.min(seconds,432000),retentionSeconds:604800,
    idempotencyKey:'studio-'+id+'-'+new Date(due).getTime()+'-'+hop});
 }));
}
