"use strict";

const { createHash } = require("node:crypto");
const { ADMIN, TEACHER, emailKey } = require("./policy");
const components = ["componenteCorporal", "componenteTecnico", "componenteTeorico", "componenteObras"];
const text = value => typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
const key = value => text(value).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const mapRoutes = {
  piano: ["20260815", /\bpiano\b/],
  guitarra: ["20260831", /\bguitarra\b/],
  violin: ["20260831", /\bviolin\b/],
  bateria: ["20260918", /\b(?:bateria|percusion)\b/],
  bajo: ["20261120", /\bbajo\b/],
  ukelele: ["20261115", /\b(?:ukelele|ukulele)\b/],
  "exploracion-en-musica": ["20261115", /\bexploracion\b/],
};

function catalogItems(data, component) {
  const group = Object.values(data[component + "PorArte"] || {}).filter(Array.isArray).flat();
  const nested = Object.values(data.porArte || data.catalogosPorArte || {}).flatMap(area =>
    Array.isArray(area) ? area : Array.isArray(area?.[component]) ? area[component] : []);
  return [...(Array.isArray(data[component]) ? data[component] : []), ...group, ...nested];
}

function unwrap(field) {
  if (field.mapValue) return Object.fromEntries(Object.entries(field.mapValue.fields || {}).map(([k,v]) => [k, unwrap(v)]));
  if (field.arrayValue) return (field.arrayValue.values || []).map(unwrap);
  return Object.values(field)[0];
}

function createProcessTools({ db, FieldValue, HttpsError, fetchCurriculum = async slug => {
  const url = "https://firestore.googleapis.com/v1/projects/mapa-de-experiencias/databases/(default)/documents/published_curricula/";
  const response = await fetch(url + slug, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new HttpsError("unavailable", "El currículo publicado no está disponible.");
  return unwrap({mapValue: {fields: (await response.json()).fields}});
} }) {
  const suggestions = db.collection("activity_catalog_suggestions");
  const catalog = db.collection("app_config").doc("catalogos");
  return async request => {
    const email = emailKey(request.auth?.token?.email);
    if (!request.auth || !email || request.auth.token.email_verified !== true) {
      throw new HttpsError("unauthenticated", "Inicia sesión con tu correo verificado.");
    }
    const profile = (await db.collection("users").doc(email).get()).data() || {};
    const role = text(profile.role).toLowerCase();
    const admin = ADMIN.has(role);
    const teacher = TEACHER.has(role);
    const expiry = Number(profile.hubAccessExpiresAt || 0);
    if ((!admin && !teacher) || profile.active === false || !Number.isFinite(expiry) || (expiry && expiry < Date.now())) {
      throw new HttpsError("permission-denied", "Tu cuenta no tiene acceso de equipo.");
    }
    const data = request.data || {};
    if (data.operation === "route-goal") {
      const studentId = text(data.studentId);
      const processKey = text(data.processKey);
      const slug = text(data.routeTemplateId).replace(/^mapa-/, "");
      const goalId = text(data.goalId);
      const config = Object.hasOwn(mapRoutes, slug) ? mapRoutes[slug] : null;
      if (!config || !/^[a-zA-Z0-9_-]{1,160}$/.test(studentId) || !goalId || typeof data.completed !== "boolean") {
        throw new HttpsError("invalid-argument", "El objetivo o la identidad del estudiante no son válidos.");
      }
      const routeTemplateId = "mapa-" + slug;
      const progressEpoch = routeTemplateId + "-" + config[0] + "-v1";
      const studentRef = db.collection("students").doc(studentId);
      const progressRef = db.collection("student_route_progress").doc(studentId + "__" + routeTemplateId);
      const curriculum = await fetchCurriculum(slug);
      const experience = (curriculum.experiences || []).find(item => (item.skills || []).some(goal => goal.goalId === goalId));
      const goal = experience?.skills.find(item => item.goalId === goalId);
      if (!goal) throw new HttpsError("failed-precondition", "Ese objetivo ya no aparece en el currículo. Recarga la ruta.");
      return db.runTransaction(async tx => {
        const [studentSnap, progressSnap] = await Promise.all([tx.get(studentRef), tx.get(progressRef)]);
        const student = studentSnap.data();
        const current = progressSnap.data() || {};
        const identityMatches = progressSnap.exists && current.studentId === studentId &&
          current.studentKey === studentId && current.routeTemplateId === routeTemplateId &&
          current.progressEpoch === progressEpoch;
        const process = (student?.processes || []).find(item => item.processKey === processKey &&
          config[1].test(key([item.detalle, item.label, item.instrumento].filter(Boolean).join(" "))));
        const existingProcessMatches = identityMatches && current.processKey === processKey;
        // Some older primary records predate the explicit canonical field. A matching
        // document, process and existing route together prove continuity of ownership.
        const confirmedLegacyPrimary = student && !text(student.canonicalStudentId) &&
          student.studentId === studentId && student.studentKey === studentId &&
          !text(student.identityLinkStatus) && !text(student.identityResolutionStatus) &&
          Boolean(process) && existingProcessMatches;
        if (!student || (student.canonicalStudentId !== studentId && !confirmedLegacyPrimary) ||
          (student.legacyAliasOf && student.legacyAliasOf !== studentId)) {
          throw new HttpsError("failed-precondition", "No se pudo confirmar la ficha canónica del estudiante.");
        }
        if (!process && !existingProcessMatches) {
          throw new HttpsError("failed-precondition", "No se pudo confirmar el proceso de este estudiante.");
        }
        if (progressSnap.exists && !identityMatches) {
          throw new HttpsError("failed-precondition", "La identidad del progreso existente requiere revisión.");
        }
        const ids = new Set(current.completedGoalIds || []);
        const history = Array.isArray(current.history) ? current.history : [];
        const wasCompleted = ids.has(goalId);
        if (data.completed) ids.add(goalId);
        else ids.delete(goalId);
        const patch = {
          completedGoalIds: [...ids],
          additionalGoalIds: [...new Set(current.additionalGoalIds || [])].filter(id => !ids.has(id)),
          history: wasCompleted === data.completed ? history : data.completed
            ? [...history, { goalId, title: goal.title || "", component: goal.component || "", experience: experience.order, completedAt: new Date().toISOString() }]
            : history.filter(entry => entry.goalId !== goalId),
        };
        tx.set(progressRef, {
          ...(progressSnap.exists ? {} : { studentId, studentKey: studentId, routeTemplateId, progressEpoch,
            managedByMap: true, processKey, curriculumRevision: curriculum.revision || "", createdAt: FieldValue.serverTimestamp() }),
          ...patch, updatedAt: FieldValue.serverTimestamp(),
          lastUpdatedBy: { uid: request.auth.uid, email, name: text(request.auth.token.name) },
        }, { merge: true });
        return patch;
      });
    }

    if (data.operation === "count-suggestions") {
      if (!admin) throw new HttpsError("permission-denied", "El contador está reservado a administración.");
      const count = await suggestions.where("status", "==", "pending").count().get();
      return { count: count.data().count };
    }

    if (data.operation === "list-suggestions") {
      if (!admin) throw new HttpsError("permission-denied", "La bandeja está reservada a administración.");
      const pending = await suggestions.where("status", "==", "pending").limit(100).get();
      return { items: pending.docs.map(doc => ({ id: doc.id, label: doc.get("label"), component: doc.get("component") })) };
    }
    const submit = data.operation === "suggest";
    const review = data.operation === "review-suggestion";
    if (!submit && !review) throw new HttpsError("invalid-argument", "Acción inválida.");
    if (review && !admin) throw new HttpsError("permission-denied", "Solo administración puede revisar sugerencias.");
    const label = text(data.label);
    const component = text(data.component);
    const normalized = key(label);
    const id = submit ? createHash("sha256").update(component + ":" + normalized).digest("hex") : text(data.id);
    if (!/^[a-f0-9]{64}$/.test(id) || !components.includes(component) || !normalized || label.length > 160) {
      throw new HttpsError("invalid-argument", "Escribe una actividad de hasta 160 caracteres.");
    }
    const proposal = suggestions.doc(id);
    return db.runTransaction(async tx => {
      const [saved, catalogSnap] = await Promise.all([tx.get(proposal), tx.get(catalog)]);
      if (!catalogSnap.exists) throw new HttpsError("failed-precondition", "El catálogo no está disponible.");
      const items = catalogItems(catalogSnap.data(), component);
      const existing = items.find(item => key(item) === normalized);
      if (submit) {
        if (existing) return { status: "existing", label: existing };
        if (saved.get("status") === "pending") return { status: "pending", label: saved.get("label") };
        if (saved.get("status") === "approved") return { status: "existing", label: saved.get("approvedLabel") };
        if (saved.get("status") === "rejected") return { status: "rejected", label };
        tx.create(proposal, { label, component, status: "pending", suggestedBy: email, createdAt: FieldValue.serverTimestamp() });
        return { status: "submitted", label };
      }
      if (saved.get("status") !== "pending") throw new HttpsError("failed-precondition", "Esta sugerencia ya se revisó.");
      const reject = data.action === "reject";
      if (!reject && data.action !== "approve") throw new HttpsError("invalid-argument", "Decisión inválida.");
      const approvedLabel = existing || label;
      if (!reject && !existing) tx.update(catalog, { [component]: FieldValue.arrayUnion(label), updatedAt: FieldValue.serverTimestamp() });
      tx.update(proposal, { status: reject ? "rejected" : "approved", reviewedBy: email,
        reviewedAt: FieldValue.serverTimestamp(), ...(reject ? {} : { approvedLabel, approvedComponent: component }) });
      return { status: reject ? "rejected" : existing ? "linked" : "approved" };
    });
  };
}

module.exports = { createProcessTools, catalogItems, key };
