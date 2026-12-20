import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../js/api/users.api.js',import.meta.url),'utf8');
const declarations=source.replace(/import\s*\{[\s\S]*?\}\s*from\s*"[^"]+";/g,'').replace(/export\s+/g,'');
let stored={role:'docente',email:'t@example.com',active:true},result={profile:{role:'docente',active:true,email:'t@example.com'}},fault=null,calls=0;
const ctx=vm.createContext({console,Set,Boolean,String,Promise,
 toStringSafe:v=>String(v||'').trim(),db:{},doc:(_db,_col,id)=>({id}),getDoc:async ref=>({id:ref.id,exists:()=>!!stored,data:()=>stored}),
 getDocs:async()=>({docs:[]}),collection:()=>({}),limit:()=>0,query:()=>({}),where:()=>({}),serverTimestamp:()=>({}),setDoc:async()=>{},
 callFunction:async()=>{calls++;if(fault)throw fault;return result;}});
vm.runInContext(declarations,ctx);
const read=()=>vm.runInContext("getUserAccessProfile({uid:'u',email:'t@example.com'})",ctx);
assert.equal((await read()).role,'docente');assert.equal(calls,1);
fault=Object.assign(new Error('Disabled in HUB'),{code:'functions/permission-denied'});assert.equal(await read(),null,'old local teacher must not bypass HUB denial');
fault=Object.assign(new Error('Network unavailable'),{code:'unavailable'});await assert.rejects(read(),/Network unavailable/);
stored={role:'admin',email:'t@example.com',active:true};const before=calls;assert.equal((await read()).role,'admin');assert.equal(calls,before,'preserve admin access without altering administrative policy');
console.log('PASS: HUB authoritative teacher login, no stale fallback, outage fails closed, existing admins preserved.');
