// Copies every document of one Firestore database into another, identically (same ids, same values and types),
// then compares both, collection by collection. Used on 15 December 2026 to move Haven from London to Paris.
//   node --env-file=.env --import tsx scripts/firestore-copy.ts compare <source> <target>   counts and fingerprints (read only)
//   node --env-file=.env --import tsx scripts/firestore-copy.ts copy <source> <target>      copies, then compares
// The source is only read. Stop the server first, so nothing is written during the copy.
// Top-level collections only: Haven had no sub-collection on 15 December 2026 (checked document by document).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { DocumentReference, GeoPoint, Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';

const config = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const app = initializeApp({ credential: applicationDefault(), projectId: config.projectId });
const [command, sourceId, targetId] = process.argv.slice(2);
if (!['compare', 'copy'].includes(command) || !sourceId || !targetId || sourceId === targetId) {
  console.error('Usage : compare|copy <base source> <base cible>');
  process.exit(1);
}
const source = getFirestore(app, sourceId);
const target = getFirestore(app, targetId);

/** A reference read from the source must point to the same document in the target database. */
function rebase(value: unknown, into: Firestore): unknown {
  if (value instanceof DocumentReference) return into.doc(value.path);
  if (value instanceof Timestamp || value instanceof GeoPoint || value === null || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value;
  if (Array.isArray(value)) return value.map(item => rebase(item, into));
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, rebase(item, into)]));
}

/** A fingerprint that does not depend on key order, and tells types apart (a date is not a string). */
function canonical(value: unknown): unknown {
  if (value instanceof Timestamp) return { $t: `${value.seconds}.${value.nanoseconds}` };
  if (value instanceof GeoPoint) return { $g: [value.latitude, value.longitude] };
  if (value instanceof DocumentReference) return { $r: value.path };
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return { $b: Buffer.from(value).toString('base64') };
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical((value as Record<string, unknown>)[key])]));
  return value;
}

async function fingerprints(db: Firestore) {
  const result = new Map<string, { count: number; hash: string }>();
  for (const collection of await db.listCollections()) {
    const snapshot = await collection.get();
    const hash = createHash('sha256');
    for (const doc of [...snapshot.docs].sort((a, b) => a.id.localeCompare(b.id))) hash.update(doc.id).update(JSON.stringify(canonical(doc.data())));
    result.set(collection.id, { count: snapshot.size, hash: hash.digest('hex').slice(0, 16) });
  }
  return result;
}

async function compare() {
  const [from, to] = await Promise.all([fingerprints(source), fingerprints(target)]);
  let differences = 0, documents = 0;
  for (const [name, info] of [...from].sort()) {
    documents += info.count;
    const copy = to.get(name);
    if (!copy || copy.count !== info.count || copy.hash !== info.hash) { differences += 1; console.log(`DIFFÉRENCE ${name} : ${info.count} → ${copy?.count ?? 0}`); }
  }
  for (const name of to.keys()) if (!from.has(name)) { differences += 1; console.log(`EN TROP dans ${targetId} : ${name}`); }
  console.log(differences ? `${differences} collection(s) différente(s).` : `Identiques : ${from.size} collections, ${documents} documents (contenus vérifiés un par un).`);
  return differences;
}

if (command === 'copy') {
  const writer = target.bulkWriter();
  let written = 0;
  for (const collection of await source.listCollections()) {
    const snapshot = await collection.get();
    for (const doc of snapshot.docs) {
      void writer.set(target.collection(collection.id).doc(doc.id), rebase(doc.data(), target) as Record<string, unknown>);
      written += 1;
    }
  }
  await writer.close();
  console.log(`${written} document(s) copiés de « ${sourceId} » vers « ${targetId} ».`);
}
process.exit(await compare() ? 1 : 0);
