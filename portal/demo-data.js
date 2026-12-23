// Fictional fixtures for the read-only preview. Never request data from the portal API.
import {today,shift} from './ui.js';

export function sampleWorkspace(member=false){
 function profile(id,name,position,roles,teams,shows,status,email=null){
   return {id,name,position,roles,teams,shows,status,email,president:id===1,permissions:[]};
 }
 const members=[
   profile(1,'Lucas Hombecq','President',['Executive Board'],[],[],'Active','alex@example.invalid'),
   profile(2,'Charlie Reed','Head of Show',['Head of Show'],[],['Red Wax Music'],'Active','charlie@example.invalid'),
   profile(3,'Jamie Quinn','Head of Team',['Head of Team'],['Editorial & Production'],[],'Directory','jamie@example.invalid'),
   profile(4,'Robin Lane','Vice-President',['Executive Board'],[],[],'Active','robin@example.invalid'),
   profile(5,'Sam Ellis','Team Member',['Team Member'],['Events'],[],'Directory','sam@example.invalid'),
   profile(6,'Taylor Lewis','Community Member',['Community Member'],[],[],'Directory','taylor@example.invalid')
 ];
 const user=members[member?1:0];
 const next=shift(today(),1),second=shift(next,1),third=shift(next,2);
 // Offset calculated from the displayed date; calendar samples are always on London time.
 function start(day,h){
   const initial=new Date(day+'T'+h+':00Z');
   const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',timeZoneName:'shortOffset'}).formatToParts(initial);
   const name=parts.find(p=>p.type==='timeZoneName')?.value||'GMT';
   return new Date(+initial-Number(name.match(/\+(\d+)/)?.[1]||0)*3600000);
 }
 function recording(id,date,at,duration,status,title,owner){
   const p=members[owner-1],s=start(date,at);
   return {id,owner,kind:'Studio',starts:s.toISOString(),ends:new Date(+s+duration*60000).toISOString(),
     requester:p.name,status,revision:1,details:{title,purpose:'Example episode planning',group:owner===2?'Red Wax Music':'Around the Table',
      participants:[{first:p.name.split(' ')[0],last:p.name.split(' ')[1],email:p.email||'guest@example.invalid'}]},
      response:'',approver_name:status==='Confirmed'?members[0].name:null};
 }
 const records=[
   recording(1,next,'10:00',90,'Confirmed','Behind the record',2),
   recording(2,next,'13:00',60,'Pending','Campus conversation',2),
   recording(3,second,'15:00',90,'Confirmed','Alumni interview',1)
 ];
 const block={id:4,owner:1,kind:'Block',requester:members[0].name,status:'Blocked',starts:start(next,'16:00').toISOString(),ends:start(next,'17:00').toISOString(),details:{title:'Equipment check'},revision:1,response:''};
 const host={id:5,owner:2,kind:'Appointment',requester:members[1].name,host:4,host_name:members[3].name,status:'Confirmed',starts:start(third,'13:00').toISOString(),ends:start(third,'13:30').toISOString(),details:{title:'Programme review',purpose:'Example meeting'},revision:1,response:''};
 const all=[...records,block,host];
 const notification={id:1,person:user.id,seen:false,created_at:new Date().toISOString(),message:member?'Your studio request was confirmed.':'A new studio request is awaiting review.',request:member?1:2};
 return {user,board:members.filter(p=>p.roles.includes('Executive Board')&&p.status==='Active').map(({id,name,position})=>({id,name,position})),
   settings:{studio:'EY Recording Studio',opening:480,closing:1320,instructions:'',guidelines:'Check access arrangements before coming to the studio.',announcement:''},
   requests:member?all.filter(r=>r.owner===user.id||r.host===user.id):all,
   slots:[...records,block].map(({starts,ends,status})=>({starts,ends,status})),waiting:[],
   equipment:[{id:1,name:'Portable microphone',quantity:4,active:true},{id:2,name:'Camera',quantity:2,active:true},{id:3,name:'Tripod',quantity:3,active:true}],
   loans:[],notifications:[notification],activity:[],members:member?[]:members,integrations:member?{}:{mail:false,calendar:false,retries:0},demo:true};
}
