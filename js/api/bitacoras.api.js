import { getDocsFromServer } from "https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js";
import { hasRequiredComponent, requiredComponentMessage } from "../utils/required-components.js";
// js/api/bitacoras.api.js

import {
  CONFIG,
  assertValidBitacoraMode,
  canUseFirestoreBitacoras,
  getBitacorasCollectionName,
} from "../config.js?v=20261009.1";

import {
  db,
  collection,
  doc,
  addDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  runTransaction,
  deleteDoc,
  serverTimestamp,
  normalizeTimestamps,
  getCurrentUser,
  callFunction,
} from "../firebase.client.js?v=20261009.1";

import {
  isPlainObject,
  normalizeLocalDateInput,
  normalizeText,
  toStringSafe,
  uniqueStrings,
  getTimestamp,
} from "../utils/shared.js";
import { getBitacoraParticipantIds } from "../utils/bitacora-coverage.js?v=20260731.2";
import { getState, updateStudentProfile, setAppError } from "../state.js?v=20261205.1-obras";

const repertoireSyncCompleted = new Map();
const repertoireSyncPending = new Set();

export async function synchronizeBitacoraRepertoire(records = [], studentId = '') {
  const candidates = new Map(records.filter(record =>
    Object.values(record.metadata?.repertoireSelections || {}).some(works => Array.isArray(works) && works.length)
  ).map(record => {
    const scope = JSON.stringify([getCurrentUser()?.uid,studentId,record.id]);
    const version = JSON.stringify([record.content || record.contenido || '',record.componenteObras,record.studentOverrides,record.studentIds,record.metadata?.repertoireSelections]);
    return [record.id,{scope,version,token:JSON.stringify([scope,version])}];
  }));
  const ids = [...candidates.keys()].filter(id => {
    const entry = candidates.get(id);
    return repertoireSyncCompleted.get(entry.scope) !== entry.version && !repertoireSyncPending.has(entry.token);
  });
  ids.forEach(id => repertoireSyncPending.add(candidates.get(id).token));
  try {
    for (let start = 0; start < ids.length; start += 40) {
      const requestedAt = Date.now();
      const result = await callFunction('syncBitacoraRepertoire', {bitacoraIds:ids.slice(start,start+40),studentId}, {timeout:190000});
      for (const updated of result.students || []) {
        const current = getState()?.students?.byId?.[updated.id];
        const canonical = getState()?.students?.byId?.[current?.canonicalStudentId];
        // Una respuesta antigua no debe deshacer en pantalla una edición posterior.
        if (current && Math.max(getTimestamp(current.updatedAt),getTimestamp(canonical?.updatedAt)) <= requestedAt) updateStudentProfile({...current,...updated});
      }
      if (result.warnings?.length) setAppError(result.warnings.join(' '));
      else for (const id of ids.slice(start,start+40)) {
        const entry = candidates.get(id);
        repertoireSyncCompleted.set(entry.scope,entry.version);
        if (repertoireSyncCompleted.size > 1000) repertoireSyncCompleted.delete(repertoireSyncCompleted.keys().next().value);
      }
    }
  } catch (error) {
    console.error('Bitácoras conservadas; sincronización de obras pendiente:',error);
    setAppError('Las bitácoras están guardadas, pero no se pudo actualizar el repertorio. Se volverá a intentar al abrir el perfil. ' + (error?.message || ''));
  } finally {
    ids.forEach(id => repertoireSyncPending.delete(candidates.get(id).token));
  }
}

const BITACORAS_COLLECTION = getBitacorasCollectionName();
const DEFAULT_LIMIT = 50;

function createApiError(message, extra = {}) {
  const error = new Error(message);
  Object.assign(error, extra);
  return error;
}

function assertFirestoreEnabled() {
  if (!canUseFirestoreBitacoras()) {
    throw createApiError(CONFIG.text.firebaseNotReady, {
      code: "FIRESTORE_DISABLED",
    });
  }
}

function assertAuthenticated() {
  const currentUser = getCurrentUser();

  if (!currentUser?.uid) {
    throw createApiError(
      "Debes iniciar sesión con Google para consultar o guardar bitácoras.",
      {
        code: "AUTH_REQUIRED",
      }
    );
  }

  return currentUser;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function safeString(value) {
  return toStringSafe(value);
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function uniqueStudentRefs(values = []) {
  const map = new Map();

  for (const item of safeArray(values)) {
    if (!isPlainObject(item)) continue;

    const id = safeString(item.id);
    const name = safeString(item.name);

    if (!id) continue;

    map.set(id, {
      id,
      name,
    });
  }

  return [...map.values()];
}

function normalizeStoredMode(value) {
  try {
    return assertValidBitacoraMode(value || CONFIG.modes.individual);
  } catch {
    return CONFIG.modes.individual;
  }
}

function normalizeAuthor(author = {}) {
  if (!isPlainObject(author)) {
    return {
      uid: "",
      name: "",
      email: "",
      photoURL: "",
    };
  }

  return {
    uid: safeString(author.uid),
    name: safeString(author.name),
    email: safeString(author.email),
    photoURL: safeString(author.photoURL),
  };
}

function normalizeProcess(process = {}) {
  if (!isPlainObject(process)) {
    return {
      area: "",
      modalidad: "",
      docente: "",
      sede: "",
      programa: "",
    };
  }

  return {
    processKey: safeString(process.processKey || process.id || process.key),
    processLabel: safeString(process.processLabel || process.label),
    area: safeString(process.area),
    modalidad: safeString(process.modalidad),
    docente: safeString(process.docente),
    sede: safeString(process.sede),
    programa: safeString(process.programa),
  };
}

function normalizeAttachments(attachments = []) {
  return safeArray(attachments)
    .filter((item) => isPlainObject(item))
    .map((item) => ({
      name: safeString(item.name || item.nombre || "Archivo"),
      url: safeString(item.url),
      type: safeString(item.type),
      size: Number(item.size || 0),
      path: safeString(item.path),
      uploadedAt: item.uploadedAt || null,
    }))
    .filter((item) => item.url || item.path || item.name);
}

function normalizeTags(tags = []) {
  return uniqueStrings(tags).slice(0, CONFIG.limits.maxTags);
}

function normalizeTeachers(value, fallback = "") {
  return uniqueStrings([
    ...(Array.isArray(value) ? value : [value]),
    fallback,
  ]).slice(0, 8);
}

function normalizeOverrideValues(values = []) {
  const source = Array.isArray(values) ? values : [values];

  return uniqueStrings(
    source
      .flatMap((value) =>
        String(value || "")
          .split(/\n/g)
          .map((item) => safeString(item))
      )
      .filter(Boolean)
  );
}

function normalizeStudentOverridesFromPayload(payload = {}, studentIds = []) {
  const next = {};
  const allowedIds = new Set(uniqueStrings(studentIds));
  const source = isPlainObject(payload.studentOverrides)
    ? payload.studentOverrides
    : isPlainObject(payload.overrides)
    ? payload.overrides
    : {};

  Object.entries(source).forEach(([studentId, value]) => {
    const safeStudentId = safeString(studentId);
    if (!safeStudentId || (allowedIds.size && !allowedIds.has(safeStudentId))) {
      return;
    }

    const normalizedValue = isPlainObject(value) ? value : {};
    const enabled = Boolean(normalizedValue.enabled);
    const processKey = safeString(normalizedValue.processKey || normalizedValue.processRef);
    const tareas = safeString(normalizedValue.tareas);
    const etiquetas = normalizeOverrideValues(normalizedValue.etiquetas);
    const componenteCorporal = normalizeOverrideValues(
      normalizedValue.componenteCorporal
    );
    const componenteTecnico = normalizeOverrideValues(
      normalizedValue.componenteTecnico
    );
    const componenteTeorico = normalizeOverrideValues(
      normalizedValue.componenteTeorico
    );
    const componenteObras = normalizeOverrideValues(
      normalizedValue.componenteObras
    );

    if (
      !enabled &&
      !processKey &&
      !tareas &&
      !etiquetas.length &&
      !componenteCorporal.length &&
      !componenteTecnico.length &&
      !componenteTeorico.length &&
      !componenteObras.length
    ) {
      return;
    }

    next[safeStudentId] = {
      enabled,
      processKey,
      tareas,
      etiquetas,
      componenteCorporal,
      componenteTecnico,
      componenteTeorico,
      componenteObras,
    };
  });

  return next;
}

function normalizeStudentIdsFromPayload(payload = {}) {
  return uniqueStrings(getBitacoraParticipantIds(payload));
}

function normalizeStudentRefsFromPayload(payload = {}, studentIds = []) {
  const refs = uniqueStudentRefs(payload.studentRefs);
  const refsById = new Map(refs.map((ref) => [ref.id, ref]));

  return studentIds.map((id) => (
    refsById.get(id) || {
      id,
      name: "",
    }
  ));
}

function normalizeBitacoraPayload(input = {}, options = {}) {
  if (!isPlainObject(input)) {
    throw createApiError("Los datos de la bitácora deben ser un objeto válido.", {
      code: "INVALID_BITACORA_PAYLOAD",
    });
  }

  const mode = assertValidBitacoraMode(
    input.mode || options.mode || CONFIG.modes.individual
  );

  const title = safeString(input.title || input.titulo);
  const content = safeString(input.content || input.contenido);
  const fechaClase = normalizeLocalDateInput(input.fechaClase || input.fecha || "");
  const horaClase = normalizeClassTime(
    input.horaClase || input.hora || input.classTime || input.time || input.sessionTime
  );
  const tags = normalizeTags(input.tags || input.etiquetas);
  const docentes = normalizeTeachers(input.docentes, input.docente || input.process?.docente);
  const attachments = normalizeAttachments(
    input.attachments || input.archivos || []
  );
  const author = normalizeAuthor(input.author);
  const process = normalizeProcess(input.process);

  const studentIds = normalizeStudentIdsFromPayload(input);
  const studentRefs = normalizeStudentRefsFromPayload(input, studentIds);
  const studentOverrides = normalizeStudentOverridesFromPayload(input, studentIds);
  const primaryStudentId =
    safeString(input.primaryStudentId) || studentIds[0] || "";
  const academicRecordId = safeString(input.academicRecordId);
  const linkedStudentIds = uniqueStrings(input.linkedStudentIds);

  if (!studentIds.length) {
    throw createApiError("La bitácora debe tener al menos un estudiante relacionado.", {
      code: "BITACORA_REQUIRES_STUDENTS",
    });
  }

  if (!hasRequiredComponent(content, studentOverrides)) {
    throw createApiError(requiredComponentMessage, { code: "BITACORA_REQUIRES_COMPONENT" });
  }

  if (!content) {
    throw createApiError("La bitácora no puede guardarse sin contenido.", {
      code: "BITACORA_REQUIRES_CONTENT",
    });
  }

  if (content.length > CONFIG.limits.maxBitacoraLength) {
    throw createApiError(
      `La bitácora supera el máximo de ${CONFIG.limits.maxBitacoraLength} caracteres.`,
      {
        code: "BITACORA_CONTENT_TOO_LONG",
      }
    );
  }

  if (title.length > CONFIG.limits.maxTitleLength) {
    throw createApiError(
      `El título supera el máximo de ${CONFIG.limits.maxTitleLength} caracteres.`,
      {
        code: "BITACORA_TITLE_TOO_LONG",
      }
    );
  }

  if (mode === CONFIG.modes.group && studentIds.length < 2) {
    throw createApiError(CONFIG.text.emptyGroup, {
      code: "GROUP_BITACORA_REQUIRES_MULTIPLE_STUDENTS",
    });
  }

  if (mode === CONFIG.modes.individual && studentIds.length > 1) {
    throw createApiError(
      "Una bitácora individual no debería tener varios estudiantes.",
      {
        code: "INDIVIDUAL_BITACORA_HAS_MULTIPLE_STUDENTS",
      }
    );
  }

  if (!author.uid) {
    throw createApiError("La bitácora necesita un autor autenticado.", {
      code: "BITACORA_REQUIRES_AUTHOR",
    });
  }

  // Contrato de identidad v2: toda bitácora nueva referencia al estudiante
  // por su studentId canónico (primaryStudentId) además del array studentIds,
  // y congela un snapshot del nombre para que un cambio de nombre posterior
  // no rompa ni reescriba el historial.
  const primaryRef = studentRefs.find((ref) => ref.id === primaryStudentId);
  const studentNameSnapshot =
    safeString(input.studentNameSnapshot) || safeString(primaryRef?.name);

  return {
    mode,
    title,
    content,
    fechaClase,
    profesorKey: safeString(input.profesorKey),
    ripRegistroIds: uniqueStrings(safeArray(input.ripRegistroIds)),
    classLogKeys: uniqueStrings(safeArray(input.classLogKeys)),
    classCounters: isPlainObject(input.classCounters) ? input.classCounters : {},
    expectedClassLogIds: uniqueStrings(safeArray(input.expectedClassLogIds)),
    date: fechaClase,
    // Contrato de conciliación: hora local de la clase en formato HH:mm.
    // Si un registro histórico no tiene hora, se conserva vacío; nunca se inventa.
    horaClase,
    hora: horaClase,
    studentIds,
    studentRefs,
    studentOverrides,
    primaryStudentId,
    studentId: primaryStudentId,
    academicRecordId,
    linkedStudentIds,
    studentAcademicRefs: Array.isArray(input.studentAcademicRefs)
      ? input.studentAcademicRefs
      : [],
    studentNameSnapshot,
    author,
    teacherId: author.uid,
    teacherEmail: author.email,
    process,
    docentes,
    docente: docentes[0] || "",
    tags,
    attachments,
    status: safeString(input.status || "active"),
    source: safeString(input.source || "app"),
    metadata: isPlainObject(input.metadata) ? input.metadata : {},
    schemaVersion: 2,
  };
}

function normalizeBitacoraRecord(docSnap) {
  const raw = {
    id: docSnap.id,
    ...(docSnap.data() || {}),
  };

  const normalized = normalizeTimestamps(raw);

  return {
    id: normalized.id,
    mode: normalizeStoredMode(normalized.mode),
    title: safeString(normalized.title || normalized.titulo),
    content: safeString(normalized.content || normalized.contenido),
    fechaClase: safeString(normalized.fechaClase || normalized.fecha),
    horaClase: normalizeClassTime(
      normalized.horaClase || normalized.hora || normalized.classTime || normalized.time || normalized.sessionTime
    ),
    studentIds: uniqueStrings(normalized.studentIds),
    studentRefs: uniqueStudentRefs(normalized.studentRefs),
    studentOverrides: normalizeStudentOverridesFromPayload(
      normalized,
      uniqueStrings(normalized.studentIds)
    ),
    primaryStudentId: safeString(normalized.primaryStudentId),
    studentId: safeString(normalized.studentId || normalized.primaryStudentId),
    academicRecordId: safeString(normalized.academicRecordId),
    linkedStudentIds: uniqueStrings(normalized.linkedStudentIds),
    studentAcademicRefs: Array.isArray(normalized.studentAcademicRefs)
      ? normalized.studentAcademicRefs
      : [],
    studentNameSnapshot: safeString(normalized.studentNameSnapshot),
    teacherId: safeString(normalized.teacherId || normalized.author?.uid),
    teacherEmail: safeString(normalized.teacherEmail || normalized.author?.email),
    author: normalizeAuthor(normalized.author),
    process: normalizeProcess(normalized.process),
    docentes: normalizeTeachers(normalized.docentes, normalized.docente || normalized.process?.docente),
    docente: safeString(normalized.docente || normalized.process?.docente),
    tags: normalizeTags(normalized.tags),
    attachments: normalizeAttachments(
      normalized.attachments || normalized.archivos
    ),
    status: safeString(normalized.status || "active"),
    source: safeString(normalized.source || "app"),
    metadata: isPlainObject(normalized.metadata) ? normalized.metadata : {},
    createdAt: normalized.createdAt || null,
    updatedAt: normalized.updatedAt || null,
  };
}

function sortBitacoras(items = []) {
  return [...items].sort((a, b) => {
    const dateA = getTimestamp(a.fechaClase || a.updatedAt || a.createdAt);
    const dateB = getTimestamp(b.fechaClase || b.updatedAt || b.createdAt);
    return dateB - dateA;
  });
}

function applyClientFilters(items = [], options = {}) {
  const mode = safeString(options.mode).toLowerCase();
  const search = normalizeText(options.search || options.query);
  const status = safeString(options.status).toLowerCase();
  const processKey = safeString(options.processKey || options.processRef);

  let results = [...items];

  if (mode) {
    results = results.filter((item) => item.mode === mode);
  }

  if (status) {
    results = results.filter(
      (item) => safeString(item.status).toLowerCase() === status
    );
  }

  if (processKey) {
    results = results.filter(
      (item) => safeString(item?.process?.processKey) === processKey
    );
  }

  if (search) {
    results = results.filter((item) => {
      const haystack = [
        item.title,
        item.content,
        item.fechaClase,
        item.author?.name,
        item.author?.email,
        item.process?.area,
        item.process?.modalidad,
        item.docente,
        item.process?.docente,
        item.process?.programa,
        ...(item.docentes || []),
        ...(item.tags || []),
        ...(item.studentRefs || []).map((student) => student.name),
        ...(item.studentIds || []),
      ]
        .filter(Boolean)
        .join(" ");

      return normalizeText(haystack).includes(search);
    });
  }

  // limit === 0 significa "sin límite" (mostrar todas).
  const requested = options.limit === 0 ? 0 : Number(options.limit || DEFAULT_LIMIT);
  const sorted = sortBitacoras(results);
  return requested > 0 ? sorted.slice(0, requested) : sorted;
}

async function runQueryWithOrderFallback(bitacorasRef, max) {
  try {
    const orderedQuery = query(
      bitacorasRef,
      orderBy("createdAt", "desc"),
      limit(max > 0 ? max : DEFAULT_LIMIT)
    );

    return await getDocs(orderedQuery);
  } catch (error) {
    console.warn(
      "Falló orderBy(createdAt) en bitácoras. Se usa fallback sin orden server-side.",
      error
    );

    const fallbackQuery = query(
      bitacorasRef,
      limit(max > 0 ? max : DEFAULT_LIMIT)
    );

    return await getDocs(fallbackQuery);
  }
}

/**
 * Lista bitácoras.
 * Ojo: Firestore no hace búsqueda full-text aquí.
 * Por eso se trae una tanda reciente y luego se filtra en cliente.
 */
export async function getBitacoras(options = {}) {
  assertFirestoreEnabled();
  assertAuthenticated();

  const max = Number(options.limit || DEFAULT_LIMIT);
  const bitacorasRef = collection(db, BITACORAS_COLLECTION);

  const snapshot = await runQueryWithOrderFallback(bitacorasRef, max);
  const items = snapshot.docs.map(normalizeBitacoraRecord);

  return applyClientFilters(items, options);
}

/**
 * Trae bitácoras de un estudiante usando array-contains.
 * Luego ordena y filtra en cliente para no depender de índices compuestos
 * desde el día uno, porque suficiente caos hay ya.
 */
export async function getBitacorasByStudent(studentId, options = {}) {
  assertFirestoreEnabled();
  assertAuthenticated();

  const safeStudentId = safeString(studentId);

  if (!safeStudentId) {
    throw createApiError("Se requiere studentId para consultar bitácoras.", {
      code: "MISSING_STUDENT_ID",
    });
  }

  const bitacorasRef = collection(db, BITACORAS_COLLECTION);

  const q = query(
    bitacorasRef,
    where("studentIds", "array-contains", safeStudentId)
  );

  const snapshot = await getDocs(q);
  const items = snapshot.docs.map(normalizeBitacoraRecord);

  // La consulta ya viene acotada por estudiante (array-contains), así que no
  // recortamos el resultado: mostramos todas las bitácoras del estudiante.
  // Solo se aplica un límite si quien llama lo pide explícitamente.
  return applyClientFilters(items, {
    ...options,
    limit: options.limit || 0,
  });
}

function normalizeClassTime(value) {
  const match = safeString(value).match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "";

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return "";

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Trae y deduplica el historial completo de un estudiante lógico.
 * Consulta tanto el array moderno studentIds como el campo legado studentId.
 */
export async function getBitacorasByStudentIds(studentIds = [], options = {}) {
  assertFirestoreEnabled();
  assertAuthenticated();

  const safeStudentIds = uniqueStrings(studentIds);
  if (!safeStudentIds.length) return [];

  const bitacorasRef = collection(db, BITACORAS_COLLECTION);
  const byDocumentId = new Map();
  const chunks = [];
  for (let index = 0; index < safeStudentIds.length; index += 30) {
    chunks.push(safeStudentIds.slice(index, index + 30));
  }
  const read = options.fromServer ? getDocsFromServer : getDocs;
  const snapshots = await Promise.all(
    chunks.flatMap((studentIdChunk) => [
      read(
        query(
          bitacorasRef,
          where("studentIds", "array-contains-any", studentIdChunk)
        )
      ),
      read(
        query(
          bitacorasRef,
          where("studentId", "in", studentIdChunk)
        )
      ),
    ])
  );

  snapshots.forEach((snapshot) => {
    snapshot.docs.forEach((docSnap) => {
      byDocumentId.set(docSnap.id, normalizeBitacoraRecord(docSnap));
    });
  });

  return applyClientFilters([...byDocumentId.values()], {
    ...options,
    limit: options.limit || 0,
  });
}

/**
 * Consulta una bitácora puntual por id.
 */
export async function getBitacoraById(bitacoraId, options = {}) {
  assertFirestoreEnabled();
  assertAuthenticated();

  const safeBitacoraId = safeString(bitacoraId);

  if (!safeBitacoraId) {
    throw createApiError("Se requiere bitacoraId para consultar la bitácora.", {
      code: "MISSING_BITACORA_ID",
    });
  }

  const ref = doc(db, BITACORAS_COLLECTION, safeBitacoraId);
  const snapshot = options.fromServer ? await getDocFromServer(ref) : await getDoc(ref);

  if (!snapshot.exists()) {
    return null;
  }

  return normalizeBitacoraRecord(snapshot);
}

/**
 * Crea una bitácora nueva.
 */
export async function createBitacora(bitacoraData, options = {}) {
  assertFirestoreEnabled();
  const currentUser = assertAuthenticated();

  const payload = normalizeBitacoraPayload(
    {
      ...(isPlainObject(bitacoraData) ? bitacoraData : {}),
      author: currentUser,
    },
    options
  );
  const bitacorasRef = collection(db, BITACORAS_COLLECTION);

  // Reintentar una importación no duplica las clases ya confirmadas.
  if (/^import_[a-f0-9]{64}$/.test(options.importId || '')) {
    const ref = doc(db, BITACORAS_COLLECTION, options.importId);
    await runTransaction(db, async transaction => {
      const existing = await transaction.get(ref);
      if (!existing.exists()) transaction.set(ref, { ...payload,
        createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    });
    const confirmed = await getDocFromServer(ref);
    if (!confirmed.exists()) throw createApiError('No se pudo confirmar la bitácora importada en Firebase. Reintenta.', { code: 'IMPORT_CONFIRMATION_FAILED' });
    const record = normalizeBitacoraRecord(confirmed);
    await synchronizeBitacoraRepertoire([record]);
    return record;
  }

  const docRef = await addDoc(bitacorasRef, {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const record = await readSavedBitacora(docRef, { id: docRef.id, ...payload, createdAt: new Date(), updatedAt: new Date() });
  if (options.waitForRepertoireSync === false) {
    // La escritura ya fue confirmada. La sincronización secundaria conserva
    // su aviso de error y se reintenta al abrir el perfil si queda pendiente.
    void synchronizeBitacoraRepertoire([record]);
  } else {
    await synchronizeBitacoraRepertoire([record]);
  }
  return record;
}

async function readSavedBitacora(ref, fallback) {
  try {
    const snapshot = await getDocFromServer(ref);
    if (snapshot.exists()) return normalizeBitacoraRecord(snapshot);
  } catch (error) {
    console.warn("La escritura se completó, pero no se pudo leer su versión del servidor.", error);
  }
  return fallback;
}

/**
 * Actualiza una bitácora existente.
 */
export async function updateBitacora(bitacoraId, updates = {}, options = {}) {
  assertFirestoreEnabled();
  const currentUser = assertAuthenticated();

  const safeBitacoraId = safeString(bitacoraId);

  if (!safeBitacoraId) {
    throw createApiError("Se requiere bitacoraId para actualizar la bitácora.", {
      code: "MISSING_BITACORA_ID",
    });
  }

  const ref = doc(db, BITACORAS_COLLECTION, safeBitacoraId);
  const expectedUpdatedAt = Number(options.expectedUpdatedAt) || 0;
  let current = null;
  let normalized = null;

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) {
      throw createApiError("No existe la bitácora que se intenta actualizar.", {
        code: "BITACORA_NOT_FOUND",
        bitacoraId: safeBitacoraId,
      });
    }
    current = normalizeBitacoraRecord(snapshot);
    if (expectedUpdatedAt && getTimestamp(current.updatedAt) !== expectedUpdatedAt) {
      throw createApiError(
        "Otra persona guardó cambios en esta bitácora. Tu borrador se conserva; recarga el historial antes de volver a guardar.",
        { code: "BITACORA_CONFLICT", bitacoraId: safeBitacoraId }
      );
    }
    const author = options.preserveAuthor ? current.author : currentUser;
    const merged = options.fullPayload
      ? { ...(isPlainObject(updates) ? updates : {}), author: currentUser, id: current.id, createdAt: current.createdAt }
      : { ...current, ...(isPlainObject(updates) ? updates : {}), author, id: current.id, createdAt: current.createdAt };
    normalized = normalizeBitacoraPayload(merged, options);
    transaction.update(ref, { ...normalized, updatedAt: serverTimestamp() });
  });
  const record = await readSavedBitacora(ref, { id: safeBitacoraId, ...normalized, createdAt: current?.createdAt || null, updatedAt: new Date() });
  if (options.waitForRepertoireSync === false) {
    void synchronizeBitacoraRepertoire([record]);
  } else {
    await synchronizeBitacoraRepertoire([record]);
  }
  return record;
}

/**
 * Elimina una bitacora existente.
 */
export async function deleteBitacora(bitacoraId) {
  assertFirestoreEnabled();
  assertAuthenticated();

  const safeBitacoraId = safeString(bitacoraId);

  if (!safeBitacoraId) {
    throw createApiError("Se requiere bitacoraId para eliminar la bitacora.", {
      code: "MISSING_BITACORA_ID",
    });
  }

  const current = await getBitacoraById(safeBitacoraId);

  if (!current) {
    throw createApiError("No existe la bitacora que se intenta eliminar.", {
      code: "BITACORA_NOT_FOUND",
      bitacoraId: safeBitacoraId,
    });
  }

  await deleteDoc(doc(db, BITACORAS_COLLECTION, safeBitacoraId));

  return current;
}

export default {
  getBitacoras,
  getBitacorasByStudent,
  getBitacorasByStudentIds,
  getBitacoraById,
  createBitacora,
  updateBitacora,
  deleteBitacora,
};
