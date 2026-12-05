import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Booking, Listing } from '../types';
import { canDeclareCollective, duplicateCandidates, isSuspended, occupancy, presentOn, sanctionEffect, splitCollectiveDamage, stayStillRunning } from './flatshare';
import { canReleaseArrivalInstructions } from './reservationFulfillment';

const stay = (id: string, over: Partial<Booking> = {}): Booking => ({ id, listingId: 'L1', roomId: 'R1', roomName: 'Chambre 1', tenantId: `T-${id}`, ownerId: 'O1', startDate: '2027-01-10', endDate: '2027-01-20',
  status: 'CONFIRMED', paymentStatus: 'PAID', basePrice: 0, cleaningFee: 0, platformFee: 0, totalPrice: 0, createdAt: '', depositConsent: { version: 'v', text: '', amountCents: 30000, acceptedAt: '' }, ...over } as Booking);

test('present on a date: held stays covering that night, no cancellation or no-show', () => {
  const list = [stay('A'), stay('B', { roomId: 'R2', startDate: '2027-01-15' }), stay('C', { status: 'CANCELLED' }), stay('D', { noShow: { at: '', adminId: '', adminName: '', reason: '' } }), stay('E', { endDate: '2027-01-12' })];
  assert.deepEqual(presentOn(list, 'L1', '2027-01-12').map(item => item.id), ['A']);
  assert.deepEqual(presentOn(list, 'L1', '2027-01-16').map(item => item.id).sort(), ['A', 'B']);
});

test('collective damage: equal shares, capped at 300 €, never passed on to the others', () => {
  const shares = splitCollectiveDamage(10000, [stay('A'), stay('B'), stay('C', { depositConsent: undefined })]);
  assert.deepEqual(shares.map(item => [item.shareCents, item.chargeable]), [[3334, true], [3333, true], [3333, false]]);
  assert.equal(splitCollectiveDamage(100000, [stay('A'), stay('B')])[0].shareCents, 30000);
  assert.equal(splitCollectiveDamage(9000, [{ ...stay('A'), hasClaim: true }])[0].chargeable, false);
  assert.throws(() => splitCollectiveDamage(5000, []), /Personne/);
});

test('collective damage is declared from the damage date to 7 days after departure', () => {
  assert.equal(canDeclareCollective(stay('A'), '2027-01-12', '2027-01-13'), true);
  assert.equal(canDeclareCollective(stay('A'), '2027-01-12', '2027-01-27'), true);
  assert.equal(canDeclareCollective(stay('A'), '2027-01-12', '2027-01-28'), false);
  assert.equal(canDeclareCollective(stay('A'), '2027-01-25', '2027-01-26'), false);
});

test('occupancy counts booked room-nights against open ones', () => {
  const listing = { id: 'L1', rooms: [{ id: 'R1', blockedDates: [] }, { id: 'R2', blockedDates: ['2027-01-10', '2027-01-11'] }] } as unknown as Listing;
  assert.deepEqual(occupancy(listing, [stay('A', { startDate: '2027-01-10', endDate: '2027-01-12' })], '2027-01-10', '2027-01-14'), { bookedNights: 2, openNights: 6, rate: 33 });
});

test('duplicates: same address, same photo, or same title in the same city', () => {
  const base = { id: 'L1', title: 'Coloc Jeanne d’Arc', city: 'La Rochelle', mainPhotoUrl: 'a.jpg', address: '12 rue Jeanne d’Arc' } as unknown as Listing;
  const others = [{ ...base, id: 'L2', mainPhotoUrl: 'b.jpg', address: '12, Rue Jeanne d’Arc' }, { ...base, id: 'L3', title: 'Autre', address: '', mainPhotoUrl: 'c.jpg' }] as unknown as Listing[];
  assert.deepEqual(duplicateCandidates(base, others).map(item => [item.listing.id, item.reasons]), [['L2', ['même adresse', 'même titre dans la même ville']]]);
});

test('sanctions and access details', () => {
  assert.deepEqual(sanctionEffect('SUSPEND_7', '2026-12-05T10:00:00.000Z'), { status: 'SUSPENDED', until: '2026-12-12T10:00:00.000Z' });
  assert.deepEqual(sanctionEffect('WARNING', '2026-12-05T10:00:00.000Z'), { status: null, until: null });
  assert.equal(isSuspended({ status: 'SUSPENDED', suspendedUntil: '2026-12-12T10:00:00Z' }, Date.parse('2026-12-11T00:00:00Z')), true);
  assert.equal(isSuspended({ status: 'SUSPENDED', suspendedUntil: '2026-12-12T10:00:00Z' }, Date.parse('2026-12-13T00:00:00Z')), false);
  assert.equal(stayStillRunning({ endDate: '2027-01-20' }, Date.parse('2027-01-20T20:00:00Z')), true);
  assert.equal(canReleaseArrivalInstructions({ status: 'CONFIRMED', paymentStatus: 'PAID', endDate: '2027-01-20' }, '2027-01-08T10:00:00Z', Date.parse('2027-01-21T12:00:00Z')), false);
  assert.equal(canReleaseArrivalInstructions({ status: 'CONFIRMED', paymentStatus: 'PAID', endDate: '2027-01-20' }, '2027-01-08T10:00:00Z', Date.parse('2027-01-15T12:00:00Z')), true);
});
