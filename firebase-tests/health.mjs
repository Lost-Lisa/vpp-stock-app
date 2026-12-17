// Run by the deploy workflow with the service account: confirms Firestore exists and shows setup state.
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

initializeApp({ credential: applicationDefault(), projectId: process.env.PROJECT || 'vpp-stock' });
const db = getFirestore();
try {
  const meta = await db.doc('meta/app').get();
  if (!meta.exists) console.log('::notice::Firestore is ready. No firm yet: open the site and press "Start firm".');
  else {
    const users = await db.collection('users').get();
    const by = {};
    users.forEach((u) => (by[u.get('status')] = (by[u.get('status')] || 0) + 1));
    console.log(`::notice::Firm "${meta.get('firmName')}" schema v${meta.get('schemaVersion')} · users ${JSON.stringify(by)}`);
  }
} catch (e) {
  const msg = String(e.message || e);
  if (/NOT_FOUND|does not exist/i.test(msg))
    console.log('::error::No Firestore database. Firebase console → Firestore Database → Create database (production mode, asia-south1).');
  else console.log(`::error::Firestore check failed: ${msg}`);
  process.exit(1);
}
