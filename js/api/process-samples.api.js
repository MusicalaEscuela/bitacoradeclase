import { addDoc, collection, db, getDocs, orderBy, query, serverTimestamp } from "../firebase.client.js?v=20261009.1";

function samplesRef(studentId) {
  return collection(db, "students", studentId, "process_samples");
}

export async function listStudentProcessSamples(studentId) {
  const snap = await getDocs(query(samplesRef(studentId), orderBy("createdAt", "desc")));
  return snap.docs.map(item => item.data());
}

export async function addStudentProcessSample(studentId, sample) {
  await addDoc(samplesRef(studentId), { title: sample.title, url: sample.url, createdAt: serverTimestamp() });
}
