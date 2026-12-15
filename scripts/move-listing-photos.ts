// Moves the photos written inside listings (as text) into Firebase Storage; the listing keeps only their addresses.
// Why (15 December 2026): a listing with its photos weighed about 600 KB and every visit downloaded every listing.
//   node --env-file=.env --import tsx scripts/move-listing-photos.ts status     how many listings still hold photos as text (read only)
//   node --env-file=.env --import tsx scripts/move-listing-photos.ts run        moves them, after saving a copy of each listing's photos
//   node --env-file=.env --import tsx scripts/move-listing-photos.ts rollback   puts the saved photos back into the listings
// The copy goes to the server-only collection "listing_photo_backups" BEFORE the listing changes. Safe to run twice.
import { readFileSync } from 'node:fs';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { inlinePhotosOf, withStoredPhotos } from '../services/listingPhotos';
import { storeListingPhoto } from '../services/listingPhotosServer';

const config = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const app = initializeApp({ credential: applicationDefault(), projectId: config.projectId });
const db = getFirestore(app, config.firestoreDatabaseId);
const bucket = getStorage(app).bucket(process.env.FIREBASE_STORAGE_BUCKET || `${config.projectId}.firebasestorage.app`);
const BACKUPS = 'listing_photo_backups';
const kb = (value: unknown) => Math.round(JSON.stringify(value).length / 1024);

const command = process.argv[2] || 'status';
const listings = await db.collection('listings').get();
const withInline = listings.docs.filter(doc => inlinePhotosOf(doc.data() as never).length > 0);

if (command === 'status') {
  const moved = (await db.collection(BACKUPS).get()).size;
  console.log(`${listings.size} annonce(s) : ${withInline.length} contiennent encore des photos en texte (${withInline.reduce((sum, doc) => sum + kb(doc.data()), 0)} Ko), ${moved} copie(s) de sauvegarde.`);
  const [exists] = await bucket.exists();
  console.log(`Espace Storage ${bucket.name} : ${exists ? 'prêt' : 'ABSENT (à activer dans la console Firebase)'}.`);
} else if (command === 'run') {
  const [exists] = await bucket.exists();
  if (!exists) { console.error(`L’espace Storage ${bucket.name} n’existe pas : activez Storage dans la console Firebase.`); process.exit(1); }
  let moved = 0;
  for (const doc of withInline) {
    const data = doc.data();
    const before = kb(data);
    // The copy is written first: the listing only changes once its photos are safe elsewhere.
    await db.collection(BACKUPS).doc(doc.id).set({
      mainPhotoUrl: data.mainPhotoUrl || '', galleryUrls: data.galleryUrls || [],
      rooms: (data.rooms || []).map((room: { id: string; photoUrl?: string; roomPhotos?: string[] }) => ({ id: room.id, photoUrl: room.photoUrl || '', roomPhotos: room.roomPhotos || [] })),
      savedAt: new Date().toISOString(),
    });
    const stored = await withStoredPhotos(data as never, photo => storeListingPhoto(bucket, doc.id, photo)) as Record<string, unknown>;
    await doc.ref.update({ mainPhotoUrl: stored.mainPhotoUrl, galleryUrls: stored.galleryUrls, rooms: stored.rooms });
    moved += 1;
    console.log(`${doc.id} « ${data.title} » : ${before} Ko → ${kb({ ...data, ...stored })} Ko`);
  }
  console.log(`${moved} annonce(s) allégée(s).`);
} else if (command === 'rollback') {
  let restored = 0;
  for (const backup of (await db.collection(BACKUPS).get()).docs) {
    const saved = backup.data();
    const ref = db.collection('listings').doc(backup.id);
    const listing = (await ref.get()).data();
    if (!listing) continue;
    const rooms = (listing.rooms || []).map((room: { id: string }) => {
      const old = saved.rooms.find((item: { id: string }) => item.id === room.id);
      return old ? { ...room, photoUrl: old.photoUrl, roomPhotos: old.roomPhotos } : room;
    });
    await ref.update({ mainPhotoUrl: saved.mainPhotoUrl, galleryUrls: saved.galleryUrls, rooms });
    restored += 1;
  }
  console.log(`${restored} annonce(s) remise(s) avec leurs photos en texte.`);
} else {
  console.error('Commande inconnue. Utilisez status, run ou rollback.');
  process.exit(1);
}
