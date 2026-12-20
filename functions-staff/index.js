'use strict';
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {onSchedule}=require('firebase-functions/v2/scheduler');
const policy=require('./policy');
const app=initializeApp();
const db=getFirestore(app);
const hub=getFirestore(initializeApp({projectId:'musicala-docentes-hub'},'staff-hub'));
async function directory() {
 const [base,managed]=await Promise.all([hub.collection('teacherDirectory').get(),hub.collection('hubUsers').get()]);
 // A missing directory is an integration error, never an empty list to apply.
 if (base.empty && managed.empty) throw new HttpsError('unavailable','El directorio del HUB no está disponible. No se modificaron accesos.');
 return policy.hubTeachers(new Map(base.docs.map(d=>[policy.emailKey(d.id),d.data()])),new Map(managed.docs.map(d=>[policy.emailKey(d.id),d.data()])));
}
async function syncOne(email,teacher) {
 const ref=db.collection('users').doc(email);
 await db.runTransaction(async tx=>{
  const snap=await tx.get(ref), existing=snap.exists?snap.data():null;
  const patch=policy.profilePatch(existing,teacher || {email,nombre:existing?.displayName || email,activo:false});
  if (!patch || !existing && !teacher) return;
  if (!existing || Object.entries(patch).some(([key,value])=>existing[key]!==value)) tx.set(ref,{...patch,hubSyncedAt:FieldValue.serverTimestamp()},{merge:true});
 });
 const saved=await ref.get();
 return saved.exists ? saved.data() : null;
}
const options={region:'us-central1',maxInstances:3,memory:'256MiB',timeoutSeconds:60,serviceAccount:'1047385643159-compute@developer.gserviceaccount.com'};
exports.resolveHubStaffAccess=onCall(options,async request=>{
 const email=policy.emailKey(request.auth?.token?.email);
 if (!request.auth || !email || request.auth.token.email_verified !== true) throw new HttpsError('unauthenticated','Inicia sesión con tu correo verificado.');
 const teachers=await directory();
 const profile=await syncOne(email,teachers.find(t=>t.email===email));
 const admin=profile && policy.ADMIN.has(String(profile.role).toLowerCase()) && profile.active!==false;
 const teacher=profile && policy.TEACHER.has(String(profile.role).toLowerCase()) && profile.active===true;
 if (!admin && !teacher) throw new HttpsError('permission-denied','Tu correo no está habilitado en Docentes HUB. Solicita a coordinación que lo revise allí.');
 if (request.data?.operation==='directory') return {docentes:teachers.filter(t=>t.activo),source:'docentes-hub'};
 return {profile:{email,role:profile.role,active:profile.active!==false,displayName:profile.displayName||'',source:profile.source||''}};
});
exports.syncHubStaffAccess=onSchedule({...options,schedule:'every 1 minutes',timeZone:'America/Bogota',retryCount:2},async()=>{
 const teachers=await directory(), byEmail=new Map(teachers.map(t=>[t.email,t]));
 const existing=await db.collection('users').where('role','in',[...policy.TEACHER]).get();
 const emails=new Set([...byEmail.keys(),...existing.docs.filter(d=>policy.TEACHER.has(String(d.data().role).toLowerCase())).map(d=>policy.emailKey(d.id)).filter(email=>email.includes('@'))]);
 // Serial batches limit cross-project and transaction concurrency.
 const all=[...emails];for(let i=0;i<all.length;i+=8)await Promise.all(all.slice(i,i+8).map(email=>syncOne(email,byEmail.get(email))));
});
const {createStudentSchedule}=require('./student-schedule');
const {Timestamp}=require('firebase-admin/firestore');
exports.getStudentUpcomingClasses=onCall({...options,invoker:'public'},createStudentSchedule({db,hub,HttpsError,Timestamp}));

const {createProcessTools}=require('./process-tools');
exports.bitacoraProcessTools=onCall({...options,invoker:'public'},createProcessTools({db,FieldValue,HttpsError}));
