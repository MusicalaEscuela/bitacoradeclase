'use strict';
const ADMIN = new Set(['admin','administrator','administrador','administradora','administrative','administrativo','administrativa','direction','direccion','dirección']);
const TEACHER = new Set(['teacher','docente','profesor','profesora']);
const emailKey = value => String(value || '').trim().toLowerCase();
const role = value => String(value || '').trim().toLowerCase();
function expiresAt(value) {
 if (value == null || value === 0) return 0;
 if (typeof value.toMillis === 'function') return value.toMillis();
 if (typeof value === 'object' && typeof value.seconds === 'number') return value.seconds * 1000;
 const result = typeof value === 'number' ? value : Date.parse(value);
 return Number.isFinite(result) ? result : -1;
}
function hubTeachers(directory, managed, now = Date.now()) {
 const keys = new Set([...directory.keys(), ...managed.keys()]);
 return [...keys].sort().map(email => {
  const base = directory.get(email), data = managed.get(email);
  const expiry = expiresAt(data?.accessExpiresAt);
  return {email, nombre:String(data?.label || data?.name || base?.name || email).trim(), alias:'', id:email,
   activo: data ? data.enabled !== false && expiry >= 0 && (!expiry || now <= expiry) : base?.enabled === true};
 });
}
// Never infer administrative rights from the HUB. Preserve existing admins,
// and never overwrite a student/family/unknown profile with a teacher account.
function profilePatch(existing, teacher) {
 if (ADMIN.has(role(existing?.role))) return null;
 if (existing && !TEACHER.has(role(existing.role))) return null;
 return {email:teacher.email, role:'docente', active:teacher.activo === true,
  displayName:teacher.nombre, source:'docentes-hub', syncOrigin:'musicala-docentes-hub', teacherAccessManaged:true};
}
module.exports={ADMIN,TEACHER,emailKey,hubTeachers,profilePatch,expiresAt};
