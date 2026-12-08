import { bookingReference } from '../services/bookingReference';
import { useMemo, useState } from 'react';
import { CalendarDays, Check, ChevronRight, List, Loader2, MoreHorizontal, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import type { Booking, Listing, User } from '../types';
import { apiService } from '../services/api';
import { getCancellationTerms } from '../services/cancellationPolicy';
import { formatEuros } from '../services/money';
import { countNights, localDateKey } from '../services/stay';
import { userFacingErrorMessage } from '../services/errorHandling';
import { ExportButton, Pager, ResultCount, useKeptState, usePages } from './AdminListKit';
import { AdminBookingChange, changeOptions } from './AdminBookingChange';
import { AdminBookingsCalendar } from './AdminBookingsCalendar';

const dayMonth = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to.slice(0, 10)}T12:00:00Z`) - Date.parse(`${from.slice(0, 10)}T12:00:00Z`)) / 86_400_000);
const shortDate = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

type View = 'CURRENT' | 'UPCOMING' | 'PAST' | 'CANCELLED' | 'ALL';
type SortKey = 'startDate' | 'endDate' | 'listing' | 'tenant' | 'owner' | 'amount' | 'nights';
const VIEWS: [View, string][] = [['CURRENT', 'En cours'], ['UPCOMING', 'À venir'], ['PAST', 'Terminés'], ['CANCELLED', 'Annulés'], ['ALL', 'Tous']];

/** Every stay: current, upcoming, past or cancelled, sortable, with the stay file and Haven's exceptional actions. */
export function AdminBookings({ bookings, listings, users, onOpenCase, includeTests = true }: { bookings: Booking[]; listings: Listing[]; users: User[]; onOpenCase: (bookingId: string) => void; includeTests?: boolean }) {
  // Filters kept while you open a stay file or another section, and come back.
  const [search, setSearch] = useKeptState('bookings-search', '');
  const [view, setView] = useKeptState<View>('bookings-view', 'CURRENT');
  const [listingFilter, setListingFilter] = useKeptState('bookings-listing', '');
  const [sort, setSort] = useKeptState<{ key: SortKey; ascending: boolean }>('bookings-sort', { key: 'startDate', ascending: true });
  const [cancelling, setCancelling] = useState<Booking | null>(null);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  // Lot 3: one window for every change (or a new booking), simulated before being confirmed.
  const [changing, setChanging] = useState<{ booking?: Booking } | null>(null);
  const [display, setDisplay] = useKeptState<'LIST' | 'CALENDAR'>('bookings-display', 'LIST');
  const today = localDateKey(new Date());
  // Old test bookings may lack a tenant or owner: never let one record break the whole tab.
  const name = (id?: string) => { if (!id) return 'Inconnu'; const user = users.find(item => item.id === id); return user ? `${user.firstName} ${user.lastName}` : `Compte ${id.slice(0, 8)}`; };
  const title = (booking: Booking) => booking.listingTitle || listings.find(item => item.id === booking.listingId)?.title || 'Logement';

  // A stay counts as held once paid, or reserved in a series (charged later).
  const held = (booking: Booking) => booking.status === 'CONFIRMED' || booking.status === 'COMPLETED' || (booking.status === 'PENDING' && Boolean(booking.seriesScheduled)) || (booking.status === 'APPROVED' && Boolean(booking.havenOffer));
  const viewOf = (booking: Booking): View | null => {
    if (booking.status === 'CANCELLED') return 'CANCELLED';
    if (!held(booking)) return null; // Abandoned or unpaid checkouts are not stays.
    if (booking.status === 'COMPLETED' || booking.endDate.slice(0, 10) < today) return 'PAST';
    return booking.startDate.slice(0, 10) <= today ? 'CURRENT' : 'UPCOMING';
  };
  const counts = useMemo(() => {
    const result: Record<View, number> = { CURRENT: 0, UPCOMING: 0, PAST: 0, CANCELLED: 0, ALL: 0 };
    for (const booking of bookings) { if (!includeTests && booking.paymentIsTest) continue; const value = viewOf(booking); if (value) { result[value] += 1; result.ALL += 1; } }
    return result;
  }, [bookings, today, includeTests]);
  const sortValue = (booking: Booking): string | number => ({
    startDate: booking.startDate, endDate: booking.endDate, listing: `${title(booking)} ${booking.roomName || ''}`.toLocaleLowerCase('fr'),
    tenant: name(booking.tenantId).toLocaleLowerCase('fr'), owner: name(booking.ownerId).toLocaleLowerCase('fr'), amount: booking.totalPrice, nights: countNights(booking.startDate, booking.endDate),
  })[sort.key];
  const shown = useMemo(() => bookings
    .filter(booking => { const value = viewOf(booking); return value !== null && (view === 'ALL' || value === view); })
    .filter(booking => includeTests || !booking.paymentIsTest)
    .filter(booking => !listingFilter || booking.listingId === listingFilter)
    .filter(booking => !search.trim() || `${title(booking)} ${booking.roomName} ${name(booking.tenantId)} ${name(booking.ownerId)} ${booking.id} ${booking.reference || ''}`.toLocaleLowerCase('fr').includes(search.trim().toLocaleLowerCase('fr')))
    .sort((a, b) => { const x = sortValue(a), y = sortValue(b); const order = x < y ? -1 : x > y ? 1 : 0; return sort.ascending ? order : -order; }),
  [bookings, search, today, users, listings, view, listingFilter, includeTests, sort]);
  const pages = usePages(shown);
  const chooseView = (value: View) => { setView(value); setSort({ key: 'startDate', ascending: value === 'UPCOMING' || value === 'CURRENT' }); };
  const stayState = (booking: Booking) => {
    if (booking.status === 'CANCELLED') return { label: 'Annulé', tone: 'bg-gray-100 text-gray-600' };
    if (booking.status === 'PENDING') return { label: 'Prélèvement à venir', tone: 'bg-amber-50 text-amber-700' };
    if (booking.status === 'APPROVED') return { label: 'Proposé, à régler', tone: 'bg-blue-50 text-blue-700' };
    if (booking.noShow) return { label: 'Non-présentation', tone: 'bg-gray-100 text-gray-600' };
    const value = viewOf(booking);
    if (value === 'PAST') return booking.checkOutReportId ? { label: 'Terminé', tone: 'bg-green-50 text-green-700' } : { label: 'Terminé sans sortie', tone: 'bg-amber-50 text-amber-700' };
    if (value === 'CURRENT') return booking.checkInReportId ? { label: 'En cours', tone: 'bg-blue-50 text-blue-700' } : { label: 'Entrée non faite', tone: 'bg-amber-50 text-amber-700' };
    return { label: 'Confirmé', tone: 'bg-green-50 text-green-700' };
  };
  // "Arrive dans 3 jours", "Part demain"…: when the stay happens, relative to today.
  const timing = (booking: Booking) => {
    if (booking.status === 'CANCELLED') return '';
    const toStart = daysBetween(today, booking.startDate), toEnd = daysBetween(today, booking.endDate);
    const inDays = (n: number) => n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : `dans ${n} jours`;
    if (toStart >= 0) return `Arrive ${inDays(toStart)}`;
    if (toEnd >= 0) return `Part ${inDays(toEnd)}`;
    const ago = -toEnd; return ago === 1 ? 'Parti hier' : `Parti il y a ${ago} jours`;
  };
  const [menu, setMenu] = useState<string | null>(null);
  const photoOf = (booking: Booking) => listings.find(item => item.id === booking.listingId)?.mainPhotoUrl;
  const initials = (id?: string) => { const user = users.find(item => item.id === id); return user ? `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.toUpperCase() : '?'; };
  const ownedListings = useMemo(() => [...listings].sort((a, b) => a.title.localeCompare(b.title, 'fr')), [listings]);
  // Calendar: a few letters of the home, its city or its owner are enough (simpler than a list of every home).
  const [calendarSearch, setCalendarSearch] = useKeptState('bookings-calendar-search', '');
  const calendarListings = useMemo(() => {
    const words = calendarSearch.trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean);
    if (!words.length) return listings;
    return listings.filter(listing => { const text = `${listing.title} ${listing.city} ${name(listing.ownerId)}`.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return words.every(word => text.includes(word)); });
  }, [listings, calendarSearch, users]);

  const terms = cancelling ? getCancellationTerms(cancelling, 'HAVEN') : null;
  const confirm = async () => {
    if (!cancelling || reason.trim().length < 3 || sending) return;
    setSending(true);
    try {
      await apiService.bookings.cancel(cancelling.id, `Annulation par Haven : ${reason.trim()}`);
      toast.success('Réservation annulée. Le locataire et le propriétaire sont prévenus par e-mail.');
      setCancelling(null); setReason('');
    } catch (error) { toast.error(userFacingErrorMessage(error)); }
    finally { setSending(false); }
  };

  return <section className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="hidden min-w-0 flex-1 md:block">
        <h2 className="text-xl font-bold text-haven-ink">Réservations</h2>
        <p className="mt-1 text-sm text-gray-500">Cliquez sur un séjour pour ouvrir son dossier. Le menu ⋯ permet de le modifier (après simulation) ou de l’annuler au nom de Haven.</p>
      </div>
      <button type="button" onClick={() => setChanging({})} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-haven-ink hover:bg-gray-50"><Plus size={16} aria-hidden="true" />Créer une réservation</button>
    </div>
    <nav className="flex flex-wrap gap-2" aria-label="Période des séjours">
      {VIEWS.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => chooseView(id)} className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${view === id ? 'border-haven-navy bg-haven-navy text-white' : 'border-gray-200 text-haven-ink'}`}>{label} <span className={view === id ? 'text-white/70' : 'text-gray-400'}>{counts[id]}</span></button>)}
    </nav>
    <div className="inline-flex rounded-xl border border-gray-200 p-1" role="group" aria-label="Affichage">
      {([['LIST', 'Liste', List], ['CALENDAR', 'Calendrier', CalendarDays]] as const).map(([id, label, Icon]) => <button key={id} type="button" aria-pressed={display === id} onClick={() => setDisplay(id)}
        className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ${display === id ? 'bg-haven-navy text-white' : 'text-haven-ink'}`}><Icon size={14} aria-hidden="true" />{label}</button>)}
    </div>
    {display === 'CALENDAR' && <>
      <label className="relative block lg:w-96">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        <span className="sr-only">Filtrer les logements du calendrier</span>
        <input value={calendarSearch} onChange={event => setCalendarSearch(event.target.value)} placeholder="Logement, ville ou propriétaire…" className="h-11 w-full rounded-xl border border-gray-200 pl-9 pr-3 text-sm" />
      </label>
      <AdminBookingsCalendar bookings={bookings} listings={calendarListings} users={users} listingFilter="" onOpen={onOpenCase} />
    </>}
    {display === 'LIST' && <>
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <label className="relative block flex-1">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        <span className="sr-only">Rechercher une réservation</span>
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Logement, locataire, propriétaire, R-2026-…" className="h-11 w-full rounded-xl border border-gray-200 pl-9 pr-3 text-sm" />
      </label>
      <label className="text-sm"><span className="sr-only">Logement</span>
        <select value={listingFilter} onChange={event => setListingFilter(event.target.value)} className="h-11 w-full rounded-xl border border-gray-200 px-3 lg:w-64">
          <option value="">Tous les logements</option>
          {ownedListings.map(listing => <option key={listing.id} value={listing.id}>{listing.title}</option>)}
        </select>
      </label>
      <label className="text-sm"><span className="sr-only">Trier</span>
        <select value={`${sort.key}:${sort.ascending ? 'asc' : 'desc'}`} onChange={event => { const [key, direction] = event.target.value.split(':'); setSort({ key: key as SortKey, ascending: direction === 'asc' }); }} className="h-11 w-full rounded-xl border border-gray-200 px-3 lg:w-64">
          <option value="startDate:asc">Arrivée, la plus proche d’abord</option>
          <option value="startDate:desc">Arrivée, la plus récente d’abord</option>
          <option value="endDate:asc">Départ, le plus proche d’abord</option>
          <option value="endDate:desc">Départ, le plus récent d’abord</option>
          <option value="amount:desc">Montant décroissant</option>
          <option value="listing:asc">Logement (A → Z)</option>
          <option value="tenant:asc">Locataire (A → Z)</option>
          <option value="owner:asc">Propriétaire (A → Z)</option>
          <option value="nights:desc">Séjours les plus longs</option>
        </select>
      </label>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3">
      <ResultCount shown={shown.length} total={bookings.length} noun={['séjour', 'séjours']} />
      <ExportButton filename="reservations" what="séjours" header={['Référence', 'Logement', 'Chambre', 'Arrivée', 'Départ', 'Nuits', 'Locataire', 'Propriétaire', 'Montant (€)', 'Statut', 'Test']}
        rows={shown.map(booking => [bookingReference(booking), title(booking), booking.roomName, booking.startDate.slice(0, 10), booking.endDate.slice(0, 10), countNights(booking.startDate, booking.endDate), name(booking.tenantId), name(booking.ownerId), booking.totalPrice.toFixed(2), booking.status, booking.paymentIsTest ? 'oui' : 'non'])} />
    </div>

    <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white">
      <ul className="divide-y divide-gray-100">
        {pages.visible.map(booking => {
          const state = stayState(booking);
          const upcoming = booking.status !== 'CANCELLED' && booking.endDate.slice(0, 10) >= today && booking.status !== 'COMPLETED';
          const canChange = changeOptions(booking).length > 0;
          const photo = photoOf(booking);
          const when = timing(booking);
          return <li key={booking.id} className="relative">
            <button type="button" onClick={() => onOpenCase(booking.id)} className="grid w-full grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 p-4 pr-14 text-left transition-colors hover:bg-gray-50 sm:grid-cols-[64px_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
              {photo ? <img src={photo} alt="" className="h-14 w-14 rounded-xl object-cover sm:h-16 sm:w-16" /> : <span className="h-14 w-14 rounded-xl bg-gray-100 sm:h-16 sm:w-16" />}
              <span className="min-w-0">
                <span className="block truncate font-semibold text-haven-ink">{title(booking)}</span>
                <span className="block truncate text-xs text-gray-500">{[listings.find(item => item.id === booking.listingId)?.city, booking.roomName || 'Chambre'].filter(Boolean).join(' · ')}{booking.seriesId ? ` · série ${(booking.seriesIndex ?? 0) + 1}/${booking.seriesCount}` : ''}{booking.paymentIsTest ? ' · test' : ''} · {bookingReference(booking)}</span>
                <span className="mt-1 block text-sm text-haven-ink sm:hidden">{dayMonth(booking.startDate)} → {shortDate(booking.endDate)}</span>
              </span>
              <span className="hidden min-w-0 sm:block">
                <span className="block font-semibold text-haven-ink">{dayMonth(booking.startDate)} → {shortDate(booking.endDate)}</span>
                <span className="block text-xs text-gray-500">{countNights(booking.startDate, booking.endDate)} nuits{when ? ` · ${when}` : ''}</span>
              </span>
              <span className="col-span-2 col-start-2 flex min-w-0 items-center gap-2 sm:col-span-1 sm:col-start-auto">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-haven-navy text-[11px] font-bold text-white">{initials(booking.tenantId)}</span>
                <span className="min-w-0"><span className="block truncate text-sm font-semibold text-haven-ink">{name(booking.tenantId)}</span><span className="block truncate text-xs text-gray-500">chez {name(booking.ownerId)}</span></span>
              </span>
              <span className="col-start-3 row-start-1 text-right sm:col-start-auto sm:row-start-auto">
                <span className="block font-bold text-haven-ink">{formatEuros(booking.totalPrice)}</span>
                <span className={`mt-1 inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${state.tone}`}>{state.label}</span>
                {booking.status !== 'CANCELLED' && <span className="mt-1 flex justify-end gap-1.5 text-[11px]">
                  {([['Entrée', booking.checkInReportId], ['Sortie', booking.checkOutReportId]] as const).map(([label, done]) => <span key={label} className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 ${done ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{done && <Check size={10} strokeWidth={3} />}{label}</span>)}
                </span>}
              </span>
            </button>
            <div className="absolute right-3 top-4 flex flex-col items-center gap-1">
              {(canChange || upcoming) ? <button type="button" aria-label="Actions" aria-expanded={menu === booking.id} onClick={() => setMenu(menu === booking.id ? null : booking.id)} className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><MoreHorizontal size={18} /></button>
                : <ChevronRight size={18} className="m-2 text-gray-300" aria-hidden="true" />}
              {menu === booking.id && <div className="absolute right-0 top-10 z-10 w-48 overflow-hidden rounded-xl border border-gray-100 bg-white py-1 text-sm shadow-lg" onMouseLeave={() => setMenu(null)}>
                <button type="button" onClick={() => { setMenu(null); onOpenCase(booking.id); }} className="block w-full px-4 py-2 text-left hover:bg-gray-50">Ouvrir le dossier</button>
                {canChange && <button type="button" onClick={() => { setMenu(null); setChanging({ booking }); }} className="block w-full px-4 py-2 text-left hover:bg-gray-50">Modifier le séjour</button>}
                {upcoming && <button type="button" onClick={() => { setMenu(null); setCancelling(booking); setReason(''); }} className="block w-full px-4 py-2 text-left text-haven-red hover:bg-red-50">Annuler le séjour</button>}
              </div>}
            </div>
          </li>;
        })}
        {!shown.length && <li className="p-8 text-center text-sm text-gray-500">Aucun séjour dans cette catégorie{search || listingFilter ? ' pour ces filtres' : ''}.</li>}
      </ul>
      <Pager {...pages} />
    </div>
    </>}

    {changing && <AdminBookingChange booking={changing.booking} listings={listings} users={users} onClose={() => setChanging(null)} />}

    {cancelling && terms && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-haven-navy/60 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="haven-cancel-title" className="haven-dialog-panel w-full max-w-lg space-y-4 rounded-3xl bg-white p-6">
        <h3 id="haven-cancel-title" className="text-xl font-bold text-haven-ink">Annuler ce séjour au nom de Haven</h3>
        <p className="text-sm text-gray-600">{title(cancelling)} · {shortDate(cancelling.startDate)} → {shortDate(cancelling.endDate)}<br />Locataire : {name(cancelling.tenantId)}</p>
        <p className={`rounded-xl p-3 text-sm ${terms.canCancel ? 'bg-gray-50 text-gray-700' : 'bg-red-50 text-red-700'}`}>{terms.canCancel ? `${terms.label} : ${formatEuros(terms.refundAmount)}. ${terms.detail}` : terms.detail}</p>
        <label className="block text-sm font-semibold text-haven-ink">Motif (transmis au locataire et au propriétaire)
          <textarea value={reason} onChange={event => setReason(event.target.value)} rows={3} maxLength={400} className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal" placeholder="Ex. : demande du propriétaire suite à un dégât des eaux" />
        </label>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" disabled={sending} onClick={() => setCancelling(null)} className="min-h-11 rounded-xl px-4 font-semibold text-gray-600 hover:bg-gray-100">Retour</button>
          <button type="button" disabled={!terms.canCancel || reason.trim().length < 3 || sending} onClick={() => void confirm()} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-haven-red px-4 font-bold text-white disabled:opacity-40">
            {sending && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}Confirmer l’annulation
          </button>
        </div>
      </section>
    </div>}
  </section>;
}
