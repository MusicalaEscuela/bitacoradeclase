import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { DIAGNOSIS_FIELDS, diagnosisForStudent, renderDiagnosis } from '../js/utils/initial-diagnosis.js';
const source = fs.readFileSync(new URL('../js/views/editor.view.js', import.meta.url),'utf8');
const extract = name => { const start = source.search(new RegExp(`(?:async )?function ${name}\\(`)); assert.ok(start >= 0); return source.slice(start,source.indexOf('\n}',start)+2); };
let refs=[{id:'new',name:'Nuevo'},{id:'old',name:'Antiguo'}], draft={}, rows=[], loading=false, calls=0;
const values = Object.fromEntries(DIAGNOSIS_FIELDS.map(([key])=>[key,'Observación '+key]));
const ctx = vm.createContext({ DIAGNOSIS_FIELDS, Map, Promise, String, Object, Array,
  getSelectedStudentsForDraft:()=>refs, getDraftForContext:()=>draft,getDraftStudentRecords:()=>[],
  isGroupPlaceholderId:id=>id==='placeholder',getStudentIdentity:s=>s.id,
  getState:()=>({bitacoras:{loading}}),getRawBitacorasFromState:()=>rows,
  getCachedStudentById:id=>({id}),normalizeStudentIds:ids=>ids,
  getBitacorasByStudentIds:async()=>{calls++;return [{id:'previous'}]},
  currentEditingBitacoraId:'',CSS:{escape:s=>s},
  viewRoot:{querySelector:selector=>({value:values[/data-diagnosis-field="([^"]+)"/.exec(selector)?.[1]]})}
});
vm.runInContext('const diagnosisHistories = new Map(); const diagnosisHistoryRequests = new Map();'+['diagnosisStudents','ensureDiagnosisHistories','diagnosisNeededFor','readDiagnosisForm'].map(extract).join('\n'),ctx);
const student={id:'new'};
await ctx.ensureDiagnosisHistories(student);
assert.equal(calls,1);
assert.equal(ctx.diagnosisNeededFor(refs[0],student),true);
assert.equal(ctx.diagnosisNeededFor(refs[1],student),false);
let diagnoses=ctx.readDiagnosisForm(student,draft);
assert.deepEqual(Object.keys(diagnoses),['new']);
assert.equal(diagnoses.new.strengths,values.strengths);
rows=[{id:'first'}];
assert.equal(ctx.diagnosisNeededFor(refs[0],student),false);
assert.deepEqual(Object.keys(ctx.readDiagnosisForm(student,draft)),[]);
ctx.currentEditingBitacoraId='first';draft={initialDiagnoses:diagnoses};
assert.equal(ctx.diagnosisNeededFor(refs[0],student),true);
assert.equal(ctx.readDiagnosisForm(student,draft).new.experience,values.experience);
assert.equal(diagnosisForStudent(diagnoses.new,'old'),null);
assert.equal(renderDiagnosis(null,s=>s),'');
const escaped=renderDiagnosis({...diagnoses.new,strengths:'<script>'},s=>s.replaceAll('<','&lt;'));
assert.ok(escaped.includes('&lt;script>'));
assert.ok(source.includes('metadata: { ...(draft.metadata || {})'));
assert.ok(source.includes('initialDiagnoses: normalized.metadata?.initialDiagnoses'));
const api=fs.readFileSync(new URL('../js/api/bitacoras.api.js',import.meta.url),'utf8');
assert.ok(api.includes('metadata: isPlainObject(input.metadata) ? input.metadata : {}'));
console.log('PASS diagnóstico: primera clase, siguientes normales, grupo mixto, edición, identidad y escape HTML');
const stateSource = fs.readFileSync(new URL('../js/state.js', import.meta.url),'utf8');
const start=stateSource.indexOf('function createEmptyDraft(');
const stateCtx=vm.createContext({ CONFIG:{modes:{individual:'individual',group:'group'}}, normalizeMode:s=>s||'individual',toStringSafe:s=>String(s||''),uniqueStrings:a=>[...new Set(a||[])],normalizeStudentRefs:a=>a, normalizeLocalDateInput:s=>s||'',normalizeClassTime:s=>s||'',normalizeStudentOverrides:s=>s||{},getNowIso:()=>'',isPlainObject:v=>!!v&&typeof v==='object'&&!Array.isArray(v),structuredClone });
vm.runInContext(stateSource.slice(start,stateSource.indexOf('\n}',start)+2),stateCtx);
const hydrated=stateCtx.createEmptyDraft({studentId:'new',initialDiagnoses:diagnoses,metadata:{source:'preserve'}});
assert.equal(hydrated.initialDiagnoses.new.interests,values.interests);
assert.equal(hydrated.metadata.source,'preserve');
console.log('PASS diagnóstico: normalización real del estado conserva campos y metadatos');

let activeDraft = { contenido: 'Clase de hoy', initialDiagnoses: {
  new: { experience: 'Antes', interests: 'Cantar' },
  other: { experience: 'Otro integrante' },
} };
let scheduled;
let updates = 0;
const typingCtx = vm.createContext({
  DIAGNOSIS_FIELDS,
  getCurrentDraft: () => structuredClone(activeDraft),
  updateDraft: (patch, options) => {
    assert.equal(options.notify, false);
    activeDraft = { ...activeDraft, ...patch };
    updates++;
  },
  lastSaveNotice: 'Guardado',
  draftInputDebounceTimer: null,
  DRAFT_INPUT_DEBOUNCE_MS: 220,
  clearTimeout: () => {},
  setTimeout: fn => { scheduled = fn; return 1; },
  renderDraftMetaBlock: () => {},
});
vm.runInContext(['captureDiagnosisInput', 'scheduleDraftMetaRender'].map(extract).join('\n'), typingCtx);
for (const value of ['Tiene', 'Tiene ', 'Tiene experiencia  previa']) {
  typingCtx.captureDiagnosisInput(student, {
    dataset: { diagnosisStudent: 'new', diagnosisField: 'experience' }, value,
  });
  assert.equal(activeDraft.initialDiagnoses.new.experience, value);
}
assert.equal(updates, 3);
assert.equal(activeDraft.initialDiagnoses.new.interests, 'Cantar');
assert.equal(activeDraft.initialDiagnoses.other.experience, 'Otro integrante');
assert.equal(activeDraft.contenido, 'Clase de hoy');
assert.equal(typeof scheduled, 'function');
scheduled();
console.log('PASS escritura: borrador inmediato sin consulta de historial ni render general');

