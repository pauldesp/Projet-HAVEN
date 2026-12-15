import type { Listing } from '../types';

/**
 * Listing photos live in Firebase Storage, not inside the listing (Paul, 15 December 2026): a listing with its photos
 * written in as text weighed about 600 KB and every visit downloaded all of them. Only the photo's address stays in the
 * listing; the browser loads the picture itself when it is shown, and keeps it in its cache.
 */
export const isInlinePhoto = (value: unknown): value is string => typeof value === 'string' && value.startsWith('data:image/');

/** Every photo still written into a listing as text (gallery and rooms). */
export function inlinePhotosOf(listing: Pick<Listing, 'mainPhotoUrl' | 'galleryUrls' | 'rooms'>): string[] {
  const all = [listing.mainPhotoUrl, ...(listing.galleryUrls || []), ...(listing.rooms || []).flatMap(room => [room.photoUrl, ...(room.roomPhotos || [])])];
  return [...new Set(all.filter(isInlinePhoto))];
}

/** The same listing with each photo written as text replaced by its stored address (the same photo gets one address). */
export async function withStoredPhotos<T extends Pick<Listing, 'mainPhotoUrl' | 'galleryUrls' | 'rooms'>>(listing: T, store: (dataUrl: string) => Promise<string>): Promise<T> {
  const addresses = new Map<string, string>();
  for (const photo of inlinePhotosOf(listing)) addresses.set(photo, await store(photo));
  const swap = (value?: string) => value && addresses.get(value) || value;
  return {
    ...listing,
    mainPhotoUrl: swap(listing.mainPhotoUrl) || '',
    galleryUrls: (listing.galleryUrls || []).map(url => swap(url) || url),
    rooms: (listing.rooms || []).map(room => ({ ...room, photoUrl: swap(room.photoUrl), roomPhotos: room.roomPhotos?.map(url => swap(url) || url) })),
  };
}
