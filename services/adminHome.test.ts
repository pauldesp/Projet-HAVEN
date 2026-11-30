import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Booking } from '../types';
import { collectedTrend, dailyCollected, recentBookings, waitingSummary } from './adminHome';

const now = Date.parse('2026-11-30T12:00:00Z');
const booking = (over: Partial<Booking>) => ({ id: 'b', listingId: 'l', tenantId: 't', status: 'CONFIRMED', totalPrice: 100, createdAt: '2026-11-29T10:00:00Z', paymentStatus: 'PAID', ...over }) as Booking;

test('collected amounts are grouped by payment day and skip unpaid or cancelled stays', () => {
  const days = dailyCollected([
    booking({ totalPrice: 193, paidAt: '2026-11-30T09:00:00Z' }),
    booking({ totalPrice: 50 }),
    booking({ totalPrice: 999, paymentStatus: 'PENDING' }),
    booking({ totalPrice: 999, status: 'CANCELLED' }),
  ], now, 3);
  assert.deepEqual(days, [{ day: '2026-11-28', amount: 0 }, { day: '2026-11-29', amount: 50 }, { day: '2026-11-30', amount: 193 }]);
});

test('the trend compares the last 30 days with the 30 before', () => {
  const trend = collectedTrend([booking({ totalPrice: 100 }), booking({ totalPrice: 40, createdAt: '2026-10-15T10:00:00Z' })], now);
  assert.deepEqual(trend, { current: 100, previous: 40 });
});

test('the feed lists the latest bookings first', () => {
  const list = recentBookings([booking({ id: 'old', createdAt: '2026-11-01T00:00:00Z' }), booking({ id: 'new', paidAt: '2026-11-30T00:00:00Z' })]);
  assert.deepEqual(list.map(item => item.id), ['new', 'old']);
});

test('the summary names only what is waiting, in a readable sentence', () => {
  assert.equal(waitingSummary([{ count: 2, one: 'annonce à examiner', many: 'annonces à examiner' }, { count: 0, one: 'x', many: 'x' }, { count: 1, one: 'signalement', many: 'signalements' }]), '2 annonces à examiner et 1 signalement.');
  assert.equal(waitingSummary([{ count: 0, one: 'x', many: 'x' }]), 'Rien n’attend votre intervention pour le moment.');
});
