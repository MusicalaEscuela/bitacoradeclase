const test=require('node:test'),assert=require('node:assert/strict');
const {hubTeachers,profilePatch}=require('../policy');
const teacher=(extra={})=>({email:'t@example.com',nombre:'Docente',activo:true,...extra});
test('Managed access overrides a stale directory, including expiry and disable',()=>{
 const base=new Map([['a@example.com',{name:'A',enabled:true}],['b@example.com',{name:'B',enabled:true}],['c@example.com',{name:'C',enabled:false}]]);
 const managed=new Map([['a@example.com',{enabled:false}],['b@example.com',{enabled:true,accessExpiresAt:900}],['c@example.com',{enabled:true,accessExpiresAt:{seconds:2}}]]);
 const rows=hubTeachers(base,managed,1000);assert.deepEqual(rows.map(t=>t.activo),[false,false,true]);
});
test('New managed teachers enter without a second list and deleted sources are absent',()=>{
 assert.equal(hubTeachers(new Map(),new Map([['new@example.com',{enabled:true,label:'Nueva'}]]))[0].activo,true);
 assert.deepEqual(hubTeachers(new Map(),new Map()),[]);
});
test('Unknown or malformed expiry fails closed; directory-only base entries remain usable',()=>{
 const rows=hubTeachers(new Map([['base@example.com',{enabled:true}]]),new Map([['bad@example.com',{enabled:true,accessExpiresAt:'invalid'}]]));
 assert.equal(rows.find(r=>r.email==='bad@example.com').activo,false);assert.equal(rows.find(r=>r.email==='base@example.com').activo,true);
});
test('Never promote teachers to admin or overwrite administrators, students or unknown roles',()=>{
 for(const role of ['admin','administrador','student','estudiante','guardian','parent',''])assert.equal(profilePatch({role,active:true},teacher()),null);
 assert.equal(profilePatch(null,teacher()).role,'docente');
});
test('Legacy teacher profile migrates, deactivation is propagated without deleting history',()=>{
 const patch=profilePatch({role:'teacher',studentIds:['historical']},teacher({activo:false}));
 assert.equal(patch.active,false);assert.equal(patch.syncOrigin,'musicala-docentes-hub');assert.equal(patch.studentIds,undefined);
});
