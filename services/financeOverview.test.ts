import test from 'node:test';
import assert from 'node:assert/strict';
import type { Booking, Payment } from '../types';
import { buildTransactions, exportHeading, financeActions, financeIndicators, financePeriods, fundsLocation, stripeFeeState, upcomingMovements } from './financeOverview';

const booking = (over: Partial<Booking>): Booking => ({ id: 'b1', listingId: 'l1', roomId: 'r1', tenantId: 't1', ownerId: 'o1', startDate: '2026-12-10', endDate: '2026-12-14', totalPrice: 150, platformFee: 15, cleaningFee: 15,
  status: 'CONFIRMED', paymentStatus: 'PAID', paymentProvider: 'STRIPE', paidAt: '2026-12-02T10:00:00Z', ...over } as Booking);
const period = { from: '2026-12-01', to: '2027-01-01' };

test('periods: current month, previous month, current year', () => {
  const periods = financePeriods('2026-01-15');
  assert.deepEqual(periods.PREVIOUS.period, { from: '2025-12-01', to: '2026-01-01' });
  assert.deepEqual(periods.YEAR.period, { from: '2026-01-01', to: '2027-01-01' });
});

test('an unknown Stripe fee is never counted as zero and makes the margin an estimate', () => {
  const known = booking({ id: 'k' }), unknown = booking({ id: 'u' }), simulated = booking({ id: 's', paymentProvider: 'SIMULATION', paymentIsTest: true });
  const settlements = [{ bookingId: 'k', stripeFeeCents: 300 }, { bookingId: 'u', stripeFeeCents: null }];
  assert.equal(stripeFeeState(simulated), 'NONE');
  const result = financeIndicators({ bookings: [known, unknown, simulated], payments: [], settlements, period, includeTests: false });
  assert.equal(result.collected.count, 2, 'test payments excluded by default');
  assert.deepEqual([result.stripeFees.cents, result.stripeFees.known, result.stripeFees.unknown], [300, 1, 1]);
  assert.equal(result.margin.complete, false);
  assert.equal(financeIndicators({ bookings: [known, unknown, simulated], payments: [], settlements, period, includeTests: true }).collected.count, 3);
});

test('money received is dated by payment, Haven revenue by arrival', () => {
  const paidDecArrivesJan = booking({ id: 'a', paidAt: '2026-12-05T10:00:00Z', startDate: '2027-01-10' });
  const result = financeIndicators({ bookings: [paidDecArrivesJan], payments: [], settlements: [], period, includeTests: true });
  assert.equal(result.collected.cents, 15000);
  assert.equal(result.revenue.stays, 0);
});

test('refunds: done and pending are kept apart', () => {
  const payments = [{ id: 're_1', bookingId: 'b1', type: 'REFUND', amount: 20, status: 'REFUNDED', createdAt: '2026-12-03T00:00:00Z', provider: 'STRIPE' }, { id: 're_2', bookingId: 'b1', type: 'REFUND', amount: 5, status: 'PENDING', createdAt: '2026-12-04T00:00:00Z', provider: 'STRIPE' }] as unknown as Payment[];
  const result = financeIndicators({ bookings: [], payments, settlements: [], period, includeTests: true });
  assert.deepEqual([result.refunds.cents, result.refunds.pendingCents], [2000, 500]);
});

test('a reconciliation never done is said so, never shown as « no gap »', () => {
  const base = { bookings: [], settlements: [], payouts: [], claims: [], disputes: [], today: '2026-12-09', includeTests: true };
  assert.equal(financeActions({ ...base, lastCheck: null }).find(item => item.id === 'RECONCILIATION')?.title, 'Rapprochement Stripe jamais effectué');
  assert.equal(financeActions({ ...base, lastCheck: { ok: false, failedAt: '2026-12-08T00:00:00Z', error: 'clé' } }).find(item => item.id === 'RECONCILIATION')?.title, 'Dernier rapprochement Stripe en échec');
  assert.equal(financeActions({ ...base, lastCheck: { ok: true, checkedAt: '2026-12-08T00:00:00Z', gaps: 0 }, now: Date.parse('2026-12-09T00:00:00Z') }).length, 0);
  assert.ok(financeActions({ ...base, disputes: null, lastCheck: { ok: true, checkedAt: '2026-12-08T00:00:00Z', gaps: 0 }, now: Date.parse('2026-12-09T00:00:00Z') }).some(item => item.id === 'DISPUTES_UNKNOWN'));
});

test('funds location follows the payment model', () => {
  assert.match(fundsLocation({ bookingId: 'b', policy: 'haven-connect-onbehalf-v2' }), /propriétaire/);
  assert.match(fundsLocation({ bookingId: 'b', policy: 'haven-connect-arrival-v1' }), /Haven/);
  assert.match(fundsLocation({ bookingId: 'b' }), /vérifier/);
});

test('upcoming: owner payout after arrival is a forecast with a date to confirm', () => {
  const paid = booking({ startDate: '2026-12-12' });
  const list = upcomingMovements({ bookings: [paid], settlements: [{ bookingId: 'b1', state: 'WAITING_ARRIVAL', policy: 'haven-connect-onbehalf-v2' }], today: '2026-12-09', days: 7, includeTests: true });
  assert.equal(list[0].date, '2026-12-13');
  assert.match(list[0].status, /à confirmer/);
});

test('a deposit request is not shown as money already charged', () => {
  const rows = buildTransactions({ bookings: [], payments: [], settlements: [], payouts: [], disputes: [], claims: [{ id: 'c', bookingId: 'b1', listingId: 'l', listingTitle: 'L', ownerId: 'o', tenantId: 't', stayEndDate: '2026-12-01', requestedCents: 5000, description: '', photos: [], createdAt: '2026-12-02T00:00:00Z', status: 'SUBMITTED' } as never] });
  assert.match(rows[0].status, /rien de prélevé/);
});

test('exports say their period, generation date and test data', () => {
  const lines = exportHeading('Haven · Transactions', period, false, new Date('2026-12-09T10:00:00Z'));
  assert.deepEqual(lines.slice(1), ['Période : du 2026-12-01 au 2026-12-31 inclus', 'Généré le 2026-12-09 10:00 (UTC)', 'Données de test exclues']);
});
