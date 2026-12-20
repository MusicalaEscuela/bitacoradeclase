'use strict';
const text=v=>String(v||'').trim();
const normalized=v=>text(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ');
const nameKey=v=>normalized(v).replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(Boolean).sort().join(' ');
const ms=v=>v?.toMillis?v.toMillis():v?.seconds?Number(v.seconds)*1000:v instanceof Date?v.getTime():new Date(v||0).getTime();
const email=v=>text(v).toLowerCase();
function contacts(student={}) {
 const result=new Set();
 for(const field of ['email','correo','studentEmail','correoElectronico','emailAcudiente','correoAcudiente','guardianEmail','acudienteEmail']){const value=email(student[field]);if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))result.add(value);}
 for(const field of ['acudiente','guardian','contact','contacto','parent']){const value=email(typeof student[field]==='object'?student[field]?.email:student[field]);if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))result.add(value);}
 if(text(student.id).includes('@'))result.add(email(student.id));return [...result];
}
function names(student={}) {
 return [...new Set([student.nombre,student.nombreCompleto,student.name,student.displayName,[student.nombres,student.apellidos].filter(Boolean).join(' ')].map(nameKey).filter(Boolean))];
}
function matchesStudent(booking,ids,emails,studentNames) {
 const explicit=[booking.studentId,...(Array.isArray(booking.studentIds)?booking.studentIds:[])].map(text).filter(Boolean);
 if(explicit.length)return explicit.some(id=>ids.has(id));
 const bookingEmails=[booking.customerEmail,booking.studentLookupKey,...(Array.isArray(booking.studentEmails)?booking.studentEmails:[])].map(email);
 return bookingEmails.some(value=>emails.has(value)) && studentNames.has(nameKey(booking.customerName));
}
function groupKey(booking) {
 const time=ms(booking.startDate||booking.startDateRaw);if(!Number.isFinite(time)||time<=0)return '';
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',hourCycle:'h23'}).formatToParts(new Date(time)).map(p=>[p.type,p.value]));
 return [parts.year,Number(parts.month),Number(parts.day),Number(parts.hour),Number(parts.minute),normalized(booking.serviceName),normalized(booking.staffEmail||booking.staffName)].join('|');
}
function activeBooking(booking,now) {
 const status=normalized(booking.status);
 const override=booking.manuallyCorrectedStatus&&['confirmed','confirmada','confirmado'].includes(status);
 if(!override&&(booking.supersededByBookingId||booking.supersededBy))return false;
 if(['cancelled','canceled','cancelada','cancelado','declined','rejected','no-show','noshow'].includes(status))return false;
 const start=ms(booking.startDate||booking.startDateRaw),end=ms(booking.endDate||booking.endDateRaw)||start+3600000;
 return Number.isFinite(start)&&start>0&&end>now&&start<=now+45*86400000;
}
function upcomingClasses({bookings,assignments,ids,emails,studentNames,now=Date.now()}) {
 const rooms=new Map(assignments.map(a=>[a.groupKey,a]));
 const eligible=bookings.filter(b=>activeBooking(b,now)&&matchesStudent(b,ids,emails,studentNames));
 // Preserve separate services; collapse old revisions for the same student/slot.
 const priority=b=>(b.manuallyCorrectedStatus?5:normalized(b.status)==='rescheduled'?4:normalized(b.status)==='updated'?3:normalized(b.status)==='confirmed'?2:1);
 const bySlot=new Map();for(const booking of eligible){const key=[ms(booking.startDate||booking.startDateRaw),normalized(booking.serviceName)].join('|');const previous=bySlot.get(key);if(!previous||priority(booking)>priority(previous)||priority(booking)===priority(previous)&&ms(booking.updatedAt)>ms(previous.updatedAt))bySlot.set(key,booking);}
 return [...bySlot.values()].sort((a,b)=>ms(a.startDate||a.startDateRaw)-ms(b.startDate||b.startDateRaw)).slice(0,5).map(b=>{
  const key=groupKey(b),start=ms(b.startDate||b.startDateRaw),end=ms(b.endDate||b.endDateRaw)||start+3600000;
  const home=normalized(b.serviceName)==='mh'||/^mh[ :]/.test(normalized(b.serviceName))||normalized(b.serviceName).includes('musihome');
  const assigned=rooms.get(key)|| (b.roomName?{roomName:b.roomName,roomIndex:b.roomIndex,groupKey:key}:null);
  const conflict=!home&&assigned&&Number(assigned.roomIndex)!==10&&assignments.some(other=>other.groupKey!==key&&other.roomIndex!=null&&assigned.roomIndex!=null&&Number(other.roomIndex)===Number(assigned.roomIndex)&&ms(other.startDate)<end&&ms(other.endDate)>start);
  const roomName=home?'Ubicación del estudiante':conflict?'':text(assigned?.roomName).replace(/\bSalon\b/g,'Salón').replace(/\bMusica\b/g,'Música').replace(/\bMultiproposito\b/g,'Multipropósito');
  return {bookingId:text(b.bookingId||b.id),start:new Date(start).toISOString(),end:new Date(end).toISOString(),serviceName:text(b.serviceName)||'Clase',teacherName:text(b.staffName)||'Docente por confirmar',roomName:roomName||'Salón por confirmar',roomConfirmed:!!roomName,roomConflict:!!conflict,location:text(b.location),status:text(b.status),inProgress:start<=now&&end>now};
 });
}
module.exports={contacts,names,matchesStudent,groupKey,activeBooking,upcomingClasses,ms};
