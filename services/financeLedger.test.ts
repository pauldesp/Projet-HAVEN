import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Booking, Payment } from '../types';
import { buildLedger, forecast, recognisedRevenue, stayMoney, stripeUrl } from './financeLedger';
import { assertCanIssue, invoiceAmounts, invoiceNumber } from './invoicing';

const stay = (over: Partial<Booking> = {}): Booking => ({ id: 'B1', listingId: 'L1', roomId: 'R1', tenantId: 'T1', ownerId: 'O1', startDate: '2027-01-10', endDate: '2027-01-20',
  status: 'CONFIRMED', paymentStatus: 'PAID', paidAt: '2026-12-01T10:00:00Z', paymentProvider: 'STRIPE', basePrice: 500, cleaningFee: 40, platformFee: 75, totalPrice: 615, createdAt: '2026-12-01T00:00:00Z', ...over } as Booking);

test('margin of a stay: Haven fee minus Stripe fee, goodwill and top-up', () => {
  const money = stayMoney(stay({ havenRefunds: [{ id: 'r', amountCents: 2000, reason: 'x', at: '', adminId: '', adminName: '', status: 'COMPLETED' }] }), { bookingId: 'B1', stripeFeeCents: 1100 });
  assert.deepEqual([money.paidCents, money.feeCents, money.ownerCents, money.marginCents], [61500, 7500, 54000, 7500 - 1100 - 2000]);
});

test('cancellations: a full refund returns the fee, a 50 % one keeps it', () => {
  const full = stayMoney(stay({ status: 'CANCELLED', cancellation: { cancelledAt: '', cancelledBy: 'TENANT', reason: '', refundPercent: 100, refundAmount: 615, refundStatus: 'COMPLETED' } }));
  assert.deepEqual([full.feeCents, full.ownerCents], [0, 0]);
  const half = stayMoney(stay({ status: 'CANCELLED', cancellation: { cancelledAt: '', cancelledBy: 'TENANT', reason: '', refundPercent: 50, refundAmount: 270, refundStatus: 'COMPLETED' } }));
  assert.deepEqual([half.feeCents, half.ownerCents], [7500, 27000]);
});

test('a shortened stay counts what was paid, refunded and kept', () => {
  const money = stayMoney(stay({ basePrice: 300, platformFee: 45, totalPrice: 385, changeRefunds: [{ id: 'x', changeId: 'c', ownerCents: 20000, havenCents: 3000, at: '', status: 'COMPLETED' }] }));
  assert.deepEqual([money.paidCents, money.refundedCents, money.feeCents, money.ownerCents], [61500, 23000, 4500, 34000]);
});

test('revenue is recognised in the month of arrival', () => {
  const bookings = [stay(), stay({ id: 'B2', startDate: '2027-02-02', endDate: '2027-02-05' })];
  assert.equal(recognisedRevenue(bookings, '2027-01').feeCents, 7500);
  assert.equal(recognisedRevenue(bookings, '2026-12').stays, 0);
});

test('forecast: series stays to charge and fees to recognise, by month', () => {
  const later = stay({ id: 'S2', status: 'PENDING', paymentStatus: 'PENDING', seriesId: 'X', seriesIndex: 1, seriesCount: 2, seriesScheduled: true, seriesActivatedAt: '2026-12-01', installmentDueDate: '2027-02-01', startDate: '2027-03-01', endDate: '2027-03-05' });
  const result = forecast([stay(), later], '2026-12-04');
  assert.deepEqual(result, [
    { month: '2027-01', toCollectCents: 0, feeToRecogniseCents: 7500, stays: 0 },
    { month: '2027-02', toCollectCents: 61500, feeToRecogniseCents: 0, stays: 1 },
    { month: '2027-03', toCollectCents: 0, feeToRecogniseCents: 7500, stays: 0 },
  ]);
});

test('ledger lists payments and refunds with Stripe links, newest first', () => {
  const refund = { id: 're_123', bookingId: 'B1', listingId: 'L1', ownerId: 'O1', tenantId: 'T1', amount: 20, status: 'REFUNDED', createdAt: '2026-12-03T00:00:00Z', type: 'REFUND', provider: 'STRIPE', isTest: true } as Payment;
  const ledger = buildLedger({ bookings: [stay({ paymentIsTest: true })], payments: [refund], settlements: [{ bookingId: 'B1', paymentIntentId: 'pi_9' }], payouts: [] });
  assert.deepEqual(ledger.map(entry => [entry.kind, entry.amountCents, entry.stripeUrl]), [
    ['REFUND', -2000, 'https://dashboard.stripe.com/test/refunds/re_123'],
    ['PAYMENT', 61500, 'https://dashboard.stripe.com/test/payments/pi_9'],
  ]);
  assert.equal(stripeUrl('po_1', false, 'acct_1'), 'https://dashboard.stripe.com/acct_1/payouts/po_1');
});

test('invoices: numbering, and nothing issued while VAT is not decided', () => {
  assert.equal(invoiceNumber('INVOICE', 2027, 1), 'HAV-2027-000001');
  assert.equal(invoiceNumber('CREDIT_NOTE', 2027, 42), 'AV-2027-000042');
  assert.throws(() => assertCanIssue('UNSET'), /TVA/);
  assert.deepEqual(invoiceAmounts(7500, 'VAT_20'), { regime: 'VAT_20', netCents: 6250, vatCents: 1250, totalCents: 7500, mention: 'TVA 20 % incluse.' });
  assert.equal(invoiceAmounts(7500, 'UNSET').netCents, null);
});
