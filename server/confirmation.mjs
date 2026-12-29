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
  doc.rect(0,0,596,8).fill('#102aa4');
  doc.roundedRect(52,179,491,100,10).fill('#eff4ff');
  doc.roundedRect(403,45,140,28,14).fill('#dcf7ed');
  if(/\bEY\b/i.test(booking.studio))doc.image(Buffer.from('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','base64'),196,51,{fit:[43,43]});
  doc.image('assets/10171a2c5898.png',52,42,{fit:[122,65]});
  doc.font('Helvetica-Bold').fillColor('#126750').fontSize(11).text('CONFIRMED',403,54,{width:140,align:'center'});
  doc.fillColor('#173ad1').text(ref,340,84,{align:'right'});
  doc.fontSize(26).fillColor('#0f1b47').text('Studio Booking Confirmation',52,130);
  function field(label,value) {
    if(!value) return;
    if(doc.y>710) doc.addPage();
    doc.moveDown(.8).fillColor('#173ad1').font('Helvetica-Bold').fontSize(10).text(label.toUpperCase());
    doc.moveDown(.25).fillColor('#0f1b47').font('Helvetica').fontSize(13).text(value,{lineGap:2});
  }
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#173ad1').text('STUDIO  /  LONDON',68,195);
  doc.fontSize(15).fillColor('#0f1b47').text(booking.studio,68,214,{width:455,height:35,ellipsis:true});
  doc.fontSize(12).text(start.toFormat('cccc, dd LLLL yyyy')+'    |    '+start.toFormat('HH:mm')+' - '+end.toFormat('HH:mm')+' London time',68,252);
  doc.x=52;doc.y=284;


  field('Programme',booking.details.group+' · '+booking.details.title);
  field('Booking lead',booking.responsible);
  field('Participants',booking.details.participants.map((p,i)=>(i+1)+'. '+p.first+' '+p.last+(p.external?' (guest)':'')).join('\n'));
  field('Access instructions',booking.instructions);
  field('Approved by',(booking.approved_by||'RDL')+' · '+(booking.position||'Booking team')+' · Radio Dauphine London');
  if(doc.y>675)doc.addPage();
  doc.moveDown(2).font('Helvetica-Bold').fontSize(10).fillColor('#173ad1').text('ISSUED BY RADIO DAUPHINE LONDON   /   '+ref);
  doc.moveDown(.6).font('Helvetica').fillColor('#435374').text('Show this confirmation on arrival. It records an RDL reservation. Venue access remains subject to local reception and identification requirements.').moveDown(.5).text('Generated '+DateTime.now().setZone(zone).toFormat('dd LLL yyyy, HH:mm')+' London time');
  doc.end();
  return done;
}
