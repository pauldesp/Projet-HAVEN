import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Booking } from '../types';
import { assertNoShowPossible, planOffer, planRelocation, planShorten, removedNightsRate } from './bookingChanges';
import { ownerShareCents } from './stripeConnect';

// 10 nights at 50 €: 500 € lodging, 40 € cleaning, 75 € Haven fee.
const stay = (over: Partial<Booking> = {}): Booking => ({ id: 'B1', listingId: 'L1', roomId: 'R1', tenantId: 'T1', ownerId: 'O1', startDate: '2027-01-10', endDate: '2027-01-20',
  status: 'CONFIRMED', paymentStatus: 'PAID', basePrice: 500, cleaningFee: 40, platformFee: 75, totalPrice: 615, createdAt: '2026-12-01T00:00:00Z', ...over } as Booking);

test('removed nights follow the cancellation tiers', () => {
  assert.equal(removedNightsRate('2027-01-20', '2027-01-05'), 100);
  assert.equal(removedNightsRate('2027-01-20', '2027-01-06'), 50);
  assert.equal(removedNightsRate('2027-01-20', '2027-01-12'), 50);
  assert.equal(removedNightsRate('2027-01-20', '2027-01-13'), 0);
});

test('shortening a paid stay well ahead refunds the removed lodging and fee, cleaning kept', () => {
  const plan = planShorten(stay(), '2027-01-10', '2027-01-16', '2026-12-04');
  assert.deepEqual([plan.removedNights, plan.rate, plan.ownerRefundCents, plan.havenRefundCents], [4, 100, 20000, 3000]);
  assert.deepEqual(plan.after, { basePrice: 300, cleaningFee: 40, platformFee: 45, totalPrice: 385 });
  assert.equal(ownerShareCents(plan.after), 34000);
});

test('shortening 10 days ahead refunds half of the removed lodging, Haven keeps its fee', () => {
  const plan = planShorten(stay(), '2027-01-10', '2027-01-16', '2027-01-06');
  assert.deepEqual([plan.rate, plan.ownerRefundCents, plan.havenRefundCents, plan.after.totalPrice], [50, 10000, 0, 515]);
});

test('a stay not charged yet is simply recalculated', () => {
  const plan = planShorten(stay({ status: 'PENDING', paymentStatus: 'PENDING', seriesScheduled: true }), '2027-01-10', '2027-01-15', '2027-01-09');
  assert.deepEqual([plan.ownerRefundCents, plan.havenRefundCents], [0, 0]);
  assert.deepEqual(plan.after, { basePrice: 250, cleaningFee: 40, platformFee: 37.5, totalPrice: 327.5 });
});

test('nights already spent cannot be removed', () => {
  assert.throws(() => planShorten(stay(), '2027-01-12', '2027-01-20', '2027-01-11'), /commencé/);
  assert.throws(() => planShorten(stay(), '2027-01-10', '2027-01-12', '2027-01-15'), /passée/);
  assert.throws(() => planShorten(stay(), '2027-01-10', '2027-01-22', '2027-01-01'), /prolongation/);
});

test('an offer uses the room price, without cleaning for an extension, or an exceptional price', () => {
  assert.deepEqual(planOffer({ nights: 3, roomNightly: 50, cleaningFee: 0 }).amounts, { basePrice: 150, cleaningFee: 0, platformFee: 23, totalPrice: 173 });
  const special = planOffer({ nights: 3, roomNightly: 50, cleaningFee: 0, exceptionalNightly: 40 });
  assert.equal(special.exceptional, true);
  assert.equal(special.amounts.totalPrice, 138);
  assert.throws(() => planOffer({ nights: 3, roomNightly: 50, cleaningFee: 0, exceptionalNightly: 0 }), /prix/);
});

test('relocation: the tenant never pays more, Haven covers from its fee then tops up the owner', () => {
  const dearer = planOffer({ nights: 10, roomNightly: 70, cleaningFee: 40, capCents: 61500 });
  // 700 + 40 + 105 = 845 € → tenant pays 615 €, Haven gives up its 105 € fee and adds 125 €.
  assert.deepEqual(dearer.amounts, { basePrice: 700, cleaningFee: 40, platformFee: 0, totalPrice: 615, havenTopUp: 125 });
  assert.equal(ownerShareCents(dearer.amounts), 74000);
  const cheaper = planOffer({ nights: 10, roomNightly: 40, cleaningFee: 40, capCents: 61500 });
  assert.equal(cheaper.amounts.totalPrice, 500);
});

test('relocation before arrival refunds the whole stay; during the stay, the remaining nights in full', () => {
  assert.deepEqual(planRelocation(stay(), '2027-01-10', '2027-01-08'), { wholeStay: true, nights: 10, refundCents: 61500, capCents: 61500, shorten: null });
  const during = planRelocation(stay(), '2027-01-15', '2027-01-14');
  assert.equal(during.refundCents, 25000 + 3750);
  assert.equal(during.shorten?.rate, 100);
});

test('a no-show is declared at the earliest 24 h after the arrival time', () => {
  const booking = stay({ checkInTime: '15:00' });
  assert.throws(() => assertNoShowPossible(booking, Date.parse('2027-01-11T10:00:00Z')), /24 h/);
  assert.doesNotThrow(() => assertNoShowPossible(booking, Date.parse('2027-01-11T16:00:00Z')));
  assert.throws(() => assertNoShowPossible({ ...booking, checkInReportId: 'IN1' }, Date.parse('2027-01-12T00:00:00Z')), /arrivée/);
});
