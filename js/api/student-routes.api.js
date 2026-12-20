import {
  getRouteTemplatesCollectionName,
  getStudentRouteProgressCollectionName,
  getStudentRoutesCollectionName,
} from "../config.js?v=20261009.1";
import {
  db,
  doc,
  getCurrentUser,
  getDoc,
  getDocFromServer,
  runTransaction,
  normalizeTimestamps,
  serverTimestamp,
  setDoc,
} from "../firebase.client.js?v=20261009.1";
import {
  isPlainObject,
  toArraySafe,
  toStringSafe,
  uniqueStrings,
} from "../utils/shared.js";
import {
  isCurrentMapPianoProgressRecord,
  isCurrentMapGuitarProgressRecord,
  isCurrentMapViolinProgressRecord,
  isCurrentMapBateriaProgressRecord,
  isCurrentMapUkeleleProgressRecord,
  isCurrentMapExploracionProgressRecord,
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
} from "../utils/map-piano-route.js";

const STUDENT_ROUTES_COLLECTION = getStudentRoutesCollectionName();
const ROUTE_TEMPLATES_COLLECTION = getRouteTemplatesCollectionName();
const STUDENT_ROUTE_PROGRESS_COLLECTION = getStudentRouteProgressCollectionName();
const DEFAULT_PROCESS_KEY = "general";
const PROGRESS_FIELDS = [
  "completedGoalIds",
  "activeGoalIds",
  "additionalGoalIds",
  "history",
  "milestones",
  "stage",
  "experience",
  "recommendations",
  "progressEpoch",
  "curriculumRevision",
];

function createApiError(message, extra = {}) {
  const error = new Error(message);
  Object.assign(error, extra);
  return error;
}

function assertAuthenticated() {
  const currentUser = getCurrentUser();

  if (!currentUser?.uid) {
    throw createApiError(
      "Debes iniciar sesión con Google para consultar o guardar la ruta del estudiante.",
      { code: "AUTH_REQUIRED" }
    );
  }

  return currentUser;
}

function normalizeHistoryEntry(entry = {}) {
  if (!isPlainObject(entry)) return null;

  const goalId = toStringSafe(entry.goalId);
  if (!goalId) return null;

  return {
    goalId,
    title: toStringSafe(entry.title),
    component: toStringSafe(entry.component),
    experience: Number(entry.experience) || 1,
    completedAt: entry.completedAt || null,
  };
}

function normalizeCustomGoal(goal = {}, index = 0) {
  if (!isPlainObject(goal)) return null;

  const title = toStringSafe(goal.title);
  if (!title) return null;

  return {
    id: toStringSafe(goal.id) || `custom-goal-${index + 1}`,
    title,
    component: toStringSafe(goal.component) || "general",
    componentLabel: toStringSafe(goal.componentLabel),
    section: toStringSafe(goal.section),
    experience: Number(goal.experience) || 1,
    order: Number(goal.order) || index + 1,
    description: toStringSafe(goal.description),
  };
}

function normalizeExperienceDescriptions(descriptions = {}) {
  if (!isPlainObject(descriptions)) return {};

  return Object.entries(descriptions).reduce((acc, [key, value]) => {
    const experience = Number(key);
    const description = toStringSafe(value);
    if (Number.isFinite(experience) && experience > 0 && description) {
      acc[String(experience)] = description;
    }
    return acc;
  }, {});
}

function normalizeMilestone(milestone = {}) {
  if (!isPlainObject(milestone)) return null;

  const experience = Number(milestone.experience);
  if (!Number.isFinite(experience) || experience <= 0) return null;

  return {
    experience,
    total: Number(milestone.total) || 0,
    completed: Number(milestone.completed) || 0,
    unlocked: Boolean(milestone.unlocked),
    done: Boolean(milestone.done),
  };
}

function normalizeStudentRouteRecord(data = {}, studentId = "") {
  const normalized = normalizeTimestamps(isPlainObject(data) ? data : {});
  const safeStudentId =
    toStringSafe(normalized.studentId || normalized.studentKey) ||
    toStringSafe(studentId);

  return {
    studentId: safeStudentId,
    studentKey:
      toStringSafe(normalized.studentKey || normalized.studentId) || safeStudentId,
    processKey: toStringSafe(normalized.processKey || DEFAULT_PROCESS_KEY),
    processLabel: toStringSafe(normalized.processLabel || normalized.focusArea),
    studentName: toStringSafe(
      normalized.studentName || normalized.nombre || normalized.displayName
    ),
    routeTemplateId: toStringSafe(
      normalized.routeTemplateId ||
        normalized.id ||
        normalized.templateId ||
        normalized.instrumentKey ||
        normalized.areaKey ||
        normalized.processKey ||
        normalized.presetId
    ),
    areaKey: toStringSafe(normalized.areaKey),
    instrumentKey: toStringSafe(normalized.instrumentKey),
    presetId: toStringSafe(normalized.presetId || "musicala_base_v1"),
    routeName: toStringSafe(normalized.routeName || "Ruta base Musicala"),
    managedByMap: normalized.managedByMap === true,
    progressEpoch: toStringSafe(normalized.progressEpoch),
    curriculumRevision: toStringSafe(
      normalized.curriculumRevision || normalized.revision
    ),
    stage: toStringSafe(normalized.stage || normalized.etapa || "Experiencia 1"),
    experience: Number(normalized.experience) || 1,
    focusArea: toStringSafe(normalized.focusArea),
    completedGoalIds: uniqueStrings(normalized.completedGoalIds),
    activeGoalIds: uniqueStrings(normalized.activeGoalIds),
    additionalGoalIds: uniqueStrings(normalized.additionalGoalIds),
    milestones: toArraySafe(normalized.milestones)
      .map(normalizeMilestone)
      .filter(Boolean),
    recommendations: uniqueStrings(normalized.recommendations),
    customGoals: toArraySafe(normalized.customGoals || normalized.goals)
      .map(normalizeCustomGoal)
      .filter(Boolean),
    experienceDescriptions: normalizeExperienceDescriptions(
      normalized.experienceDescriptions
    ),
    history: toArraySafe(normalized.history)
      .map(normalizeHistoryEntry)
      .filter(Boolean),
    createdAt: normalized.createdAt || null,
    updatedAt: normalized.updatedAt || null,
    lastUpdatedBy: isPlainObject(normalized.lastUpdatedBy)
      ? {
          uid: toStringSafe(normalized.lastUpdatedBy.uid),
          email: toStringSafe(normalized.lastUpdatedBy.email),
          name: toStringSafe(normalized.lastUpdatedBy.name),
        }
      : null,
  };
}

function splitRouteStructure(route = {}) {
  const normalized = normalizeStudentRouteRecord(route);
  return {
    id: normalized.routeTemplateId,
    routeTemplateId: normalized.routeTemplateId,
    areaKey: normalized.areaKey,
    instrumentKey: normalized.instrumentKey,
    processKey: normalized.processKey,
    processLabel: normalized.processLabel,
    presetId: normalized.presetId,
    routeName: normalized.routeName,
    focusArea: normalized.focusArea,
    customGoals: normalized.customGoals,
    goals: normalized.customGoals,
    experienceDescriptions: normalized.experienceDescriptions,
    active: route?.active !== false,
    createdAt: normalized.createdAt,
    updatedAt: normalized.updatedAt,
    lastUpdatedBy: normalized.lastUpdatedBy,
  };
}

function splitRouteProgress(route = {}) {
  const normalized = normalizeStudentRouteRecord(route);
  return {
    studentId: normalized.studentId,
    studentKey: normalized.studentKey,
    processKey: normalized.processKey,
    processLabel: normalized.processLabel,
    studentName: normalized.studentName,
    routeTemplateId: normalized.routeTemplateId,
    managedByMap: normalized.managedByMap,
    progressEpoch: normalized.progressEpoch,
    curriculumRevision: normalized.curriculumRevision,
    stage: normalized.stage,
    experience: normalized.experience,
    completedGoalIds: normalized.completedGoalIds,
    activeGoalIds: normalized.activeGoalIds,
    additionalGoalIds: normalized.additionalGoalIds,
    milestones: normalized.milestones,
    recommendations: normalized.recommendations,
    history: normalized.history,
    createdAt: normalized.createdAt,
    updatedAt: normalized.updatedAt,
    lastUpdatedBy: normalized.lastUpdatedBy,
  };
}

function mergeRouteStructureAndProgress(structure = null, progress = null) {
  if (!structure && !progress) return null;
  const route = {
    ...(structure || progress || {}),
  };

  PROGRESS_FIELDS.forEach((field) => {
    if (progress && progress[field] !== undefined && progress[field] !== null) {
      route[field] = progress[field];
    }
  });

  return route;
}

function buildStudentRouteDocId(studentId, processKey = "") {
  const safeStudentId = toStringSafe(studentId);
  const safeProcessKey = toStringSafe(processKey || DEFAULT_PROCESS_KEY);
  return `${safeStudentId}__${safeProcessKey}`;
}

function resolveRouteTemplateId(route = {}, options = {}) {
  return (
    toStringSafe(options.routeTemplateId) ||
    toStringSafe(route?.routeTemplateId) ||
    toStringSafe(route?.instrumentKey) ||
    toStringSafe(route?.areaKey) ||
    toStringSafe(route?.processKey) ||
    DEFAULT_PROCESS_KEY
  );
}

function buildStudentRouteProgressDocId(studentId, routeTemplateId = "") {
  const safeStudentId = toStringSafe(studentId);
  const safeRouteTemplateId = toStringSafe(routeTemplateId || DEFAULT_PROCESS_KEY);
  return `${safeStudentId}__${safeRouteTemplateId}`;
}

function buildPersistedRoutePayload(studentId, route = {}, options = {}) {
  const safeStudentId = toStringSafe(studentId);
  if (!safeStudentId) {
    throw createApiError("Se requiere studentId para guardar la ruta.", {
      code: "MISSING_STUDENT_ID",
    });
  }

  const student = isPlainObject(options.student) ? options.student : {};
  const currentUser = assertAuthenticated();
  const normalizedRoute = normalizeStudentRouteRecord(route, safeStudentId);
  const routeTemplateId = resolveRouteTemplateId(normalizedRoute, options);

  return {
    ...normalizedRoute,
    studentId: safeStudentId,
    routeTemplateId,
    areaKey: toStringSafe(options.areaKey || normalizedRoute.areaKey || routeTemplateId),
    instrumentKey: toStringSafe(
      options.instrumentKey || normalizedRoute.instrumentKey || routeTemplateId
    ),
    studentKey:
      toStringSafe(student.studentKey || student.studentId) || safeStudentId,
    studentName: toStringSafe(
      student.nombreCompleto ||
        student.nombre ||
        student.name ||
        normalizedRoute.studentName
    ),
    lastUpdatedBy: {
      uid: toStringSafe(currentUser.uid),
      email: toStringSafe(currentUser.email).toLowerCase(),
      name: toStringSafe(currentUser.name || currentUser.displayName),
    },
  };
}

export async function getStudentRouteRecord(studentId, options = {}) {
  assertAuthenticated();

  const safeStudentId = toStringSafe(studentId);
  if (!safeStudentId) {
    throw createApiError("Se requiere studentId para consultar la ruta.", {
      code: "MISSING_STUDENT_ID",
    });
  }

  const processKey = toStringSafe(options.processKey || DEFAULT_PROCESS_KEY);
  const routeTemplateId = toStringSafe(options.routeTemplateId || processKey || DEFAULT_PROCESS_KEY);
  const processDocId = buildStudentRouteDocId(safeStudentId, processKey);
  let templateSnapshot = await getDoc(
    doc(db, ROUTE_TEMPLATES_COLLECTION, routeTemplateId)
  );

  let legacySnapshot = null;
  if (!templateSnapshot.exists()) {
    legacySnapshot = await getDoc(doc(db, STUDENT_ROUTES_COLLECTION, processDocId));
    if (!legacySnapshot.exists()) {
      legacySnapshot = await getDoc(doc(db, STUDENT_ROUTES_COLLECTION, safeStudentId));
    }
  }

  const structure = templateSnapshot.exists()
    ? splitRouteStructure(
        normalizeStudentRouteRecord(
          { routeTemplateId, ...templateSnapshot.data() },
          safeStudentId
        )
      )
    : legacySnapshot?.exists()
    ? splitRouteStructure(normalizeStudentRouteRecord(legacySnapshot.data(), safeStudentId))
    : null;
  const legacyProgress = legacySnapshot?.exists()
    ? splitRouteProgress(normalizeStudentRouteRecord(legacySnapshot.data(), safeStudentId))
    : null;

  let progressSnapshot = await getDoc(
    doc(
      db,
      STUDENT_ROUTE_PROGRESS_COLLECTION,
      buildStudentRouteProgressDocId(safeStudentId, routeTemplateId)
    )
  );

  if (!progressSnapshot.exists()) {
    progressSnapshot = await getDoc(
      doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, processDocId)
    );
  }

  const progress = progressSnapshot.exists()
    ? splitRouteProgress(normalizeStudentRouteRecord(progressSnapshot.data(), safeStudentId))
    : legacyProgress;

  return mergeRouteStructureAndProgress(structure, progress);
}

function assertMapPianoCanonicalStudentId(studentId) {
  const safeStudentId = toStringSafe(studentId);
  if (!safeStudentId) {
    throw createApiError(
      "Se requiere un ID canónico explícito para guardar el avance de Piano.",
      { code: "INVALID_CANONICAL_STUDENT_ID" }
    );
  }
  return safeStudentId;
}

export async function getMapPianoProgressRecord(canonicalStudentId) {
  assertAuthenticated();
  const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const snapshot = await getDoc(
    doc(
      db,
      STUDENT_ROUTE_PROGRESS_COLLECTION,
      buildStudentRouteProgressDocId(
        safeStudentId,
        MAP_PIANO_ROUTE_TEMPLATE_ID
      )
    )
  );
  if (!snapshot.exists()) return null;

  const rawProgress = snapshot.data();
  if (!isCurrentMapPianoProgressRecord(rawProgress, safeStudentId)) {
    return null;
  }
  const progress = splitRouteProgress(
    normalizeStudentRouteRecord(rawProgress, safeStudentId)
  );
  return progress;
}

export async function getMapGuitarProgressRecord(canonicalStudentId) {
  assertAuthenticated();
  const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const snapshot = await getDoc(doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(safeStudentId, MAP_GUITAR_ROUTE_TEMPLATE_ID)));
  if (!snapshot.exists() || !isCurrentMapGuitarProgressRecord(snapshot.data(), safeStudentId)) return null;
  return splitRouteProgress(normalizeStudentRouteRecord(snapshot.data(), safeStudentId));
}

export async function getMapViolinProgressRecord(canonicalStudentId) {
  assertAuthenticated();
  const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const snapshot = await getDoc(doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(safeStudentId, MAP_VIOLIN_ROUTE_TEMPLATE_ID)));
  if (!snapshot.exists() || !isCurrentMapViolinProgressRecord(snapshot.data(), safeStudentId)) return null;
  return splitRouteProgress(normalizeStudentRouteRecord(snapshot.data(), safeStudentId));
}
export async function getMapBateriaProgressRecord(canonicalStudentId) {
  assertAuthenticated(); const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const snapshot = await getDoc(doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(safeStudentId, MAP_BATERIA_ROUTE_TEMPLATE_ID)));
  if (!snapshot.exists() || !isCurrentMapBateriaProgressRecord(snapshot.data(), safeStudentId)) return null;
  return splitRouteProgress(normalizeStudentRouteRecord(snapshot.data(), safeStudentId));
}

export async function getMapUkeleleProgressRecord(canonicalStudentId) {
  assertAuthenticated(); const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const snapshot = await getDoc(doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(safeStudentId, MAP_UKELELE_ROUTE_TEMPLATE_ID)));
  if (!snapshot.exists() || !isCurrentMapUkeleleProgressRecord(snapshot.data(), safeStudentId)) return null;
  return splitRouteProgress(normalizeStudentRouteRecord(snapshot.data(), safeStudentId));
}

export async function getMapExploracionProgressRecord(canonicalStudentId) {
  assertAuthenticated(); const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const snapshot = await getDoc(doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(safeStudentId, MAP_EXPLORACION_ROUTE_TEMPLATE_ID)));
  if (!snapshot.exists() || !isCurrentMapExploracionProgressRecord(snapshot.data(), safeStudentId)) return null;
  return splitRouteProgress(normalizeStudentRouteRecord(snapshot.data(), safeStudentId));
}

async function saveRouteDocument(collectionName, studentId, route = {}, options = {}, picker) {
  const safeStudentId = toStringSafe(studentId);
  const payload = buildPersistedRoutePayload(safeStudentId, route, options);
  const persistedPayload = picker(payload);
  const routeTemplateId = resolveRouteTemplateId(persistedPayload, options);
  const processKey =
    toStringSafe(options.processKey || persistedPayload.processKey) ||
    routeTemplateId ||
    DEFAULT_PROCESS_KEY;
  const ref =
    collectionName === ROUTE_TEMPLATES_COLLECTION
      ? doc(db, collectionName, routeTemplateId)
      : doc(
          db,
          collectionName,
          buildStudentRouteProgressDocId(safeStudentId, routeTemplateId)
        );

  const data = {
    ...persistedPayload,
    routeTemplateId,
    processKey,
    updatedAt: serverTimestamp(),
    createdAt: persistedPayload.createdAt || serverTimestamp(),
  };
  if (options.goalChange && collectionName === STUDENT_ROUTE_PROGRESS_COLLECTION) {
    const committed = await commitRouteProgress(ref, data, options.goalChange);
    return { ...payload, ...committed };
  } else {
    await setDoc(ref, data, { merge: true });
  }

  return (
    (await getStudentRouteRecord(safeStudentId, {
      processKey,
      routeTemplateId,
    })) || payload
  );
}

export async function saveStudentRouteRecord(studentId, route = {}, options = {}) {
  return saveRouteDocument(
    ROUTE_TEMPLATES_COLLECTION,
    studentId,
    route,
    options,
    splitRouteStructure
  );
}

export async function saveStudentRouteProgressRecord(studentId, route = {}, options = {}) {
  return saveRouteDocument(
    STUDENT_ROUTE_PROGRESS_COLLECTION,
    studentId,
    route,
    options,
    splitRouteProgress
  );
}

export async function addMapRouteObjective(canonicalStudentId, route, goalId, options = {}) {
  const studentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const template = toStringSafe(route.routeTemplateId);
  const supported = [MAP_PIANO_ROUTE_TEMPLATE_ID, MAP_GUITAR_ROUTE_TEMPLATE_ID, MAP_VIOLIN_ROUTE_TEMPLATE_ID, MAP_BATERIA_ROUTE_TEMPLATE_ID, MAP_UKELELE_ROUTE_TEMPLATE_ID, MAP_EXPLORACION_ROUTE_TEMPLATE_ID];
  const goals = (route.experiences || []).flatMap(experience => experience.skills || []);
  if (!supported.includes(template) || !goals.some(goal => goal.id === goalId) || route.progressIdentityReady !== true) {
    throw createApiError("No se pudo validar el objetivo y la identidad del estudiante.");
  }
  const payload = splitRouteProgress(buildPersistedRoutePayload(studentId, route, {
    ...options, student: { ...(options.student || {}), studentId, studentKey: studentId },
  }));
  const ref = doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(studentId, template));
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    const existing = snapshot.exists() ? snapshot.data() : payload;
    if (existing.studentId !== studentId || existing.studentKey !== studentId ||
        existing.routeTemplateId !== template || existing.progressEpoch !== route.progressEpoch) {
      throw createApiError("La ruta cambió. Recarga los objetivos antes de agregar otro.");
    }
    if ((existing.completedGoalIds || []).includes(goalId)) {
      throw createApiError("Este objetivo ya se logró. Recarga la ruta para elegir el siguiente.");
    }
    const additionalGoalIds = uniqueStrings([...(existing.additionalGoalIds || []), goalId]);
    transaction.set(ref, {
      ...(snapshot.exists() ? {} : payload),
      additionalGoalIds, updatedAt: serverTimestamp(), lastUpdatedBy: payload.lastUpdatedBy,
    }, { merge: true });
  });
  const saved = await getDocFromServer(ref);
  if (!saved.exists() || !(saved.data().additionalGoalIds || []).includes(goalId)) {
    throw createApiError("No se pudo confirmar el objetivo adicional guardado. Recarga la ruta.");
  }
  return splitRouteProgress(saved.data());
}

export async function removeMapRouteObjectives(canonicalStudentId, route, goalId = null, options = {}) {
  const studentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const template = toStringSafe(route.routeTemplateId);
  const supported = [MAP_PIANO_ROUTE_TEMPLATE_ID, MAP_GUITAR_ROUTE_TEMPLATE_ID, MAP_VIOLIN_ROUTE_TEMPLATE_ID, MAP_BATERIA_ROUTE_TEMPLATE_ID, MAP_UKELELE_ROUTE_TEMPLATE_ID, MAP_EXPLORACION_ROUTE_TEMPLATE_ID];
  if (!supported.includes(template) || route.progressIdentityReady !== true ||
      (goalId !== null && !(route.additionalGoalIds || []).includes(goalId))) {
    throw createApiError("No se pudo validar el objetivo adicional y la identidad del estudiante.");
  }
  const payload = buildPersistedRoutePayload(studentId, route, options);
  const ref = doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(studentId, template));
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw createApiError("Recarga la ruta antes de retirar objetivos.");
    const existing = snapshot.data();
    if (existing.studentId !== studentId || existing.studentKey !== studentId ||
        existing.routeTemplateId !== template || existing.progressEpoch !== route.progressEpoch) {
      throw createApiError("La ruta cambió. Recarga los objetivos antes de retirar adicionales.");
    }
    const completed = new Set(existing.completedGoalIds || []);
    const additionalGoalIds = uniqueStrings(existing.additionalGoalIds || [])
      .filter(id => completed.has(id) || (goalId !== null && id !== goalId));
    transaction.set(ref, { additionalGoalIds, updatedAt: serverTimestamp(), lastUpdatedBy: payload.lastUpdatedBy }, { merge: true });
  });
  const saved = await getDocFromServer(ref);
  if (!saved.exists()) throw createApiError("No se pudo confirmar el cambio. Recarga la ruta.");
  const data = saved.data();
  const pending = (data.additionalGoalIds || []).filter(id => !(data.completedGoalIds || []).includes(id));
  if (goalId === null ? pending.length > 0 : pending.includes(goalId)) {
    throw createApiError("No se pudo confirmar el retiro de los adicionales. Recarga la ruta.");
  }
  return splitRouteProgress(data);
}

async function commitRouteProgress(ref, payload, goalChange) {
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    const existing = snapshot.exists() ? snapshot.data() : {};
    const sameRoute = existing.progressEpoch === payload.progressEpoch && existing.routeTemplateId === payload.routeTemplateId;
    if (goalChange) {
      const overwriteProgress = !snapshot.exists() || (payload.managedByMap && !sameRoute);
      const base = overwriteProgress ? payload : existing;
      const { goalId, completed, entry } = goalChange;
      const completedIds = new Set(base.completedGoalIds || []);
      const history = Array.isArray(base.history) ? base.history : [];
      const alreadyCompleted = completedIds.has(goalId);
      if (completed) completedIds.add(goalId);
      else completedIds.delete(goalId);
      const patch = {
        ...(overwriteProgress ? payload : {}),
        completedGoalIds: [...completedIds],
        history: completed === alreadyCompleted ? history
          : completed ? [...history, entry] : history.filter(item => item?.goalId !== goalId),
        ...(payload.managedByMap ? {
          additionalGoalIds: uniqueStrings(base.additionalGoalIds || []).filter(id => !completedIds.has(id)),
        } : {}),
        updatedAt: payload.updatedAt,
        lastUpdatedBy: payload.lastUpdatedBy,
      };
      transaction.set(ref, patch, { merge: true });
      return splitRouteProgress({ ...base, ...patch });
    }
    const completed = new Set(payload.completedGoalIds || []);
    // La selección del servidor manda: una pestaña antigua no debe volver
    // a agregar objetivos que ya se retiraron desde otra sesión.
    const additionalGoalIds = uniqueStrings(sameRoute
      ? existing.additionalGoalIds || []
      : payload.additionalGoalIds || []).filter(id => !completed.has(id));
    transaction.set(ref, { ...payload, additionalGoalIds }, { merge: true });
  });
}

export async function saveMapPianoProgressRecord(
  canonicalStudentId,
  route = {},
  options = {}
) {
  const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const strictOptions = {
    ...options,
    routeTemplateId: MAP_PIANO_ROUTE_TEMPLATE_ID,
    instrumentKey: MAP_PIANO_ROUTE_TEMPLATE_ID,
    areaKey: MAP_PIANO_ROUTE_TEMPLATE_ID,
    student: {
      ...(isPlainObject(options?.student) ? options.student : {}),
      studentId: safeStudentId,
      studentKey: safeStudentId,
    },
  };
  const payload = buildPersistedRoutePayload(
    safeStudentId,
    {
      ...route,
      managedByMap: true,
      routeTemplateId: MAP_PIANO_ROUTE_TEMPLATE_ID,
      progressEpoch: MAP_PIANO_PROGRESS_EPOCH,
      curriculumRevision: toStringSafe(
        route?.curriculumRevision || route?.revision
      ),
    },
    strictOptions
  );
  const persistedPayload = {
    ...splitRouteProgress(payload),
    studentId: safeStudentId,
    studentKey: safeStudentId,
    managedByMap: true,
    routeTemplateId: MAP_PIANO_ROUTE_TEMPLATE_ID,
    progressEpoch: MAP_PIANO_PROGRESS_EPOCH,
    curriculumRevision: toStringSafe(
      route?.curriculumRevision || route?.revision
    ),
  };
  const ref = doc(
    db,
    STUDENT_ROUTE_PROGRESS_COLLECTION,
    buildStudentRouteProgressDocId(
      safeStudentId,
      MAP_PIANO_ROUTE_TEMPLATE_ID
    )
  );

  const committed = await commitRouteProgress(
    ref,
    {
      ...persistedPayload,
      updatedAt: serverTimestamp(),
      createdAt: persistedPayload.createdAt || serverTimestamp(),
    },
    options.goalChange
  );

  return committed || (await getMapPianoProgressRecord(safeStudentId)) || persistedPayload;
}

export async function saveMapGuitarProgressRecord(canonicalStudentId, route = {}, options = {}) {
  const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const strictOptions = {
    ...options,
    routeTemplateId: MAP_GUITAR_ROUTE_TEMPLATE_ID,
    instrumentKey: MAP_GUITAR_ROUTE_TEMPLATE_ID,
    areaKey: MAP_GUITAR_ROUTE_TEMPLATE_ID,
    student: { ...(isPlainObject(options?.student) ? options.student : {}), studentId: safeStudentId, studentKey: safeStudentId },
  };
  const payload = buildPersistedRoutePayload(safeStudentId, {
    ...route, managedByMap: true, routeTemplateId: MAP_GUITAR_ROUTE_TEMPLATE_ID,
    progressEpoch: MAP_GUITAR_PROGRESS_EPOCH,
    curriculumRevision: toStringSafe(route?.curriculumRevision || route?.revision),
  }, strictOptions);
  const persistedPayload = {
    ...splitRouteProgress(payload), studentId: safeStudentId, studentKey: safeStudentId,
    managedByMap: true, routeTemplateId: MAP_GUITAR_ROUTE_TEMPLATE_ID,
    progressEpoch: MAP_GUITAR_PROGRESS_EPOCH,
    curriculumRevision: toStringSafe(route?.curriculumRevision || route?.revision),
  };
  const committed = await commitRouteProgress(doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(safeStudentId, MAP_GUITAR_ROUTE_TEMPLATE_ID)), {
    ...persistedPayload, updatedAt: serverTimestamp(), createdAt: persistedPayload.createdAt || serverTimestamp(),
  }, options.goalChange);
  return committed || (await getMapGuitarProgressRecord(safeStudentId)) || persistedPayload;
}

export async function saveMapViolinProgressRecord(canonicalStudentId, route = {}, options = {}) {
  const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const strictOptions = {
    ...options,
    routeTemplateId: MAP_VIOLIN_ROUTE_TEMPLATE_ID,
    instrumentKey: MAP_VIOLIN_ROUTE_TEMPLATE_ID,
    areaKey: MAP_VIOLIN_ROUTE_TEMPLATE_ID,
    student: { ...(isPlainObject(options?.student) ? options.student : {}), studentId: safeStudentId, studentKey: safeStudentId },
  };
  const payload = buildPersistedRoutePayload(safeStudentId, {
    ...route, managedByMap: true, routeTemplateId: MAP_VIOLIN_ROUTE_TEMPLATE_ID,
    progressEpoch: MAP_VIOLIN_PROGRESS_EPOCH,
    curriculumRevision: toStringSafe(route?.curriculumRevision || route?.revision),
  }, strictOptions);
  const persistedPayload = {
    ...splitRouteProgress(payload), studentId: safeStudentId, studentKey: safeStudentId,
    managedByMap: true, routeTemplateId: MAP_VIOLIN_ROUTE_TEMPLATE_ID,
    progressEpoch: MAP_VIOLIN_PROGRESS_EPOCH,
    curriculumRevision: toStringSafe(route?.curriculumRevision || route?.revision),
  };
  const committed = await commitRouteProgress(doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(safeStudentId, MAP_VIOLIN_ROUTE_TEMPLATE_ID)), {
    ...persistedPayload, updatedAt: serverTimestamp(), createdAt: persistedPayload.createdAt || serverTimestamp(),
  }, options.goalChange);
  return committed || (await getMapViolinProgressRecord(safeStudentId)) || persistedPayload;
}

export async function saveMapBateriaProgressRecord(canonicalStudentId, route = {}, options = {}) {
  const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const strictOptions = { ...options, routeTemplateId: MAP_BATERIA_ROUTE_TEMPLATE_ID, instrumentKey: MAP_BATERIA_ROUTE_TEMPLATE_ID, areaKey: MAP_BATERIA_ROUTE_TEMPLATE_ID, student: { ...(isPlainObject(options?.student) ? options.student : {}), studentId: safeStudentId, studentKey: safeStudentId } };
  const payload = buildPersistedRoutePayload(safeStudentId, { ...route, managedByMap: true, routeTemplateId: MAP_BATERIA_ROUTE_TEMPLATE_ID, progressEpoch: MAP_BATERIA_PROGRESS_EPOCH, curriculumRevision: toStringSafe(route?.curriculumRevision || route?.revision) }, strictOptions);
  const persistedPayload = { ...splitRouteProgress(payload), studentId: safeStudentId, studentKey: safeStudentId, managedByMap: true, routeTemplateId: MAP_BATERIA_ROUTE_TEMPLATE_ID, progressEpoch: MAP_BATERIA_PROGRESS_EPOCH, curriculumRevision: toStringSafe(route?.curriculumRevision || route?.revision) };
  const committed = await commitRouteProgress(doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(safeStudentId, MAP_BATERIA_ROUTE_TEMPLATE_ID)), { ...persistedPayload, updatedAt: serverTimestamp(), createdAt: persistedPayload.createdAt || serverTimestamp() }, options.goalChange);
  return committed || (await getMapBateriaProgressRecord(safeStudentId)) || persistedPayload;
}

export async function saveMapUkeleleProgressRecord(canonicalStudentId, route = {}, options = {}) {
  const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const strictOptions = { ...options, routeTemplateId: MAP_UKELELE_ROUTE_TEMPLATE_ID, instrumentKey: MAP_UKELELE_ROUTE_TEMPLATE_ID, areaKey: MAP_UKELELE_ROUTE_TEMPLATE_ID, student: { ...(isPlainObject(options?.student) ? options.student : {}), studentId: safeStudentId, studentKey: safeStudentId } };
  const payload = buildPersistedRoutePayload(safeStudentId, { ...route, managedByMap: true, routeTemplateId: MAP_UKELELE_ROUTE_TEMPLATE_ID, progressEpoch: MAP_UKELELE_PROGRESS_EPOCH, curriculumRevision: toStringSafe(route?.curriculumRevision || route?.revision) }, strictOptions);
  const persistedPayload = { ...splitRouteProgress(payload), studentId: safeStudentId, studentKey: safeStudentId, managedByMap: true, routeTemplateId: MAP_UKELELE_ROUTE_TEMPLATE_ID, progressEpoch: MAP_UKELELE_PROGRESS_EPOCH, curriculumRevision: toStringSafe(route?.curriculumRevision || route?.revision) };
  const committed = await commitRouteProgress(doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(safeStudentId, MAP_UKELELE_ROUTE_TEMPLATE_ID)), { ...persistedPayload, updatedAt: serverTimestamp(), createdAt: persistedPayload.createdAt || serverTimestamp() }, options.goalChange);
  return committed || (await getMapUkeleleProgressRecord(safeStudentId)) || persistedPayload;
}

export async function saveMapExploracionProgressRecord(canonicalStudentId, route = {}, options = {}) {
  const safeStudentId = assertMapPianoCanonicalStudentId(canonicalStudentId);
  const strictOptions = { ...options, routeTemplateId: MAP_EXPLORACION_ROUTE_TEMPLATE_ID, instrumentKey: MAP_EXPLORACION_ROUTE_TEMPLATE_ID, areaKey: MAP_EXPLORACION_ROUTE_TEMPLATE_ID, student: { ...(isPlainObject(options?.student) ? options.student : {}), studentId: safeStudentId, studentKey: safeStudentId } };
  const payload = buildPersistedRoutePayload(safeStudentId, { ...route, managedByMap: true, routeTemplateId: MAP_EXPLORACION_ROUTE_TEMPLATE_ID, progressEpoch: MAP_EXPLORACION_PROGRESS_EPOCH, curriculumRevision: toStringSafe(route?.curriculumRevision || route?.revision) }, strictOptions);
  const persistedPayload = { ...splitRouteProgress(payload), studentId: safeStudentId, studentKey: safeStudentId, managedByMap: true, routeTemplateId: MAP_EXPLORACION_ROUTE_TEMPLATE_ID, progressEpoch: MAP_EXPLORACION_PROGRESS_EPOCH, curriculumRevision: toStringSafe(route?.curriculumRevision || route?.revision) };
  const committed = await commitRouteProgress(doc(db, STUDENT_ROUTE_PROGRESS_COLLECTION, buildStudentRouteProgressDocId(safeStudentId, MAP_EXPLORACION_ROUTE_TEMPLATE_ID)), { ...persistedPayload, updatedAt: serverTimestamp(), createdAt: persistedPayload.createdAt || serverTimestamp() }, options.goalChange);
  return committed || (await getMapExploracionProgressRecord(safeStudentId)) || persistedPayload;
}

export default {
  getStudentRouteRecord,
  getMapPianoProgressRecord,
  getMapGuitarProgressRecord,
  getMapViolinProgressRecord,
  getMapBateriaProgressRecord,
  getMapUkeleleProgressRecord,
  getMapExploracionProgressRecord,
  saveStudentRouteRecord,
  saveStudentRouteProgressRecord,
  saveMapPianoProgressRecord,
  saveMapGuitarProgressRecord,
  saveMapViolinProgressRecord,
  saveMapBateriaProgressRecord,
  saveMapUkeleleProgressRecord,
  saveMapExploracionProgressRecord,
};
