import type { Booking, OwnerPayout, Payment } from '../types';
import { changeRefundedCents, havenRefundedCents, paidAmount } from './adminFinances';
import { isLaterSeriesStay } from './recurringInstallments';

/**
 * Lot 4 (definitions accepted by Paul on 4 December 2026, VAT left aside):
 * - Haven's revenue is its service fee only, net of the fee refunded; the lodging and cleaning belong to the owner.
 * - Revenue is recognised on the arrival day; money collected stays dated by the payment.
 * - Margin of a stay = Haven fee − Stripe fee − goodwill refunds − relocation top-up.
 * Everything here is calculated from what the back office already loads: nothing is stored twice.
 */
export type SettlementLike = { bookingId: string; state?: string; amountCents?: number; stripeFeeCents?: number | null; chargeId?: string; paymentIntentId?: string; transferId?: string; topUpTransferId?: string; havenTopUpCents?: number; isTest?: boolean; policy?: string };

const cents = (euros: number) => Math.round((Number(euros) || 0) * 100);

export interface StayMoney {
  /** Paid by the tenant at checkout. */
  paidCents: number;
  /** Refunded to the tenant (cancellation, change of dates, goodwill). */
  refundedCents: number;
  /** Haven's fee after the part refunded with it. */
  feeCents: number;
  stripeFeeCents: number;
  goodwillCents: number;
  topUpCents: number;
  marginCents: number;
  ownerCents: number;
}

/** The money of one paid stay, from Haven's point of view. */
export function stayMoney(booking: Booking, settlement?: SettlementLike): StayMoney {
  const paidCents = cents(paidAmount(booking));
  const cancellation = booking.status === 'CANCELLED' ? booking.cancellation : undefined;
  const cancelRefund = cancellation ? cents(cancellation.refundAmount) : 0;
  // A full refund returns Haven's fee too; a 50 % cancellation keeps it.
  const feeCents = cancellation && cancellation.refundPercent >= 100 ? 0 : cents(booking.platformFee);
  const goodwillCents = havenRefundedCents(booking);
  const topUpCents = cents(booking.havenTopUp || 0);
  const stripeFeeCents = Number(settlement?.stripeFeeCents) || 0;
  const refundedCents = cancelRefund + changeRefundedCents(booking) + goodwillCents;
  const ownerCents = Math.max(0, paidCents - refundedCents - feeCents + goodwillCents + topUpCents);
  return { paidCents, refundedCents, feeCents, stripeFeeCents, goodwillCents, topUpCents, ownerCents, marginCents: feeCents - stripeFeeCents - goodwillCents - topUpCents };
}

/** Revenue recognised in a month: fees of the paid stays arriving that month. */
export function recognisedRevenue(bookings: Booking[], month: string, settlements: SettlementLike[] = []) {
  const byId = new Map(settlements.map(item => [item.bookingId, item]));
  const stays = bookings.filter(booking => booking.paymentStatus === 'PAID' && booking.startDate.slice(0, 7) === month);
  return stays.reduce((total, booking) => {
    const money = stayMoney(booking, byId.get(booking.id));
    return { stays: total.stays + 1, feeCents: total.feeCents + money.feeCents, marginCents: total.marginCents + money.marginCents };
  }, { stays: 0, feeCents: 0, marginCents: 0 });
}

export interface ForecastMonth { month: string; toCollectCents: number; feeToRecogniseCents: number; stays: number }

/**
 * What is already booked but not yet realised, by month: series stays still to be charged, stays offered by Haven
 * awaiting payment (collected later), and Haven fees of paid stays not arrived yet (recognised later).
 */
export function forecast(bookings: Booking[], today: string): ForecastMonth[] {
  const months = new Map<string, ForecastMonth>();
  const at = (month: string) => { if (!months.has(month)) months.set(month, { month, toCollectCents: 0, feeToRecogniseCents: 0, stays: 0 }); return months.get(month)!; };
  for (const booking of bookings) {
    if (booking.status === 'CANCELLED' || booking.startDate < today) continue;
    const unpaidHeld = booking.paymentStatus !== 'PAID' && ((booking.status === 'PENDING' && booking.seriesScheduled && isLaterSeriesStay(booking)) || (booking.status === 'APPROVED' && booking.havenOffer));
    if (unpaidHeld) {
      const entry = at((booking.installmentDueDate || booking.startDate).slice(0, 7));
      entry.toCollectCents += cents(booking.totalPrice); entry.stays += 1;
    }
    if (booking.paymentStatus === 'PAID' || unpaidHeld) at(booking.startDate.slice(0, 7)).feeToRecogniseCents += cents(booking.platformFee);
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}

export type LedgerKind = 'PAYMENT' | 'REFUND' | 'OWNER_PAYOUT' | 'HAVEN_TOP_UP';
export interface LedgerEntry {
  id: string; at: string; kind: LedgerKind; label: string;
  /** Positive when money comes in to the platform, negative when it goes out. */
  amountCents: number;
  bookingId?: string; ownerId?: string; tenantId?: string;
  stripeId?: string; stripeUrl?: string; isTest: boolean;
}

export const LEDGER_LABELS: Record<LedgerKind, string> = { PAYMENT: 'Paiement du locataire', REFUND: 'Remboursement', OWNER_PAYOUT: 'Virement au propriétaire', HAVEN_TOP_UP: 'Complément Haven (relogement)' };

/** Link to the Stripe dashboard for an object id (payment, refund, payout, transfer), test or live. */
export function stripeUrl(id: string | undefined, isTest: boolean, accountId?: string) {
  if (!id) return undefined;
  const base = `https://dashboard.stripe.com/${accountId ? `${accountId}/` : ''}${isTest ? 'test/' : ''}`;
  if (id.startsWith('pi_') || id.startsWith('ch_') || id.startsWith('py_')) return `${base}payments/${id}`;
  if (id.startsWith('re_')) return `${base}refunds/${id}`;
  if (id.startsWith('po_')) return `${base}payouts/${id}`;
  if (id.startsWith('tr_')) return `${base}connect/transfers/${id}`;
  return undefined;
}

/** One list of every money movement: tenant payments, refunds, owner payouts and Haven's top-ups. */
export function buildLedger(input: { bookings: Booking[]; payments: Payment[]; settlements: SettlementLike[]; payouts: OwnerPayout[] }): LedgerEntry[] {
  const settlements = new Map(input.settlements.map(item => [item.bookingId, item]));
  const entries: LedgerEntry[] = [];
  for (const booking of input.bookings) {
    if (booking.paymentStatus !== 'PAID' || !booking.paidAt) continue;
    const settlement = settlements.get(booking.id);
    const isTest = booking.paymentIsTest === true || booking.paymentProvider !== 'STRIPE';
    const intent = settlement?.paymentIntentId || (booking.checkoutSessionId?.startsWith('pi_') ? booking.checkoutSessionId : undefined);
    entries.push({ id: `pay_${booking.id}`, at: booking.paidAt, kind: 'PAYMENT', label: LEDGER_LABELS.PAYMENT, amountCents: cents(paidAmount(booking)), bookingId: booking.id, ownerId: booking.ownerId, tenantId: booking.tenantId, stripeId: intent, stripeUrl: stripeUrl(intent, isTest), isTest });
    if (settlement?.topUpTransferId) entries.push({ id: `topup_${booking.id}`, at: booking.startDate, kind: 'HAVEN_TOP_UP', label: LEDGER_LABELS.HAVEN_TOP_UP, amountCents: -(Number(settlement.havenTopUpCents) || 0), bookingId: booking.id, ownerId: booking.ownerId, stripeId: settlement.topUpTransferId, stripeUrl: stripeUrl(settlement.topUpTransferId, isTest), isTest });
  }
  const tenantOf = new Map(input.bookings.map(booking => [booking.id, booking]));
  for (const payment of input.payments) {
    if (payment.type !== 'REFUND') continue;
    const booking = tenantOf.get(payment.bookingId);
    const isTest = payment.isTest === true || payment.provider !== 'STRIPE';
    const stripeId = payment.id.startsWith('re_') ? payment.id : undefined;
    entries.push({ id: `refund_${payment.id}`, at: payment.createdAt, kind: 'REFUND', label: payment.status === 'PENDING' ? `${LEDGER_LABELS.REFUND} (en cours)` : LEDGER_LABELS.REFUND, amountCents: -cents(payment.amount), bookingId: payment.bookingId, ownerId: booking?.ownerId || payment.ownerId, tenantId: booking?.tenantId || payment.tenantId, stripeId, stripeUrl: stripeUrl(stripeId, isTest), isTest });
  }
  for (const payout of input.payouts) {
    if (payout.status === 'FAILED' || payout.status === 'CANCELLED') continue;
    entries.push({ id: `payout_${payout.id}`, at: payout.paidAt || payout.createdAt, kind: 'OWNER_PAYOUT', label: payout.status === 'PAID' ? LEDGER_LABELS.OWNER_PAYOUT : `${LEDGER_LABELS.OWNER_PAYOUT} (en cours)`, amountCents: -payout.amountCents, ownerId: payout.ownerId, stripeId: payout.providerPayoutId, isTest: payout.isTest });
  }
  return entries.sort((a, b) => b.at.localeCompare(a.at));
}
