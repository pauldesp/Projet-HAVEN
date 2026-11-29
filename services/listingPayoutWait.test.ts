import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Listing } from '../types';
import { newPayoutWait, payoutWaitOutcome } from './listingPayoutWait';

const listing = { id: 'l1', ownerId: 'o1', status: 'PENDING', title: 'Coloc', description: 'Texte', address: '1 rue', city: 'Niort', mainPhotoUrl: 'a.webp', galleryUrls: ['b.webp'], rooms: [{ id: 'r1', name: 'Chambre 1', photoUrl: 'c.webp' }] } as unknown as Listing;

test('an approved listing waiting for payouts goes online once nothing checked has changed', () => {
  const wait = newPayoutWait(listing, 'admin', '2026-11-29T10:00:00.000Z');
  assert.equal(payoutWaitOutcome(listing, wait), 'PUBLISH');
  assert.equal(payoutWaitOutcome({ ...listing, rooms: [{ ...listing.rooms[0], pricePerDay: 40 }] } as Listing, wait), 'PUBLISH', 'prices are not part of the review');
});

test('a change to texts, photos or address after approval needs a new review', () => {
  const wait = newPayoutWait(listing, 'admin', '2026-11-29T10:00:00.000Z');
  assert.equal(payoutWaitOutcome({ ...listing, description: 'Autre texte' }, wait), 'STALE');
  assert.equal(payoutWaitOutcome({ ...listing, galleryUrls: ['x.webp'] }, wait), 'STALE');
  assert.equal(payoutWaitOutcome({ ...listing, rooms: [{ ...listing.rooms[0], photoUrl: 'y.webp' }] } as Listing, wait), 'STALE');
});

test('a refused, suspended, deleted or reassigned listing is never published by the wait', () => {
  const wait = newPayoutWait(listing, 'admin', '2026-11-29T10:00:00.000Z');
  assert.equal(payoutWaitOutcome({ ...listing, status: 'REJECTED' }, wait), 'STALE');
  assert.equal(payoutWaitOutcome({ ...listing, suspendedByHaven: true }, wait), 'STALE');
  assert.equal(payoutWaitOutcome(undefined, wait), 'STALE');
  assert.equal(payoutWaitOutcome({ ...listing, ownerId: 'o2' }, wait), 'STALE');
});
