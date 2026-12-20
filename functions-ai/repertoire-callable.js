"use strict";

const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { HttpsError, onCall } = require("firebase-functions/v2/https");
const { syncFromBitacoras } = require("./repertoire-sync");
const report = require("./report");

exports.syncBitacoraRepertoire = onCall(
  { region: "us-central1", memory: "256MiB", timeoutSeconds: 180, maxInstances: 10 },
  async request => {
    const email = String(request.auth?.token?.email || "").trim().toLowerCase();
    if (!request.auth || !email || email.includes("/")) {
      throw new HttpsError("unauthenticated", "Inicia sesión para agregar obras al repertorio.");
    }
    const { bitacoraIds, studentId = "" } = request.data || {};
    const validId = id => typeof id === "string" && id.length > 0 && id.length <= 1500 &&
      !id.includes("/") && id !== "." && id !== "..";
    if (!Array.isArray(bitacoraIds) || bitacoraIds.length < 1 || bitacoraIds.length > 40 ||
        !bitacoraIds.every(validId) || (studentId !== "" && !validId(studentId))) {
      throw new HttpsError("invalid-argument", "Selecciona bitácoras válidas.");
    }

    const app = getApps().find(item => item.name === "[DEFAULT]") || initializeApp();
    const db = getFirestore(app);
    const profile = (await db.collection("users").doc(email).get()).data();
    const access = report.resolveAccess(profile, [], { replacement: true });
    if (!access.allowed || !["admin", "teacher"].includes(access.kind)) {
      throw new HttpsError("permission-denied", "Solo el equipo activo puede agregar obras al repertorio.");
    }
    return syncFromBitacoras(db, FieldValue, {
      bitacoraIds: [...new Set(bitacoraIds)], studentId, isAdmin: access.kind === "admin",
    });
  },
);
