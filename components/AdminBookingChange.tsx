import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Booking, Listing, User } from '../types';
import { apiService } from '../services/api';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import { countNights, localDateKey } from '../services/stay';
import { CHANGE_LABELS, noShowAllowedAt, type ChangeKind } from '../services/bookingChanges';
import { installmentDateLabel, installmentState } from '../services/recurringInstallments';
import type { ChangePreview, StayView } from '../services/bookingChangesServer';

/**
 * Lot 3: one window for every change of a stay, one question per screen: what to do, the details, then the
 * simulation (nothing is written) and the confirmation. The server checks everything again when applying.
 */
const day = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const post = async (path: string, body: unknown) => {
  const response = await authenticatedFetch(path, { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};

type Option = { kind: ChangeKind; label: string; detail: string };

/** What Haven may do with this stay today; the server has the final word. */
export function changeOptions(booking: Booking, now = Date.now()): Option[] {
  const today = localDateKey(new Date(now));
  const paid = booking.paymentStatus === 'PAID' && booking.status === 'CONFIRMED';
  const scheduled = booking.status === 'PENDING' && Boolean(booking.seriesScheduled);
  const options: Option[] = [];
  if ((paid || scheduled) && booking.startDate > today && !booking.checkInReportId) options.push({ kind: 'MOVE', label: 'Déplacer', detail: 'Autres dates ou autre chambre, même nombre de nuits, même prix.' });
  if ((paid || scheduled) && booking.endDate > today) options.push({ kind: 'SHORTEN', label: 'Raccourcir', detail: 'Nuits retirées remboursées selon les conditions d’annulation.' });
  if ((paid || scheduled) && booking.endDate >= today) options.push({ kind: 'EXTEND', label: 'Prolonger', detail: 'Nuits ajoutées au prix actuel, payées par le locataire.' });
  if (paid && booking.endDate > today) options.push({ kind: 'RELOCATE', label: 'Reloger', detail: 'Problème du logement : Haven paie le surcoût éventuel.' });
  if (paid && !booking.checkInReportId && !booking.noShow && now >= noShowAllowedAt(booking)) options.push({ kind: 'NO_SHOW', label: 'Déclarer une non-présentation', detail: 'Pas de remboursement, part du propriétaire versée.' });
  return options;
}

function Stay({ stay, tone }: { stay: StayView; tone?: 'new' | 'cancelled' }) {
  return <div className={`rounded-xl border p-3 text-sm ${tone === 'cancelled' ? 'border-red-100 bg-red-50/50 text-gray-500 line-through' : tone === 'new' ? 'border-blue-100 bg-blue-50/60' : 'border-gray-100 bg-gray-50'}`}>
    <p className="font-semibold text-haven-ink">{stay.listingTitle} · {stay.roomName}</p>
    <p className="text-gray-600">Du {day(stay.startDate)} au {day(stay.endDate)} · {stay.nights} nuit{stay.nights > 1 ? 's' : ''} · {formatEuros(stay.totalPrice)}{stay.status === 'APPROVED' ? ' · à régler par le locataire' : stay.status === 'NO_SHOW' ? ' · non-présentation' : ''}</p>
  </div>;
}

export function AdminBookingChange({ booking, listings, users, onClose }: { booking?: Booking; listings: Listing[]; users: User[]; onClose: () => void }) {
  const options = useMemo(() => booking ? changeOptions(booking) : [], [booking]);
  const [kind, setKind] = useState<ChangeKind | null>(booking ? null : 'CREATE');
  const [step, setStep] = useState<'CHOOSE' | 'FORM' | 'PREVIEW'>(booking ? 'CHOOSE' : 'FORM');
  const [fields, setFields] = useState({
    startDate: booking?.startDate || '', endDate: booking?.endDate || '', roomId: booking?.roomId || '', listingId: booking ? '' : '', fromDate: '',
    tenantId: '', memberSearch: '', exceptional: false, exceptionalNightly: '', release: false, reason: '',
  });
  const [preview, setPreview] = useState<ChangePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<typeof fields>) => { setFields(current => ({ ...current, ...patch })); setError(''); };
  const listing = listings.find(item => item.id === (fields.listingId || booking?.listingId));
  const onlineListings = useMemo(() => listings.filter(item => item.status === 'APPROVED').sort((a, b) => a.title.localeCompare(b.title, 'fr')), [listings]);
  const members = useMemo(() => {
    const query = fields.memberSearch.trim().toLocaleLowerCase('fr');
    if (query.length < 2) return [];
    return users.filter(user => `${user.firstName} ${user.lastName} ${user.email}`.toLocaleLowerCase('fr').includes(query)).slice(0, 6);
  }, [users, fields.memberSearch]);
  const tenant = users.find(user => user.id === fields.tenantId);

  const body = () => ({
    kind, bookingId: booking?.id, reason: fields.reason,
    ...(kind === 'MOVE' ? { startDate: fields.startDate, endDate: fields.endDate, roomId: fields.roomId } : {}),
    ...(kind === 'SHORTEN' ? { startDate: fields.startDate, endDate: fields.endDate } : {}),
    ...(kind === 'EXTEND' ? { endDate: fields.endDate, exceptionalNightly: fields.exceptional ? fields.exceptionalNightly : null } : {}),
    ...(kind === 'CREATE' ? { tenantId: fields.tenantId, listingId: fields.listingId, roomId: fields.roomId, startDate: fields.startDate, endDate: fields.endDate, exceptionalNightly: fields.exceptional ? fields.exceptionalNightly : null } : {}),
    ...(kind === 'RELOCATE' ? { fromDate: fields.fromDate, listingId: fields.listingId, roomId: fields.roomId } : {}),
    ...(kind === 'NO_SHOW' ? { release: fields.release } : {}),
  });
  const simulate = async () => {
    setBusy(true); setError('');
    try { setPreview(await post('/api/admin/booking-changes/simulate', body())); setStep('PREVIEW'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Simulation impossible.'); }
    finally { setBusy(false); }
  };
  const confirm = async () => {
    setBusy(true); setError('');
    try {
      if (kind === 'MOVE') {
        await post(`/api/admin/bookings/${booking!.id}/move`, { startDate: fields.startDate, endDate: fields.endDate, roomId: fields.roomId, reason: fields.reason });
        toast.success('Séjour déplacé.');
      } else {
        const result = await post('/api/admin/booking-changes/apply', body());
        // Relocation before arrival: the first stay is cancelled by Haven through the usual cancellation (full refund).
        if (result.cancelOriginal && booking) await apiService.bookings.cancel(booking.id, `Relogement par Haven : ${fields.reason.trim()}`);
        toast.success(kind === 'CREATE' || kind === 'EXTEND' || kind === 'RELOCATE' ? 'C’est fait. Le locataire a reçu le lien de paiement (24 h pour régler).' : 'C’est fait. Le locataire et le propriétaire sont prévenus par e-mail.');
      }
      onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Action impossible.'); }
    finally { setBusy(false); }
  };

  const label = 'block text-sm font-semibold text-haven-ink';
  const input = 'mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 font-normal';
  const nights = fields.startDate && fields.endDate ? countNights(fields.startDate, fields.endDate) : 0;
  const ready = fields.reason.trim().length >= 3 && (
    kind === 'MOVE' ? Boolean(fields.startDate && fields.endDate && fields.roomId)
    : kind === 'SHORTEN' ? Boolean(fields.startDate && fields.endDate) && (fields.startDate !== booking?.startDate || fields.endDate !== booking?.endDate)
    : kind === 'EXTEND' ? Boolean(booking && fields.endDate > booking.endDate) && (!fields.exceptional || Number(fields.exceptionalNightly.replace(',', '.')) > 0)
    : kind === 'CREATE' ? Boolean(fields.tenantId && fields.listingId && fields.roomId && nights > 0) && (!fields.exceptional || Number(fields.exceptionalNightly.replace(',', '.')) > 0)
    : kind === 'RELOCATE' ? Boolean(fields.fromDate && fields.listingId && fields.roomId)
    : kind === 'NO_SHOW');
  const title = kind === 'CREATE' ? 'Créer une réservation' : 'Modifier le séjour';
  const exceptionalField = <div className="space-y-2">
    <label className="flex items-center gap-2 text-sm text-haven-ink"><input type="checkbox" checked={fields.exceptional} onChange={event => set({ exceptional: event.target.checked })} />Prix exceptionnel</label>
    {fields.exceptional && <label className={label}>Prix par nuit (€)<input inputMode="decimal" value={fields.exceptionalNightly} onChange={event => set({ exceptionalNightly: event.target.value })} className={input} placeholder="Ex. 45" /></label>}
  </div>;
  const roomField = (forListing?: Listing) => <label className={label}>Chambre
    <select value={fields.roomId} onChange={event => set({ roomId: event.target.value })} className={input}>
      <option value="">Choisir…</option>
      {(forListing?.rooms || []).map(room => <option key={room.id} value={room.id}>{room.name} · {formatEuros(room.pricePerDay)} / nuit</option>)}
    </select>
  </label>;

  return <div className="fixed inset-0 z-[120] flex items-center justify-center bg-haven-navy/60 p-4" onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="change-title" className="haven-dialog-panel max-h-[92dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl bg-white p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="change-title" className="text-xl font-bold text-haven-ink">{step === 'PREVIEW' ? 'Vérifiez avant de confirmer' : title}</h3>
          {booking && <p className="mt-1 text-sm text-gray-600">{booking.listingTitle || listing?.title} · {booking.roomName} · {day(booking.startDate)} → {day(booking.endDate)}</p>}
        </div>
        <button type="button" aria-label="Fermer" onClick={onClose} disabled={busy} className="rounded-full bg-gray-100 p-2"><X size={18} /></button>
      </div>

      {step === 'CHOOSE' && <>
        {!options.length && <p className="rounded-xl bg-gray-50 p-3 text-sm text-gray-600">Aucune modification n’est possible pour ce séjour aujourd’hui (terminé, annulé ou pas encore payé).</p>}
        <ul className="space-y-2">{options.map(option => <li key={option.kind}>
          <button type="button" onClick={() => { setKind(option.kind); setStep('FORM'); }} className="flex w-full items-center gap-3 rounded-2xl border border-gray-100 p-4 text-left hover:border-gray-200 hover:bg-gray-50">
            <span className="flex-1"><span className="block font-semibold text-haven-ink">{option.label}</span><span className="block text-sm text-gray-500">{option.detail}</span></span>
            <ArrowRight size={16} className="text-gray-400" aria-hidden="true" />
          </button>
        </li>)}</ul>
      </>}

      {step === 'FORM' && <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (ready && !busy) void simulate(); }}>
        {kind === 'MOVE' && <>
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>Arrivée<input type="date" value={fields.startDate} onChange={event => set({ startDate: event.target.value })} className={input} /></label>
            <label className={label}>Départ<input type="date" value={fields.endDate} onChange={event => set({ endDate: event.target.value })} className={input} /></label>
          </div>
          {roomField(listing)}
        </>}
        {kind === 'SHORTEN' && <>
          <p className="text-sm text-gray-600">Choisissez les dates gardées, à l’intérieur du séjour actuel.</p>
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>Arrivée<input type="date" min={booking!.startDate} max={booking!.endDate} value={fields.startDate} onChange={event => set({ startDate: event.target.value })} className={input} /></label>
            <label className={label}>Départ<input type="date" min={booking!.startDate} max={booking!.endDate} value={fields.endDate} onChange={event => set({ endDate: event.target.value })} className={input} /></label>
          </div>
        </>}
        {kind === 'EXTEND' && <>
          <label className={label}>Nouvelle date de départ<input type="date" min={booking!.endDate} value={fields.endDate} onChange={event => set({ endDate: event.target.value })} className={input} /></label>
          {exceptionalField}
        </>}
        {kind === 'CREATE' && <>
          <div>
            <label className={label}>Membre
              <input value={tenant ? `${tenant.firstName} ${tenant.lastName}` : fields.memberSearch} onChange={event => set({ tenantId: '', memberSearch: event.target.value })} placeholder="Nom ou e-mail" className={input} />
            </label>
            {!tenant && members.length > 0 && <ul className="mt-1 overflow-hidden rounded-xl border border-gray-100">{members.map(user => <li key={user.id}>
              <button type="button" onClick={() => set({ tenantId: user.id, memberSearch: '' })} className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-50">{user.firstName} {user.lastName} <span className="text-gray-500">· {user.email}{user.status !== 'APPROVED' ? ' · compte non validé' : ''}</span></button>
            </li>)}</ul>}
          </div>
          <label className={label}>Logement
            <select value={fields.listingId} onChange={event => set({ listingId: event.target.value, roomId: '' })} className={input}>
              <option value="">Choisir…</option>
              {onlineListings.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>
          {fields.listingId && roomField(listing)}
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>Arrivée<input type="date" value={fields.startDate} onChange={event => set({ startDate: event.target.value })} className={input} /></label>
            <label className={label}>Départ<input type="date" value={fields.endDate} onChange={event => set({ endDate: event.target.value })} className={input} /></label>
          </div>
          {exceptionalField}
        </>}
        {kind === 'RELOCATE' && <>
          <label className={label}>Relogé à partir du<input type="date" min={booking!.startDate} max={booking!.endDate} value={fields.fromDate} onChange={event => set({ fromDate: event.target.value })} className={input} /></label>
          <label className={label}>Nouveau logement
            <select value={fields.listingId} onChange={event => set({ listingId: event.target.value, roomId: '' })} className={input}>
              <option value="">Choisir…</option>
              {onlineListings.map(item => <option key={item.id} value={item.id}>{item.title}{item.city ? ` · ${item.city}` : ''}</option>)}
            </select>
          </label>
          {fields.listingId && roomField(listings.find(item => item.id === fields.listingId))}
        </>}
        {kind === 'NO_SHOW' && <label className="flex items-start gap-2 text-sm text-haven-ink"><input type="checkbox" className="mt-1" checked={fields.release} onChange={event => set({ release: event.target.checked })} />Libérer les nuits restantes (la chambre redevient réservable)</label>}
        <label className={label}>Motif (journal d’administration{kind === 'SHORTEN' || kind === 'EXTEND' ? ', repris dans l’e-mail au locataire' : ''})
          <textarea value={fields.reason} onChange={event => set({ reason: event.target.value })} rows={2} maxLength={300} className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal" />
        </label>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
          {booking ? <button type="button" onClick={() => { setStep('CHOOSE'); setError(''); }} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-semibold text-gray-600 hover:bg-gray-100"><ArrowLeft size={16} />Retour</button> : <span />}
          <button type="submit" disabled={!ready || busy} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-haven-navy px-4 font-bold text-white disabled:opacity-40">{busy && <Loader2 size={16} className="animate-spin" />}Simuler</button>
        </div>
      </form>}

      {step === 'PREVIEW' && preview && <div className="space-y-4">
        <p className="text-xs font-bold uppercase tracking-wide text-haven-stone">{preview.label} · simulation, rien n’est encore fait</p>
        {preview.before && <div><p className="mb-1 text-xs font-semibold text-gray-500">Avant</p><Stay stay={preview.before} /></div>}
        <div><p className="mb-1 text-xs font-semibold text-gray-500">Après</p><div className="space-y-2">{preview.after.map((stay, index) => <Stay key={index} stay={stay} tone={stay.status === 'CANCELLED' ? 'cancelled' : stay.status === 'APPROVED' ? 'new' : undefined} />)}</div></div>
        {preview.money.length > 0 && <dl className="divide-y divide-gray-100 rounded-xl border border-gray-100 text-sm">{preview.money.map((line, index) => <div key={index} className="flex justify-between gap-3 p-3"><dt className="text-gray-600">{line.label}</dt><dd className="shrink-0 font-semibold text-haven-ink">{formatEuros(line.amount)}</dd></div>)}</dl>}
        <div className="rounded-xl bg-haven-sand/60 p-3 text-sm text-haven-ink">
          <p className="font-semibold">Ce qui va se passer</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">{preview.consequences.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </div>
        {preview.warnings.map((item, index) => <p key={index} className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{item}</p>)}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
          <button type="button" disabled={busy} onClick={() => { setStep('FORM'); setError(''); }} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-semibold text-gray-600 hover:bg-gray-100"><ArrowLeft size={16} />Modifier</button>
          <button type="button" disabled={busy} onClick={() => void confirm()} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-haven-red px-4 font-bold text-white disabled:opacity-40">{busy && <Loader2 size={16} className="animate-spin" />}Confirmer</button>
        </div>
      </div>}
    </section>
  </div>;
}

/** History of a stay's changes, shown in the stay file. */
export type ChangeHistoryItem = { id: string; kind: ChangeKind; at: string; adminName: string; reason: string; before: StayView | null; after: StayView[]; money: { label: string; amount: number }[]; relatedBookingId?: string };

export function BookingChangeHistory({ bookingId, refresh = 0 }: { bookingId: string; refresh?: number }) {
  const [items, setItems] = useState<ChangeHistoryItem[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void authenticatedFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}/changes`).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Historique indisponible.');
      if (active) setItems([...(data.changes || [])].sort((a: ChangeHistoryItem, b: ChangeHistoryItem) => b.at.localeCompare(a.at)));
    }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Historique indisponible.'); });
    return () => { active = false; };
  }, [bookingId, refresh]);
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!items) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={14} className="animate-spin" />Chargement…</p>;
  if (!items.length) return <p className="text-sm text-gray-500">Aucune modification par Haven.</p>;
  return <ol className="space-y-3">{items.map(item => <li key={item.id} className="rounded-xl bg-gray-50 p-3 text-sm">
    <p className="font-semibold text-haven-ink">{CHANGE_LABELS[item.kind]} · {new Date(item.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · {item.adminName}</p>
    <p className="text-gray-600">Motif : {item.reason}</p>
    {item.before && <p className="mt-1 text-xs text-gray-500">Avant : {day(item.before.startDate)} → {day(item.before.endDate)}, {item.before.roomName}, {formatEuros(item.before.totalPrice)}</p>}
    {item.after.map((stay, index) => <p key={index} className="text-xs text-gray-500">Après : {stay.listingTitle} · {stay.roomName}, {day(stay.startDate)} → {day(stay.endDate)}, {formatEuros(stay.totalPrice)}{stay.status === 'APPROVED' ? ' (à régler)' : stay.status === 'CANCELLED' ? ' (annulé)' : ''}</p>)}
    {item.money.filter(line => line.amount).map((line, index) => <p key={index} className="text-xs text-gray-500">{line.label} : {formatEuros(line.amount)}</p>)}
  </li>)}</ol>;
}

/** All stays of a recurring series, with the state of each charge; a change always targets one stay. */
export function SeriesStays({ booking, bookings, onModify, onOpen }: { booking: Booking; bookings: Booking[]; onModify: (stay: Booking) => void; onOpen: (bookingId: string) => void }) {
  const stays = bookings.filter(item => item.seriesId && item.seriesId === booking.seriesId).sort((a, b) => (a.seriesIndex ?? 0) - (b.seriesIndex ?? 0));
  const stateText = (stay: Booking) => {
    if (stay.status === 'CANCELLED') return 'Annulé';
    if (stay.paymentStatus === 'PAID') return `Payé${stay.paidAt ? ` le ${day(stay.paidAt)}` : ''}`;
    const state = installmentState(stay);
    return state === 'FAILED' ? `Prélèvement en échec (${stay.installmentAttempts} essai${(stay.installmentAttempts || 0) > 1 ? 's' : ''})` : state === 'AWAITING_FIRST' ? 'En attente du premier paiement' : stay.installmentDueDate ? `Prélèvement prévu le ${installmentDateLabel(stay.installmentDueDate)}` : 'À prélever';
  };
  return <ol className="divide-y divide-gray-100 rounded-xl border border-gray-100">{stays.map(stay => <li key={stay.id} className={`flex flex-wrap items-center gap-3 p-3 text-sm ${stay.id === booking.id ? 'bg-blue-50/50' : ''}`}>
    <span className="font-bold text-haven-ink">S{(stay.seriesIndex ?? 0) + 1}</span>
    <span className="min-w-0 flex-1"><span className="block text-haven-ink">{day(stay.startDate)} → {day(stay.endDate)} · {formatEuros(stay.totalPrice)}</span><span className="block text-xs text-gray-500">{stateText(stay)}</span></span>
    {stay.id !== booking.id && <button type="button" onClick={() => onOpen(stay.id)} className="min-h-9 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-haven-ink">Dossier</button>}
    {changeOptions(stay).length > 0 && <button type="button" onClick={() => onModify(stay)} className="min-h-9 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-haven-ink">Modifier ce séjour</button>}
  </li>)}</ol>;
}
