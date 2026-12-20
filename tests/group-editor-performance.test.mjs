import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { filterOverrideResources } from '../js/utils/activity-resources.js';

globalThis.window = { location: { hostname: 'localhost' } };
const config = await import('../js/config.js');
const shared = await import('../js/utils/shared.js');
const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r/g, '');
const stateSource = read('../js/state.js');
const editorSource = read('../js/views/editor.view.js');
const apiSource = read('../js/api/bitacoras.api.js');
function extract(source, name) {
  const match = new RegExp(`(?:export )?(?:async )?function ${name}\\(`).exec(source);
  assert.ok(match, name);
  return source.slice(match.index, source.indexOf('\n}', match.index) + 2).replace('export ', '');
}
function stateHarness(source) {
  const body = source.replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, '')
    .replace(/^export /gm, '')
    .replace('function finalizeState(rawState) {', 'function finalizeState(rawState) { counts.finalize++;');
  const ctx = vm.createContext({ ...config, ...shared, filterOverrideResources, structuredClone, console, counts: { finalize: 0 } });
  vm.runInContext(body, ctx);
  return ctx;
}
const data = Array.from({ length: 600 }, (_, i) => ({
  id: `s${i}`, nombre: `Estudiante ${i}`, processes: [{ processKey: 'guitar', detalle: 'Guitarra' }],
}));
const history = Object.fromEntries(data.map(s => [s.id, Array.from({ length: 3 }, (_, i) => ({
  id: `${s.id}_b${i}`, studentIds: [s.id], content: 'Actividad preservada '.repeat(30), fechaClase: '2026-10-26',
}))]));
const beforeSource = execFileSync('git', ['show', 'HEAD:js/state.js'], {
  cwd: new URL('..', import.meta.url), encoding: 'utf8', maxBuffer: 2000000,
}).replace(/\r/g, '');
let newContext;
const measurements = [];
for (const [label, source] of [['anterior', beforeSource], ['optimizado', stateSource]]) {
  const ctx = stateHarness(source);
  ctx.setStudentsList(data);
  ctx.patchSlice('bitacoras', { byStudentId: history });
  const previous = ctx.getState();
  ctx.counts.finalize = 0;
  const changes = [];
  ctx.subscribe((snapshot, change) => changes.push({ snapshot, change }));
  const started = performance.now();
  ctx.updateDraft({ mode: config.CONFIG.modes.group, studentIds: ['s1', 's2'],
    contenido: 'Texto del grupo', horaClase: '14:30', studentOverrides: {
      s1: { enabled: true, processKey: 'guitar', tareas: 'Practicar', componenteObras: ['Obra A'] },
    } });
  measurements.push({ label, ms: Math.round(performance.now() - started), normalizacionesGlobales: ctx.counts.finalize });
  if (label === 'optimizado') {
    assert.equal(ctx.counts.finalize, 0);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].change.type, 'draft');
    const next = ctx.getState();
    assert.deepEqual(next.students, previous.students);
    assert.deepEqual(next.bitacoras.byStudentId, previous.bitacoras.byStudentId);
    assert.equal(next.bitacoras.currentDraft.studentOverrides.s1.processKey, 'guitar');
    assert.equal(next.bitacoras.currentDraft.horaClase, '14:30');
    ctx.updateDraft({ contenido: 'Texto inmediato', processSamplesInput: 'https://youtu.be/ejemplo' }, { notify: false });
    assert.equal(ctx.getCurrentDraft().processSamplesInput, 'https://youtu.be/ejemplo');
    assert.equal(changes.length, 1);
    assert.equal(ctx.getCurrentDraft().contenido, 'Texto inmediato');
    newContext = ctx;
  }
}
console.log('BENCHMARK sintético (600 estudiantes / 1800 bitácoras):', measurements);

// El guardado no debe renormalizar todos los historiales para cada cambio visual.
newContext.counts.finalize = 0;
const saveChanges = [];
const unsubscribeSave = newContext.subscribe((_, change) => saveChanges.push(change?.type));
newContext.clearAppError();
newContext.setAppSaving(true);
newContext.addBitacoraForStudents(['s1', 's2'], {
  id: 'saved_group', studentIds: ['s1', 's2'], fechaClase: '2026-10-27', content: 'Guardada',
});
newContext.resetDraft({ mode: config.CONFIG.modes.group, studentIds: ['s1', 's2'] });
newContext.clearUploads();
newContext.setAppSaving(false);
unsubscribeSave();
assert.equal(newContext.counts.finalize, 0);
assert.deepEqual(saveChanges, ['appStatus', 'history', 'draft', 'appStatus']);
const savedState = newContext.getState();
assert.equal(savedState.bitacoras.byStudentId.s1[0].id, 'saved_group');
assert.equal(savedState.bitacoras.byStudentId.s2[0].id, 'saved_group');
assert.equal(savedState.bitacoras.byStudentId.s3.length, 3);

let historyRenders = 0, groupRenders = 0;
const renderCtx = vm.createContext({
  viewRoot: { querySelector: () => ({ innerHTML: '' }) }, getStudentFromState: () => data[1],
  renderStudentSummaryCompact: () => '', renderHistoryBlock: () => historyRenders++,
  refillFormIfNeeded: (_, options) => assert.equal(options.renderOverrides, false),
  renderGroupSelectionBlocks: () => groupRenders++, renderFilesPreviewBlock() {},
  renderDraftMetaBlock() {}, updateSaveButtonState() {}, syncModeInputs() {},
  currentEditorStudentKey: 's1',
});
vm.runInContext(extract(editorSource, 'renderReactiveBlocks'), renderCtx);
renderCtx.renderReactiveBlocks({}, {}, 's1', { draftOnly: true });
assert.equal(historyRenders, 0);
assert.equal(groupRenders, 1);
renderCtx.renderReactiveBlocks({}, {}, 's1');
assert.equal(historyRenders, 1);

const selectedCtx = vm.createContext({
  ...shared, getCachedStudentById: id => data.find(s => s.id === id),
});
vm.runInContext(extract(editorSource, 'getDraftStudentRecords'), selectedCtx);
assert.equal(selectedCtx.getDraftStudentRecords(newContext.getCurrentDraft(), data[1]).length, 2);

// La escritura debe confirmarse antes de retornar. La callable secundaria
// puede tardar indefinidamente sin dejar el botón de guardar bloqueado.
let confirmWrite, syncStarted = 0;
const write = new Promise(resolve => { confirmWrite = resolve; });
const apiCtx = vm.createContext({
  assertFirestoreEnabled() {}, assertAuthenticated: () => ({ uid: 'teacher' }),
  normalizeBitacoraPayload: x => x, isPlainObject: shared.isPlainObject,
  collection: () => ({}), db: {}, BITACORAS_COLLECTION: 'bitacoras',
  addDoc: () => write, serverTimestamp: () => null,
  readSavedBitacora: async (_, fallback) => fallback,
  synchronizeBitacoraRepertoire: () => { syncStarted++; return new Promise(() => {}); },
  Date,
});
vm.runInContext(extract(apiSource, 'createBitacora'), apiCtx);
let settled = false;
const saved = apiCtx.createBitacora({ content: 'Grupo' }, { waitForRepertoireSync: false }).then(x => { settled = true; return x; });
await Promise.resolve();
assert.equal(settled, false);
assert.equal(syncStarted, 0);
confirmWrite({ id: 'confirmed' });
const record = await saved;
assert.equal(record.id, 'confirmed');
assert.equal(syncStarted, 1);
// Otros consumidores (por ejemplo importaciones) siguen esperando la sync
// salvo que pidan explícitamente el guardado rápido del editor.
let finishSync, waited = false;
let signalSyncStarted;
const syncIsRunning = new Promise(resolve => { signalSyncStarted = resolve; });
apiCtx.addDoc = async () => ({ id: 'default-save' });
apiCtx.synchronizeBitacoraRepertoire = () => {
  signalSyncStarted();
  return new Promise(resolve => { finishSync = resolve; });
};
const defaultSave = apiCtx.createBitacora({ content: 'Grupo' }).then(() => { waited = true; });
await syncIsRunning;
assert.equal(waited, false);
finishSync();
await defaultSave;
assert.equal(waited, true);
apiCtx.addDoc = async () => { throw new Error('escritura rechazada'); };
apiCtx.synchronizeBitacoraRepertoire = () => { throw new Error('no debe sincronizar'); };
await assert.rejects(apiCtx.createBitacora({}, { waitForRepertoireSync: false }), /escritura rechazada/);
assert.match(extract(editorSource, 'handleSubmit'), /waitForRepertoireSync = Object.keys\(payload.metadata\?\.repertoireSelections/);
console.log('PASS grupo: borrador y procesos conservados, historial independiente, guardado confirmado sin esperar repertorio');

