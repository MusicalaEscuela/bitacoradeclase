import { DIAGNOSIS_FIELDS, diagnosisForStudent } from "../utils/initial-diagnosis.js?v=20261101.1";
import { readRepertoireEntries } from "../utils/repertoire-entries.js";
import { callFunction as callProcessTools } from "../firebase.client.js?v=20261009.1";
import { collectProcessSamples, parseProcessSamples, renderProcessSamples } from "../utils/process-samples.js";
import { addStudentProcessSample, listStudentProcessSamples } from "../api/process-samples.api.js";
import { filterOverrideResources, safeResourceUrl } from "../utils/activity-resources.js";
import { cleanReplacementPlan } from "../utils/replacement-plan.js?v=20261114.3";
// js/views/profile.view.js
import { getWeeklyReview } from "../utils/weekly-review.js?v=20261019.3";
import { readAiImportFiles, validImportDate, resolveImportDate, matchImportStudents, importDocumentId } from "../utils/ai-bitacoras-import.js?v=20261018.3";

import { CONFIG } from "../config.js?v=20261009.1";
import { canViewStudent, resolveUserAccess } from "../authz.js";
import {
  getState,
  getSelectedStudentId,
  getSelectedStudentBitacoras,
  getAllStudents,
  getStudentGoals,
  getStudentRoute,
  setAppError,
  clearAppError,
  addBitacoraForStudents,
  setBitacorasForStudent,
  removeBitacoraForStudent,
  setBitacorasLoading,
  setProfileLoading,
  setSelectedStudent,
  setStudentGoals,
  setStudentProfile,
  setStudentRoute,
  updateStudentProfile,
} from "../state.js?v=20261205.1-obras";
import {
  getBitacoraById,
  getBitacorasByStudentIds,
  createBitacora,
  updateBitacora,
  deleteBitacora,
  synchronizeBitacoraRepertoire,
} from "../api/bitacoras.api.js?v=20261118.1-edicion";
import {
  getStudentProfile,
  updateStudentTeacher,
  updateStudentRepertoire,
  removeStudentRepertoireItem,
  listStudentWorkSuggestions,
  resolveStudentWorkSuggestion,
  updateStudentWorkSuggestion,
  updateStudentProfileFields,
  updateStudentProcesses,
  getStudentPrivateNotes,
  saveStudentPrivateNotes,
} from "../api/students.api.js?v=20261021.1";
import {
  getCatalogs,
  getEmptyCatalogs,
} from "../api/catalogs.api.js?v=20261029.1";
import {
  getMapPianoProgressRecord,
  getMapGuitarProgressRecord,
  getMapViolinProgressRecord,
  getMapBateriaProgressRecord,
  getMapUkeleleProgressRecord,
  getMapExploracionProgressRecord,
  getStudentRouteRecord,
  saveMapPianoProgressRecord,
  saveMapGuitarProgressRecord,
  saveMapViolinProgressRecord,
  saveMapBateriaProgressRecord,
  saveMapUkeleleProgressRecord,
  saveMapExploracionProgressRecord,
  saveStudentRouteProgressRecord,
  addMapRouteObjective,
  removeMapRouteObjectives,
  saveStudentRouteRecord,
} from "../api/student-routes.api.js?v=20261026.3";
import { getPublishedPianoCurriculum, getPublishedGuitarCurriculum, getPublishedViolinCurriculum, getPublishedBateriaCurriculum, getPublishedUkeleleCurriculum, getPublishedExploracionCurriculum } from "../api/map-curriculum.api.js?v=20260918.1";
import {
  deriveMapPianoRouteProgress,
  deriveMapGoalFocus,
  resolveMapRouteTemplateId,
  getMapPianoProgressIdentity,
  isMapPianoProcess,
  isMapGuitarProcess,
  isMapViolinProcess,
  isMapBateriaProcess,
  isMapUkeleleProcess,
  isMapExploracionProcess,
  isMapPianoRoute,
  isMapGuitarRoute,
  isMapViolinRoute,
  isMapBateriaRoute,
  isMapUkeleleRoute,
  isMapExploracionRoute,
  MAP_GUITAR_PROGRESS_EPOCH,
  MAP_GUITAR_ROUTE_TEMPLATE_ID,
  MAP_VIOLIN_PROGRESS_EPOCH,
  MAP_VIOLIN_ROUTE_TEMPLATE_ID,
  MAP_BATERIA_PROGRESS_EPOCH,
  MAP_UKELELE_PROGRESS_EPOCH,
  MAP_EXPLORACION_PROGRESS_EPOCH,
  MAP_BATERIA_ROUTE_TEMPLATE_ID,
  MAP_UKELELE_ROUTE_TEMPLATE_ID,
  MAP_EXPLORACION_ROUTE_TEMPLATE_ID,
  MAP_PIANO_PROGRESS_EPOCH,
  MAP_PIANO_ROUTE_TEMPLATE_ID,
} from "../utils/map-piano-route.js?v=20261026.2";
import {
  escapeHtml,
  firstNonEmpty,
  formatDisplayDate,
  getReadableValue,
  getStudentDocument,
  getStudentAcademicRecordId,
  getStudentCondition,
  getStudentFallbackId,
  getStudentIdentity,
  getStudentLinkedIds,
  getStudentName,
  getStudentProcessesSummary,
  normalizeStudentProcesses,
  resolveStudentProcess,
  slugifyProcessKey,
  getTimestamp,
  getTodayDate,
  isPlainObject,
  normalizeLocalDateInput,
  normalizeBitacorasResponse as normalizeBitacorasResponseShared,
  normalizeMode,
  normalizeText,
  normalizeStudentIds,
  normalizeStudentRefs,
  resolveStudentAcademicRecordIdFromBitacoras,
  resolveStudentRefFromPayload,
  findStudentInCollections,
  toStringSafe,
} from "../utils/shared.js";
import { applyAutomaticCategoriesFromWorks } from "../utils/bitacoras.js";
import {
  bitacoraMatchesStudentProcess,
  isGroupBitacora,
} from "../utils/bitacora-coverage.js?v=20260911.1";
import {
  normalizeLinkList,
  parseBitacoraSheetText,
  splitDelimitedRows,
} from "../utils/bitacoras-import.js";
import { callFunction } from "../firebase.client.js?v=20261009.1";
import { downloadAiReportPdf, downloadReplacementPlanPdf } from "../utils/ai-report-pdf.js?v=20261114.4";
import { showSuccess, showError } from "../ui/alerts.ui.js";
import {
  captureProfileDrafts, restoreProfileDrafts, ProfileSaveFeedback, profileSaveErrorMessage,
} from "../ui/profile-save.ui.js?v=20261009.1";

const profileSaveFeedback = new ProfileSaveFeedback();

function refreshProfileSaveFeedback() {
  profileSaveFeedback.render(viewRoot, currentProfileStudentKey);
}

function assertProfileOnline() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw Object.assign(new Error("Sin conexión a internet."), { code: "offline" });
  }
}

let viewRoot = null;
let unsubscribeView = null;
let currentNavigateTo = null;
let currentSubscribe = null;
let currentProfileStudentKey = null;
let routeLoadVersion = 0;
let currentProfileProcessKey = "";
let currentProfileHistorySearchQuery = "";
let showAllProfileHistoryProcesses = false;
let profileHistorySearchDebounceTimer = null;
let historyExpansionState = new Map();
let cachedCatalogs = getEmptyCatalogs();
let catalogsLoadAttempted = false;
// Estado local de observaciones internas privadas (cargadas aparte por seguridad).
let internalNotesState = { studentId: "", text: "", loaded: false, loading: false };

const ROUTE_COMPONENTS = Object.freeze([
  { id: "corporal", label: "Componente corporal" },
  { id: "tecnico", label: "Componente tecnico" },
  { id: "teorico", label: "Componente teorico" },
  { id: "obras", label: "Componente de obras" },
  { id: "repertorio", label: "Componente repertorio" },
]);

const COMPONENT_DISPLAY_ORDER = Object.freeze([
  "tecnico", "tecnica", "teorico", "teoria", "repertorio", "obras",
]);

function componentDisplayRank(value = "") {
  const normalized = toStringSafe(value).toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const rank = COMPONENT_DISPLAY_ORDER.indexOf(normalized);
  return rank >= 0 ? rank : COMPONENT_DISPLAY_ORDER.length;
}

function compareComponentsForDisplay(left = {}, right = {}) {
  const leftRank = componentDisplayRank(left?.id || left?.component || left?.componentLabel || left?.label);
  const rightRank = componentDisplayRank(right?.id || right?.component || right?.componentLabel || right?.label);
  if (leftRank !== rightRank) return leftRank - rightRank;
  return toStringSafe(left?.label || left?.componentLabel || left?.component || left?.id)
    .localeCompare(toStringSafe(right?.label || right?.componentLabel || right?.component || right?.id));
}

const ROUTE_EXPERIENCES = Object.freeze([1, 2, 3]);

const GUITAR_ROUTE_PRESET = Object.freeze([
  {
    id: "exp1-tecnica-gimnasia-dactilar",
    component: "tecnico",
    experience: 1,
    order: 1,
    title: "Tecnica: gimnasia dactilar (individuales, dobles, intermedios, alternados)",
    description: "Incluye ejercicios numerados 1 al 17.",
  },
  {
    id: "exp1-tecnica-spider-petrucci",
    component: "tecnico",
    experience: 1,
    order: 1,
    title: "Tecnica: Spider y Petrucci",
    description: "Petrucci: Ex 1 part 1, Ex 5 part 1, Example 9, Ex 11 Fragments, Example 17.",
  },
  {
    id: "exp1-patrones-tabla-mano-derecha",
    component: "tecnico",
    experience: 1,
    order: 1,
    title: "Patrones: tabla y mano derecha",
    description: "Tabla de patrones (1 al 30) y patrones de mano derecha (1 al 12).",
  },
  {
    id: "exp1-teoria-claves-sol-fa",
    component: "teorico",
    experience: 1,
    order: 1,
    title: "Teoria: clave de Sol y clave de Fa",
    description: "Lineas, espacios y lineas/espacios (1 al 5) en ambas claves.",
  },
  {
    id: "exp1-ritmo-inicial",
    component: "teorico",
    experience: 1,
    order: 1,
    title: "Ritmo inicial",
    description: "Ejercicios iniciales 1 al 10, motivos ritmicos 1 al 30, Studying Rhythm 1 al 10.",
  },
  {
    id: "exp2-metodo-govan",
    component: "tecnico",
    experience: 2,
    order: 2,
    title: "Metodo Govan",
    description: "Items 2.1, 2.2, 2.3, 2.7 y 2.9.",
  },
  {
    id: "exp2-escalas-mayores-menores-posicion-1",
    component: "tecnico",
    experience: 2,
    order: 2,
    title: "Escalas mayores y menores (1ra posicion)",
    description: "Mayores: C, G, D, A, E. Menores: Cm, Gm, Dm, Am, Em.",
  },
  {
    id: "exp2-mapa-y-2-octavas",
    component: "tecnico",
    experience: 2,
    order: 2,
    title: "Mapa 1ra posicion y escalas menores 2 octavas",
    description: "Mapa 1ra posicion: C, G, D, A, E. Menores 2 octavas: Cm, Gm, Dm, Am, Em.",
  },
  {
    id: "exp2-escalas-mayores-segunda-digitacion",
    component: "tecnico",
    experience: 2,
    order: 2,
    title: "Escalas mayores (2da digitacion)",
    description: "F, B, C#, F#, Ab.",
  },
  {
    id: "exp2-conceptos-musicales",
    component: "teorico",
    experience: 3,
    order: 3,
    title: "Conceptos musicales fundamentales",
    description: "Musica, notas, instrumento, digitacion, sonido, pilares, alteraciones, cifrado, partitura, claves, metricas y armadura.",
  },
  {
    id: "exp3-acordes-e-inversiones",
    component: "tecnico",
    experience: 3,
    order: 3,
    title: "Acordes, inversiones y arpegios mayores",
    description: "Mayores, menores, inversiones mayores y arpegios mayores (G, D, A, E, C).",
  },
  {
    id: "exp3-independencia-disociacion-estilos",
    component: "tecnico",
    experience: 3,
    order: 3,
    title: "Independencia y disociacion aplicada",
    description: "Acompanamientos iniciales (1 al 10), disociacion (acordes, marcha, waltz, arpegio, bajo Alberti) y estilos/metodos.",
  },
  {
    id: "exp3-estructuras-musicales",
    component: "teorico",
    experience: 3,
    order: 3,
    title: "Estructuras musicales",
    description: "Escala cromatica, triadas, escalas mayores/menores, circulo de quintas, enlace de acordes y acordes de septima.",
  },
]);

const PIANO_LEARNING_ROUTE = Object.freeze({
  instrumento: "Piano",
  componentes: [
    {
      nombre: "Técnico",
      secciones: [
        {
          nombre: "Técnica",
          items: [
            { nombre: "Gimnasia dactilar individuales", tipo: "single" },
            { nombre: "Gimnasia dactilar dobles", tipo: "single" },
            { nombre: "Gimnasia dactilar intermedios", tipo: "single" },
            { nombre: "Gimnasia dactilar alternados", tipo: "single" },
          ],
        },
        {
          nombre: "Patrones",
          items: [
            { nombre: "Tabla de patrones", tipo: "progressive", niveles: Array.from({ length: 30 }, (_, i) => i + 1) },
            { nombre: "Patrones móviles", tipo: "progressive", niveles: Array.from({ length: 10 }, (_, i) => i + 1) },
            { nombre: "Schmitt", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Hanon", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
          ],
        },
        {
          nombre: "Escalas",
          items: [
            { nombre: "Escalas mayores 1er dig", tipo: "checklist", valores: ["C", "G", "D", "A", "E"] },
            { nombre: "Escalas menores 1er dig", tipo: "checklist", valores: ["Cm", "Gm", "Dm", "Am", "Em"] },
            { nombre: "Escalas mayores 2 octavas", tipo: "checklist", valores: ["C", "G", "D", "A", "E"] },
            { nombre: "Escalas menores 2 octavas", tipo: "checklist", valores: ["Cm", "Gm", "Dm", "Am", "Em"] },
            { nombre: "Escalas mayores 2da dig", tipo: "checklist", valores: ["F", "B", "C#", "F#", "Ab"] },
          ],
        },
        {
          nombre: "Acordes",
          items: [
            { nombre: "Acordes mayores", tipo: "checklist", valores: ["G", "D", "A", "E", "C", "B", "C#", "Ab", "Eb", "Bb", "F#", "F"] },
            { nombre: "Acordes menores", tipo: "checklist", valores: ["Gm", "Dm", "Am", "Em", "Cm", "Bm", "C#m", "Abm", "Ebm", "Bbm", "F#m", "Fm"] },
            { nombre: "Inversiones mayores", tipo: "checklist", valores: ["G", "D", "A", "E", "C", "B", "C#", "Ab", "Eb", "Bb", "F#", "F"] },
            { nombre: "Arpegios mayores", tipo: "checklist", valores: ["G", "D", "A", "E", "C"] },
          ],
        },
        {
          nombre: "Independencia",
          items: [
            { nombre: "Ejercicios iniciales", tipo: "progressive", niveles: Array.from({ length: 13 }, (_, i) => i + 1) },
            { nombre: "Ejercicios de disociación", tipo: "checklist", valores: ["Acordes", "Marcha", "Waltz", "Arpegio", "Bajo Alberti"] },
            { nombre: "Rock Hanon", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Blues Hanon", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Salsa Hanon", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Czerny Colombiano", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
          ],
        },
      ],
    },
    {
      nombre: "Teórico",
      secciones: [
        {
          nombre: "Teoría",
          items: [
            { nombre: "Líneas clave sol", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Espacios clave sol", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Líneas y espacios clave sol", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Líneas clave fa", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Espacios clave fa", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Líneas y espacios clave fa", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
          ],
        },
        {
          nombre: "Ritmo",
          items: [
            { nombre: "Ejercicios iniciales", tipo: "progressive", niveles: Array.from({ length: 9 }, (_, i) => i + 1) },
            { nombre: "Motivos rítmicos", tipo: "progressive", niveles: Array.from({ length: 20 }, (_, i) => i + 1) },
            { nombre: "Studying Rhythm", tipo: "progressive", niveles: Array.from({ length: 20 }, (_, i) => i + 1) },
          ],
        },
        {
          nombre: "Conceptos musicales",
          items: [
            { nombre: "¿Qué es la música?", tipo: "single" },
            { nombre: "Nombre de notas musicales", tipo: "single" },
            { nombre: "Explicación del instrumento", tipo: "single" },
            { nombre: "Digitación en el instrumento", tipo: "single" },
            { nombre: "Sonido (timbre, duración, altura, intensidad)", tipo: "multi" },
            { nombre: "Pilares de la música (melodía, armonía, ritmo)", tipo: "multi" },
            { nombre: "Alteraciones (sostenidos, bemoles, becuadros)", tipo: "multi" },
            { nombre: "Cifrado", tipo: "single" },
            { nombre: "Partitura (pentagrama, sistema, compás)", tipo: "multi" },
            { nombre: "Clave (sol, fa, do)", tipo: "multi" },
            { nombre: "Métricas (4/4, 3/4, 2/4)", tipo: "multi" },
            { nombre: "Armadura", tipo: "single" },
          ],
        },
        {
          nombre: "Estructuras",
          items: [
            { nombre: "Escala cromática", tipo: "single" },
            { nombre: "Triadas mayores (4-3)", tipo: "single" },
            { nombre: "Triadas menores (3-4)", tipo: "single" },
            { nombre: "Escalas mayores", tipo: "single" },
            { nombre: "Círculo de quintas", tipo: "single" },
            { nombre: "Enlace de acordes", tipo: "single" },
            { nombre: "Escalas menores", tipo: "single" },
            { nombre: "Acordes de séptima", tipo: "single" },
            { nombre: "Armonía", tipo: "single" },
          ],
        },
      ],
    },
    {
      nombre: "Repertorio",
      secciones: [
        {
          nombre: "Canciones",
          items: [
            { nombre: "Melodía manos separadas", tipo: "single" },
            { nombre: "Melodía manos juntas", tipo: "single" },
            { nombre: "Melodía + bajo", tipo: "single" },
            { nombre: "Melodía + acordes", tipo: "single" },
            { nombre: "Acordes manos separadas", tipo: "single" },
            { nombre: "Acordes manos juntas", tipo: "single" },
            { nombre: "Bajo + acorde", tipo: "single" },
            { nombre: "Acompañamiento con acordes", tipo: "single" },
          ],
        },
        {
          nombre: "Método",
          items: [
            { nombre: "Waltz", tipo: "single" },
            { nombre: "Marcha", tipo: "single" },
            { nombre: "Swing", tipo: "single" },
            { nombre: "Suzuki I", tipo: "progressive", niveles: [1, 2, 3, 4, 5, 6, 7, 8] },
            { nombre: "Suzuki II", tipo: "progressive" },
            { nombre: "Bastien I", tipo: "progressive" },
            { nombre: "Bastien II", tipo: "progressive" },
          ],
        },
        {
          nombre: "Repertorio",
          items: [{ nombre: "Repertorio libre", tipo: "list" }],
        },
        {
          nombre: "Estudios",
          items: [
            { nombre: "Op. 70 - Berens", tipo: "progressive", niveles: Array.from({ length: 30 }, (_, i) => i + 1) },
            { nombre: "Op. 50 - Cramer", tipo: "progressive" },
            { nombre: "Op. 299 - Czerny", tipo: "progressive" },
          ],
        },
      ],
    },
  ],
});

function toLearningRouteComponentId(componentName = "") {
  const normalized = toStringSafe(componentName)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (normalized.includes("tecnico")) return "tecnico";
  if (normalized.includes("teorico")) return "teorico";
  if (normalized.includes("repertorio")) return "repertorio";
  return normalized || "general";
}

function normalizeRouteLevels(item = {}) {
  if (Array.isArray(item?.niveles) && item.niveles.length) {
    return item.niveles;
  }

  if (Array.isArray(item?.valores) && item.valores.length) {
    return item.valores;
  }

  return [1];
}

function buildGoalsFromLearningRoute(learningRoute, presetId = "route") {
  if (!learningRoute || !Array.isArray(learningRoute.componentes)) return [];

  const goals = [];

  learningRoute.componentes.forEach((component, componentIndex) => {
    const componentId = toLearningRouteComponentId(component?.nombre);
    const componentLabel = toStringSafe(component?.nombre) || "Componente";
    const experience = Math.min(componentIndex + 1, ROUTE_EXPERIENCES.length);
    let order = 1;

    (component?.secciones || []).forEach((section, sectionIndex) => {
      const sectionLabel = toStringSafe(section?.nombre) || `Sección ${sectionIndex + 1}`;

      (section?.items || []).forEach((item, itemIndex) => {
        const itemLabel = toStringSafe(item?.nombre) || `Item ${itemIndex + 1}`;
        const itemType = toStringSafe(item?.tipo).toLowerCase();

        if (itemType === "progressive" || itemType === "checklist") {
          normalizeRouteLevels(item).forEach((step) => {
            goals.push({
              id: `${presetId}-${componentId}-s${sectionIndex + 1}-i${itemIndex + 1}-${toStringSafe(step).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
              component: componentId,
              componentLabel,
              section: sectionLabel,
              experience,
              order: order++,
              title: `${sectionLabel}: ${itemLabel} · ${step}`,
              description: `Progresión ${learningRoute.instrumento} · ${componentLabel}`,
            });
          });
          return;
        }

        goals.push({
          id: `${presetId}-${componentId}-s${sectionIndex + 1}-i${itemIndex + 1}`,
          component: componentId,
          componentLabel,
          section: sectionLabel,
          experience,
          order: order++,
          title: `${sectionLabel}: ${itemLabel}`,
          description: `Progresión ${learningRoute.instrumento} · ${componentLabel}`,
        });
      });
    });
  });

  return goals;
}

const PIANO_ROUTE_PRESET = Object.freeze({
  id: "piano_ruta_v1",
  routeName: "Ruta de aprendizaje - Piano",
  goals: buildGoalsFromLearningRoute(PIANO_LEARNING_ROUTE, "piano_ruta_v1"),
});

const CANTO_LEARNING_ROUTE = Object.freeze({
  instrumento: "Canto",
  componentes: [
    {
      nombre: "Técnico",
      secciones: [
        {
          nombre: "Respiración y soporte",
          items: [
            { nombre: "Respiración costo-diafragmática", tipo: "progressive", niveles: Array.from({ length: 12 }, (_, i) => i + 1) },
            { nombre: "Control de flujo de aire (s/f/z)", tipo: "progressive", niveles: Array.from({ length: 10 }, (_, i) => i + 1) },
            { nombre: "Apoyo y sostén de frase", tipo: "progressive", niveles: Array.from({ length: 10 }, (_, i) => i + 1) },
          ],
        },
        {
          nombre: "Emisión y colocación",
          items: [
            { nombre: "Vocalizaciones en 5 notas", tipo: "progressive", niveles: Array.from({ length: 15 }, (_, i) => i + 1) },
            { nombre: "Resonadores (máscara y pecho)", tipo: "checklist", valores: ["Nasal frontal", "Máscara", "Pecho", "Mixto"] },
            { nombre: "Articulación y dicción", tipo: "progressive", niveles: Array.from({ length: 12 }, (_, i) => i + 1) },
          ],
        },
        {
          nombre: "Afinación e intervalos",
          items: [
            { nombre: "Entonación por grados conjuntos", tipo: "progressive", niveles: Array.from({ length: 12 }, (_, i) => i + 1) },
            { nombre: "Intervalos básicos cantados", tipo: "checklist", valores: ["2da", "3ra", "4ta", "5ta", "6ta", "8va"] },
            { nombre: "Escalas mayores y menores cantadas", tipo: "checklist", valores: ["Do", "Sol", "Re", "La", "Mi"] },
          ],
        },
      ],
    },
    {
      nombre: "Teórico",
      secciones: [
        {
          nombre: "Lenguaje musical vocal",
          items: [
            { nombre: "Lectura rítmica vocal", tipo: "progressive", niveles: Array.from({ length: 16 }, (_, i) => i + 1) },
            { nombre: "Lectura melódica en pentagrama", tipo: "progressive", niveles: Array.from({ length: 12 }, (_, i) => i + 1) },
            { nombre: "Función armónica para cantante", tipo: "single" },
          ],
        },
        {
          nombre: "Interpretación",
          items: [
            { nombre: "Dinámicas y fraseo", tipo: "checklist", valores: ["Piano", "Mezzo forte", "Forte", "Crescendo", "Diminuendo"] },
            { nombre: "Intención textual", tipo: "progressive", niveles: Array.from({ length: 8 }, (_, i) => i + 1) },
            { nombre: "Presencia escénica básica", tipo: "progressive", niveles: Array.from({ length: 8 }, (_, i) => i + 1) },
          ],
        },
      ],
    },
    {
      nombre: "Repertorio",
      secciones: [
        {
          nombre: "Montaje vocal",
          items: [
            { nombre: "Canción 1 (estructura y memoria)", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Canción 2 (afinación y estilo)", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Canción 3 (interpretación completa)", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
          ],
        },
        {
          nombre: "Performance",
          items: [
            { nombre: "Ensayo con pista", tipo: "single" },
            { nombre: "Ensayo con micrófono", tipo: "single" },
            { nombre: "Presentación final", tipo: "single" },
          ],
        },
      ],
    },
  ],
});

const CELLO_LEARNING_ROUTE = Object.freeze({
  instrumento: "Cello",
  componentes: [
    {
      nombre: "Técnico",
      secciones: [
        {
          nombre: "Postura y arco",
          items: [
            { nombre: "Postura base y puntos de apoyo", tipo: "progressive", niveles: Array.from({ length: 10 }, (_, i) => i + 1) },
            { nombre: "Trazos de arco (détaché)", tipo: "progressive", niveles: Array.from({ length: 12 }, (_, i) => i + 1) },
            { nombre: "Control de cuerdas al aire", tipo: "progressive", niveles: Array.from({ length: 12 }, (_, i) => i + 1) },
          ],
        },
        {
          nombre: "Mano izquierda",
          items: [
            { nombre: "Digitación primera posición", tipo: "progressive", niveles: Array.from({ length: 14 }, (_, i) => i + 1) },
            { nombre: "Cambios de cuerda limpios", tipo: "progressive", niveles: Array.from({ length: 12 }, (_, i) => i + 1) },
            { nombre: "Extensiones y afinación", tipo: "checklist", valores: ["Semitono", "Tono", "Extensión 1-2", "Extensión 2-3"] },
          ],
        },
        {
          nombre: "Escalas y estudios",
          items: [
            { nombre: "Escalas mayores (1 octava)", tipo: "checklist", valores: ["Do", "Sol", "Re", "Fa"] },
            { nombre: "Escalas menores (1 octava)", tipo: "checklist", valores: ["La menor", "Re menor", "Sol menor"] },
            { nombre: "Estudios progresivos", tipo: "progressive", niveles: Array.from({ length: 15 }, (_, i) => i + 1) },
          ],
        },
      ],
    },
    {
      nombre: "Teórico",
      secciones: [
        {
          nombre: "Lectura aplicada",
          items: [
            { nombre: "Lectura en clave de Fa", tipo: "progressive", niveles: Array.from({ length: 16 }, (_, i) => i + 1) },
            { nombre: "Ritmo para cuerdas frotadas", tipo: "progressive", niveles: Array.from({ length: 14 }, (_, i) => i + 1) },
            { nombre: "Signos de arco y articulación", tipo: "checklist", valores: ["Ligado", "Staccato", "Acento", "Tenuto"] },
          ],
        },
        {
          nombre: "Sonoridad",
          items: [
            { nombre: "Calidad de sonido por zona de arco", tipo: "progressive", niveles: Array.from({ length: 10 }, (_, i) => i + 1) },
            { nombre: "Dinámicas en frases", tipo: "checklist", valores: ["pp", "p", "mf", "f", "ff"] },
          ],
        },
      ],
    },
    {
      nombre: "Repertorio",
      secciones: [
        {
          nombre: "Piezas",
          items: [
            { nombre: "Pieza 1 (melodía y ritmo)", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Pieza 2 (arco y afinación)", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
            { nombre: "Pieza 3 (expresión musical)", tipo: "progressive", niveles: [1, 2, 3, 4, 5] },
          ],
        },
        {
          nombre: "Ensamble",
          items: [
            { nombre: "Trabajo con acompañamiento", tipo: "single" },
            { nombre: "Ajuste de tempo y entradas", tipo: "single" },
            { nombre: "Presentación final", tipo: "single" },
          ],
        },
      ],
    },
  ],
});

const CANTO_ROUTE_PRESET = Object.freeze({
  id: "canto_ruta_v1",
  routeName: "Ruta de aprendizaje - Canto",
  goals: [
    ...buildGoalsFromLearningRoute(CANTO_LEARNING_ROUTE, "canto_ruta_v1"),
    {"id": "canto-tecnica-nota-sostenida", "component": "tecnico", "componentLabel": "Técnico", "section": "Nota sostenida", "experience": 1, "order": 100, "title": "Sostener una nota afinada", "description": "Sostiene una nota en una altura cómoda durante cuatro pulsos, con afinación estable y sin apretar la voz.", "achievement": "Sostiene una nota en una altura cómoda durante cuatro pulsos, con afinación estable y sin apretar la voz."},
    {"id": "canto-tecnica-segundas", "component": "tecnico", "componentLabel": "Técnico", "section": "Segundas cantadas", "experience": 1, "order": 101, "title": "Cantar segundas ascendentes y descendentes", "description": "Imita y repite un patrón de dos notas separadas por una segunda con una referencia inicial.", "achievement": "Imita y repite un patrón de dos notas separadas por una segunda con una referencia inicial."},
    {"id": "canto-tecnica-terceras", "component": "tecnico", "componentLabel": "Técnico", "section": "Terceras cantadas", "experience": 1, "order": 102, "title": "Cantar terceras ascendentes y descendentes", "description": "Reproduce el salto de tercera en ambas direcciones y vuelve a la nota inicial con afinación reconocible.", "achievement": "Reproduce el salto de tercera en ambas direcciones y vuelve a la nota inicial con afinación reconocible."},
    {"id": "canto-tecnica-voz-pecho", "component": "tecnico", "componentLabel": "Técnico", "section": "Voz de pecho", "experience": 1, "order": 103, "title": "Explorar la voz de pecho", "description": "Canta un motivo breve en una zona grave o media cómoda, con volumen moderado y sin empujar la voz.", "achievement": "Canta un motivo breve en una zona grave o media cómoda, con volumen moderado y sin empujar la voz."},
    {"id": "canto-tecnica-voz-cabeza", "component": "tecnico", "componentLabel": "Técnico", "section": "Voz de cabeza", "experience": 1, "order": 104, "title": "Explorar la voz de cabeza", "description": "Repite un motivo ligero en una zona cómoda de voz de cabeza, con emisión clara y sin forzar la altura.", "achievement": "Repite un motivo ligero en una zona cómoda de voz de cabeza, con emisión clara y sin forzar la altura."},
    {"id": "canto-tecnica-voz-mixta", "component": "tecnico", "componentLabel": "Técnico", "section": "Voz mixta", "experience": 1, "order": 105, "title": "Explorar la transición hacia la voz mixta", "description": "Realiza un deslizamiento suave entre registros y aplica una coordinación cómoda en un motivo breve, con guía docente.", "achievement": "Realiza un deslizamiento suave entre registros y aplica una coordinación cómoda en un motivo breve, con guía docente."}
  ],
});

const CELLO_ROUTE_PRESET = Object.freeze({
  id: "cello_ruta_v1",
  routeName: "Ruta de aprendizaje - Cello",
  goals: buildGoalsFromLearningRoute(CELLO_LEARNING_ROUTE, "cello_ruta_v1"),
});

const ROUTE_PRESETS = Object.freeze({
  guitarra: Object.freeze({
    id: "guitarra_objetivos_v1",
    routeName: "Ruta de aprendizaje - Guitarra",
    goals: GUITAR_ROUTE_PRESET,
  }),
  piano: PIANO_ROUTE_PRESET,
  canto: CANTO_ROUTE_PRESET,
  cello: CELLO_ROUTE_PRESET,
});

const routePresetCache = new Map();
const routeExpansionState = new Map();
const routeHistoryState = new Map();
const routeEditorState = new Map();

export async function beforeEnter({ payload, navigateTo } = {}) {
  clearAppError();

  let state = getState();
  const access = resolveUserAccess(state?.auth?.user);
  const requestedStudentRef = resolveStudentRefFromPayload(payload);
  const requestedProcessRef = getRequestedProcessFromPayload(payload);
  const fallbackSelectedId = getSelectedStudentId();
  const selectedStudentRef =
    requestedStudentRef || fallbackSelectedId || null;

  let student = getStudentFromState(state, selectedStudentRef);

  if (!student || !canViewStudent(state?.auth?.user, getStudentIdentity(student))) {
    setAppError("No hay estudiante seleccionado.");
    if (typeof navigateTo === "function") {
      navigateTo(CONFIG.routes.search);
    }
    return;
  }

  // Los resultados de búsqueda son deliberadamente resumidos para responder
  // rápido. Antes de pintar el perfil resolvemos sus expedientes confirmados;
  // de lo contrario un canónico sincronizado sin procesos se vería como
  // "Proceso general" y ocultaría su historial por proceso.
  const [loadedStudent] = await Promise.all([
    ensureStudentLoadedForProfile(getStudentIdentity(student)),
    ensureCatalogsLoaded(),
  ]);
  student = loadedStudent;
  state = getState();
  if (!student || !canViewStudent(state?.auth?.user, getStudentIdentity(student))) {
    setAppError("No se pudo cargar el perfil completo del estudiante.");
    if (typeof navigateTo === "function") {
      navigateTo(CONFIG.routes.search);
    }
    return;
  }

  if (currentProfileStudentKey !== getStudentIdentity(student)) {
    showAllProfileHistoryProcesses = false;
    currentProfileHistorySearchQuery = "";
  }
  currentProfileStudentKey = getStudentIdentity(student);
  currentProfileProcessKey =
    resolveStudentProcess(student, requestedProcessRef)?.processKey || "";
}

async function ensureStudentLoadedForProfile(studentRef) {
  const safeStudentRef = toStringSafe(studentRef);
  if (!safeStudentRef) return null;

  try {
    const profile = await getStudentProfile(safeStudentRef);
    if (!profile) return null;

    setStudentProfile(safeStudentRef, profile);
    setSelectedStudent({
      ...profile,
      id:
        profile?.id ||
        profile?.studentId ||
        profile?.studentKey ||
        safeStudentRef,
      studentId:
        profile?.studentId ||
        profile?.studentKey ||
        safeStudentRef,
      studentKey: profile?.studentKey || safeStudentRef,
    });

    return getStudentFromState(getState(), safeStudentRef);
  } catch (error) {
    console.error("Error cargando perfil de estudiante para profile:", error);
    return null;
  }
}

export async function render({
  root,
  state,
  config,
  navigateTo,
  payload,
  subscribe,
}) {
  viewRoot = root;
  currentNavigateTo = typeof navigateTo === "function" ? navigateTo : null;
  currentSubscribe = typeof subscribe === "function" ? subscribe : null;

  const safeState = state || getState();
  const safeConfig = config || CONFIG;
  const requestedStudentRef = resolveStudentRefFromPayload(payload);
  const requestedProcessRef = getRequestedProcessFromPayload(payload);
  const student = getStudentFromState(safeState, requestedStudentRef);

  if (!student || !canViewStudent(safeState?.auth?.user, getStudentIdentity(student))) {
    root.innerHTML = renderMissingStudent();
    bindMissingStateEvents();
    setupSubscription(safeConfig, requestedStudentRef);
    return;
  }

  if (currentProfileStudentKey !== getStudentIdentity(student)) {
    showAllProfileHistoryProcesses = false;
    currentProfileHistorySearchQuery = "";
  }
  currentProfileStudentKey = getStudentIdentity(student);
  currentProfileProcessKey =
    resolveStudentProcess(student, requestedProcessRef || currentProfileProcessKey)
      ?.processKey || "";

  await ensureCatalogsLoaded();
  const resumeEditor = payload?.resumeEditor?.studentId === getStudentIdentity(student)
    ? payload.resumeEditor : null;
  root.innerHTML = buildProfileMarkup(student, safeState, safeConfig, resumeEditor);

  bindProfileEvents(student, resumeEditor);
  if (resumeEditor) {
    const section = [...root.querySelectorAll("[data-process-shortcut-panel]")]
      .find(panel => panel.dataset.processShortcutPanel === payload.processSection);
    if (section) {
      section.open = true;
      requestAnimationFrame(() => {
        if (!section.isConnected) return;
        section.scrollIntoView({ block: "nearest" });
        section.querySelector("summary")?.focus({ preventScroll: true });
      });
    }
  }
  void setupProcessGallery(root, student);
  renderStudentWorkSuggestions(student).then((html) => {
    const target = viewRoot?.querySelector("#profile-work-suggestions");
    if (!target) return;
    target.innerHTML = html;
    target.addEventListener("click", async (event) => {
      const accept = event.target.closest("[data-work-suggestion-accept]");
      const dismiss = event.target.closest("[data-work-suggestion-dismiss]");
      const save = event.target.closest("[data-work-suggestion-save]");
      if ((!accept && !dismiss && !save) || !canEditProfileFields()) return;
      const button = accept || dismiss || save;
      if (target.dataset.saving === "true") return;
      target.dataset.saving = "true";
      button.disabled = true;
      const id = button.getAttribute(accept ? "data-work-suggestion-accept" : dismiss ? "data-work-suggestion-dismiss" : "data-work-suggestion-save");
      try {
        if (save) {
          const card = save.closest("[data-work-suggestion-card]");
          await updateStudentWorkSuggestion(id, { nombre: card.querySelector('[data-suggestion-name]').value, notas: card.querySelector('[data-suggestion-notes]').value });
          showSuccess("Sugerencia actualizada y verificada en Firebase.");
        } else if (accept) {
          const currentStudent = getStudentFromState(getState(), getStudentIdentity(student)) || student;
          const repertoire = getStudentRepertoireItems(currentStudent);
          const nombre = accept.getAttribute("data-work-suggestion-name");
          const alreadyAdded = repertoire.some((item) => normalizeText(item.nombre) === normalizeText(nombre));
          const added = alreadyAdded || await saveProfileRepertoire(currentStudent, [...repertoire, { nombre, estado: "quiere", prioridad: "media", notas: accept.getAttribute("data-work-suggestion-notes") || "", fechaInicio: "", fechaLogro: "" }]);
          if (!added) return;
          await resolveStudentWorkSuggestion(id, "aceptada");
        } else {
          await resolveStudentWorkSuggestion(id, "descartada");
        }
        target.innerHTML = await renderStudentWorkSuggestions(student);
      } catch (error) { setAppError(error?.message || "No se pudo revisar la sugerencia."); }
      finally { delete target.dataset.saving; button.disabled = false; }
    });
  });
  applyProfileFocusLayout(student);
  renderReactiveBlocks(getState(), safeConfig, currentProfileStudentKey);
  setupSubscription(safeConfig, currentProfileStudentKey);
}

export async function afterEnter() {
  const focusTarget = viewRoot?.querySelector(".profile-card__name");
  if (focusTarget) {
    focusTarget.setAttribute("tabindex", "-1");
    focusTarget.focus();
  }
  // El historial y la ruta no deben mantener el router en "Abriendo Perfil".
  const student = getStudentFromState(getState(), currentProfileStudentKey);
  if (student) {
    void Promise.allSettled([
      ensureStudentBitacorasLoaded(student),
      ensureLearningRouteLoaded(student),
    ]);
  }
}

export function beforeLeave() {
  cleanupView();
}

export function destroy() {
  cleanupView();
}

function setupSubscription(config, preferredStudentRef = null) {
  if (unsubscribeView) {
    unsubscribeView();
    unsubscribeView = null;
  }

  if (typeof currentSubscribe !== "function") return;

  unsubscribeView = currentSubscribe((nextState) => {
    if (!viewRoot || !viewRoot.isConnected) return;

    const state = nextState || getState();
    const student = getStudentFromState(
      state,
      preferredStudentRef || currentProfileStudentKey
    );

    if (!student) {
      viewRoot.innerHTML = renderMissingStudent();
      bindMissingStateEvents();
      return;
    }

    currentProfileStudentKey = getStudentIdentity(student);
    renderReactiveBlocks(state, config, currentProfileStudentKey);
  });
}

async function ensureCatalogsLoaded() {
  if (catalogsLoadAttempted) return cachedCatalogs;

  catalogsLoadAttempted = true;
  try {
    cachedCatalogs = await getCatalogs();
  } catch (error) {
    console.warn("No se pudo cargar catálogo de docentes:", error);
    cachedCatalogs = getEmptyCatalogs();
  }

  return cachedCatalogs;
}

async function setupProcessGallery(root, student) {
  const panel = root.querySelector("#profile-process-gallery");
  if (!panel) return;
  const gallery = panel.querySelector("[data-process-gallery-list]");
  const feedback = panel.querySelector("[data-process-gallery-feedback]");
  const form = panel.querySelector("form");
  const legacy = () => getBitacorasFromState(student, { scope: "all" });
  const draw = (samples) => {
    gallery.innerHTML = renderProcessSamples(collectProcessSamples(legacy(), samples), escapeHtml, { heading: false })
      || '<p class="section-text">Todavía no hay videos.</p>';
  };
  const studentId = getStudentIdentity(student);
  // El historial puede terminar de cargar después de la galería.
  panel.addEventListener("process-history-loaded", () => draw(samples));
  let samples = [];
  let ready = false;
  if (form) {
    const submit = form.querySelector("button");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!ready || submit.disabled || !canEditProfileFields()) return;
      const title = form.elements.namedItem("title").value.trim();
      const url = form.elements.namedItem("url").value.trim();
      const [sample] = parseProcessSamples((title ? title + " | " : "") + url) || [];
      if (!sample || sample.url.length > 2000 || title.includes("|")) {
        feedback.textContent = "Escribe un enlace HTTPS válido y un título sin el carácter |.";
        return;
      }
      if (collectProcessSamples(legacy(), samples).some(item => item.url === sample.url)) {
        feedback.textContent = "Ese video ya está en la galería.";
        return;
      }
      submit.disabled = true;
      try {
        await addStudentProcessSample(studentId, sample);
        samples = [sample, ...samples];
        form.reset();
        draw(samples);
        feedback.textContent = "Video agregado a la galería.";
      } catch (error) {
        console.warn("No se pudo guardar la muestra de proceso", error);
        feedback.textContent = "No se pudo guardar el video. Intenta de nuevo.";
      } finally {
        submit.disabled = false;
      }
    });
  }
  try {
    samples = await listStudentProcessSamples(studentId);
    draw(samples);
    ready = true;
    if (form) form.querySelector("button").disabled = false;
    feedback.textContent = "";
  } catch (error) {
    console.warn("No se pudo cargar la galería de proceso", error);
    draw(samples);
    feedback.textContent = "No se pudo cargar la galería completa. Vuelve a abrir la ficha para reintentar.";
  }
}

function processGalleryForm() {
  return '<form class="field process-samples-input">'
    + '<label class="field">Título del video <input class="field__input" name="title" type="text" maxlength="120" placeholder="Ej. Ensayo de guitarra"></label>'
    + '<label class="field">Enlace del video <input class="field__input" name="url" type="url" maxlength="2000" placeholder="https://" required></label>'
    + '<div><button class="btn btn--primary" type="submit" disabled>Agregar video</button></div></form>';
}

function buildProfileMarkup(student, state, config, resumeEditor) {
  const bitacoras = getBitacorasFromState(student);
  const historyBitacoras = getBitacorasFromState(student, {
    scope: showAllProfileHistoryProcesses ? "all" : "active",
  });
  const isAuthenticated = Boolean(state?.auth?.isAuthenticated);
  const access = resolveUserAccess(state?.auth?.user);
  const title =
    config?.app?.name ||
    config?.appName ||
    config?.title ||
    "Bitácoras de Clase";
  const processOptions = normalizeStudentProcesses(student);
  const activeProcess =
    resolveStudentProcess(student, currentProfileProcessKey) ||
    processOptions[0] ||
    null;
  const activeProcessKey = toStringSafe(activeProcess?.processKey);
  const activeProcessLabel = toStringSafe(
    activeProcess?.label || activeProcess?.detalle || activeProcess?.arte || "Proceso"
  );

  const resumeButton = resumeEditor
    ? '<button type="button" class="btn btn--ghost btn--sm" data-profile-resume-editor>Volver a la bitácora</button>'
    : "";

  return `
    <section class="view-shell view-shell--profile">
      <header class="profile-quick-header">
        <div class="profile-quick-header__identity">
          <p class="view-eyebrow">${escapeHtml(title)}</p>
          <div class="profile-card__title-row">
            ${renderStudentStatusDot(student)}
            <h1 class="profile-card__name">${escapeHtml(getStudentName(student))}</h1>
          </div>
          <div class="profile-card__badges" id="profile-badges">
            ${renderStudentBadges(student)}
          </div>
        </div>

        <div class="profile-quick-header__tools">
          <label class="field field--compact">
            <span class="field__label">Proceso activo</span>
            <select id="profile-process-select" class="field__input">
              ${renderProcessSelectOptions(processOptions, activeProcessKey)}
            </select>
          </label>
          <p class="profile-quick-header__process">
            ${escapeHtml(activeProcessLabel)}
          </p>
          <div class="profile-quick-header__actions">
            <button type="button" class="btn btn--ghost btn--sm" id="profile-back-btn">
              ${resumeEditor ? "← Volver a la bitácora" : "← Volver"}
            </button>
            ${
              access.role === CONFIG.roles.admin
                ? `<button type="button" class="btn btn--secondary" id="profile-import-text-bitacoras-btn">
                  Importar bitácoras con IA
                  </button>`
                : ""
            }
            <button type="button" class="btn btn--primary" id="profile-open-editor-btn">
              Nueva bitácora
            </button>
          </div>
        </div>
      </header>

      <section class="profile-workspace">
        <section class="profile-dashboard" aria-label="Resumen de trabajo rápido">
          <details class="card profile-last-bitacora collapsible-card">
            <summary class="panel-header collapsible-card__summary">
              <h2 class="panel-header__title" id="profile-history-title">🎵 Última bitácora</h2>
            </summary>
            <div id="profile-history-content">
              ${renderLastBitacoraPreview(student, historyBitacoras, config, isAuthenticated)}
            </div>
          </details>

          <details class="card profile-route-preview collapsible-card" data-process-shortcut-panel="objectives" ${!resumeEditor ? "open" : ""}>
            <summary class="panel-header collapsible-card__summary">
              <h2 class="panel-header__title">🎯 Objetivos actuales</h2>
            </summary>
            ${resumeButton}
            <div id="profile-route-preview-content">
              ${renderCurrentRoutePreview(student)}
            </div>
          </details>

          <details class="card profile-repertoire-card collapsible-card" data-process-shortcut-panel="repertoire">
            <summary class="panel-header collapsible-card__summary">
              <h2 class="panel-header__title">🎼 Repertorio del proceso</h2>
            </summary>
            ${resumeButton}
            <div id="profile-repertoire-content">
              ${renderStudentRepertoireCard(student, access)}
            </div>
          </details>
          <details class="card collapsible-card" id="profile-process-gallery" data-process-shortcut-panel="samples">
            <summary class="panel-header collapsible-card__summary">
              <h2 class="panel-header__title">Muestras de proceso</h2>
            </summary>
            ${resumeButton}
            <div data-process-gallery-list></div>
            ${canEditProfileFields() ? processGalleryForm() : ""}
            <p data-process-gallery-feedback class="section-text" role="status">Cargando videos…</p>
          </details>

          <div id="profile-work-suggestions"></div>

          <details class="card profile-quick-actions collapsible-card">
            <summary class="panel-header collapsible-card__summary">
              <h2 class="panel-header__title">⚡ Profundizar</h2>
            </summary>
            ${renderQuickActions(access, student)}
          </details>
        </section>

        <section class="profile-panels" id="profile-panels" aria-live="polite">
          <article class="card profile-panel" data-profile-panel="student-info" hidden>
            <header class="panel-header profile-panel__header">
              <div>
                <p class="panel-header__eyebrow">Información</p>
                <h2 class="panel-header__title">Información del estudiante</h2>
              </div>
              <button type="button" class="btn btn--ghost btn--sm" data-profile-panel-close>Cerrar</button>
            </header>
            <section class="profile-stats" id="profile-stats" aria-label="Estadísticas del estudiante">
              ${renderSummary(student, bitacoras)}
            </section>
            <dl class="profile-grid" id="profile-grid">
              ${renderProfileGrid(student)}
            </dl>
            <section class="processes-manager" id="profile-processes-manager" aria-label="Areas y procesos del estudiante">
              ${renderProcessesManager(student)}
            </section>
            <section class="internal-notes" id="profile-internal-notes" aria-label="Observaciones internas">
              ${renderInternalNotesBlock(student)}
            </section>
          </article>

          <article class="card profile-panel" data-profile-panel="bitacoras" hidden>
            <header class="panel-header profile-panel__header">
              <div>
                <p class="panel-header__eyebrow">Bitácoras</p>
                <h2 class="panel-header__title">Todas las bitácoras</h2>
              </div>
              <div class="panel-header__actions">
                <button type="button" class="btn btn--ghost btn--sm" id="profile-history-scope-btn">
                  ${showAllProfileHistoryProcesses ? "Solo este proceso" : "Ver todos los procesos"}
                </button>
                <button type="button" class="btn btn--ghost btn--sm" id="profile-refresh-history-btn">Recargar</button>
                <button type="button" class="btn btn--ghost btn--sm" data-profile-panel-close>Cerrar</button>
              </div>
            </header>
            ${renderProfileHistorySearchControl(currentProfileHistorySearchQuery)}
            <div id="profile-all-history-content">
              ${renderAllBitacorasPanel(student, historyBitacoras, config, isAuthenticated)}
            </div>
          </article>

          <article class="card profile-panel route-panel" data-profile-panel="route" hidden>
            <header class="panel-header route-panel__header profile-panel__header">
              <div class="panel-header__content">
                <p class="panel-header__eyebrow">Ruta completa</p>
                <h2 class="panel-header__title">Ruta de aprendizaje</h2>
              </div>
              <div class="panel-header__actions">
                <button type="button" class="btn btn--ghost btn--sm" data-route-action="refresh-route">Recargar ruta</button>
                <button type="button" class="btn btn--ghost btn--sm" data-profile-panel-close>Cerrar</button>
              </div>
            </header>
            <div id="profile-route-content">
              ${renderLearningRoute(student)}
            </div>
          </article>
        </section>
      </section>
    </section>
  `;
}

function bindProfileEvents(student, resumeEditor) {
  if (!viewRoot) return;

  const backBtn = viewRoot.querySelector("#profile-back-btn");
  const openEditorBtn = viewRoot.querySelector("#profile-open-editor-btn");
  const importTextBtn = viewRoot.querySelector("#profile-import-text-bitacoras-btn");
  const refreshBtn = viewRoot.querySelector("#profile-refresh-history-btn");
  const historyScopeBtn = viewRoot.querySelector("#profile-history-scope-btn");
  const historySearchInput = viewRoot.querySelector("#profile-history-search");
  const historyContainer = viewRoot.querySelector("#profile-history-content");
  const allHistoryContainer = viewRoot.querySelector("#profile-all-history-content");
  const routeContainer = viewRoot.querySelector("#profile-route-content");
  const routePreviewContainer = viewRoot.querySelector("#profile-route-preview-content");
  const repertoireContainer = viewRoot.querySelector("#profile-repertoire-content");
  const historyTitle = viewRoot.querySelector("#profile-history-title");
  const processSelect = viewRoot.querySelector("#profile-process-select");
  const gridContainer = viewRoot.querySelector("#profile-grid");
  const processesContainer = viewRoot.querySelector("#profile-processes-manager");
  const internalNotesContainer = viewRoot.querySelector("#profile-internal-notes");

  if (processesContainer) {
    processesContainer.addEventListener("click", async (event) => {
      const addButton = event.target.closest("[data-process-add]");
      if (addButton) {
        await addProfileProcess(student);
        return;
      }

      const removeButton = event.target.closest("[data-process-remove]");
      if (removeButton) {
        await removeProfileProcess(student, removeButton.getAttribute("data-process-remove"));
      }
    });
  }

  if (internalNotesContainer) {
    internalNotesContainer.addEventListener("click", async (event) => {
      if (event.target.closest("[data-internal-notes-save]")) {
        await saveInternalNotes(student);
      }
    });
    // Carga diferida de las observaciones internas privadas.
    loadInternalNotes(student);
  }

  const back = () => {
    if (resumeEditor) {
      currentNavigateTo?.(CONFIG.routes.editor, { ...resumeEditor, replaceHash: true });
    } else {
      goToSearch();
    }
  };
  backBtn?.addEventListener("click", back);
  viewRoot.querySelectorAll("[data-profile-resume-editor]").forEach(button => {
    button.addEventListener("click", back);
  });

  if (openEditorBtn) {
    openEditorBtn.addEventListener("click", () => {
      goToEditor(student, { processKey: currentProfileProcessKey || "" });
    });
  }

  if (importTextBtn) {
    importTextBtn.addEventListener("click", () => {
      openTextBitacorasImportModal(student);
    });
  }

  if (processSelect) {
    processSelect.addEventListener("change", async () => {
      currentProfileProcessKey = toStringSafe(processSelect.value);
      repertoireProcessByStudent.delete(getStudentIdentity(student));
      if (repertoireContainer) {
        const current = getStudentFromState(getState(), getStudentIdentity(student)) || student;
        repertoireContainer.innerHTML = renderStudentRepertoireCard(current, resolveUserAccess(getState()?.auth?.user));
        refreshProfileSaveFeedback();
      }
      await Promise.all([reloadHistory(student), reloadLearningRoute(student)]);
      renderReactiveBlocks(getState(), CONFIG, currentProfileStudentKey);
    });
  }

  if (gridContainer) {
    gridContainer.addEventListener("click", async (event) => {
      const saveFieldButton = event.target.closest("[data-profile-save-field]");
      if (saveFieldButton) {
        await saveProfileField(student, saveFieldButton.getAttribute("data-profile-save-field"));
        return;
      }

      const saveButton = event.target.closest("[data-profile-save-teacher]");
      if (!saveButton) return;
      await saveProfileTeacher(student);
    });

    gridContainer.addEventListener("keydown", async (event) => {
      const input = event.target.closest("[data-profile-field-input]");
      if (!input || event.key !== "Enter") return;
      event.preventDefault();
      await saveProfileField(student, input.getAttribute("data-profile-field-input"));
    });

    gridContainer.addEventListener("change", async (event) => {
      const select = event.target.closest("[data-profile-teacher-select]");
      if (!select) return;
      await saveProfileTeacher(student);
    });
  }

  if (repertoireContainer) {
    repertoireContainer.addEventListener("change", (event) => {
      if (!event.target.matches("[data-repertoire-process]")) return;
      repertoireProcessByStudent.set(getStudentIdentity(student), event.target.value);
      const current = getStudentFromState(getState(), getStudentIdentity(student)) || student;
      repertoireContainer.innerHTML = renderStudentRepertoireCard(current, resolveUserAccess(getState()?.auth?.user));
      refreshProfileSaveFeedback();
      repertoireContainer.querySelector("[data-repertoire-process]")?.focus();
    });
    repertoireContainer.addEventListener("click", async (event) => {
      const addButton = event.target.closest("[data-repertoire-add]");
      if (addButton) {
        await addProfileRepertoireItem(student);
        return;
      }

      const removeButton = event.target.closest("[data-repertoire-remove]");
      if (removeButton) {
        await removeProfileRepertoireItem(
          student,
          removeButton.getAttribute("data-repertoire-remove")
        );
        return;
      }

      const quickStatusButton = event.target.closest("[data-repertoire-quick-status]");
      if (quickStatusButton) {
        await updateProfileRepertoireItem(student, quickStatusButton.getAttribute("data-repertoire-quick-status"), {
          estado: quickStatusButton.getAttribute("data-repertoire-next-status"),
        });
        return;
      }

      const saveButton = event.target.closest("[data-repertoire-save]");
      if (saveButton) {
        await updateProfileRepertoireItem(
          student,
          saveButton.getAttribute("data-repertoire-save")
        );
      }
    });

    repertoireContainer.addEventListener("keydown", async (event) => {
      const input = event.target.closest("[data-repertoire-input]");
      if (!input) return;

      if (event.key === "Enter") {
        event.preventDefault();
        await addProfileRepertoireItem(student);
      }
    });

  }

  if (refreshBtn) {
    refreshBtn.addEventListener("click", async () => {
      await reloadHistory(student);
    });
  }

  if (historyScopeBtn) {
    historyScopeBtn.addEventListener("click", () => {
      showAllProfileHistoryProcesses = !showAllProfileHistoryProcesses;
      historyScopeBtn.textContent = showAllProfileHistoryProcesses
        ? "Solo este proceso"
        : "Ver todos los procesos";
      renderReactiveBlocks(getState(), CONFIG, currentProfileStudentKey);
    });
  }

  if (historySearchInput) {
    historySearchInput.addEventListener("input", () => {
      currentProfileHistorySearchQuery = toStringSafe(historySearchInput.value);
      if (profileHistorySearchDebounceTimer) clearTimeout(profileHistorySearchDebounceTimer);
      profileHistorySearchDebounceTimer = setTimeout(() => {
        renderReactiveBlocks(getState(), CONFIG, currentProfileStudentKey);
        profileHistorySearchDebounceTimer = null;
      }, 120);
    });
  }

  [historyContainer, allHistoryContainer].filter(Boolean).forEach((container) => {
    container.addEventListener("click", async (event) => {
      const actionButton = event.target.closest("[data-history-action]");
      if (!actionButton) return;

      const action = actionButton.dataset.historyAction;

      if (action === "open-editor") {
        goToEditor(student);
        return;
      }

      if (action === "open-full-history") {
        toggleHistoryExpanded(student, actionButton, true);
        return;
      }

      if (action === "open-group-editor") {
        goToEditor(student, { mode: CONFIG.modes.group });
        return;
      }

      if (action === "toggle-full-history") {
        toggleHistoryExpanded(student, actionButton);
        return;
      }

      if (action === "delete-bitacora") {
        const bitacoraId = toStringSafe(
          actionButton.getAttribute("data-bitacora-id")
        );
        await handleDeleteBitacoraFromProfile(student, bitacoraId);
        return;
      }

      if (action === "edit-bitacora") {
        const bitacoraId = toStringSafe(
          actionButton.getAttribute("data-bitacora-id")
        );
        if (bitacoraId) goToEditor(student, { editBitacoraId: bitacoraId });
        return;
      }

      if (action === "assign-process") {
        const bitacoraId = toStringSafe(
          actionButton.getAttribute("data-bitacora-id")
        );
        const card = actionButton.closest("[data-history-card]");
        const processSelect = card?.querySelector(
          "[data-history-process-select]"
        );
        const timeInput = card?.querySelector("[data-history-time-input]");
        const processKey = toStringSafe(processSelect?.value);
        const classTime = normalizeHistoryClassTime(timeInput?.value);

        if (!bitacoraId) return;
        await assignProcessToBitacora(student, bitacoraId, processKey, classTime);
      }
    });
  });

  viewRoot.addEventListener("click", async (event) => {
    const panelButton = event.target.closest("[data-profile-panel-target]");
    if (panelButton) {
      const target = panelButton.getAttribute("data-profile-panel-target");
      if (target === "route-editor" && isActiveMapPianoStudent(student)) {
        setAppError(
          "La ruta de Piano se administra desde Mapa de Experiencias y no se puede editar en Bitácoras."
        );
        return;
      }
      openProfilePanel(target);
      if (target === "route-editor") {
        routeEditorState.set(getStudentIdentity(student), true);
        rerenderRoutePanel(student);
      }
      return;
    }

    if (event.target.closest("[data-profile-panel-close]")) {
      closeProfilePanels();
      return;
    }

    if (event.target.closest("[data-profile-replacement]")) {
      openReplacementPlan(student);
      return;
    }

    const progressReview = event.target.closest("[data-profile-progress-review]");
    if (progressReview) {
      void openProgressReview(getStudentFromState(getState(), currentProfileStudentKey) || student, progressReview);
      return;
    }

    if (event.target.closest("[data-profile-report]")) {
      openAiReportModal(student);
      return;
    }

    const actionButton = event.target.closest("[data-route-action]");
    if (!actionButton) return;

    const action = actionButton.getAttribute("data-route-action");
  if (action === "toggle-full") {
      toggleRouteExpanded(student, actionButton);
      return;
    }

    if (action === "toggle-route-history") {
      toggleRouteHistory(student);
      return;
    }

    if (action === "toggle-route-editor") {
      toggleRouteEditor(student);
      return;
    }

    if (action === "refresh-route") {
      await reloadLearningRoute(student);
    }

    if (action === "save-manual-route") {
      await saveManualLearningRoute(student);
    }
  });

  [routeContainer, routePreviewContainer].filter(Boolean).forEach((container) => {
    container.addEventListener("click", async (event) => {
      const removeObjective = event.target.closest("[data-route-remove-objective], [data-route-reset-objectives]");
      if (removeObjective) {
        const goalId = removeObjective.hasAttribute("data-route-reset-objectives") ? null : removeObjective.getAttribute("data-route-remove-objective");
        await removeAdditionalLearningGoals(student, goalId);
        return;
      }
      const addObjective = event.target.closest("[data-route-add-objective]");
      if (addObjective) {
        const component = addObjective.closest("[data-route-focus-controls]")?.querySelector("[data-route-additional-component]")?.value;
        await addAdditionalLearningGoal(student, component);
        return;
      }
      const undoButton = event.target.closest("[data-route-goal-undo]");
      if (!undoButton) return;

      const goalId = undoButton.getAttribute("data-route-goal-undo");
      if (!goalId) return;

      await changeLearningGoal(student, goalId, false, undoButton);
    });
  });

  [routeContainer, routePreviewContainer].filter(Boolean).forEach((container) => {
    container.addEventListener("change", async (event) => {
      const checkbox = event.target.closest("[data-route-goal-check]");
      if (!checkbox) return;

      const goalId = checkbox.getAttribute("data-route-goal-check");
      if (!goalId || !checkbox.checked) return;

      await changeLearningGoal(student, goalId, true, checkbox);
    });
  });
}

function bindMissingStateEvents() {
  if (!viewRoot) return;

  const backBtn = viewRoot.querySelector("#profile-missing-back-btn");
  if (backBtn) {
    backBtn.addEventListener("click", () => {
      goToSearch();
    });
  }
}

function renderReactiveBlocks(state, config, preferredStudentRef = null) {
  viewRoot?.querySelector("#profile-process-gallery")?.dispatchEvent(new Event("process-history-loaded"));
  const student = getStudentFromState(
    state,
    preferredStudentRef || currentProfileStudentKey
  );

  if (!student || !viewRoot) return;

  const profileDrafts = captureProfileDrafts(viewRoot);

  const summaryContainer = viewRoot.querySelector("#profile-summary-content");
  const historyContainer = viewRoot.querySelector("#profile-history-content");
  const allHistoryContainer = viewRoot.querySelector("#profile-all-history-content");
  const routeContainer = viewRoot.querySelector("#profile-route-content");
  const routePreviewContainer = viewRoot.querySelector("#profile-route-preview-content");
  const repertoireContainer = viewRoot.querySelector("#profile-repertoire-content");
  const historyTitle = viewRoot.querySelector("#profile-history-title");
  const titleNode = viewRoot.querySelector(".profile-card__name");
  const gridNode = viewRoot.querySelector("#profile-grid");
  const statsNode = viewRoot.querySelector("#profile-stats");
  const badgesNode = viewRoot.querySelector("#profile-badges");

  const bitacoras = getBitacorasFromState(student);
  const historyBitacoras = getBitacorasFromState(student, {
    scope: showAllProfileHistoryProcesses ? "all" : "active",
  });

  if (titleNode) {
    titleNode.textContent = getStudentName(student);
  }

  if (badgesNode) {
    badgesNode.innerHTML = renderStudentBadges(student);
  }

  if (gridNode) {
    gridNode.innerHTML = renderProfileGrid(student);
  }

  if (viewRoot.querySelector("#profile-processes-manager")) {
    renderProcessesManagerContainer(student);
  }

  if (summaryContainer) {
    summaryContainer.innerHTML = renderSummary(student, bitacoras);
  }

  if (statsNode) {
    statsNode.innerHTML = renderSummary(student, bitacoras);
  }

  if (routePreviewContainer) {
    routePreviewContainer.innerHTML = renderCurrentRoutePreview(student);
  }

  if (routeContainer) {
    routeContainer.innerHTML = renderLearningRoute(student);
  }

  if (repertoireContainer) {
    repertoireContainer.innerHTML = renderStudentRepertoireCard(
      student,
      resolveUserAccess(state?.auth?.user)
    );
  }

  if (historyTitle) {
    const activeProcess =
      resolveStudentProcess(student, currentProfileProcessKey) ||
      normalizeStudentProcesses(student)[0] ||
      null;
    const activeProcessLabel = toStringSafe(
      activeProcess?.label || activeProcess?.detalle || activeProcess?.arte || "Proceso"
    );
    historyTitle.textContent = `Última bitácora (${activeProcessLabel})`;
  }

  if (historyContainer) {
    historyContainer.innerHTML = renderLastBitacoraPreview(
      student,
      historyBitacoras,
      config,
      Boolean(state?.auth?.isAuthenticated)
    );
  }

  if (allHistoryContainer) {
    allHistoryContainer.innerHTML = renderAllBitacorasPanel(
      student,
      historyBitacoras,
      config,
      Boolean(state?.auth?.isAuthenticated)
    );
  }

  applyProfileFocusLayout(student);
  restoreProfileDrafts(viewRoot, profileDrafts);
  refreshProfileSaveFeedback();
}

function renderStudentBadges(student) {
  return `
    ${
      student.identityResolutionStatus === "pending"
        ? renderBadge("Revisión de identidad pendiente")
        : ""
    }
    ${renderBadge(student.modalidad)}
    ${renderBadge(student.area || student.instrumento || student.programa)}
  `;
}

/**
 * Tono del punto de estado: verde (activo), ambar (en pausa),
 * gris (inactivo) o neutro (desconocido).
 */
function resolveStudentStatusTone(estado = "") {
  const normalized = normalizeText(estado);
  if (!normalized) return "neutral";
  if (normalized.includes("pausa")) return "warning";
  if (normalized.includes("inactivo")) return "muted";
  if (normalized.includes("activo")) return "active";
  return "neutral";
}

function renderStudentStatusDot(student) {
  const estado = getReadableValue(student?.estado, "Sin estado");
  const tone = resolveStudentStatusTone(student?.estado);
  return `<span class="student-summary__status student-summary__status--${tone}" title="${escapeHtml(
    estado
  )}"><span class="student-summary__status-dot" aria-hidden="true"></span><span class="sr-only">${escapeHtml(
    estado
  )}</span></span>`;
}

function renderProfileGrid(student) {
  const shouldShowAddress = isHomeModality(student?.modalidad);

  return `
    ${renderProfileItem("Estado", getReadableValue(student.estado))}
    ${renderProfileItem("Edad", getReadableValue(student.edad || student.age))}
    ${renderProfileItem("Condición", getReadableValue(getStudentCondition(student), "Sin condición registrada"))}
    ${renderProfileItem("Procesos", getReadableValue(getStudentProcessesSummary(student), "Sin procesos registrados"))}
    ${renderProfileItem("Área / instrumento", getReadableValue(student.area || student.instrumento || student.programa))}
    ${renderModalidadProfileItem(student)}
    ${renderTeacherProfileItem(student)}
    ${renderProfileItem("Acudiente", getReadableValue(student.acudiente || student.responsable))}
    ${shouldShowAddress ? renderProfileItem("Dirección", getReadableValue(student.direccion || student.address)) : ""}
    ${renderInteresesProfileItem(student)}
  `;
}

const KNOWN_MODALITIES = ["Presencial", "Virtual", "Hogar", "Domicilio", "Híbrida"];

function canEditProfileFields() {
  const access = resolveUserAccess(getState()?.auth?.user);
  return access.role === CONFIG.roles.admin || access.role === CONFIG.roles.teacher;
}

function renderModalidadProfileItem(student = {}) {
  const current = getReadableValue(student.modalidad, "");
  if (!canEditProfileFields()) {
    return renderProfileItem("Modalidad", getReadableValue(student.modalidad, "Sin modalidad"));
  }

  const datalistId = "profile-modalidad-options";
  return `
    <div class="profile-grid__item profile-grid__item--editable">
      <dt class="profile-grid__label">Modalidad</dt>
      <dd class="profile-grid__value">
        <div class="profile-inline-edit">
          <input
            type="text"
            class="profile-inline-edit__input"
            data-profile-field-input="modalidad"
            list="${datalistId}"
            value="${escapeHtml(toStringSafe(student.modalidad))}"
            placeholder="Sin modalidad"
          />
          <datalist id="${datalistId}">
            ${KNOWN_MODALITIES.map((m) => `<option value="${escapeHtml(m)}"></option>`).join("")}
          </datalist>
          <button type="button" class="btn btn--ghost btn--sm" data-profile-save-field="modalidad">Guardar</button>
        </div>
        <div class="profile-inline-message" data-profile-field-message="modalidad" role="status" aria-live="polite"></div>
      </dd>
    </div>
  `;
}

function renderInteresesProfileItem(student = {}) {
  if (!canEditProfileFields()) {
    return renderProfileItem(
      "Intereses",
      getReadableValue(student.interesesMusicales || student.intereses, "Sin intereses registrados")
    );
  }

  return `
    <div class="profile-grid__item profile-grid__item--editable">
      <dt class="profile-grid__label">Intereses musicales</dt>
      <dd class="profile-grid__value">
        <div class="profile-inline-edit">
          <input
            type="text"
            class="profile-inline-edit__input"
            data-profile-field-input="interesesMusicales"
            value="${escapeHtml(toStringSafe(student.interesesMusicales || student.intereses))}"
            placeholder="Géneros, artistas, metas musicales..."
          />
          <button type="button" class="btn btn--ghost btn--sm" data-profile-save-field="interesesMusicales">Guardar</button>
        </div>
        <div class="profile-inline-message" data-profile-field-message="interesesMusicales" role="status" aria-live="polite"></div>
      </dd>
    </div>
  `;
}

function renderInternalNotesBlock(student = {}) {
  if (!canEditProfileFields()) return "";

  const studentId = getStudentIdentity(student);
  const isCurrent = internalNotesState.loaded && internalNotesState.studentId === studentId;
  const text = isCurrent ? internalNotesState.text : "";
  const legacy = toStringSafe(student.observaciones || student.notes);
  const showLegacy = Boolean(legacy) && normalizeText(legacy) !== normalizeText(text);

  return `
    <header class="internal-notes__header">
      <div>
        <p class="panel-header__eyebrow">Privado</p>
        <h3 class="internal-notes__title">Observaciones internas</h3>
      </div>
      <span class="internal-notes__badge">Solo visible para docentes y administración</span>
    </header>
    ${
      internalNotesState.loading && !isCurrent
        ? `<p class="internal-notes__loading">Cargando observaciones...</p>`
        : `
          <textarea
            class="field__textarea internal-notes__textarea"
            data-internal-notes-input
            rows="5"
            placeholder="Notas internas del equipo (no visibles para estudiantes ni acudientes)..."
          >${escapeHtml(text)}</textarea>
          <div class="internal-notes__actions">
            <button type="button" class="btn btn--secondary btn--sm" data-internal-notes-save>Guardar observaciones</button>
            <span class="profile-inline-message" data-internal-notes-message role="status" aria-live="polite"></span>
          </div>
        `
    }
    ${
      showLegacy
        ? `<div class="internal-notes__legacy">
            <p class="internal-notes__legacy-label">Observación anterior (solo lectura)</p>
            <p class="internal-notes__legacy-text">${escapeHtml(legacy)}</p>
          </div>`
        : ""
    }
  `;
}

function renderInternalNotesContainer(student) {
  const container = viewRoot?.querySelector("#profile-internal-notes");
  if (!container) return;
  container.innerHTML = renderInternalNotesBlock(student);
}

async function loadInternalNotes(student) {
  if (!canEditProfileFields()) return;
  const studentId = getStudentIdentity(student);
  if (!studentId) return;
  if (internalNotesState.loaded && internalNotesState.studentId === studentId) return;
  if (internalNotesState.loading && internalNotesState.studentId === studentId) return;

  internalNotesState = { studentId, text: "", loaded: false, loading: true };
  renderInternalNotesContainer(student);

  try {
    const notes = await getStudentPrivateNotes(studentId);
    internalNotesState = {
      studentId,
      text: toStringSafe(notes.observacionesInternas),
      loaded: true,
      loading: false,
    };
  } catch (error) {
    console.error("No se pudieron cargar las observaciones internas:", error);
    internalNotesState = { studentId, text: "", loaded: true, loading: false };
  }

  renderInternalNotesContainer(student);
}

async function saveInternalNotes(student) {
  if (!canEditProfileFields()) {
    setAppError("No tienes permisos para editar observaciones internas.");
    return;
  }

  const studentId = getStudentIdentity(student);
  const input = viewRoot?.querySelector("[data-internal-notes-input]");
  const button = viewRoot?.querySelector("[data-internal-notes-save]");
  const message = viewRoot?.querySelector("[data-internal-notes-message]");
  if (!studentId) {
    setAppError("No hay estudiante seleccionado.");
    return;
  }

  const text = toStringSafe(input?.value);

  try {
    clearAppError();
    if (button) button.disabled = true;
    clearProfileTeacherMessage(message);

    const updatedBy = toStringSafe(getState()?.auth?.user?.email) || "profile_internal_notes";
    await saveStudentPrivateNotes(studentId, text, { updatedBy });
    internalNotesState = { studentId, text, loaded: true, loading: false };

    showProfileTeacherMessage(
      viewRoot?.querySelector("[data-internal-notes-message]") || message,
      "Observaciones internas guardadas.",
      "success"
    );
  } catch (error) {
    console.error("No se pudieron guardar las observaciones internas:", error);
    showProfileTeacherMessage(message, error?.message || "No se pudo guardar.", "error");
    setAppError(error?.message || "No se pudieron guardar las observaciones internas.");
  } finally {
    if (button) button.disabled = false;
  }
}

function isHomeModality(value = "") {
  const modality = normalizeText(value);
  return modality.includes("hogar") || modality.includes("domicilio");
}

function canManageProcesses() {
  // Las reglas de Firestore solo permiten escribir `students` a administradores,
  // por eso el gestor de areas se limita a admin (un docente recibiria
  // permission-denied al guardar).
  return resolveUserAccess(getState()?.auth?.user).role === CONFIG.roles.admin;
}

function renderProcessesManager(student = {}) {
  if (!canManageProcesses()) return "";

  const processes = normalizeStudentProcesses(student);
  const teacherOptions = getTeacherCatalogOptions("");

  const teacherSelectOptions = (selected = "") => `
    <option value="">Sin docente</option>
    ${teacherOptions
      .map(
        (name) =>
          `<option value="${escapeHtml(name)}" ${
            normalizeText(name) === normalizeText(selected) ? "selected" : ""
          }>${escapeHtml(name)}</option>`
      )
      .join("")}
  `;

  const items = processes
    .map(
      (process) => `
        <li class="processes-manager__item" data-process-item="${escapeHtml(process.processKey)}">
          <div class="processes-manager__item-info">
            <span class="processes-manager__item-label">${escapeHtml(process.label || "Proceso")}</span>
            <span class="processes-manager__item-meta">${escapeHtml(
              getReadableValue(process.docente, "Sin docente")
            )}</span>
          </div>
          <button
            type="button"
            class="btn btn--ghost btn--sm"
            data-process-remove="${escapeHtml(process.processKey)}"
          >Quitar</button>
        </li>
      `
    )
    .join("");

  return `
    <header class="processes-manager__header">
      <div>
        <p class="panel-header__eyebrow">Configuracion</p>
        <h3 class="processes-manager__title">Areas y procesos</h3>
      </div>
    </header>
    <ul class="processes-manager__list">
      ${items || `<li class="processes-manager__empty">Sin procesos registrados.</li>`}
    </ul>
    <div class="processes-manager__form">
      <label class="field field--compact">
        <span class="field__label">Area</span>
        <input type="text" class="field__input" data-process-new="arte" placeholder="Ej: Musica" />
      </label>
      <label class="field field--compact">
        <span class="field__label">Instrumento / detalle</span>
        <input type="text" class="field__input" data-process-new="detalle" placeholder="Ej: Piano" />
      </label>
      <label class="field field--compact">
        <span class="field__label">Docente</span>
        <select class="field__input" data-process-new="docente">
          ${teacherSelectOptions("")}
        </select>
      </label>
      <button type="button" class="btn btn--secondary btn--sm" data-process-add>Agregar area</button>
    </div>
    <div class="profile-inline-message" data-process-message role="status" aria-live="polite"></div>
  `;
}

function renderProcessesManagerContainer(student) {
  const container = viewRoot?.querySelector("#profile-processes-manager");
  if (!container) return;
  container.innerHTML = renderProcessesManager(student);
}

function mergePedagogicalUpdate(student, updated = {}) {
  const canonicalStudentId = getStudentIdentity(student);
  return {
    ...student,
    ...updated,
    id: canonicalStudentId,
    studentId: canonicalStudentId,
    studentKey: canonicalStudentId,
    canonicalStudentId,
    academicRecordId: getStudentAcademicRecordId(student),
    linkedStudentIds: getStudentLinkedIds(student),
  };
}

async function persistStudentProcesses(student, nextProcesses, successMessage) {
  const studentId = getStudentIdentity(student) || getStudentAcademicRecordId(student);
  const message = viewRoot?.querySelector("[data-process-message]");
  if (!studentId) {
    setAppError("No hay estudiante seleccionado.");
    return;
  }

  try {
    clearAppError();
    const updated = await updateStudentProcesses(studentId, nextProcesses, {
      linkedStudentIds: getStudentLinkedIds(student),
    });
    const refreshedProfile = await getStudentProfile(
      getStudentIdentity(student),
      { refresh: true }
    ).catch(() => null);
    const nextStudent = mergePedagogicalUpdate(student, {
      ...(refreshedProfile || {}),
      ...updated,
    });
    updateStudentProfile(nextStudent);
    setSelectedStudent(nextStudent);
    renderReactiveBlocks(getState(), CONFIG, currentProfileStudentKey);
    showProfileTeacherMessage(
      viewRoot?.querySelector("[data-process-message]") || message,
      successMessage,
      "success"
    );
  } catch (error) {
    console.error("No se pudieron guardar las areas:", error);
    showProfileTeacherMessage(message, error?.message || "No se pudo guardar.", "error");
    setAppError(error?.message || "No se pudieron guardar las areas.");
  }
}

async function addProfileProcess(student) {
  if (!canManageProcesses()) {
    setAppError("Solo un administrador puede editar las areas.");
    return;
  }

  // Usa siempre el estudiante mas reciente del estado. El `student` capturado en
  // el listener queda obsoleto tras cada guardado, y usarlo hacia que un nuevo
  // proceso se agregara sobre la lista original, borrando el ultimo agregado.
  const currentStudent =
    getStudentFromState(getState(), currentProfileStudentKey) || student;

  const container = viewRoot?.querySelector("#profile-processes-manager");
  const arteInput = container?.querySelector('[data-process-new="arte"]');
  const detalleInput = container?.querySelector('[data-process-new="detalle"]');
  const docenteInput = container?.querySelector('[data-process-new="docente"]');

  const arte = toStringSafe(arteInput?.value);
  const detalle = toStringSafe(detalleInput?.value);
  const docente = toStringSafe(docenteInput?.value);

  if (!arte && !detalle) {
    showProfileTeacherMessage(
      viewRoot?.querySelector("[data-process-message]"),
      "Indica al menos un area o instrumento.",
      "error"
    );
    return;
  }

  const existing = getPersistedStudentProcesses(currentStudent);
  const nextProcesses = [...existing, { arte, detalle, docente }];

  await persistStudentProcesses(currentStudent, nextProcesses, "Area agregada.");
}

async function removeProfileProcess(student, processKey) {
  if (!canManageProcesses()) {
    setAppError("Solo un administrador puede editar las areas.");
    return;
  }

  const currentStudent =
    getStudentFromState(getState(), currentProfileStudentKey) || student;

  const safeKey = toStringSafe(processKey);
  const nextProcesses = getPersistedStudentProcesses(currentStudent)
    .filter((process) => toStringSafe(process.processKey) !== safeKey);

  await persistStudentProcesses(currentStudent, nextProcesses, "Area eliminada.");
}

function getPersistedStudentProcesses(student = {}) {
  const persisted = (Array.isArray(student?.processes) ? student.processes : [])
    .map((process, index) => {
      if (!process || typeof process !== "object") return null;
      const arte = toStringSafe(process.arte || process.area);
      const detalle = toStringSafe(process.detalle || process.instrumento);
      const docente = firstNonEmpty(
        process.docente,
        process.teacher,
        process.profesor,
        process.docenteNombre
      );
      const label =
        toStringSafe(process.label) ||
        [arte, detalle].filter(Boolean).join(" - ") ||
        `Proceso ${index + 1}`;
      const processKey =
        toStringSafe(process.processKey) ||
        `${slugifyProcessKey(arte || label)}_${slugifyProcessKey(detalle || label)}_${index + 1}`;

      if (!arte && !detalle) return null;
      return { processKey, arte, detalle, docente, label };
    })
    .filter(Boolean);

  if (persisted.length) return persisted;

  return normalizeStudentProcesses(student)
    .filter((process) => process.arte || process.detalle)
    .map((process) => ({
      processKey: toStringSafe(process.processKey),
      arte: toStringSafe(process.arte),
      detalle: toStringSafe(process.detalle),
      docente: firstNonEmpty(process.docente),
      label:
        toStringSafe(process.label) ||
        [process.arte, process.detalle].filter(Boolean).join(" - "),
    }));
}

function renderTeacherProfileItem(student = {}) {
  const currentTeacher = getReadableValue(student.docente || student.teacher, "");
  const teacherOptions = getTeacherCatalogOptions(currentTeacher);
  const access = resolveUserAccess(getState()?.auth?.user);
  const canEditTeacher = access.role === CONFIG.roles.admin;

  if (!canEditTeacher) {
    return renderProfileItem(
      "Docente",
      getReadableValue(currentTeacher, "Sin docente asignado")
    );
  }

  return `
    <div class="profile-grid__item profile-grid__item--editable">
      <dt class="profile-grid__label">Docente</dt>
      <dd class="profile-grid__value">
        <div class="profile-inline-edit">
          <select
            class="profile-inline-edit__input"
            data-profile-teacher-select
          >
            <option value="">Sin docente asignado</option>
            ${teacherOptions
              .map(
                (teacherName) => `
                  <option value="${escapeHtml(teacherName)}" ${
                    normalizeText(teacherName) === normalizeText(currentTeacher)
                      ? "selected"
                      : ""
                  }>
                    ${escapeHtml(teacherName)}
                  </option>
                `
              )
              .join("")}
          </select>
          <button
            type="button"
            class="btn btn--ghost btn--sm"
            data-profile-save-teacher
          >
            Guardar
          </button>
        </div>
        <div
          class="profile-inline-message"
          data-profile-teacher-message
          role="status"
          aria-live="polite"
        ></div>
      </dd>
    </div>
  `;
}

function getTeacherCatalogOptions(currentTeacher = "") {
  const teachers = Array.isArray(cachedCatalogs?.docentes)
    ? cachedCatalogs.docentes
    : [];
  const values = [
    currentTeacher,
    ...teachers.map((teacher) =>
      firstNonEmpty(teacher?.nombre, teacher?.alias, teacher?.name)
    ),
  ];
  const seen = new Set();

  return values
    .map((value) => toStringSafe(value))
    .filter(Boolean)
    .filter((value) => {
      const key = normalizeText(value);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

async function saveProfileTeacher(student) {
  const access = resolveUserAccess(getState()?.auth?.user);
  if (access.role !== CONFIG.roles.admin) {
    setAppError("Solo un administrador puede modificar el docente asignado.");
    return;
  }

  const input = viewRoot?.querySelector("[data-profile-teacher-select]");
  const button = viewRoot?.querySelector("[data-profile-save-teacher]");
  const message = viewRoot?.querySelector("[data-profile-teacher-message]");
  const studentId = getStudentAcademicRecordId(student);
  const docente = toStringSafe(input?.value);

  if (!studentId) {
    setAppError("No hay estudiante seleccionado para asignar docente.");
    return;
  }

  try {
    clearAppError();
    if (button) button.disabled = true;
    clearProfileTeacherMessage(message);

    const updated = await updateStudentTeacher(studentId, docente);
    updateStudentProfile(mergePedagogicalUpdate(student, {
      ...updated,
      docente,
      teacher: docente,
    }));
    showProfileTeacherMessage(
      viewRoot?.querySelector("[data-profile-teacher-message]") || message,
      "Docente guardado correctamente.",
      "success"
    );
  } catch (error) {
    console.error("No se pudo asignar docente:", error);
    showProfileTeacherMessage(
      message,
      error?.message || "No se pudo guardar el docente.",
      "error"
    );
    setAppError(error?.message || "No se pudo guardar el docente.");
  } finally {
    if (button) button.disabled = false;
  }
}

async function saveProfileField(student, field) {
  if (!canEditProfileFields()) {
    setAppError("No tienes permisos para editar este campo.");
    return;
  }

  const safeField = toStringSafe(field);
  const input = viewRoot?.querySelector(`[data-profile-field-input="${safeField}"]`);
  const button = viewRoot?.querySelector(`[data-profile-save-field="${safeField}"]`);
  const message = viewRoot?.querySelector(`[data-profile-field-message="${safeField}"]`);
  const studentId = getStudentAcademicRecordId(student);
  const value = toStringSafe(input?.value);

  if (!studentId) {
    setAppError("No hay estudiante seleccionado.");
    return;
  }

  try {
    clearAppError();
    if (button) button.disabled = true;
    clearProfileTeacherMessage(message);

    const updatedBy = toStringSafe(getState()?.auth?.user?.email) || "profile_fields";
    const updated = await updateStudentProfileFields(
      studentId,
      { [safeField]: value },
      { updatedBy }
    );

    // Confirmar con una lectura nueva evita mostrar un éxito local si una
    // sincronización de identidad acabara de reemplazar el dato en Firestore.
    const refreshedProfile = await getStudentProfile(getStudentIdentity(student), {
      refresh: true,
    });
    const persistedValue = toStringSafe(
      safeField === "interesesMusicales"
        ? refreshedProfile?.interesesMusicales || refreshedProfile?.intereses
        : refreshedProfile?.modalidad || refreshedProfile?.modality
    );
    if (persistedValue !== value) {
      throw new Error("Firebase no confirmó el valor guardado. Inténtalo de nuevo.");
    }

    const nextStudent = mergePedagogicalUpdate(student, {
      ...updated,
      ...(refreshedProfile || {}),
    });
    updateStudentProfile(nextStudent);
    setSelectedStudent(nextStudent);
    showProfileTeacherMessage(
      viewRoot?.querySelector(`[data-profile-field-message="${safeField}"]`) || message,
      "Cambios guardados.",
      "success"
    );
  } catch (error) {
    console.error("No se pudo guardar el campo del perfil:", error);
    showProfileTeacherMessage(message, error?.message || "No se pudo guardar.", "error");
    setAppError(error?.message || "No se pudo guardar el campo.");
  } finally {
    if (button) button.disabled = false;
  }
}

function showProfileTeacherMessage(target, text = "", type = "success") {
  if (!target) return;

  target.textContent = text;
  target.dataset.type = type;
  target.classList.add("is-visible");
}

function clearProfileTeacherMessage(target) {
  if (!target) return;

  target.textContent = "";
  target.removeAttribute("data-type");
  target.classList.remove("is-visible");
}

function renderLastBitacoraPreview(student, bitacoras = [], config, isAuthenticated = true) {
  if (!isAuthenticated) {
    return renderHistoryPreview(student, [], config, false);
  }

  const latest = sortBitacorasByDate(bitacoras)[0] || null;
  if (!latest) {
    return renderHistoryPreview(student, [], config, true);
  }

  const processOptions = normalizeStudentProcesses(student);

  return `
    <div class="profile-latest-card">
      <div class="teaching-history-list">
        ${renderTeachingHistoryCard(latest, student, processOptions)}
      </div>
      <div class="profile-panel-actions">
        <button type="button" class="btn btn--ghost btn--sm" data-profile-panel-target="bitacoras">
          Ver todas las bitácoras
        </button>
        <button type="button" class="btn btn--primary btn--sm" data-history-action="open-editor">
          Nueva bitácora
        </button>
      </div>
    </div>
  `;
}

function renderCurrentRoutePreview(student) {
  const access = resolveUserAccess(getState()?.auth?.user);
  const studentId = getStudentIdentity(student);
  const route = buildDefaultRouteState(student, getStudentRoute(studentId));
  if (isMapManagedRoute(route)) {
    return renderMapPianoRoutePreview(route, access);
  }
  const preset = resolveRoutePreset(student, route);
  const components = getRouteComponentsForPreset(preset);

  return `
    <div class="profile-route-summary">
      ${renderCurrentRouteGoals(route, preset, components, {
        canUpdateRouteProgress: access.canUpdateRouteProgress,
      })}
      <div class="profile-panel-actions">
        <button type="button" class="btn btn--ghost btn--sm" data-profile-panel-target="route">
          Ver ruta completa
        </button>
        ${
          access.canEditRouteStructure
            ? `<button type="button" class="btn btn--primary btn--sm" data-profile-panel-target="route-editor">
                Editar ruta
              </button>`
            : ""
        }
      </div>
    </div>
  `;
}

let additionalObjectiveSaving = false;

async function addAdditionalLearningGoal(student, componentId) {
  if (additionalObjectiveSaving) return;
  const access = resolveUserAccess(getState()?.auth?.user);
  if (!access.canUpdateRouteProgress) return;
  const studentId = getStudentIdentity(student);
  const currentRoute = buildDefaultRouteState(student, getStudentRoute(studentId));
  if (!isMapManagedRoute(currentRoute) || currentRoute.progressIdentityReady !== true) {
    setAppError("Recarga la ruta y confirma la identidad antes de agregar objetivos.");
    return;
  }
  const next = getMapPianoProgress(currentRoute).components.find(component => component.id === componentId)?.nextAdditionalGoalId;
  if (!next) return;
  const identity = getMapPianoProgressIdentity(student);
  if (!identity.ok) { setAppError(identity.message); return; }
  const processKey = currentProfileProcessKey;
  clearAppError();
  additionalObjectiveSaving = true;
  viewRoot?.querySelectorAll("[data-route-add-objective]").forEach(button => {
    button.disabled = true;
    button.textContent = "Guardando objetivo…";
  });
  try {
    const saved = await addMapRouteObjective(identity.studentId, currentRoute, next, getRouteSaveOptions(student));
    if (currentProfileProcessKey !== processKey || currentProfileStudentKey !== studentId) return;
    const nextRoute = buildDefaultRouteState(student, { ...currentRoute, ...saved });
    setStudentRoute(studentId, nextRoute);
    setStudentGoals(studentId, buildStudentGoalsFromRoute(nextRoute, student));
    showSuccess("Objetivo adicional guardado para este estudiante.");
  } catch (error) {
    setAppError(error?.message || "No se pudo guardar el objetivo adicional. Tus logros se conservan.");
  } finally {
    additionalObjectiveSaving = false;
    viewRoot?.querySelectorAll("[data-route-add-objective]").forEach(button => {
      button.disabled = false;
      button.textContent = "+ Agregar objetivo";
    });
  }
}

async function removeAdditionalLearningGoals(student, goalId = null) {
  if (additionalObjectiveSaving) return;
  const access = resolveUserAccess(getState()?.auth?.user);
  if (!access.canUpdateRouteProgress) return;
  const studentId = getStudentIdentity(student);
  const currentRoute = buildDefaultRouteState(student, getStudentRoute(studentId));
  if (!isMapManagedRoute(currentRoute) || currentRoute.progressIdentityReady !== true) {
    setAppError("Recarga la ruta y confirma la identidad antes de retirar objetivos.");
    return;
  }
  const identity = getMapPianoProgressIdentity(student);
  if (!identity.ok) { setAppError(identity.message); return; }
  const processKey = currentProfileProcessKey;
  clearAppError();
  additionalObjectiveSaving = true;
  const selector = "[data-route-add-objective], [data-route-remove-objective], [data-route-reset-objectives]";
  viewRoot?.querySelectorAll(selector).forEach(button => { button.disabled = true; });
  try {
    const saved = await removeMapRouteObjectives(identity.studentId, currentRoute, goalId, getRouteSaveOptions(student));
    if (currentProfileProcessKey !== processKey || currentProfileStudentKey !== studentId) return;
    const nextRoute = buildDefaultRouteState(student, { ...currentRoute, ...saved });
    setStudentRoute(studentId, nextRoute);
    setStudentGoals(studentId, buildStudentGoalsFromRoute(nextRoute, student));
    showSuccess(goalId === null ? "Volviste a los objetivos base. Tus logros se conservan." : "Objetivo adicional retirado. Tus logros se conservan.");
  } catch (error) {
    setAppError(error?.message || "No se pudo retirar el objetivo adicional. Tus logros se conservan.");
  } finally {
    additionalObjectiveSaving = false;
    viewRoot?.querySelectorAll(selector).forEach(button => { button.disabled = false; });
  }
}

function getMapPianoCurrentExperience(route = {}) {
  if (route?.currentExperienceData && typeof route.currentExperienceData === "object") {
    return route.currentExperienceData;
  }
  return (Array.isArray(route?.experiences) ? route.experiences : []).find(
    (experience) =>
      toStringSafe(experience?.id) === toStringSafe(route?.currentExperienceId)
  ) || null;
}

function getMapPianoProgress(route = {}) {
  return deriveMapGoalFocus(route, route?.completedGoalIds || []);
}

function renderMapPianoUnavailable(route = {}, { compact = false } = {}) {
  if (getState()?.profile?.loading) {
    return '<div class="route-history-card route-history-card--wide" role="status"><p class="route-history-card__title">Cargando objetivos…</p><p class="route-overview__text">Puedes consultar el perfil mientras se actualiza la ruta.</p></div>';
  }
  const routeLabel = toStringSafe(route?.routeName)
    .replace(/^Ruta de\s+/i, "") || "Mapa de Experiencias";
  return `
    <div class="route-history-card route-history-card--wide">
      <p class="route-history-card__title">Ruta de ${escapeHtml(routeLabel)} no disponible</p>
      <p class="route-overview__text">
        ${escapeHtml(
          route?.mapErrorMessage ||
            "No fue posible cargar la publicación oficial de Mapa de Experiencias."
        )}
      </p>
      <p class="route-overview__text">
        No se mostrará una ruta anterior ni se guardará avance mientras la fuente oficial no esté disponible.
      </p>
      <button type="button" class="btn btn--ghost btn--sm" data-route-action="refresh-route">
        Reintentar carga
      </button>
      ${
        compact
          ? `<button type="button" class="btn btn--ghost btn--sm" data-profile-panel-target="route">Ver detalle</button>`
          : ""
      }
    </div>
  `;
}

function renderMapPianoIdentityNotice(route = {}) {
  if (route?.progressIdentityReady === true) return "";
  return `
    <article class="route-history-card route-history-card--wide">
      <p class="route-history-card__title">Avance protegido</p>
      <p class="route-overview__text">
        ${escapeHtml(
          route?.progressIdentityMessage ||
            "No se puede guardar progreso hasta confirmar el ID canónico del estudiante."
        )}
      </p>
    </article>
  `;
}

function renderMapPianoGoalControl(goal = {}, route = {}, canUpdate = false) {
  const completedIds = new Set(route?.completedGoalIds || []);
  const activeIds = new Set(route?.activeGoalIds || []);
  const completed = completedIds.has(goal.id);
  const active = activeIds.has(goal.id);
  const description = firstNonEmpty(goal.description, goal.achievement);
  const descriptionControl = description ? `
    <details class="route-goal-description">
      <summary><span class="route-goal-description__show">Ver descripción</span><span class="route-goal-description__hide">Ocultar descripción</span></summary>
      <p class="route-goal-check__text">${escapeHtml(description)}</p>
    </details>` : "";

  if (completed) {
    return `
      <span class="route-achievement-chip">
        <span>✓ ${escapeHtml(goal.title)}</span>
        ${
          canUpdate
            ? `<button
                type="button"
                class="route-achievement-chip__undo"
                data-route-goal-undo="${escapeHtml(goal.id)}"
                aria-label="Quitar meta lograda: ${escapeHtml(goal.title)}"
                title="Quitar logro"
              >×</button>`
            : ""
        }
      </span>
    `;
  }

  if (active) {
    return `
      <div class="route-goal-check route-goal-check--collapsible">
      <label class="route-goal-check__selection">
        <input
          type="checkbox"
          data-route-goal-check="${escapeHtml(goal.id)}"
          ${!canUpdate ? "disabled" : ""}
        />
        <span class="route-goal-check__body">
          <span class="route-goal-check__title">${escapeHtml(goal.title)}</span>
          <span class="route-goal-check__meta">${escapeHtml(
            [goal.componentLabel, goal.category, goal.experienceLabel || (goal.experience ? `Experiencia ${goal.experience}` : "")].filter(Boolean).join(" · ") ||
              "Meta de la experiencia"
          )}</span>
        </span>
      </label>
      ${descriptionControl}
      </div>
    `;
  }

  return `
    <div class="route-focus-item">
      <span class="route-focus-item__component">Meta de una experiencia posterior</span>
      <strong class="route-focus-item__title">${escapeHtml(goal.title)}</strong>
      ${descriptionControl}
    </div>
  `;
}

function renderWeeklyReview(route = {}, goals = route.customGoals || []) {
  const review = getWeeklyReview({
    studentId: route.weeklyReviewStudentId || route.studentId,
    routeKey: [route.routeTemplateId || route.presetId, route.processKey || "", route.progressEpoch || ""].join(":"),
    goals,
    completedGoalIds: route.completedGoalIds || [],
  });
  if (!review) return "";
  const goal = review.goal;
  return `<aside class="route-history-card route-history-card--wide" aria-label="Repaso de esta semana">
    <p class="route-history-card__title">🔄 Repaso de esta semana</p>
    <p class="route-focus-item__title">${escapeHtml(goal.title)}</p>
    <p class="route-overview__text">${escapeHtml(firstNonEmpty(goal.achievement, goal.description, "Vuelve a practicar este objetivo que ya lograste."))}</p>
    <p class="route-log-item__meta">${escapeHtml([goal.componentLabel, goal.category].filter(Boolean).join(" · "))}</p>
    <p class="route-overview__text">Un objetivo que ya lograste para mantenerlo fresco. El repaso se conserva durante la semana y no cambia tu avance.</p>
  </aside>`;
}

function renderMapComponentGoals(route = {}, canUpdate = false) {
  const progress = getMapPianoProgress(route);
  const goals = (route.experiences || []).flatMap((experience) => experience.skills || []);
  return `
    <p class="route-overview__text">Técnica, teoría y repertorio avanzan por separado. Cada experiencia se completa al lograr todos sus objetivos. La base es un objetivo pendiente por componente; puedes agregar más para este estudiante.</p>
    ${canUpdate && progress.components.some(component => component.nextAdditionalGoalId) ? `
      <div class="route-focus-controls" data-route-focus-controls>
        <label>Componente del objetivo adicional
          <select data-route-additional-component aria-label="Componente del objetivo adicional">
            ${progress.components.filter(component => component.nextAdditionalGoalId).map(component => {
              const next = goals.find(goal => goal.id === component.nextAdditionalGoalId);
              return `<option value="${escapeHtml(component.id)}">${escapeHtml(component.label)} · ${escapeHtml(next?.title || "Siguiente objetivo")}</option>`;
            }).join("")}
          </select>
        </label>
        <button type="button" class="btn btn--ghost btn--sm" data-route-add-objective>+ Agregar objetivo</button>
        <p class="route-overview__text">Se guarda solo para este estudiante y permanece hasta lograrlo. No cambia sus logros.</p>
      </div>` : ""}
    ${canUpdate && progress.components.some(component => component.additionalGoalIds?.length) ? '<button type="button" class="btn btn--ghost btn--sm" data-route-reset-objectives>Volver a los 3 objetivos base</button>' : ''}
    <div class="route-history-grid">
      ${progress.components.map((component) => {
        const active = new Set(component.activeGoalIds);
        return `<article class="route-history-card">
          <p class="route-history-card__title">${escapeHtml(component.label)} · ${escapeHtml(component.isComplete ? "Completado" : `Experiencia ${component.currentExperienceOrder}`)}</p>
          <p class="route-overview__text">${component.completed}/${component.total} objetivos logrados</p>
          <div class="route-section-list">
            ${goals.filter((goal) => active.has(goal.id)).sort(compareRouteGoals).map((goal) => `${component.additionalGoalIds?.includes(goal.id) ? `<p class="route-overview__kicker">Objetivo adicional</p>${canUpdate ? `<button type="button" class="btn btn--ghost btn--sm" data-route-remove-objective="${escapeHtml(goal.id)}" aria-label="Quitar objetivo adicional: ${escapeHtml(goal.title)}">Quitar</button>` : ''}` : ''}${renderMapPianoGoalControl(goal, { ...route, activeGoalIds: progress.activeGoalIds }, canUpdate)}`).join("")}
          </div>
        </article>`;
      }).join("")}
    </div>`;
}

function renderMapPianoRoutePreview(route = {}, access = {}) {
  if (route?.mapUnavailable === true) {
    return renderMapPianoUnavailable(route, { compact: true });
  }

  const progress = getMapPianoProgress(route);
  const currentExperience = getMapPianoCurrentExperience(route);
  const canUpdate = Boolean(
    access?.canUpdateRouteProgress && route?.progressIdentityReady === true
  );

  return `
    <div class="profile-route-summary">
      ${renderMapPianoIdentityNotice(route)}
      ${renderWeeklyReview(route)}
      <section class="route-current">
        <header class="route-current__header">
          <div>
            <p class="route-overview__kicker">${escapeHtml(route.routeName || "Ruta de Piano")}</p>
            <h3 class="route-current__title">${escapeHtml(
              progress.isComplete
                ? "Ruta completada"
                : firstNonEmpty(
                    currentExperience?.label,
                    currentExperience?.name,
                    route.stage,
                    "Experiencia actual"
                  )
            )}</h3>
            ${
              currentExperience?.name &&
              currentExperience.name !== currentExperience.label
                ? `<p class="route-overview__text">${escapeHtml(currentExperience.name)}</p>`
                : ""
            }
          </div>
          <span class="route-current__stage">${escapeHtml(
            `${progress.completedExperienceCount}/${progress.totalExperiences} experiencias · ${progress.completedGoals}/${progress.totalGoals} metas`
          )}</span>
        </header>

        ${
          currentExperience
            ? `
              <div class="route-history-grid">
                <article class="route-history-card">
                  <p class="route-history-card__title">Objetivo</p>
                  <p class="route-overview__text">${escapeHtml(
                    firstNonEmpty(
                      currentExperience.objective,
                      currentExperience.description,
                      "Sin objetivo publicado."
                    )
                  )}</p>
                </article>
                <article class="route-history-card">
                  <p class="route-history-card__title">Evidencia esperada</p>
                  <p class="route-overview__text">${escapeHtml(
                    currentExperience.evidence || "Sin evidencia publicada."
                  )}</p>
                </article>
                ${
                  currentExperience?.personalRepertoire?.title ||
                  currentExperience?.personalRepertoire?.focus ||
                  currentExperience?.personalRepertoire?.evidence
                    ? `<article class="route-history-card">
                        <p class="route-history-card__title">Repertorio personal</p>
                        ${currentExperience.personalRepertoire.title ? `<p class="route-focus-item__title">${escapeHtml(currentExperience.personalRepertoire.title)}</p>` : ""}
                        ${currentExperience.personalRepertoire.focus ? `<p class="route-overview__text"><strong>Foco:</strong> ${escapeHtml(currentExperience.personalRepertoire.focus)}</p>` : ""}
                        ${currentExperience.personalRepertoire.evidence ? `<p class="route-overview__text"><strong>Evidencia:</strong> ${escapeHtml(currentExperience.personalRepertoire.evidence)}</p>` : ""}
                      </article>`
                    : ""
                }
              </div>
              ${renderMapComponentGoals(route, canUpdate)}
            `
            : `<p class="route-component-card__done">Todas las experiencias y metas de ${escapeHtml(route.routeName || "esta ruta")} están completadas.</p>`
        }
      </section>
      <div class="profile-panel-actions">
        <button type="button" class="btn btn--ghost btn--sm" data-profile-panel-target="route">
          Ver las ${escapeHtml(
            String(Array.isArray(route?.experiences) ? route.experiences.length : 0)
          )} experiencias
        </button>
        <button type="button" class="btn btn--ghost btn--sm" data-route-action="refresh-route">
          Actualizar desde Mapa
        </button>
      </div>
    </div>
  `;
}

async function openProgressReview(student, trigger) {
  if (!isAdminUser(getState()?.auth?.user) || document.querySelector("[data-progress-review]")) return;
  const studentId = getStudentIdentity(student);
  const processKey = currentProfileProcessKey;
  const isCurrent = () => viewRoot && currentProfileStudentKey === studentId &&
    currentProfileProcessKey === processKey && isAdminUser(getState()?.auth?.user);
  const storedRoute = getStudentRoute(studentId);
  const routeSnapshot = JSON.stringify(storedRoute);
  const route = buildDefaultRouteState(student, storedRoute);
  const preset = resolveRoutePreset(student, route);
  const goals = (preset?.goals || []).filter(goal => !route.completedGoalIds?.includes(goal.id));
  if (!storedRoute?.processKey || route.mapUnavailable || (isMapManagedRoute(route) && !route.progressIdentityReady)) {
    setAppError("Espera a que cargue la ruta y confirma la identidad del estudiante antes del análisis.");
    return;
  }
  if (!goals.length) {
    setAppError("La ruta seleccionada no tiene objetivos pendientes.");
    return;
  }

  const dialog = document.createElement("dialog");
  dialog.className = "text-bitacoras-modal progress-review-modal";
  dialog.setAttribute("data-progress-review", "");
  dialog.setAttribute("aria-labelledby", "progress-review-title");
  dialog.innerHTML = `
    <header class="text-bitacoras-modal__header">
      <div>
        <h2 id="progress-review-title">Analizar avance con IA</h2>
        <p>${escapeHtml(getStudentName(student))} · ${escapeHtml(getActiveProcessContext(student)?.label || route.routeName || preset.routeName)}</p>
      </div>
      <button type="button" class="btn btn--ghost" data-close>Cerrar</button>
    </header>
    <p role="status" aria-live="polite" data-status>Consultando el historial de este proceso…</p>
    <div data-results></div>
    <button type="button" class="btn btn--primary" data-apply hidden disabled>Marcar objetivos seleccionados</button>`;
  document.body.appendChild(dialog);
  const close = dialog.querySelector("[data-close]");
  const status = dialog.querySelector("[data-status]");
  const results = dialog.querySelector("[data-results]");
  const apply = dialog.querySelector("[data-apply]");
  let saving = false;
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (trigger.isConnected) trigger.focus();
  });
  dialog.addEventListener("cancel", (event) => { if (saving) event.preventDefault(); });
  close.onclick = () => dialog.close();
  dialog.showModal();

  try {
    const linkedIds = getStudentLinkedIds(student);
    const process = getActiveProcessContext(student);
    const items = normalizeBitacorasResponse(await getBitacorasByStudentIds(linkedIds, { fromServer: true }));
    const sources = sortBitacorasByDate(items).filter(item => bitacoraMatchesProfileActiveProcess(item, {
      studentIds: linkedIds,
      processKey,
      processDetails: [process?.detalle, process?.label, process?.arte].map(normalizeText).filter(Boolean),
      normalize: normalizeText,
    })).map(item => ({
      date: formatDisplayDate(item.fechaClase || item.createdAt) || "Fecha sin registrar",
      title: toStringSafe(item.titulo),
      text: buildProgressEvidence(item, student),
    })).filter(source => source.text);
    if (!dialog.open || !isCurrent()) return;
    if (!sources.length) {
      status.textContent = "Este proceso todavía no tiene bitácoras con contenido para analizar.";
      return;
    }
    status.textContent = `Analizando ${sources.length} bitácoras del proceso…`;
    const result = await callFunction("reviewStudentProgress", {
      goals: goals.map(goal => [goal.title, goal.description, goal.achievement, goal.component, `Experiencia ${goal.experience}`].filter(Boolean).join(" · ")),
      focus: goals.flatMap((goal, index) => (route.activeGoalIds?.length
        ? route.activeGoalIds.includes(goal.id)
        : goal.experience === route.currentExperience) ? [index] : []).slice(0, 12),
      sources: sources.map(source => `${source.date}\n${source.text}`),
    }, { timeout: 175000 });
    if (!dialog.open || !isCurrent()) return;

    const suggestions = (result.suggestions || []).filter(item => goals[item.goal] && sources[item.source]);
    const pending = (result.pending || []).filter(item => goals[item.goal]);
    const labels = {
      sin_registro: "Sin registro en el historial",
      una_clase: "Documentado en una sola clase",
      en_practica: "En práctica",
      parcial: "Logro parcial",
    };
    const renderEvidence = ({ source, quote }) => {
      const record = sources[source];
      return record ? `<blockquote>${escapeHtml(quote)} <cite>· ${escapeHtml(record.date)} · ${escapeHtml(record.title)}</cite></blockquote>` : "";
    };
    status.textContent = `Se analizaron ${sources.length} bitácoras del proceso. ${suggestions.length
      ? "Revisa las citas y elige qué objetivos marcar."
      : "El historial no acredita objetivos pendientes como logrados."}`;
    results.innerHTML = `
      <p><strong>Experiencia registrada</strong> · ${escapeHtml(route.stage)}</p>
      ${result.overview ? `<h3>Qué se ha trabajado</h3><p>${escapeHtml(result.overview)}</p>` : ""}
      ${pending.length ? `<h3>Por qué siguen pendientes</h3>
        ${pending.map(item => `<article class="route-history-card">
          <strong>${escapeHtml(goals[item.goal].title)}</strong>
          <p>${escapeHtml(labels[item.status] || "Pendiente de verificar")}</p>
          <p>${escapeHtml(item.reason)}</p>
          ${(item.evidence || []).map(renderEvidence).join("")}
        </article>`).join("")}` : ""}
      ${suggestions.length ? `<h3>Objetivos sugeridos como logrados</h3>
        <p><strong>Experiencia con toda la propuesta</strong> · <span data-projection></span></p>
        <p><strong>Experiencia con tu selección</strong> · <span data-selection></span></p>
        ${suggestions.map((item, index) => {
          const goal = goals[item.goal];
          return `<article class="route-history-card">
            <label><input type="checkbox" data-review-goal="${index}"> <strong>${escapeHtml(goal.title)}</strong></label>
            <p>Experiencia ${escapeHtml(String(goal.experience))}</p>
            ${item.assessment === "equivalente" ? "<p><strong>Evidencia equivalente</strong> · La habilidad se observó en otra actividad.</p>" : ""}
            ${renderEvidence(item)}
            <p>${escapeHtml(item.reason)}</p>
          </article>`;
        }).join("")}` : ""}`;
    if (!suggestions.length) return;
    const checks = [...results.querySelectorAll("[data-review-goal]")];
    const goalFor = input => goals[suggestions[Number(input.dataset.reviewGoal)].goal];
    const project = selection => buildDefaultRouteState(student, {
      ...route,
      completedGoalIds: [...new Set([...(route.completedGoalIds || []), ...selection.map(input => goalFor(input).id)])],
    }).stage;
    results.querySelector("[data-projection]").textContent = project(checks);
    const refreshSelection = () => {
      const selection = checks.filter(input => input.checked);
      results.querySelector("[data-selection]").textContent = project(selection);
      apply.disabled = !selection.length;
    };
    results.addEventListener("change", refreshSelection);
    refreshSelection();
    apply.hidden = false;

    apply.onclick = async () => {
      const context = `${studentId}:${processKey}`;
      if (!isCurrent() || JSON.stringify(getStudentRoute(studentId)) !== routeSnapshot || pendingGoalChanges.has(context)) {
        status.textContent = "La ruta cambió. Cierra el análisis y vuelve a generarlo con el avance actualizado.";
        apply.disabled = true;
        return;
      }
      const selection = checks.filter(input => input.checked);
      pendingGoalChanges.add(context);
      saving = true;
      apply.disabled = close.disabled = true;
      checks.forEach(input => { input.disabled = true; });
      status.textContent = "Guardando objetivos seleccionados…";
      let updated = route;
      let savedCount = 0;
      try {
        for (const input of selection) {
          if (!isCurrent()) throw new Error("Cambió el proceso activo.");
          const goal = goalFor(input);
          const entry = {
            goalId: goal.id, title: goal.title, component: goal.component,
            experience: goal.experience, completedAt: new Date().toISOString(),
          };
          updated = await persistLearningRouteProgress(student, updated, { goalId: goal.id, completed: true, entry });
          savedCount += 1;
        }
        status.textContent = `Objetivos guardados: ${savedCount}. Experiencia actual: ${updated.stage}.`;
      } catch (error) {
        status.textContent = `Se guardaron ${savedCount} de ${selection.length} objetivos. ${error.message || "Vuelve a abrir el análisis para continuar."}`;
      } finally {
        if (savedCount && isCurrent()) {
          routeLoadVersion += 1;
          setStudentRoute(studentId, updated);
          setStudentGoals(studentId, buildStudentGoalsFromRoute(updated, student));
        }
        pendingGoalChanges.delete(context);
        saving = false;
        close.disabled = false;
        apply.hidden = true;
      }
    };
  } catch (error) {
    status.textContent = error.message || "No se pudo analizar el historial. Intenta de nuevo.";
  }
}

function buildProgressEvidence(item, student) {
  const content = toStringSafe(item.contenido || item.content);
  const grouped = isGroupBitacora(item);
  const aliases = getStudentLinkedIds(student);
  const override = getCurrentStudentOverride(item, student) ||
    aliases.map(id => item.studentOverrides?.[id]).find(Boolean);
  const individual = [
    override?.tareas,
    ...["componenteCorporal", "componenteTecnico", "componenteTeorico", "componenteObras"]
      .flatMap(key => normalizeTags(override?.[key])),
  ].filter(Boolean).join("\n");
  if (!content && !individual) return "";
  return [
    grouped ? "Registro grupal (contexto compartido)" : "Registro individual",
    content,
    individual ? `Anotaciones específicas del estudiante\n${individual}` : "",
  ].filter(Boolean).join("\n").replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/g, "[correo omitido]")
    .replace(/(?:\d[ .()+-]*){9,}/g, "[número omitido]");
}


function renderQuickActions(access = {}, student = {}) {
  const mapManagedPiano = isActiveMapPianoStudent(student);
  return `
    <div class="profile-actions-grid">
      <button type="button" class="btn btn--ghost" data-profile-panel-target="student-info">
        Ver información del estudiante
      </button>
      ${
        access.role === CONFIG.roles.admin
          ? `<button type="button" class="btn btn--ghost" data-profile-report>
              Informe con IA (PDF)
            </button>
            <button type="button" class="btn btn--primary" data-profile-progress-review>Analizar avance con IA</button>`
          : ""
      }
      ${access.canEditBitacoras
        ? '<button type="button" class="btn btn--ghost" data-profile-replacement>Preparar clase de reemplazo</button>'
        : ""}
      <button type="button" class="btn btn--ghost" data-profile-panel-target="bitacoras">
        Ver todas las bitácoras
      </button>
      <button type="button" class="btn btn--ghost" data-profile-panel-target="route">
        Ver ruta completa
      </button>
      ${
        access.canEditRouteStructure && !mapManagedPiano
          ? `<button type="button" class="btn btn--primary" data-profile-panel-target="route-editor">
              Editar ruta
            </button>`
          : ""
      }
    </div>
  `;
}

// --- Informe para IA -------------------------------------------------------
// Compila toda la información visible del estudiante (perfil, repertorio,
// ruta y bitácoras) en un .md pensado para pegarse en cualquier IA.
// Excluye deliberadamente datos privados: observaciones internas, notas
// legadas, acudiente, dirección y documento.

function buildAiReportSection(title, lines = []) {
  const safeLines = lines.filter(Boolean);
  if (!safeLines.length) return "";
  return `## ${title}\n\n${safeLines.join("\n")}\n`;
}

function formatAiReportList(label, items = []) {
  const safeItems = normalizeTags(items);
  if (!safeItems.length) return "";
  return `- **${label}:** ${safeItems.join("; ")}`;
}

function buildAiReportBitacoraBlock(item, student) {
  const structured = parseStructuredContent(item.contenido || item.content || "");
  const override = getCurrentStudentOverride(item, student);
  const mode = normalizeMode(item.mode) === CONFIG.modes.group ? "Grupal" : "Individual";
  const teacher = firstNonEmpty(structured.docente, getHistoryTeacherName(item));
  const date = formatDisplayDate(item.fechaClase || item.createdAt) || "Sin fecha";
  const title = toStringSafe(item.titulo || item.title);
  const tags = normalizeTags(item.etiquetas || item.tags || []);

  const lines = [
    `### ${date}${title ? ` — ${title}` : ""}`,
    `- **Tipo de clase:** ${mode}`,
    teacher ? `- **Docente:** ${teacher}` : "",
    formatAiReportList("Etiquetas", tags),
  ];

  const tareas = toStringSafe(structured.tareas);
  if (tareas) lines.push(`- **Tareas / observaciones:** ${tareas}`);
  lines.push(
    formatAiReportList("Componente corporal", structured.componenteCorporal),
    formatAiReportList("Componente técnico", structured.componenteTecnico),
    formatAiReportList("Componente teórico", structured.componenteTeorico),
    formatAiReportList("Componente de obras", structured.componenteObras)
  );

  if (!tareas && !hasStructuredHistoryContent(structured)) {
    const rawContent = toStringSafe(item.contenido || item.content);
    if (rawContent) lines.push(`- **Contenido:** ${rawContent}`);
  }

  if (override && hasStudentOverrideContent(override)) {
    lines.push("- **Ajustes específicos para este estudiante:**");
    const overrideTareas = toStringSafe(override.tareas);
    if (overrideTareas) lines.push(`  - Tareas / observaciones: ${overrideTareas}`);
    [
      ["Componente corporal", override.componenteCorporal],
      ["Componente técnico", override.componenteTecnico],
      ["Componente teórico", override.componenteTeorico],
      ["Componente de obras", override.componenteObras],
      ["Etiquetas", override.etiquetas],
    ].forEach(([label, items]) => {
      const safeItems = normalizeTags(items);
      if (safeItems.length) lines.push(`  - ${label}: ${safeItems.join("; ")}`);
    });
  }

  const metadata = item.metadata || {};
  const linkedIds = [...new Set([getStudentIdentity(student), ...getStudentLinkedIds(student)].filter(Boolean))];
  const diagnosis = linkedIds.map(id => metadata.initialDiagnoses?.[id] || diagnosisForStudent(metadata.initialDiagnosis, id)).find(Boolean);
  if (diagnosis) {
    lines.push("#### Diagnóstico inicial del estudiante");
    DIAGNOSIS_FIELDS.forEach(([key, label]) => {
      const value = toStringSafe(diagnosis[key]);
      if (value) lines.push(`- **${label}:** ${value}`);
    });
  }

  return lines.filter(Boolean).join("\n");
}

// Instrucciones de tono/lenguaje para la IA según el público del informe.
const AI_REPORT_TONES = Object.freeze({
  tecnico: {
    label: "Lenguaje técnico",
    instruction:
      "Redacta el informe con lenguaje técnico y preciso, propio del arte trabajado. El lector es un estudiante adulto o un acudiente que conoce los conceptos del instrumento o disciplina, así que usa la terminología especializada (nombres de técnicas, ejercicios, teoría musical, repertorio) sin necesidad de explicarla. Sé riguroso y específico sobre lo trabajado y el nivel alcanzado.",
  },
  sencillo: {
    label: "Lenguaje sencillo",
    instruction:
      "Redacta el informe con lenguaje sencillo, claro y cercano, pensado para un acudiente que no tiene conocimientos musicales o artísticos (por ejemplo, la familia de un niño pequeño). Cuando aparezca un término técnico, explícalo con palabras cotidianas y da contexto de por qué es importante y por qué puede ser difícil. Describe en qué consisten los procesos y da recomendaciones concretas de cómo acompañar al estudiante en casa. Evita las metáforas rebuscadas y el lenguaje florido: sé concreto y explicativo, como si le explicaras a alguien que empieza desde cero.",
  },
});

// forModel: true omite la instrucción para la IA (en el servidor la pone la
// Cloud Function) y deja solo los datos del expediente.
function buildStudentAiReport(student, range = {}, tone = "tecnico", { forModel = false } = {}) {
  if (range?.firstClass) {
    const process = range.process || getActiveProcessContext(student);
    const first = getFirstBitacora(getBitacorasFromState(student, { processKey: process?.processKey }));
    if (!first) throw new Error("Registra una bitácora para generar el informe de primera clase.");
    return [
      `# Informe de primera clase — ${getStudentName(student)}`,
      `- **Estudiante:** ${getStudentName(student)}`,
      `- **Proceso:** ${firstNonEmpty(process?.label, process?.detalle, student.instrumento, student.area, "Sin registrar")}`,
      "",
      buildAiReportBitacoraBlock(first, student),
    ].join("\n");
  }
  const studentId = getStudentIdentity(student);
  const bitacoras = getBitacorasFromState(student);
  // Rango opcional (inclusivo). Vacío = todo el tiempo.
  const fromTs = range?.from ? getTimestamp(range.from) : null;
  const toTs = range?.to ? getTimestamp(range.to) + 24 * 60 * 60 * 1000 - 1 : null;
  const rangeLabel = toStringSafe(range?.label);
  const filteredBitacoras = bitacoras.filter((item) => {
    if (fromTs === null && toTs === null) return true;
    const ts = getTimestamp(item.fechaClase || item.createdAt);
    if (!ts) return false;
    if (fromTs !== null && ts < fromTs) return false;
    if (toTs !== null && ts > toTs) return false;
    return true;
  });
  const sortedBitacoras = [...filteredBitacoras].sort(
    (a, b) =>
      getTimestamp(a.fechaClase || a.createdAt) -
      getTimestamp(b.fechaClase || b.createdAt)
  );
  const repertoire = getStudentRepertoireItems(student);
  const route = buildDefaultRouteState(student, getStudentRoute(studentId));
  const preset = resolveRoutePreset(student, route);
  const completedIds = new Set(
    Array.isArray(route?.completedGoalIds) ? route.completedGoalIds : []
  );
  const completedGoals = (preset?.goals || []).filter((goal) =>
    completedIds.has(goal.id)
  );
  const pendingGoals = (preset?.goals || []).filter(
    (goal) => !completedIds.has(goal.id)
  );
  const totalGoals = preset?.goals?.length || 0;
  const firstBitacora = getFirstBitacora(sortedBitacoras);
  const generatedAt = formatDisplayDate(getTodayDate()) || getTodayDate();

  const periodDescription = rangeLabel
    ? ` correspondiente a: ${rangeLabel}`
    : " de todo su proceso";
  const toneConfig = AI_REPORT_TONES[tone] || AI_REPORT_TONES.tecnico;

  const parts = [
    `# Informe de proceso musical — ${getStudentName(student)}`,
    "",
    forModel ? "" : `> **Instrucción para la IA:** Con la información de este documento, redacta un informe pedagógico claro y bien escrito sobre el proceso musical del estudiante${periodDescription}. Resume qué se ha trabajado clase a clase (sin listar cada clase una por una), destaca los avances y logros, el repertorio trabajado, y sugiere posibles siguientes pasos. ${toneConfig.instruction}`,
    "",
    buildAiReportSection("Datos generales", [
      `- **Nombre:** ${getStudentName(student)}`,
      rangeLabel ? `- **Período del informe:** ${rangeLabel}` : "- **Período del informe:** Todo el proceso",
      student.edad || student.age ? `- **Edad:** ${getReadableValue(student.edad || student.age)}` : "",
      `- **Área / instrumento:** ${getReadableValue(student.area || student.instrumento || student.programa, "Sin registrar")}`,
      `- **Modalidad:** ${getReadableValue(student.modalidad, "Sin registrar")}`,
      `- **Estado:** ${getReadableValue(student.estado, "Sin registrar")}`,
      `- **Docente asignado:** ${getReadableValue(student.docente || student.teacher, "Sin registrar")}`,
      `- **Procesos:** ${getReadableValue(getStudentProcessesSummary(student), "Sin registrar")}`,
      toStringSafe(student.interesesMusicales || student.intereses)
        ? `- **Intereses musicales:** ${toStringSafe(student.interesesMusicales || student.intereses)}`
        : "",
      firstBitacora
        ? `- **Primera clase registrada:** ${formatDisplayDate(firstBitacora.fechaClase || firstBitacora.createdAt)}`
        : "",
      `- **Total de bitácoras:** ${sortedBitacoras.length}`,
      `- **Informe generado el:** ${generatedAt}`,
    ]),
    buildAiReportSection("Repertorio del proceso", [
      repertoire.length
        ? formatRepertoireForAiReport(repertoire)
        : "- Aún no hay repertorio registrado.",
    ]),
    buildAiReportSection("Ruta de aprendizaje", [
      preset?.routeName ? `- **Ruta:** ${preset.routeName}` : "",
      totalGoals
        ? `- **Avance:** ${completedGoals.length}/${totalGoals} objetivos (${Math.round((completedGoals.length / totalGoals) * 100)}%)`
        : "",
      completedGoals.length
        ? `\n### Objetivos completados\n${completedGoals.map((goal) => `- ${goal.title}`).join("\n")}`
        : "",
      pendingGoals.length && pendingGoals.length <= 40
        ? `\n### Objetivos pendientes\n${pendingGoals.map((goal) => `- ${goal.title}`).join("\n")}`
        : "",
    ]),
    buildAiReportSection(
      `Bitácoras de clase (${sortedBitacoras.length})`,
      sortedBitacoras.length
        ? sortedBitacoras.map((item) => buildAiReportBitacoraBlock(item, student) + "\n")
        : [
            rangeLabel
              ? "No hay bitácoras registradas en el período seleccionado."
              : "No hay bitácoras registradas.",
          ]
    ),
  ];

  return parts.filter(Boolean).join("\n");
}

async function buildReplacementDossier(student, range = {}, tone = "tecnico", { forModel = false, process = null } = {}) {
  const studentId = getStudentIdentity(student);
  const bitacoras = getBitacorasFromState(student, process ? { processKey: process.processKey } : { scope: "all" });
  // Rango opcional (inclusivo). Vacío = todo el tiempo.
  const fromTs = range?.from ? getTimestamp(range.from) : null;
  const toTs = range?.to ? getTimestamp(range.to) + 24 * 60 * 60 * 1000 - 1 : null;
  const rangeLabel = toStringSafe(range?.label);
  const filteredBitacoras = bitacoras.filter((item) => {
    if (fromTs === null && toTs === null) return true;
    const ts = getTimestamp(item.fechaClase || item.createdAt);
    if (!ts) return false;
    if (fromTs !== null && ts < fromTs) return false;
    if (toTs !== null && ts > toTs) return false;
    return true;
  });
  const sortedBitacoras = [...filteredBitacoras].sort(
    (a, b) =>
      getTimestamp(a.fechaClase || a.createdAt) -
      getTimestamp(b.fechaClase || b.createdAt)
  );
  const repertoire = getStudentRepertoireItems(student, process?.processKey);
  const processLabel = process?.label || process?.detalle || process?.arte || "";
  const activeRoute = getStudentRoute(studentId);
  const route = !process ? null : activeRoute?.processKey === process.processKey ? activeRoute
    : await getStudentRouteRecord(studentId, { processKey: process.processKey }).catch(() => null);
  const preset = route?.processKey === process?.processKey && route
    ? (process.processKey === currentProfileProcessKey ? resolveRoutePreset(student, route) : {
        routeName: route.routeName, goals: normalizeManualRouteGoals(route.customGoals),
      })
    : null;
  const completedIds = new Set(
    Array.isArray(route?.completedGoalIds) ? route.completedGoalIds : []
  );
  const completedGoals = (preset?.goals || []).filter((goal) =>
    completedIds.has(goal.id)
  );
  const pendingGoals = (preset?.goals || []).filter(
    (goal) => !completedIds.has(goal.id)
  );
  const totalGoals = preset?.goals?.length || 0;
  const firstBitacora = getFirstBitacora(sortedBitacoras);
  const generatedAt = formatDisplayDate(getTodayDate()) || getTodayDate();

  const periodDescription = rangeLabel
    ? ` correspondiente a: ${rangeLabel}`
    : " de todo su proceso";
  const toneConfig = AI_REPORT_TONES[tone] || AI_REPORT_TONES.tecnico;

  const parts = [
    `# Informe de proceso musical — ${getStudentName(student)}`,
    "",
    forModel ? "" : `> **Instrucción para la IA:** Con la información de este documento, redacta un informe pedagógico claro y bien escrito sobre el proceso musical del estudiante${periodDescription}. Resume qué se ha trabajado clase a clase (sin listar cada clase una por una), destaca los avances y logros, el repertorio trabajado, y sugiere posibles siguientes pasos. ${toneConfig.instruction}`,
    "",
    buildAiReportSection("Datos generales", [
      `- **Nombre:** ${getStudentName(student)}`,
      rangeLabel ? `- **Período del informe:** ${rangeLabel}` : "- **Período del informe:** Todo el proceso",
      student.edad || student.age ? `- **Edad:** ${getReadableValue(student.edad || student.age)}` : "",
      `- **Área / instrumento:** ${getReadableValue(process ? process.detalle || process.arte : student.area || student.instrumento || student.programa, "Sin registrar")}`,
      `- **Modalidad:** ${getReadableValue(process ? process.modalidad : student.modalidad, "Sin registrar")}`,
      `- **Estado:** ${getReadableValue(student.estado, "Sin registrar")}`,
      `- **Docente asignado:** ${getReadableValue(process ? process.docente : student.docente || student.teacher, "Sin registrar")}`,
      `- **Alcance:** ${processLabel || "Todos los procesos"}`,
      !process ? `- **Procesos:** ${getReadableValue(getStudentProcessesSummary(student), "Sin registrar")}` : "",
      toStringSafe(student.interesesMusicales || student.intereses)
        ? `- **Intereses musicales:** ${toStringSafe(student.interesesMusicales || student.intereses)}`
        : "",
      firstBitacora
        ? `- **Primera clase registrada:** ${formatDisplayDate(firstBitacora.fechaClase || firstBitacora.createdAt)}`
        : "",
      `- **Total de bitácoras:** ${sortedBitacoras.length}`,
      `- **Informe generado el:** ${generatedAt}`,
    ]),
    buildAiReportSection("Repertorio del proceso", [
      repertoire.length
        ? formatRepertoireForAiReport(repertoire)
        : "- Aún no hay repertorio registrado.",
    ]),
    buildAiReportSection("Ruta de aprendizaje", [
      preset?.routeName ? `- **Ruta:** ${preset.routeName}` : "",
      totalGoals
        ? `- **Avance:** ${completedGoals.length}/${totalGoals} objetivos (${Math.round((completedGoals.length / totalGoals) * 100)}%)`
        : "",
      completedGoals.length
        ? `\n### Objetivos completados\n${completedGoals.map((goal) => `- ${goal.title}`).join("\n")}`
        : "",
      pendingGoals.length && pendingGoals.length <= 40
        ? `\n### Objetivos pendientes\n${pendingGoals.map((goal) => `- ${goal.title}`).join("\n")}`
        : "",
    ]),
    buildAiReportSection(
      `Bitácoras de clase (${sortedBitacoras.length})`,
      sortedBitacoras.length
        ? sortedBitacoras.map((item) => buildAiReportBitacoraBlock(item, student) + "\n")
        : [
            rangeLabel
              ? "No hay bitácoras registradas en el período seleccionado."
              : "No hay bitácoras registradas.",
          ]
    ),
  ];

  return parts.filter(Boolean).join("\n");
}

function slugifyForFilename(value = "", fallback = "estudiante") {
  return (
    toStringSafe(value)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || fallback
  );
}

function downloadStudentAiReport(student, range = {}, tone = "tecnico") {
  try {
    const content = buildStudentAiReport(student, range, tone);
    const safeName = slugifyForFilename(getStudentName(student), "estudiante");
    const periodSuffix = range?.slug ? `-${slugifyForFilename(range.slug, "periodo")}` : "";
    const toneSuffix = tone === "sencillo" ? "-sencillo" : "-tecnico";
    const safeSuffix = `${periodSuffix}${toneSuffix}`;
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `informe-${safeName}${safeSuffix}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error("No se pudo generar el informe del estudiante:", error);
    setAppError("No se pudo generar el informe del estudiante.");
  }
}

function getAiReportFileName(student, range = {}, tone = "tecnico") {
  const safeName = slugifyForFilename(getStudentName(student), "estudiante");
  const periodSuffix = range?.slug ? `-${slugifyForFilename(range.slug, "periodo")}` : "";
  return `informe-${safeName}${periodSuffix}-${tone === "sencillo" ? "sencillo" : "tecnico"}`;
}

const AI_REPORT_ERRORS = Object.freeze({
  "functions/resource-exhausted": null, // el mensaje del servidor ya es claro
  "functions/permission-denied": null,
  "functions/invalid-argument": null,
  "functions/unauthenticated": "Tu sesión expiró. Vuelve a iniciar sesión.",
  "functions/deadline-exceeded": "La IA tardó demasiado. Intenta con un período más corto.",
});

// La IA (Gemini, vía Cloud Function) redacta el informe y se descarga en PDF.
async function generateStudentAiReportPdf(student, range = {}, tone = "tecnico") {
  const dossier = buildStudentAiReport(student, range, tone, { forModel: true });
  const result = await callFunction(range.firstClass ? "generateFirstClassReport" : "generateStudentReport", {
    studentId: getStudentIdentity(student),
    dossier,
    tone,
    periodLabel: toStringSafe(range?.label),
  });
  await downloadAiReportPdf({
    markdown: result?.markdown || "",
    reportTitle: range.firstClass ? "Informe de primera clase" : undefined,
    studentName: getStudentName(student),
    periodLabel: toStringSafe(range?.label),
    fileName: getAiReportFileName(student, range, tone),
  });
}

function getAiReportErrorMessage(error) {
  const code = toStringSafe(error?.code);
  if (code in AI_REPORT_ERRORS) {
    return AI_REPORT_ERRORS[code] || toStringSafe(error?.message) || "No se pudo generar el informe.";
  }
  if (code.startsWith("functions/")) {
    return toStringSafe(error?.message) || "La IA no pudo redactar el informe. Intenta de nuevo.";
  }
  return "No se pudo generar el informe. Revisa tu conexión e intenta de nuevo.";
}

// Devuelve una fecha YYYY-MM-DD desplazada n meses hacia atrás desde hoy.
function getDateMonthsAgo(months = 0) {
  const now = new Date();
  now.setMonth(now.getMonth() - months);
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function resolveAiReportRange(preset, customFrom = "", customTo = "") {
  const today = getTodayDate();
  if (preset === "last-month") {
    return {
      from: getDateMonthsAgo(1),
      to: today,
      label: "el último mes",
      slug: "ultimo-mes",
    };
  }
  if (preset === "last-3-months") {
    return {
      from: getDateMonthsAgo(3),
      to: today,
      label: "los últimos 3 meses",
      slug: "ultimos-3-meses",
    };
  }
  if (preset === "last-6-months") {
    return {
      from: getDateMonthsAgo(6),
      to: today,
      label: "los últimos 6 meses",
      slug: "ultimos-6-meses",
    };
  }
  if (preset === "custom") {
    const from = normalizeLocalDateInput(customFrom);
    const to = normalizeLocalDateInput(customTo);
    if (!from && !to) return null;
    const parts = [];
    if (from) parts.push(`desde ${formatDisplayDate(from)}`);
    if (to) parts.push(`hasta ${formatDisplayDate(to)}`);
    return {
      from,
      to,
      label: `el período ${parts.join(" ")}`.trim(),
      slug: [from, to].filter(Boolean).join("_a_") || "personalizado",
    };
  }
  return {}; // Todo el tiempo
}

function openReplacementPlan(student) {
  if (!resolveUserAccess(getState()?.auth?.user).canEditBitacoras) return;
  const processes = normalizeStudentProcesses(student).filter(p => p.processKey);
  const dialog = document.createElement("dialog");
  dialog.className = "text-bitacoras-modal ai-report-modal";
  dialog.innerHTML = `<form class="stack">
    <h2>Preparar clase de reemplazo</h2>
    <label class="field">Proceso<select class="field__input" name="process" required>
      <option value="">Selecciona un proceso</option>
      ${processes.map(p => `<option value="${escapeHtml(p.processKey)}"${p.processKey === currentProfileProcessKey ? " selected" : ""}>${escapeHtml(p.label || p.detalle || p.arte)}</option>`).join("")}
    </select></label>
    <label class="field">Fecha de la clase<input name="date" type="date" required></label>
    <label class="field">Hora de inicio (Bogotá)<input name="time" type="time" required></label>
    <label class="field">Duración en minutos<input class="field__input" name="minutes" type="number" min="15" max="180" value="45" required></label>
    <label class="field">Indicaciones del titular (opcional)<textarea class="field__input" name="instructions" maxlength="1500"></textarea></label>
    <p role="status"></p>
    <label class="field" hidden>Planeación editable<textarea class="field__input" name="draft" rows="12"></textarea></label>
    <div class="text-bitacoras-modal__actions">
      <button class="btn btn--primary" type="submit">Generar planeación</button>
      <button class="btn btn--ghost" type="button" data-copy hidden>Copiar para compartir</button>
      <button class="btn btn--ghost" type="button" data-plan-pdf hidden>Descargar PDF</button>
      <button class="btn btn--ghost" type="button" data-close>Cerrar</button>
    </div></form>`;
  document.body.append(dialog);
  const form = dialog.querySelector("form");
  const status = dialog.querySelector("[role=status]");
  const draft = form.elements.draft;
  const copy = dialog.querySelector("[data-copy]");
  const pdf = dialog.querySelector("[data-plan-pdf]");
  let plan;
  pdf.onclick = async () => {
    pdf.disabled = true;
    try { await downloadReplacementPlanPdf({ ...plan, text: draft.value }); }
    catch { status.textContent = "No se pudo descargar el PDF. Puedes copiar el texto."; }
    finally { pdf.disabled = false; }
  };
  dialog.addEventListener("close", () => dialog.remove());
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(["Planeación de clase de reemplazo", plan.studentName + " · " + plan.process, plan.schedule, plan.minutes + " minutos", "", draft.value].join("\n")); status.textContent = "Planeación copiada."; }
    catch { draft.select(); status.textContent = "Seleccionamos el texto para que puedas copiarlo."; }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector("[type=submit]");
    if (button.disabled) return;
    const process = processes.find(p => p.processKey === form.elements.process.value);
    if (!process) return;
    button.disabled = true;
    status.textContent = "Preparando el borrador…";
    try {
      const schedule = "Clase: " + form.elements.date.value + " · " + form.elements.time.value + " (Bogotá)";
      const minutes = Number(form.elements.minutes.value);
      const range = resolveAiReportRange("last-3-months");
      const dossier = await buildReplacementDossier(student, range, "tecnico", { process, forModel: true });
      const result = await callFunction("generateStudentReport", {
        operation: "replacement-plan", studentId: getStudentIdentity(student), dossier: schedule + "\n" + dossier,
        minutes, instructions: form.elements.instructions.value,
      });
      draft.value = cleanReplacementPlan(result.markdown);
      plan = { studentName: getStudentName(student), process: process.label || process.detalle || process.arte, minutes, schedule };
      pdf.hidden = false;
      draft.parentElement.hidden = false;
      copy.hidden = false;
      status.textContent = "Revisa la planeación antes de compartirla.";
    } catch (error) { status.textContent = getAiReportErrorMessage(error); }
    finally { button.disabled = false; }
  };
  dialog.showModal();
}

function openAiReportModal(student) {
  if (!isAdminUser(getState()?.auth?.user)) {
    setAppError("Solo un administrador puede generar el informe para IA.");
    return;
  }

  const existing = document.querySelector("[data-ai-report-modal]");
  if (existing) existing.remove();

  const modalRoot = document.createElement("div");
  modalRoot.className = "text-bitacoras-modal-root";
  modalRoot.setAttribute("data-ai-report-modal", "true");
  const firstClassDefault = getBitacorasFromState(student).length === 1;
  modalRoot.innerHTML = renderAiReportModal(firstClassDefault);
  document.body.appendChild(modalRoot);

  const close = () => modalRoot.remove();
  const customFields = modalRoot.querySelector("[data-ai-report-custom]");
  const fromInput = modalRoot.querySelector("#ai-report-from");
  const toInput = modalRoot.querySelector("#ai-report-to");
  const status = modalRoot.querySelector("[data-ai-report-status]");

  const getSelectedPreset = () =>
    toStringSafe(
      modalRoot.querySelector('input[name="ai-report-period"]:checked')?.value
    ) || "all";

  const getSelectedTone = () =>
    toStringSafe(
      modalRoot.querySelector('input[name="ai-report-tone"]:checked')?.value
    ) || "tecnico";

  const syncCustomVisibility = () => {
    if (customFields) customFields.hidden = getSelectedPreset() !== "custom";
  };

  modalRoot.querySelectorAll('input[name="ai-report-period"]').forEach((input) => {
    input.addEventListener("change", syncCustomVisibility);
  });
  syncCustomVisibility();

  modalRoot.querySelectorAll("[data-ai-report-cancel]").forEach((button) => {
    button.addEventListener("click", close);
  });
  modalRoot.addEventListener("click", (event) => {
    if (event.target === modalRoot.querySelector(".text-bitacoras-modal-backdrop")) {
      close();
    }
  });

  const setStatus = (message = "", type = "") => {
    if (!status) return;
    status.textContent = message;
    status.dataset.type = type;
  };

  const getSelectedRange = () => {
    if (getSelectedPreset() === "first-class") {
      const process = getActiveProcessContext(student);
      const first = getFirstBitacora(getBitacorasFromState(student, { processKey: process?.processKey }));
      if (!first) {
        setStatus("Este proceso todavía no tiene una bitácora de primera clase.", "warning");
        return null;
      }
      const date = formatDisplayDate(first.fechaClase || first.createdAt);
      return { firstClass: true, process, slug: "primera-clase", label: date ? `Primera clase · ${date}` : "Primera clase" };
    }
    const range = resolveAiReportRange(getSelectedPreset(), fromInput?.value, toInput?.value);
    if (range === null) setStatus("Elige al menos una fecha para el período personalizado.", "warning");
    return range;
  };

  const actionButtons = modalRoot.querySelectorAll(
    "[data-ai-report-generate], [data-ai-report-download], [data-ai-report-cancel]"
  );
  let generating = false;

  modalRoot.querySelector("[data-ai-report-generate]")?.addEventListener("click", async (event) => {
    if (generating) return;
    const range = getSelectedRange();
    if (range === null) return;
    const button = event.currentTarget;
    const originalLabel = button.textContent;
    generating = true;
    actionButtons.forEach((item) => { item.disabled = true; });
    button.textContent = "Redactando…";
    setStatus("La IA está redactando el informe. Puede tardar hasta un minuto.");
    try {
      await generateStudentAiReportPdf(student, range, getSelectedTone());
      close();
    } catch (error) {
      console.error("No se pudo generar el informe con IA:", error);
      setStatus(getAiReportErrorMessage(error), "warning");
      actionButtons.forEach((item) => { item.disabled = false; });
      button.textContent = originalLabel;
      generating = false;
    }
  });

  modalRoot.querySelector("[data-ai-report-download]")?.addEventListener("click", () => {
    const range = getSelectedRange();
    if (range === null) return;
    downloadStudentAiReport(student, range, getSelectedTone());
    close();
  });
}

function renderAiReportModal(firstClassDefault = false) {
  const periods = [
    { value: "first-class", label: "Primera clase o clase de prueba", hint: "Diagnóstico, fortalezas observadas y proyección de las próximas clases." },
    { value: "all", label: "Todo el proceso", hint: "Desde la primera bitácora hasta hoy." },
    { value: "last-month", label: "Último mes", hint: "Las clases de los últimos 30 días." },
    { value: "last-3-months", label: "Últimos 3 meses", hint: "" },
    { value: "last-6-months", label: "Últimos 6 meses", hint: "" },
    { value: "custom", label: "Período personalizado", hint: "Elige las fechas exactas." },
  ];

  const tones = [
    {
      value: "tecnico",
      label: "Lenguaje técnico",
      hint: "Para estudiantes adultos o acudientes que conocen los conceptos del arte.",
    },
    {
      value: "sencillo",
      label: "Lenguaje sencillo",
      hint: "Explica los conceptos desde cero. Ideal para acudientes de niños pequeños.",
    },
  ];

  return `
    <div class="text-bitacoras-modal-backdrop"></div>
    <section class="text-bitacoras-modal ai-report-modal" role="dialog" aria-modal="true" aria-labelledby="ai-report-title">
      <header class="text-bitacoras-modal__header">
        <div>
          <p class="panel-header__eyebrow">Informe con IA</p>
          <h2 class="panel-header__title" id="ai-report-title">Configura el informe</h2>
          <p class="section-text">Elige el período y el lenguaje. La IA redacta el informe a partir de las bitácoras y se descarga en PDF.</p>
        </div>
        <button type="button" class="btn btn--ghost btn--sm" data-ai-report-cancel>Cancelar</button>
      </header>

      <div class="ai-report-modal__periods" role="radiogroup" aria-label="Período del informe">
        ${periods
          .map(
            (period, index) => `
              <label class="choice-pill ai-report-modal__period">
                <input type="radio" name="ai-report-period" value="${period.value}"${index === (firstClassDefault ? 0 : 1) ? " checked" : ""} />
                <span class="ai-report-modal__period-text">
                  <strong>${escapeHtml(period.label)}</strong>
                  ${period.hint ? `<small>${escapeHtml(period.hint)}</small>` : ""}
                </span>
              </label>
            `
          )
          .join("")}
      </div>

      <div class="ai-report-modal__custom" data-ai-report-custom hidden>
        <label class="field field--compact">
          <span class="field__label">Desde</span>
          <input type="date" id="ai-report-from" class="field__input" />
        </label>
        <label class="field field--compact">
          <span class="field__label">Hasta</span>
          <input type="date" id="ai-report-to" class="field__input" />
        </label>
      </div>

      <p class="ai-report-modal__section-label">Lenguaje del informe</p>
      <div class="ai-report-modal__periods" role="radiogroup" aria-label="Lenguaje del informe">
        ${tones
          .map(
            (toneOption, index) => `
              <label class="choice-pill ai-report-modal__period">
                <input type="radio" name="ai-report-tone" value="${toneOption.value}"${index === 0 ? " checked" : ""} />
                <span class="ai-report-modal__period-text">
                  <strong>${escapeHtml(toneOption.label)}</strong>
                  ${toneOption.hint ? `<small>${escapeHtml(toneOption.hint)}</small>` : ""}
                </span>
              </label>
            `
          )
          .join("")}
      </div>

      <p class="text-bitacoras-modal__status" data-ai-report-status role="status"></p>

      <div class="text-bitacoras-modal__actions">
        <button type="button" class="btn btn--primary" data-ai-report-generate>Generar informe en PDF</button>
        <button type="button" class="btn btn--ghost" data-ai-report-download title="Descarga el expediente en .md para pegarlo en otra IA">Descargar expediente (.md)</button>
        <button type="button" class="btn btn--ghost" data-ai-report-cancel>Cancelar</button>
      </div>
    </section>
  `;
}

const REPERTOIRE_STATUSES = [
  { id: "quiere", label: "Quiere tocar", empty: "Sin canciones deseadas todavía." },
  { id: "proceso", label: "Está sacando", empty: "Sin canciones en proceso." },
  { id: "lograda", label: "Ya sacó", empty: "Sin canciones logradas todavía." },
];

const REPERTOIRE_PRIORITIES = [
  { id: "baja", label: "Baja" },
  { id: "media", label: "Media" },
  { id: "alta", label: "Alta" },
];

function getStudentRepertoire(student = {}) {
  return getStudentRepertoireItems(student).map((item) => item.nombre);
}

function getStudentRepertoireItems(student = {}, processKey = "") {
  const items = readRepertoireEntries(student);
  const byName = new Map();

  items.forEach((item) => {
    const normalizedItem = normalizeRepertoireItem(item);
    if (!normalizedItem?.nombre) return;
    const key = normalizeText(normalizedItem.nombre);
    if (!key || byName.has(key)) return;
    byName.set(key, normalizedItem);
  });

  return [...byName.values()].filter(item => !processKey || item.processKey === processKey);
}

function normalizeRepertoireItem(item) {
  const nombre = isPlainObject(item)
    ? toStringSafe(item.nombre || item.name || item.title || item.cancion)
    : toStringSafe(item);
  if (!nombre) return null;

  return {
    nombre,
    processKey: toStringSafe(item?.processKey || item?.process?.processKey),
    estado: normalizeRepertoireStatus(item?.estado || item?.status),
    prioridad: normalizeRepertoirePriority(item?.prioridad || item?.priority),
    notas: isPlainObject(item)
      ? toStringSafe(item.notas || item.notes || item.observacion || item.observaciones)
      : "",
    fechaInicio: normalizeLocalDateInput(
      isPlainObject(item) ? item.fechaInicio || item.startedAt || item.startDate : ""
    ),
    fechaLogro: normalizeLocalDateInput(
      isPlainObject(item) ? item.fechaLogro || item.completedAt || item.endDate : ""
    ),
  };
}

function normalizeRepertoireStatus(value) {
  const normalized = normalizeText(value);
  if (["quiere", "deseada", "deseado", "wishlist", "por trabajar"].includes(normalized)) {
    return "quiere";
  }
  if (["lograda", "logrado", "sacada", "sacado", "completada", "completado"].includes(normalized)) {
    return "lograda";
  }
  return "proceso";
}

function normalizeRepertoirePriority(value) {
  const normalized = normalizeText(value);
  if (["alta", "high"].includes(normalized)) return "alta";
  if (["baja", "low"].includes(normalized)) return "baja";
  return "media";
}

const REPERTOIRE_REFERENCES = {
  "piano": [
    [
      "Estrellita",
      "Toca una frase melódica con la mano derecha, con digitación cómoda y pulso estable."
    ],
    [
      "Noche de paz",
      "Toca una frase melódica con la mano izquierda, con digitación cómoda y sonido parejo."
    ],
    [
      "Cumpleaños feliz (notas y acordes)",
      "Acompaña una frase cantada con acordes sencillos y cambia de acorde a tiempo."
    ],
    [
      "Imagine (John Lennon)",
      "Sostiene un patrón de acompañamiento con la izquierda mientras la derecha toca una frase corta."
    ],
    [
      "All of Me (John Legend)",
      "Acompaña una estrofa con bajos en la izquierda y acordes en la derecha, sin perder el pulso."
    ]
  ],
  "guitarra": [
    [
      "Seven Nation Army",
      "Repite un riff de notas individuales con pulso estable y entradas precisas."
    ],
    [
      "Californication",
      "Toca un arpegio sencillo con notas claras y transiciones continuas."
    ]
  ],
  "bajo": [
    [
      "Seven Nation Army",
      "Repite un riff con pulso estable y entradas precisas."
    ],
    [
      "Otherside",
      "Sostiene una línea de bajo sencilla junto a una base de batería durante una sección."
    ]
  ],
  "bateria": [
    [
      "Seven Nation Army",
      "Mantiene un groove estable durante una sección completa."
    ],
    [
      "Believer",
      "Coordina acentos y vuelve al groove después de una transición breve."
    ]
  ],
  "canto": [
    [
      "The Scientist",
      "Mantiene la afinación en finales de frase sostenidos, en una tonalidad cómoda."
    ],
    [
      "Dos oruguitas",
      "Coordina respiraciones, claridad del texto y fraseo en una estrofa."
    ]
  ],
  "violin": [
    [
      "Estrellita",
      "Toca una frase afinada con arco estable."
    ],
    [
      "Believer",
      "Mantiene el pulso y distingue los acentos en un motivo breve."
    ]
  ],
  "cello": [
    [
      "Arroz con leche",
      "Toca una melodía breve con sonido parejo y continuidad."
    ],
    [
      "Canon in D",
      "Sostiene un patrón repetido mientras suena otra parte."
    ]
  ],
  "ukelele": [
    [
      "Let It Be",
      "Cambia acordes sin interrumpir el rasgueo."
    ],
    [
      "La bamba",
      "Sostiene el patrón de acompañamiento durante una sección."
    ]
  ],
  "cuatro": [
    [
      "La bamba",
      "Coordina cambios de acorde con el rasgueo sin detenerse."
    ],
    [
      "Caballo viejo",
      "Mantiene un patrón rítmico durante una estrofa."
    ]
  ],
  "saxofon": [
    [
      "Cumpleaños feliz",
      "Articula entradas limpias y sostiene el pulso en una frase."
    ],
    [
      "Dos oruguitas",
      "Mantiene el control del aire y la afinación al cerrar frases."
    ]
  ],
  "viola": [
    [
      "Autumn Leaves",
      "Toca un fragmento adaptado con afinación estable, cambios de cuerda controlados y pulso regular."
    ]
  ]
};

const repertoireProcessByStudent = new Map();

function renderStudentRepertoireCard(student = {}, access = {}) {
  const canEdit = Boolean(access.canEditBitacoras || access.canManageSettings);
  const processes = normalizeStudentProcesses(student);
  const allItems = getStudentRepertoireItems(student);
  const processKeys = new Set(processes.map(process => process.processKey));
  const unassignedCount = allItems.filter(item => !processKeys.has(item.processKey)).length;
  const storedFilter = repertoireProcessByStudent.get(getStudentIdentity(student));
  const selected = storedFilter === "" || processKeys.has(storedFilter) ? storedFilter : "*";
  const items = allItems.filter(item =>
    selected === "*" || (selected ? item.processKey === selected : !processKeys.has(item.processKey))
  );
  const process = getActiveProcessContext(student);
  const processText = normalizeText([process?.detalle, process?.label, process?.arte, process?.instrumento].filter(Boolean).join(" ") || student.instrumento);
  const instrument = Object.keys(REPERTOIRE_REFERENCES).find(key =>
    new RegExp(`\\b${key}\\b`).test(processText) ||
    (key === "cello" && /violoncello|violonchelo/.test(processText)) ||
    (key === "saxofon" && /saxo/.test(processText))
  );
  const references = REPERTOIRE_REFERENCES[instrument] || [];
  const options = normalizeTags(cachedCatalogs?.componenteObras || []);

  return `
    <div class="profile-repertoire" data-profile-save-scope="repertoire">
      <p class="field__hint">Obras que el estudiante quiere trabajar, está trabajando o ya logró.</p>
      <label class="field"><span class="field__label">Proceso de las obras</span>
        <select class="field__input" data-repertoire-process>
          <option value="*" ${selected === "*" ? "selected" : ""}>Todas las obras (${allItems.length})</option>
          <option value="" ${selected === "" ? "selected" : ""}>Sin proceso asignado${unassignedCount ? ` (${unassignedCount} ${unassignedCount === 1 ? "obra" : "obras"})` : ""}</option>
          ${renderHistoryProcessOptions(processes, selected)}
        </select>
      </label>
      ${selected !== "*" && items.length !== allItems.length ? `<p class="field__hint" role="status">Se muestran ${items.length} de ${allItems.length} obras. Elige «Todas las obras» para ver el repertorio completo.</p>` : ""}
      ${references.length ? `<details class="collapsible-card">
        <summary>Canciones de referencia del proceso</summary>
        <p class="field__hint">Demuestra cada habilidad con la canción de referencia o con otra equivalente de dificultad comparable. Registra en la bitácora la obra elegida y lo que se observó.</p>
        <ul>${references.map(([title, evidence]) => `<li><strong>${escapeHtml(title)}</strong> · ${escapeHtml(evidence)}</li>`).join("")}</ul>
        <p class="field__hint">Un villancico también cuenta si permite demostrar la misma habilidad.</p>
      </details>` : ""}
      <div class="profile-repertoire__board" data-repertoire-list>
        ${REPERTOIRE_STATUSES.map((status) =>
          renderRepertoireColumn(status, items, canEdit, processes)
        ).join("")}
      </div>
      ${
        canEdit
          ? `
            <div class="profile-repertoire__entry">
              <input
                type="text"
                class="field__input"
                data-repertoire-input
                maxlength="300"
                list="profile-repertoire-options"
                placeholder="Escribe o elige una canción..."
                autocomplete="off"
              />
              <select class="field__input" data-repertoire-status-new aria-label="Estado inicial de la canción">
                ${REPERTOIRE_STATUSES.map(
                  (status) => `<option value="${status.id}" ${status.id === "quiere" ? "selected" : ""}>${escapeHtml(status.label)}</option>`
                ).join("")}
              </select>
              <button type="button" class="btn btn--secondary btn--sm" data-repertoire-add>
                Agregar
              </button>
              ${renderRepertoireDatalist(options)}
            </div>
          `
          : ""
      }
      <p class="profile-save-message" data-profile-save-message role="status" aria-live="polite"></p>
    </div>
  `;
}

async function renderStudentWorkSuggestions(student) {
  const studentId = getStudentAcademicRecordId(student);
  if (!studentId) return "";
  const suggestions = await listStudentWorkSuggestions(studentId).catch(() => []);
  const pending = suggestions.filter((item) => item.estado === "pendiente");
  const canEdit = canEditProfileFields();
  return `<article class="card profile-repertoire-card"><header class="panel-header"><div><p class="panel-header__eyebrow">Desde Estudiantes HUB</p><h2 class="panel-header__title">Obras sugeridas por el estudiante</h2></div></header><div class="profile-repertoire">${pending.length ? pending.map((item) => `
    <article class="profile-repertoire-item" data-work-suggestion-card>
      <div class="profile-repertoire-item__main"><strong>${escapeHtml(toStringSafe(item.nombre))}</strong><span>${escapeHtml(toStringSafe(item.notas) || "Sin nota adicional")}</span></div>
      ${canEdit ? `<div class="profile-repertoire-item__actions">
        <details class="profile-repertoire-edit"><summary>Editar sugerencia</summary>
          <div class="profile-repertoire-item__controls">
            <label class="field"><span class="field__label">Nombre de la canción</span><input class="field__input" data-suggestion-name maxlength="300" value="${escapeHtml(toStringSafe(item.nombre))}" /></label>
            <label class="field"><span class="field__label">Notas</span><textarea class="field__input" data-suggestion-notes maxlength="1000">${escapeHtml(toStringSafe(item.notas))}</textarea></label>
            <button type="button" class="btn btn--ghost btn--sm" data-work-suggestion-save="${escapeHtml(item.id)}">Guardar cambios</button>
          </div>
        </details>
        <button type="button" class="profile-repertoire-action" data-work-suggestion-accept="${escapeHtml(item.id)}" data-work-suggestion-name="${escapeHtml(toStringSafe(item.nombre))}" data-work-suggestion-notes="${escapeHtml(toStringSafe(item.notas))}">Aceptar en Obras</button>
        <button type="button" class="profile-repertoire-chip__remove" data-work-suggestion-dismiss="${escapeHtml(item.id)}">Descartar</button>
      </div>` : ""}
    </article>`).join("") : `<p class="field__hint">No hay sugerencias pendientes.</p>`}</div></article>`;
}

function renderRepertoireColumn(status, items = [], canEdit = false, processes = []) {
  const statusItems = items.filter((item) => item.estado === status.id);
  return `
    <section class="profile-repertoire-column" data-repertoire-column-status="${status.id}">
      <header class="profile-repertoire-column__header">
        <h3>${escapeHtml(status.label)}</h3>
        <span>${statusItems.length}</span>
      </header>
      <div class="profile-repertoire-column__items">
        ${
          statusItems.length
            ? statusItems.map((item) => renderRepertoireItemCard(item, canEdit, processes)).join("")
            : `<p class="field__hint">${escapeHtml(status.empty)}</p>`
        }
      </div>
    </section>
  `;
}

function renderRepertoireItemCard(item, canEdit = false, processes = []) {
  const safeName = escapeHtml(item.nombre);
  const linkedName = renderRepertoireTextWithLinks(item.nombre);
  const priorityLabel =
    REPERTOIRE_PRIORITIES.find((priority) => priority.id === item.prioridad)?.label || "Media";
  const dateLabel = item.fechaLogro
    ? `Lograda: ${formatDisplayDate(item.fechaLogro)}`
    : item.fechaInicio
      ? `Inicio: ${formatDisplayDate(item.fechaInicio)}`
      : "";

  return `
    <article class="profile-repertoire-item" data-repertoire-item="${safeName}">
      <div class="profile-repertoire-item__main">
        <strong>${linkedName}</strong>
        <span>${renderRepertoireMeta(priorityLabel, dateLabel)}</span>
        ${item.notas ? `<p>${renderRepertoireTextWithLinks(item.notas)}</p>` : ""}
      </div>
      ${
        canEdit
          ? `
            <div class="profile-repertoire-item__actions">
              ${renderRepertoireQuickActions(item)}
              <details class="profile-repertoire-edit">
                <summary>Editar</summary>
                <div class="profile-repertoire-item__controls">
                  <label class="field"><span class="field__label">Nombre de la canción</span><input class="field__input" data-repertoire-name="${safeName}" value="${safeName}" maxlength="300" /></label>
                  <label class="field"><span class="field__label">Proceso</span><select class="field__input" data-repertoire-item-process><option value="">Sin proceso asignado</option>
                  ${item.processKey && !processes.some(process => process.processKey === item.processKey) ? `<option value="${escapeHtml(item.processKey)}" selected>Proceso anterior</option>` : ""}${renderHistoryProcessOptions(processes, item.processKey)}</select></label>
                  <select class="field__input" data-repertoire-status="${safeName}" aria-label="Estado de ${safeName}">
                    ${REPERTOIRE_STATUSES.map(
                      (status) => `<option value="${status.id}" ${status.id === item.estado ? "selected" : ""}>${escapeHtml(status.label)}</option>`
                    ).join("")}
                  </select>
                  <select class="field__input" data-repertoire-priority="${safeName}" aria-label="Prioridad de ${safeName}">
                    ${REPERTOIRE_PRIORITIES.map(
                      (priority) => `<option value="${priority.id}" ${priority.id === item.prioridad ? "selected" : ""}>${escapeHtml(priority.label)}</option>`
                    ).join("")}
                  </select>
                  <input
                    type="date"
                    class="field__input"
                    data-repertoire-start="${safeName}"
                    value="${escapeHtml(item.fechaInicio)}"
                    aria-label="Fecha de inicio de ${safeName}"
                  />
                  <input
                    type="date"
                    class="field__input"
                    data-repertoire-completed="${safeName}"
                    value="${escapeHtml(item.fechaLogro)}"
                    aria-label="Fecha de logro de ${safeName}"
                  />
                  <textarea
                    class="field__input"
                    data-repertoire-notes="${safeName}"
                    rows="2"
                    placeholder="Observación breve..."
                    aria-label="Observación de ${safeName}"
                  >${escapeHtml(item.notas)}</textarea>
                  <div class="profile-repertoire-edit__footer">
                    <button type="button" class="btn btn--ghost btn--sm" data-repertoire-save="${safeName}">
                      Guardar
                    </button>
                  </div>
                </div>
              </details>
              <button type="button" class="btn btn--ghost btn--sm" data-repertoire-remove="${safeName}" aria-label="Eliminar ${safeName} del repertorio">Eliminar</button>
            </div>
          `
          : ""
      }
    </article>
  `;
}

function renderRepertoireTextWithLinks(value) {
  const text = toStringSafe(value);
  if (!text) return "";

  const urlPattern = /https?:\/\/[^\s<>"']+/gi;
  let lastIndex = 0;
  let output = "";

  for (const match of text.matchAll(urlPattern)) {
    const start = match.index ?? 0;
    const rawUrl = match[0];
    // La puntuación al final de una frase no forma parte del enlace.
    const url = rawUrl.replace(/[.,;:!?]+$/, "");
    output += escapeHtml(text.slice(lastIndex, start));

    if (!url) {
      output += escapeHtml(rawUrl);
      lastIndex = start + rawUrl.length;
      continue;
    }

    output += `<a class="profile-repertoire-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>`;
    output += escapeHtml(rawUrl.slice(url.length));
    lastIndex = start + rawUrl.length;
  }

  return output + escapeHtml(text.slice(lastIndex));
}

function renderRepertoireMeta(priorityLabel, dateLabel) {
  return [priorityLabel ? `Prioridad ${priorityLabel.toLowerCase()}` : "", dateLabel]
    .filter(Boolean)
    .map((item) => escapeHtml(item))
    .join(" · ");
}

function renderRepertoireQuickActions(item) {
  const actions = [];
  if (item.estado !== "proceso") {
    actions.push({ status: "proceso", label: "A proceso" });
  }
  if (item.estado !== "lograda") {
    actions.push({ status: "lograda", label: "Lograda" });
  }
  if (item.estado !== "quiere") {
    actions.push({ status: "quiere", label: "Deseada" });
  }

  return actions
    .slice(0, 2)
    .map(
      (action) => `
        <button
          type="button"
          class="profile-repertoire-action"
          data-repertoire-quick-status="${escapeHtml(item.nombre)}"
          data-repertoire-next-status="${action.status}"
        >
          ${escapeHtml(action.label)}
        </button>
      `
    )
    .join("");
}

function renderRepertoireDatalist(options = []) {
  if (!options.length) return "";
  return `
    <datalist id="profile-repertoire-options">
      ${options.map((option) => `<option value="${escapeHtml(option)}"></option>`).join("")}
    </datalist>
  `;
}

function formatRepertoireForAiReport(items = []) {
  return REPERTOIRE_STATUSES.map((status) => {
    const statusItems = items.filter((item) => item.estado === status.id);
    if (!statusItems.length) return "";

    return [
      `### ${status.label}`,
      statusItems
        .map((item) => {
          const details = [
            item.prioridad ? `prioridad ${item.prioridad}` : "",
            item.fechaInicio ? `inicio ${formatDisplayDate(item.fechaInicio)}` : "",
            item.fechaLogro ? `logro ${formatDisplayDate(item.fechaLogro)}` : "",
            item.notas ? `observación: ${item.notas}` : "",
          ].filter(Boolean);
          return `- ${item.nombre}${details.length ? ` (${details.join("; ")})` : ""}`;
        })
        .join("\n"),
    ].join("\n");
  })
    .filter(Boolean)
    .join("\n\n");
}

async function saveProfileRepertoire(student, values = [], options = {}) {
  const studentId = getStudentAcademicRecordId(student);
  const feedbackStudentId = getStudentIdentity(student);
  if (!studentId || !profileSaveFeedback.begin(feedbackStudentId, "repertoire")) return false;

  refreshProfileSaveFeedback();
  clearAppError();

  try {
    assertProfileOnline();
    const updated = options.removeName
      ? await removeStudentRepertoireItem(studentId, options.removeName)
      : await updateStudentRepertoire(studentId, values);
    // The original element may have been replaced while Firebase was saving.
    if (options.clearEntry && currentProfileStudentKey === feedbackStudentId) {
      const entry = viewRoot?.querySelector("[data-repertoire-input]");
      if (entry) entry.value = "";
    }
    profileSaveFeedback.finish(feedbackStudentId, "repertoire", "success", "Repertorio guardado y verificado en Firebase.");
    const nextStudent = mergePedagogicalUpdate(student, updated);
    updateStudentProfile(nextStudent);
    setSelectedStudent(nextStudent);
    renderReactiveBlocks(getState(), CONFIG, currentProfileStudentKey);
    showSuccess("Repertorio guardado y verificado en Firebase.");
    return true;
  } catch (error) {
    console.error("No se pudo guardar repertorio:", error);
    const message = profileSaveErrorMessage(error);
    profileSaveFeedback.finish(feedbackStudentId, "repertoire", "error", message);
    setAppError(message);
    showError(message, { duration: 7000 });
    return false;
  } finally {
    refreshProfileSaveFeedback();
  }
}

async function addProfileRepertoireItem(student) {
  const currentStudent =
    getStudentFromState(getState(), getStudentIdentity(student)) || student;
  const input = viewRoot?.querySelector("[data-repertoire-input]");
  const statusSelect = viewRoot?.querySelector("[data-repertoire-status-new]");
  const value = toStringSafe(input?.value);
  if (!value) {
    const message = "Escribe o elige una canción antes de agregarla.";
    profileSaveFeedback.finish(getStudentIdentity(student), "repertoire", "error", message);
    refreshProfileSaveFeedback();
    input?.focus();
    return;
  }
  if (getStudentRepertoireItems(currentStudent).some((item) => normalizeText(item.nombre) === normalizeText(value))) {
    profileSaveFeedback.finish(getStudentIdentity(student), "repertoire", "error", "Esta canción ya está en el repertorio.");
    refreshProfileSaveFeedback();
    return;
  }

  const nextValues = [
    ...getStudentRepertoireItems(currentStudent),
    {
      nombre: value,
      processKey: viewRoot?.querySelector("[data-repertoire-process]")?.value === "*"
        ? getActiveProcessContext(currentStudent)?.processKey || ""
        : toStringSafe(viewRoot?.querySelector("[data-repertoire-process]")?.value),
      estado: normalizeRepertoireStatus(statusSelect?.value || "quiere"),
      prioridad: "media",
      notas: "",
      fechaInicio: "",
      fechaLogro: "",
    },
  ];
  const added = await saveProfileRepertoire(currentStudent, nextValues, { clearEntry: true });
  // No borrar lo escrito hasta que Firebase confirme la operación. Si hay un
  // error de permisos o conexión, el docente puede corregir o reintentar sin
  // volver a digitar el nombre de la canción.
  if (added && input) input.value = "";
}

async function removeProfileRepertoireItem(student, value) {
  const currentStudent =
    getStudentFromState(getState(), getStudentIdentity(student)) || student;
  const safeValue = toStringSafe(value);
  if (!safeValue) return;

  const nextValues = getStudentRepertoireItems(currentStudent).filter(
    (item) => normalizeText(item.nombre) !== normalizeText(safeValue)
  );
  await saveProfileRepertoire(currentStudent, nextValues, {removeName:safeValue});
}

async function updateProfileRepertoireItem(student, value, overrides = {}) {
  const currentStudent =
    getStudentFromState(getState(), getStudentIdentity(student)) || student;
  const safeValue = toStringSafe(value);
  if (!safeValue) return;

  const card = [...(viewRoot?.querySelectorAll("[data-repertoire-item]") || [])].find(
    (node) => normalizeText(node.getAttribute("data-repertoire-item")) === normalizeText(safeValue)
  );
  const nombre = toStringSafe(overrides.nombre ?? card?.querySelector("[data-repertoire-name]")?.value ?? safeValue);
  const repertoire = getStudentRepertoireItems(currentStudent);
  if (!nombre || nombre.length > 300 || repertoire.some((item) => normalizeText(item.nombre) !== normalizeText(safeValue) && normalizeText(item.nombre) === normalizeText(nombre))) {
    setAppError(!nombre ? "Escribe el nombre de la canción." : nombre.length > 300 ? "El nombre admite hasta 300 caracteres." : "Ya existe otra canción con ese nombre en el repertorio.");
    return;
  }
  const nextValues = getStudentRepertoireItems(currentStudent).map((item) => {
    if (normalizeText(item.nombre) !== normalizeText(safeValue)) return item;

    return {
      ...item,
      nombre,
      processKey: overrides.estado ? item.processKey : toStringSafe(card?.querySelector("[data-repertoire-item-process]")?.value ?? item.processKey),
      estado: normalizeRepertoireStatus(
        overrides.estado || card?.querySelector("[data-repertoire-status]")?.value || item.estado
      ),
      prioridad: normalizeRepertoirePriority(
        overrides.prioridad ||
          card?.querySelector("[data-repertoire-priority]")?.value ||
          item.prioridad
      ),
      fechaInicio: normalizeLocalDateInput(
        overrides.fechaInicio ?? card?.querySelector("[data-repertoire-start]")?.value ?? item.fechaInicio
      ),
      fechaLogro: normalizeLocalDateInput(
        overrides.fechaLogro ?? card?.querySelector("[data-repertoire-completed]")?.value ?? item.fechaLogro
      ),
      notas: toStringSafe(
        overrides.notas ?? card?.querySelector("[data-repertoire-notes]")?.value ?? item.notas
      ),
    };
  });

  await saveProfileRepertoire(currentStudent, nextValues);
}

function renderAllBitacorasPanel(student, bitacoras = [], config, isAuthenticated = true) {
  if (!isAuthenticated || !Array.isArray(bitacoras) || !bitacoras.length) {
    return renderHistoryPreview(student, bitacoras, config, isAuthenticated);
  }

  const processOptions = normalizeStudentProcesses(student);
  const sortedItems = sortBitacorasByDate(bitacoras);
  const filteredItems = filterProfileBitacorasBySearch(
    sortedItems,
    currentProfileHistorySearchQuery
  );

  if (currentProfileHistorySearchQuery && !filteredItems.length) {
    return `
      <div class="empty-state">
        <p class="empty-state__title">Sin resultados</p>
        <p class="empty-state__text">
          No encontre bitacoras que coincidan con "${escapeHtml(currentProfileHistorySearchQuery)}".
        </p>
      </div>
    `;
  }

  return `
    <div class="teaching-history-list">
      ${filteredItems
        .map((item) => renderTeachingHistoryCard(item, student, processOptions))
        .join("")}
      <div class="profile-panel-actions">
        <button type="button" class="btn btn--primary btn--sm" data-history-action="open-editor">
          Nueva bitácora
        </button>
      </div>
    </div>
  `;
}

function renderProfileHistorySearchControl(value = "") {
  return `
    <label class="history-search field">
      <span class="field__label">Buscar en bitacoras</span>
      <input
        id="profile-history-search"
        type="search"
        class="field__input"
        value="${escapeHtml(value)}"
        placeholder="Busca tecnica, ritmo, obra, tarea, docente o fecha..."
        autocomplete="off"
      />
    </label>
  `;
}

function filterProfileBitacorasBySearch(items = [], query = "") {
  return items.filter((item) => matchesProfileBitacoraSearch(item, query));
}

const profileBitacoraSearchTextCache = new WeakMap();

function matchesProfileBitacoraSearch(item = {}, query = "") {
  const needle = normalizeText(query);
  if (!needle) return true;

  let searchable = profileBitacoraSearchTextCache.get(item);
  if (!searchable) {
    searchable = normalizeText(buildProfileBitacoraSearchText(item));
    profileBitacoraSearchTextCache.set(item, searchable);
  }
  return searchable.includes(needle);
}

function buildProfileBitacoraSearchText(item = {}) {
  const structured = parseStructuredContent(item.contenido || item.content || "");
  const overrides = normalizeStudentOverrides(item.studentOverrides, item.studentIds || []);

  return [
    item.titulo,
    item.title,
    item.fechaClase,
    formatDisplayDate(item.fechaClase || item.createdAt),
    item.docente,
    item.author?.name,
    item.author?.displayName,
    item.author?.email,
    item.process?.processLabel,
    item.process?.area,
    item.process?.programa,
    item.process?.docente,
    item.processKey,
    item.contenido,
    item.content,
    structured.docente,
    structured.tareas,
    ...(item.etiquetas || []),
    ...(item.tags || []),
    ...(structured.componenteCorporal || []),
    ...(structured.componenteTecnico || []),
    ...(structured.componenteTeorico || []),
    ...(structured.componenteObras || []),
    ...(item.studentRefs || []).flatMap((student) => [student.name, student.id]),
    ...Object.values(overrides).flatMap((override) => [
      override.tareas,
      ...(override.etiquetas || []),
      ...(override.componenteCorporal || []),
      ...(override.componenteTecnico || []),
      ...(override.componenteTeorico || []),
      ...(override.componenteObras || []),
    ]),
  ]
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .filter(Boolean)
    .join(" ");
}

function renderTeachingHistoryCard(item, student, processOptions = []) {
  const mode = normalizeMode(item.mode);
  const structuredContent = parseStructuredContent(item.contenido || "");
  const teacherName = firstNonEmpty(
    structuredContent.docente,
    getHistoryTeacherName(item)
  );
  const currentOverride = getCurrentStudentOverride(item, student);
  const selectedProcessKey = toStringSafe(
    currentOverride?.processKey || item?.process?.processKey || item?.processKey
  );
  const selectedProcess = processOptions.find(
    (process) => toStringSafe(process?.processKey) === selectedProcessKey
  );
  const processLabel = getProcessDisplayLabel(selectedProcess || item?.process);
  const hasOverrideContent = hasStudentOverrideContent(currentOverride);
  const hasGeneralContent = hasStructuredHistoryContent(structuredContent);
  const title = toStringSafe(item.titulo || "Bitácora sin título");
  const tags = normalizeTags(item.etiquetas || []);
  const overrideTags = normalizeTags(currentOverride?.etiquetas || []);

  return `
    <article class="teaching-history-card" data-history-card>
      <header class="teaching-history-card__header">
        <div>
          <p class="teaching-history-card__date">
            ${escapeHtml(formatDisplayDate(item.fechaClase || item.createdAt))}
          </p>
          <h3 class="teaching-history-card__title">${escapeHtml(title)}</h3>
        </div>
        <div class="teaching-history-card__meta">
          <button
            type="button"
            class="btn btn--ghost btn--sm"
            data-history-action="edit-bitacora"
            data-bitacora-id="${escapeHtml(item.id || "")}"
          >
            Editar
          </button>
          <button
            type="button"
            class="btn btn--ghost btn--sm"
            data-history-action="delete-bitacora"
            data-bitacora-id="${escapeHtml(item.id || "")}"
          >
            Eliminar
          </button>
          <span class="badge">${escapeHtml(mode === CONFIG.modes.group ? "Grupal" : "Individual")}</span>
          ${
            teacherName
              ? `<span class="badge badge--soft">Docente: ${escapeHtml(teacherName)}</span>`
              : ""
          }
          ${
            processLabel
              ? `<span class="badge badge--soft">Proceso: ${escapeHtml(processLabel)}</span>`
              : ""
          }
        </div>
      </header>

      ${
        tags.length
          ? `<div class="teaching-history-card__chips">
              ${tags.map((tag) => `<span class="badge badge--soft">${escapeHtml(tag)}</span>`).join("")}
            </div>`
          : ""
      }

      ${
        hasOverrideContent
          ? `<section class="teaching-history-section teaching-history-section--highlight">
              <p class="teaching-history-section__label">Ajustes para este estudiante</p>
              <div class="teaching-history-card__sections">
                ${renderHistorySection("Tareas / observaciones", currentOverride.tareas)}
                ${renderHistoryListSection("Componente corporal", currentOverride.componenteCorporal, "componenteCorporal", currentOverride.activityResources)}
                ${renderHistoryListSection("Componente técnico", currentOverride.componenteTecnico, "componenteTecnico", currentOverride.activityResources)}
                ${renderHistoryListSection("Componente teórico", currentOverride.componenteTeorico, "componenteTeorico", currentOverride.activityResources)}
                ${renderHistoryListSection("Componente de obras", currentOverride.componenteObras, "componenteObras", currentOverride.activityResources)}
                ${renderHistoryListSection("Etiquetas individuales", overrideTags)}
              </div>
            </section>`
          : ""
      }

      ${
        hasOverrideContent && hasGeneralContent
          ? `<p class="teaching-history-card__subtitle">Trabajo general de la clase</p>`
          : ""
      }

      <div class="teaching-history-card__sections">
        ${renderHistorySection("Tareas / observaciones", structuredContent.tareas)}
        ${renderProcessSamples(item.metadata?.processSamples, escapeHtml)}
        ${renderHistoryListSection("Componente corporal", structuredContent.componenteCorporal, "componenteCorporal", item.metadata?.activityResources)}
        ${renderHistoryListSection("Componente técnico", structuredContent.componenteTecnico, "componenteTecnico", item.metadata?.activityResources)}
        ${renderHistoryListSection("Componente teórico", structuredContent.componenteTeorico, "componenteTeorico", item.metadata?.activityResources)}
        ${renderHistoryListSection("Componente de obras", structuredContent.componenteObras, "componenteObras", item.metadata?.activityResources)}
        ${
          hasGeneralContent
            ? ""
            : renderHistorySection("Tareas / observaciones", item.contenido || "Sin contenido registrado.")
        }
      </div>

      ${renderProcessAssignmentControl(item, processOptions, selectedProcessKey)}
    </article>
  `;
}

function openProfilePanel(target = "") {
  const normalizedTarget = target === "route-editor" ? "route" : target;
  const panels = Array.from(viewRoot?.querySelectorAll("[data-profile-panel]") || []);
  if (!panels.length || !normalizedTarget) return;

  panels.forEach((panel) => {
    panel.hidden = panel.getAttribute("data-profile-panel") !== normalizedTarget;
  });

  const activePanel = panels.find(
    (panel) => panel.getAttribute("data-profile-panel") === normalizedTarget
  );
  if (activePanel) {
    activePanel.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function closeProfilePanels() {
  Array.from(viewRoot?.querySelectorAll("[data-profile-panel]") || []).forEach(
    (panel) => {
      panel.hidden = true;
    }
  );
}

function renderSummary(student, bitacoras = []) {
  const lastBitacora = getLatestBitacora(bitacoras);
  const firstBitacora = getFirstBitacora(bitacoras);
  const uniqueClassDays = getUniqueBitacoraDates(bitacoras);
  const studentTimeLabel = firstBitacora
    ? formatStudentTimeSinceFirstBitacora(firstBitacora.fechaClase || firstBitacora.createdAt)
    : "Sin registros";
  const totalGroup = bitacoras.filter(
    (item) => normalizeMode(item.mode) === CONFIG.modes.group
  ).length;
  const totalIndividual = bitacoras.filter(
    (item) => normalizeMode(item.mode) === CONFIG.modes.individual
  ).length;

  return `
    <div class="summary-list">
      <article class="summary-item">
        <span class="summary-item__label">Total de bitácoras</span>
        <strong class="summary-item__value">${bitacoras.length}</strong>
      </article>

      <article class="summary-item">
        <span class="summary-item__label">Individuales</span>
        <strong class="summary-item__value">${totalIndividual}</strong>
      </article>

      <article class="summary-item">
        <span class="summary-item__label">Grupales</span>
        <strong class="summary-item__value">${totalGroup}</strong>
      </article>

      <article class="summary-item">
        <span class="summary-item__label">Tiempo en Musicala</span>
        <strong class="summary-item__value">${escapeHtml(studentTimeLabel)}</strong>
      </article>

      <article class="summary-item">
        <span class="summary-item__label">Días con bitácora</span>
        <strong class="summary-item__value">
          ${escapeHtml(
            uniqueClassDays.length
              ? `${uniqueClassDays.length} día${uniqueClassDays.length === 1 ? "" : "s"} registrados`
              : "Sin registros"
          )}
        </strong>
      </article>

      <article class="summary-item">
        <span class="summary-item__label">Primera bitácora</span>
        <strong class="summary-item__value">
          ${escapeHtml(
            firstBitacora
              ? formatDisplayDate(firstBitacora.fechaClase || firstBitacora.createdAt)
              : "Sin registros"
          )}
        </strong>
      </article>

      <article class="summary-item">
        <span class="summary-item__label">Última clase registrada</span>
        <strong class="summary-item__value">
          ${escapeHtml(
            lastBitacora
              ? formatDisplayDate(lastBitacora.fechaClase || lastBitacora.createdAt)
              : "Sin registros"
          )}
        </strong>
      </article>

      <article class="summary-item">
        <span class="summary-item__label">Último tipo de registro</span>
        <strong class="summary-item__value">
          ${escapeHtml(
            lastBitacora
              ? normalizeMode(lastBitacora.mode) === CONFIG.modes.group
                ? "Grupal"
                : "Individual"
              : "Sin registros"
          )}
        </strong>
      </article>

      <article class="summary-item">
        <span class="summary-item__label">Docente asignado</span>
        <strong class="summary-item__value">
          ${escapeHtml(getReadableValue(student.docente || student.teacher))}
        </strong>
      </article>

      <article class="summary-item">
        <span class="summary-item__label">Procesos</span>
        <strong class="summary-item__value">
          ${escapeHtml(getReadableValue(getStudentProcessesSummary(student), "Sin procesos"))}
        </strong>
      </article>
    </div>
  `;
}

function getFirstBitacora(items = []) {
  return [...items]
    .filter((item) => getTimestamp(item?.fechaClase || item?.createdAt))
    .sort(
      (a, b) =>
        getTimestamp(a.fechaClase || a.createdAt) -
        getTimestamp(b.fechaClase || b.createdAt)
    )[0] || null;
}

function getUniqueBitacoraDates(items = []) {
  return [
    ...new Set(
      items
        .map((item) => normalizeLocalDateInput(item?.fechaClase || item?.createdAt))
        .filter(Boolean)
    ),
  ].sort();
}

function formatStudentTimeSinceFirstBitacora(value = "") {
  const startDate = normalizeLocalDateInput(value);
  const today = normalizeLocalDateInput(getTodayDate());
  const days = getDaysBetweenLocalDates(startDate, today);

  if (!Number.isFinite(days) || days < 0) return "Sin registros";
  if (days === 0) return "Empezó hoy";

  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  const remainingDays = days - years * 365 - months * 30;
  const parts = [];

  if (years) parts.push(`${years} año${years === 1 ? "" : "s"}`);
  if (months) parts.push(`${months} mes${months === 1 ? "" : "es"}`);
  if (!years && remainingDays) {
    parts.push(`${remainingDays} día${remainingDays === 1 ? "" : "s"}`);
  }

  return `${parts.join(", ")} (${days} día${days === 1 ? "" : "s"})`;
}

function getDaysBetweenLocalDates(startValue = "", endValue = "") {
  const startMatch = normalizeLocalDateInput(startValue).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const endMatch = normalizeLocalDateInput(endValue).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!startMatch || !endMatch) return NaN;

  const startUtc = Date.UTC(Number(startMatch[1]), Number(startMatch[2]) - 1, Number(startMatch[3]));
  const endUtc = Date.UTC(Number(endMatch[1]), Number(endMatch[2]) - 1, Number(endMatch[3]));
  return Math.floor((endUtc - startUtc) / 86400000);
}

async function ensureLearningRouteLoaded(student, options = {}) {
  const studentId = getStudentIdentity(student);
  if (!studentId) return;
  const forceReload = Boolean(options?.forceReload);

  const access = resolveUserAccess(getState()?.auth?.user);
  const currentRoute = getStudentRoute(studentId);
  const currentGoals = getStudentGoals(studentId);
  const activeProcess = getActiveProcessContext(student);
  const activeProcessKey = toStringSafe(
    currentProfileProcessKey || activeProcess?.processKey
  );

  if (isMapPianoProcess(activeProcess) || isMapGuitarProcess(activeProcess) || isMapViolinProcess(activeProcess) || isMapBateriaProcess(activeProcess) || isMapUkeleleProcess(activeProcess) || isMapExploracionProcess(activeProcess)) {
    await ensureMapPianoLearningRouteLoaded(student, {
      forceReload,
      studentId,
      activeProcess,
      activeProcessKey,
      currentRoute,
      currentGoals,
    });
    return;
  }

  if (
    !forceReload &&
    currentRoute?.presetId &&
    Array.isArray(currentGoals) &&
    currentGoals.length &&
    toStringSafe(currentRoute?.processKey || "") === activeProcessKey
  ) {
    return;
  }

  const loadVersion = ++routeLoadVersion;
  const isCurrentLoad = () => currentProfileStudentKey === studentId
    && currentProfileProcessKey === activeProcessKey && routeLoadVersion === loadVersion;
  setProfileLoading(true);

  try {
    const persistedRoute = await getStudentRouteRecord(studentId, {
      processKey: activeProcessKey,
      routeTemplateId: normalizeArtKey(student),
    });
    const currentMatchesActiveProcess =
      toStringSafe(currentRoute?.processKey || "") === activeProcessKey;
    const baseRoute =
      persistedRoute || (currentMatchesActiveProcess ? currentRoute : {});
    const nextRoute = buildDefaultRouteState(student, baseRoute);

    if (!isCurrentLoad()) return;
    setStudentRoute(studentId, nextRoute);
    setStudentGoals(studentId, buildStudentGoalsFromRoute(nextRoute, student));

    if (!persistedRoute && access.canEditRouteStructure) {
      const savedRoute = await persistLearningRouteStructure(student, nextRoute);
      setStudentRoute(studentId, savedRoute);
      setStudentGoals(studentId, buildStudentGoalsFromRoute(savedRoute, student));
    }
  } catch (error) {
    if (!isCurrentLoad()) return;
    console.error("Error cargando la ruta de aprendizaje:", error);

    const fallbackRoute = buildDefaultRouteState(student, currentRoute);
    setStudentRoute(studentId, fallbackRoute);
    setStudentGoals(studentId, buildStudentGoalsFromRoute(fallbackRoute, student));

    setAppError(
      error?.message || "No se pudo cargar la ruta de aprendizaje."
    );
  } finally {
    setProfileLoading(false);
  }
}

async function ensureMapPianoLearningRouteLoaded(student, context = {}) {
  const studentId = toStringSafe(context?.studentId || getStudentIdentity(student));
  if (!studentId) return;

  const forceReload = Boolean(context?.forceReload);
  const activeProcess = context?.activeProcess || getActiveProcessContext(student);
  const activeProcessKey = toStringSafe(
    context?.activeProcessKey || currentProfileProcessKey || activeProcess?.processKey
  );
  const currentRoute = context?.currentRoute || getStudentRoute(studentId);
  const currentGoals = context?.currentGoals || getStudentGoals(studentId);
  const mapConfig = getMapRouteConfig(student, currentRoute);

  if (
    !forceReload &&
    isMapManagedRoute(currentRoute) &&
    currentRoute?.routeTemplateId === mapConfig.routeTemplateId &&
    currentRoute?.progressEpoch === mapConfig.progressEpoch &&
    currentRoute?.mapUnavailable !== true &&
    Array.isArray(currentRoute?.experiences) &&
    currentRoute.experiences.length > 0 &&
    Array.isArray(currentGoals) &&
    currentGoals.length > 0 &&
    toStringSafe(currentRoute?.processKey) === activeProcessKey
  ) {
    return;
  }

  const loadVersion = ++routeLoadVersion;
  const isCurrentLoad = () => currentProfileStudentKey === studentId
    && currentProfileProcessKey === activeProcessKey && routeLoadVersion === loadVersion;
  setProfileLoading(true);
  const progressIdentity = getMapPianoProgressIdentity(student);

  try {
    const [curriculum, persistedProgress] = await Promise.all([
      mapConfig.getCurriculum({ forceReload }),
      progressIdentity.ok
        ? mapConfig.getProgress(progressIdentity.studentId)
        : Promise.resolve(null),
    ]);
    const nextRoute = buildDefaultRouteState(student, {
      ...curriculum,
      ...(persistedProgress || {}),
      managedByMap: true,
      mapUnavailable: false,
      routeTemplateId: mapConfig.routeTemplateId,
      presetId: mapConfig.routeTemplateId,
      progressEpoch: mapConfig.progressEpoch,
      curriculumRevision: curriculum.revision,
      customGoals: curriculum.goals,
      experiences: curriculum.experiences,
      completedGoalIds: persistedProgress?.completedGoalIds || [],
      history: persistedProgress?.history || [],
      processKey: activeProcessKey,
      processLabel: firstNonEmpty(
        activeProcess?.label,
        activeProcess?.detalle,
        activeProcess?.arte
      ),
      progressIdentityReady: progressIdentity.ok,
      progressIdentityReason: progressIdentity.reason,
      progressIdentityMessage: progressIdentity.message,
    });

    if (!isCurrentLoad()) return;
    setStudentRoute(studentId, nextRoute);
    setStudentGoals(studentId, buildStudentGoalsFromRoute(nextRoute, student));
  } catch (error) {
    if (!isCurrentLoad()) return;
    console.error("Error cargando la ruta publicada de Piano:", error);
    const unavailableRoute = {
      managedByMap: true,
      mapUnavailable: true,
      mapErrorMessage:
        error?.message ||
        `La ruta publicada de ${mapConfig.label} no está disponible en este momento.`,
      routeTemplateId: mapConfig.routeTemplateId,
      presetId: mapConfig.routeTemplateId,
      progressEpoch: mapConfig.progressEpoch,
      routeName: `Ruta de ${mapConfig.label}`,
      customGoals: [],
      experiences: [],
      completedGoalIds: [],
      activeGoalIds: [],
      history: [],
      milestones: [],
      processKey: activeProcessKey,
      processLabel: firstNonEmpty(
        activeProcess?.label,
        activeProcess?.detalle,
        activeProcess?.arte
      ),
      progressIdentityReady: progressIdentity.ok,
      progressIdentityReason: progressIdentity.reason,
      progressIdentityMessage: progressIdentity.message,
    };
    setStudentRoute(studentId, unavailableRoute);
    setStudentGoals(studentId, []);
    setAppError(unavailableRoute.mapErrorMessage);
  } finally {
    setProfileLoading(false);
  }
}

function getActiveProcessContext(student) {
  const normalizedProcess =
    resolveStudentProcess(student, currentProfileProcessKey) ||
    normalizeStudentProcesses(student)[0] ||
    null;
  if (!normalizedProcess) return null;

  const rawProcesses = Array.isArray(student?.processes) ? student.processes : [];
  const rawProcess =
    rawProcesses.find(
      (process) =>
        toStringSafe(process?.processKey) ===
        toStringSafe(currentProfileProcessKey || normalizedProcess?.processKey)
    ) ||
    rawProcesses.find(
      (process) =>
        normalizeText(process?.label) === normalizeText(normalizedProcess?.label)
    ) ||
    (rawProcesses.length === 1 ? rawProcesses[0] : null);

  return rawProcess && typeof rawProcess === "object"
    ? { ...rawProcess, ...normalizedProcess }
    : normalizedProcess;
}

function isActiveMapPianoStudent(student) {
  const process = getActiveProcessContext(student);
  return isMapPianoProcess(process) || isMapGuitarProcess(process) || isMapViolinProcess(process) || isMapBateriaProcess(process) || isMapUkeleleProcess(process) || isMapExploracionProcess(process);
}

function isMapManagedRoute(route = {}) { return isMapPianoRoute(route) || isMapGuitarRoute(route) || isMapViolinRoute(route) || isMapBateriaRoute(route) || isMapUkeleleRoute(route) || isMapExploracionRoute(route); }
function isActiveMapGuitarStudent(student) { return isMapGuitarProcess(getActiveProcessContext(student)); }
function isActiveMapViolinStudent(student) { return isMapViolinProcess(getActiveProcessContext(student)); }
function isActiveMapBateriaStudent(student) { return isMapBateriaProcess(getActiveProcessContext(student)); }
function getMapRouteConfig(student, route = {}) {
  const templateId = resolveMapRouteTemplateId(getActiveProcessContext(student), student?.rip, route);
  const bateria = templateId === MAP_BATERIA_ROUTE_TEMPLATE_ID;
  const violin = templateId === MAP_VIOLIN_ROUTE_TEMPLATE_ID;
  const guitar = templateId === MAP_GUITAR_ROUTE_TEMPLATE_ID;
  if (bateria) return { label: "Batería", routeTemplateId: MAP_BATERIA_ROUTE_TEMPLATE_ID, progressEpoch: MAP_BATERIA_PROGRESS_EPOCH, getCurriculum: getPublishedBateriaCurriculum, getProgress: getMapBateriaProgressRecord, saveProgress: saveMapBateriaProgressRecord };
  if (templateId === MAP_UKELELE_ROUTE_TEMPLATE_ID) return { label: "Ukelele", routeTemplateId: MAP_UKELELE_ROUTE_TEMPLATE_ID, progressEpoch: MAP_UKELELE_PROGRESS_EPOCH, getCurriculum: getPublishedUkeleleCurriculum, getProgress: getMapUkeleleProgressRecord, saveProgress: saveMapUkeleleProgressRecord };
  if (templateId === MAP_EXPLORACION_ROUTE_TEMPLATE_ID) return { label: "Exploración en Música", routeTemplateId: MAP_EXPLORACION_ROUTE_TEMPLATE_ID, progressEpoch: MAP_EXPLORACION_PROGRESS_EPOCH, getCurriculum: getPublishedExploracionCurriculum, getProgress: getMapExploracionProgressRecord, saveProgress: saveMapExploracionProgressRecord };
  if (violin) return { label: "Violín", routeTemplateId: MAP_VIOLIN_ROUTE_TEMPLATE_ID, progressEpoch: MAP_VIOLIN_PROGRESS_EPOCH, getCurriculum: getPublishedViolinCurriculum, getProgress: getMapViolinProgressRecord, saveProgress: saveMapViolinProgressRecord };
  return guitar
    ? { label: "Guitarra", routeTemplateId: MAP_GUITAR_ROUTE_TEMPLATE_ID, progressEpoch: MAP_GUITAR_PROGRESS_EPOCH, getCurriculum: getPublishedGuitarCurriculum, getProgress: getMapGuitarProgressRecord, saveProgress: saveMapGuitarProgressRecord }
    : { label: "Piano", routeTemplateId: MAP_PIANO_ROUTE_TEMPLATE_ID, progressEpoch: MAP_PIANO_PROGRESS_EPOCH, getCurriculum: getPublishedPianoCurriculum, getProgress: getMapPianoProgressRecord, saveProgress: saveMapPianoProgressRecord };
}

function getRouteSaveOptions(student) {
  const activeProcess = getActiveProcessContext(student);
  const mapManagedPiano = isMapPianoProcess(activeProcess) || isMapGuitarProcess(activeProcess) || isMapViolinProcess(activeProcess) || isMapBateriaProcess(activeProcess) || isMapUkeleleProcess(activeProcess) || isMapExploracionProcess(activeProcess);
  const mapConfig = getMapRouteConfig(student);
  const routeTemplateId = mapManagedPiano
    ? mapConfig.routeTemplateId
    : normalizeArtKey(student);
  return {
    student,
    processKey: currentProfileProcessKey || "",
    processLabel: activeProcess?.label || "",
    routeTemplateId,
    areaKey: routeTemplateId,
    instrumentKey: routeTemplateId,
    ...(mapManagedPiano ? { progressEpoch: mapConfig.progressEpoch } : {}),
  };
}

async function persistLearningRouteStructure(student, route) {
  if (isMapManagedRoute(route) || isActiveMapPianoStudent(student)) {
    throw new Error(
      "La estructura de Piano se administra únicamente desde Mapa de Experiencias."
    );
  }
  const studentId = getStudentIdentity(student);
  if (!studentId) {
    throw new Error("No se pudo resolver el estudiante para guardar la ruta.");
  }

  const savedRoute = await saveStudentRouteRecord(
    studentId,
    route,
    getRouteSaveOptions(student)
  );
  return buildDefaultRouteState(student, savedRoute);
}

async function persistLearningRouteProgress(student, route, goalChange) {
  const options = { ...getRouteSaveOptions(student), goalChange };
  if (isMapManagedRoute(route) || isActiveMapPianoStudent(student)) {
    const mapConfig = getMapRouteConfig(student, route);
    if (!isMapManagedRoute(route) || route?.mapUnavailable === true ||
        route.routeTemplateId !== mapConfig.routeTemplateId || route.progressEpoch !== mapConfig.progressEpoch) {
      throw new Error(
        "La ruta publicada de Piano no está disponible; no se guardará ningún avance."
      );
    }
    const progressIdentity = getMapPianoProgressIdentity(student);
    if (!progressIdentity.ok) {
      throw new Error(progressIdentity.message);
    }
    let savedProgress;
    if (!goalChange || !progressIdentity.studentId.startsWith("stu_")) {
      try {
        savedProgress = await mapConfig.saveProgress(progressIdentity.studentId, route, options);
      } catch (error) {
        if (!goalChange || !String(error?.code || "").endsWith("permission-denied")) throw error;
      }
    }
    if (!savedProgress) {
      savedProgress = await callProcessTools("bitacoraProcessTools", {
        operation: "route-goal", studentId: progressIdentity.studentId,
        processKey: route.processKey, routeTemplateId: mapConfig.routeTemplateId,
        goalId: goalChange.goalId, completed: goalChange.completed,
      });
    }
    return buildDefaultRouteState(student, {
      ...route,
      ...savedProgress,
      managedByMap: true,
      routeTemplateId: mapConfig.routeTemplateId,
      progressEpoch: mapConfig.progressEpoch,
      curriculumRevision: route.curriculumRevision || route.revision,
      customGoals: route.customGoals,
      experiences: route.experiences,
    });
  }

  const studentId = getStudentIdentity(student);
  if (!studentId) {
    throw new Error("No se pudo resolver el estudiante para guardar el avance.");
  }

  const savedRoute = await saveStudentRouteProgressRecord(
    studentId,
    route,
    options
  );
  return buildDefaultRouteState(student, savedRoute);
}

function normalizeArtKey(student) {
  const activeProcess = getActiveProcessContext(student);
  const rawValue = firstNonEmpty(
    activeProcess?.detalle,
    activeProcess?.label,
    activeProcess?.programa,
    activeProcess?.instrumento,
    activeProcess?.arte,
    student?.area,
    student?.instrumento,
    student?.programa
  );

  const normalized = toStringSafe(rawValue)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (!normalized) return "general";
  if (normalized.includes("bateria") || normalized.includes("percusion")) return "bateria";
  if (normalized.includes("guitarra")) return "guitarra";
  if (normalized.includes("cello") || normalized.includes("violoncello")) return "cello";
  if (normalized.includes("canto")) return "canto";
  if (normalized.includes("danza")) return "danza";
  if (normalized.includes("teatro")) return "teatro";
  if (normalized.includes("plast")) return "artes-plasticas";
  return normalized;
}

function getTitleFromArtKey(artKey) {
  return artKey
    .split("-")
    .filter(Boolean)
    .map((piece) => piece.charAt(0).toUpperCase() + piece.slice(1))
    .join(" ");
}

function buildGenericRoutePreset(artKey, artLabel) {
  const goals = [];

  ROUTE_EXPERIENCES.forEach((experience) => {
    goals.push(
      {
        id: `${artKey}-exp${experience}-corporal`,
        component: "corporal",
        experience,
        order: experience,
        title: `Presencia corporal (Experiencia ${experience})`,
        description: `Fortalece postura, respiracion y preparacion corporal en ${artLabel}.`,
      },
      {
        id: `${artKey}-exp${experience}-tecnico`,
        component: "tecnico",
        experience,
        order: experience,
        title: `Tecnica base (Experiencia ${experience})`,
        description: `Consolida recursos tecnicos de ${artLabel} con control y continuidad.`,
      },
      {
        id: `${artKey}-exp${experience}-teorico`,
        component: "teorico",
        experience,
        order: experience,
        title: `Comprension del lenguaje (Experiencia ${experience})`,
        description: `Relaciona conceptos teoricos aplicados al proceso de ${artLabel}.`,
      },
      {
        id: `${artKey}-exp${experience}-obras`,
        component: "obras",
        experience,
        order: experience,
        title: `Montaje y presentacion (Experiencia ${experience})`,
        description: `Integra tecnica y expresion en repertorio o montaje de ${artLabel}.`,
      }
    );
  });

  return {
    id: `${artKey}_base_v1`,
    routeName: `Ruta de aprendizaje - ${artLabel}`,
    goals,
  };
}

function resolveRoutePreset(student, baseRoute = {}) {
  const activeProcess = getActiveProcessContext(student);
  const mapManagedPiano =
    isMapManagedRoute(baseRoute) || isMapPianoProcess(activeProcess) || isMapGuitarProcess(activeProcess) || isMapViolinProcess(activeProcess) || isMapBateriaProcess(activeProcess) || isMapUkeleleProcess(activeProcess) || isMapExploracionProcess(activeProcess);
  const customGoals = normalizeManualRouteGoals(baseRoute?.customGoals);
  if (customGoals.length && (!mapManagedPiano || isMapManagedRoute(baseRoute))) {
    return {
      id: toStringSafe(baseRoute?.presetId) || "ruta_manual_v1",
      routeName: toStringSafe(baseRoute?.routeName) || "Ruta manual",
      goals: customGoals,
    };
  }

  if (mapManagedPiano) {
    const mapConfig = getMapRouteConfig(student, baseRoute);
    return {
      id: mapConfig.routeTemplateId,
      routeName: toStringSafe(baseRoute?.routeName) || `Ruta de ${mapConfig.label}`,
      goals: [],
    };
  }
  const activeProcessKey = toStringSafe(
    currentProfileProcessKey || activeProcess?.processKey
  );
  const baseRouteProcessKey = toStringSafe(baseRoute?.processKey || "");
  const activeProcessHint = toStringSafe(
    firstNonEmpty(activeProcess?.detalle, activeProcess?.label, activeProcess?.arte)
  )
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  let forcedPreset = null;
  if (activeProcessHint.includes("canto")) {
    forcedPreset = ROUTE_PRESETS.canto;
  }
  if (
    !forcedPreset &&
    (activeProcessHint.includes("cello") ||
      activeProcessHint.includes("violoncello"))
  ) {
    forcedPreset = ROUTE_PRESETS.cello;
  }
  if (forcedPreset) return forcedPreset;

  const byId = toStringSafe(baseRoute?.presetId);
  const builtIn =
    byId &&
    (!activeProcessKey || baseRouteProcessKey === activeProcessKey)
      ? Object.values(ROUTE_PRESETS).find((preset) => preset.id === byId)
      : null;
  if (builtIn) return builtIn;

  const instrumentHints = [
    activeProcess?.detalle,
    activeProcess?.label,
    activeProcess?.arte,
    student?.instrumento,
    student?.programa,
    student?.area,
  ]
    .map((value) =>
      toStringSafe(value)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
    )
    .join(" ");

  if (instrumentHints.includes("piano")) {
    return ROUTE_PRESETS.piano;
  }
  if (instrumentHints.includes("canto")) {
    return ROUTE_PRESETS.canto;
  }
  if (instrumentHints.includes("cello") || instrumentHints.includes("violoncello")) {
    return ROUTE_PRESETS.cello;
  }

  const artKey = normalizeArtKey(student);
  if (ROUTE_PRESETS[artKey]) return ROUTE_PRESETS[artKey];
  if (routePresetCache.has(artKey)) return routePresetCache.get(artKey);

  const genericPreset = buildGenericRoutePreset(artKey, getTitleFromArtKey(artKey) || "Proceso");
  routePresetCache.set(artKey, genericPreset);
  return genericPreset;
}

function buildDefaultRouteState(student, baseRoute = {}) {
  const activeProcess = getActiveProcessContext(student);
  const selectedMap = getMapRouteConfig(student, baseRoute);
  if (isMapManagedRoute(baseRoute) && baseRoute.routeTemplateId === selectedMap.routeTemplateId &&
      baseRoute.progressEpoch === selectedMap.progressEpoch) {
    return buildMapPianoRouteState(student, baseRoute, activeProcess);
  }
  if (isMapPianoProcess(activeProcess) || isMapGuitarProcess(activeProcess) || isMapViolinProcess(activeProcess) || isMapBateriaProcess(activeProcess) || isMapUkeleleProcess(activeProcess) || isMapExploracionProcess(activeProcess)) {
    const mapConfig = getMapRouteConfig(student, baseRoute);
    return {
      ...(baseRoute && typeof baseRoute === "object" ? baseRoute : {}),
      managedByMap: true,
      mapUnavailable: true,
      mapErrorMessage:
        `La ruta publicada de ${mapConfig.label} todavía no se ha cargado desde Mapa de Experiencias.`,
      routeTemplateId: mapConfig.routeTemplateId,
      presetId: mapConfig.routeTemplateId,
      progressEpoch: mapConfig.progressEpoch,
      routeName: `Ruta de ${mapConfig.label}`,
      customGoals: [],
      experiences: [],
      completedGoalIds: [],
      activeGoalIds: [],
      history: [],
      milestones: [],
      processKey: toStringSafe(currentProfileProcessKey || activeProcess?.processKey),
      processLabel: firstNonEmpty(
        activeProcess?.label,
        activeProcess?.detalle,
        activeProcess?.arte
      ),
    };
  }
  const preset = resolveRoutePreset(student, baseRoute);
  const routeTemplateId =
    toStringSafe(baseRoute?.routeTemplateId) || normalizeArtKey(student);
  const routeComponents = getRouteComponentsForPreset(preset);
  const presetGoalIds = new Set(preset.goals.map((goal) => goal.id));
  const orphanCompletedGoalIds = Array.isArray(baseRoute?.completedGoalIds)
    ? [
        ...new Set(
          baseRoute.completedGoalIds
            .map((item) => toStringSafe(item))
            .filter((goalId) => goalId && !presetGoalIds.has(goalId))
        ),
      ]
    : [];
  if (orphanCompletedGoalIds.length) {
    console.warn(
      "La ruta tiene objetivos completados que ya no existen en la plantilla activa.",
      {
        routeTemplateId,
        orphanCompletedGoalIds,
      }
    );
  }
  const completedGoalIds = Array.isArray(baseRoute?.completedGoalIds)
    ? [
        ...new Set(
          baseRoute.completedGoalIds
            .map((item) => toStringSafe(item))
            .filter((goalId) => goalId && presetGoalIds.has(goalId))
        ),
      ]
    : [];

  const history = Array.isArray(baseRoute?.history)
    ? baseRoute.history
        .map((entry) => ({
          goalId: toStringSafe(entry?.goalId),
          title: toStringSafe(entry?.title),
          component: toStringSafe(entry?.component),
          experience: Number(entry?.experience) || 1,
          completedAt: entry?.completedAt || null,
        }))
        .filter((entry) => entry.goalId)
        .filter((entry) => presetGoalIds.has(entry.goalId))
    : [];

  const experience = deriveCurrentExperience(completedGoalIds, preset);
  const progress = buildRouteProgress(completedGoalIds, preset);
  const nextByComponent = getNextGoalsByComponent(
    completedGoalIds,
    preset,
    routeComponents
  );

  return {
    ...(baseRoute && typeof baseRoute === "object" ? baseRoute : {}),
    routeTemplateId,
    areaKey: toStringSafe(baseRoute?.areaKey) || routeTemplateId,
    instrumentKey: toStringSafe(baseRoute?.instrumentKey) || routeTemplateId,
    presetId: preset.id,
    routeName: preset.routeName,
    customGoals: normalizeManualRouteGoals(baseRoute?.customGoals),
    experienceDescriptions: normalizeExperienceDescriptions(
      baseRoute?.experienceDescriptions
    ),
    processKey: toStringSafe(currentProfileProcessKey || activeProcess?.processKey),
    processLabel: firstNonEmpty(
      activeProcess?.label,
      activeProcess?.detalle,
      activeProcess?.arte
    ),
    focusArea:
      getReadableValue(
        activeProcess?.label ||
          activeProcess?.detalle ||
          activeProcess?.arte ||
          student.area ||
          student.instrumento ||
          student.programa,
        "Proceso general"
      ),
    completedGoalIds,
    history,
    currentExperience: experience,
    stage: `Experiencia ${experience}`,
    activeGoalIds: nextByComponent.map((goal) => goal.id),
    milestones: progress.milestones,
    recommendations: buildRouteRecommendations(nextByComponent, routeComponents),
    weeklyReviewStudentId: getStudentIdentity(student),
    updatedAt: getTimestamp(new Date().toISOString()) ? new Date().toISOString() : null,
  };
}

function buildMapPianoRouteState(student, baseRoute = {}, activeProcess = null) {
  const mapConfig = getMapRouteConfig(student, baseRoute);
  const experiences = Array.isArray(baseRoute?.experiences)
    ? baseRoute.experiences
    : [];
  const customGoals = normalizeManualRouteGoals(
    Array.isArray(baseRoute?.customGoals)
      ? baseRoute.customGoals
      : experiences.flatMap((experience) => experience?.skills || [])
  );
  const validGoalIds = new Set(customGoals.map((goal) => goal.id));
  const completedGoalIds = [
    ...new Set(
      (Array.isArray(baseRoute?.completedGoalIds)
        ? baseRoute.completedGoalIds
        : []
      )
        .map(toStringSafe)
        .filter((goalId) => goalId && validGoalIds.has(goalId))
    ),
  ];
  const history = (Array.isArray(baseRoute?.history) ? baseRoute.history : [])
    .map((entry) => ({
      goalId: toStringSafe(entry?.goalId),
      title: toStringSafe(entry?.title),
      component: toStringSafe(entry?.component),
      experience: Number(entry?.experience) || 1,
      completedAt: entry?.completedAt || null,
    }))
    .filter((entry) => entry.goalId && validGoalIds.has(entry.goalId));
  const progress = deriveMapGoalFocus(
    { ...baseRoute, experiences },
    completedGoalIds
  );
  const currentExperience = progress.currentExperience;
  const activeGoals = customGoals.filter((goal) =>
    progress.activeGoalIds.includes(goal.id)
  );

  return {
    ...(baseRoute && typeof baseRoute === "object" ? baseRoute : {}),
    managedByMap: true,
    routeTemplateId: mapConfig.routeTemplateId,
    areaKey: mapConfig.routeTemplateId,
    instrumentKey: mapConfig.routeTemplateId,
    presetId: mapConfig.routeTemplateId,
    progressEpoch: mapConfig.progressEpoch,
    curriculumRevision: toStringSafe(
      baseRoute?.curriculumRevision || baseRoute?.revision
    ),
    routeName: toStringSafe(baseRoute?.routeName) || `Ruta de ${mapConfig.label}`,
    customGoals,
    experiences,
    processKey: toStringSafe(
      baseRoute?.processKey || currentProfileProcessKey || activeProcess?.processKey
    ),
    processLabel: firstNonEmpty(
      baseRoute?.processLabel,
      activeProcess?.label,
      activeProcess?.detalle,
      activeProcess?.arte
    ),
    focusArea: mapConfig.label,
    completedGoalIds,
    additionalGoalIds: progress.additionalGoalIds,
    history,
    currentExperience: progress.currentExperienceOrder,
    currentExperienceId: progress.currentExperienceId,
    currentExperienceData: currentExperience,
    experience: progress.currentExperienceOrder || experiences.length,
    stage: progress.isComplete
      ? `Ruta de ${mapConfig.label} completada`
      : firstNonEmpty(
          currentExperience?.label,
          currentExperience?.name,
          progress.currentExperienceOrder
            ? `Experiencia ${progress.currentExperienceOrder}`
            : `Ruta de ${mapConfig.label}`
        ),
    activeGoalIds: progress.activeGoalIds,
    milestones: progress.milestones,
    recommendations: activeGoals.slice(0, 4).map((goal) => goal.title),
    weeklyReviewStudentId: getStudentIdentity(student),
    routeProgress: progress,
    updatedAt: baseRoute?.updatedAt || null,
  };
}

function buildStudentGoalsFromRoute(route = {}, student = null) {
  const preset = resolveRoutePreset(student, route);
  const completedIds = new Set(
    Array.isArray(route.completedGoalIds) ? route.completedGoalIds : []
  );
  const activeIds = new Set(Array.isArray(route.activeGoalIds) ? route.activeGoalIds : []);

  return preset.goals.map((goal) => ({
    id: goal.id,
    title: goal.title,
    component: goal.component,
    experience: goal.experience,
    description: goal.description,
    status: completedIds.has(goal.id)
      ? "completado"
      : activeIds.has(goal.id)
      ? "activo"
      : "bloqueado",
    progress: completedIds.has(goal.id) ? 100 : activeIds.has(goal.id) ? 50 : 0,
    updatedAt:
      route.history?.find((entry) => entry.goalId === goal.id)?.completedAt || null,
  }));
}

function normalizeManualRouteGoals(goals = []) {
  return (Array.isArray(goals) ? goals : [])
    .map((goal, index) => {
      const title = toStringSafe(goal?.title);
      if (!title) return null;

      const component = toLearningRouteComponentId(goal?.component || goal?.componentLabel);
      const componentLabel =
        toStringSafe(goal?.componentLabel) ||
        getTitleFromArtKey(component) ||
        toStringSafe(goal?.component) ||
        "General";

      return {
        id:
          toStringSafe(goal?.id) ||
          buildManualGoalId(component, title, index, {
            experience: Number(goal?.experience) || 1,
          }),
        component,
        componentLabel,
        section: toStringSafe(goal?.section || componentLabel),
        experience: Number(goal?.experience) || 1,
        order: Number(goal?.order) || index + 1,
        title,
        description: toStringSafe(goal?.description || `Ruta manual · ${componentLabel}`),
        goalId: toStringSafe(goal?.goalId || goal?.id),
        skillId: toStringSafe(goal?.skillId),
        experienceId: toStringSafe(goal?.experienceId),
        experienceOrder: Number(goal?.experienceOrder || goal?.experience) || 1,
        experienceLabel: toStringSafe(goal?.experienceLabel),
        experienceName: toStringSafe(goal?.experienceName),
        category: toStringSafe(goal?.category),
        achievement: toStringSafe(goal?.achievement),
        difficulty: toStringSafe(goal?.difficulty),
        note: toStringSafe(goal?.note),
        managedByMap: goal?.managedByMap === true,
      };
    })
    .filter(Boolean);
}

function normalizeExperienceDescriptions(descriptions = {}) {
  if (!descriptions || typeof descriptions !== "object") return {};

  return Object.entries(descriptions).reduce((acc, [key, value]) => {
    const experience = Number(key);
    const description = toStringSafe(value);
    if (Number.isFinite(experience) && experience > 0 && description) {
      acc[String(experience)] = description;
    }
    return acc;
  }, {});
}

function serializeManualRouteGoals(goals = []) {
  return normalizeManualRouteGoals(goals)
    .map((goal) =>
      [
        goal.componentLabel || goal.component || "General",
        goal.title,
        goal.experience || 1,
        goal.description || "",
      ].join(" | ")
    )
    .join("\n");
}

function parseManualRouteGoals(rawText = "", existingGoals = [], routeTemplateId = "") {
  const existingByIndex = Array.isArray(existingGoals) ? existingGoals : [];
  return String(rawText || "")
    .split(/\r?\n/)
    .map((line, index) => {
      const parts = line.split("|").map((part) => toStringSafe(part));
      const [
        componentRaw = "General",
        titleRaw = "",
        experienceRaw = "1",
        descriptionRaw = "",
      ] = parts;
      const title = titleRaw || componentRaw;
      if (!title) return null;

      const component = titleRaw ? toLearningRouteComponentId(componentRaw) : "general";
      const componentLabel = titleRaw ? componentRaw : "General";

      const experience = Number(experienceRaw) || 1;
      const existingGoal = existingByIndex[index] || null;

      return {
        id:
          toStringSafe(existingGoal?.id) ||
          buildManualGoalId(component, title, index, {
            routeTemplateId,
            experience,
          }),
        component,
        componentLabel,
        section: componentLabel,
        experience,
        order: index + 1,
        title,
        description:
          descriptionRaw ||
          toStringSafe(existingGoal?.description) ||
          `Ruta manual · ${componentLabel}`,
      };
    })
    .filter(Boolean);
}

function buildManualGoalId(component, title, index = 0, context = {}) {
  const safeComponent = toLearningRouteComponentId(component || "general");
  const safeTemplate = toStringSafe(context.routeTemplateId || "ruta")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const safeExperience = Number(context.experience) || 1;
  const safeIndex = String(index + 1).padStart(3, "0");

  return `${safeTemplate || "ruta"}_exp${safeExperience}_${safeComponent}_${safeIndex}`;
}

function getCurrentRouteTemplateId() {
  const state = getState();
  const studentId = getSelectedStudentId();
  const student =
    state?.profile?.byStudentId?.[studentId] ||
    state?.students?.byId?.[studentId] ||
    {};
  return normalizeArtKey(student);
}

function buildRouteProgress(completedGoalIds = [], preset) {
  const safePreset = preset || { goals: GUITAR_ROUTE_PRESET };
  const completed = new Set(completedGoalIds);
  const totalGoals = safePreset.goals.length;
  const completedGoals = safePreset.goals.filter((goal) =>
    completed.has(goal.id)
  ).length;

  const milestones = ROUTE_EXPERIENCES.map((experience) => {
    const goals = safePreset.goals.filter(
      (goal) => goal.experience === experience
    );
    const completedGoalsInExperience = goals.filter((goal) =>
      completed.has(goal.id)
    ).length;

    return {
      experience,
      total: goals.length,
      completed: completedGoalsInExperience,
      unlocked: experience <= deriveCurrentExperience(completedGoalIds, safePreset),
      done: completedGoalsInExperience === goals.length,
    };
  });

  return {
    totalGoals,
    completedGoals,
    percent: totalGoals ? Math.round((completedGoals / totalGoals) * 100) : 0,
    milestones,
  };
}

function deriveCurrentExperience(completedGoalIds = [], preset) {
  const safePreset = preset || { goals: GUITAR_ROUTE_PRESET };
  const completed = new Set(completedGoalIds);
  let current = 1;

  ROUTE_EXPERIENCES.forEach((experience) => {
    const goals = safePreset.goals.filter(
      (goal) => goal.experience === experience
    );
    const isDone = goals.length > 0 && goals.every((goal) => completed.has(goal.id));
    if (isDone) {
      current = Math.min(experience + 1, ROUTE_EXPERIENCES.length);
    }
  });

  return current;
}

function getNextGoalsByComponent(
  completedGoalIds = [],
  preset,
  components = ROUTE_COMPONENTS
) {
  const safePreset = preset || { goals: GUITAR_ROUTE_PRESET };
  const completed = new Set(completedGoalIds);

  return components
    .flatMap(({ id }) => {
      const componentGoals = safePreset.goals
        .filter((goal) => goal.component === id)
        .sort(compareRouteGoals);
      const sections = groupGoalsBySection(componentGoals);

      return sections
        .map((section) => section.goals.find((goal) => !completed.has(goal.id)))
        .filter(Boolean);
    })
    .filter(Boolean);
}

function buildRouteRecommendations(nextGoals = [], components = ROUTE_COMPONENTS) {
  return nextGoals.slice(0, 3).map((goal) => {
    return `Siguiente foco en ${getComponentLabel(goal.component, components)}: ${goal.title}`;
  });
}

function getComponentLabel(componentId, components = ROUTE_COMPONENTS) {
  return (
    components.find((component) => component.id === componentId)?.label ||
    ROUTE_COMPONENTS.find((component) => component.id === componentId)?.label ||
    "Componente"
  );
}

function getRouteComponentsForPreset(preset = null) {
  const goals = Array.isArray(preset?.goals) ? preset.goals : [];
  if (!goals.length) return ROUTE_COMPONENTS;

  const components = [];
  const seen = new Set();

  goals.forEach((goal) => {
    const componentId = toStringSafe(goal?.component);
    if (!componentId || seen.has(componentId)) return;
    seen.add(componentId);
    components.push({
      id: componentId,
      label:
        toStringSafe(goal?.componentLabel) ||
        ROUTE_COMPONENTS.find((item) => item.id === componentId)?.label ||
        `Componente ${componentId}`,
    });
  });

  return components.length ? components.sort(compareComponentsForDisplay) : ROUTE_COMPONENTS;
}

function compareRouteGoals(a = {}, b = {}) {
  const expDiff = Number(a?.experience || 0) - Number(b?.experience || 0);
  if (expDiff !== 0) return expDiff;
  const componentDiff = compareComponentsForDisplay(a, b);
  if (componentDiff !== 0) return componentDiff;
  return Number(a?.order || 0) - Number(b?.order || 0);
}

function groupGoalsBySection(goals = []) {
  const sectionMap = new Map();

  [...goals].sort(compareRouteGoals).forEach((goal) => {
    const sectionLabel = toStringSafe(goal?.section) || "General";
    const sectionKey = normalizeText(sectionLabel) || "general";
    if (!sectionMap.has(sectionKey)) {
      sectionMap.set(sectionKey, {
        key: sectionKey,
        label: sectionLabel,
        goals: [],
      });
    }
    sectionMap.get(sectionKey).goals.push(goal);
  });

  return [...sectionMap.values()];
}

function renderLearningRoute(student) {
  const access = resolveUserAccess(getState()?.auth?.user);
  const studentId = getStudentIdentity(student);
  const route = buildDefaultRouteState(student, getStudentRoute(studentId));
  if (isMapManagedRoute(route)) {
    return renderMapPianoLearningRoute(route, access);
  }
  const canEditRouteStructure = Boolean(access.canEditRouteStructure);
  const canUpdateRouteProgress = Boolean(access.canUpdateRouteProgress);
  const preset = resolveRoutePreset(student, route);
  const routeComponents = getRouteComponentsForPreset(preset);
  const progress = buildRouteProgress(route.completedGoalIds, preset);
  const history = Array.isArray(route.history) ? [...route.history].reverse() : [];
  const nextGoals = getNextGoalsByComponent(
    route.completedGoalIds,
    preset,
    routeComponents
  );
  const orderedGoals = [...(Array.isArray(preset?.goals) ? preset.goals : [])].sort(compareRouteGoals);
  const lastGoal = orderedGoals[orderedGoals.length - 1] || null;
  const totalSections = new Set(
    orderedGoals.map((goal) => toStringSafe(goal?.section)).filter(Boolean)
  ).size;
  const componentProgress = routeComponents.map((component) => {
    const goals = orderedGoals.filter((goal) => goal.component === component.id);
    const completed = goals.filter((goal) =>
      (route.completedGoalIds || []).includes(goal.id)
    ).length;
    const percent = goals.length ? Math.round((completed / goals.length) * 100) : 0;
    return {
      id: component.id,
      label: component.label,
      total: goals.length,
      completed,
      percent,
    };
  });
  const expanded = routeExpansionState.get(studentId) === true;
  const routeHistoryOpen = routeHistoryState.get(studentId) === true;
  const routeEditorOpen = routeEditorState.get(studentId) === true;

  return `
    <div class="route-overview">
      ${renderCurrentRouteGoals(route, preset, routeComponents, {
        canUpdateRouteProgress,
      })}

      <section class="route-overview__hero route-overview__hero--compact" ${expanded ? "" : "hidden"}>
        <div>
          <p class="route-overview__kicker">${escapeHtml(route.routeName || "Ruta de aprendizaje")}</p>
          <h3 class="route-overview__title">${escapeHtml(route.stage || "Experiencia 1")}</h3>
          <p class="route-overview__text">
            ${escapeHtml(`Resumen completo de la ruta y avance acumulado.`)}
          </p>
        </div>

        <div class="route-overview__stats">
          <article class="route-stat">
            <span class="route-stat__label">Progreso total</span>
            <strong class="route-stat__value">${escapeHtml(String(progress.percent))}%</strong>
          </article>
          <article class="route-stat">
            <span class="route-stat__label">Objetivos logrados</span>
            <strong class="route-stat__value">${escapeHtml(`${progress.completedGoals}/${progress.totalGoals}`)}</strong>
          </article>
        </div>
      </section>

      <section class="route-map" ${expanded ? "" : "hidden"}>
        ${progress.milestones
          .map(
            (milestone) => `
              <article class="route-map__step ${milestone.done ? "is-done" : milestone.unlocked ? "is-active" : ""}">
                <div class="route-map__dot"></div>
                <p class="route-map__label">Experiencia ${escapeHtml(String(milestone.experience))}</p>
                <p class="route-map__meta">${escapeHtml(`${milestone.completed}/${milestone.total} objetivos`)}</p>
              </article>
            `
          )
          .join("")}
      </section>

      <div class="route-secondary-actions">
        <button type="button" class="btn btn--ghost btn--sm" data-route-action="toggle-route-history">
          ${routeHistoryOpen ? "Ocultar logros" : "Ver logros"}
        </button>
        ${
          canEditRouteStructure
            ? `<button type="button" class="btn btn--ghost btn--sm" data-route-action="toggle-route-editor">
                ${routeEditorOpen ? "Cerrar editor" : "Editar ruta"}
              </button>`
            : ""
        }
      </div>

      <section class="route-journey-map">
        <article class="route-history-card">
          <p class="route-history-card__title">Mapa de avance</p>
          <p class="route-overview__text">
            ${escapeHtml(
              progress.percent >= 50
                ? `¡Excelente! Ya vas en ${progress.percent}% de la ruta total.`
                : `Vas en ${progress.percent}% de la ruta. Cada logro te acerca a la meta final.`
            )}
          </p>

          <div class="route-journey-track" aria-label="Hitos de avance de la ruta">
            <div class="route-journey-track__line"></div>
            ${[
              { label: "Inicio", threshold: 0 },
              { label: "Mitad", threshold: 50 },
              { label: "Meta", threshold: 100 },
            ]
              .map(
                (step) => `
                  <article class="route-journey-node ${progress.percent >= step.threshold ? "is-reached" : ""}">
                    <span class="route-journey-node__dot" aria-hidden="true"></span>
                    <p class="route-journey-node__label">${escapeHtml(step.label)}</p>
                    <p class="route-journey-node__meta">${escapeHtml(`${step.threshold}%`)}</p>
                  </article>
                `
              )
              .join("")}
          </div>
        </article>

        <article class="route-history-card">
          <p class="route-history-card__title">Progreso por componente</p>
          <div class="route-progress-list">
            ${componentProgress
              .map(
                (item) => `
                  <div class="route-progress-item">
                    <div class="route-progress-item__head">
                      <span class="route-progress-item__label">${escapeHtml(item.label)}</span>
                      <span class="route-progress-item__value">${escapeHtml(`${item.completed}/${item.total} · ${item.percent}%`)}</span>
                    </div>
                    <div class="route-progress-item__bar">
                      <span class="route-progress-item__fill" style="width: ${item.percent}%;"></span>
                    </div>
                  </div>
                `
              )
              .join("")}
          </div>
        </article>
      </section>

      <section class="route-history-grid">
        <article class="route-history-card">
          <p class="route-history-card__title">Alcance total de la ruta</p>
          <div class="route-focus-list">
            <div class="route-focus-item">
              <span class="route-focus-item__component">Tamaño de la ruta</span>
              <strong class="route-focus-item__title">${escapeHtml(`${progress.totalGoals} objetivos en ${totalSections || 1} bloques`)}</strong>
            </div>
            <div class="route-focus-item">
              <span class="route-focus-item__component">Último objetivo de referencia</span>
              <strong class="route-focus-item__title">${escapeHtml(lastGoal?.title || "No disponible")}</strong>
            </div>
          </div>
        </article>

        <article class="route-history-card">
          <p class="route-history-card__title">Siguientes focos</p>
          <div class="route-focus-list">
            ${
              nextGoals.length
                ? nextGoals
                    .map(
                      (goal) => `
                        <div class="route-focus-item">
                          <span class="route-focus-item__component">${escapeHtml(getComponentLabel(goal.component, routeComponents))}</span>
                          <strong class="route-focus-item__title">${escapeHtml(goal.title)}</strong>
                        </div>
                      `
                    )
                    .join("")
                : `<p class="route-history-card__empty">La ruta de ejemplo ya esta completa. Podemos ampliar mas experiencias cuando quieras.</p>`
            }
          </div>
        </article>
      </section>

      <section class="route-history-grid" ${routeHistoryOpen ? "" : "hidden"}>
        <article class="route-history-card route-history-card--wide">
          <p class="route-history-card__title">Objetivos logrados</p>
          ${
            history.length
              ? `<div class="route-log-list">
                  ${history
                    .map(
                      (entry) => `
                        <article class="route-log-item">
                          <p class="route-log-item__title">${escapeHtml(entry.title || "Objetivo completado")}</p>
                          <p class="route-log-item__meta">${escapeHtml(`${getComponentLabel(entry.component, routeComponents)} · Experiencia ${entry.experience} · ${formatDisplayDate(entry.completedAt)}`)}</p>
                        </article>
                      `
                    )
                    .join("")}
                </div>`
              : `<p class="route-history-card__empty">Aun no hay logros marcados. Cuando empieces a completar objetivos, aqui quedara el historial del proceso.</p>`
          }
        </article>
      </section>

      ${canEditRouteStructure ? renderManualRouteEditor(route, preset, routeEditorOpen, access) : ""}
    </div>
  `;
}

function renderMapPianoExperienceCard(experience = {}, route = {}, canUpdate = false) {
  const completedIds = new Set(route?.completedGoalIds || []);
  const currentExperienceId = toStringSafe(route?.currentExperienceId);
  const experienceId = toStringSafe(experience?.id);
  const skills = Array.isArray(experience?.skills) ? experience.skills : [];
  const completedGoals = skills.filter((goal) => completedIds.has(goal.id));
  const isCurrent = experienceId === currentExperienceId ||
    skills.some((goal) => (route.activeGoalIds || []).includes(goal.id));
  const done = skills.length > 0 && completedGoals.length === skills.length;
  const repertoire = experience?.personalRepertoire || {};
  const meta = [
    experience?.difficulty,
    experience?.estimatedDuration,
    experience?.suggestedAge,
  ]
    .map(toStringSafe)
    .filter(Boolean)
    .join(" · ");

  return `
    <details class="route-section-card ${done ? "is-done" : isCurrent ? "is-active" : ""}" ${isCurrent ? "open" : ""}>
      <summary class="route-section-card__summary">
        <span>${escapeHtml(
          [experience.label, experience.name]
            .map(toStringSafe)
            .filter(Boolean)
            .filter((value, index, values) => values.indexOf(value) === index)
            .join(" · ") || `Experiencia ${experience.order || ""}`
        )}</span>
        <span>${escapeHtml(`${completedGoals.length}/${skills.length} metas`)}</span>
      </summary>
      <div class="route-history-grid">
        <article class="route-history-card">
          <p class="route-history-card__title">Objetivo</p>
          <p class="route-overview__text">${escapeHtml(
            firstNonEmpty(
              experience.objective,
              experience.description,
              "Sin objetivo publicado."
            )
          )}</p>
          ${meta ? `<p class="route-log-item__meta">${escapeHtml(meta)}</p>` : ""}
        </article>
        <article class="route-history-card">
          <p class="route-history-card__title">Evidencia esperada</p>
          <p class="route-overview__text">${escapeHtml(
            experience.evidence || "Sin evidencia publicada."
          )}</p>
        </article>
      </div>
      ${
        repertoire.title || repertoire.focus || repertoire.evidence
          ? `
            <article class="route-history-card route-history-card--wide">
              <p class="route-history-card__title">Repertorio personal</p>
              ${repertoire.title ? `<p class="route-focus-item__title">${escapeHtml(repertoire.title)}</p>` : ""}
              ${repertoire.focus ? `<p class="route-overview__text"><strong>Foco:</strong> ${escapeHtml(repertoire.focus)}</p>` : ""}
              ${repertoire.evidence ? `<p class="route-overview__text"><strong>Evidencia:</strong> ${escapeHtml(repertoire.evidence)}</p>` : ""}
            </article>
          `
          : ""
      }
      <div class="route-section-list">
        ${
          skills.length
            ? [...skills]
                .sort(compareRouteGoals)
                .map((goal) => renderMapPianoGoalControl(goal, route, canUpdate))
                .join("")
            : `<p class="route-history-card__empty">Esta experiencia no tiene metas publicadas.</p>`
        }
      </div>
    </details>
  `;
}

function renderMapPianoLearningRoute(route = {}, access = {}) {
  if (route?.mapUnavailable === true) {
    return `<div class="route-overview">${renderMapPianoUnavailable(route)}</div>`;
  }

  const progress = getMapPianoProgress(route);
  const currentExperience = getMapPianoCurrentExperience(route);
  const canUpdate = Boolean(
    access?.canUpdateRouteProgress && route?.progressIdentityReady === true
  );
  const experiences = Array.isArray(route?.experiences) ? route.experiences : [];

  return `
    <div class="route-overview">
      ${renderMapPianoIdentityNotice(route)}
      ${renderWeeklyReview(route)}
      <section class="route-overview__hero route-overview__hero--compact">
        <div>
          <p class="route-overview__kicker">Ruta oficial · Mapa de Experiencias</p>
          <h3 class="route-overview__title">${escapeHtml(route.routeName || "Ruta de Piano")}</h3>
          <p class="route-overview__text">${escapeHtml(
            route.routeDescription ||
              "El docente marca cada meta dominada. Técnica, teoría y repertorio avanzan por separado; cada experiencia se completa al lograr todas sus metas."
          )}</p>
        </div>
        <div class="route-overview__stats">
          <article class="route-stat">
            <span class="route-stat__label">Experiencias</span>
            <strong class="route-stat__value">${escapeHtml(
              `${progress.completedExperienceCount}/${progress.totalExperiences}`
            )}</strong>
          </article>
          <article class="route-stat">
            <span class="route-stat__label">Metas logradas</span>
            <strong class="route-stat__value">${escapeHtml(
              `${progress.completedGoals}/${progress.totalGoals}`
            )}</strong>
          </article>
          <article class="route-stat">
            <span class="route-stat__label">Progreso total</span>
            <strong class="route-stat__value">${escapeHtml(String(progress.percent))}%</strong>
          </article>
        </div>
      </section>

      <section class="route-current">
        <header class="route-current__header">
          <div>
            <p class="route-overview__kicker">Primera experiencia por completar</p>
            <h3 class="route-current__title">${escapeHtml(
              progress.isComplete
                ? "Ruta de Piano completada"
                : firstNonEmpty(
                    currentExperience?.label,
                    currentExperience?.name,
                    "Experiencia actual"
                  )
            )}</h3>
            ${
              currentExperience?.name &&
              currentExperience.name !== currentExperience.label
                ? `<p class="route-overview__text">${escapeHtml(currentExperience.name)}</p>`
                : ""
            }
          </div>
          <button type="button" class="btn btn--ghost btn--sm" data-route-action="refresh-route">
            Actualizar desde Mapa
          </button>
        </header>
        ${
          currentExperience
            ? `
              <div class="route-history-grid">
                <article class="route-history-card">
                  <p class="route-history-card__title">Objetivo</p>
                  <p class="route-overview__text">${escapeHtml(
                    firstNonEmpty(
                      currentExperience.objective,
                      currentExperience.description,
                      "Sin objetivo publicado."
                    )
                  )}</p>
                </article>
                <article class="route-history-card">
                  <p class="route-history-card__title">Evidencia esperada</p>
                  <p class="route-overview__text">${escapeHtml(
                    currentExperience.evidence || "Sin evidencia publicada."
                  )}</p>
                </article>
              </div>
            `
            : `<p class="route-component-card__done">Todas las experiencias y metas están completadas.</p>`
        }
      </section>

      ${!progress.isComplete ? renderMapComponentGoals(route, canUpdate) : ""}
      <section class="route-map" aria-label="Mapa dinámico de experiencias">
        ${progress.milestones
          .map(
            (milestone) => `
              <article class="route-map__step ${milestone.done ? "is-done" : milestone.unlocked ? "is-active" : ""}">
                <div class="route-map__dot"></div>
                <p class="route-map__label">${escapeHtml(
                  milestone.label || `Experiencia ${milestone.experience}`
                )}</p>
                <p class="route-map__meta">${escapeHtml(
                  `${milestone.completed}/${milestone.total} metas`
                )}</p>
              </article>
            `
          )
          .join("")}
      </section>

      <section class="route-component-card">
        <header class="route-component-card__header">
          <div>
            <p class="route-component-card__eyebrow">Ruta completa</p>
            <h3 class="route-component-card__title">${escapeHtml(
              `${experiences.length} experiencias publicadas`
            )}</h3>
          </div>
          <span class="route-component-card__count">${escapeHtml(
            `${progress.completedExperienceCount}/${progress.totalExperiences}`
          )}</span>
        </header>
        <div class="route-section-list">
          ${experiences
            .map((experience) =>
              renderMapPianoExperienceCard(experience, route, canUpdate)
            )
            .join("")}
        </div>
      </section>
    </div>
  `;
}

function renderCurrentRouteGoals(route = {}, preset = {}, components = [], permissions = {}) {
  const canUpdateRouteProgress = Boolean(permissions.canUpdateRouteProgress);
  const completedIds = new Set(
    Array.isArray(route.completedGoalIds) ? route.completedGoalIds : []
  );
  const currentByComponent = components.flatMap(component => {
    const goals = (preset?.goals || GUITAR_ROUTE_PRESET)
      .filter(goal => goal.component === component.id)
      .sort(compareRouteGoals);
    const bySection = preset?.id === "canto_ruta_v1" && component.id === "tecnico";
    const groups = bySection ? groupGoalsBySection(goals) : [{ goals }];
    return groups.filter(group => group.goals.length).map(group => ({
      component: bySection ? { ...component, label: group.label || group.section || group.goals[0].section } : component,
      nextGoal: group.goals.find(goal => !completedIds.has(goal.id)) || null,
      completed: group.goals.filter(goal => completedIds.has(goal.id)).length,
      total: group.goals.length,
    }));
  });

  return `
    ${renderWeeklyReview(route, preset.goals || [])}
    <section class="route-current">
      <header class="route-current__header">
        <div>
          <p class="route-overview__kicker">${escapeHtml(route.routeName || "Ruta de aprendizaje")}</p>
          <h3 class="route-current__title">Objetivos actuales por categoria</h3>
        </div>
        <span class="route-current__stage">${escapeHtml(route.stage || "Experiencia 1")} · ${escapeHtml(`${currentByComponent.filter((item) => item.nextGoal).length} activos`)}</span>
      </header>

      <div class="route-current__grid">
        ${
          currentByComponent.length
            ? currentByComponent
                .map(
                  ({ component, nextGoal, completed, total }) => `
                    <article class="route-current-card ${nextGoal ? "" : "is-complete"}">
                      <div class="route-current-card__head">
                        <span class="route-current-card__label">${escapeHtml(component.label)}</span>
                        <span class="route-current-card__count">${escapeHtml(`${completed}/${total}`)}</span>
                      </div>
                      ${
                        nextGoal
                          ? `
                            <label class="route-goal-check route-goal-check--compact">
                              <input
                                type="checkbox"
                                data-route-goal-check="${escapeHtml(nextGoal.id)}"
                                ${!canUpdateRouteProgress ? "disabled" : ""}
                              />
                              <span class="route-goal-check__body">
                                <span class="route-goal-check__title">${escapeHtml(nextGoal.title)}</span>
                                <span class="route-goal-check__text">${escapeHtml(nextGoal.description || "")}</span>
                                <span class="route-goal-check__meta">${escapeHtml(`Experiencia ${nextGoal.experience}`)}</span>
                              </span>
                            </label>
                          `
                          : `<p class="route-current-card__done">Categoria completada.</p>`
                      }
                    </article>
                  `
                )
                .join("")
            : `<p class="route-history-card__empty">No hay objetivos configurados para esta ruta.</p>`
        }
      </div>
    </section>
  `;
}

function renderRouteComponentCard(component, route = {}, preset, permissions = {}) {
  const canUpdateRouteProgress = Boolean(permissions.canUpdateRouteProgress);
  const completedIds = new Set(
    Array.isArray(route.completedGoalIds) ? route.completedGoalIds : []
  );
  const goals = (preset?.goals || GUITAR_ROUTE_PRESET).filter(
    (goal) => goal.component === component.id
  );
  const sections = groupGoalsBySection(goals);
  const activeSections = sections
    .map((section) => ({
      ...section,
      nextGoal: section.goals.find((goal) => !completedIds.has(goal.id)) || null,
      completedGoals: section.goals.filter((goal) => completedIds.has(goal.id)),
    }))
    .filter((section) => section.goals.length);
  const completedGoals = goals.filter((goal) => completedIds.has(goal.id));
  const pendingSectionsCount = activeSections.filter((section) => section.nextGoal).length;

  return `
    <article class="route-component-card">
      <header class="route-component-card__header">
        <div>
          <p class="route-component-card__eyebrow">${escapeHtml(component.label)}</p>
          <h3 class="route-component-card__title">${escapeHtml(
            pendingSectionsCount
              ? `${pendingSectionsCount} categorias con avance disponible`
              : "Componente consolidado"
          )}</h3>
        </div>
        <span class="route-component-card__count">${escapeHtml(`${completedGoals.length}/${goals.length}`)}</span>
      </header>

      <div class="route-section-list">
        ${activeSections
          .map(
            (section) => `
              <details class="route-section-card" ${section.nextGoal ? "open" : ""}>
                <summary class="route-section-card__summary">
                  <span>${escapeHtml(section.label)}</span>
                  <span>${escapeHtml(`${section.completedGoals.length}/${section.goals.length}`)}</span>
                </summary>
                ${
                  section.nextGoal
                    ? `
                      <label class="route-goal-check">
                        <input
                          type="checkbox"
                          data-route-goal-check="${escapeHtml(section.nextGoal.id)}"
                          ${!canUpdateRouteProgress ? "disabled" : ""}
                        />
                        <span class="route-goal-check__body">
                          <span class="route-goal-check__title">${escapeHtml(section.nextGoal.title)}</span>
                          <span class="route-goal-check__text">${escapeHtml(section.nextGoal.description || "")}</span>
                          <span class="route-goal-check__meta">${escapeHtml(`Experiencia ${section.nextGoal.experience}`)}</span>
                        </span>
                      </label>
                    `
                    : `
                      <p class="route-component-card__done">
                        Todos los objetivos de esta categoria ya fueron logrados.
                      </p>
                    `
                }

                <div class="route-component-card__history">
                  <p class="route-component-card__history-title">Logrados en ${escapeHtml(section.label)}</p>
                  ${
                    section.completedGoals.length
                      ? section.completedGoals
                          .map(
                            (goal) => `
                              <span class="route-achievement-chip">
                                <span>${escapeHtml(goal.title)}</span>
                                ${
                                  canUpdateRouteProgress
                                    ? `
                                      <button
                                        type="button"
                                        class="route-achievement-chip__undo"
                                        data-route-goal-undo="${escapeHtml(goal.id)}"
                                        aria-label="Quitar objetivo logrado: ${escapeHtml(goal.title)}"
                                        title="Quitar logro"
                                      >
                                        ×
                                      </button>
                                    `
                                    : ""
                                }
                              </span>
                            `
                          )
                          .join("")
                      : `<span class="route-achievement-chip route-achievement-chip--muted">Aun sin logros marcados</span>`
                  }
                </div>
              </details>
            `
          )
          .join("")}
      </div>
    </article>
  `;
}

function renderManualRouteEditor(route = {}, preset = {}, expanded = false, access = {}) {
  if (!access.canEditRouteStructure) return "";
  const goals = normalizeManualRouteGoals(route.customGoals).length
    ? normalizeManualRouteGoals(route.customGoals)
    : normalizeManualRouteGoals(preset.goals);
  const groupedGoals = groupGoalsByExperienceAndComponent(goals);
  const experienceDescriptions = normalizeExperienceDescriptions(
    route.experienceDescriptions
  );

  return `
    <section class="route-manual-editor" ${expanded ? "" : "hidden"}>
      <header class="route-manual-editor__header">
        <div>
          <p class="route-history-card__title">Editor general de ruta</p>
          <p class="route-overview__text">
            Los cambios se aplican a todos los estudiantes de esta area o instrumento.
          </p>
        </div>
        <button
          type="button"
          class="btn btn--secondary btn--sm"
          data-route-action="save-manual-route"
        >
          Guardar ruta
        </button>
      </header>
      <div class="route-structure-builder" aria-label="Constructor visual de ruta">
        ${groupedGoals
          .map(
            (experienceGroup) => `
              <article class="route-structure-builder__experience">
                <h4 class="route-structure-builder__title">Experiencia ${escapeHtml(String(experienceGroup.experience))}</h4>
                <label class="route-structure-builder__goal">
                  <span>Descripcion general de la experiencia</span>
                  <textarea
                    data-route-experience-description
                    data-route-experience="${escapeHtml(String(experienceGroup.experience))}"
                    rows="2"
                  >${escapeHtml(experienceDescriptions[String(experienceGroup.experience)] || "")}</textarea>
                </label>
                <div class="route-structure-builder__components">
                  ${experienceGroup.components
                    .map(
                      (componentGroup) => `
                        <details class="route-structure-builder__component">
                          <summary class="route-structure-builder__component-toggle">
                            <span class="route-structure-builder__component-title">${escapeHtml(componentGroup.label)}</span>
                            <span class="route-structure-builder__component-count">${escapeHtml(`${componentGroup.goals.length} objetivos`)}</span>
                          </summary>
                          <div class="route-structure-builder__goal-list">
                            ${componentGroup.goals
                              .map(
                                (goal) => `
                                  <label class="route-structure-builder__goal">
                                    <span>Objetivo ${escapeHtml(String(goal.goalNumber || 1))}</span>
                                    <input
                                      type="text"
                                      data-route-visual-goal
                                      data-route-goal-id="${escapeHtml(goal.id)}"
                                      data-route-goal-component="${escapeHtml(goal.componentLabel || goal.component || "General")}"
                                      data-route-goal-experience="${escapeHtml(String(goal.experience || 1))}"
                                      value="${escapeHtml(goal.title)}"
                                    />
                                  </label>
                                  <label class="route-structure-builder__goal">
                                    <span>Descripcion del objetivo ${escapeHtml(String(goal.goalNumber || 1))}</span>
                                    <textarea
                                      data-route-visual-goal-description
                                      data-route-goal-id="${escapeHtml(goal.id)}"
                                      rows="2"
                                    >${escapeHtml(goal.description || "")}</textarea>
                                  </label>
                                `
                              )
                              .join("")}
                          </div>
                        </details>
                      `
                    )
                    .join("")}
                </div>
              </article>
            `
          )
          .join("")}
      </div>
      <textarea
        class="route-manual-editor__textarea"
        data-route-goals-editor
        data-route-goals-original="${escapeHtml(serializeManualRouteGoals(goals))}"
        rows="10"
        spellcheck="false"
      >${escapeHtml(serializeManualRouteGoals(goals))}</textarea>
    </section>
  `;
}

function groupGoalsByExperienceAndComponent(goals = []) {
  const orderedGoals = normalizeManualRouteGoals(goals).sort((a, b) => {
    const expDiff = Number(a.experience || 0) - Number(b.experience || 0);
    if (expDiff !== 0) return expDiff;
    const componentDiff = compareComponentsForDisplay(a, b);
    if (componentDiff !== 0) return componentDiff;
    return Number(a.order || 0) - Number(b.order || 0);
  });
  const experienceMap = new Map();

  orderedGoals.forEach((goal, index) => {
    const experience = Number(goal.experience) || 1;
    if (!experienceMap.has(experience)) {
      experienceMap.set(experience, new Map());
    }
    const componentMap = experienceMap.get(experience);
    const componentKey = goal.component || "general";
    if (!componentMap.has(componentKey)) {
      componentMap.set(componentKey, {
        label: goal.componentLabel || getComponentLabel(componentKey),
        goals: [],
      });
    }
    componentMap.get(componentKey).goals.push({
      ...goal,
      goalNumber: index + 1,
    });
  });

  return [...experienceMap.entries()].map(([experience, componentMap]) => ({
    experience,
    components: [...componentMap.values()].sort(compareComponentsForDisplay),
  }));
}

function getManualGoalsFromVisualEditor() {
  const inputs = Array.from(
    viewRoot?.querySelectorAll("[data-route-visual-goal]") || []
  );

  return inputs
    .map((input, index) => {
      const title = toStringSafe(input.value);
      if (!title) return null;

      const componentLabel =
        toStringSafe(input.getAttribute("data-route-goal-component")) || "General";
      const experience =
        Number(input.getAttribute("data-route-goal-experience")) || 1;
      const component = toLearningRouteComponentId(componentLabel);
      const goalId = toStringSafe(input.getAttribute("data-route-goal-id"));
      const descriptionInput = Array.from(
        viewRoot?.querySelectorAll("[data-route-visual-goal-description]") || []
      ).find(
        (item) => toStringSafe(item.getAttribute("data-route-goal-id")) === goalId
      );
      const description =
        toStringSafe(descriptionInput?.value) || `Ruta manual · ${componentLabel}`;

      return {
        id:
          goalId ||
          buildManualGoalId(component, title, index, {
            routeTemplateId: getCurrentRouteTemplateId(),
            experience,
          }),
        component,
        componentLabel,
        section: componentLabel,
        experience,
        order: index + 1,
        title,
        description,
      };
    })
    .filter(Boolean);
}

function getExperienceDescriptionsFromVisualEditor() {
  const inputs = Array.from(
    viewRoot?.querySelectorAll("[data-route-experience-description]") || []
  );

  return inputs.reduce((acc, input) => {
    const experience = Number(input.getAttribute("data-route-experience"));
    const description = toStringSafe(input.value);
    if (Number.isFinite(experience) && experience > 0 && description) {
      acc[String(experience)] = description;
    }
    return acc;
  }, {});
}

const pendingGoalChanges = new Set();

async function changeLearningGoal(student, goalId, completed, control) {
  const studentId = getStudentIdentity(student);
  const processKey = currentProfileProcessKey;
  const context = `${studentId}:${processKey}`;
  const controls = "[data-route-goal-check], [data-route-goal-undo]";
  const resetCheckbox = () => { if (completed) control.checked = false; };
  if (!studentId || pendingGoalChanges.has(context) ||
      !resolveUserAccess(getState()?.auth?.user).canUpdateRouteProgress) {
    resetCheckbox();
    return;
  }

  const route = buildDefaultRouteState(student, getStudentRoute(studentId));
  if (isMapManagedRoute(route) && route.progressIdentityReady !== true) {
    resetCheckbox();
    setAppError(route.progressIdentityMessage || "Confirma la identidad del estudiante antes de guardar el objetivo.");
    return;
  }
  const goal = (resolveRoutePreset(student, route)?.goals || GUITAR_ROUTE_PRESET).find(item => item.id === goalId);
  if (!goal) {
    resetCheckbox();
    return;
  }
  const entry = {
    goalId, title: goal.title, component: goal.component, experience: goal.experience,
    completedAt: new Date().toISOString(),
  };
  const root = viewRoot;
  const buttons = [...(root?.querySelectorAll(controls) || [])].filter(item => !item.disabled);
  const isSameProcess = () => currentProfileStudentKey === studentId && currentProfileProcessKey === processKey;
  pendingGoalChanges.add(context);
  buttons.forEach(item => { item.disabled = true; });
  clearAppError();
  try {
    const saved = await persistLearningRouteProgress(student, route, { goalId, completed, entry });
    if (isSameProcess()) {
      routeLoadVersion += 1;
      setStudentRoute(studentId, saved);
      setStudentGoals(studentId, buildStudentGoalsFromRoute(saved, student));
      showSuccess(completed ? "Objetivo logrado y guardado." : "Objetivo devuelto a pendientes.");
    }
  } catch (error) {
    resetCheckbox();
    if (isSameProcess()) setAppError(error?.message || "No se pudo guardar el objetivo. Intenta de nuevo.");
  } finally {
    pendingGoalChanges.delete(context);
    buttons.forEach(item => { if (item.isConnected) item.disabled = false; });
  }
}

async function saveManualLearningRoute(student) {
  const studentId = getStudentIdentity(student);
  if (!studentId) return;

  const access = resolveUserAccess(getState()?.auth?.user);
  if (!access.canEditRouteStructure) return;

  const currentRoute = buildDefaultRouteState(student, getStudentRoute(studentId));
  if (isMapManagedRoute(currentRoute) || isActiveMapPianoStudent(student)) {
    setAppError(
      "La ruta de Piano se administra únicamente desde Mapa de Experiencias."
    );
    return;
  }
  const routePreset = resolveRoutePreset(student, currentRoute);
  const visualGoals = getManualGoalsFromVisualEditor();
  const textarea = viewRoot?.querySelector("[data-route-goals-editor]");
  const rawManualText = textarea?.value || "";
  const originalManualText = textarea?.getAttribute("data-route-goals-original") || "";
  const manualGoals =
    rawManualText !== originalManualText
      ? parseManualRouteGoals(
          rawManualText,
          normalizeManualRouteGoals(currentRoute.customGoals).length
            ? normalizeManualRouteGoals(currentRoute.customGoals)
            : normalizeManualRouteGoals(routePreset?.goals || []),
          currentRoute.routeTemplateId
        )
      : visualGoals;
  const experienceDescriptions = getExperienceDescriptionsFromVisualEditor();

  if (!manualGoals.length) {
    setAppError("La ruta manual necesita al menos un objetivo.");
    return;
  }

  const validGoalIds = new Set(manualGoals.map((goal) => goal.id));
  const completedGoalIds = (currentRoute.completedGoalIds || []).filter((goalId) =>
    validGoalIds.has(goalId)
  );
  const history = (currentRoute.history || []).filter((entry) =>
    validGoalIds.has(toStringSafe(entry?.goalId))
  );
  const nextRoute = buildDefaultRouteState(student, {
    ...currentRoute,
    presetId: currentRoute.routeTemplateId || "ruta_manual_v1",
    routeName: currentRoute.routeName || `Ruta de aprendizaje - ${currentRoute.focusArea || "Proceso"}`,
    customGoals: manualGoals,
    experienceDescriptions,
    completedGoalIds,
    history,
  });

  const previousGoals = buildStudentGoalsFromRoute(currentRoute, student);

  clearAppError();
  setStudentRoute(studentId, nextRoute);
  setStudentGoals(studentId, buildStudentGoalsFromRoute(nextRoute, student));

  try {
    const savedRoute = await persistLearningRouteStructure(student, nextRoute);
    setStudentRoute(studentId, savedRoute);
    setStudentGoals(studentId, buildStudentGoalsFromRoute(savedRoute, student));
  } catch (error) {
    console.error("Error guardando ruta manual:", error);
    setStudentRoute(studentId, currentRoute);
    setStudentGoals(studentId, previousGoals);
    setAppError(error?.message || "No se pudo guardar la ruta manual.");
  }
}

function toggleRouteExpanded(student, triggerButton) {
  const studentId = getStudentIdentity(student);
  if (!studentId) return;

  const nextValue = !(routeExpansionState.get(studentId) === true);
  routeExpansionState.set(studentId, nextValue);
  if (nextValue) {
    historyExpansionState.set(studentId, false);
  }

  const routeContainer = viewRoot?.querySelector("#profile-route-content");
  if (routeContainer) {
    routeContainer.innerHTML = renderLearningRoute(student);
  }

  applyProfileFocusLayout(student);

  if (triggerButton) {
    triggerButton.textContent = nextValue
      ? "Ocultar avance detallado"
      : "Ver avance detallado";
  }
}

function toggleRouteHistory(student) {
  const studentId = getStudentIdentity(student);
  if (!studentId) return;

  routeHistoryState.set(studentId, !(routeHistoryState.get(studentId) === true));
  rerenderRoutePanel(student);
}

function toggleRouteEditor(student) {
  const studentId = getStudentIdentity(student);
  if (!studentId) return;

  const route = buildDefaultRouteState(student, getStudentRoute(studentId));
  if (isMapManagedRoute(route) || isActiveMapPianoStudent(student)) {
    routeEditorState.set(studentId, false);
    setAppError(
      "La ruta de Piano se administra únicamente desde Mapa de Experiencias."
    );
    rerenderRoutePanel(student);
    return;
  }

  routeEditorState.set(studentId, !(routeEditorState.get(studentId) === true));
  rerenderRoutePanel(student);
}

function rerenderRoutePanel(student) {
  const routePreviewContainer = viewRoot?.querySelector("#profile-route-preview-content");
  if (routePreviewContainer) {
    routePreviewContainer.innerHTML = renderCurrentRoutePreview(student);
  }

  const routeContainer = viewRoot?.querySelector("#profile-route-content");
  if (routeContainer) {
    routeContainer.innerHTML = renderLearningRoute(student);
  }
}

function toggleHistoryExpanded(student, triggerButton, forceOpen = false) {
  const studentId = getStudentIdentity(student);
  if (!studentId) return;

  const nextValue = forceOpen
    ? true
    : !(historyExpansionState.get(studentId) === true);
  historyExpansionState.set(studentId, nextValue);
  if (nextValue) {
    routeExpansionState.set(studentId, false);
  }

  const historyContainer = viewRoot?.querySelector("#profile-history-content");
  if (historyContainer) {
    const state = getState();
    const bitacoras = getBitacorasFromState(student);
    historyContainer.innerHTML = renderLastBitacoraPreview(
      student,
      bitacoras,
      CONFIG,
      Boolean(state?.auth?.isAuthenticated)
    );
  }

  const allHistoryContainer = viewRoot?.querySelector("#profile-all-history-content");
  if (allHistoryContainer) {
    const state = getState();
    const bitacoras = getBitacorasFromState(student);
    allHistoryContainer.innerHTML = renderAllBitacorasPanel(
      student,
      bitacoras,
      CONFIG,
      Boolean(state?.auth?.isAuthenticated)
    );
  }

  openProfilePanel("bitacoras");

  if (triggerButton) {
    triggerButton.textContent = nextValue
      ? "Ocultar historial completo"
      : "Ver bitácoras completas";
  }
}

function applyProfileFocusLayout(student) {
  const studentId = getStudentIdentity(student);
  if (!studentId || !viewRoot) return;

  const isRouteFocus = routeExpansionState.get(studentId) === true;
  const isHistoryFocus = historyExpansionState.get(studentId) === true;

  const profileCard = viewRoot.querySelector(".profile-card");
  const profileLayout = viewRoot.querySelector(".profile-layout");
  const routePanel = viewRoot.querySelector(".route-panel");
  const profileSide = viewRoot.querySelector(".profile-side");
  const summaryCard = viewRoot.querySelector(".profile-summary");
  const historyCard = viewRoot.querySelector(".profile-history");
  const routeToggleButton = viewRoot.querySelector("[data-route-action='toggle-full']");

  if (
    !profileCard ||
    !profileLayout ||
    !routePanel ||
    !profileSide ||
    !summaryCard ||
    !historyCard
  ) {
    return;
  }

  if (isRouteFocus) {
    viewRoot.dataset.focusMode = "route";
    profileLayout.classList.add("profile-layout--route-focus");
    profileLayout.classList.remove("profile-layout--history-focus");
    profileCard.hidden = true;
    routePanel.hidden = false;
    profileSide.hidden = true;
    summaryCard.hidden = true;
    historyCard.hidden = true;
    if (routeToggleButton) routeToggleButton.textContent = "Ocultar avance detallado";
    return;
  }

  if (isHistoryFocus) {
    viewRoot.dataset.focusMode = "history";
    profileLayout.classList.remove("profile-layout--route-focus");
    profileLayout.classList.add("profile-layout--history-focus");
    profileCard.hidden = true;
    routePanel.hidden = true;
    profileSide.hidden = false;
    summaryCard.hidden = true;
    historyCard.hidden = false;
    if (routeToggleButton) routeToggleButton.textContent = "Ver avance detallado";
    return;
  }

  profileLayout.classList.remove("profile-layout--route-focus");
  profileLayout.classList.remove("profile-layout--history-focus");
  viewRoot.dataset.focusMode = "default";
  profileCard.hidden = false;
  routePanel.hidden = false;
  profileSide.hidden = false;
  summaryCard.hidden = false;
  historyCard.hidden = false;
  if (routeToggleButton) routeToggleButton.textContent = "Ver avance detallado";
}

async function reloadLearningRoute(student) {
  await ensureLearningRouteLoaded(student, { forceReload: true });

  const routePreviewContainer = viewRoot?.querySelector("#profile-route-preview-content");
  if (routePreviewContainer) {
    routePreviewContainer.innerHTML = renderCurrentRoutePreview(student);
  }

  const routeContainer = viewRoot?.querySelector("#profile-route-content");
  if (routeContainer) {
    routeContainer.innerHTML = renderLearningRoute(student);
  }
}

function renderHistoryPreview(student, items = [], config, isAuthenticated = true) {
  if (!isAuthenticated) {
    return `
      <div class="empty-state">
        <p class="empty-state__title">Historial protegido</p>
        <p class="empty-state__text">
          Inicia sesión con Google para consultar las bitácoras de este estudiante.
        </p>
      </div>
    `;
  }

  if (!Array.isArray(items) || !items.length) {
    return `
      <div class="empty-state">
        <p class="empty-state__title">Sin bitácoras</p>
        <p class="empty-state__text">
          ${escapeHtml(
            config?.text?.emptyBitacoras ||
              "Este estudiante aún no tiene bitácoras registradas."
          )}
        </p>
        <div class="empty-state__actions">
          <button
            type="button"
            class="btn btn--primary btn--sm"
            data-history-action="open-editor"
          >
            Crear primera bitácora
          </button>
          <button
            type="button"
            class="btn btn--ghost btn--sm"
            data-history-action="open-full-history"
          >
            Ver bitácoras completas
          </button>
          ${
            CONFIG?.features?.allowGroupBitacoras
              ? `
                <button
                  type="button"
                  class="btn btn--ghost btn--sm"
                  data-history-action="open-group-editor"
                >
                  Crear grupal
                </button>
              `
              : ""
          }
        </div>
      </div>
    `;
  }

  const sortedItems = sortBitacorasByDate(items);
  const latestItem = sortedItems[0] || null;
  const studentId = getStudentIdentity(student);
  const expanded = studentId ? historyExpansionState.get(studentId) === true : false;
  const latestItems = expanded ? sortedItems.slice(0, 8) : latestItem ? [latestItem] : [];
  const processOptions = normalizeStudentProcesses(student);

  return `
    <div class="history-preview-list">
      ${latestItems
        .map((item) => renderHistoryCard(item, processOptions))
        .join("")}
      <div class="empty-state__actions">
        <button
          type="button"
          class="btn btn--ghost btn--sm"
          data-history-action="toggle-full-history"
        >
          ${expanded ? "Ocultar historial completo" : "Ver bitácoras completas"}
        </button>
        <button
          type="button"
          class="btn btn--primary btn--sm"
          data-history-action="open-editor"
        >
          Nueva bitácora
        </button>
      </div>
    </div>
  `;
}

function renderHistoryCard(item, processOptions = [], options = {}) {
  const compact = Boolean(options.compact);
  const mode = normalizeMode(item.mode);
  const overrides = normalizeStudentOverrides(
    item.studentOverrides,
    item.studentIds || []
  );
  const overridesCount = Object.keys(overrides).length;
  const teacherName = getHistoryTeacherName(item);
  const selectedProcessKey = toStringSafe(
    item?.process?.processKey || item?.processKey
  );

  return `
    <article class="history-preview-card" data-history-card>
      <header class="history-preview-card__header">
        <div>
          <h3 class="history-preview-card__title">
            ${escapeHtml(item.titulo || "Sin título")}
          </h3>
          <p class="history-preview-card__date">
            ${escapeHtml(formatDisplayDate(item.fechaClase || item.createdAt))}
          </p>
        </div>

        <div class="history-preview-card__meta">
          <button
            type="button"
            class="btn btn--ghost btn--sm"
            data-history-action="edit-bitacora"
            data-bitacora-id="${escapeHtml(item.id || "")}"
          >
            Editar
          </button>
          <button
            type="button"
            class="btn btn--ghost btn--sm"
            data-history-action="delete-bitacora"
            data-bitacora-id="${escapeHtml(item.id || "")}"
          >
            Eliminar
          </button>
          <span class="badge">
            ${escapeHtml(mode === CONFIG.modes.group ? "Grupal" : "Individual")}
          </span>
          ${
            Array.isArray(item.studentRefs) && item.studentRefs.length > 1
              ? `<span class="badge badge--soft">${escapeHtml(`${item.studentRefs.length} estudiantes`)}</span>`
              : ""
          }
          ${
            overridesCount
              ? `<span class="badge badge--soft">${escapeHtml(`${overridesCount} ajuste${overridesCount === 1 ? "" : "s"}`)}</span>`
              : ""
          }
          ${
            teacherName
              ? `<span class="badge badge--soft">${escapeHtml(`Docente: ${teacherName}`)}</span>`
              : ""
          }
        </div>
      </header>

      ${
        compact
          ? ""
          : `<div class="history-preview-card__group" data-profile-save-scope="process:${escapeHtml(item.id)}">
              <p class="history-preview-card__group-title">Proceso</p>
              <div class="empty-state__actions">
                <select class="field__input" data-history-process-select>
                  <option value="">Sin categorizar</option>
                  ${renderHistoryProcessOptions(processOptions, selectedProcessKey)}
                </select>
                <input
                  type="time"
                  class="field__input"
                  aria-label="Hora de clase"
                  data-history-time-input
                  value="${escapeHtml(normalizeHistoryClassTime(item.horaClase || item.hora))}"
                />
                <button
                  type="button"
                  class="btn btn--ghost btn--sm"
                  data-history-action="assign-process"
                  data-bitacora-id="${escapeHtml(item.id)}"
                >
                  Guardar proceso
                </button>
                <p class="profile-save-message" data-profile-save-message role="status" aria-live="polite"></p>
              </div>
            </div>`
      }

      ${
        Array.isArray(item.etiquetas) && item.etiquetas.length
          ? `
            <div class="history-preview-card__tags">
              ${item.etiquetas
                .map((tag) => `<span class="badge">${escapeHtml(tag)}</span>`)
                .join("")}
            </div>
          `
          : ""
      }

      <p class="history-preview-card__text">
        ${escapeHtml(truncateText(item.contenido || "", 180))}
      </p>

      ${compact ? "" : renderHistoryOverrides(item, overrides)}

      ${
        Array.isArray(item.studentRefs) && item.studentRefs.length > 1
          ? `
            <div class="history-preview-card__group">
              <p class="history-preview-card__group-title">Incluye</p>
              <div class="history-preview-card__tags">
                ${item.studentRefs
                  .slice(0, 4)
                  .map(
                    (student) => `
                      <span class="badge badge--soft">
                        ${escapeHtml(student.name || student.id || "Estudiante")}
                      </span>
                    `
                  )
                  .join("")}
                ${
                  item.studentRefs.length > 4
                    ? `<span class="badge badge--soft">+${escapeHtml(item.studentRefs.length - 4)}</span>`
                    : ""
                }
              </div>
            </div>
          `
          : ""
      }
    </article>
  `;
}

function renderHistoryProcessOptions(processes = [], selectedKey = "") {
  return (Array.isArray(processes) ? processes : [])
    .map((process) => {
      const processKey = toStringSafe(process?.processKey);
      if (!processKey) return "";

      const processLabel = toStringSafe(
        process?.label ||
          process?.detalle ||
          process?.arte ||
          process?.programa ||
          "Proceso"
      );
      const selectedAttr = processKey === selectedKey ? " selected" : "";
      return `<option value="${escapeHtml(processKey)}"${selectedAttr}>${escapeHtml(processLabel)}</option>`;
    })
    .join("");
}

function renderHistorySection(label, value, options = {}) {
  const text = toStringSafe(value);
  if (!text) return "";

  const highlightClass = options.highlight ? " teaching-history-section--highlight" : "";
  return `
    <section class="teaching-history-section${highlightClass}">
      <p class="teaching-history-section__label">${escapeHtml(label)}</p>
      <p class="teaching-history-section__value">${escapeHtml(text)}</p>
    </section>
  `;
}

function renderHistoryListSection(label, values = [], component = "", resources = []) {
  const list = normalizeTags(values);
  if (!list.length) return "";

  return `
    <section class="teaching-history-section">
      <p class="teaching-history-section__label">${escapeHtml(label)}</p>
      <div class="teaching-history-card__chips">
        ${list.map((value) => {
          const resource = (Array.isArray(resources) ? resources : []).find(item =>
            item?.component === component && repairVisibleText(item.activity) === value
          );
          const links = (Array.isArray(resource?.links) ? resource.links : []).flatMap(link => {
            const url = safeResourceUrl(link?.url);
            return url ? [`<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.title || "Abrir recurso")} ↗</a>`] : [];
          });
          const activity = `<span class="badge badge--soft">${escapeHtml(value)}</span>`;
          if (!links.length) return activity;
          return `<div class="history-activity-resource">${activity}
            <div class="history-activity-resource__links">
              <strong>${escapeHtml(resource.title || "Recurso")}</strong>
              ${resource.note ? `<p>${escapeHtml(resource.note)}</p>` : ""}
              ${links.join("")}
            </div>
          </div>`;
        }).join("")}
      </div>
    </section>
  `;
}

function normalizeHistoryClassTime(value) {
  const safeValue = toStringSafe(value);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(safeValue) ? safeValue : "";
}

function renderProcessAssignmentControl(item, processOptions = [], selectedProcessKey = "") {
  return `
    <details class="teaching-history-process" data-profile-save-scope="process:${escapeHtml(item.id)}">
      <summary>Cambiar proceso</summary>
      <div class="teaching-history-process__body">
        <select class="field__input" data-history-process-select>
          <option value="">Sin categorizar</option>
          ${renderHistoryProcessOptions(processOptions, selectedProcessKey)}
        </select>
        <input
          type="time"
          class="field__input"
          aria-label="Hora de clase"
          data-history-time-input
          value="${escapeHtml(normalizeHistoryClassTime(item.horaClase || item.hora))}"
        />
        <button
          type="button"
          class="btn btn--ghost btn--sm"
          data-history-action="assign-process"
          data-bitacora-id="${escapeHtml(item.id)}"
        >
          Guardar proceso
        </button>
        <p class="profile-save-message" data-profile-save-message role="status" aria-live="polite"></p>
      </div>
    </details>
  `;
}

function getProcessDisplayLabel(process = {}) {
  return toStringSafe(
    process?.label ||
      process?.detalle ||
      process?.arte ||
      process?.programa ||
      process?.instrumento ||
      process?.processKey
  );
}

function getCurrentStudentOverride(item = {}, student = {}) {
  const studentIds = [
    getStudentIdentity(student),
    getStudentFallbackId(student),
    student?.id,
    student?.studentId,
    student?.studentKey,
    student?.email,
    student?.correo,
    student?.correoElectronico,
    student?.mail,
  ]
    .map(toStringSafe)
    .filter(Boolean);
  const allowedIds = normalizeStudentIds([
    ...(item.studentIds || []),
    ...studentIds,
  ]);
  const overrides = normalizeStudentOverrides(
    item.studentOverrides || item.overrides,
    allowedIds
  );

  for (const studentId of studentIds) {
    if (overrides[studentId]) return overrides[studentId];
  }

  return null;
}

function hasStudentOverrideContent(override = null) {
  if (!override) return false;
  return Boolean(
    toStringSafe(override.tareas) ||
      normalizeTags(override.etiquetas || []).length ||
      normalizeTags(override.componenteCorporal || []).length ||
      normalizeTags(override.componenteTecnico || []).length ||
      normalizeTags(override.componenteTeorico || []).length ||
      normalizeTags(override.componenteObras || []).length
  );
}

function hasStructuredHistoryContent(structuredContent = {}) {
  return Boolean(
    toStringSafe(structuredContent.docente) ||
      toStringSafe(structuredContent.tareas) ||
      normalizeTags(structuredContent.componenteCorporal || []).length ||
      normalizeTags(structuredContent.componenteTecnico || []).length ||
      normalizeTags(structuredContent.componenteTeorico || []).length ||
      normalizeTags(structuredContent.componenteObras || []).length
  );
}

function getHistoryTeacherName(item = {}) {
  const docentes = normalizeTags(item?.docentes || item?.docente || item?.process?.docente);
  if (docentes.length) return docentes.join(", ");

  return firstNonEmpty(
    item?.process?.docente,
    item?.author?.name,
    item?.author?.displayName,
    item?.author?.email
  );
}

function renderHistoryOverrides(item, overrides = {}) {
  const entries = Object.entries(overrides || {});
  if (!entries.length) return "";

  const studentNameById = new Map(
    (Array.isArray(item?.studentRefs) ? item.studentRefs : []).map((student) => [
      toStringSafe(student?.id),
      toStringSafe(student?.name),
    ])
  );

  const rows = entries
    .map(([studentId, data]) => {
      const tarea = toStringSafe(data?.tareas);
      const componenteCorporal = Array.isArray(data?.componenteCorporal)
        ? data.componenteCorporal
        : [];
      const componenteTecnico = Array.isArray(data?.componenteTecnico)
        ? data.componenteTecnico
        : [];
      const componenteTeorico = Array.isArray(data?.componenteTeorico)
        ? data.componenteTeorico
        : [];
      const componenteObras = Array.isArray(data?.componenteObras)
        ? data.componenteObras
        : [];
      const etiquetas = Array.isArray(data?.etiquetas) ? data.etiquetas : [];
      const hasAnyComponent =
        componenteCorporal.length ||
        componenteTecnico.length ||
        componenteTeorico.length ||
        componenteObras.length ||
        etiquetas.length;
      if (!tarea && !hasAnyComponent) return "";

      const studentName =
        studentNameById.get(toStringSafe(studentId)) ||
        toStringSafe(studentId) ||
        "Estudiante";

      return `
        <div class="history-preview-card__group">
          <p class="history-preview-card__group-title">Ajustes de ${escapeHtml(studentName)}</p>
          ${
            tarea
              ? `
                <p class="history-preview-card__group-title">Tareas/observaciones</p>
                <p class="history-preview-card__text">${escapeHtml(truncateText(tarea, 240))}</p>
              `
              : ""
          }
          ${renderOverrideSection("Componente corporal", componenteCorporal)}
          ${renderOverrideSection("Componente técnico", componenteTecnico)}
          ${renderOverrideSection("Componente teórico", componenteTeorico)}
          ${renderOverrideSection("Componente de obras", componenteObras)}
          ${renderOverrideSection("Complementario", etiquetas)}
        </div>
      `;
    })
    .filter(Boolean)
    .join("");

  if (!rows) return "";

  return `
    <section class="history-preview-card__overrides">
      ${rows}
    </section>
  `;
}

function renderOverrideSection(label, values = []) {
  if (!Array.isArray(values) || !values.length) return "";

  return `
    <p class="history-preview-card__group-title">${escapeHtml(label)}</p>
    <div class="history-preview-card__tags">
      ${values
        .map((value) => `<span class="badge badge--soft">${escapeHtml(value)}</span>`)
        .join("")}
    </div>
  `;
}

function syncAcademicRecordFromHistory(student, items = []) {
  const academicRecordId =
    resolveStudentAcademicRecordIdFromBitacoras(student, items);
  if (
    !academicRecordId ||
    academicRecordId === getStudentAcademicRecordId(student)
  ) {
    return;
  }

  const nextStudent = {
    ...student,
    academicRecordId,
  };
  updateStudentProfile(nextStudent);
  setSelectedStudent(nextStudent);
}

async function ensureStudentBitacorasLoaded(student) {
  const studentRef = getStudentIdentity(student);
  if (!studentRef) return;

  setBitacorasLoading(true);

  try {
    // Traemos todo el historial del estudiante. El filtro por proceso se resuelve
    // en UI para no perder registros importados que aún no traen processKey.
    const linkedStudentIds = getStudentLinkedIds(student);
    const response = await getBitacorasByStudentIds(linkedStudentIds);
    const items = normalizeBitacorasResponse(response);

    linkedStudentIds.forEach((linkedStudentId) => {
      setBitacorasForStudent(linkedStudentId, items);
    });
    if (currentProfileStudentKey === studentRef) syncAcademicRecordFromHistory(student, items);
    if (canEditProfileFields()) void synchronizeBitacoraRepertoire(items, getStudentAcademicRecordId(getStudentFromState(getState(), getStudentIdentity(student)) || student));
  } catch (error) {
    console.error("Error cargando bitácoras en profile:", error);
    setAppError(
      error?.message || "No se pudo cargar el historial del estudiante."
    );
  } finally {
    setBitacorasLoading(false);
  }
}

async function reloadHistory(student) {
  const studentRef = getStudentIdentity(student);
  if (!studentRef) return;

  setBitacorasLoading(true);

  try {
    clearAppError();

    // Mismo criterio que en la carga inicial: no filtrar por processKey en API.
    const linkedStudentIds = getStudentLinkedIds(student);
    const response = await getBitacorasByStudentIds(linkedStudentIds);
    const items = normalizeBitacorasResponse(response);

    linkedStudentIds.forEach((linkedStudentId) => {
      setBitacorasForStudent(linkedStudentId, items);
    });
    if (currentProfileStudentKey === studentRef) syncAcademicRecordFromHistory(student, items);
    if (canEditProfileFields()) void synchronizeBitacoraRepertoire(items, getStudentAcademicRecordId(getStudentFromState(getState(), getStudentIdentity(student)) || student));
  } catch (error) {
    console.error("Error recargando historial en profile:", error);
    setAppError(error?.message || "No se pudo recargar el historial.");
  } finally {
    setBitacorasLoading(false);
  }
}

async function assignProcessToBitacora(student, bitacoraId, processKey = "", classTime = "") {
  const safeBitacoraId = toStringSafe(bitacoraId);
  if (!safeBitacoraId) return;
  const feedbackStudentId = getStudentIdentity(student);
  const scope = `process:${safeBitacoraId}`;
  if (!profileSaveFeedback.begin(feedbackStudentId, scope)) return;
  refreshProfileSaveFeedback();

  try {
    clearAppError();
    assertProfileOnline();

    const currentItem = await getBitacoraById(safeBitacoraId, { fromServer: true });
    if (!currentItem) {
      throw new Error("No se encontró la bitácora para actualizar su proceso.");
    }

    const safeProcessKey = toStringSafe(processKey);
    const processOptions = normalizeStudentProcesses(student);
    const selectedProcess = safeProcessKey
      ? resolveStudentProcess(student, safeProcessKey) ||
        processOptions.find(
          (process) => toStringSafe(process?.processKey) === safeProcessKey
        ) ||
        null
      : null;
    const currentProcess = currentItem?.process || {};
    if (safeProcessKey && !selectedProcess) {
      throw new Error("El proceso seleccionado ya no está disponible. Recarga la ficha antes de guardar.");
    }

    const nextProcess = selectedProcess
      ? {
          processKey:
            toStringSafe(selectedProcess?.processKey) || safeProcessKey,
          processLabel: toStringSafe(
            selectedProcess?.label ||
              selectedProcess?.detalle ||
              selectedProcess?.arte
          ),
          area: toStringSafe(selectedProcess?.arte || selectedProcess?.area),
          modalidad: toStringSafe(selectedProcess?.modalidad),
          docente: toStringSafe(
            firstNonEmpty(
              currentProcess?.docente,
              currentItem?.author?.name,
              student?.docente,
              student?.teacher
            )
          ),
          sede: toStringSafe(selectedProcess?.sede),
          programa: toStringSafe(
            selectedProcess?.programa || selectedProcess?.instrumento
          ),
        }
      : {
          processKey: "",
          processLabel: "",
          area: "",
          modalidad: "",
          docente: toStringSafe(
            firstNonEmpty(
              currentProcess?.docente,
              currentItem?.author?.name,
              student?.docente,
              student?.teacher
            )
          ),
          sede: "",
          programa: "",
        };

    const assignmentMetadata = {
      ...(currentItem?.metadata || {}),
      manualProcessAssignment: true,
      manualProcessAssignedAt: new Date().toISOString(),
    };
    const sessionTime = normalizeHistoryClassTime(classTime);
    const sessionFields = sessionTime
      ? { horaClase: sessionTime, hora: sessionTime }
      : {};

    const group = isGroupBitacora(currentItem);
    const updateOptions = { preserveAuthor: true, expectedUpdatedAt: getTimestamp(currentItem.updatedAt) };
    let overrideKey = "";
    if (group) {
      overrideKey = resolveStudentOverrideKey(currentItem, student);
      if (!overrideKey) {
        throw new Error("No se pudo identificar al estudiante dentro de esta bitácora grupal.");
      }

      const existingOverrides = currentItem?.studentOverrides || currentItem?.overrides || {};
      const existingOverride = existingOverrides[overrideKey] || {};
      await updateBitacora(safeBitacoraId, {
        studentOverrides: {
          ...existingOverrides,
          [overrideKey]: {
            ...existingOverride,
            processKey: safeProcessKey,
          },
        },
        metadata: assignmentMetadata,
        ...sessionFields,
      }, updateOptions);
    } else {
      await updateBitacora(safeBitacoraId, {
        process: nextProcess,
        metadata: assignmentMetadata,
        ...sessionFields,
      }, updateOptions);
    }

    try {
      const confirmed = await getBitacoraById(safeBitacoraId, { fromServer: true });
      const savedProcess = group ? confirmed?.studentOverrides?.[overrideKey]?.processKey : confirmed?.process?.processKey;
      if (!confirmed || toStringSafe(savedProcess) !== safeProcessKey ||
        (sessionTime && normalizeHistoryClassTime(confirmed.horaClase) !== sessionTime)) {
        throw new Error("El proceso leído no coincide con lo enviado.");
      }
    } catch (error) {
      throw Object.assign(new Error("No pudimos confirmar el proceso guardado."), { code: "PROCESS_CONFIRMATION_FAILED", cause: error });
    }
    profileSaveFeedback.finish(feedbackStudentId, scope, "success", "Proceso guardado y verificado en Firebase.");
    await reloadHistory(student);
    renderReactiveBlocks(getState(), CONFIG, currentProfileStudentKey);
    showSuccess("Proceso guardado y verificado en Firebase.");
  } catch (error) {
    console.error("No se pudo actualizar el proceso de la bitácora:", error);
    const message = profileSaveErrorMessage(error);
    profileSaveFeedback.finish(feedbackStudentId, scope, "error", message);
    setAppError(message);
    showError(message, { duration: 7000 });
  } finally {
    refreshProfileSaveFeedback();
  }
}

function resolveStudentOverrideKey(item = {}, student = {}) {
  const itemStudentIds = normalizeStudentIds(item.studentIds || []);
  const candidates = [
    getStudentIdentity(student),
    getStudentFallbackId(student),
    student?.id,
    student?.studentId,
    student?.studentKey,
    student?.email,
    student?.correo,
    student?.correoElectronico,
    student?.mail,
  ]
    .map(toStringSafe)
    .filter(Boolean);
  const directMatch = candidates.find((candidate) => itemStudentIds.includes(candidate));
  if (directMatch) return directMatch;

  const studentName = normalizeText(getStudentName(student));
  return (item.studentRefs || []).find(
    (ref) => normalizeText(ref?.name) === studentName && itemStudentIds.includes(toStringSafe(ref?.id))
  )?.id || "";
}

async function handleDeleteBitacoraFromProfile(student, bitacoraId) {
  const safeBitacoraId = toStringSafe(bitacoraId);
  if (!safeBitacoraId) return;

  const source = getBitacorasFromState(student).find(
    (item) => toStringSafe(item.id || item.bitacoraId) === safeBitacoraId
  );
  const title = source?.titulo || source?.title || "esta bitacora";
  const dateLabel = formatDisplayDate(source?.fechaClase || source?.createdAt);
  const confirmed = window.confirm(
    [
      "Estas seguro de eliminar esta bitacora?",
      "",
      title ? `Bitacora: ${title}` : "",
      dateLabel ? `Fecha: ${dateLabel}` : "",
      "",
      "Esta accion no se puede deshacer.",
    ]
      .filter((line) => line !== "")
      .join("\n")
  );

  if (!confirmed) return;

  setBitacorasLoading(true);

  try {
    const deleted = await deleteBitacora(safeBitacoraId);
    const relatedStudentIds = normalizeStudentIds(
      deleted?.studentIds || source?.studentIds || [getStudentIdentity(student)]
    );

    relatedStudentIds.forEach((id) => {
      removeBitacoraForStudent(id, safeBitacoraId);
    });

    const fallbackId = getStudentFallbackId(student);
    if (fallbackId) {
      removeBitacoraForStudent(fallbackId, safeBitacoraId);
    }

    renderReactiveBlocks(getState(), CONFIG, currentProfileStudentKey);
  } catch (error) {
    console.error("Error eliminando bitacora:", error);
    setAppError(error?.message || "No se pudo eliminar la bitacora.");
  } finally {
    setBitacorasLoading(false);
  }
}

function isAdminUser(currentUser) {
  return resolveUserAccess(currentUser).role === CONFIG.roles.admin;
}

function openTextBitacorasImportModal(student) {
  if (!isAdminUser(getState()?.auth?.user)) {
    setAppError("Solo un administrador puede importar bitácoras desde texto.");
    return;
  }

  const existing = document.querySelector("[data-text-bitacoras-modal]");
  if (existing) existing.remove();

  const modalRoot = document.createElement("div");
  modalRoot.className = "text-bitacoras-modal-root";
  modalRoot.setAttribute("data-text-bitacoras-modal", "true");
  modalRoot.innerHTML = renderTextBitacorasImportModal();
  document.body.appendChild(modalRoot);

  const close = () => modalRoot.remove();
  const textarea = modalRoot.querySelector("#text-bitacoras-input");
  const fileInput = modalRoot.querySelector("#text-bitacoras-file");
  const processSelect = modalRoot.querySelector("#text-bitacoras-process");
  const preview = modalRoot.querySelector("#text-bitacoras-preview");
  const status = modalRoot.querySelector("#text-bitacoras-status");
  const progress = modalRoot.querySelector("[data-text-import-progress]");
  const progressBar = modalRoot.querySelector("[data-text-import-progress-bar]");
  const progressLabel = modalRoot.querySelector("[data-text-import-progress-label]");
  const saveBtn = modalRoot.querySelector("[data-text-import-save]");
  const analyzeBtn = modalRoot.querySelector("[data-text-import-analyze]");
  const clearBtn = modalRoot.querySelector("[data-text-import-clear]");
  const allowDuplicates = modalRoot.querySelector("#text-bitacoras-allow-duplicates");
  const aiBtn = modalRoot.querySelector("[data-text-import-ai]");
  const fileStatus = modalRoot.querySelector("[data-import-files]");
  const yearInput = modalRoot.querySelector("#text-import-year");
  const teacherInput = modalRoot.querySelector("#text-import-teacher");
  const studentsInput = modalRoot.querySelector("#text-import-students");
  let parsedItems = [];
  let pendingFiles = [];
  let aiRows = null;
  let busy = false;
  let previewValid = false;
  const setBusy = value => {
    busy = value;
    [saveBtn, analyzeBtn, aiBtn, clearBtn, allowDuplicates, textarea, fileInput, processSelect, yearInput, teacherInput, studentsInput].forEach(node => { if (node) node.disabled = value; });
    preview.querySelectorAll('input, textarea').forEach(node => { node.disabled = value || Boolean(aiRows?.[Number(node.dataset.importRow)]?.saved); });
    if (!value) saveBtn.disabled = !previewValid || !parsedItems.some(item => item.canSave && !item.saved && !item.excluded);
  };

  const setStatus = (message = "", type = "info") => {
    if (!status) return;
    status.textContent = message;
    status.dataset.type = type;
  };
  const setProgress = ({ current = 0, total = 0, created = 0, skipped = 0, visible = true } = {}) => {
    const percent = total ? Math.round((current / total) * 100) : 0;
    if (progress) progress.hidden = !visible;
    if (progressBar) {
      progressBar.style.width = `${percent}%`;
      progressBar.setAttribute("aria-valuenow", String(percent));
    }
    if (progressLabel) {
      progressLabel.textContent = total
        ? `${current} de ${total} procesadas · ${created} creadas · ${skipped} omitidas`
        : "";
    }
  };

  const analyze = () => {
    if (busy) return;
    aiRows = null;
    const context = getTextImportContext(student, processSelect?.value || "");
    parsedItems = parseBitacorasFromImportText(textarea?.value || "", context);
    preview.innerHTML = renderTextImportPreview(parsedItems);
    const ready = parsedItems.filter((item) => item.canSave).length;
    const blocked = parsedItems.length - ready;
    setStatus(
      parsedItems.length
        ? `${ready} listas para guardar. ${blocked} con advertencias o errores.`
        : "No se detectaron bitácoras. Pega bloques con Fecha: o filas de Sheets/CSV.",
      parsedItems.length && ready ? "success" : "warning"
    );
    saveBtn.disabled = !ready;
    previewValid = true;
    setProgress({ visible: false });
  };

  analyzeBtn?.addEventListener("click", analyze);
  const rebuildAiPreview = () => {
    const context = getTextImportContext(student, processSelect?.value || "");
    const seen = new Set();
    parsedItems = (aiRows || []).map((row, index) => {
      const matched = matchImportStudents(row.estudianteNombres || [], context.allStudents, student, getStudentIdentity, getStudentName);
      const payload = buildImportedBitacoraPayload({ ...row, ...matched, aiGenerated: true }, context, index);
      payload.title = row.label || payload.title;
      payload.horaClase = row.horaClase || '';
      payload.source = 'ai-document-import';
      payload.metadata = { ...payload.metadata, aiNormalized: true, originalDate: row.dateText, sourceFiles: pendingFiles.map(f => f.name), importWarnings: [...(row.warnings || [])].filter(w => !w.startsWith('Completa')) };
      const validation = validateImportedBitacora(payload, context);
      if (!validImportDate(payload.fechaClase)) validation.errors.push('Completa una fecha válida, incluido el año.');
      if (!payload.docente) validation.errors.push('Completa el docente.');
      if (payload.content.length > CONFIG.limits.maxBitacoraLength) validation.errors.push('El contenido es demasiado extenso; corrígelo sin perder información.');
      if (payload.title.length > CONFIG.limits.maxTitleLength) validation.errors.push('Acorta el título.');
      const repeated = markImportDuplicate(payload, seen);
      const duplicate = repeated || findImportedDuplicate(payload, context.existingBitacoras);
      return { index, payload, errors: validation.errors,
        warnings: [...(row.warnings || []).filter(w => !w.startsWith('Completa')), ...(duplicate ? ['Posible duplicado: se omitirá salvo que autorices duplicados.'] : [])],
        duplicate, canSave: !validation.errors.length && !repeated,
        saved: Boolean(row.saved), excluded: Boolean(row.excluded), aiRow: row };
    });
    preview.innerHTML = renderTextImportPreview(parsedItems);
    previewValid = true;
    setBusy(false);
    const ready = parsedItems.filter(item => item.canSave && !item.excluded && !item.saved && (!item.duplicate || allowDuplicates.checked)).length;
    setStatus(`${parsedItems.length} clases detectadas · ${ready} listas. Revisa fechas, docente, estudiantes y contenido antes de guardar.`, ready ? 'success' : 'warning');
  };
  aiBtn?.addEventListener('click', async () => {
    if (busy) return;
    setBusy(true); setStatus('La IA está leyendo y ordenando las clases. Todavía no se guarda ninguna bitácora.');
    try {
      const result = await callFunction('generateStudentReport', { operation: 'normalize-bitacoras', text: textarea.value,
        files: pendingFiles, year: yearInput.value }, { timeout: 190000 });
      if (!modalRoot.isConnected) return;
      aiRows = result.classes;
      aiRows.forEach(row => {
        row.usingDefaultStudents = !row.estudianteNombres?.length;
        row.usingDefaultYear = !row.year && Boolean(resolveImportDate({ ...row, fechaClase: '' }, 2000));
        row.usingDefaultTeacher = !row.docente;
        if (row.usingDefaultStudents) row.estudianteNombres = studentsInput.value.split('\n').map(v => v.trim()).filter(Boolean);
        applyAiDefaults(row);
      });
      rebuildAiPreview();
      if (!aiRows.length) setStatus((result.warnings || []).join(' ') || 'No se detectaron clases. Revisa el documento.', 'warning');
      else if (result.warnings?.length) setStatus(result.warnings.join(' ') + ' Revisa la vista previa.', 'warning');
    } catch (error) {
      if (modalRoot.isConnected) setStatus(error?.message || 'No se pudo analizar. El contenido se conserva.', 'error');
    } finally { if (modalRoot.isConnected) setBusy(false); }
  });
  preview.addEventListener('change', event => {
    if (busy || !aiRows) return;
    const field = event.target.dataset.importField, row = aiRows[Number(event.target.dataset.importRow)];
    if (!row || !field) return;
    if (field === 'excluded') row.excluded = !event.target.checked;
    else if (field === 'estudianteNombres' || field.startsWith('componente')) {
      row[field] = event.target.value.split('\n').map(v => v.trim()).filter(Boolean);
      if (field === 'estudianteNombres') row.usingDefaultStudents = false;
    }
    else {
      row[field] = event.target.value;
      if (field === 'fechaClase') row.usingDefaultYear = false;
      if (field === 'docente') row.usingDefaultTeacher = false;
    }
    rebuildAiPreview();
  });
  const applyAiDefaults = row => {
    if (row.saved) return;
    if (row.usingDefaultTeacher) row.docente = teacherInput.value.trim();
    if (row.usingDefaultYear) {
      row.fechaClase = resolveImportDate(row, yearInput.value);
    }
  };
  [yearInput, teacherInput].forEach(node => node.addEventListener('input', () => {
    if (!aiRows || busy) return;
    aiRows.forEach(applyAiDefaults);
    rebuildAiPreview();
  }));
  processSelect.addEventListener('change', () => { if (aiRows) rebuildAiPreview(); else { previewValid = false; saveBtn.disabled = true; } });
  studentsInput.addEventListener('change', () => {
    if (!aiRows || busy) return;
    aiRows.forEach(row => { if (row.usingDefaultStudents) row.estudianteNombres = studentsInput.value.split('\n').map(v => v.trim()).filter(Boolean); });
    rebuildAiPreview();
  });
  textarea.addEventListener('input', () => { previewValid = false; saveBtn.disabled = true; setStatus('El texto cambió. Analízalo de nuevo antes de guardar.'); });
  allowDuplicates.addEventListener('change', () => { if (aiRows) rebuildAiPreview(); });
  fileInput?.addEventListener("change", async () => {
    if (busy) return;
    const files = Array.from(fileInput.files || []);
    setBusy(true);
    try {
      const result = await readAiImportFiles(files);
      if (result.files.length + pendingFiles.length > 4 || [...result.files, ...pendingFiles].reduce((n, f) => n + f.data.length, 0) > 7 * 1024 * 1024) throw Error('Usa hasta 4 documentos y 5 MB en total.');
      if (result.text) textarea.value = [textarea.value, result.text].filter(Boolean).join('\n\n');
      pendingFiles.push(...result.files);
      fileStatus.textContent = pendingFiles.map(f => f.name).join(' · ');
      previewValid = false;
      setStatus('Archivos cargados. Pulsa Ordenar con IA para revisar las clases.');
    } catch (error) { setStatus(error.message, 'error'); }
    finally { setBusy(false); }
    fileInput.value = "";
  });
  clearBtn?.addEventListener("click", () => {
    textarea.value = "";
    if (fileInput) fileInput.value = "";
    parsedItems = [];
    pendingFiles = []; aiRows = null; previewValid = false; fileStatus.textContent = '';
    preview.innerHTML = "";
    saveBtn.disabled = true;
    setStatus("");
    setProgress({ visible: false });
  });
  modalRoot.querySelectorAll("[data-text-import-cancel]").forEach((button) => {
    button.addEventListener("click", close);
  });
  modalRoot.addEventListener("click", (event) => {
    if (event.target === modalRoot.querySelector(".text-bitacoras-modal-backdrop")) {
      close();
    }
  });
  saveBtn?.addEventListener("click", async () => {
    if (busy || !previewValid) return;
    try {
    const result = await saveImportedBitacoras(student, parsedItems, {
      allowDuplicates: Boolean(allowDuplicates?.checked),
      setStatus,
      setProgress,
      setBusy,
    });
    preview.innerHTML = renderTextImportPreview(parsedItems);
    setStatus(`${result.created} bitácoras guardadas. ${result.skipped} omitidas (sin seleccionar, errores, duplicados o ya guardadas).`, "success");
    setProgress({
      current: result.created + result.skipped,
      total: result.created + result.skipped,
      created: result.created,
      skipped: result.skipped,
      visible: true,
    });
    saveBtn.disabled = true;
    } catch (error) {
      preview.innerHTML = renderTextImportPreview(parsedItems);
      setStatus(`Se detuvo el guardado: ${error.message}. Las clases ya guardadas no se repetirán al reintentar.`, 'error');
      setBusy(false);
    }
  });

  textarea?.focus();
}

function renderTextBitacorasImportModal() {
  return `
    <div class="text-bitacoras-modal-backdrop"></div>
    <section class="text-bitacoras-modal" role="dialog" aria-modal="true" aria-labelledby="text-bitacoras-title">
      <header class="text-bitacoras-modal__header">
        <div>
          <p class="panel-header__eyebrow">Importación administrativa</p>
          <h2 class="panel-header__title" id="text-bitacoras-title">Importar bitácoras con IA</h2>
          <p class="section-text">Sube el documento o pega el texto tal como lo escribió el docente. La IA separa y organiza las clases para que las revises antes de guardar.</p>
        </div>
        <button type="button" class="btn btn--ghost btn--sm" data-text-import-cancel>Cancelar</button>
      </header>

      <label class="field text-bitacoras-modal__process">
        <span class="field__label">Proceso para asociar estas bitácoras</span>
        <select id="text-bitacoras-process" class="field__input">
          ${renderTextImportProcessOptions()}
        </select>
        <small class="field__hint">Todas las bitácoras importadas quedarán asociadas a este proceso.</small>
      </label>

      <div class="import-ai-defaults">
        <label class="field"><span class="field__label">Año para las fechas que vienen sin año</span><input id="text-import-year" class="field__input" type="number" min="1900" max="2100" value="${new Intl.DateTimeFormat('en-US', { timeZone: 'America/Bogota', year: 'numeric' }).format(new Date())}" /><small class="field__hint">Se propone el año actual. Cámbialo si estas clases son de otro año: se completarán todas sus fechas automáticamente. Las fechas con año explícito se conservan.</small></label>
        <label class="field"><span class="field__label">Docente, si no aparece en el documento</span><input id="text-import-teacher" class="field__input" placeholder="Nombre del docente" /></label>
      </div>

      <label class="field"><span class="field__label">Estudiantes, si el documento no los indica</span><textarea id="text-import-students" class="field__textarea" rows="2" placeholder="Para clases grupales: un nombre completo por línea"></textarea><small class="field__hint">Si queda vacío, se usará el estudiante del perfil abierto. Los nombres ambiguos o no encontrados deben corregirse antes de guardar.</small></label>

      <label class="field">
        <span class="field__label">Texto de bitácoras antiguas o datos de Sheets</span>
        <textarea
          id="text-bitacoras-input"
          class="field__textarea text-bitacoras-modal__textarea"
          rows="14"
          placeholder="Documento: Fecha: ...&#10;&#10;Sheets: Fecha&#9;Docente&#9;Estudiante&#9;Tareas..."
        ></textarea>
      </label>

      <label class="field">
        <span class="field__label">Subir documento o imagen</span>
        <input
          id="text-bitacoras-file"
          class="field__input"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.tsv,.md,.json"
          multiple
        />
        <small class="field__hint">PDF (incluidos escaneados), imágenes, TXT, CSV o TSV. Hasta 4 documentos y 5 MB. Para Word/Docs, pega el texto o exporta como PDF. Al pulsar Ordenar con IA se envía el contenido a la IA de Musicala para preparar la vista previa.</small>
        <small class="field__hint" data-import-files></small>
      </label>

      <label class="choice-pill text-bitacoras-modal__check">
        <input type="checkbox" id="text-bitacoras-allow-duplicates" />
        <span>Crear aunque existan posibles duplicados</span>
      </label>

      <div class="text-bitacoras-modal__actions">
        <button type="button" class="btn btn--primary" data-text-import-ai>Ordenar con IA</button>
        <button type="button" class="btn btn--ghost" data-text-import-analyze>Analizar texto</button>
        <button type="button" class="btn btn--primary" data-text-import-save disabled>Guardar bitácoras</button>
        <button type="button" class="btn btn--ghost" data-text-import-clear>Limpiar</button>
        <button type="button" class="btn btn--secondary" data-text-import-cancel>Cancelar</button>
      </div>

      <p class="text-bitacoras-modal__status" id="text-bitacoras-status" role="status"></p>
      <div class="text-bitacoras-progress" data-text-import-progress hidden>
        <div
          class="text-bitacoras-progress__bar"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow="0"
        >
          <span data-text-import-progress-bar></span>
        </div>
        <p class="text-bitacoras-progress__label" data-text-import-progress-label></p>
      </div>
      <div class="text-bitacoras-preview" id="text-bitacoras-preview"></div>
    </section>
  `;
}

function renderTextImportProcessOptions() {
  const student = getStudentFromState(getState(), currentProfileStudentKey);
  const processOptions = normalizeStudentProcesses(student);
  const activeProcess =
    resolveStudentProcess(student, currentProfileProcessKey) ||
    processOptions[0] ||
    null;
  const activeKey = toStringSafe(activeProcess?.processKey);

  return [
    `<option value="">Selecciona un proceso</option>`,
    ...processOptions.map((process) => {
      const processKey = toStringSafe(process?.processKey);
      const processLabel = toStringSafe(
        process?.label || process?.detalle || process?.arte || "Proceso"
      );
      return `<option value="${escapeHtml(processKey)}"${processKey === activeKey ? " selected" : ""}>${escapeHtml(processLabel)}</option>`;
    }),
  ].join("");
}

function getTextImportContext(student, selectedProcessKey = "") {
  const safeProcessKey = toStringSafe(selectedProcessKey);
  const activeProcess = safeProcessKey
    ? resolveStudentProcess(student, safeProcessKey)
    : null;

  return {
    student,
    studentId: getStudentIdentity(student),
    allStudents: getAllStudents(),
    process: activeProcess,
    existingBitacoras: getBitacorasFromState(student),
  };
}

async function readTextImportFiles(files = []) {
  const readableFiles = (Array.isArray(files) ? files : []).filter(Boolean);
  const chunks = [];

  for (const file of readableFiles) {
    const name = toStringSafe(file?.name).toLowerCase();
    const type = toStringSafe(file?.type).toLowerCase();
    const canReadAsText =
      /\.(txt|csv|tsv)$/.test(name) ||
      type.includes("text/") ||
      type.includes("csv") ||
      type.includes("tab-separated");

    if (!canReadAsText) continue;
    chunks.push(await file.text());
  }

  return chunks.join("\n\n");
}

function parseBitacorasFromImportText(rawText, context = {}) {
  const text = String(rawText || "");
  const sheetItems = parseBitacorasFromSheetText(text, context);
  if (sheetItems.length) return sheetItems;
  return parseBitacorasFromPlainText(text, context);
}

function parseBitacorasFromSheetText(rawText, context = {}) {
  const text = String(rawText || "");
  const rows = splitDelimitedRows(text);
  if (!shouldParseAsSheetText(text, rows)) return [];

  const parsedRows = parseBitacoraSheetText(text).items.filter((row) =>
    Boolean(row.fechaClase || row.docente || row.content || row.tags?.length)
  );
  const seenImportFingerprints = new Set();

  return parsedRows.map((row, index) => {
    const parsed = mapSheetRowToTextImport(row);
    const matched = resolveSheetImportStudents(row, context);
    parsed.linkedStudents = matched.linkedStudents;
    parsed.unresolvedStudents = matched.unresolvedStudents;
    parsed.importedStudentNames = row.estudianteNombres || [];
    const payload = buildImportedBitacoraPayload(parsed, context, index);
    const validation = validateImportedBitacora(payload, context);
    const duplicate = findImportedDuplicate(payload, context.existingBitacoras || []);
    const repeatedInImport = markImportDuplicate(payload, seenImportFingerprints);
    const warnings = [...validation.warnings];

    if (matched.unresolvedStudents.length) {
      warnings.push(`No se encontraron: ${matched.unresolvedStudents.join(", ")}`);
    }
    if (matched.linkedStudents.length > 1) {
      warnings.push(`Se guardará como grupal (${matched.linkedStudents.length} estudiantes)`);
    } else if (row.estudianteNombres?.length) {
      const linkedName = getStudentName(matched.linkedStudents[0] || context.student);
      const mentionedName = row.estudianteNombres[0] || "";
      if (normalizeText(mentionedName) && normalizeText(mentionedName) !== normalizeText(linkedName)) {
        warnings.push(`La fila menciona: ${row.estudianteNombres.join(", ")}`);
      }
    }
    if (duplicate) warnings.push("Posible duplicado");
    if (repeatedInImport) warnings.push("Duplicado dentro del texto pegado");

    return {
      index,
      raw: JSON.stringify(row),
      payload,
      warnings,
      errors: validation.errors,
      duplicate: duplicate || repeatedInImport,
      canSave: !validation.errors.length && !repeatedInImport,
      saved: false,
    };
  });
}

function shouldParseAsSheetText(text = "", rows = []) {
  if (!Array.isArray(rows) || !rows.length) return false;
  if (String(text || "").includes("\t")) {
    return rows.length > 1 || (rows[0] || []).filter((cell) => toStringSafe(cell)).length >= 4;
  }

  const firstRow = rows[0] || [];
  if (firstRow.length < 2) return false;

  const normalizedHeaders = firstRow.map((cell) =>
    normalizeImportLabel(cell) || normalizeHeaderName(cell)
  );
  const knownHeaders = new Set([
    "fechaClase",
    "docente",
    "tareas",
    "comentariosyrecursos",
    "comentarios",
    "recursos",
    "etiquetas",
    "componenteCorporal",
    "componenteTecnico",
    "componenteTeorico",
    "componenteObras",
    "estudiante",
    "alumno",
    "student",
    "nombreestudiante",
    "content",
    "contenido",
    "apuntes",
  ]);

  return normalizedHeaders.filter((header) => knownHeaders.has(header)).length >= 2;
}

function mapSheetRowToTextImport(row = {}) {
  const attachments = [
    ...normalizeLinkList(row.imagenes).map((url, index) => ({
      name: `Imagen importada ${index + 1}`,
      url,
      type: "image/link",
    })),
    ...normalizeLinkList(row.videos).map((url, index) => ({
      name: `Video importado ${index + 1}`,
      url,
      type: "video/link",
    })),
  ];

  return {
    fechaClase: row.fechaClase || "",
    docente: row.docente || "",
    mode: CONFIG.modes.individual,
    etiquetas: normalizeTags([
      ...(Array.isArray(row.tags) ? row.tags : [row.tags]),
      ...(Array.isArray(row.componenteComplementario)
        ? row.componenteComplementario
        : [row.componenteComplementario]),
    ]),
    tareas: row.content || "",
    componenteCorporal: row.componenteCorporal || [],
    componenteTecnico: row.componenteTecnico || [],
    componenteTeorico: row.componenteTeorico || [],
    componenteObras: row.componenteObras || [],
    attachments,
  };
}

function resolveSheetImportStudents(row = {}, context = {}) {
  const currentStudent = context.student || {};
  const currentStudentId = context.studentId || getStudentIdentity(currentStudent);
  const currentFallback = currentStudentId ? [currentStudent] : [];
  const studentNames = normalizeTags(row.estudianteNombres || []);

  if (!studentNames.length) {
    return {
      linkedStudents: currentFallback,
      unresolvedStudents: [],
    };
  }

  const students = Array.isArray(context.allStudents) ? context.allStudents : [];
  const index = new Map();
  const searchableStudents = [];

  students.forEach((student) => {
    const id = getStudentIdentity(student);
    const name = getStudentName(student);
    const normalized = normalizeText(name);
    if (!id || !normalized) return;
    if (!index.has(normalized)) index.set(normalized, student);
    searchableStudents.push({ student, id, normalized });
  });

  const linkedStudents = [];
  const unresolvedStudents = [];
  const seenIds = new Set();

  studentNames.forEach((name) => {
    const normalized = normalizeText(name);
    if (!normalized) return;
    const matched = index.get(normalized) || findLooseStudentMatch(normalized, searchableStudents);
    if (!matched) {
      unresolvedStudents.push(name);
      return;
    }
    const id = getStudentIdentity(matched);
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    linkedStudents.push(matched);
  });

  if (!linkedStudents.length && currentStudentId) {
    linkedStudents.push(currentStudent);
  }

  return {
    linkedStudents,
    unresolvedStudents: [...new Set(unresolvedStudents)],
  };
}

function findLooseStudentMatch(normalizedName = "", searchableStudents = []) {
  if (!normalizedName || normalizedName.length < 5) return null;
  const matches = searchableStudents.filter(({ normalized }) => {
    if (!normalized || normalized.length < 5) return false;
    return normalized === normalizedName || normalized.includes(normalizedName) || normalizedName.includes(normalized);
  });

  return matches.length === 1 ? matches[0].student : null;
}

function parseBitacorasFromPlainText(rawText, context = {}) {
  const blocks = splitTextBitacoraBlocks(rawText);
  const seenImportFingerprints = new Set();

  return blocks.map((block, index) => {
    const parsed = parseTextBitacoraBlock(block);
    const payload = buildImportedBitacoraPayload(parsed, context, index);
    const validation = validateImportedBitacora(payload, context);
    const duplicate = findImportedDuplicate(payload, context.existingBitacoras || []);
    const repeatedInImport = markImportDuplicate(payload, seenImportFingerprints);
    const warnings = [...validation.warnings];

    if (duplicate) warnings.push("Posible duplicado");
    if (repeatedInImport) warnings.push("Duplicado dentro del texto pegado");

    return {
      index,
      raw: block,
      payload,
      warnings,
      errors: validation.errors,
      duplicate: duplicate || repeatedInImport,
      canSave: !validation.errors.length && !repeatedInImport,
      saved: false,
    };
  });
}

function markImportDuplicate(payload = {}, seen = new Set()) {
  const fingerprint = buildImportFingerprint(payload);
  if (!fingerprint) return false;
  if (seen.has(fingerprint)) return true;
  seen.add(fingerprint);
  return false;
}

function buildImportFingerprint(payload = {}) {
  const studentIds = normalizeTags(payload.studentIds || [payload.studentId]);
  const structured = parseStructuredContent(payload.content || payload.contenido || "");
  const components = normalizeTags([
    ...(payload.tags || payload.etiquetas || []),
    ...structured.componenteCorporal,
    ...structured.componenteTecnico,
    ...structured.componenteTeorico,
    ...structured.componenteObras,
  ]).sort();

  return JSON.stringify({
    fechaClase: normalizeLocalDateInput(payload.fechaClase || payload.fecha || ""),
    horaClase: toStringSafe(payload.horaClase),
    studentIds: studentIds.sort(),
    processKey: toStringSafe(payload.processKey || payload.process?.processKey),
    docente: normalizeText(payload.docente || payload.process?.docente),
    tareas: normalizeText(structured.tareas || payload.content || payload.contenido),
    components,
  });
}

function splitTextBitacoraBlocks(rawText = "") {
  const blocks = [];
  let current = [];

  String(rawText || "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .forEach((line) => {
      if (/^\s*Fecha\s*:/i.test(line) && current.some((item) => item.trim())) {
        blocks.push(current.join("\n"));
        current = [line];
        return;
      }
      current.push(line);
    });

  if (current.some((item) => item.trim())) blocks.push(current.join("\n"));
  return blocks.filter((block) => /^\s*Fecha\s*:/im.test(block));
}

function parseTextBitacoraBlock(block = "") {
  const result = {
    fechaClase: "",
    docente: "",
    mode: CONFIG.modes.individual,
    etiquetas: [],
    tareas: "",
    componenteCorporal: [],
    componenteTecnico: [],
    componenteTeorico: [],
    componenteObras: [],
  };
  let activeKey = "";

  String(block || "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      const match = trimmed.match(/^([^:]+):\s*(.*)$/);
      const normalizedLabel = match ? normalizeImportLabel(match[1]) : "";

      if (normalizedLabel) {
        activeKey = normalizedLabel;
        appendImportedValue(result, activeKey, match[2] || "");
        return;
      }

      if (activeKey) appendImportedValue(result, activeKey, trimmed);
    });

  result.etiquetas = normalizeTags(result.etiquetas);
  result.componenteCorporal = splitCommaValues(result.componenteCorporal);
  result.componenteTecnico = splitCommaValues(result.componenteTecnico);
  result.componenteTeorico = splitCommaValues(result.componenteTeorico);
  result.componenteObras = splitCommaValues(result.componenteObras);
  result.fechaClase = normalizeDateToISO(result.fechaClase);

  return result;
}

function appendImportedValue(target, key, value) {
  const safeValue = toStringSafe(value);
  if (!safeValue) return;

  if (key === "fechaClase") {
    target.fechaClase = safeValue;
    return;
  }
  if (key === "mode") {
    target.mode = /grupal/i.test(safeValue) ? CONFIG.modes.group : CONFIG.modes.individual;
    return;
  }
  if (key === "docente") {
    target.docente = [target.docente, safeValue].filter(Boolean).join(" ");
    return;
  }
  if (key === "tareas") {
    target.tareas = [target.tareas, safeValue].filter(Boolean).join("\n");
    return;
  }

  target[key] = [...(Array.isArray(target[key]) ? target[key] : []), ...splitCommaValues(safeValue)];
}

function normalizeDateToISO(value = "") {
  const safeValue = toStringSafe(value);
  let match = safeValue.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    return [match[1], match[2].padStart(2, "0"), match[3].padStart(2, "0")].join("-");
  }

  match = safeValue.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!match) return "";

  return [match[3], match[2].padStart(2, "0"), match[1].padStart(2, "0")].join("-");
}

function normalizeImportLabel(label = "") {
  const normalized = normalizeText(label).replace(/\s+/g, " ").trim();
  const compact = normalized.replace(/[^a-z0-9]/g, "");

  if (compact === "fecha") return "fechaClase";
  if (compact === "tipo") return "mode";
  if (compact === "docente") return "docente";
  if (["categorias", "categoria", "tags", "etiquetas"].includes(compact)) return "etiquetas";
  if (["tareasobservaciones", "tareas", "observaciones"].includes(compact)) return "tareas";
  if (compact === "componentecorporal") return "componenteCorporal";
  if (compact === "componentetecnico") return "componenteTecnico";
  if (compact === "componenteteorico") return "componenteTeorico";
  if (
    [
      "componentedeobra",
      "componentedeobras",
      "cancionesobras",
      "cancion",
      "canciones",
      "obra",
      "obras",
    ].includes(compact)
  ) {
    return "componenteObras";
  }

  return "";
}

function splitCommaValues(value = "") {
  const source = Array.isArray(value) ? value : [value];
  return normalizeTags(
    source.flatMap((item) =>
      String(item || "")
        .split(",")
        .map((part) => part.trim())
    )
  );
}

function buildImportedBitacoraPayload(parsed, context = {}, index = 0) {
  const student = context.student || {};
  const linkedStudents = normalizeImportedLinkedStudents(parsed.linkedStudents, student);
  const primaryStudent = linkedStudents[0] || student;
  const studentId = getStudentIdentity(primaryStudent) || context.studentId || getStudentIdentity(student);
  const process = context.process || null;
  const withCategories = applyAutomaticCategoriesFromWorks({
    ...parsed,
    content: buildImportedStructuredContent(parsed),
  });
  const docente = parsed.aiGenerated ? toStringSafe(parsed.docente) : toStringSafe(parsed.docente || process?.docente || primaryStudent?.docente || primaryStudent?.teacher);
  const studentIds = normalizeStudentIds(linkedStudents.map((item) => getStudentIdentity(item))).filter(Boolean);
  const studentRefs = studentIds.map((id) => {
    const matchedStudent = linkedStudents.find((item) => getStudentIdentity(item) === id) || {};
    return {
      id,
      name: getStudentName(matchedStudent) || id,
    };
  });
  const isGroup = studentIds.length > 1;

  return {
    mode: isGroup || parsed.mode === CONFIG.modes.group ? CONFIG.modes.group : CONFIG.modes.individual,
    studentId,
    studentKey: primaryStudent.studentKey || studentId,
    studentIds: studentIds.length ? studentIds : [studentId].filter(Boolean),
    studentRefs: studentRefs.length ? studentRefs : [{ id: studentId, name: getStudentName(primaryStudent) }],
    primaryStudentId: studentId,
    title: `${isGroup ? "Bitácora grupal" : "Bitácora"} ${formatDisplayDate(parsed.fechaClase) || index + 1}`,
    content: buildImportedStructuredContent({
      ...parsed,
      docente,
    }),
    tags: withCategories.etiquetas || withCategories.tags || [],
    etiquetas: withCategories.etiquetas || withCategories.tags || [],
    fechaClase: parsed.fechaClase,
    docentes: docente ? [docente] : [],
    docente,
    archivos: parsed.attachments || [],
    attachments: parsed.attachments || [],
    studentOverrides: {},
    processKey: process?.processKey || "",
    process: {
      processKey: process?.processKey || "",
      processLabel: firstNonEmpty(process?.label, process?.detalle, process?.arte),
      area: firstNonEmpty(process?.arte, primaryStudent.area, primaryStudent.programa, primaryStudent.instrumento),
      modalidad: firstNonEmpty(primaryStudent.modalidad),
      docente,
      sede: firstNonEmpty(primaryStudent.sede),
      programa: firstNonEmpty(process?.detalle, process?.label, primaryStudent.programa, primaryStudent.area),
    },
    source: "plain-text-import",
    metadata: {
      importedFromPlainText: true,
      importedAsGroup: isGroup,
      importedStudentCount: studentIds.length,
      unresolvedStudents: parsed.unresolvedStudents || [],
      importedAt: new Date().toISOString(),
    },
  };
}

function normalizeImportedLinkedStudents(linkedStudents = [], fallbackStudent = {}) {
  const normalized = [];
  const seenIds = new Set();

  (Array.isArray(linkedStudents) ? linkedStudents : []).forEach((student) => {
    const id = getStudentIdentity(student);
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    normalized.push(student);
  });

  if (!normalized.length && getStudentIdentity(fallbackStudent)) {
    normalized.push(fallbackStudent);
  }

  return normalized;
}

function buildImportedStructuredContent(fields = {}) {
  return [
    fields.docente ? `DOCENTE: ${toStringSafe(fields.docente)}` : "",
    fields.tareas ? `TAREAS / OBSERVACIONES: ${toStringSafe(fields.tareas)}` : "",
    splitCommaValues(fields.componenteCorporal).length
      ? `COMPONENTE CORPORAL: ${splitCommaValues(fields.componenteCorporal).join(", ")}`
      : "",
    splitCommaValues(fields.componenteTecnico).length
      ? `COMPONENTE TECNICO: ${splitCommaValues(fields.componenteTecnico).join(", ")}`
      : "",
    splitCommaValues(fields.componenteTeorico).length
      ? `COMPONENTE TEORICO: ${splitCommaValues(fields.componenteTeorico).join(", ")}`
      : "",
    splitCommaValues(fields.componenteObras).length
      ? `COMPONENTE DE OBRAS: ${splitCommaValues(fields.componenteObras).join(", ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function validateImportedBitacora(bitacora, context = {}) {
  const errors = [];
  const warnings = [];

  if (!bitacora.fechaClase) errors.push("Falta fecha válida");
  if (!normalizeStudentIds(bitacora.studentIds || [bitacora.studentId]).length) {
    errors.push("Falta estudiante asociado");
  }
  if (!bitacora.processKey) errors.push("Selecciona un proceso para asociar estas bitácoras.");
  if (!hasImportedContent(bitacora)) errors.push("No tiene contenido pedagógico para guardar");
  const unresolvedStudents = normalizeTags(bitacora.metadata?.unresolvedStudents || []);
  if (unresolvedStudents.length) {
    errors.push(`Faltan estudiantes por asociar: ${unresolvedStudents.join(", ")}`);
  }

  return { errors, warnings };
}

function hasImportedContent(bitacora = {}) {
  const structured = parseStructuredContent(bitacora.content || bitacora.contenido || "");
  return Boolean(
    normalizeTags(bitacora.tags || bitacora.etiquetas).length ||
      toStringSafe(structured.tareas) ||
      normalizeTags(structured.componenteCorporal).length ||
      normalizeTags(structured.componenteTecnico).length ||
      normalizeTags(structured.componenteTeorico).length ||
      normalizeTags(structured.componenteObras).length
  );
}

function findImportedDuplicate(payload, existingItems = []) {
  const targetStudent = new Set(normalizeStudentIds(payload.studentIds || [payload.studentId]));
  const targetDate = normalizeLocalDateInput(payload.fechaClase);
  const targetProcess = toStringSafe(payload.processKey || payload.process?.processKey);
  const targetTeacher = normalizeText(payload.docente || payload.process?.docente);
  const targetTime = toStringSafe(payload.horaClase);

  return (existingItems || []).find((item) => {
    const itemStudents = normalizeStudentIds(item.studentIds || [item.studentId]);
    if (!itemStudents.some((id) => targetStudent.has(id))) return false;
    if (normalizeLocalDateInput(item.fechaClase) !== targetDate) return false;
    if (targetTime && item.horaClase && targetTime !== item.horaClase) return false;
    if (toStringSafe(item.processKey || item.process?.processKey) !== targetProcess) return false;
    const itemTeacher = normalizeText(item.docente || item.process?.docente || item.teacher);
    return !targetTeacher || !itemTeacher || itemTeacher === targetTeacher;
  });
}

function renderTextImportPreview(items = []) {
  if (!items.length) return "";

  return items
    .map((item) => {
      const payload = item.payload || {};
      const structured = parseStructuredContent(payload.content || "");
      const status = item.errors.length
        ? "No se guardará por errores"
        : item.duplicate
        ? "Posible duplicado: revisar"
        : item.warnings.length
        ? "Lista para guardar con observaciones"
        : "Lista para guardar";

      return `
        <article class="text-bitacoras-preview-card">
          <header class="text-bitacoras-preview-card__header">
            <div>
              <p class="teaching-history-card__date">${escapeHtml(formatDisplayDate(payload.fechaClase))}</p>
              <h3 class="teaching-history-card__title">${escapeHtml(payload.title || "Bitácora importada")}</h3>
            </div>
            <span class="badge ${item.errors.length ? "badge--danger" : item.warnings.length ? "badge--soft" : ""}">
              ${escapeHtml(status)}
            </span>
          </header>
          ${item.aiRow ? renderAiImportFields(item) : ''}
          ${payload.docente ? `<p class="text-bitacoras-preview-card__line"><strong>Docente:</strong> ${escapeHtml(payload.docente)}</p>` : ""}
          ${renderPreviewList("Estudiantes asociados", (payload.studentRefs || []).map((studentRef) => studentRef.name || studentRef.id))}
          ${renderPreviewList("Categorías detectadas", payload.etiquetas)}
          ${structured.tareas ? `<p class="text-bitacoras-preview-card__line"><strong>Tareas/Observaciones:</strong> ${escapeHtml(structured.tareas)}</p>` : ""}
          ${renderPreviewList("Componentes detectados", [
            ...structured.componenteCorporal,
            ...structured.componenteTecnico,
            ...structured.componenteTeorico,
          ])}
          ${renderPreviewList("Canciones/obras detectadas", structured.componenteObras)}
          ${renderPreviewList("Adjuntos detectados", (payload.attachments || []).map((attachment) => attachment.name || attachment.url))}
          ${item.warnings.length ? `<p class="text-bitacoras-preview-card__warning">${escapeHtml(item.warnings.join(". "))}</p>${!item.errors.length && !item.duplicate ? '<p class="field__hint">Estas observaciones no bloquean el guardado. Puedes conservar el texto original aunque esté incompleto; no hace falta inventar lo que falta.</p>' : ''}` : ""}
          ${item.errors.length ? `<p class="text-bitacoras-preview-card__error">${escapeHtml(item.errors.join(". "))}</p>` : ""}
        </article>
      `;
    })
    .join("");
}

function renderAiImportFields(item) {
  const row = item.aiRow, index = item.index;
  const field = (key, label, type = 'text') => `<label class="field"><span class="field__label">${label}</span><input class="field__input" type="${type}" data-import-row="${index}" data-import-field="${key}" value="${escapeHtml(row[key] || '')}" ${item.saved ? 'disabled' : ''}/></label>`;
  const area = (key, label, value) => `<label class="field"><span class="field__label">${label}</span><textarea class="field__textarea" rows="3" data-import-row="${index}" data-import-field="${key}" ${item.saved ? 'disabled' : ''}>${escapeHtml(value || '')}</textarea></label>`;
  return `<label class="choice-pill"><input type="checkbox" data-import-row="${index}" data-import-field="excluded" ${!item.excluded ? 'checked' : ''} ${item.saved ? 'disabled' : ''}/> ${item.saved ? 'Ya guardada' : 'Incluir esta clase'}</label>
    <p class="field__hint">Fecha original: ${escapeHtml(row.dateText || 'No indicada')}. Si no hay nombres en el documento, se asociará al estudiante del perfil abierto.</p>
    <div class="import-ai-defaults">${field('fechaClase', 'Fecha de clase', 'date')}${field('horaClase', 'Hora de inicio', 'time')}${field('docente', 'Docente')}${field('label', 'Título')}</div>
    ${area('estudianteNombres', 'Estudiantes mencionados (un nombre por línea)', (row.estudianteNombres || []).join('\n'))}
    ${area('tareas', 'Tareas / observaciones', row.tareas)}
    <details><summary>Revisar componentes y obras</summary>${['componenteCorporal', 'componenteTecnico', 'componenteTeorico', 'componenteObras'].map((key, i) => area(key, ['Corporal', 'Técnico', 'Teórico', 'Obras'][i], (row[key] || []).join('\n'))).join('')}</details>`;
}

function renderPreviewList(label, values = []) {
  const normalized = normalizeTags(values);
  if (!normalized.length) return "";
  return `
    <div class="text-bitacoras-preview-card__chips">
      <strong>${escapeHtml(label)}:</strong>
      ${normalized.map((value) => `<span class="badge badge--soft">${escapeHtml(value)}</span>`).join("")}
    </div>
  `;
}

async function saveImportedBitacoras(student, items = [], options = {}) {
  if (!isAdminUser(getState()?.auth?.user)) {
    setAppError("Solo un administrador puede importar bitácoras desde texto.");
    return { created: 0, skipped: items.length };
  }

  const allowDuplicates = Boolean(options.allowDuplicates);
  const total = items.length;
  let created = 0;
  let skipped = 0;
  let processed = 0;
  options.setBusy?.(true);
  options.setStatus?.("Guardando...", "info");
  options.setProgress?.({ current: 0, total, created, skipped, visible: true });
  setBitacorasLoading(true);

  try {
    assertProfileOnline();
    const latest = allowDuplicates ? [] : await getBitacorasByStudentIds(normalizeStudentIds([
      ...getStudentLinkedIds(student), ...items.flatMap(item => item.payload?.studentIds || []),
    ]));
    for (const item of items) {
      if (item.saved || item.excluded || !item.canSave || (!allowDuplicates && (item.duplicate || findImportedDuplicate(item.payload, latest)))) {
        skipped += 1;
        processed += 1;
        options.setProgress?.({ current: processed, total, created, skipped, visible: true });
        continue;
      }

      const importId = allowDuplicates ? '' : await importDocumentId(item.payload);
      const saved = await createBitacora(item.payload, { importId });
      const normalized = normalizeBitacorasResponseShared([saved])[0] || saved;
      latest.push(normalized);
      const fallbackId = getStudentFallbackId(student);
      addBitacoraForStudents(
        normalizeStudentIds([
          ...(normalized.studentIds || item.payload.studentIds || []),
          fallbackId,
        ]),
        normalized
      );
      item.saved = true;
      if (item.aiRow) item.aiRow.saved = true;
      created += 1;
      processed += 1;
      options.setProgress?.({ current: processed, total, created, skipped, visible: true });
    }
  } finally {
    setBitacorasLoading(false);
    options.setBusy?.(false);
    await reloadHistory(student);
    renderReactiveBlocks(getState(), CONFIG, currentProfileStudentKey);
  }

  return { created, skipped };
}

function getBitacorasFromState(studentOrRef, { scope = "active", processKey = currentProfileProcessKey } = {}) {
  const selectedProcess =
    studentOrRef && typeof studentOrRef === "object"
      ? resolveStudentProcess(studentOrRef, processKey)
      : null;
  const studentRef =
    studentOrRef && typeof studentOrRef === "object"
      ? getStudentIdentity(studentOrRef)
      : toStringSafe(studentOrRef);
  const fallbackId =
    studentOrRef && typeof studentOrRef === "object"
      ? getStudentFallbackId(studentOrRef)
      : "";

  const applyProcessFilter = (items = []) => {
    if (scope === "all") return items;

    const safeProcessKey = toStringSafe(processKey);
    const selectedDetails = [
      selectedProcess?.detalle,
      selectedProcess?.label,
      selectedProcess?.arte,
    ]
      .map(normalizeText)
      .filter(Boolean);
    const studentIds = getStudentLinkedIds(studentOrRef);

    return items.filter((item) =>
      bitacoraMatchesProfileActiveProcess(item, {
        studentIds: studentIds.length ? studentIds : [studentRef, fallbackId],
        processKey: safeProcessKey,
        processDetails: selectedDetails,
        normalize: normalizeText,
      })
    );
  };

  const selectedItems = getSelectedStudentBitacoras();
  if (Array.isArray(selectedItems) && selectedItems.length) {
    return sortBitacorasByDate(
      applyProcessFilter(selectedItems.map(normalizeBitacora).filter(Boolean))
    );
  }

  const state = getState();
  const candidates = [
    state?.bitacoras?.byStudentId?.[studentRef],
    state?.bitacoras?.itemsByStudentId?.[studentRef],
    state?.bitacoras?.byStudent?.[studentRef],
    fallbackId ? state?.bitacoras?.byStudentId?.[fallbackId] : null,
    fallbackId ? state?.bitacoras?.itemsByStudentId?.[fallbackId] : null,
    fallbackId ? state?.bitacoras?.byStudent?.[fallbackId] : null,
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return sortBitacorasByDate(
        applyProcessFilter(candidate.map(normalizeBitacora).filter(Boolean))
      );
    }
  }

  return [];
}

function bitacoraMatchesProfileActiveProcess(item = {}, options = {}) {
  // Mantiene una única regla para el perfil y el resto de coberturas:
  // respeta overrides grupales y enlaza claves históricas del mismo proceso.
  return bitacoraMatchesStudentProcess(item, options);
}

function normalizeBitacorasResponse(response) {
  return normalizeBitacorasResponseShared(response, normalizeBitacora);
}

function normalizeBitacora(item) {
  if (!item || typeof item !== "object") return null;

  const fallbackId =
    item.id ||
    item.bitacoraId ||
    item._id ||
    `${item.fechaClase || item.createdAt || "bitacora"}-${
      item.titulo || item.title || "sin-titulo"
    }`;

  return {
    ...item,
    id: String(fallbackId),
    mode: normalizeMode(item.mode || item.modo || CONFIG.modes.individual),
    titulo: repairVisibleText(item.titulo || item.title || "Bitácora sin título"),
    contenido: repairVisibleText(item.contenido || item.content || ""),
    etiquetas: normalizeTags(item.etiquetas || item.tags || []).map(repairVisibleText),
    docentes: normalizeTags(item.docentes || item.docente || item.process?.docente).map(repairVisibleText),
    docente: repairVisibleText(firstNonEmpty(item.docente, item.process?.docente)),
    fechaClase: normalizeLocalDateInput(item.fechaClase || item.fecha || item.classDate || ""),
    studentIds: normalizeStudentIds(item.studentIds || [item.studentId]),
    studentRefs: normalizeStudentRefs(item.studentRefs || []),
    studentOverrides: normalizeStudentOverrides(
      item.studentOverrides || item.overrides,
      normalizeStudentIds(item.studentIds || [item.studentId])
    ),
    process: item.process || {},
    processKey:
      toStringSafe(item?.process?.processKey) ||
      toStringSafe(item?.processKey),
    createdAt:
      item.createdAt || item.created_at || item.fechaRegistro || "",
  };
}

function normalizeStudentOverrides(overrides = {}, allowedStudentIds = []) {
  const next = {};
  const allowedIds = new Set(normalizeStudentIds(allowedStudentIds));

  Object.entries(overrides && typeof overrides === "object" ? overrides : {}).forEach(
    ([studentId, value]) => {
      const safeStudentId = toStringSafe(studentId);
      if (!safeStudentId || (allowedIds.size && !allowedIds.has(safeStudentId))) {
        return;
      }

      const source = value && typeof value === "object" ? value : {};
    const normalized = {
      enabled: Boolean(source.enabled),
      processKey: toStringSafe(source.processKey || source.processRef),
      tareas: repairVisibleText(source.tareas),
      etiquetas: normalizeTags(source.etiquetas || []).map(repairVisibleText),
      componenteCorporal: normalizeTags(source.componenteCorporal || []).map(repairVisibleText),
      componenteTecnico: normalizeTags(source.componenteTecnico || []).map(repairVisibleText),
      componenteTeorico: normalizeTags(source.componenteTeorico || []).map(repairVisibleText),
      componenteObras: normalizeTags(source.componenteObras || []).map(repairVisibleText),
    };

      if (
        !normalized.enabled &&
        !normalized.processKey &&
        !normalized.tareas &&
        !normalized.etiquetas.length &&
        !normalized.componenteCorporal.length &&
        !normalized.componenteTecnico.length &&
        !normalized.componenteTeorico.length &&
        !normalized.componenteObras.length
      ) {
        return;
      }

      normalized.activityResources = filterOverrideResources(source);
      next[safeStudentId] = normalized;
    }
  );

  return next;
}

function repairVisibleText(value) {
  let text = toStringSafe(value);
  if (!text) return "";

  if (/[\u00c3\u00c2]/.test(text)) {
    try {
      text = decodeURIComponent(escape(text));
    } catch (error) {
      // Si el navegador no puede recodificarlo, caemos al mapa puntual.
    }
  }

  return text
    .replaceAll("Bit\ufffdcora", "Bitácora")
    .replaceAll("bit\ufffdcora", "bitácora")
    .replaceAll("M\ufffdSICA", "MÚSICA")
    .replaceAll("M\ufffdsica", "Música")
    .replaceAll("m\ufffdsica", "música")
    .replaceAll("Viol\ufffdn", "Violín")
    .replaceAll("viol\ufffdn", "violín")
    .replaceAll("T\ufffdcnico", "Técnico")
    .replaceAll("t\ufffdcnico", "técnico")
    .replaceAll("Te\ufffdrico", "Teórico")
    .replaceAll("te\ufffdrico", "teórico");
}

function parseStructuredContent(content = "") {
  const text = repairVisibleText(content);
  if (!text.trim()) {
    return {
      docente: "",
      tareas: "",
      componenteCorporal: [],
      componenteTecnico: [],
      componenteTeorico: [],
      componenteObras: [],
    };
  }

  const markers = [
    ["DOCENTE", "docente"],
    ["TAREAS / OBSERVACIONES", "tareas"],
    ["COMPONENTE CORPORAL", "componenteCorporal"],
    ["COMPONENTE TECNICO", "componenteTecnico"],
    ["COMPONENTE TEORICO", "componenteTeorico"],
    ["COMPONENTE DE OBRAS", "componenteObras"],
  ];

  const result = {
    docente: "",
    tareas: text.trim(),
    componenteCorporal: [],
    componenteTecnico: [],
    componenteTeorico: [],
    componenteObras: [],
  };
  const upperText = text.toUpperCase();
  const hasStructuredMarkers = markers.some(([label]) =>
    upperText.includes(`${label}:`)
  );

  if (!hasStructuredMarkers) return result;

  result.tareas = "";

  markers.forEach(([label, key]) => {
    const startToken = `${label}:`;
    const start = upperText.indexOf(startToken);
    if (start === -1) return;

    const contentStart = start + startToken.length;
    let end = text.length;

    markers.forEach(([nextLabel]) => {
      const nextToken = `${nextLabel}:`;
      const nextStart = upperText.indexOf(nextToken, contentStart);
      if (nextStart !== -1 && nextStart < end) {
        end = nextStart;
      }
    });

    const value = text.slice(contentStart, end).trim();
    if (key === "docente" || key === "tareas") {
      result[key] = value;
    } else {
      // Los items se separan por salto de linea (no por coma): sus nombres
      // pueden contener comas (p. ej. "... sistema 1, compas 01").
      result[key] = [
        ...new Set(
          value
            .split(/\n/g)
            .map((item) => item.trim())
            .filter(Boolean)
        ),
      ];
    }
  });

  return result;
}

/**
 * Se deja local a propósito:
 * la versión string original NO deduplicaba, y no vale la pena meter
 * un cambio sutil de comportamiento en este archivo.
 */
function normalizeTags(tags) {
  if (Array.isArray(tags)) {
    return [...new Set(tags.map((tag) => String(tag).trim()).filter(Boolean))];
  }

  if (typeof tags === "string") {
    return tags
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
  }

  return [];
}

/**
 * Se deja local para respetar exactamente el criterio previo:
 * ordena por fechaClase o createdAt, sin meter updatedAt como fallback.
 */
function sortBitacorasByDate(items = []) {
  return [...items].sort((a, b) => {
    const dateA = getTimestamp(a.fechaClase || a.createdAt);
    const dateB = getTimestamp(b.fechaClase || b.createdAt);
    return dateB - dateA;
  });
}

function getLatestBitacora(items = []) {
  const sorted = sortBitacorasByDate(items);
  return sorted[0] || null;
}

function getStudentFromState(state, preferredStudentRef = null) {
  const selectedRef =
    preferredStudentRef ||
    state?.students?.selected?.studentKey ||
    state?.students?.selected?.id ||
    state?.search?.selectedStudentId ||
    getSelectedStudentId() ||
    null;

  if (!selectedRef) {
    return state?.students?.selected || null;
  }

  return (
    findStudentInCollections(state, selectedRef) ||
    state?.students?.selected ||
    null
  );
}

function getFieldIcon(label = "") {
  const normalized = String(label).toLowerCase();
  if (normalized.includes("estado")) return "📌";
  if (normalized.includes("edad")) return "🎂";
  if (normalized.includes("condici")) return "🩺";
  if (normalized.includes("proceso")) return "🎨";
  if (normalized.includes("área") || normalized.includes("area") || normalized.includes("instrumento")) return "🎵";
  if (normalized.includes("modalidad")) return "🏫";
  if (normalized.includes("docente")) return "🧑‍🏫";
  if (normalized.includes("sede")) return "📍";
  if (normalized.includes("acudiente")) return "👤";
  if (normalized.includes("direcci")) return "🏠";
  if (normalized.includes("interes")) return "⭐";
  return "";
}

function renderProfileItem(label, value) {
  const icon = getFieldIcon(label);
  return `
    <div class="profile-grid__item">
      <dt class="profile-grid__label">${escapeHtml(label)}</dt>
      <dd class="profile-grid__value">${
        icon ? `<span class="field-ic" aria-hidden="true">${icon}</span> ` : ""
      }${escapeHtml(String(value ?? ""))}</dd>
    </div>
  `;
}

function renderBadge(value) {
  if (!value) return "";
  return `<span class="badge">${escapeHtml(String(value))}</span>`;
}

function renderMissingStudent() {
  return `
    <section class="view-shell view-shell--profile-missing">
      <div class="card empty-state-card">
        <p class="view-eyebrow">Perfil</p>
        <h1 class="view-title">No hay estudiante seleccionado</h1>
        <p class="view-description">
          Vuelve a busqueda y selecciona un estudiante para abrir su perfil.
        </p>
        <div class="empty-state-card__actions">
          <button
            type="button"
            class="btn btn--primary"
            id="profile-missing-back-btn"
          >
            Ir a búsqueda
          </button>
        </div>
      </div>
    </section>
  `;
}

function goToSearch() {
  if (typeof currentNavigateTo !== "function") return;
  currentNavigateTo(CONFIG.routes.search);
}

function goToEditor(student, extraPayload = {}) {
  if (typeof currentNavigateTo !== "function" || !student) return;

  currentNavigateTo(CONFIG.routes.editor, {
    id: student.id,
    studentId: student.id,
    studentKey: student.studentKey || student.id,
    ...extraPayload,
  });
}

function truncateText(text, maxLength = 180) {
  const value = String(text || "");
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength).trim()}...`;
}

function cleanupView() {
  if (unsubscribeView) {
    unsubscribeView();
    unsubscribeView = null;
  }
  if (profileHistorySearchDebounceTimer) {
    clearTimeout(profileHistorySearchDebounceTimer);
    profileHistorySearchDebounceTimer = null;
  }

  routeLoadVersion += 1;
  viewRoot = null;
  currentNavigateTo = null;
  currentSubscribe = null;
  currentProfileStudentKey = null;
  currentProfileProcessKey = "";
  historyExpansionState = new Map();
}

function renderProcessSelectOptions(processes = [], activeKey = "") {
  return (Array.isArray(processes) ? processes : [])
    .map((process) => {
      const processKey = toStringSafe(process?.processKey);
      const processLabel = toStringSafe(
        process?.label || process?.detalle || process?.arte || "Proceso"
      );
      const selectedAttr = processKey === activeKey ? " selected" : "";

      return `<option value="${escapeHtml(processKey)}"${selectedAttr}>${escapeHtml(processLabel)}</option>`;
    })
    .join("");
}

function getRequestedProcessFromPayload(payload) {
  return toStringSafe(payload?.processKey || payload?.processRef || payload?.process);
}

