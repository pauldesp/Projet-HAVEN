// Moves the front of identity documents out of member profiles into the server-only collection
// "identity_document_fronts" (lot 1 of the back office specification, 2 December 2026).
//   node --env-file=.env scripts/move-identity-fronts.mjs status     how many profiles still hold an image (read only)
//   node --env-file=.env scripts/move-identity-fronts.mjs run        moves them; the profile keeps the marker "STORED"
//   node --env-file=.env scripts/move-identity-fronts.mjs rollback   puts the images back into the profiles
// Why: every administrator reads member profiles; only Principal and Opérations may see identity documents,
// through /api/users/:id/identity-document, which logs each opening. Safe to run twice.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const config = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const db = getFirestore(initializeApp({ credential: applicationDefault(), projectId: config.projectId }), config.firestoreDatabaseId);
const FRONTS = 'identity_document_fronts';

const command = process.argv[2] || 'status';
const users = await db.collection('users').get();
const withImage = users.docs.filter(doc => String(doc.data().documents?.idCard || '').startsWith('data:'));

if (command === 'status') {
  const stored = users.docs.filter(doc => doc.data().documents?.idCard === 'STORED').length;
  console.log(`${withImage.length} profil(s) contiennent encore l’image du recto ; ${stored} déjà déplacé(s).`);
} else if (command === 'run') {
  let moved = 0;
  for (const doc of withImage) {
    const { idCard, idDocumentType } = doc.data().documents;
    // The copy is written first: the profile is only changed once the image is safe elsewhere.
    await db.collection(FRONTS).doc(doc.id).set({ front: idCard, documentType: idDocumentType || 'ID_CARD', updatedAt: new Date().toISOString(), movedFromProfile: true });
    await doc.ref.update({ 'documents.idCard': 'STORED' });
    moved += 1;
  }
  console.log(`${moved} recto(s) déplacé(s) hors des profils.`);
} else if (command === 'rollback') {
  let restored = 0;
  for (const doc of users.docs.filter(item => item.data().documents?.idCard === 'STORED')) {
    const front = (await db.collection(FRONTS).doc(doc.id).get()).data()?.front;
    if (typeof front !== 'string') continue;
    await doc.ref.update({ 'documents.idCard': front });
    restored += 1;
  }
  console.log(`${restored} recto(s) remis dans les profils.`);
} else {
  console.error('Commande inconnue. Utilisez status, run ou rollback.');
  process.exit(1);
}
