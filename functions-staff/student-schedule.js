'use strict';
const model=require('./student-schedule-model');
const ADMIN=new Set(['admin','administrator','administrador','administradora','administrative','administrativo','administrativa','direction','direccion','dirección']);
const PORTAL=new Set(['student','estudiante','acudiente','guardian','parent','padre','madre','apoderado']);
const canonical=(id,data)=>String(data?.canonicalStudentId||id||'');
const linked=p=>[p.studentId,p.studentKey,p.estudianteId,...(Array.isArray(p.studentIds)?p.studentIds:[]),...(Array.isArray(p.students)?p.students:[])].filter(v=>typeof v==='string'&&v&&!v.includes('/')).slice(0,30);
function createStudentSchedule({db,hub,HttpsError,Timestamp}) {
 let cache=null,pending=null;
 async function calendar(){
  if(cache&&Date.now()-cache.loadedAt<20000)return cache;
  if(pending)return pending;
  pending=(async()=>{const now=Date.now(),from=Timestamp.fromMillis(now-86400000),until=Timestamp.fromMillis(now+45*86400000);
   const [bookings,rooms]=await Promise.all(['calendarioWix','roomAssignments'].map(col=>hub.collection(col).where('startDate','>=',from).where('startDate','<=',until).orderBy('startDate','asc').limit(5000).get()));
   if(bookings.size>=5000||rooms.size>=5000)throw new HttpsError('resource-exhausted','No se pudo verificar toda la agenda. Consulta a coordinación.');
   cache={bookings:bookings.docs.map(d=>({id:d.id,...d.data()})),assignments:rooms.docs.map(d=>({id:d.id,...d.data()})),loadedAt:Date.now()};return cache;
  })().finally(()=>{pending=null;});return pending;
 }
 return async request=>{
  const email=String(request.auth?.token?.email||'').trim().toLowerCase();
  if(!request.auth||!email||request.auth.token.email_verified!==true)throw new HttpsError('unauthenticated','Inicia sesión para consultar tu próxima clase.');
  const studentId=typeof request.data?.studentId==='string'?request.data.studentId.trim():'';
  if(!studentId||studentId.length>200||studentId.includes('/'))throw new HttpsError('invalid-argument','Selecciona un estudiante válido.');
  const profile=await db.collection('users').doc(email).get(),access=profile.exists?profile.data():null,role=String(access?.role||'').toLowerCase();
  if(!access||access.active===false||!ADMIN.has(role)&&!PORTAL.has(role))throw new HttpsError('permission-denied','Este perfil no tiene acceso al portal estudiantil.');
  const allowed=linked(access);
  const studentSnap=await db.collection('students').doc(studentId).get();
  if(!studentSnap.exists)throw new HttpsError('permission-denied','No se pudo verificar el estudiante.');
  const student={id:studentSnap.id,...studentSnap.data()},selectedCanonical=canonical(studentId,student);
  let related=[];
  if(!ADMIN.has(role)){
   if(!allowed.length)throw new HttpsError('permission-denied','Tu perfil no tiene estudiantes vinculados.');
   related=await db.getAll(...allowed.map(id=>db.collection('students').doc(id)));
   if(!allowed.includes(studentId)&&!related.some(s=>s.exists&&canonical(s.id,s.data())===selectedCanonical))throw new HttpsError('permission-denied','No tienes acceso a la agenda de este estudiante.');
  }
  const records=[student,...related.filter(s=>s.exists&&canonical(s.id,s.data())===selectedCanonical).map(s=>({id:s.id,...s.data()}))];
  const ids=new Set([studentId,selectedCanonical,...records.map(s=>s.id)]),emails=new Set(records.flatMap(model.contacts)),studentNames=new Set(records.flatMap(model.names));
  if(!ADMIN.has(role))emails.add(email);
  else {
   // Admin preview uses the student's linked family emails, never the admin's.
   const families=await Promise.all([db.collection('users').where('studentIds','array-contains',studentId).limit(30).get(),db.collection('users').where('studentId','==',studentId).limit(30).get()]);
   families.flatMap(s=>s.docs).filter(d=>PORTAL.has(String(d.data().role).toLowerCase())&&d.data().active!==false).forEach(d=>{const e=String(d.data().email||d.id).toLowerCase();if(e.includes('@'))emails.add(e);});
  }
  const loaded=await calendar();
  const classes=model.upcomingClasses({...loaded,ids,emails,studentNames});
  return {studentId,classes,verifiedAt:new Date(loaded.loadedAt).toISOString(),horizonDays:45,source:'wixbookingsmusicala'};
 };
}
module.exports={createStudentSchedule};
