import { htmlTitle, openInViewer } from './AdminViewer';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, FileText, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import type { Booking, OwnerPayout, Payment } from '../types';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import { localDateKey } from '../services/stay';
import { buildLedger, forecast, stayMoney, type SettlementLike } from '../services/financeLedger';
import { VAT_REGIME_LABELS, canIssue, type VatRegime } from '../services/invoicing';
import type { Gap, InvoiceRecord, InvoicingSettings } from '../services/financeControlServer';
import { ExportButton, Pager, ResultCount, usePages } from './AdminListKit';
import { askConfirm } from './HavenDialogs';

/**
 * Lot 4: the ledger of every money movement, forecasts and margins, reconciliation with Stripe, bank disputes and
 * invoices. Kept in Finances, next to the month summary.
 */
const get = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const euros = (cents: number) => formatEuros(cents / 100);
const day = (value?: string | null) => value ? new Date(value.length === 10 ? `${value}T12:00:00Z` : value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const monthLabel = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
// Generated documents (invoices, statements) open in the back-office viewer, not in a new window.
const openHtml = (html: string) => openInViewer({ kind: 'HTML', title: htmlTitle(html), html });

type Props = { bookings: Booking[]; payments: Payment[]; settlements: SettlementLike[]; payouts: OwnerPayout[]; includeTests: boolean; name: (id?: string) => string; title: (booking: Booking) => string };

export function AdminLedger({ bookings, payments, settlements, payouts, includeTests, name, title }: Props) {
  const [month, setMonth] = useState(() => localDateKey(new Date()).slice(0, 7));
  const [kind, setKind] = useState<'' | 'PAYMENT' | 'REFUND' | 'OWNER_PAYOUT' | 'HAVEN_TOP_UP'>('');
  const byId = useMemo(() => new Map(bookings.map(booking => [booking.id, booking])), [bookings]);
  const entries = useMemo(() => buildLedger({ bookings, payments, settlements, payouts }).filter(entry => (includeTests || !entry.isTest) && (!month || entry.at.slice(0, 7) === month) && (!kind || entry.kind === kind)), [bookings, payments, settlements, payouts, includeTests, month, kind]);
  const pages = usePages(entries);
  const net = entries.reduce((sum, entry) => sum + entry.amountCents, 0);
  const stay = (bookingId?: string) => { const booking = bookingId ? byId.get(bookingId) : undefined; return booking ? `${title(booking)} · ${booking.roomName || 'Chambre'}` : ''; };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold text-haven-ink">Mois<input type="month" value={month} onChange={event => setMonth(event.target.value)} className="mt-1 block h-11 rounded-xl border border-gray-200 px-3 font-normal" /></label>
        <label className="text-sm font-semibold text-haven-ink">Mouvement<select value={kind} onChange={event => setKind(event.target.value as typeof kind)} className="mt-1 block h-11 rounded-xl border border-gray-200 px-3 font-normal"><option value="">Tous</option><option value="PAYMENT">Paiements</option><option value="REFUND">Remboursements</option><option value="OWNER_PAYOUT">Virements aux propriétaires</option><option value="HAVEN_TOP_UP">Compléments Haven</option></select></label>
      </div>
      <ExportButton filename={`registre-${month || 'tout'}`} what="mouvements" heading={[`Haven · Registre des mouvements${kind ? ` (${kind})` : ''}`, month ? `Période : ${monthLabel(month)}` : 'Période : toutes', `Généré le ${new Date().toISOString().slice(0, 16).replace('T', ' ')} (UTC)`, includeTests ? 'Données de test incluses' : 'Données de test exclues']} header={['Date', 'Mouvement', 'Montant (€)', 'Séjour', 'Référence', 'Locataire', 'Propriétaire', 'Identifiant Stripe', 'Lien Stripe', 'Test']}
        rows={entries.map(entry => [entry.at.slice(0, 10), entry.label, (entry.amountCents / 100).toFixed(2), stay(entry.bookingId), entry.bookingId, name(entry.tenantId), name(entry.ownerId), entry.stripeId, entry.stripeUrl, entry.isTest ? 'oui' : 'non'])} />
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <ResultCount shown={entries.length} total={entries.length} noun={['mouvement', 'mouvements']} />
      <p className="text-sm text-gray-600">Solde des mouvements du mois : <strong className="text-haven-ink">{euros(net)}</strong></p>
    </div>
    <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
      {pages.visible.map(entry => <li key={entry.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
        <span className="w-24 shrink-0 text-gray-500">{day(entry.at)}</span>
        <span className="min-w-0 flex-1"><span className="block font-semibold text-haven-ink">{entry.label}{entry.isTest ? ' · test' : ''}</span>
          <span className="block truncate text-xs text-gray-500">{[stay(entry.bookingId), entry.kind === 'OWNER_PAYOUT' ? name(entry.ownerId) : name(entry.tenantId)].filter(Boolean).join(' · ')}</span></span>
        <span className={`shrink-0 font-bold ${entry.amountCents < 0 ? 'text-haven-red' : 'text-green-700'}`}>{entry.amountCents > 0 ? '+' : ''}{euros(entry.amountCents)}</span>
        {entry.stripeUrl ? <a href={entry.stripeUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-gray-200 px-2 text-xs font-semibold text-haven-ink"><ExternalLink size={12} />Stripe</a> : <span className="w-[4.5rem]" />}
      </li>)}
      {!entries.length && <li className="p-8 text-center text-sm text-gray-500">Aucun mouvement ce mois-ci.</li>}
    </ul>
    <Pager {...pages} />
    <p className="text-xs text-gray-500">Paiements des locataires, remboursements, virements aux propriétaires et compléments versés par Haven. Les frais Stripe et la marge de chaque séjour sont dans sa fiche financière (Transactions) et dans Statistiques › Prévisions et marges.</p>
  </div>;
}

export function AdminMargins({ bookings, settlements, includeTests, title }: Props) {
  const today = localDateKey(new Date());
  const byId = useMemo(() => new Map(settlements.map(item => [item.bookingId, item])), [settlements]);
  const visible = useMemo(() => bookings.filter(booking => includeTests || !(booking.paymentIsTest || booking.paymentProvider === 'SIMULATION')), [bookings, includeTests]);
  const months = forecast(visible, today);
  const paid = useMemo(() => visible.filter(booking => booking.paymentStatus === 'PAID').sort((a, b) => b.startDate.localeCompare(a.startDate)), [visible]);
  const pages = usePages(paid);
  const rows = paid.map(booking => ({ booking, money: stayMoney(booking, byId.get(booking.id)) }));
  return <div className="space-y-6">
    <section className="space-y-3">
      <h3 className="font-bold text-haven-ink">Prévisions (déjà réservé, pas encore réalisé)</h3>
      {months.length ? <div className="overflow-x-auto rounded-2xl border border-gray-100"><table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-[11px] uppercase tracking-wide text-gray-500"><tr><th className="p-3">Mois</th><th className="p-3">À encaisser</th><th className="p-3">Frais Haven à reconnaître</th></tr></thead>
        <tbody className="divide-y divide-gray-100">{months.map(item => <tr key={item.month}><td className="p-3 font-semibold capitalize text-haven-ink">{monthLabel(item.month)}</td>
          <td className="p-3">{item.toCollectCents ? `${euros(item.toCollectCents)} (${item.stays} séjour${item.stays > 1 ? 's' : ''})` : '—'}</td><td className="p-3">{item.feeToRecogniseCents ? euros(item.feeToRecogniseCents) : '—'}</td></tr>)}</tbody>
      </table></div> : <p className="text-sm text-gray-500">Rien de réservé à venir.</p>}
      <p className="text-xs text-gray-500">« À encaisser » : séjours de série pas encore prélevés et séjours proposés par Haven pas encore payés, au mois de leur échéance. « Frais à reconnaître » : frais Haven des séjours réservés, au mois de l’arrivée. Ces montants ne sont pas comptés dans le réalisé.</p>
    </section>
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold text-haven-ink">Marge par séjour</h3>
        <ExportButton filename="marges" what="séjours" header={['Référence', 'Logement', 'Arrivée', 'Payé (€)', 'Remboursé (€)', 'Part propriétaire (€)', 'Frais Haven (€)', 'Frais Stripe (€)', 'Gestes (€)', 'Complément relogement (€)', 'Marge (€)']}
          rows={rows.map(({ booking, money }) => [booking.id, title(booking), booking.startDate, (money.paidCents / 100).toFixed(2), (money.refundedCents / 100).toFixed(2), (money.ownerCents / 100).toFixed(2), (money.feeCents / 100).toFixed(2), (money.stripeFeeCents / 100).toFixed(2), (money.goodwillCents / 100).toFixed(2), (money.topUpCents / 100).toFixed(2), (money.marginCents / 100).toFixed(2)])} />
      </div>
      <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
        {pages.visible.map(booking => { const money = stayMoney(booking, byId.get(booking.id)); return <li key={booking.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <span className="min-w-0 flex-1"><span className="block font-semibold text-haven-ink">{title(booking)} · {booking.roomName}</span><span className="block text-xs text-gray-500">Arrivée {day(booking.startDate)} · payé {euros(money.paidCents)}{money.refundedCents ? ` · remboursé ${euros(money.refundedCents)}` : ''}</span></span>
          <span className="text-xs text-gray-500">Frais {euros(money.feeCents)} − Stripe {euros(money.stripeFeeCents)}{money.goodwillCents ? ` − gestes ${euros(money.goodwillCents)}` : ''}{money.topUpCents ? ` − complément ${euros(money.topUpCents)}` : ''}</span>
          <span className={`w-24 shrink-0 text-right font-bold ${money.marginCents < 0 ? 'text-haven-red' : 'text-haven-ink'}`}>{euros(money.marginCents)}</span>
        </li>; })}
        {!paid.length && <li className="p-8 text-center text-sm text-gray-500">Aucun séjour payé.</li>}
      </ul>
      <Pager {...pages} />
      <p className="text-xs text-gray-500">Marge = frais Haven (après les frais remboursés) − frais Stripe − gestes commerciaux − compléments de relogement. Le chiffre d’affaires Haven est reconnu à l’arrivée du locataire.</p>
    </section>
  </div>;
}

type Reconciliation = { month: string; mode: string; checkedAt: string; payments: { stripe: number; ok: number }; refunds: { stripe: number; ok: number }; gaps: Gap[] };
type Dispute = { id: string; amountCents: number; status: string; reason: string; createdAt: string; dueBy: string | null; bookingId: string | null; stripeUrl: string };
const DISPUTE_STATUS: Record<string, string> = { warning_needs_response: 'Alerte, réponse attendue', warning_under_review: 'Alerte en examen', warning_closed: 'Alerte close', needs_response: 'Réponse attendue', under_review: 'En examen par la banque', won: 'Gagnée', lost: 'Perdue' };

export function AdminReconciliation({ bookings, title, lastCheck, onChecked }: Props & { lastCheck?: { checkedAt?: string; failedAt?: string; ok?: boolean; month?: string } | null; onChecked?: () => void }) {
  const [month, setMonth] = useState(() => localDateKey(new Date()).slice(0, 7));
  const [result, setResult] = useState<Reconciliation | null>(null);
  const [disputes, setDisputes] = useState<Dispute[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const byId = useMemo(() => new Map(bookings.map(booking => [booking.id, booking])), [bookings]);
  const run = useCallback(async () => {
    setBusy(true); setError('');
    // Contestations are followed in Transactions; this section only compares with Stripe, when asked.
    try { setResult(await get(`/api/admin/finances/reconciliation?month=${month}`)); setDisputes(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Rapprochement impossible.'); }
    finally { setBusy(false); onChecked?.(); }
  }, [month, onChecked]);
  const stay = (id?: string | null) => { const booking = id ? byId.get(id) : undefined; return booking ? `${title(booking)} · ${day(booking.startDate)}` : id ? `Réservation ${id.slice(0, 10)}…` : ''; };
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-sm font-semibold text-haven-ink">Mois<input type="month" value={month} onChange={event => setMonth(event.target.value)} className="mt-1 block h-11 rounded-xl border border-gray-200 px-3 font-normal" /></label>
      <button type="button" disabled={busy} onClick={() => void run()} className="flex min-h-11 items-center gap-1.5 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">{busy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}Lancer le contrôle</button>
    </div>
    <p className="text-sm text-gray-600">{lastCheck?.checkedAt || lastCheck?.failedAt
      ? (lastCheck.ok === false ? `Dernier contrôle en échec le ${day(lastCheck.failedAt)}.` : `Dernier contrôle effectué le ${day(lastCheck.checkedAt)} (mois ${lastCheck.month ? monthLabel(lastCheck.month) : '—'}).`)
      : 'Aucun contrôle enregistré : lancez-le pour comparer Haven et Stripe.'}</p>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {result && <section className="space-y-3">
      <h3 className="font-bold text-haven-ink">Rapprochement avec Stripe · {monthLabel(result.month)}{result.mode === 'TEST' ? ' (mode test)' : ''}</h3>
      <p className={`rounded-xl p-3 text-sm ${result.gaps.length ? 'bg-amber-50 text-amber-900' : 'bg-green-50 text-green-800'}`}>
        {result.payments.ok} paiement{result.payments.ok > 1 ? 's' : ''} et {result.refunds.ok} remboursement{result.refunds.ok > 1 ? 's' : ''} concordent. {result.gaps.length ? `${result.gaps.length} écart${result.gaps.length > 1 ? 's' : ''} à examiner.` : 'Aucun écart.'}
      </p>
      {result.gaps.length > 0 && <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">{result.gaps.map((gap, index) => <li key={index} className="flex flex-wrap items-center gap-3 p-4 text-sm">
        <span className="min-w-0 flex-1"><span className="block font-semibold text-haven-ink">{gap.label}</span><span className="block text-xs text-gray-500">{stay(gap.bookingId)}{gap.havenCents !== undefined ? ` · Haven ${euros(gap.havenCents)}` : ''}{gap.stripeCents !== undefined ? ` · Stripe ${euros(gap.stripeCents)}` : ''}</span></span>
        {gap.stripeUrl && <a href={gap.stripeUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-gray-200 px-2 text-xs font-semibold text-haven-ink"><ExternalLink size={12} />Stripe</a>}
      </li>)}</ul>}
      <p className="text-xs text-gray-500">Chaque paiement réussi chez Stripe est comparé au séjour payé chez Haven (même montant), et chaque remboursement Stripe doit être connu de Haven. Stripe est seulement consulté.</p>
    </section>}
    {disputes && <section className="space-y-3">
      <h3 className="font-bold text-haven-ink">Contestations bancaires</h3>
      {disputes.length ? <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">{disputes.map(item => {
        const open = ['needs_response', 'warning_needs_response'].includes(item.status);
        return <li key={item.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <span className="min-w-0 flex-1"><span className="block font-semibold text-haven-ink">{euros(item.amountCents)} · {DISPUTE_STATUS[item.status] || item.status}</span>
            <span className="block text-xs text-gray-500">Ouverte le {day(item.createdAt)} · motif : {item.reason}{item.bookingId ? ` · ${stay(item.bookingId)}` : ''}</span>
            {open && item.dueBy && <span className="block text-xs font-semibold text-haven-red">Répondre avant le {day(item.dueBy)}</span>}</span>
          <a href={item.stripeUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-gray-200 px-2 text-xs font-semibold text-haven-ink"><ExternalLink size={12} />Répondre dans Stripe</a>
        </li>; })}</ul> : <p className="text-sm text-gray-500">Aucune contestation.</p>}
      <p className="text-xs text-gray-500">Une contestation bloque automatiquement le versement au propriétaire du séjour concerné. La réponse (justificatifs) se fait dans Stripe avant la date indiquée.</p>
    </section>}
  </div>;
}

export function AdminInvoices({ bookings, title, canGovern }: Props & { canGovern: boolean }) {
  const [data, setData] = useState<{ settings: InvoicingSettings; invoices: InvoiceRecord[] } | null>(null);
  const [form, setForm] = useState<InvoicingSettings | null>(null);
  const [busy, setBusy] = useState('');
  const [previewId, setPreviewId] = useState('');
  const load = useCallback(async () => { try { const result = await get('/api/admin/finances/invoicing'); setData(result); setForm(result.settings); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Factures indisponibles.'); } }, []);
  useEffect(() => { void load(); }, [load]);
  const pages = usePages(data?.invoices || []);
  const paid = useMemo(() => bookings.filter(booking => booking.paymentStatus === 'PAID').sort((a, b) => b.startDate.localeCompare(a.startDate)).slice(0, 50), [bookings]);
  if (!data || !form) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" />Chargement…</p>;
  const ready = canIssue(data.settings.vatRegime) && data.settings.issuerName && data.settings.issuerAddress && data.settings.issuerSiren;
  const save = async () => {
    if (form.vatRegime !== data.settings.vatRegime && !await askConfirm({ title: 'Changer le régime de TVA ?', confirmLabel: 'Enregistrer', danger: true, consequences: [
      `Nouveau régime : ${VAT_REGIME_LABELS[form.vatRegime]}.`,
      form.vatRegime === 'UNSET' ? 'Plus aucune facture ne pourra être émise.' : 'Les factures émises ensuite porteront ce régime ; une facture déjà émise n’est jamais modifiée.',
      'À faire seulement après validation par votre expert-comptable. Le changement est inscrit au journal.'] })) return;
    setBusy('save');
    try { await get('/api/admin/finances/invoicing/settings', form); toast.success('Réglages enregistrés.'); await load(); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); }
    finally { setBusy(''); }
  };
  const issue = async () => {
    if (!await askConfirm({ title: 'Émettre les factures dues ?', confirmLabel: 'Émettre', consequences: ['Une facture des frais Haven pour chaque séjour payé (hors tests) dont l’arrivée est passée, et un avoir pour chaque frais remboursé depuis.', 'Les numéros se suivent sans trou ; un document émis ne peut plus être modifié ni supprimé.'] })) return;
    setBusy('issue');
    try { const result = await get('/api/admin/finances/invoices/issue', {}); toast.success(`${result.issued} document${result.issued > 1 ? 's' : ''} émis.`); await load(); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Émission impossible.'); }
    finally { setBusy(''); }
  };
  const show = async (path: string) => { try { openHtml((await get(path)).html); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Document indisponible.'); } };
  const field = 'mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 font-normal disabled:bg-gray-50';
  return <div className="space-y-6">
    {!canIssue(data.settings.vatRegime) && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900"><strong>Régime de TVA à confirmer avec le comptable.</strong> Tant qu’il n’est pas choisi, aucune facture ni aucun avoir n’est émis et aucun numéro n’est utilisé. Les aperçus restent disponibles.</p>}
    <section className="space-y-3 rounded-2xl border border-gray-100 p-4">
      <h3 className="font-bold text-haven-ink">Réglages de facturation</h3>
      <label className="block text-sm font-semibold text-haven-ink">Régime de TVA
        <select disabled={!canGovern} value={form.vatRegime} onChange={event => setForm({ ...form, vatRegime: event.target.value as VatRegime })} className={field}>
          {(Object.keys(VAT_REGIME_LABELS) as VatRegime[]).map(key => <option key={key} value={key}>{VAT_REGIME_LABELS[key]}</option>)}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-haven-ink">Raison sociale<input disabled={!canGovern} value={form.issuerName} onChange={event => setForm({ ...form, issuerName: event.target.value })} className={field} /></label>
        <label className="block text-sm font-semibold text-haven-ink">SIREN<input disabled={!canGovern} inputMode="numeric" value={form.issuerSiren} onChange={event => setForm({ ...form, issuerSiren: event.target.value })} className={field} /></label>
      </div>
      <label className="block text-sm font-semibold text-haven-ink">Adresse<input disabled={!canGovern} value={form.issuerAddress} onChange={event => setForm({ ...form, issuerAddress: event.target.value })} className={field} /></label>
      {canGovern ? <button type="button" disabled={busy === 'save'} onClick={() => void save()} className="flex min-h-11 items-center gap-2 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-40">{busy === 'save' && <Loader2 size={16} className="animate-spin" />}Enregistrer</button>
        : <p className="text-xs text-gray-500">Seul un administrateur Principal peut modifier ces réglages.</p>}
      {data.settings.updatedAt && <p className="text-xs text-gray-500">Modifié le {day(data.settings.updatedAt)} par {data.settings.updatedBy}.</p>}
    </section>
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold text-haven-ink">Factures et avoirs</h3>
        <div className="flex flex-wrap gap-2">
          <ExportButton filename="factures" what="documents" header={['Numéro', 'Type', 'Date', 'Client', 'Séjour', 'Référence', 'HT (€)', 'TVA (€)', 'TTC (€)', 'Avoir sur']}
            rows={(data.invoices || []).map(item => [item.number, item.kind === 'INVOICE' ? 'Facture' : 'Avoir', item.issuedAt.slice(0, 10), item.tenantName, `${item.listingTitle} · ${item.stayLine}`, item.bookingId, (item.netCents / 100).toFixed(2), (item.vatCents / 100).toFixed(2), (item.totalCents / 100).toFixed(2), item.creditOf || ''])} />
          <button type="button" disabled={!ready || busy === 'issue'} onClick={() => void issue()} title={ready ? '' : 'Régime de TVA et identité de Haven à renseigner d’abord'} className="flex min-h-11 items-center gap-2 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-40">{busy === 'issue' && <Loader2 size={16} className="animate-spin" />}Émettre les factures dues</button>
        </div>
      </div>
      <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
        {pages.visible.map(item => <li key={item.number} className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <span className="min-w-0 flex-1"><span className="block font-semibold text-haven-ink">{item.number} · {item.kind === 'INVOICE' ? 'Facture' : `Avoir sur ${item.creditOf}`}</span><span className="block text-xs text-gray-500">{day(item.issuedAt)} · {item.tenantName} · {item.listingTitle}</span></span>
          <span className="font-semibold text-haven-ink">{euros(item.totalCents)}</span>
          <button type="button" onClick={() => void show(`/api/admin/finances/invoices/${item.number}`)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-gray-200 px-2 text-xs font-semibold text-haven-ink"><FileText size={12} />Ouvrir</button>
        </li>)}
        {!data.invoices.length && <li className="p-6 text-center text-sm text-gray-500">Aucune facture émise.</li>}
      </ul>
      <Pager {...pages} />
    </section>
    <section className="space-y-2 rounded-2xl border border-gray-100 p-4">
      <h3 className="font-bold text-haven-ink">Aperçu d’une facture</h3>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select value={previewId} onChange={event => setPreviewId(event.target.value)} className="h-11 flex-1 rounded-xl border border-gray-200 px-3 text-sm">
          <option value="">Choisir un séjour payé…</option>
          {paid.map(booking => <option key={booking.id} value={booking.id}>{title(booking)} · {day(booking.startDate)}</option>)}
        </select>
        <button type="button" disabled={!previewId} onClick={() => void show(`/api/admin/finances/invoices/preview/${previewId}`)} className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-haven-ink disabled:opacity-40">Voir l’aperçu</button>
      </div>
      <p className="text-xs text-gray-500">Un aperçu ne porte aucun numéro et n’en consomme aucun.</p>
    </section>
  </div>;
}

/** Statistiques › Prévisions et marges: the same view as before, with the finance data it needs. */
export function AdminMarginsPage({ bookings, listings, users, includeTests }: { bookings: Booking[]; listings: { id: string; title: string }[]; users: { id: string; firstName: string; lastName: string }[]; includeTests: boolean }) {
  const [data, setData] = useState<{ payments: Payment[]; settlements: SettlementLike[]; payouts: OwnerPayout[] } | null>(null);
  useEffect(() => { void get('/api/admin/finances').then(setData).catch(cause => toast.error(cause instanceof Error ? cause.message : 'Données indisponibles.')); }, []);
  if (!data) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" />Chargement…</p>;
  const name = (id?: string) => { const user = users.find(item => item.id === id); return user ? `${user.firstName} ${user.lastName}` : 'Inconnu'; };
  const title = (booking: Booking) => booking.listingTitle || listings.find(item => item.id === booking.listingId)?.title || 'Logement';
  return <section className="space-y-4 rounded-3xl border border-gray-100 bg-white p-4 sm:p-6"><h2 className="text-xl font-bold text-haven-ink">Prévisions et marges</h2>
    <AdminMargins bookings={bookings} payments={data.payments} settlements={(data.settlements as SettlementLike[]).map(item => ({ ...item, bookingId: item.bookingId }))} payouts={data.payouts} includeTests={includeTests} name={name} title={title} /></section>;
}
