import test from 'node:test';
import assert from 'node:assert/strict';
import { inlinePhotosOf, withStoredPhotos } from './listingPhotos';
import { parsePhotoDataUrl, storeListingPhoto, storageDownloadUrl } from './listingPhotosServer';

const webp = `data:image/webp;base64,${Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(20, 7)]).toString('base64')}`;
const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')}`;
const listing = { mainPhotoUrl: webp, galleryUrls: [webp, jpeg, 'https://exemple.fr/a.jpg'], rooms: [{ id: 'r1', photoUrl: jpeg, roomPhotos: [jpeg] }] } as never;

test('les photos en texte sont repérées une seule fois chacune', () => {
  assert.deepEqual(inlinePhotosOf(listing), [webp, jpeg]);
});

test('chaque photo en texte est remplacée par son adresse, les adresses déjà stockées restent', async () => {
  const sent: string[] = [];
  const stored = await withStoredPhotos(listing, async photo => { sent.push(photo); return `https://stock/${sent.length}`; }) as { mainPhotoUrl: string; galleryUrls: string[]; rooms: { photoUrl: string; roomPhotos: string[] }[] };
  assert.equal(sent.length, 2);
  assert.equal(stored.mainPhotoUrl, 'https://stock/1');
  assert.deepEqual(stored.galleryUrls, ['https://stock/1', 'https://stock/2', 'https://exemple.fr/a.jpg']);
  assert.equal(stored.rooms[0].photoUrl, 'https://stock/2');
  assert.deepEqual(stored.rooms[0].roomPhotos, ['https://stock/2']);
});

test('seules de vraies photos WebP, JPEG ou PNG sont acceptées', () => {
  assert.equal(parsePhotoDataUrl(webp).extension, 'webp');
  assert.equal(parsePhotoDataUrl(jpeg).contentType, 'image/jpeg');
  assert.throws(() => parsePhotoDataUrl('data:image/svg+xml;base64,PHN2Zz4='), /Photo invalide/);
  assert.throws(() => parsePhotoDataUrl(`data:image/png;base64,${Buffer.from('pas une image').toString('base64')}`), /Photo invalide/);
  assert.throws(() => parsePhotoDataUrl(`data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(1_000_000)]).toString('base64')}`), /trop volumineuse/);
});

test('une photo est rangée sous son annonce, nommée d’après son contenu, et stockée une seule fois', async () => {
  const files = new Map<string, { data: Buffer; options: any }>();
  const bucket = { name: 'seau', file: (path: string) => ({
    exists: async () => [files.has(path)],
    getMetadata: async () => [{ metadata: files.get(path)!.options.metadata.metadata }],
    save: async (data: Buffer, options: any) => { files.set(path, { data, options }); },
  }) } as never;
  const first = await storeListingPhoto(bucket, 'l-1', webp);
  const second = await storeListingPhoto(bucket, 'l-1', webp);
  assert.equal(first, second);
  assert.equal(files.size, 1);
  const [path, file] = [...files][0];
  assert.match(path, /^listings\/l-1\/[0-9a-f]{32}\.webp$/);
  assert.equal(file.options.metadata.cacheControl, 'public, max-age=31536000, immutable');
  assert.equal(first, storageDownloadUrl('seau', path, file.options.metadata.metadata.firebaseStorageDownloadTokens));
  await assert.rejects(storeListingPhoto(bucket, '../autre', webp), /Logement invalide/);
});
