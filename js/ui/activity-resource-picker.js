import { eligibleResource } from '../utils/activity-resources.js';
let catalogPromise;
async function loadCatalog() {
  if (!catalogPromise) catalogPromise = (async () => {
    const [{ initializeApp, getApps }, { getFirestore, collection, getDocs, query, orderBy, documentId, limit, startAfter }] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/12.7.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js'),
    ]);
    const app = getApps().find(app => app.name === 'activity-library') || initializeApp({ apiKey: 'AIzaSyD8p1Ges94PMBPE-wuFVjeE5uGzeUQYBS0', projectId: 'biblioteca-guitarra-fa182', appId: '1:803045423554:web:9bd5bda0d45f9e33f07e5b' }, 'activity-library');
    const ref = collection(getFirestore(app), 'recursos');
    const items = []; let cursor;
    do {
      const page = await getDocs(query(ref, orderBy(documentId()), limit(500), ...(cursor ? [startAfter(cursor)] : [])));
      items.push(...page.docs.map(doc => ({ ...doc.data(), id: doc.id })));
      cursor = page.size === 500 ? page.docs.at(-1) : null;
    } while (cursor);
    return items.filter(eligibleResource).sort((a, b) => String(a.titulo || a.title).localeCompare(String(b.titulo || b.title), 'es'));
  })().catch(error => { catalogPromise = null; throw error; });
  return catalogPromise;
}
export function pickActivityResource(activity, current) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog'); dialog.className = 'activity-resource-dialog';
    dialog.innerHTML = `<form method="dialog"><h2>Recurso para practicar</h2><p data-activity></p><label>Buscar en la Biblioteca<input type="search" data-search placeholder="Título, tema o instrumento" autocomplete="off"></label><p role="status">Cargando Biblioteca…</p><div data-results></div><label>Indicación para practicar (opcional)<textarea maxlength="1000" rows="3" data-note placeholder="Por ejemplo: practica los primeros dos ejercicios"></textarea></label><p data-selected></p><div class="activity-resource-actions"><button type="button" data-remove>Quitar vínculo</button><button value="cancel">Cancelar</button><button type="button" data-save disabled>Guardar recurso</button></div></form>`;
    dialog.querySelector('[data-activity]').textContent = activity;
    dialog.querySelector('[data-note]').value = current?.note || '';
    let selected = current ? { ...current, id: current.resourceId } : null;
    const save = dialog.querySelector('[data-save]'); save.disabled = !selected;
    const selectedLabel = dialog.querySelector('[data-selected]');
    selectedLabel.textContent = selected ? `Elegido: ${selected.title}` : '';
    let settled = false;
    const finish = value => { if (settled) return; settled = true; dialog.close(); dialog.remove(); resolve(value); };
    dialog.addEventListener('close', () => finish(undefined));
    dialog.querySelector('[data-remove]').onclick = () => finish(null);
    save.onclick = () => finish({ resource: selected, note: dialog.querySelector('[data-note]').value });
    document.body.append(dialog); dialog.showModal();
    loadCatalog().then(items => {
      if (settled) return;
      const search = dialog.querySelector('[data-search]');
      const draw = () => {
        const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const words = normalize(search.value).split(/\s+/).filter(Boolean);
        const matches = items.filter(item => words.every(word => normalize([item.titulo, item.title, item.tema, item.area, item.instrumento, item.descripcion, item.etiquetas].join(' ')).includes(word)));
        dialog.querySelector('[role=status]').textContent = `${matches.length} recursos disponibles${matches.length > 60 ? ' · Escribe para precisar la búsqueda' : ''}`;
        const results = dialog.querySelector('[data-results]'); results.replaceChildren();
        matches.slice(0, 60).forEach(item => {
          const button = document.createElement('button'); button.type = 'button'; button.className = 'activity-resource-option';
          button.textContent = `${item.titulo || item.title || 'Recurso'}${item.area ? ` · ${item.area}` : ''}`;
          button.onclick = () => { selected = item; selectedLabel.textContent = `Elegido: ${item.titulo || item.title}`; save.disabled = false; };
          results.append(button);
        });
      };
      search.oninput = draw; draw(); search.focus();
    }).catch(() => { if (!settled) dialog.querySelector('[role=status]').textContent = 'No pudimos cargar la Biblioteca. Cierra e intenta de nuevo; tu bitácora se conserva.'; });
  });
}
