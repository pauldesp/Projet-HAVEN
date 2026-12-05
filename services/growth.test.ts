import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Booking, Listing } from '../types';
import { citySlug, discountOnFee, highDemand, inconsistencies, isBadReview, missingInventories, periodStats, priceAdvice, promoProblem, repeatedProblems, waitlistMatches } from './growth';
import { LEGACY_RULES, rulesAt, serviceFee, validateRules } from './businessRules';
import { getCancellationTerms } from './cancellationPolicy';

const stay = (id: string, over: Partial<Booking> = {}): Booking => ({ id, listingId: 'L1', roomId: 'R1', tenantId: 'T1', ownerId: 'O1', startDate: '2027-01-10', endDate: '2027-01-20', status: 'CONFIRMED', paymentStatus: 'PAID', basePrice: 500, cleaningFee: 40, platformFee: 75, totalPrice: 615, createdAt: '', ...over } as Booking);

test('discounts come out of Haven fee only, code first then credit', () => {
  assert.deepEqual(discountOnFee(7500, { kind: 'PERCENT', value: 20 }, 0), { promoCents: 1500, creditCents: 0, totalCents: 1500 });
  assert.deepEqual(discountOnFee(7500, { kind: 'AMOUNT', value: 10000 }, 2000), { promoCents: 7500, creditCents: 0, totalCents: 7500 });
  assert.deepEqual(discountOnFee(7500, { kind: 'AMOUNT', value: 3000 }, 2000), { promoCents: 3000, creditCents: 2000, totalCents: 5000 });
  assert.equal(promoProblem({ code: 'X', kind: 'PERCENT', value: 10, startsAt: '2026-12-01', endsAt: '2026-12-31', maxUses: 2, uses: 2, active: true }, '2026-12-10', false), 'Ce code a atteint son nombre d’utilisations.');
  assert.equal(promoProblem({ code: 'X', kind: 'PERCENT', value: 10, startsAt: '2026-12-01', endsAt: '2026-12-31', maxUses: null, uses: 0, active: true }, '2026-12-10', true), 'Vous avez déjà utilisé ce code.');
});

test('business rules: date of effect, and each booking keeps its own', () => {
  const versions = [{ id: 'a', rules: { ...LEGACY_RULES, commissionRate: 0.12 }, effectiveFrom: '2027-01-01', createdAt: '', createdBy: '', note: '' }];
  assert.equal(rulesAt(versions, '2026-12-31').commissionRate, 0.15);
  assert.equal(rulesAt(versions, '2027-01-01').commissionRate, 0.12);
  assert.equal(serviceFee(500, 0.12), 60);
  assert.throws(() => validateRules({ ...LEGACY_RULES, tenantHalfRefundFromDays: 20 }), /50 %/);
  const booked = { status: 'CONFIRMED' as const, startDate: '2027-01-30', totalPrice: 615, paymentStatus: 'PAID' as const, platformFee: 75 };
  assert.equal(getCancellationTerms(booked, 'TENANT', '2027-01-10').refundPercent, 100);
  assert.equal(getCancellationTerms({ ...booked, rules: { ...LEGACY_RULES, tenantFullRefundAfterDays: 30 } }, 'TENANT', '2027-01-10').refundPercent, 50);
});

test('waiting list matches published homes of the city, free for the dates', () => {
  const listings = [{ id: 'L1', city: 'La Rochelle', status: 'APPROVED' }, { id: 'L2', city: 'Nantes', status: 'APPROVED' }] as Listing[];
  assert.equal(citySlug('La Rochélle'), 'la-rochelle');
  assert.deepEqual(waitlistMatches({ city: 'la rochelle' }, listings, () => true).map(item => item.id), ['L1']);
  assert.deepEqual(waitlistMatches({ city: 'La Rochelle', startDate: '2027-01-01', endDate: '2027-01-05' }, listings, () => false), []);
});

test('alerts: missing reports, repeated problems, bad reviews, inconsistencies, high demand', () => {
  const now = Date.parse('2027-01-12T12:00:00Z');
  assert.deepEqual(missingInventories([stay('A'), stay('B', { checkInReportId: 'IN' })], now), [{ bookingId: 'A', kind: 'IN' }]);
  assert.deepEqual(repeatedProblems([{ listingId: 'L1', at: '2027-01-01T00:00:00Z' }, { listingId: 'L1', at: '2027-01-05T00:00:00Z' }, { listingId: 'L1', at: '2027-01-10T00:00:00Z' }], now), [{ listingId: 'L1', count: 3 }]);
  assert.equal(isBadReview({ rating: 2 }), true);
  const issues = inconsistencies([stay('A', { endDate: '2099-01-20' })], [{ bookingId: 'A', listingId: 'L1', roomId: 'R1', startDate: '2027-01-10', endDate: '2099-01-20', status: 'CONFIRMED' }, { bookingId: 'B', listingId: 'L1', roomId: 'R1', startDate: '2027-01-15', endDate: '2027-01-18', status: 'CONFIRMED' }]);
  assert.deepEqual(issues.map(item => item.kind), ['DOUBLE_BOOKING']);
  assert.deepEqual(highDemand({ Nantes: 12, Lyon: 3 }), [{ city: 'Nantes', count: 12 }]);
});

test('statistics: occupancy, RevPAR, loyalty, and price advice', () => {
  const listing = { id: 'L1', title: 'Coloc', city: 'La Rochelle', status: 'APPROVED', rooms: [{ id: 'R1', pricePerDay: 50 }, { id: 'R2', pricePerDay: 80 }] } as unknown as Listing;
  const stats = periodStats([stay('A'), stay('B', { startDate: '2027-01-25', endDate: '2027-02-05' })], [listing], '2027-01-01', '2027-02-01');
  assert.equal(stats.nightsOpen, 62);
  assert.equal(stats.nightsBooked, 10 + 7);
  assert.equal(stats.byCity[0].city, 'La Rochelle');
  assert.equal(stats.loyalty, 100);
  const others = [{ id: 'L2', city: 'La Rochelle', status: 'APPROVED', rooms: [{ id: 'x', pricePerDay: 50 }, { id: 'y', pricePerDay: 55 }, { id: 'z', pricePerDay: 60 }] }] as unknown as Listing[];
  assert.match(priceAdvice(listing, others, 20)[1].advice, /baisse/);
});
