import type { Listing } from '../types';
import { reviewedContentKey } from './listingChanges';

/**
 * A listing Haven has approved while its owner's Stripe payouts were not ready yet.
 * Kept by the server only (collection `listing_payout_waits`): the owner cannot write it, so cannot
 * publish an unchecked listing. The listing stays PENDING (invisible, not bookable) until the
 * owner's account can receive payments; it then goes online by itself if its content is unchanged.
 */
export type ListingPayoutWait = { listingId: string; ownerId: string; reviewedBy: string; reviewedAt: string; contentKey: string };

export const AWAITING_PAYOUTS_MESSAGE = 'Annonce validée. Elle sera mise en ligne automatiquement dès que le propriétaire aura configuré ses versements Stripe.';

export const newPayoutWait = (listing: Listing, reviewedBy: string, reviewedAt: string): ListingPayoutWait =>
  ({ listingId: listing.id, ownerId: listing.ownerId, reviewedBy, reviewedAt, contentKey: reviewedContentKey(listing) });

/** PUBLISH: put it online. STALE: the owner changed what was checked (or the listing moved on): a new review is needed. */
export function payoutWaitOutcome(listing: Listing | undefined, wait: ListingPayoutWait): 'PUBLISH' | 'STALE' {
  if (!listing || listing.status !== 'PENDING' || listing.ownerId !== wait.ownerId || listing.suspendedByHaven) return 'STALE';
  return reviewedContentKey(listing) === wait.contentKey ? 'PUBLISH' : 'STALE';
}
