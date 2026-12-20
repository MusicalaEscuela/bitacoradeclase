const components = new Set(['componenteCorporal', 'componenteTecnico', 'componenteTeorico', 'componenteObras']);
export const isResourceComponent = key => components.has(key);
export function safeResourceUrl(value) {
  try { const url = new URL(String(value || '')); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; } catch { return ''; }
}
export function resourceSnapshot(raw = {}) {
  const links = (Array.isArray(raw.enlaces) ? raw.enlaces : Array.isArray(raw.links) ? raw.links : [])
    .map(link => ({ url: safeResourceUrl(link.url || link.href), title: String(link.titulo || link.title || 'Abrir material').slice(0, 200) })).filter(link => link.url).slice(0, 20);
  const main = safeResourceUrl(raw.url || raw.link || raw.href);
  if (main && !links.some(link => link.url === main)) links.unshift({ url: main, title: 'Abrir material' });
  return { resourceId: String(raw.id || ''), title: String(raw.titulo || raw.title || raw.nombre || 'Recurso').slice(0, 300), links };
}
export function eligibleResource(raw = {}) {
  const state = String(raw.estado || '').toLowerCase().trim();
  const audience = String(raw.publicoObjetivo || raw.publico || raw.audience || '').toLowerCase();
  return raw.active !== false && !['borrador', 'inactivo', 'archivado', 'oculto', 'draft', 'hidden'].includes(state)
    && !(/docente|profesor|teacher|admin/.test(audience) && !/estudiante|student|todos/.test(audience))
    && resourceSnapshot(raw).links.length > 0;
}
export function activityResource(links, component, activity) {
  return (Array.isArray(links) ? links : []).find(link => link.component === component && link.activity === activity);
}
export function putActivityResource(links, component, activity, resource, note = '') {
  const next = (Array.isArray(links) ? links : []).filter(link => link.component !== component || link.activity !== activity);
  if (resource && isResourceComponent(component)) next.push({ component, activity, ...resourceSnapshot({ ...resource, id: resource.resourceId || resource.id }), note: String(note).trim().slice(0, 1000) });
  return next;
}

export function filterOverrideResources(override = {}) {
  if (!override.enabled || !Array.isArray(override.activityResources)) return [];
  return override.activityResources.reduce((links, item) => {
    if (!item || !isResourceComponent(item.component) || !Array.isArray(override[item.component])
      || !override[item.component].includes(item.activity) || !resourceSnapshot(item).links.length) return links;
    return putActivityResource(links, item.component, item.activity, item, item.note);
  }, []);
}
