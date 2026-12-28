import PDFDocument from 'pdfkit';
import {DateTime} from 'luxon';
import {zone} from './requests.mjs';
import {check} from './db.mjs';
import {participantSQL} from './studio.mjs';

export async function confirmation(db,user,id){
  check(!user.must_change_password);
  const booking=await db.one(`SELECT r.*,p.name AS responsible,a.name AS approved_by,a.position,
    s.studio,s.instructions FROM requests r JOIN people p ON p.id=r.owner
    LEFT JOIN people a ON a.id=r.approver CROSS JOIN settings s JOIN people viewer ON viewer.id=$2
    WHERE r.id=$1 AND r.kind='Studio' AND r.status='Confirmed' AND ($3 OR ${participantSQL('r','viewer')})`,[id,user.id,!!user.president]);
  check(booking,'Only confirmed bookings can be downloaded.',404);
  const start=DateTime.fromJSDate(booking.starts,{zone});
  const end=DateTime.fromJSDate(booking.ends,{zone});
  const ref='RDL-BK-'+start.year+'-'+String(id).padStart(3,'0');
  const doc=new PDFDocument({size:'A4',margin:52,info:{Title:ref+' · Studio Booking Confirmation'}});
  const buffers=[];
  const done=new Promise((resolve,reject)=>{
    doc.on('data',chunk=>buffers.push(chunk));
    doc.on('error',reject);
    doc.on('end',()=>resolve(Buffer.concat(buffers)));
  });
  doc.image('assets/10171a2c5898.png',52,42,{fit:[122,65]});
  doc.font('Helvetica-Bold').fillColor('#126750').fontSize(11).text('CONFIRMED',340,58,{align:'right'});
  doc.fillColor('#173ad1').text(ref,340,78,{align:'right'});
  doc.fontSize(26).fillColor('#0f1b47').text('Studio Booking Confirmation',52,140);
  function field(label,value) {
    if(!value) return;
    if(doc.y>710) doc.addPage();
    doc.moveDown(.8).fillColor('#173ad1').font('Helvetica-Bold').fontSize(10).text(label.toUpperCase());
    doc.moveDown(.25).fillColor('#0f1b47').font('Helvetica').fontSize(13).text(value,{lineGap:2});
  }
  field('Location',booking.studio);
  field('London time',start.toFormat('cccc, dd LLLL yyyy · HH:mm')+' - '+end.toFormat('HH:mm')+' ('+end.diff(start,'minutes').minutes+' minutes)');
  field('Programme',booking.details.group+' · '+booking.details.title);
  field('Booking lead',booking.responsible);
  field('Participants',booking.details.participants.map((p,i)=>(i+1)+'. '+p.first+' '+p.last+(p.external?' (guest)':'')).join('\n'));
  field('Access instructions',booking.instructions);
  field('Approved by',(booking.approved_by||'RDL')+' · '+(booking.position||'Booking team')+' · Radio Dauphine London');
  doc.end();
  return done;
}
