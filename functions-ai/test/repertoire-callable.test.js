"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { initializeApp, getApps, deleteApp } = require("firebase-admin/app");

test("repertoire callable initializes the default app even when a named app exists", async () => {
  const other = initializeApp({ projectId: "test-repertoire" }, "other");
  let appUsed, calls = 0;
  const exports = {};
  const db = { collection: () => ({ doc: () => ({ get: async () => ({ data: () => ({}) }) }) }) };
  try {
    vm.runInNewContext(fs.readFileSync(require.resolve("../repertoire-callable"), "utf8"), {
      exports,
      require: name => {
        if (name === "firebase-admin/app") return { initializeApp: () => initializeApp({ projectId: "test-repertoire" }), getApps };
        if (name === "firebase-admin/firestore") return { getFirestore: app => { appUsed = app; require("firebase-admin/firestore").getFirestore(app); return db; }, FieldValue: {} };
        if (name === "firebase-functions/v2/https") return { onCall: (_, callback) => callback, HttpsError: Error };
        if (name === "./report") return { resolveAccess: () => ({ allowed: true, kind: "teacher" }) };
        if (name === "./repertoire-sync") return { syncFromBitacoras: async () => { calls++; return { students: [] }; } };
        throw new Error(name);
      }
    });
    const request = { auth: { token: { email: "test@example.com" } }, data: { bitacoraIds: ["test-id"] } };
    await exports.syncBitacoraRepertoire(request);
    assert.equal(appUsed.name, "[DEFAULT]");
    const firstApp = appUsed;
    await exports.syncBitacoraRepertoire(request);
    assert.equal(appUsed, firstApp);
    assert.equal(calls, 2);
    assert.ok(getApps().includes(other));
  } finally {
    await Promise.all(getApps().map(deleteApp));
  }
});

