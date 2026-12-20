import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { deriveMapGoalFocus, deriveMapPianoRouteProgress } from '../js/utils/map-piano-route.js';

const experiences = [1, 2].map(order => ({ id: `e${order}`, order, skills:
  ['tecnica', 'teorico', 'repertorio'].flatMap(component => ['a', 'b'].map(suffix => ({
    id: `${order}-${component}-${suffix}`, component, title: `${component} ${order}${suffix}`,
  }))),
}));
const route = { experiences, completedGoalIds: [], additionalGoalIds: [],
  routeTemplateId: 'mapa-piano', progressEpoch: 'epoch', progressIdentityReady: true };
const initial = deriveMapGoalFocus(route);
assert.equal(initial.activeGoalIds.length, 3);
assert.deepEqual(initial.activeGoalIds, ['1-tecnica-a', '1-teorico-a', '1-repertorio-a']);
assert.equal(initial.components[0].nextAdditionalGoalId, '1-tecnica-b');
const extended = { ...route, additionalGoalIds: ['1-tecnica-b', '2-tecnica-a', 'unknown', '1-tecnica-b'] };
const focus = deriveMapGoalFocus(extended);
assert.equal(focus.activeGoalIds.length, 5);
assert.ok(focus.activeGoalIds.includes('2-tecnica-a'));
assert.equal(focus.completedGoals, 0);
assert.deepEqual(focus.milestones, deriveMapPianoRouteProgress(route).milestones);
assert.equal(deriveMapGoalFocus(route).activeGoalIds.length, 3, 'otro estudiante conserva su base');
const achieved = deriveMapGoalFocus({ ...extended, completedGoalIds: ['1-tecnica-b', '2-tecnica-a'] });
assert.equal(achieved.additionalGoalIds.length, 0);
assert.equal(achieved.activeGoalIds.length, 3);
assert.equal(achieved.isComplete, false);
assert.equal(achieved.milestones[0].done, false, 'lograr adicionales no completa la experiencia automáticamente');

const viewSource = fs.readFileSync(new URL('../js/views/profile.view.js', import.meta.url), 'utf8').replace(/\r/g, '');
function viewFunction(name) {
  const start = viewSource.indexOf(`function ${name}(`);
  return viewSource.slice(start, viewSource.indexOf('\n}', start) + 2);
}
const renderer = vm.createContext({
  Set, getMapPianoProgress: deriveMapGoalFocus,
  escapeHtml: value => String(value || '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
  firstNonEmpty: (...values) => values.find(Boolean) || '',
  compareRouteGoals: () => 0,
});
vm.runInContext(viewFunction('renderMapPianoGoalControl') + '\n' + viewFunction('renderMapComponentGoals'), renderer);
const baseHtml = renderer.renderMapComponentGoals(route, true);
assert.equal((baseHtml.match(/data-route-goal-check=/g) || []).length, 3);
assert.ok(baseHtml.includes('data-route-add-objective'));
assert.ok(baseHtml.includes('data-route-additional-component'));
assert.ok(!renderer.renderMapComponentGoals(route, false).includes('data-route-add-objective'));
const extraHtml = renderer.renderMapComponentGoals(extended, true);
assert.equal((extraHtml.match(/data-route-goal-check=/g) || []).length, 5);
assert.equal((extraHtml.match(/Objetivo adicional<\/p>/g) || []).length, 2);
assert.equal((extraHtml.match(/data-route-remove-objective=/g) || []).length, 2);
assert.ok(extraHtml.includes('data-route-reset-objectives'));
assert.ok(!baseHtml.includes('data-route-reset-objectives'));
const readonlyHtml = renderer.renderMapComponentGoals(extended, false);
assert.ok(!readonlyHtml.includes('data-route-remove-objective'));
assert.ok(!readonlyHtml.includes('data-route-reset-objectives'));

const source = fs.readFileSync(new URL('../js/api/student-routes.api.js', import.meta.url), 'utf8').replace(/\r/g, '');
function extract(name) {
  const match = new RegExp(`(?:export )?(?:async )?function ${name}\\(`).exec(source);
  assert.ok(match, name);
  return source.slice(match.index, source.indexOf('\n}', match.index) + 2).replace('export ', '');
}
let server = { studentId: 'canonical', studentKey: 'canonical', routeTemplateId: 'mapa-piano',
  progressEpoch: 'epoch', completedGoalIds: ['1-teorico-a'], history: [{ goalId: '1-teorico-a' }],
  additionalGoalIds: ['1-repertorio-b'] };
let writes = 0, failWrite = false, failRead = false;
const context = vm.createContext({
  assertMapPianoCanonicalStudentId: id => id,
  MAP_PIANO_ROUTE_TEMPLATE_ID: 'mapa-piano', MAP_GUITAR_ROUTE_TEMPLATE_ID: 'mapa-guitarra',
  MAP_VIOLIN_ROUTE_TEMPLATE_ID: 'mapa-violin', MAP_BATERIA_ROUTE_TEMPLATE_ID: 'mapa-bateria', MAP_UKELELE_ROUTE_TEMPLATE_ID: 'mapa-ukelele', MAP_BAJO_ROUTE_TEMPLATE_ID: 'mapa-bajo', MAP_EXPLORACION_ROUTE_TEMPLATE_ID: 'mapa-exploracion',
  toStringSafe: value => String(value || ''), uniqueStrings: ids => [...new Set(ids)],
  createApiError: message => new Error(message),
  buildPersistedRoutePayload: (id, value) => ({ ...value, studentId: id, studentKey: id }),
  splitRouteProgress: value => value,
  doc: (_, collection, id) => id, db: {}, STUDENT_ROUTE_PROGRESS_COLLECTION: 'student_route_progress',
  buildStudentRouteProgressDocId: (id, template) => `${id}__${template}`,
  serverTimestamp: () => 'server-time',
  runTransaction: async (_, callback) => callback({
    get: async () => ({ exists: () => true, data: () => structuredClone(server) }),
    set: (_, value) => { if (failWrite) throw Error('sin permiso'); server = { ...server, ...value }; writes++; },
  }),
  getDocFromServer: async () => { if (failRead) throw Error('sin confirmación'); return { exists: () => true, data: () => structuredClone(server) }; },
});
vm.runInContext(extract('addMapRouteObjective') + '\n' + extract('removeMapRouteObjectives') + '\n' + extract('commitRouteProgress'), context);
await context.addMapRouteObjective('canonical', route, '1-tecnica-b');
assert.deepEqual(server.completedGoalIds, ['1-teorico-a']);
assert.deepEqual(server.history, [{ goalId: '1-teorico-a' }]);
assert.deepEqual([...server.additionalGoalIds].sort(), ['1-repertorio-b', '1-tecnica-b']);
await context.addMapRouteObjective('canonical', route, '1-tecnica-b');
assert.equal(server.additionalGoalIds.length, 2, 'reintentar no duplica objetivos');
await assert.rejects(context.addMapRouteObjective('canonical', route, '1-teorico-a'), /ya se logró/);
await assert.rejects(context.addMapRouteObjective('canonical', route, 'unknown'), /validar/);
const priorWrites = writes;
failWrite = true;
await assert.rejects(context.addMapRouteObjective('canonical', route, '2-teorico-a'), /sin permiso/);
assert.equal(writes, priorWrites);
failWrite = false;
failRead = true;
await assert.rejects(context.addMapRouteObjective('canonical', route, '2-teorico-a'), /sin confirmación/);
failRead = false;
await context.commitRouteProgress('canonical__mapa-piano', {
  ...server, additionalGoalIds: [], completedGoalIds: ['1-teorico-a', '1-tecnica-b'],
});
assert.ok(server.additionalGoalIds.includes('1-repertorio-b'), 'guardar un logro conserva adicionales de otra sesión');
assert.ok(!server.additionalGoalIds.includes('1-tecnica-b'));
server = { ...server, completedGoalIds: ['1-teorico-a'],
  history: [{ goalId: '1-teorico-a' }], additionalGoalIds: ['1-tecnica-b', '1-repertorio-b', '2-tecnica-a'] };
const removalRoute = { ...route, additionalGoalIds: [...server.additionalGoalIds] };
const staleRoute = structuredClone(server);
await context.removeMapRouteObjectives('canonical', removalRoute, '1-tecnica-b');
assert.ok(!server.additionalGoalIds.includes('1-tecnica-b'));
assert.ok(server.additionalGoalIds.includes('1-repertorio-b'));
assert.deepEqual(server.completedGoalIds, ['1-teorico-a']);
assert.deepEqual(server.history, [{ goalId: '1-teorico-a' }]);
await context.commitRouteProgress('canonical__mapa-piano', staleRoute);
assert.ok(!server.additionalGoalIds.includes('1-tecnica-b'), 'una pestaña antigua no revive un adicional retirado');
failWrite = true;
const beforeRemovalFailure = JSON.stringify(server);
await assert.rejects(context.removeMapRouteObjectives('canonical', removalRoute), /sin permiso/);
assert.equal(JSON.stringify(server), beforeRemovalFailure);
failWrite = false;
await context.removeMapRouteObjectives('canonical', removalRoute);
assert.equal(server.additionalGoalIds.length, 0);
assert.equal(deriveMapGoalFocus({ ...route, ...server }).activeGoalIds.length, 3);
assert.deepEqual(server.completedGoalIds, ['1-teorico-a']);
assert.deepEqual(server.history, [{ goalId: '1-teorico-a' }]);
await context.removeMapRouteObjectives('canonical', removalRoute);
assert.equal(server.additionalGoalIds.length, 0, 'volver a base es idempotente');
await assert.rejects(context.removeMapRouteObjectives('other-student', removalRoute), /ruta cambió/i);
const stateUrls = new Set();
function checkImports(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, directory);
    if (entry.isDirectory()) checkImports(file);
    else if (entry.name.endsWith('.js')) {
      for (const match of fs.readFileSync(file, 'utf8').matchAll(/state\.js\?v=([^"']+)/g)) stateUrls.add(match[1]);
    }
  }
}
checkImports(new URL('../js/', import.meta.url));
assert.equal(stateUrls.size, 1, 'todas las vistas comparten una sola instancia de estado');
console.log('PASS objetivos: base 3, ampliación por componente, persistencia, logros intactos, confirmación y reintentos');


// Two actions based on the same initial route must keep both server-side changes.
const stale = structuredClone(server);
const goalChange = (goalId, completed = true) => ({ goalId, completed, entry: { goalId } });
await context.commitRouteProgress('canonical__mapa-piano', stale, goalChange('new-first'));
await context.commitRouteProgress('canonical__mapa-piano', stale, goalChange('new-second'));
await context.commitRouteProgress('canonical__mapa-piano', stale, goalChange('new-second'));
assert.ok(server.completedGoalIds.includes('new-first'));
assert.equal(server.history.filter(entry => entry.goalId === 'new-second').length, 1);
await context.commitRouteProgress('canonical__mapa-piano', stale, goalChange('new-first', false));
assert.ok(!server.completedGoalIds.includes('new-first'));
assert.ok(server.completedGoalIds.includes('new-second'));
