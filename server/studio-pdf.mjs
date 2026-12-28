import PDFDocument from 'pdfkit';
import {studioHistory,memberSelection} from './studio.mjs';
import {check} from './db.mjs';
const date=v=>v?new Date(v).toLocaleString('en-GB',{timeZone:'Europe/London',dateStyle:'medium',timeStyle:'long'}):'Not recorded';
const names=arr=>(arr||[]).map(p=>p.name+(p.external?' (guest)':'')).join(', ')||'None recorded';
export async function studioPdf(db,user,values){
 check(user.president);
 const members=memberSelection(values),{bookings}=await studioHistory(db,user,members,true);
 const filters=members.length?await db.all('SELECT name FROM people WHERE id=ANY($1::int[]) AND NOT analytics_excluded ORDER BY name',[members]):[];
 const doc=new PDFDocument({size:'A4',margin:45,bufferPages:true,info:{Title:'RDL - Studio analytics',Author:'Radio Dauphine London'}});
 const chunks=[];const result=new Promise((resolve,reject)=>{doc.on('data',v=>chunks.push(v));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);});
 const line=t=>doc.font('Helvetica').fontSize(10).fillColor('#172446').text(t,{lineGap:2});
 const room=n=>{if(doc.y+n>doc.page.height-70)doc.addPage();};
 const heading=t=>{room(55);doc.moveDown(.5).font('Helvetica-Bold').fontSize(13).fillColor('#183ddd').text(t).moveDown(.25);};
 doc.font('Helvetica-Bold').fillColor('#121e47').fontSize(24).text('Studio analytics');
 line('Radio Dauphine London | Private - President only');
 line('Exported: '+date(Date.now()));
 line('Member selection: '+(members.length?filters.map(p=>p.name).join(', ')||'No matching members':'All members'));
 line(bookings.length+' studio bookings. London time. Actual presence is based on registered check-ins, not inferred.');
 for(const r of bookings){
  heading('#'+r.id+' | '+(r.title||'Studio booking')+' | '+r.status);
  line('Booking lead: '+r.requester+' | '+(r.group||''));
  line('Scheduled: '+date(r.scheduled_start)+' to '+date(r.scheduled_end));
  line('Session closed: '+date(r.closed_at));
  line('Expected members: '+names(r.expected));
  line('Attendance:');
  if(!r.attendance.length)line('  No check-ins recorded.');
  for(const a of r.attendance)line('  '+a.name+' | In: '+date(a.checked_in)+' | Out: '+date(a.checked_out));
  line('Reports: '+r.reports.length);
  for(const x of r.reports){
   room(85);line((x.author||'Deleted account')+' | '+date(x.created_at));line(x.description);
   line('Checked in at report time: '+names(x.present));line('Expected: '+names(x.expected));
   if(x.photo){room(185);try{doc.image(Buffer.from(x.photo.split(',')[1],'base64'),{fit:[245,160]});doc.moveDown(.5);}catch{line('Photo could not be rendered.');}}
  }
 }
 if(!bookings.length)line('No studio bookings match this selection.');
 const range=doc.bufferedPageRange();
 for(let i=0;i<range.count;i++){doc.switchToPage(i);doc.fontSize(8).fillColor('#6a748a').text('RDL confidential | '+(i+1)+' / '+range.count,45,doc.page.height-50,{lineBreak:false});}
 doc.end();return result;
}
