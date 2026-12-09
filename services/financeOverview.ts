import type { Booking, DamageClaim, OwnerPayout, Payment } from '../types';
import { havenRefundedCents, paidAmount } from './adminFinances';
import { stayMoney, stripeUrl, type SettlementLike } from './financeLedger';
import { installmentState } from './recurringInstallments';
import { DAMAGE_STATUS_LABELS } from './damageDeposit';
import { isOnBehalfPolicy } from './onBehalfPayments';

/**
 * Finances (refonte du 9 décembre) : what the overview, the transactions table and the booking finance file
 * calculate, from the data the back office already loads. Rules:
 * - a Stripe fee that is not known yet is never counted as zero (it is « incomplet » / « estimé »);
 * - money received (dated by the payment) and Haven's revenue (stays started, dated by the arrival) are kept apart;
 * - the « marge directe » is fees − Stripe fees − goodwill − relocation top-ups, not a company result;
 * - test and simulated payments are excluded unless the switch includes them, and are always labelled.
 */
export type Period = { from: string; to: string };
export type FinanceSettlement = SettlementLike & { ownerId?: string; adminHold?: boolean; holdReason?: string; error?: string; createdAt?: string; updatedAt?: string; transferredAt?: string };
export type Dispute = { id: string; amountCents: number; status: string; reason: string; createdAt: string; dueBy: string | null; bookingId: string | null; stripeUrl: string };
export type LastCheck = { month?: string; checkedAt?: string; ok?: boolean; gaps?: number; failedAt?: string; error?: string } | null;

const cents = (euros: number) => Math.round((Number(euros) || 0) * 100);
export const isTestBooking = (booking: Pick<Booking, 'paymentIsTest' | 'paymentProvider'>) => booking.paymentIsTest === true || booking.paymentProvider === 'SIMULATION';
const within = (value: string | undefined, period: Period) => Boolean(value) && value!.slice(0, 10) >= period.from && value!.slice(0, 10) < period.to;
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Mois en cours, mois précédent, année en cours (to = the day after the last day). */
export function financePeriods(today: string) {
  const [y, m] = today.split('-').map(Number);
  const month = (year: number, index: number) => new Date(Date.UTC(year, index, 1)).toISOString().slice(0, 10);
  return {
    MONTH: { label: 'Mois en cours', period: { from: month(y, m - 1), to: month(y, m) } },
    PREVIOUS: { label: 'Mois précédent', period: { from: month(y, m - 2), to: month(y, m - 1) } },
    YEAR: { label: 'Année en cours', period: { from: `${y}-01-01`, to: `${y + 1}-01-01` } },
  } as const;
}

/** Whether the Stripe fee of a payment is known: simulations have none, Stripe payments get it some time after payment. */
export function stripeFeeState(booking: Booking, settlement?: FinanceSettlement): 'KNOWN' | 'UNKNOWN' | 'NONE' {
  if (booking.paymentProvider !== 'STRIPE') return 'NONE';
  return typeof settlement?.stripeFeeCents === 'number' ? 'KNOWN' : 'UNKNOWN';
}

/** Where the owner's money is while it waits, according to the payment model actually used for the stay. */
export function fundsLocation(settlement?: FinanceSettlement) {
  if (!settlement?.policy) return 'emplacement à vérifier dans Stripe';
  return isOnBehalfPolicy(settlement.policy) ? 'sur le solde Stripe du propriétaire (virement vers sa banque en attente)' : 'sur le solde Stripe de Haven (transfert au propriétaire en attente)';
}

/** Back-office wording of an owner settlement, faithful to the payment model (transfer and bank payout are two steps). */
export function adminSettlementLabel(settlement: FinanceSettlement) {
  const onBehalf = isOnBehalfPolicy(settlement.policy);
  const labels: Record<string, string> = {
    WAITING_ARRIVAL: onBehalf ? 'Sur le solde Stripe du propriétaire, virement bancaire après l’arrivée' : 'Chez Haven, transfert au propriétaire après l’arrivée',
    WAITING_ACCOUNT: 'Bloqué : compte Stripe du propriétaire incomplet',
    WAITING_TAX_INFO: 'Bloqué : informations fiscales du propriétaire manquantes',
    WAITING_FUNDS: 'Fonds pas encore disponibles chez Stripe',
    RETRY: 'Nouvelle tentative programmée', CREATING: 'Transfert en cours',
    TRANSFERRED: 'Transféré sur le solde Stripe du propriétaire',
    PAID_OUT: 'Virement vers la banque du propriétaire lancé',
    REVIEW_REQUIRED: 'À vérifier par Haven', CANCELLED: 'Séjour annulé : rien à verser',
    REVERSED: 'Transfert repris (remboursement)', PARTIALLY_REVERSED: 'Transfert repris en partie',
  };
  const base = labels[settlement.state || ''] || 'Statut à vérifier';
  return settlement.adminHold ? `Bloqué par Haven${settlement.holdReason ? ` (${settlement.holdReason})` : ''} · ${base}` : base;
}
const settlementGroup = (settlement?: FinanceSettlement): 'DONE' | 'WAITING' | 'BLOCKED' | 'NONE' => {
  if (!settlement) return 'NONE';
  if (settlement.adminHold || ['WAITING_ACCOUNT', 'WAITING_TAX_INFO', 'REVIEW_REQUIRED'].includes(settlement.state || '')) return 'BLOCKED';
  if (['TRANSFERRED', 'PAID_OUT'].includes(settlement.state || '')) return 'DONE';
  if (['CANCELLED', 'REVERSED'].includes(settlement.state || '')) return 'NONE';
  return 'WAITING';
};

export interface Indicators {
  collected: { cents: number; count: number };
  refunds: { cents: number; count: number; pendingCents: number };
  owners: { cents: number; doneCents: number; waitingCents: number; blockedCents: number };
  revenue: { cents: number; stays: number };
  stripeFees: { cents: number; unknown: number; known: number };
  margin: { cents: number; complete: boolean; unknownFees: number };
}

/** The cards of the overview for a period. */
export function financeIndicators(input: { bookings: Booking[]; payments: Payment[]; settlements: FinanceSettlement[]; period: Period; includeTests: boolean }): Indicators {
  const settlementOf = new Map(input.settlements.map(item => [item.bookingId, item]));
  const visible = input.bookings.filter(booking => booking.paymentStatus === 'PAID' && (input.includeTests || !isTestBooking(booking)));
  const paidInPeriod = visible.filter(booking => within(booking.paidAt, input.period));
  const startedInPeriod = visible.filter(booking => within(booking.startDate, input.period));
  const refunds = input.payments.filter(payment => payment.type === 'REFUND' && within(payment.createdAt, input.period) && (input.includeTests || !(payment.isTest || payment.provider === 'SIMULATION')));
  const owners = { cents: 0, doneCents: 0, waitingCents: 0, blockedCents: 0 };
  const stripeFees = { cents: 0, unknown: 0, known: 0 };
  for (const booking of paidInPeriod) {
    const settlement = settlementOf.get(booking.id);
    const share = stayMoney(booking, settlement).ownerCents;
    owners.cents += share;
    const group = settlementGroup(settlement);
    if (group === 'DONE') owners.doneCents += share; else if (group === 'BLOCKED') owners.blockedCents += share; else owners.waitingCents += share;
    const state = stripeFeeState(booking, settlement);
    if (state === 'KNOWN') { stripeFees.cents += Number(settlement!.stripeFeeCents); stripeFees.known += 1; }
    if (state === 'UNKNOWN') stripeFees.unknown += 1;
  }
  const revenue = { cents: 0, stays: 0 };
  const margin = { cents: 0, complete: true, unknownFees: 0 };
  for (const booking of startedInPeriod) {
    const settlement = settlementOf.get(booking.id);
    const money = stayMoney(booking, settlement);
    revenue.cents += money.feeCents; revenue.stays += 1;
    margin.cents += money.marginCents;
    if (stripeFeeState(booking, settlement) === 'UNKNOWN') { margin.complete = false; margin.unknownFees += 1; }
  }
  return {
    collected: { cents: paidInPeriod.reduce((sum, booking) => sum + cents(paidAmount(booking)), 0), count: paidInPeriod.length },
    refunds: { cents: refunds.filter(item => item.status !== 'PENDING').reduce((sum, item) => sum + cents(item.amount), 0), count: refunds.length, pendingCents: refunds.filter(item => item.status === 'PENDING').reduce((sum, item) => sum + cents(item.amount), 0) },
    owners, revenue, stripeFees, margin,
  };
}

export type FinanceTarget = { tab: 'TRANSACTIONS' | 'ACCOUNTING' | 'TAX'; type?: TransactionType; status?: string; bookingId?: string; sub?: 'LEDGER' | 'CONTROL' | 'INVOICES' };
export interface FinanceAction { id: string; tone: 'urgent' | 'warning' | 'info'; title: string; detail: string; count: number; cents?: number; target: FinanceTarget }

/** What needs the team, money-wise. A check never done, failed or unavailable is said as such, never as « nothing to do ». */
export function financeActions(input: { bookings: Booking[]; settlements: FinanceSettlement[]; payouts: OwnerPayout[]; claims: DamageClaim[] | null; disputes: Dispute[] | null; lastCheck: LastCheck; today: string; includeTests: boolean; now?: number }): FinanceAction[] {
  const now = input.now ?? Date.now();
  const keep = (booking?: Booking) => !booking || input.includeTests || !isTestBooking(booking);
  const byId = new Map(input.bookings.map(booking => [booking.id, booking]));
  const actions: FinanceAction[] = [];
  const failed = input.bookings.filter(booking => keep(booking) && booking.paymentStatus !== 'PAID' && booking.status !== 'CANCELLED'
    && (installmentState(booking) === 'FAILED' || (installmentState(booking) === 'DUE' && (booking.installmentDueDate || '9') < input.today)));
  if (failed.length) actions.push({ id: 'INSTALLMENTS', tone: 'urgent', title: 'Paiements locataires échoués ou en retard', count: failed.length, cents: failed.reduce((sum, booking) => sum + cents(booking.totalPrice), 0),
    detail: `Plus ancienne échéance : ${failed.map(booking => booking.installmentDueDate || '').sort()[0] || 'date à confirmer'}`, target: { tab: 'TRANSACTIONS', type: 'INSTALLMENT', status: 'PROBLEM' } });
  const settlements = input.settlements.filter(item => keep(byId.get(item.bookingId)) && (input.includeTests || !item.isTest));
  const review = settlements.filter(item => item.state === 'REVIEW_REQUIRED' || item.adminHold || item.state === 'RETRY');
  if (review.length) actions.push({ id: 'SETTLEMENTS', tone: 'warning', title: 'Versements propriétaires bloqués ou à vérifier', count: review.length, cents: review.reduce((sum, item) => sum + (Number(item.amountCents) || 0), 0),
    detail: review.some(item => item.adminHold) ? 'Dont des versements bloqués par Haven' : 'Transfert à relancer ou à examiner', target: { tab: 'TRANSACTIONS', type: 'TRANSFER', status: 'PROBLEM' } });
  const failedPayouts = input.payouts.filter(payout => payout.status === 'FAILED' && (input.includeTests || !payout.isTest));
  if (failedPayouts.length) actions.push({ id: 'PAYOUTS', tone: 'urgent', title: 'Virements bancaires aux propriétaires échoués', count: failedPayouts.length, cents: failedPayouts.reduce((sum, payout) => sum + payout.amountCents, 0), detail: 'Coordonnées bancaires du propriétaire à vérifier dans Stripe', target: { tab: 'TRANSACTIONS', type: 'PAYOUT', status: 'PROBLEM' } });
  const missing = settlements.filter(item => item.state === 'WAITING_ACCOUNT' || item.state === 'WAITING_TAX_INFO');
  if (missing.length) actions.push({ id: 'OWNER_INFO', tone: 'warning', title: 'Informations propriétaire manquantes bloquant un versement', count: missing.length, cents: missing.reduce((sum, item) => sum + (Number(item.amountCents) || 0), 0),
    detail: [missing.some(item => item.state === 'WAITING_ACCOUNT') && 'compte Stripe incomplet', missing.some(item => item.state === 'WAITING_TAX_INFO') && 'informations fiscales'].filter(Boolean).join(' · '), target: { tab: 'TAX' } });
  if (input.disputes === null) actions.push({ id: 'DISPUTES_UNKNOWN', tone: 'info', title: 'Contestations bancaires : vérification indisponible', count: 0, detail: 'Stripe n’a pas pu être consulté ; réessayez plus tard.', target: { tab: 'TRANSACTIONS', type: 'DISPUTE' } });
  else {
    const open = input.disputes.filter(item => ['needs_response', 'warning_needs_response', 'under_review', 'warning_under_review'].includes(item.status));
    if (open.length) { const due = open.map(item => item.dueBy).filter(Boolean).sort()[0];
      actions.push({ id: 'DISPUTES', tone: 'urgent', title: 'Contestations bancaires en cours', count: open.length, cents: open.reduce((sum, item) => sum + item.amountCents, 0), detail: due ? `Réponse avant le ${due.slice(0, 10)}` : 'Date limite inconnue', target: { tab: 'TRANSACTIONS', type: 'DISPUTE' } }); }
  }
  const check = input.lastCheck;
  if (!check?.checkedAt && !check?.failedAt) actions.push({ id: 'RECONCILIATION', tone: 'info', title: 'Rapprochement Stripe jamais effectué', count: 0, detail: 'Aucun contrôle enregistré : lancez-le depuis Comptabilité.', target: { tab: 'ACCOUNTING', sub: 'CONTROL' } });
  else if (check.ok === false) actions.push({ id: 'RECONCILIATION', tone: 'warning', title: 'Dernier rapprochement Stripe en échec', count: 0, detail: `Le ${check.failedAt?.slice(0, 10)} : ${check.error || 'erreur inconnue'}`, target: { tab: 'ACCOUNTING', sub: 'CONTROL' } });
  else if ((check.gaps || 0) > 0) actions.push({ id: 'RECONCILIATION', tone: 'warning', title: 'Écarts au rapprochement Stripe', count: check.gaps || 0, detail: `Contrôle du ${check.checkedAt?.slice(0, 10)} (mois ${check.month})`, target: { tab: 'ACCOUNTING', sub: 'CONTROL' } });
  else if (check.checkedAt && now - Date.parse(check.checkedAt) > 31 * 86_400_000) actions.push({ id: 'RECONCILIATION', tone: 'info', title: 'Rapprochement Stripe à refaire', count: 0, detail: `Dernier contrôle le ${check.checkedAt.slice(0, 10)}`, target: { tab: 'ACCOUNTING', sub: 'CONTROL' } });
  if (input.claims) {
    const toDecide = input.claims.filter(claim => claim.status === 'SUBMITTED' || claim.status === 'CHARGE_FAILED');
    if (toDecide.length) actions.push({ id: 'CLAIMS', tone: 'warning', title: 'Cautions à trancher ou prélèvement refusé', count: toDecide.length, cents: toDecide.reduce((sum, claim) => sum + claim.requestedCents, 0), detail: 'Demandes de retenue des propriétaires (rien n’est encore prélevé)', target: { tab: 'TRANSACTIONS', type: 'DEPOSIT' } });
  }
  return actions;
}

export interface Upcoming { date: string | null; kind: 'TENANT_PAYMENT' | 'OWNER_PAYOUT'; label: string; personId: string; bookingId: string; cents: number; status: string }

/** Planned money movements (never realised ones) over the next days. */
export function upcomingMovements(input: { bookings: Booking[]; settlements: FinanceSettlement[]; today: string; days: number; includeTests: boolean }): Upcoming[] {
  const end = addDays(input.today, input.days);
  const settlementOf = new Map(input.settlements.map(item => [item.bookingId, item]));
  const list: Upcoming[] = [];
  for (const booking of input.bookings) {
    if (!input.includeTests && isTestBooking(booking)) continue;
    const state = installmentState(booking);
    if (booking.paymentStatus !== 'PAID' && booking.status !== 'CANCELLED' && ['SCHEDULED', 'DUE'].includes(state)) {
      const date = booking.installmentDueDate || null;
      if (!date || (date >= input.today && date < end)) list.push({ date, kind: 'TENANT_PAYMENT', label: 'Prélèvement locataire prévu', personId: booking.tenantId, bookingId: booking.id, cents: cents(booking.totalPrice), status: state === 'DUE' ? 'Prélèvement en cours' : 'Prévu' });
    }
    const settlement = settlementOf.get(booking.id);
    if (booking.paymentStatus === 'PAID' && booking.status !== 'CANCELLED' && settlement?.state === 'WAITING_ARRIVAL' && !settlement.adminHold) {
      // Paid out the day after the arrival inventory: the exact day depends on that inventory, so it stays « à confirmer ».
      const date = booking.startDate ? addDays(booking.startDate, 1) : null;
      if (date && date >= input.today && date < end) list.push({ date, kind: 'OWNER_PAYOUT', label: isOnBehalfPolicy(settlement.policy) ? 'Virement au propriétaire prévu (après l’état des lieux d’entrée)' : 'Transfert au propriétaire prévu (après l’arrivée)', personId: booking.ownerId, bookingId: booking.id, cents: stayMoney(booking, settlement).ownerCents, status: 'Prévu, date à confirmer' });
    }
  }
  return list.sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
}

export type TransactionType = 'PAYMENT' | 'INSTALLMENT' | 'REFUND' | 'TRANSFER' | 'PAYOUT' | 'DEPOSIT' | 'DISPUTE';
export const TRANSACTION_LABELS: Record<TransactionType, string> = { PAYMENT: 'Paiement', INSTALLMENT: 'Échéance', REFUND: 'Remboursement', TRANSFER: 'Part propriétaire', PAYOUT: 'Virement bancaire', DEPOSIT: 'Caution', DISPUTE: 'Contestation' };
export interface Transaction { id: string; date: string | null; type: TransactionType; bookingId?: string; personId?: string; ownerId?: string; listingId?: string; cents: number; status: string; problem: boolean; isTest: boolean; stripeUrl?: string }

/** One row per real movement (never merged when it would blur a date or a status). */
export function buildTransactions(input: { bookings: Booking[]; payments: Payment[]; settlements: FinanceSettlement[]; payouts: OwnerPayout[]; claims: DamageClaim[]; disputes: Dispute[] }): Transaction[] {
  const byId = new Map(input.bookings.map(booking => [booking.id, booking]));
  const rows: Transaction[] = [];
  for (const booking of input.bookings) {
    const test = isTestBooking(booking);
    if (booking.paymentStatus === 'PAID' && booking.paidAt) {
      const settlement = input.settlements.find(item => item.bookingId === booking.id);
      rows.push({ id: `pay_${booking.id}`, date: booking.paidAt, type: 'PAYMENT', bookingId: booking.id, personId: booking.tenantId, ownerId: booking.ownerId, listingId: booking.listingId, cents: cents(paidAmount(booking)),
        status: booking.paymentProvider === 'SIMULATION' ? 'Simulation (aucun argent réel)' : 'Encaissé', problem: false, isTest: test, stripeUrl: stripeUrl(settlement?.paymentIntentId, test) });
    }
    const state = installmentState(booking);
    if (booking.paymentStatus !== 'PAID' && booking.status !== 'CANCELLED' && ['SCHEDULED', 'DUE', 'FAILED'].includes(state))
      rows.push({ id: `inst_${booking.id}`, date: booking.installmentDueDate || null, type: 'INSTALLMENT', bookingId: booking.id, personId: booking.tenantId, ownerId: booking.ownerId, listingId: booking.listingId, cents: cents(booking.totalPrice),
        status: state === 'FAILED' ? `Échec (${booking.installmentAttempts || 1} tentative${(booking.installmentAttempts || 1) > 1 ? 's' : ''})` : state === 'DUE' ? 'Prélèvement en cours' : 'Prévu', problem: state === 'FAILED', isTest: test });
  }
  for (const payment of input.payments) {
    if (payment.type !== 'REFUND') continue;
    const booking = byId.get(payment.bookingId);
    const test = payment.isTest === true || payment.provider === 'SIMULATION';
    rows.push({ id: `ref_${payment.id}`, date: payment.createdAt, type: 'REFUND', bookingId: payment.bookingId, personId: booking?.tenantId || payment.tenantId, ownerId: booking?.ownerId || payment.ownerId, listingId: booking?.listingId || payment.listingId, cents: -cents(payment.amount),
      status: payment.status === 'PENDING' ? 'En cours chez Stripe' : test ? 'Remboursé (test)' : 'Remboursé', problem: false, isTest: test, stripeUrl: payment.id.startsWith('re_') ? stripeUrl(payment.id, test) : undefined });
  }
  for (const settlement of input.settlements) {
    const booking = byId.get(settlement.bookingId);
    if (!booking) continue;
    const problem = Boolean(settlement.adminHold) || ['REVIEW_REQUIRED', 'RETRY', 'WAITING_ACCOUNT', 'WAITING_TAX_INFO'].includes(settlement.state || '');
    rows.push({ id: `set_${settlement.bookingId}`, date: settlement.transferredAt || settlement.updatedAt || settlement.createdAt || null, type: 'TRANSFER', bookingId: booking.id, personId: booking.ownerId, ownerId: booking.ownerId, listingId: booking.listingId,
      cents: stayMoney(booking, settlement).ownerCents, status: adminSettlementLabel(settlement), problem, isTest: Boolean(settlement.isTest) || isTestBooking(booking), stripeUrl: stripeUrl(settlement.transferId, Boolean(settlement.isTest)) });
  }
  for (const payout of input.payouts) rows.push({ id: `po_${payout.id}`, date: payout.paidAt || payout.createdAt, type: 'PAYOUT', personId: payout.ownerId, ownerId: payout.ownerId, cents: payout.amountCents,
    status: payout.status === 'PAID' ? 'Arrivé sur le compte bancaire' : payout.status === 'FAILED' ? 'Échec du virement' : payout.status === 'CANCELLED' ? 'Annulé' : `En cours, arrivée prévue le ${(payout.expectedArrivalAt || '').slice(0, 10) || 'date à confirmer'}`,
    problem: payout.status === 'FAILED', isTest: payout.isTest, stripeUrl: stripeUrl(payout.providerPayoutId, payout.isTest) });
  for (const claim of input.claims) { const booking = byId.get(claim.bookingId);
    rows.push({ id: `dep_${claim.id}`, date: claim.createdAt, type: 'DEPOSIT', bookingId: claim.bookingId, personId: claim.tenantId, ownerId: claim.ownerId, listingId: claim.listingId, cents: claim.requestedCents,
      status: claim.status === 'SUBMITTED' ? 'Retenue demandée par le propriétaire (rien de prélevé)' : DAMAGE_STATUS_LABELS[claim.status], problem: claim.status === 'SUBMITTED' || claim.status === 'CHARGE_FAILED', isTest: booking ? isTestBooking(booking) : false }); }
  for (const dispute of input.disputes) { const booking = dispute.bookingId ? byId.get(dispute.bookingId) : undefined;
    rows.push({ id: `dis_${dispute.id}`, date: dispute.createdAt, type: 'DISPUTE', bookingId: dispute.bookingId || undefined, personId: booking?.tenantId, ownerId: booking?.ownerId, listingId: booking?.listingId, cents: -dispute.amountCents,
      status: ({ needs_response: 'Réponse attendue', warning_needs_response: 'Alerte, réponse attendue', under_review: 'En examen par la banque', warning_under_review: 'Alerte en examen', won: 'Gagnée', lost: 'Perdue', warning_closed: 'Alerte close' } as Record<string, string>)[dispute.status] || dispute.status,
      problem: ['needs_response', 'warning_needs_response'].includes(dispute.status), isTest: booking ? isTestBooking(booking) : false, stripeUrl: dispute.stripeUrl }); }
  return rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

/** Everything known about the money of one booking, for its finance file. */
export function bookingFinance(booking: Booking, input: { settlements: FinanceSettlement[]; payments: Payment[]; claims: DamageClaim[]; disputes: Dispute[] }) {
  const settlement = input.settlements.find(item => item.bookingId === booking.id);
  const money = stayMoney(booking, settlement);
  return {
    settlement, money, feeState: stripeFeeState(booking, settlement),
    refunds: input.payments.filter(payment => payment.type === 'REFUND' && payment.bookingId === booking.id),
    goodwillCents: havenRefundedCents(booking),
    claims: input.claims.filter(claim => claim.bookingId === booking.id),
    disputes: input.disputes.filter(dispute => dispute.bookingId === booking.id),
    fundsWhileWaiting: settlement && ['WAITING_ARRIVAL', 'WAITING_TAX_INFO', 'WAITING_ACCOUNT'].includes(settlement.state || '') ? fundsLocation(settlement) : '',
  };
}

/** Lines placed above an export: what it covers, when it was made, whether test data is in it. */
export function exportHeading(what: string, period: Period | null, includeTests: boolean, now = new Date()) {
  return [`${what}`, period ? `Période : du ${period.from} au ${new Date(Date.parse(`${period.to}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)} inclus` : 'Période : toutes',
    `Généré le ${now.toISOString().slice(0, 16).replace('T', ' ')} (UTC)`, includeTests ? 'Données de test incluses' : 'Données de test exclues'];
}
