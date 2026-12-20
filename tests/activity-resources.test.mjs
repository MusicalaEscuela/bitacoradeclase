import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityResource, eligibleResource, putActivityResource, resourceSnapshot } from '../js/utils/activity-resources.js';

const resource = { id: 'r1', titulo: 'Pulso', estado: 'publicado', publico: ['estudiantes'], enlaces: [{ url: 'https://example.org/practica', titulo: 'Practicar' }] };

test('un recurso por actividad, con componentes independientes y reemplazo sin pérdida de otros vínculos', () => {
  let links = putActivityResource([], 'componenteCorporal', 'Pulso', resource, 'Repite tres veces');
  links = putActivityResource(links, 'componenteTecnico', 'Pulso', { ...resource, id: 'r2' });
  links = putActivityResource(links, 'componenteCorporal', 'Pulso', { ...resource, id: 'r3' }, 'Lento');
  assert.equal(links.length, 2);
  assert.equal(activityResource(links, 'componenteCorporal', 'Pulso').resourceId, 'r3');
  assert.equal(activityResource(links, 'componenteTecnico', 'Pulso').resourceId, 'r2');
  assert.equal(putActivityResource(links, 'componenteCorporal', 'Pulso', null).length, 1);
  assert.equal(resource.id, 'r1');
});

test('selector excluye material no publicado y exclusivo de docentes; instantánea conserva solo enlaces seguros', () => {
  assert.equal(eligibleResource(resource), true);
  assert.equal(eligibleResource({ ...resource, estado: 'borrador' }), false);
  assert.equal(eligibleResource({ ...resource, publico: ['docentes'] }), false);
  assert.equal(eligibleResource({ ...resource, publico: ['docentes', 'estudiantes'] }), true);
  assert.deepEqual(resourceSnapshot({ ...resource, enlaces: [{ url: 'javascript:alert(1)' }, ...resource.enlaces] }).links, resourceSnapshot(resource).links);
  assert.deepEqual(putActivityResource(undefined, 'componenteCorporal', 'Pulso', null), []);
});

test("los recursos personalizados se conservan solo para actividades del estudiante", async () => {
  const { filterOverrideResources, putActivityResource } = await import("../js/utils/activity-resources.js");
  const activityResources = putActivityResource([], "componenteObras", "Obra A", {
    id: "recurso-a", title: "Partitura", url: "https://example.com/obra"
  });
  const override = { enabled: true, componenteObras: ["Obra A"], activityResources };
  assert.deepEqual(filterOverrideResources(override), activityResources);
  assert.deepEqual(filterOverrideResources({ ...override, componenteObras: ["Obra B"] }), []);
  assert.deepEqual(filterOverrideResources({ ...override, enabled: false }), []);
});
