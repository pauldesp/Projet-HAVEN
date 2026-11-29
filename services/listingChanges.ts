import type { Listing } from '../types';

const CONTENT_FIELDS = ['title', 'description', 'address', 'city', 'postalCode', 'neighborhood', 'type', 'mainPhotoUrl', 'galleryUrls'] as const;
const roomContent = (listing: Pick<Listing, 'rooms'>) => (listing.rooms || []).map(room => ({ id: room.id, name: room.name, photoUrl: room.photoUrl, photos: (room as { photos?: unknown }).photos ?? null }));

/**
 * Texts, photos and address of a published listing are what Haven checked.
 * Prices, availability, rules and blocked dates can change without a new review.
 */
export function needsNewReview(before: Listing, after: Listing): boolean {
  if (before.status !== 'APPROVED') return false;
  return reviewedContentKey(before) !== reviewedContentKey(after);
}

/** Everything Haven checks in a review (texts, photos, address, rooms), as one comparable string. */
export function reviewedContentKey(listing: Listing): string {
  return JSON.stringify({ fields: CONTENT_FIELDS.map(field => listing[field] ?? null), rooms: roomContent(listing) });
}
