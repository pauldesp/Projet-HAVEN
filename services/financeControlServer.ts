import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type Stripe from 'stripe';
import type { Booking } from '../types';
import { paidAmount } from './adminFinances';
import { stayMoney, stripeUrl, type SettlementLike } from './financeLedger';
import { assertCanIssue, invoiceAmounts, invoiceNumber, InvoicingError, VAT_REGIME_LABELS, type InvoiceKind, type VatRegime } from './invoicing';
import { formatEuros } from './money';
import { parisDateKey } from './stay';
import type { AdminActorRef } from './adminFinancesServer';

/**
 * Lot 4, server side: reconciliation of Haven's records with Stripe, bank disputes, invoicing settings and invoices.
 * Reconciliation and disputes only read Stripe. Invoices are issued by hand from the back office, and only once the
 * VAT regime and the issuer's identity are filled in.
 */
export interface Gap { kind: 'MISSING_IN_HAVEN' | 'MISSING_IN_STRIPE' | 'AMOUNT' | 'UNKNOWN_REFUND'; label: string; bookingId?: string; stripeId?: string; stripeUrl?: string; havenCents?: number; stripeCents?: number }
export interface InvoicingSettings { vatRegime: VatRegime; issuerName: string; issuerAddress: string; issuerSiren: string; updatedAt?: string; updatedBy?: string }
export interface InvoiceRecord {
  number: string; kind: InvoiceKind; year: number; sequence: number; bookingId: string; tenantId: string; tenantName: string; listingTitle: string; stayLine: string;
  totalCents: number; netCents: number; vatCents: number; regime: VatRegime; mention: string; issuedAt: string; issuedBy: string; creditOf?: string;
  issuer: { name: string; address: string; siren: string };
}

const MONTH = /^\d{4}-\d{2}$/;
const empty: InvoicingSettings = { vatRegime: 'UNSET', issuerName: '', issuerAddress: '', issuerSiren: '' };
const clean = (value: unknown, max: number) => typeof value === 'string' ? value.trim().replace(/[ \t]+/g, ' ').slice(0, max) : '';

export function createFinanceControl(deps: { db: Firestore; stripe: () => Stripe; isTest: () => boolean }) {
  const { db } = deps;
  const settingsRef = db.collection('finance_settings').doc('invoicing');

  async function settings(): Promise<InvoicingSettings> {
    return { ...empty, ...(await settingsRef.get()).data() } as InvoicingSettings;
  }

  /** Principal only (route permission). Each change is kept in the history and in the audit journal. */
  async function saveSettings(admin: AdminActorRef, input: Record<string, unknown>) {
    const vatRegime = input.vatRegime as VatRegime;
    if (!['UNSET', 'FRANCHISE', 'VAT_20'].includes(vatRegime)) throw new InvoicingError('Régime de TVA invalide.', 422);
    const next = { vatRegime, issuerName: clean(input.issuerName, 120), issuerAddress: clean(input.issuerAddress, 300), issuerSiren: clean(input.issuerSiren, 20).replace(/\s/g, '') };
    if (next.issuerSiren && !/^\d{9}$/.test(next.issuerSiren)) throw new InvoicingError('Le SIREN compte 9 chiffres.', 422);
    const at = new Date().toISOString();
    await db.runTransaction(async transaction => {
      const before = { ...empty, ...(await transaction.get(settingsRef)).data() } as InvoicingSettings;
      // Once invoices exist, the regime can only be changed with the accountant: the documents already issued stay as they are.
      transaction.set(settingsRef, { ...next, updatedAt: at, updatedBy: admin.name, history: FieldValue.arrayUnion({ ...next, at, by: admin.name }) }, { merge: true });
      const audit = db.collection('admin_audit').doc();
      transaction.create(audit, { id: audit.id, actorId: admin.uid, actorName: admin.name, action: 'INVOICING_SETTINGS', category: 'FINANCE', targetType: 'SETTINGS', targetId: 'invoicing',
        summary: `Facturation : ${VAT_REGIME_LABELS[before.vatRegime]} → ${VAT_REGIME_LABELS[next.vatRegime]}${next.issuerName ? ` · ${next.issuerName}` : ''}`, createdAt: at });
    });
    return settings();
  }

  /** Haven's records against Stripe for one month; Stripe is only read. */
  /** The last comparison with Stripe, kept so Finances can say when it was done (or that it never was, or failed). */
  const lastCheck = () => deps.db.collection('finance_checks').doc('stripe_reconciliation');
  async function reconcile(month: string) {
    if (!MONTH.test(month)) throw new InvoicingError('Mois invalide.', 422);
    try {
      const result = await compare(month);
      await lastCheck().set({ month, mode: result.mode, checkedAt: result.checkedAt, ok: true, gaps: result.gaps.length, paymentsOk: result.payments.ok, refundsOk: result.refunds.ok, failedAt: null, error: null }, { merge: true });
      return result;
    } catch (error) {
      await lastCheck().set({ month, ok: false, failedAt: new Date().toISOString(), error: String(error instanceof Error ? error.message : error).slice(0, 200) }, { merge: true }).catch(() => undefined);
      throw error;
    }
  }
  async function lastReconciliation() { return (await lastCheck().get()).data() || null; }
  async function compare(month: string) {
    const from = Math.floor(Date.parse(`${month}-01T00:00:00Z`) / 1000);
    const next = new Date(Date.parse(`${month}-01T00:00:00Z`)); next.setUTCMonth(next.getUTCMonth() + 1);
    const to = Math.floor(next.getTime() / 1000);
    const test = deps.isTest();
    const stripe = deps.stripe();
    const intents: Stripe.PaymentIntent[] = [];
    for await (const intent of stripe.paymentIntents.list({ created: { gte: from, lt: to }, limit: 100 })) if (intent.status === 'succeeded') intents.push(intent);
    const refunds: Stripe.Refund[] = [];
    for await (const refund of stripe.refunds.list({ created: { gte: from, lt: to }, limit: 100 })) if (!['failed', 'canceled'].includes(refund.status || '')) refunds.push(refund);

    const [bookingsSnap, paymentsSnap, settlementsSnap] = await Promise.all([db.collection('bookings').where('paymentStatus', '==', 'PAID').get(), db.collection('payments').where('type', '==', 'REFUND').get(), db.collection('owner_settlements').get()]);
    const bookings = new Map(bookingsSnap.docs.map(doc => [doc.id, { ...doc.data(), id: doc.id } as Booking]));
    const settlements = new Map(settlementsSnap.docs.map(doc => [doc.id, doc.data() as SettlementLike]));
    const gaps: Gap[] = [];
    const matched = new Set<string>();
    let paymentsOk = 0;
    for (const intent of intents) {
      const bookingId = intent.metadata?.bookingId;
      const link = stripeUrl(intent.id, test);
      if (!bookingId) continue; // Deposit or damage charges carry their own references; they are listed with the deposits.
      const booking = bookings.get(bookingId);
      if (!booking) { gaps.push({ kind: 'MISSING_IN_HAVEN', label: 'Paiement Stripe sans séjour payé chez Haven', bookingId, stripeId: intent.id, stripeUrl: link, stripeCents: intent.amount_received }); continue; }
      matched.add(bookingId);
      const havenCents = Math.round(paidAmount(booking) * 100);
      if (havenCents !== intent.amount_received) gaps.push({ kind: 'AMOUNT', label: 'Montant différent entre Haven et Stripe', bookingId, stripeId: intent.id, stripeUrl: link, havenCents, stripeCents: intent.amount_received });
      else paymentsOk += 1;
    }
    for (const booking of bookings.values()) {
      if (booking.paymentProvider !== 'STRIPE' || !booking.paidAt || booking.paidAt.slice(0, 7) !== month || matched.has(booking.id)) continue;
      if (Boolean(booking.paymentIsTest) !== test) continue;
      // The payment may have been created the month before (checkout opened late in the month): look it up before reporting.
      const intentId = settlements.get(booking.id)?.paymentIntentId;
      const found = intentId ? await stripe.paymentIntents.retrieve(intentId).then(intent => intent.status === 'succeeded' ? intent : null).catch(() => null) : null;
      if (found && found.amount_received === Math.round(paidAmount(booking) * 100)) { paymentsOk += 1; continue; }
      gaps.push({ kind: 'MISSING_IN_STRIPE', label: 'Séjour payé chez Haven sans paiement Stripe retrouvé ce mois-ci', bookingId: booking.id, havenCents: Math.round(paidAmount(booking) * 100) });
    }
    // Every refund Haven made is known by its Stripe id somewhere: refund record, cancellation, goodwill or change of dates.
    const known = new Set<string>(paymentsSnap.docs.map(doc => doc.id));
    for (const booking of bookings.values()) {
      if (booking.cancellation?.refundId) known.add(booking.cancellation.refundId);
      for (const item of booking.havenRefunds || []) known.add(item.id);
      for (const item of booking.changeRefunds || []) item.id.split('+').forEach(id => known.add(id));
    }
    const cancelled = (await db.collection('bookings').where('status', '==', 'CANCELLED').get()).docs;
    for (const doc of cancelled) { const refundId = doc.data().cancellation?.refundId; if (refundId) known.add(refundId); }
    let refundsOk = 0;
    for (const refund of refunds) {
      if (known.has(refund.id) || refund.metadata?.kind === 'damage' || refund.metadata?.reason === 'installment-not-applicable') { refundsOk += 1; continue; }
      gaps.push({ kind: 'UNKNOWN_REFUND', label: 'Remboursement fait dans Stripe sans trace chez Haven', bookingId: refund.metadata?.bookingId, stripeId: refund.id, stripeUrl: stripeUrl(refund.id, test), stripeCents: refund.amount });
    }
    return { month, mode: test ? 'TEST' : 'LIVE', checkedAt: new Date().toISOString(), payments: { stripe: intents.length, ok: paymentsOk }, refunds: { stripe: refunds.length, ok: refundsOk }, gaps };
  }

  /** Bank disputes (chargebacks), most recent first, with the deadline to answer. */
  async function disputes() {
    const test = deps.isTest();
    const list: Stripe.Dispute[] = [];
    for await (const dispute of deps.stripe().disputes.list({ limit: 100, expand: ['data.payment_intent'] })) { list.push(dispute); if (list.length >= 200) break; }
    return list.map(dispute => {
      const intent = typeof dispute.payment_intent === 'object' ? dispute.payment_intent : null;
      return { id: dispute.id, amountCents: dispute.amount, status: dispute.status, reason: dispute.reason, createdAt: new Date(dispute.created * 1000).toISOString(),
        dueBy: dispute.evidence_details?.due_by ? new Date(dispute.evidence_details.due_by * 1000).toISOString() : null, bookingId: intent?.metadata?.bookingId || null,
        stripeUrl: `https://dashboard.stripe.com/${test ? 'test/' : ''}disputes/${dispute.id}` };
    });
  }

  async function invoices() {
    const snap = await db.collection('invoices').orderBy('issuedAt', 'desc').limit(500).get();
    return snap.docs.map(doc => doc.data() as InvoiceRecord);
  }

  /**
   * Issues the invoices due (fee of each live stay once arrived) and the credit notes of fees refunded since.
   * Refused while the VAT regime or the issuer's identity is missing. Numbers are taken in a transaction: no gap.
   */
  async function issueDue(admin: AdminActorRef) {
    const current = await settings();
    assertCanIssue(current.vatRegime);
    if (!current.issuerName || !current.issuerAddress || !current.issuerSiren) throw new InvoicingError('Renseignez la raison sociale, l’adresse et le SIREN de Haven avant d’émettre des factures.');
    const today = parisDateKey();
    const [bookingsSnap, settlementsSnap, invoicesSnap, usersSnap] = await Promise.all([
      db.collection('bookings').where('paymentStatus', '==', 'PAID').get(), db.collection('owner_settlements').get(), db.collection('invoices').get(), db.collection('users').get(),
    ]);
    const settlements = new Map(settlementsSnap.docs.map(doc => [doc.id, doc.data() as SettlementLike]));
    const names = new Map(usersSnap.docs.map(doc => [doc.id, `${doc.data().firstName || ''} ${doc.data().lastName || ''}`.trim() || 'Client']));
    const byBooking = new Map<string, InvoiceRecord[]>();
    for (const doc of invoicesSnap.docs) { const item = doc.data() as InvoiceRecord; byBooking.set(item.bookingId, [...(byBooking.get(item.bookingId) || []), item]); }
    // Live payments only: test and simulated stays never consume a number.
    const stays = bookingsSnap.docs.map(doc => ({ ...doc.data(), id: doc.id } as Booking))
      .filter(booking => booking.paymentProvider === 'STRIPE' && booking.paymentIsTest !== true && booking.startDate <= today)
      .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id));
    let issued = 0;
    for (const booking of stays) {
      const fee = stayMoney(booking, settlements.get(booking.id)).feeCents;
      const existing = byBooking.get(booking.id) || [];
      const invoiced = existing.filter(item => item.kind === 'INVOICE').reduce((sum, item) => sum + item.totalCents, 0);
      const credited = existing.filter(item => item.kind === 'CREDIT_NOTE').reduce((sum, item) => sum + item.totalCents, 0);
      const kind: InvoiceKind | null = !existing.some(item => item.kind === 'INVOICE') ? (fee > 0 ? 'INVOICE' : null) : invoiced - credited > fee ? 'CREDIT_NOTE' : null;
      if (!kind) continue;
      const totalCents = kind === 'INVOICE' ? fee : invoiced - credited - fee;
      const year = Number(today.slice(0, 4));
      const counterRef = db.collection('invoice_counters').doc(`${kind}-${year}`);
      const record = await db.runTransaction(async transaction => {
        const counter = await transaction.get(counterRef);
        const sequence = (Number(counter.data()?.last) || 0) + 1;
        const number = invoiceNumber(kind, year, sequence);
        const amounts = invoiceAmounts(totalCents, current.vatRegime);
        const item: InvoiceRecord = { number, kind, year, sequence, bookingId: booking.id, tenantId: booking.tenantId, tenantName: names.get(booking.tenantId) || 'Client',
          listingTitle: booking.listingTitle || 'Logement', stayLine: `${booking.roomName || 'Chambre'} · du ${booking.startDate} au ${booking.endDate}`,
          totalCents, netCents: amounts.netCents!, vatCents: amounts.vatCents!, regime: current.vatRegime, mention: amounts.mention, issuedAt: new Date().toISOString(), issuedBy: admin.name,
          ...(kind === 'CREDIT_NOTE' ? { creditOf: existing.find(entry => entry.kind === 'INVOICE')!.number } : {}),
          issuer: { name: current.issuerName, address: current.issuerAddress, siren: current.issuerSiren } };
        transaction.set(counterRef, { last: sequence, updatedAt: item.issuedAt });
        transaction.create(db.collection('invoices').doc(number), item);
        return item;
      });
      byBooking.set(booking.id, [...existing, record]);
      issued += 1;
    }
    const audit = db.collection('admin_audit').doc();
    await audit.set({ id: audit.id, actorId: admin.uid, actorName: admin.name, action: 'INVOICES_ISSUED', category: 'FINANCE', targetType: 'INVOICE', targetId: 'batch', summary: `${issued} facture(s) ou avoir(s) émis`, createdAt: new Date().toISOString() });
    return { issued };
  }

  /** Printable document (the browser saves it as PDF). A preview is clearly marked and carries no number. */
  function documentHtml(item: Omit<InvoiceRecord, 'number' | 'sequence' | 'issuedBy'> & { number: string | null }, preview: boolean) {
    const escape = (value: string) => value.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
    const money = (value: number | null) => value === null ? '—' : formatEuros(value / 100);
    const title = item.kind === 'INVOICE' ? 'Facture' : 'Avoir';
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escape(preview ? `Aperçu — ${title}` : `${title} ${item.number}`)}</title>
<style>body{font-family:Arial,sans-serif;color:#0B245B;max-width:720px;margin:40px auto;padding:0 24px}h1{font-size:24px}table{width:100%;border-collapse:collapse;margin-top:24px}td,th{border-bottom:1px solid #e5e7eb;padding:10px;text-align:left}td:last-child,th:last-child{text-align:right}.preview{background:#fef3c7;color:#92400e;padding:12px;border-radius:8px;font-weight:bold}.muted{color:#6b7280;font-size:13px}</style></head><body>
${preview ? '<p class="preview">APERÇU — document sans valeur de facture tant que le régime de TVA n’est pas confirmé.</p>' : ''}
<h1>${title} ${escape(item.number || '(sans numéro)')}</h1>
<p class="muted">${item.issuer.name ? `${escape(item.issuer.name)} · ${escape(item.issuer.address)} · SIREN ${escape(item.issuer.siren)}` : 'Émetteur à compléter (raison sociale, adresse, SIREN)'}</p>
<p>Date : ${new Date(item.issuedAt).toLocaleDateString('fr-FR')}<br>Client : ${escape(item.tenantName)}${item.creditOf ? `<br>Avoir sur la facture ${escape(item.creditOf)}` : ''}</p>
<table><thead><tr><th>Désignation</th><th>Montant</th></tr></thead><tbody>
<tr><td>Frais de service Haven — ${escape(item.listingTitle)}<br><span class="muted">${escape(item.stayLine)}</span></td><td>${money(item.totalCents)}</td></tr>
</tbody></table>
<table><tbody><tr><td>Total hors taxes</td><td>${money(item.netCents)}</td></tr><tr><td>TVA</td><td>${money(item.vatCents)}</td></tr><tr><th>Total</th><th>${money(item.totalCents)}</th></tr></tbody></table>
<p class="muted">${escape(item.mention)}</p>
<p class="muted">L’hébergement et le ménage sont encaissés pour le compte du propriétaire et ne figurent pas sur cette facture.</p>
</body></html>`;
  }

  async function documentFor(number: string) {
    if (!/^(HAV|AV)-\d{4}-\d{6}$/.test(number)) throw new InvoicingError('Numéro invalide.', 422);
    const item = (await db.collection('invoices').doc(number).get()).data() as InvoiceRecord | undefined;
    if (!item) throw new InvoicingError('Document introuvable.', 404);
    return documentHtml(item, false);
  }

  /** What the invoice of a stay would look like today, without a number and without consuming one. */
  async function preview(bookingId: string) {
    if (!/^[a-zA-Z0-9_-]{1,160}$/.test(bookingId)) throw new InvoicingError('Réservation invalide.', 422);
    const [snap, settlement, current] = await Promise.all([db.collection('bookings').doc(bookingId).get(), db.collection('owner_settlements').doc(bookingId).get(), settings()]);
    if (!snap.exists) throw new InvoicingError('Réservation introuvable.', 404);
    const booking = { ...snap.data(), id: bookingId } as Booking;
    const tenant = (await db.collection('users').doc(booking.tenantId).get()).data();
    const fee = stayMoney(booking, settlement.data() as SettlementLike | undefined).feeCents;
    const amounts = invoiceAmounts(fee, current.vatRegime);
    return documentHtml({ number: null, kind: 'INVOICE', year: 0, bookingId, tenantId: booking.tenantId, tenantName: `${tenant?.firstName || ''} ${tenant?.lastName || ''}`.trim() || 'Client',
      listingTitle: booking.listingTitle || 'Logement', stayLine: `${booking.roomName || 'Chambre'} · du ${booking.startDate} au ${booking.endDate}`,
      totalCents: fee, netCents: amounts.netCents, vatCents: amounts.vatCents, regime: current.vatRegime, mention: amounts.mention, issuedAt: new Date().toISOString(),
      issuer: { name: current.issuerName, address: current.issuerAddress, siren: current.issuerSiren } } as never, true);
  }

  return { settings, saveSettings, reconcile, lastReconciliation, disputes, invoices, issueDue, documentFor, preview };
}
