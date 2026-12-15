import { createHash, randomUUID } from 'node:crypto';
import type { Bucket } from '@google-cloud/storage';

/** Server side of the listing photos (services/listingPhotos.ts): checks each picture and stores it in Firebase Storage. */
export const LISTING_PHOTO_MAX_BYTES = 900 * 1024;
const TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

/** Reads an optimized photo sent as text; refuses anything that is not a WebP, JPEG or PNG picture of a sensible size. */
export function parsePhotoDataUrl(value: unknown): { contentType: string; extension: string; bytes: Buffer } {
  const match = typeof value === 'string' ? /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(value) : null;
  if (!match) throw new Error('Photo invalide : choisissez une photo JPG, PNG ou WebP.');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > LISTING_PHOTO_MAX_BYTES) throw new Error('Photo trop volumineuse.');
  const signature = bytes.subarray(0, 12);
  const valid = match[1] === 'image/png' ? signature.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    : match[1] === 'image/jpeg' ? signature[0] === 0xff && signature[1] === 0xd8
    : signature.subarray(0, 4).toString('latin1') === 'RIFF' && signature.subarray(8, 12).toString('latin1') === 'WEBP';
  if (!valid) throw new Error('Photo invalide : choisissez une photo JPG, PNG ou WebP.');
  return { contentType: match[1], extension: TYPES[match[1]], bytes };
}

/** Address Firebase serves a stored file at; the token makes it readable without opening the bucket to everyone. */
export const storageDownloadUrl = (bucket: string, path: string, token: string) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;

/** Stores one photo under the listing, named after its content: the same photo sent twice is stored once. */
export async function storeListingPhoto(bucket: Bucket, listingId: string, dataUrl: string): Promise<string> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(listingId)) throw new Error('Logement invalide.');
  return storePhoto(bucket, `listings/${listingId}`, dataUrl);
}

/** A member's profile photo (16 December 2026), stored like listing photos under avatars/<member>. */
export async function storeAvatarPhoto(bucket: Bucket, memberId: string, dataUrl: string): Promise<string> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(memberId)) throw new Error('Photo invalide.');
  return storePhoto(bucket, `avatars/${memberId}`, dataUrl);
}

async function storePhoto(bucket: Bucket, folder: string, dataUrl: string): Promise<string> {
  const photo = parsePhotoDataUrl(dataUrl);
  const path = `${folder}/${createHash('sha256').update(photo.bytes).digest('hex').slice(0, 32)}.${photo.extension}`;
  const file = bucket.file(path);
  const [exists] = await file.exists();
  if (exists) {
    const [metadata] = await file.getMetadata();
    const token = String(metadata.metadata?.firebaseStorageDownloadTokens || '').split(',')[0];
    if (token) return storageDownloadUrl(bucket.name, path, token);
  }
  const token = randomUUID();
  await file.save(photo.bytes, { resumable: false, contentType: photo.contentType, metadata: {
    // Named after their content, so a stored photo never changes: browsers may keep it for a year.
    cacheControl: 'public, max-age=31536000, immutable',
    metadata: { firebaseStorageDownloadTokens: token },
  } });
  return storageDownloadUrl(bucket.name, path, token);
}
