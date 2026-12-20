import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = { location: { hostname: 'localhost' } };
const { addAutomaticResources, normalizeAutomaticResources, setAutomaticResource } = await import('../js/utils/automatic-activity-resources.js');
import { activityResource } from '../js/utils/activity-resources.js';

test('un recurso automático llega al borrador al agregar una actividad y respeta el vínculo manual', () => {
  const component = 'componenteCorporal';
  const rules = normalizeAutomaticResources(setAutomaticResource([], component, 'Calentamiento corporal', {
    id: 'video', title: 'Calentamiento (video)', links: [{ url: 'https://example.org/video' }],
  }, 'Practica despacio'));
  const links = addAutomaticResources([], rules, component, ['  calentamiénto corporal  ']);
  assert.equal(links.length, 1);
  assert.equal(links[0].resourceId, 'video');
  assert.equal(links[0].note, 'Practica despacio');
  assert.deepEqual(addAutomaticResources([], rules, 'componenteTecnico', ['Calentamiento corporal']), []);
  const manual = [{ ...links[0], resourceId: 'manual' }];
  assert.equal(addAutomaticResources(manual, rules, component, [links[0].activity]), manual);
  const removed = setAutomaticResource(rules, component, 'CALENTAMIENTO CORPORAL', null);
  assert.deepEqual(normalizeAutomaticResources(removed), []);
  assert.equal(activityResource(links, component, links[0].activity).resourceId, 'video');
});

test('el editor aplica la regla al agregar y no la repone al seleccionar un ítem ya agregado', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const source = readFileSync(new URL('../js/views/editor.view.js', import.meta.url), 'utf8');
  const start = source.indexOf('function addMultiValueSelection(');
  const component = 'componenteCorporal';
  let selected = [];
  let draft = { metadata: { other: 'conservar' } };
  const normalize = values => [...new Set(Array.isArray(values) ? values : [values])];
  const add = runInNewContext(source.slice(start, source.indexOf('\n}', start) + 2) + '\naddMultiValueSelection', {
    viewRoot: { querySelector: () => null },
    normalizeListValues: normalize,
    getMultiValueSelection: () => selected,
    getMultiFieldOptions: () => [],
    activityCatalogKey: value => value.toLowerCase(),
    isResourceComponent: key => key === component,
    cachedCatalogs: { autoRecursos: setAutomaticResource([], component, 'Calentamiento corporal', {
      id: 'video', links: [{ url: 'https://example.org/video' }],
    }) },
    addAutomaticResources,
    getCurrentDraft: () => draft,
    updateDraft: patch => { draft = { ...draft, ...patch }; },
    renderMultiValueSelection: (_, values) => { selected = values; },
    rememberPickerValues() {},
    applySuggestedCategoriesFromSelection() {},
    handleDraftInput() {},
  });
  add(component, 'Calentamiento corporal', {});
  assert.equal(draft.metadata.activityResources[0].resourceId, 'video');
  assert.equal(draft.metadata.other, 'conservar');
  draft.metadata.activityResources = [];
  add(component, 'Calentamiento corporal', {});
  assert.equal(draft.metadata.activityResources.length, 0);
});
