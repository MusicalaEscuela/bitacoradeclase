import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
globalThis.window = { location: { hostname: 'localhost' } };
const { normalizeAutomaticResources } = await import('../js/utils/automatic-activity-resources.js');
let writes=[];
const source=fs.readFileSync(new URL('../js/api/catalogs.api.js',import.meta.url),'utf8').replace(/import\s*\{[\s\S]*?\}\s*from\s*"[^"]+";/g,'').replace(/export default\s*\{[\s\S]*?\};/g,'').replace(/export\s*\{[\s\S]*?\};/g,'').replace(/export\s+/g,'');
const ctx=vm.createContext({normalizeAutomaticResources,Set,Object,Array,String,Boolean,console,getAppConfigCollectionName:()=> 'app_config',getCatalogsDocumentId:()=> 'catalogos',isPlainObject:v=>v&&typeof v==='object'&&!Array.isArray(v),toArraySafe:v=>Array.isArray(v)?v:[],toStringSafe:v=>String(v||'').trim(),normalizeTimestamps:v=>v,db:{},doc:()=>({}),serverTimestamp:()=>1,
 getDoc:async()=>({exists:()=>true,data:()=>({docentes:[{nombre:'Old',email:'old@example.com'}],categorias:['Canto']})}),callFunction:async()=>({docentes:[{nombre:'HUB',email:'hub@example.com',activo:true}]}),setDoc:async(...args)=>writes.push(args)});
vm.runInContext(source,ctx);const catalogs=await vm.runInContext('getCatalogs()',ctx);assert.equal(catalogs.docentes[0].nombre,'HUB');assert.equal(catalogs.categorias[0],'Canto');
await vm.runInContext('saveCatalogs({docentes:[{nombre:"Manual",email:"manual@example.com"}],categorias:["Técnica"]})',ctx);
assert.equal(writes[0][1].autoRecursos.length,0);assert.equal(writes[0][1].docentes,undefined);assert.equal(writes[0][2].merge,true);assert.equal(writes[0][1].categorias[0],'Técnica');
console.log('PASS: HUB supplies selectors; catalog saves never modify the archived teacher list or provisioning.');
