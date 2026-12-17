// Cloud Functions for VPP. Only the website visit counter is left (solar, Smart Life devices and
// generators were removed; weather is fetched by the app itself from Open-Meteo).
// Needs the Firebase Blaze plan to deploy; the app works without it (the visit count just stays 0).
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';

initializeApp();
const db = getFirestore();

const REGION = 'asia-south1';

/** YYYY-MM-DD in India time. */
export const istDay = (d) => new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- visits
// Website visit counter shown at the bottom of the pages. Called once per browser per day
// (the app remembers it), by anyone, signed in or not; it can only add 1.
export const countVisit = onCall({ region: REGION }, async () => {
  const day = istDay(new Date());
  const ref = db.doc('stats/visits');
  await db.runTransaction(async (t) => {
    const cur = (await t.get(ref)).data() ?? {};
    const today = cur.day === day ? (cur.today ?? 0) + 1 : 1;
    t.set(ref, { total: (cur.total ?? 0) + 1, day, today, updatedAtMs: Date.now() });
  });
  return { ok: true };
});
