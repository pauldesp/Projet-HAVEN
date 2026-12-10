import { bookingReference } from '../services/bookingReference';
import { askConfirm, askText } from './HavenDialogs';
import { ExportButton, Pager, ResultCount, useKeptState, usePages } from './AdminListKit';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, ExternalLink, Loader2, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Booking, DamageClaim, Listing, OwnerPayout, Payment, User } from '../types';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros, ownerShare } from '../services/money';
import { installmentDateLabel, installmentState } from '../services/recurringInstallments';
import { goodwillLimits, havenRefundedCents } from '../services/adminFinances';
import { localDateKey } from '../services/stay';
import { AdminDamageClaims } from './AdminDamageClaims';
import { AdminCollectiveDamage } from './AdminCollectiveDamage';
import { AdminInvoices, AdminLedger, AdminReconciliation } from './AdminFinanceControl';
import { AdminDac7 } from './AdminCompliance';
import { AdminPeriodPicker } from './AdminPeriodPicker';
import { ScrollableRow } from './ScrollableRow';
import { openInViewer, htmlTitle } from './AdminViewer';
import {
  TRANSACTION_LABELS, adminSettlementLabel, bookingFinance, buildTransactions, exportHeading, financeActions, financeIndicators, financePeriods,
  fundsLocation, isTestBooking, upcomingMovements, type Dispute, type FinanceAction, type FinanceSettlement, type FinanceTarget, type LastCheck, type Period, type TransactionType,
} from '../services/financeOverview';
import { stripeUrl } from '../services/financeLedger';

/**
 * Finances (refonte du 9 décembre) : four sections — Vue d’ensemble, Transactions, Comptabilité, Fiscalité — over the
 * same data and actions as before (same routes, confirmations and journal). The money of a booking opens in one file.
 */
type Data = { payments: Payment[]; settlements: FinanceSettlement[]; payouts: OwnerPayout[]; taxRequests?: { ownerId: string; deadlineAt: string; remindersSent: number; createdAt?: string }[] };
type Tab = 'OVERVIEW' | 'TRANSACTIONS' | 'ACCOUNTING' | 'TAX';
type Sub = 'LEDGER' | 'CONTROL' | 'INVOICES';

const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const euros = (cents: number) => formatEuros(cents / 100);
const shortDate = (value?: string | null) => value ? new Date(value.length === 10 ? `${value}T12:00:00Z` : value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date à confirmer';
const periodText = (period: Period) => `du ${shortDate(period.from)} au ${shortDate(new Date(Date.parse(`${period.to}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10))}`;
const chip = (active: boolean) => `min-h-10 whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${active ? 'border-haven-navy bg-haven-navy text-white' : 'border-gray-200 bg-white text-haven-ink hover:bg-gray-50'}`;

export function AdminFinances({ bookings, listings, users, canGovern = false, includeTests = false, onOpenBooking, onOpenMember, onOpenStats }: {
  bookings: Booking[]; listings: Listing[]; users: User[]; canGovern?: boolean; includeTests?: boolean;
  onOpenBooking?: (bookingId: string) => void; onOpenMember?: (userId: string) => void; onOpenStats?: () => void;
}) {
  const today = localDateKey(new Date());
  const presets = financePeriods(today);
  const [data, setData] = useState<Data | null>(null);
  const [claims, setClaims] = useState<DamageClaim[] | null>(null);
  const [disputes, setDisputes] = useState<Dispute[] | null | undefined>(undefined);
  const [lastCheck, setLastCheck] = useState<LastCheck>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useKeptState<Tab>('finances-tab', 'OVERVIEW');
  const [sub, setSub] = useKeptState<Sub>('finances-accounting', 'LEDGER');
  const [period, setPeriod] = useState<Period>(presets.MONTH.period);
  const [txPeriod, setTxPeriod] = useState<Period | null>(null);
  const [txType, setTxType] = useState<TransactionType | 'ALL'>('ALL');
  const [txStatus, setTxStatus] = useState<'ALL' | 'PROBLEM' | 'OK'>('ALL');
  const [txListing, setTxListing] = useKeptState('finances-tx-listing', '');
  const [txOwner, setTxOwner] = useState('');
  const [upcomingDays, setUpcomingDays] = useState(30);
  const [fileId, setFileId] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [refunding, setRefunding] = useState<Booking | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [damageRefresh, setDamageRefresh] = useState(0);
  const [postponing, setPostponing] = useState<{ booking: Booking; date: string } | null>(null);

  const load = useCallback(async () => {
    setError('');
    try { setData(await call('/api/admin/finances')); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Finances indisponibles.'); return; }
    // Secondary sources: each one may be unavailable without hiding the rest (and is then said « indisponible »).
    void call('/api/admin/damage-claims').then(result => setClaims(result.claims)).catch(() => setClaims(null));
    void call('/api/admin/finances/disputes').then(result => setDisputes(result.disputes)).catch(() => setDisputes(null));
    void call('/api/admin/finances/last-check').then(result => setLastCheck(result.reconciliation)).catch(() => setLastCheck(null));
  }, []);
  useEffect(() => { void load(); }, [load, damageRefresh]);

  const name = (id?: string) => { if (!id) return '—'; const user = users.find(item => item.id === id); return user ? `${user.firstName} ${user.lastName}` : `Compte ${id.slice(0, 8)}`; };
  const title = (booking: Booking) => booking.listingTitle || listings.find(item => item.id === booking.listingId)?.title || 'Logement';
  const listingName = (id?: string) => listings.find(item => item.id === id)?.title || '';
  const byId = useMemo(() => new Map(bookings.map(booking => [booking.id, booking])), [bookings]);

  const transactions = useMemo(() => data ? buildTransactions({ bookings, payments: data.payments, settlements: data.settlements, payouts: data.payouts, claims: claims || [], disputes: disputes || [] }) : [], [data, bookings, claims, disputes]);
  const shown = transactions.filter(row => (includeTests || !row.isTest) && (txType === 'ALL' || row.type === txType) && (txStatus === 'ALL' || (txStatus === 'PROBLEM') === row.problem)
    && (!txListing || row.listingId === txListing) && (!txOwner || row.ownerId === txOwner) && (!txPeriod || (row.date ? row.date.slice(0, 10) >= txPeriod.from && row.date.slice(0, 10) < txPeriod.to : false)));
  const pages = usePages(shown);

  const act = async (key: string, path: string, body: unknown, success: string, confirm?: { title: string; consequences: string[]; confirmLabel: string; danger?: boolean }) => {
    if (confirm && !await askConfirm(confirm)) return;
    setBusy(key);
    try { await call(path, body); toast.success(success); await load(); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
    finally { setBusy(''); }
  };
  const goTo = (target: FinanceTarget, withPeriod?: Period) => {
    setTab(target.tab);
    if (target.sub) setSub(target.sub);
    if (target.tab === 'TRANSACTIONS') { setTxType(target.type || 'ALL'); setTxStatus(target.status === 'PROBLEM' ? 'PROBLEM' : 'ALL'); setTxPeriod(withPeriod || null); setTxListing(''); setTxOwner(''); }
    if (target.bookingId) setFileId(target.bookingId);
  };

  if (error) return <div className="space-y-3"><p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p><button type="button" onClick={() => void load()} className="text-sm font-semibold underline">Réessayer</button></div>;
  if (!data) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" /> Chargement des finances…</p>;

  const indicators = financeIndicators({ bookings, payments: data.payments, settlements: data.settlements, period, includeTests });
  const actions = financeActions({ bookings, settlements: data.settlements, payouts: data.payouts, claims, disputes: disputes === undefined ? [] : disputes, lastCheck, today, includeTests });
  const upcoming = upcomingMovements({ bookings, settlements: data.settlements, today, days: upcomingDays, includeTests });
  const recent = transactions.filter(row => (includeTests || !row.isTest) && row.date && row.date.slice(0, 10) <= today && ['PAYMENT', 'REFUND', 'PAYOUT'].includes(row.type)).slice(0, 8);
  const limits = refunding ? goodwillLimits(refunding) : null;
  const amountCents = Math.round(Number(amount.replace(',', '.')) * 100);
  const periodLabel = (Object.values(presets).find(item => item.period.from === period.from && item.period.to === period.to)?.label) || 'Période personnalisée';
  const owners = [...new Set(transactions.map(row => row.ownerId).filter(Boolean) as string[])];
  const txListings = [...new Set(transactions.map(row => row.listingId).filter(Boolean) as string[])];

  return <section className="space-y-6">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="text-xl font-bold text-haven-ink">Finances</h2>
        <p className="mt-1 text-sm text-gray-500">Ce qui demande votre intervention, les opérations de chaque réservation, la comptabilité et la fiscalité.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {includeTests && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">Données de test incluses</span>}
        <button type="button" onClick={() => void load()} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-gray-200 px-3 font-semibold text-haven-ink"><RefreshCw size={15} /> Actualiser</button>
      </div>
    </div>

    <ScrollableRow as="nav" ariaLabel="Rubriques financières" label="rubriques" fadeFrom="from-white" className="flex gap-2">
      {([['OVERVIEW', 'Vue d’ensemble'], ['TRANSACTIONS', 'Transactions'], ['ACCOUNTING', 'Comptabilité'], ['TAX', 'Fiscalité']] as [Tab, string][]).map(([id, label]) =>
        <button key={id} type="button" aria-pressed={tab === id} aria-current={tab === id ? 'true' : undefined} onClick={() => setTab(id)} className={`shrink-0 ${chip(tab === id)}`}>{label}{id === 'OVERVIEW' && actions.some(item => item.tone !== 'info') ? <span className="ml-2 inline-flex min-w-5 justify-center rounded-full bg-haven-red px-1.5 text-xs text-white">{actions.filter(item => item.tone !== 'info').length}</span> : null}</button>)}
    </ScrollableRow>

    {tab === 'OVERVIEW' && <div className="space-y-8">
      <section className="space-y-3">
        <h3 className="font-bold text-haven-ink">Actions à traiter</h3>
        {actions.length ? <ul className="space-y-2">{actions.map(item => <ActionRow key={item.id} item={item} onOpen={() => goTo(item.target)} />)}</ul>
          : <p className="rounded-2xl bg-green-50 p-4 text-sm font-semibold text-green-800">Aucune action financière urgente.</p>}
        {disputes === undefined && <p className="text-xs text-gray-400">Contestations bancaires en cours de vérification auprès de Stripe…</p>}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold text-haven-ink">Indicateurs · {periodLabel} <span className="font-normal text-gray-500">({periodText(period)})</span></h3>
          <div className="flex flex-wrap items-center gap-2">
            {Object.values(presets).map(item => <button key={item.label} type="button" onClick={() => setPeriod(item.period)} className={chip(item.period.from === period.from && item.period.to === period.to)}>{item.label}</button>)}
            <AdminPeriodPicker value={period} onChange={setPeriod} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Card label="Paiements encaissés" value={euros(indicators.collected.cents)} detail={`${indicators.collected.count} paiement${indicators.collected.count > 1 ? 's' : ''} · daté du paiement · TTC payé par les locataires (TVA non déterminée)`} onClick={() => goTo({ tab: 'TRANSACTIONS', type: 'PAYMENT' }, period)} />
          <Card label="Remboursements effectués" value={euros(indicators.refunds.cents)} detail={`${indicators.refunds.count} remboursement${indicators.refunds.count > 1 ? 's' : ''} · daté du remboursement${indicators.refunds.pendingCents ? ` · ${euros(indicators.refunds.pendingCents)} encore en cours` : ''}`} onClick={() => goTo({ tab: 'TRANSACTIONS', type: 'REFUND' }, period)} />
          <Card label="Part des propriétaires" value={euros(indicators.owners.cents)} detail={`Séjours payés sur la période · versée ${euros(indicators.owners.doneCents)} · en attente ${euros(indicators.owners.waitingCents)} · bloquée ${euros(indicators.owners.blockedCents)}`} onClick={() => goTo({ tab: 'TRANSACTIONS', type: 'TRANSFER' }, period)} />
          <Card label="Revenus des séjours commencés" value={euros(indicators.revenue.cents)} detail={`Frais de service Haven de ${indicators.revenue.stays} séjour${indicators.revenue.stays > 1 ? 's' : ''} arrivé${indicators.revenue.stays > 1 ? 's' : ''} sur la période (daté de l’arrivée), après frais remboursés. Règle à valider par l’expert-comptable.`} onClick={() => goTo({ tab: 'TRANSACTIONS', type: 'PAYMENT' })} />
          <Card label="Frais Stripe connus" value={euros(indicators.stripeFees.cents)} badge={indicators.stripeFees.unknown ? 'Incomplet' : undefined}
            detail={`${indicators.stripeFees.known} paiement${indicators.stripeFees.known > 1 ? 's' : ''} au frais connu${indicators.stripeFees.unknown ? ` · ${indicators.stripeFees.unknown} frais pas encore connu${indicators.stripeFees.unknown > 1 ? 's' : ''} (non compté${indicators.stripeFees.unknown > 1 ? 's' : ''} comme zéro)` : ''} · daté du paiement`} onClick={() => goTo({ tab: 'ACCOUNTING', sub: 'LEDGER' })} />
          <Card label="Marge directe Haven" value={euros(indicators.margin.cents)} badge={indicators.margin.complete ? undefined : 'Estimée'}
            detail={`Séjours commencés : frais Haven − frais Stripe − gestes commerciaux − compléments de relogement${indicators.margin.complete ? '' : ` · ${indicators.margin.unknownFees} frais Stripe inconnu${indicators.margin.unknownFees > 1 ? 's' : ''}`}. Ce n’est pas un résultat net : les autres charges de l’entreprise n’y sont pas.`} onClick={onOpenStats} />
        </div>
        {onOpenStats && <button type="button" onClick={onOpenStats} className="inline-flex items-center gap-1 text-sm font-semibold text-haven-navy underline">Prévisions et marges détaillées (Statistiques)<ArrowRight size={14} /></button>}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold text-haven-ink">Prochaines échéances <span className="font-normal text-gray-500">(prévisions, pas encore réalisées)</span></h3>
          <div className="flex gap-2">{[7, 30].map(days => <button key={days} type="button" onClick={() => setUpcomingDays(days)} className={chip(upcomingDays === days)}>{days} jours</button>)}</div>
        </div>
        <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
          {upcoming.map(item => { const booking = byId.get(item.bookingId); return <li key={`${item.kind}-${item.bookingId}`}>
            {/* Phone: date and amount on top, then what it is and for whom; wide screens: one line. */}
            <button type="button" onClick={() => setFileId(item.bookingId)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 p-4 text-left text-sm hover:bg-gray-50 md:grid-cols-[7rem_minmax(0,1fr)_auto_6rem] md:items-center">
              <span className="font-semibold text-haven-ink">{item.date ? shortDate(item.date) : 'Date à confirmer'}</span>
              <span className="text-right font-bold text-haven-ink md:order-last">{euros(item.cents)}</span>
              <span className="col-span-2 min-w-0 md:col-span-1"><span className="block font-semibold text-haven-ink">{item.label}</span><span className="block truncate text-xs text-gray-500">{name(item.personId)} · {booking ? `${bookingReference(booking)} · ${title(booking)}` : ''}</span></span>
              <span className="col-span-2 text-xs text-gray-500 md:col-span-1">{item.status}</span>
            </button></li>; })}
          {!upcoming.length && <li className="p-6 text-center text-sm text-gray-500">Rien de prévu sur les {upcomingDays} prochains jours.</li>}
        </ul>
      </section>

      {recent.length > 0 && <section className="space-y-3">
        <h3 className="font-bold text-haven-ink">Opérations récentes <span className="font-normal text-gray-500">(réalisées)</span></h3>
        <TransactionList rows={recent} name={name} listingName={listingName} byId={byId} onOpen={setFileId} />
      </section>}
    </div>}

    {tab === 'TRANSACTIONS' && <div className="space-y-4">
      <ScrollableRow ariaLabel="Type d’opération" label="types" fadeFrom="from-white" className="flex gap-2">
        {(['ALL', 'PAYMENT', 'INSTALLMENT', 'TRANSFER', 'PAYOUT', 'REFUND', 'DEPOSIT', 'DISPUTE'] as const).map(type => <button key={type} type="button" aria-pressed={txType === type} aria-current={txType === type ? 'true' : undefined} onClick={() => setTxType(type)} className={`shrink-0 ${chip(txType === type)}`}>{type === 'ALL' ? 'Toutes' : type === 'TRANSFER' ? 'Versements' : type === 'PAYMENT' ? 'Paiements' : type === 'INSTALLMENT' ? 'Échéances' : type === 'PAYOUT' ? 'Virements bancaires' : type === 'REFUND' ? 'Remboursements' : type === 'DEPOSIT' ? 'Cautions' : 'Contestations'}</button>)}
      </ScrollableRow>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-2">{txPeriod ? <><AdminPeriodPicker value={txPeriod} onChange={setTxPeriod} /><button type="button" onClick={() => setTxPeriod(null)} className="text-sm font-semibold text-gray-500 underline">Toutes les dates</button></>
          : <button type="button" onClick={() => setTxPeriod(presets.MONTH.period)} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Toutes les dates · choisir une période</button>}</div>
        <label className="text-xs font-semibold text-gray-500">Statut<select value={txStatus} onChange={event => setTxStatus(event.target.value as typeof txStatus)} className="mt-1 block h-11 rounded-xl border border-gray-200 px-3 text-sm"><option value="ALL">Tous</option><option value="PROBLEM">À traiter</option><option value="OK">Sans problème</option></select></label>
        <label className="text-xs font-semibold text-gray-500">Logement<select value={txListing} onChange={event => setTxListing(event.target.value)} className="mt-1 block h-11 max-w-[14rem] rounded-xl border border-gray-200 px-3 text-sm"><option value="">Tous</option>{txListings.map(id => <option key={id} value={id}>{listingName(id) || id}</option>)}</select></label>
        <label className="text-xs font-semibold text-gray-500">Propriétaire<select value={txOwner} onChange={event => setTxOwner(event.target.value)} className="mt-1 block h-11 max-w-[14rem] rounded-xl border border-gray-200 px-3 text-sm"><option value="">Tous</option>{owners.map(id => <option key={id} value={id}>{name(id)}</option>)}</select></label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ResultCount shown={shown.length} total={transactions.filter(row => includeTests || !row.isTest).length} noun={['opération', 'opérations']} />
        <ExportButton filename="haven-transactions" what="opérations" heading={exportHeading('Haven · Transactions', txPeriod, includeTests)}
          header={['Date', 'Type', 'Référence', 'Personne', 'Logement', 'Montant (€)', 'Statut', 'Test', 'Lien Stripe']}
          rows={shown.map(row => { const booking = row.bookingId ? byId.get(row.bookingId) : undefined; return [row.date ? row.date.slice(0, 10) : 'à confirmer', TRANSACTION_LABELS[row.type], booking ? bookingReference(booking) : '', name(row.personId), listingName(row.listingId), (row.cents / 100).toFixed(2), row.status, row.isTest ? 'oui' : 'non', row.stripeUrl || '']; })} />
      </div>
      {disputes === null && (txType === 'ALL' || txType === 'DISPUTE') && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Contestations bancaires indisponibles : Stripe n’a pas pu être consulté.</p>}
      <TransactionList rows={pages.visible} name={name} listingName={listingName} byId={byId} onOpen={setFileId} />
      <Pager {...pages} />
      {txType === 'DEPOSIT' && <div className="space-y-4 border-t border-gray-100 pt-4">
        <p className="text-sm text-gray-600">Une demande de retenue n’est pas une somme prélevée : le prélèvement n’a lieu qu’après votre décision, sur la carte gardée par Stripe.</p>
        <AdminCollectiveDamage listings={listings} onDone={() => setDamageRefresh(value => value + 1)} /><AdminDamageClaims key={damageRefresh} name={name} />
      </div>}
    </div>}

    {tab === 'ACCOUNTING' && <div className="space-y-4">
      <div className="flex flex-wrap gap-2">{([['LEDGER', 'Registre des mouvements'], ['CONTROL', 'Rapprochement Stripe'], ['INVOICES', 'Factures et avoirs']] as [Sub, string][]).map(([id, label]) => <button key={id} type="button" onClick={() => setSub(id)} className={chip(sub === id)}>{label}</button>)}</div>
      {(() => {
        const props = { bookings, payments: data.payments, settlements: data.settlements, payouts: data.payouts, includeTests, name, title };
        return sub === 'LEDGER' ? <AdminLedger {...props} /> : sub === 'CONTROL' ? <AdminReconciliation {...props} lastCheck={lastCheck} onChecked={() => void call('/api/admin/finances/last-check').then(result => setLastCheck(result.reconciliation)).catch(() => undefined)} /> : <AdminInvoices {...props} canGovern={canGovern} />;
      })()}
    </div>}

    {tab === 'TAX' && <TaxSection data={data} bookings={bookings} includeTests={includeTests} name={name} onOpenMember={onOpenMember} />}

    {fileId && byId.get(fileId) && <FinanceFile booking={byId.get(fileId)!} data={data} claims={claims || []} disputes={disputes || []} name={name} title={title} busy={busy} today={today}
      onClose={() => setFileId(null)} onOpenBooking={onOpenBooking ? id => { setFileId(null); onOpenBooking(id); } : undefined} onOpenMember={onOpenMember}
      onRefund={booking => { setRefunding(booking); setAmount(''); setReason(''); }} onPostpone={booking => setPostponing({ booking, date: booking.installmentDueDate || '' })} act={act} />}

    {refunding && limits && <div className="fixed inset-0 z-[140] flex items-center justify-center bg-haven-navy/60 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="refund-title" className="haven-dialog-panel w-full max-w-lg space-y-4 rounded-3xl bg-white p-6">
        <h3 id="refund-title" className="text-xl font-bold text-haven-ink">Rembourser sans annuler</h3>
        <p className="text-sm text-gray-600">{title(refunding)} · payé {formatEuros(refunding.totalPrice)} · locataire {name(refunding.tenantId)}</p>
        <p className="rounded-xl bg-gray-50 p-3 text-sm text-gray-700">Jusqu’à <strong>{formatEuros(limits.fromCommissionCents / 100)}</strong>, le remboursement est pris sur la commission Haven et la part du propriétaire reste versée. Au-delà (maximum {formatEuros(limits.maxCents / 100)}), le versement au propriétaire passe en vérification.</p>
        <label className="block text-sm font-semibold text-haven-ink">Montant (€)<input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 font-normal" placeholder="Ex. 20" /></label>
        {amountCents > 0 && <p className={`rounded-xl p-3 text-sm ${amountCents > limits.maxCents ? 'bg-red-50 text-red-700' : 'bg-blue-50 text-blue-900'}`}>{amountCents > limits.maxCents ? `Au-dessus du plafond de ${formatEuros(limits.maxCents / 100)}.`
          : `Simulation : ${formatEuros(Math.min(amountCents, limits.fromCommissionCents) / 100)} pris sur la commission Haven${amountCents > limits.fromCommissionCents ? `, ${formatEuros((amountCents - limits.fromCommissionCents) / 100)} au-delà (versement au propriétaire en vérification)` : ''} ; déjà remboursé par Haven sur ce séjour : ${formatEuros(havenRefundedCents(refunding) / 100)}.`}</p>}
        <label className="block text-sm font-semibold text-haven-ink">Motif (journal d’administration)<textarea value={reason} onChange={event => setReason(event.target.value)} rows={3} maxLength={300} className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal" placeholder="Ex. : geste commercial suite à une panne de chauffage" /></label>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => setRefunding(null)} className="min-h-11 rounded-xl px-4 font-semibold text-gray-600 hover:bg-gray-100">Retour</button>
          <button type="button" disabled={!(amountCents > 0 && amountCents <= limits.maxCents) || reason.trim().length < 3 || busy === 'refund'}
            onClick={() => void act('refund', `/api/admin/bookings/${refunding.id}/refund`, { amountCents, reason }, 'Remboursement enregistré.', { title: `Rembourser ${formatEuros(amountCents / 100)} ?`, confirmLabel: 'Rembourser', danger: true, consequences: [
              `${name(refunding.tenantId)} reçoit ${formatEuros(amountCents / 100)} sur sa carte, en général sous 5 à 10 jours.`,
              'Le séjour reste confirmé : il n’est pas annulé.',
              amountCents <= limits.fromCommissionCents ? 'Le montant est pris sur la commission Haven ; la part du propriétaire reste versée.' : `Au-delà de ${formatEuros(limits.fromCommissionCents / 100)}, le versement au propriétaire passe en vérification.`,
              'Le remboursement et son motif sont inscrits au journal des actions.',
            ] }).then(() => setRefunding(null))}
            className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-haven-red px-4 font-bold text-white disabled:opacity-40">{busy === 'refund' && <Loader2 size={16} className="animate-spin" />}Rembourser {amountCents > 0 ? formatEuros(amountCents / 100) : ''}</button>
        </div>
      </section>
    </div>}

    {postponing && <div className="fixed inset-0 z-[140] flex items-center justify-center bg-haven-navy/60 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="postpone-title" className="haven-dialog-panel w-full max-w-md space-y-4 rounded-3xl bg-white p-6">
        <h3 id="postpone-title" className="text-xl font-bold text-haven-ink">Changer la date de prélèvement</h3>
        <p className="text-sm text-gray-600">{title(postponing.booking)} · arrivée le {shortDate(postponing.booking.startDate)}. Le délai de 5 jours en cas d’échec repart de la nouvelle date.</p>
        <input type="date" min={today} max={postponing.booking.startDate} value={postponing.date} onChange={event => setPostponing({ ...postponing, date: event.target.value })} className="h-11 w-full rounded-xl border border-gray-200 px-3" />
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => setPostponing(null)} className="min-h-11 rounded-xl px-4 font-semibold text-gray-600 hover:bg-gray-100">Retour</button>
          <button type="button" disabled={!postponing.date || busy === 'postpone'} onClick={() => void act('postpone', `/api/admin/installments/${postponing.booking.id}`, { action: 'POSTPONE', dueDate: postponing.date }, 'Échéance modifiée.', { title: 'Changer la date de prélèvement ?', confirmLabel: 'Enregistrer', consequences: [`Le séjour sera prélevé le ${shortDate(postponing.date)} au lieu du ${postponing.booking.installmentDueDate ? installmentDateLabel(postponing.booking.installmentDueDate) : 'jour prévu'}.`, 'Le délai de 5 jours en cas d’échec repart de cette nouvelle date.', 'Le locataire n’est pas prévenu automatiquement de ce changement.'] }).then(() => setPostponing(null))} className="min-h-11 rounded-xl bg-haven-navy px-4 font-bold text-white disabled:opacity-40">Enregistrer</button>
        </div>
      </section>
    </div>}
  </section>;
}

function ActionRow({ item, onOpen }: { item: FinanceAction; onOpen: () => void }) {
  const tone = item.tone === 'urgent' ? 'border-red-200 bg-red-50' : item.tone === 'warning' ? 'border-amber-200 bg-amber-50' : 'border-gray-200 bg-gray-50';
  return <li><button type="button" onClick={onOpen} className={`flex w-full flex-wrap items-center gap-3 rounded-2xl border p-4 text-left text-sm ${tone}`}>
    <AlertTriangle size={16} className={item.tone === 'urgent' ? 'text-haven-red' : item.tone === 'warning' ? 'text-amber-700' : 'text-gray-500'} aria-hidden="true" />
    <span className="min-w-0 flex-1"><span className="block font-semibold text-haven-ink">{item.title}{item.count ? ` · ${item.count}` : ''}</span><span className="block text-xs text-gray-600">{item.detail}</span></span>
    {item.cents !== undefined && <span className="font-bold text-haven-ink">{euros(item.cents)}</span>}
    <ArrowRight size={16} className="text-gray-400" aria-hidden="true" />
  </button></li>;
}

function Card({ label, value, detail, badge, onClick }: { label: string; value: string; detail: string; badge?: string; onClick?: () => void }) {
  return <button type="button" onClick={onClick} disabled={!onClick} className="rounded-2xl border border-gray-200 bg-white p-4 text-left hover:border-haven-navy/40 disabled:cursor-default">
    <span className="flex items-center justify-between gap-2 text-sm text-gray-500">{label}{badge && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">{badge}</span>}</span>
    <span className="mt-1 block text-2xl font-bold text-haven-ink">{value}</span>
    <span className="mt-1 block text-xs leading-relaxed text-gray-500">{detail}</span>
  </button>;
}

function TransactionList({ rows, name, listingName, byId, onOpen }: { rows: ReturnType<typeof buildTransactions>; name: (id?: string) => string; listingName: (id?: string) => string; byId: Map<string, Booking>; onOpen: (bookingId: string) => void }) {
  return <div className="overflow-hidden rounded-2xl border border-gray-100">
    <div className="hidden grid-cols-[7rem_8rem_minmax(0,1.2fr)_minmax(0,1fr)_7rem_minmax(0,1.3fr)] gap-3 border-b border-gray-100 bg-gray-50 px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-gray-500 md:grid">
      <span>Date</span><span>Type</span><span>Réservation · logement</span><span>Personne</span><span className="text-right">Montant</span><span>Statut</span>
    </div>
    <ul className="divide-y divide-gray-100">{rows.map(row => { const booking = row.bookingId ? byId.get(row.bookingId) : undefined; return <li key={row.id}>
      <button type="button" disabled={!booking} onClick={() => booking && onOpen(booking.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-4 py-3 text-left text-sm hover:bg-gray-50 disabled:cursor-default md:grid-cols-[7rem_8rem_minmax(0,1.2fr)_minmax(0,1fr)_7rem_minmax(0,1.3fr)] md:items-center md:gap-y-1">
        <span className="order-1 font-semibold text-haven-ink md:order-2">{TRANSACTION_LABELS[row.type]}{row.isTest ? <span className="ml-1 text-xs font-normal text-amber-700">test</span> : null}</span>
        <span className={`order-2 text-right font-bold md:order-5 ${row.cents < 0 ? 'text-haven-red' : 'text-haven-ink'}`}>{euros(row.cents)}</span>
        <span className="order-3 col-span-2 text-xs text-gray-500 md:order-1 md:col-span-1 md:text-sm">{row.date ? shortDate(row.date) : 'Date à confirmer'}<span className="md:hidden">{booking ? ` · ${bookingReference(booking)}` : ''}</span></span>
        <span className="order-4 col-span-2 min-w-0 truncate text-xs text-gray-700 md:order-3 md:col-span-1 md:text-sm"><span className="hidden md:inline">{booking ? `${bookingReference(booking)} · ` : ''}</span>{listingName(row.listingId)}</span>
        <span className="order-5 col-span-2 truncate text-xs text-gray-600 md:order-4 md:col-span-1 md:text-sm">{name(row.personId)}</span>
        <span className={`order-6 col-span-2 text-xs md:col-span-1 ${row.problem ? 'font-semibold text-haven-red' : 'text-gray-500'}`}>{row.status}{row.stripeUrl ? <a href={row.stripeUrl} target="_blank" rel="noreferrer" onClick={event => event.stopPropagation()} className="ml-2 inline-flex items-center gap-0.5 text-gray-400 underline">Stripe<ExternalLink size={10} /></a> : null}</span>
      </button></li>; })}
      {!rows.length && <li className="p-8 text-center text-sm text-gray-500">Aucune opération ne correspond.</li>}
    </ul>
  </div>;
}

/** Everything about the money of one booking, with the actions that already existed (same routes, confirmations, journal). */
function FinanceFile({ booking, data, claims, disputes, name, title, busy, today, onClose, onOpenBooking, onOpenMember, onRefund, onPostpone, act }: {
  booking: Booking; data: Data; claims: DamageClaim[]; disputes: Dispute[]; name: (id?: string) => string; title: (booking: Booking) => string; busy: string; today: string;
  onClose: () => void; onOpenBooking?: (id: string) => void; onOpenMember?: (id: string) => void; onRefund: (booking: Booking) => void; onPostpone: (booking: Booking) => void;
  act: (key: string, path: string, body: unknown, success: string, confirm?: { title: string; consequences: string[]; confirmLabel: string; danger?: boolean }) => Promise<void>;
}) {
  const file = bookingFinance(booking, { settlements: data.settlements, payments: data.payments, claims, disputes });
  const { settlement, money } = file;
  const test = isTestBooking(booking);
  const state = installmentState(booking);
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); }; document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); }, [onClose]);
  const showInvoice = async () => { try { const html = (await call(`/api/admin/finances/invoices/preview/${booking.id}`)).html; openInViewer({ kind: 'HTML', title: htmlTitle(html), html }); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Aperçu indisponible.'); } };
  const line = (label: string, value: string, note?: string) => <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5 py-1.5 text-sm"><span className="min-w-0 text-gray-600">{label}{note ? <span className="block text-xs text-gray-400">{note}</span> : null}</span><span className="ml-auto max-w-full text-right font-semibold text-haven-ink">{value}</span></div>;
  return <div className="fixed inset-0 z-[130] flex items-stretch justify-end bg-haven-navy/50 backdrop-blur-sm" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <aside role="dialog" aria-modal="true" aria-label="Fiche financière" className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
      <header className="flex items-start justify-between gap-3 border-b border-gray-100 p-5">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-haven-red">Fiche financière · {bookingReference(booking)}{test ? ' · test' : ''}</p>
          <h2 className="mt-0.5 truncate text-xl font-bold text-haven-ink">{title(booking)}{booking.roomName ? ` · ${booking.roomName}` : ''}</h2>
          <p className="text-sm text-gray-500">Du {shortDate(booking.startDate)} au {shortDate(booking.endDate)}{booking.status === 'CANCELLED' ? ' · annulé' : ''}</p>
        </div>
        <button type="button" aria-label="Fermer" onClick={onClose} className="rounded-full bg-gray-100 p-3"><X size={18} /></button>
      </header>
      <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
        <div className="flex flex-wrap gap-2 text-sm">
          {onOpenMember && <button type="button" onClick={() => onOpenMember(booking.tenantId)} className="max-w-full truncate rounded-xl border border-gray-200 px-3 py-2 font-semibold text-haven-ink">Locataire : {name(booking.tenantId)}</button>}
          {onOpenMember && <button type="button" onClick={() => onOpenMember(booking.ownerId)} className="max-w-full truncate rounded-xl border border-gray-200 px-3 py-2 font-semibold text-haven-ink">Propriétaire : {name(booking.ownerId)}</button>}
          {onOpenBooking && <button type="button" onClick={() => onOpenBooking(booking.id)} className="rounded-xl border border-gray-200 px-3 py-2 font-semibold text-haven-ink">Dossier du séjour</button>}
          {stripeUrl(settlement?.paymentIntentId, test) && <a href={stripeUrl(settlement?.paymentIntentId, test)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 font-semibold text-haven-ink">Paiement dans Stripe<ExternalLink size={12} /></a>}
        </div>

        <section className="rounded-2xl border border-gray-100 p-4">
          <h3 className="mb-1 font-bold text-haven-ink">Paiement du locataire</h3>
          {line('Montant du séjour', formatEuros(booking.totalPrice))}
          {booking.paymentStatus === 'PAID' ? line('Payé', euros(money.paidCents), `le ${shortDate(booking.paidAt)}${booking.paymentProvider === 'SIMULATION' ? ' · simulation, aucun argent réel' : ''}`)
            : line('Paiement', state === 'FAILED' ? 'Échec' : state === 'SCHEDULED' || state === 'DUE' ? 'Prévu' : 'Non payé', booking.installmentDueDate ? `échéance le ${installmentDateLabel(booking.installmentDueDate)}${state === 'FAILED' ? ` · ${booking.installmentLastError || 'motif inconnu'}` : ''}` : undefined)}
          {booking.seriesId && line('Série', `séjour ${(booking.seriesIndex ?? 0) + 1} sur ${booking.seriesCount}`)}
        </section>

        <section className="rounded-2xl border border-gray-100 p-4">
          <h3 className="mb-1 font-bold text-haven-ink">Répartition</h3>
          {line('Frais de service Haven', euros(money.feeCents), 'après frais remboursés')}
          {line('Part du propriétaire (hébergement + ménage)', euros(money.ownerCents))}
          {line('Frais Stripe', file.feeState === 'KNOWN' ? euros(money.stripeFeeCents) : file.feeState === 'NONE' ? 'Aucun (pas de paiement Stripe)' : 'En attente (pas encore connu)')}
          {money.goodwillCents > 0 && line('Gestes commerciaux (pris sur Haven)', euros(money.goodwillCents))}
          {money.topUpCents > 0 && line('Complément de relogement versé par Haven', euros(money.topUpCents))}
          {line('Marge directe Haven', file.feeState === 'UNKNOWN' ? `${euros(money.marginCents)} (estimée)` : euros(money.marginCents))}
        </section>

        <section className="rounded-2xl border border-gray-100 p-4">
          <h3 className="mb-1 font-bold text-haven-ink">Versement au propriétaire</h3>
          {settlement ? <>
            {line('Statut', adminSettlementLabel(settlement))}
            {settlement.error && <p className="text-xs text-haven-red">{settlement.error}</p>}
            {file.fundsWhileWaiting && <p className="text-xs text-gray-500">En attendant, l’argent est {file.fundsWhileWaiting}.</p>}
          </> : <p className="text-sm text-gray-500">{booking.paymentProvider === 'SIMULATION' ? 'Simulation : aucun versement réel.' : 'Aucun versement enregistré pour ce séjour.'}</p>}
        </section>

        {(file.refunds.length > 0 || booking.cancellation) && <section className="rounded-2xl border border-gray-100 p-4">
          <h3 className="mb-1 font-bold text-haven-ink">Remboursements</h3>
          {booking.cancellation && line(`Annulation (${booking.cancellation.cancelledBy === 'TENANT' ? 'locataire' : booking.cancellation.cancelledBy === 'OWNER' ? 'propriétaire' : 'Haven'})`, `${formatEuros(booking.cancellation.refundAmount)} (${booking.cancellation.refundPercent} %)`, `le ${shortDate(booking.cancellation.cancelledAt)}`)}
          {file.refunds.map(refund => line(refund.status === 'PENDING' ? 'Remboursement en cours' : 'Remboursement', formatEuros(refund.amount), `le ${shortDate(refund.createdAt)}`))}
        </section>}

        {(file.claims.length > 0 || file.disputes.length > 0) && <section className="rounded-2xl border border-gray-100 p-4">
          <h3 className="mb-1 font-bold text-haven-ink">Caution et contestations</h3>
          {file.claims.map(claim => line('Caution : retenue demandée', euros(claim.requestedCents), claim.status === 'SUBMITTED' ? 'rien n’est encore prélevé' : claim.status))}
          {file.disputes.map(dispute => <div key={dispute.id} className="flex items-center justify-between gap-3 py-1.5 text-sm"><span className="text-gray-600">Contestation bancaire · {dispute.status}{dispute.dueBy ? ` · réponse avant le ${shortDate(dispute.dueBy)}` : ''}</span><a href={dispute.stripeUrl} target="_blank" rel="noreferrer" className="font-semibold text-haven-ink underline">{euros(dispute.amountCents)} · Stripe</a></div>)}
        </section>}

        <section className="space-y-2">
          <h3 className="font-bold text-haven-ink">Actions</h3>
          <div className="flex flex-wrap gap-2">
            {booking.paymentStatus === 'PAID' && booking.status !== 'CANCELLED' && <button type="button" onClick={() => onRefund(booking)} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Rembourser sans annuler</button>}
            {settlement && !['TRANSFERRED', 'PAID_OUT', 'REVERSED', 'PARTIALLY_REVERSED', 'CANCELLED'].includes(settlement.state || '') && (settlement.adminHold
              ? <button type="button" disabled={busy === `hold-${booking.id}`} onClick={() => void act(`hold-${booking.id}`, `/api/admin/settlements/${booking.id}/hold`, { hold: false }, 'Versement débloqué.', { title: 'Débloquer le versement ?', confirmLabel: 'Débloquer', consequences: [`La part du propriétaire (${formatEuros(ownerShare(booking) ?? 0)}) pourra de nouveau lui être versée, au calendrier habituel.`, 'Le déblocage est inscrit au journal des actions.'] })} className="min-h-11 rounded-xl border border-green-200 px-3 text-sm font-semibold text-green-700">Débloquer le versement</button>
              : <button type="button" disabled={busy === `hold-${booking.id}`} onClick={async () => { const motive = await askText({ title: 'Bloquer le versement', consequences: ['Le versement de ce séjour au propriétaire est suspendu jusqu’au déblocage.', 'Le locataire n’est ni débité ni remboursé par ce blocage.', 'Le motif est inscrit au journal des actions.'], label: 'Motif (litige, suspicion de fraude…)', minLength: 3, multiline: true, confirmLabel: 'Bloquer', danger: true }); if (motive) void act(`hold-${booking.id}`, `/api/admin/settlements/${booking.id}/hold`, { hold: true, reason: motive }, 'Versement bloqué.'); }} className="min-h-11 rounded-xl border border-red-100 px-3 text-sm font-semibold text-haven-red">Bloquer le versement</button>)}
            {settlement?.state === 'REVIEW_REQUIRED' && <button type="button" disabled={busy === `retry-${booking.id}`} onClick={() => void act(`retry-${booking.id}`, `/api/admin/settlements/${booking.id}/retry`, {}, 'Transfert relancé.', { title: 'Relancer le transfert ?', confirmLabel: 'Relancer', consequences: [`Haven retente le transfert de ${formatEuros(ownerShare(booking) ?? 0)} vers le compte Stripe du propriétaire.`, 'Un transfert déjà réussi n’est jamais refait : la relance est sans risque de double paiement.'] })} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Relancer le transfert</button>}
            {['SCHEDULED', 'DUE', 'FAILED'].includes(state) && booking.paymentStatus !== 'PAID' && <>
              <button type="button" disabled={busy === `now-${booking.id}`} onClick={() => void act(`now-${booking.id}`, `/api/admin/installments/${booking.id}`, { action: 'RETRY_NOW' }, 'Prélèvement lancé.', { title: 'Prélever maintenant ?', confirmLabel: 'Prélever', consequences: [`La carte enregistrée de ${name(booking.tenantId)} est débitée de ${formatEuros(booking.totalPrice)} tout de suite, sans attendre l’échéance.`, 'En cas d’échec, la relance habituelle s’applique (nouvel essai à 48 h, libération du séjour au bout de 5 jours).', 'Un séjour déjà payé n’est jamais prélevé deux fois.'] })} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Prélever maintenant</button>
              <button type="button" onClick={() => onPostpone(booking)} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Changer l’échéance</button>
            </>}
            {booking.paymentStatus === 'PAID' && <button type="button" onClick={() => void showInvoice()} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Aperçu de la facture</button>}
          </div>
          <p className="text-xs text-gray-400">Chaque action demande une confirmation et s’inscrit au journal. Aujourd’hui : {shortDate(today)}.</p>
        </section>
      </div>
    </aside>
  </div>;
}

/** Fiscalité: DAC7 and the follow-up of owners' tax details (requests, deadlines, payouts held). */
function TaxSection({ data, bookings, includeTests, name, onOpenMember }: { data: Data; bookings: Booking[]; includeTests: boolean; name: (id?: string) => string; onOpenMember?: (id: string) => void }) {
  const held = data.settlements.filter(item => item.state === 'WAITING_TAX_INFO' && (includeTests || !item.isTest));
  const heldByOwner = [...held.reduce((map, item) => {
    const ownerId = bookings.find(booking => booking.id === item.bookingId)?.ownerId || item.ownerId || 'inconnu';
    const entry = map.get(ownerId) || { ownerId, cents: 0, stays: 0, places: new Set<string>() };
    entry.cents += Number(item.amountCents) || 0; entry.stays += 1; entry.places.add(fundsLocation(item)); map.set(ownerId, entry); return map;
  }, new Map<string, { ownerId: string; cents: number; stays: number; places: Set<string> }>()).values()];
  const requests = (data.taxRequests || []).slice().sort((a, b) => a.deadlineAt.localeCompare(b.deadlineAt));
  return <div className="space-y-6">
    <section className="space-y-3">
      <h3 className="font-bold text-haven-ink">Informations fiscales des propriétaires</h3>
      <p className="text-sm text-gray-500">Demandées après la première réservation payée ; deux relances automatiques, puis versements suspendus après 60 jours sans réponse.</p>
      <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
        {requests.map(request => { const late = Date.parse(request.deadlineAt) <= Date.now(); return <li key={request.ownerId} className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <span className="min-w-0 flex-1"><span className="block font-semibold text-haven-ink">{name(request.ownerId)}</span><span className={`block text-xs ${late ? 'font-semibold text-haven-red' : 'text-gray-500'}`}>{late ? 'Délai dépassé : versements suspendus' : `À compléter avant le ${shortDate(request.deadlineAt)}`} · {request.remindersSent} relance{request.remindersSent > 1 ? 's' : ''} envoyée{request.remindersSent > 1 ? 's' : ''}</span></span>
          {onOpenMember && <button type="button" onClick={() => onOpenMember(request.ownerId)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-haven-ink">Fiche du propriétaire</button>}
        </li>; })}
        {!requests.length && <li className="p-6 text-center text-sm text-gray-500">Aucune information fiscale en attente.</li>}
      </ul>
    </section>
    <section className="space-y-3">
      <h3 className="font-bold text-haven-ink">Versements suspendus faute d’informations fiscales</h3>
      {heldByOwner.length ? <ul className="divide-y divide-gray-100 rounded-2xl border border-amber-200 bg-amber-50/50">{heldByOwner.map(item => <li key={item.ownerId} className="flex flex-wrap items-center gap-3 p-4 text-sm">
        <span className="min-w-0 flex-1"><span className="block font-semibold text-haven-ink">{name(item.ownerId)} · {euros(item.cents)} ({item.stays} séjour{item.stays > 1 ? 's' : ''})</span><span className="block text-xs text-gray-600">L’argent est {[...item.places].join(' ; ')}. Il part dès que les informations sont complétées.</span></span>
        {onOpenMember && <button type="button" onClick={() => onOpenMember(item.ownerId)} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-haven-ink">Fiche du propriétaire</button>}
      </li>)}</ul> : <p className="text-sm text-gray-500">Aucun versement suspendu.</p>}
    </section>
    <section className="space-y-3">
      <h3 className="font-bold text-haven-ink">DAC7</h3>
      <p className="rounded-xl bg-blue-50 p-3 text-xs text-blue-900">À valider avec l’expert-comptable : trimestre retenu (aujourd’hui celui du paiement), données à transmettre (IBAN, numéro de TVA) et calendrier de déclaration.</p>
      <AdminDac7 />
    </section>
  </div>;
}
