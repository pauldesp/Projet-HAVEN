import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, ExternalLink, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Booking, Listing, OwnerPayout, Payment, User } from '../types';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import { countNights, localDateKey } from '../services/stay';
import { sumDays, type AnalyticsDay } from '../services/analytics';
import { financeIndicators, type FinanceSettlement } from '../services/financeOverview';
import {
  RETURN_WINDOW_DAYS, activeRooms, addDays, booked, cityRows, filterBookings, filterListings, groupNights, isHeldStay, listingRows, monthlyOccupancy,
  occupancyRate, roomNights, statsHeading, statsPeriods, stayStats, tenantStats, upcomingWeeks, whereToAct, type CityDemand, type ListingRow, type Nights, type Period, type PresetKey,
} from '../services/statsOverview';
import { citySlug } from '../services/growth';
import { ExportButton, useKeptState } from './AdminListKit';
import { AdminPeriodPicker } from './AdminPeriodPicker';
import { AdminAudience, BarList } from './AdminAudience';
import { AdminMargins } from './AdminFinanceControl';
import { askConfirm } from './HavenDialogs';
import { ScrollableRow } from './ScrollableRow';
import { FillMeters, OccupancyTrend, type RatePoint } from './OccupancyCharts';

/**
 * Statistiques (refonte du 9 décembre, consigne de Paul): four sections — Vue d’ensemble, Offre et occupation,
 * Locataires et réservations, Audience et acquisition — sharing one set of filters (period, city, test data) and the
 * definitions of services/statsOverview.ts. Money details stay in Finances; links lead there instead of copying tables.
 */
export type StatsView = 'OVERVIEW' | 'SUPPLY' | 'STAYS' | 'AUDIENCE';
type SupplySub = 'CITIES' | 'LISTINGS' | 'UPCOMING' | 'FORECAST';
type FinanceData = { payments: Payment[]; settlements: FinanceSettlement[]; payouts: OwnerPayout[] };

const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Données indisponibles.');
  return data;
};
const number = (value: number) => value.toLocaleString('fr-FR');
const rate = (value: number | null) => value === null ? 'Indisponible' : `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const euros = (cents: number) => formatEuros(cents / 100);
const date = (value: string, withYear = true) => new Date(`${value}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
const monthName = (value: string) => new Date(`${value.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const chip = (active: boolean) => `min-h-10 whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${active ? 'border-haven-navy bg-haven-navy text-white' : 'border-gray-200 bg-white text-haven-ink hover:bg-gray-50'}`;
export const statsPeriodText = (period: Period) => `du ${date(period.from)} au ${date(addDays(period.to, -1))}`;

export function AdminStats({ view, bookings, listings, users, includeTests, canEditCities, canReadFinances, onNavigate, onOpenListing, onOpenFinances }: {
  view: StatsView; bookings: Booking[]; listings: Listing[]; users: User[]; includeTests: boolean; canEditCities: boolean; canReadFinances: boolean;
  onNavigate: (view: StatsView) => void; onOpenListing: (listingId: string) => void; onOpenFinances: (listingId?: string) => void;
}) {
  const today = localDateKey(new Date());
  const presets = statsPeriods(today);
  const [preset, setPreset] = useKeptState<PresetKey | 'CUSTOM'>('stats-preset', 'D30');
  const [custom, setCustom] = useKeptState<Period>('stats-custom', presets.D30.period);
  const [city, setCity] = useKeptState('stats-city', '');
  const [sub, setSub] = useKeptState<SupplySub>('stats-supply', 'CITIES');
  const [detailId, setDetailId] = useState<string | null>(null);
  const period = preset === 'CUSTOM' ? custom : presets[preset].period;
  const scope = city || 'toutes les villes';

  // Secondary sources: each may be unavailable (rights, network) and is then said so, never shown as zero.
  const [analytics, setAnalytics] = useState<AnalyticsDay[] | null | undefined>(undefined);
  const [demand, setDemand] = useState<CityDemand[] | null | undefined>(undefined);
  const [finance, setFinance] = useState<FinanceData | null | undefined>(undefined);
  useEffect(() => {
    setAnalytics(undefined);
    void call(`/api/admin/analytics?from=${period.from}&to=${addDays(period.to, -1)}`).then(result => setAnalytics(result.current)).catch(() => setAnalytics(null));
  }, [period.from, period.to]);
  const loadDemand = useCallback(() => { void call('/api/admin/growth/cities').then(result => setDemand(result.cities)).catch(() => setDemand(null)); }, []);
  useEffect(() => { loadDemand(); }, [loadDemand]);
  useEffect(() => { if (!canReadFinances) { setFinance(null); return; } void call('/api/admin/finances').then(setFinance).catch(() => setFinance(null)); }, [canReadFinances]);

  const scoped = useMemo(() => {
    const filters = { includeTests, city: city || undefined };
    const scopedListings = filterListings(listings, filters);
    const scopedBookings = filterBookings(bookings, listings, filters);
    const grid = roomNights({ bookings: scopedBookings, listings: scopedListings, period });
    const active = activeRooms(scopedListings, scopedBookings, today);
    const totals = analytics ? sumDays(analytics) : null;
    return { listings: scopedListings, bookings: scopedBookings, grid, active, totals };
  }, [bookings, listings, includeTests, city, period, today, analytics]);

  const allCities = useMemo(() => [...new Map(listings.filter(item => item.city).map(item => [citySlug(item.city), item.city])).values()].sort((a, b) => a.localeCompare(b, 'fr')), [listings]);
  const go = (next: StatsView, nextSub?: SupplySub) => { if (nextSub) setSub(nextSub); onNavigate(next); window.scrollTo({ top: 0 }); };
  const openDetail = (listingId: string) => { setSub('LISTINGS'); setDetailId(listingId); if (view !== 'SUPPLY') onNavigate('SUPPLY'); };

  return <section className="space-y-6">
    <div className="space-y-3 rounded-3xl border border-gray-100 bg-white p-4 sm:p-5">
      {/* Phone: the presets scroll sideways on one line; the calendar takes its own line. */}
      <ScrollableRow ariaLabel="Période" label="périodes" fadeFrom="from-white" className="flex gap-2">
        {(Object.keys(presets) as PresetKey[]).map(key => <button key={key} type="button" aria-pressed={preset === key} aria-current={preset === key ? 'true' : undefined} onClick={() => setPreset(key)} className={`shrink-0 ${chip(preset === key)}`}>{presets[key].label}</button>)}
      </ScrollableRow>
      <AdminPeriodPicker value={period} onChange={value => { setCustom(value); setPreset('CUSTOM'); }} />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2 font-semibold text-haven-ink">Ville
          <select value={city} onChange={event => setCity(event.target.value)} className="h-10 rounded-xl border border-gray-200 px-3 font-normal"><option value="">Toutes</option>{allCities.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
        <span className="text-gray-500">{statsPeriodText(period)} · {scope}</span>
        {includeTests ? <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">Données de test incluses</span> : <span className="text-xs text-gray-400">Données de test exclues (réglage du back-office)</span>}
      </div>
    </div>

    {view === 'OVERVIEW' && <Overview {...{ scoped, period, today, includeTests, finance, demand, scope, canReadFinances, go, openDetail, onOpenFinances, setCity }} />}
    {view === 'SUPPLY' && <div className="space-y-5">
      <ScrollableRow as="nav" ariaLabel="Offre et occupation" label="rubriques" fadeFrom="from-gray-50" className="flex gap-2">{([['CITIES', 'Villes et demande'], ['LISTINGS', 'Performance par logement'], ['UPCOMING', 'Occupation à venir'], ...(canReadFinances ? [['FORECAST', 'Prévisions et marges']] : [])] as [SupplySub, string][]).map(([id, label]) =>
        <button key={id} type="button" aria-pressed={sub === id} aria-current={sub === id ? 'true' : undefined} onClick={() => setSub(id)} className={`shrink-0 ${chip(sub === id)}`}>{label}</button>)}</ScrollableRow>
      {sub === 'CITIES' && <Cities {...{ scoped, period, demand, includeTests, scope, canEditCities, reload: loadDemand, setDemand, showListings: (name: string) => { setCity(name); setSub('LISTINGS'); } }} />}
      {sub === 'LISTINGS' && <Listings {...{ scoped, period, today, includeTests, scope, onOpen: setDetailId }} />}
      {sub === 'UPCOMING' && <Upcoming {...{ scoped, today, includeTests, scope }} />}
      {sub === 'FORECAST' && canReadFinances && <Forecast {...{ scoped, today, finance, includeTests, users, scope, onOpenFinances }} />}
    </div>}
    {view === 'STAYS' && <Stays {...{ scoped, period, today, includeTests, scope }} />}
    {view === 'AUDIENCE' && <AdminAudience listings={listings} period={period} includeTests={includeTests} demand={demand} onOpenListing={openDetail} />}

    {detailId && scoped.listings.concat(listings).find(item => item.id === detailId) && <ListingDetail listing={listings.find(item => item.id === detailId)!} bookings={filterBookings(bookings, listings, { includeTests })} period={period} today={today}
      views={scoped.totals ? scoped.totals.listings[detailId] || 0 : null} finance={finance} includeTests={includeTests} onClose={() => setDetailId(null)} onOpenListing={onOpenListing} onOpenFinances={onOpenFinances} />}
  </section>;
}

type Scoped = { listings: Listing[]; bookings: Booking[]; grid: ReturnType<typeof roomNights>; active: ReturnType<typeof activeRooms>; totals: ReturnType<typeof sumDays> | null };

function Panel({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return <section className="min-w-0 rounded-3xl border border-gray-100 bg-white p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold text-haven-ink">{title}</h3>{subtitle && <p className="mt-0.5 text-xs text-gray-500">{subtitle}</p>}</div>{action}</div>
    <div className="mt-4">{children}</div>
  </section>;
}

function Figure({ label, value, detail, badge, onClick }: { label: string; value: string; detail: string; badge?: string; onClick?: () => void }) {
  return <button type="button" onClick={onClick} disabled={!onClick} className="rounded-2xl border border-gray-200 bg-white p-4 text-left hover:border-haven-navy/40 disabled:cursor-default">
    <span className="flex items-center justify-between gap-2 text-sm text-gray-500">{label}{badge && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">{badge}</span>}</span>
    <span className="mt-1 block text-2xl font-bold text-haven-ink">{value}</span>
    <span className="mt-1 block text-xs leading-relaxed text-gray-500">{detail}</span>
  </button>;
}

/** The groups of the page as points of the occupancy charts. */
const toPoints = (groups: (Nights & { key: string; from: string; to: string; rate: number | null })[], unit: 'WEEK' | 'MONTH' | 'RANGE'): RatePoint[] => groups.map(group => ({
  key: group.key, open: group.open, booked: booked(group), pending: group.pending, rate: group.rate,
  label: unit === 'MONTH' ? new Date(`${group.key.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit', timeZone: 'UTC' }) : unit === 'RANGE' ? `${date(group.from, false)} – ${date(group.to, false)}` : date(group.from, false),
  longLabel: unit === 'MONTH' ? monthName(group.key) : unit === 'RANGE' ? `du ${date(group.from, false)} au ${date(group.to)}` : `semaine du ${date(group.from)}`,
}));

function NightsTable({ rows, first }: { rows: (Nights & { label: string; rate: number | null })[]; first: string }) {
  return <div className="max-h-72 overflow-auto rounded-xl border border-gray-100"><table className="haven-table haven-table--compact haven-table--stats w-full text-left text-xs">
    <thead className="sticky top-0 bg-gray-50 text-gray-500"><tr><th className="p-2">{first}</th><th className="p-2 text-right">Ouvertes</th><th className="p-2 text-right">Payées</th><th className="p-2 text-right">Prélèvement prévu</th><th className="p-2 text-right">En attente</th><th className="p-2 text-right">Occupation</th></tr></thead>
    <tbody className="divide-y divide-gray-100">{rows.map(row => <tr key={row.label}><td data-label="Période" className="p-2 first-letter:uppercase">{row.label}</td><td data-label="Ouvertes" className="p-2 text-right">{number(row.open)}</td><td data-label="Payées" className="p-2 text-right">{number(row.paid)}</td><td data-label="Prélèvement prévu" className="p-2 text-right">{number(row.scheduled)}</td><td data-label="En attente" className="p-2 text-right">{number(row.pending)}</td><td data-label="Occupation" className="p-2 text-right font-semibold">{rate(row.rate)}</td></tr>)}</tbody>
  </table></div>;
}

const OCCUPANCY_DEFINITION = 'Occupation = nuits-chambres réservées (payées ou à prélèvement prévu) ÷ nuits-chambres ouvertes (annonces en ligne, depuis leur dernière validation, hors dates bloquées). Les demandes en attente ne sont pas comptées comme réservées.';

// ---------------------------------------------------------------- Vue d’ensemble

function Overview({ scoped, period, today, includeTests, finance, demand, scope, canReadFinances, go, openDetail, onOpenFinances, setCity }: {
  scoped: Scoped; period: Period; today: string; includeTests: boolean; finance: FinanceData | null | undefined; demand: CityDemand[] | null | undefined; scope: string; canReadFinances: boolean;
  go: (view: StatsView, sub?: SupplySub) => void; openDetail: (listingId: string) => void; onOpenFinances: (listingId?: string) => void; setCity: (city: string) => void;
}) {
  const stays = stayStats({ bookings: scoped.bookings, period });
  const tenants = tenantStats({ bookings: scoped.bookings, period, today });
  const unit = Date.parse(period.to) - Date.parse(period.from) > 92 * 86_400_000 ? 'MONTH' : 'WEEK';
  const groups = groupNights(scoped.grid.byDay, unit);
  const indicators = finance ? financeIndicators({ bookings: scoped.bookings, payments: finance.payments, settlements: finance.settlements, period, includeTests }) : null;
  const facts = useMemo(() => {
    const window60 = { from: addDays(today, -60), to: today };
    const grid60 = roomNights({ bookings: scoped.bookings, listings: scoped.listings, period: window60 });
    const rows60 = listingRows({ grid: grid60, active: scoped.active, bookings: scoped.bookings, period: window60, today, views: null });
    const ahead = roomNights({ bookings: scoped.bookings, listings: scoped.listings, period: { from: today, to: addDays(today, 60) } });
    const upcoming60 = new Map(ahead.byListing.map(entry => [entry.listing.id, booked(entry)]));
    const arrivals7 = scoped.bookings.filter(booking => booking.status !== 'CANCELLED' && (booking.paymentStatus === 'PAID' || booking.seriesScheduled || booking.seriesActivatedAt) && booking.startDate >= today && booking.startDate < addDays(today, 7)).length;
    const cities = cityRows({ grid: scoped.grid, active: scoped.active, bookings: scoped.bookings, listings: scoped.listings, period, searches: scoped.totals?.cities || null, demand: demand || null });
    return whereToAct({ cities, rows60, upcoming60, arrivals7, searchPeriodLabel: statsPeriodText(period) });
  }, [scoped, today, period, demand]);
  const weeks = upcomingWeeks({ bookings: scoped.bookings, listings: scoped.listings, today, weeks: 4 });
  const returnValue = tenants.returnRate.rate === null ? 'Indisponible' : `${tenants.returnRate.rate} %`;

  return <div className="space-y-6">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Figure label="Chambres actives" value={number(scoped.active.rooms)} detail={`Dans ${scoped.active.listings} logement${scoped.active.listings > 1 ? 's' : ''} actif${scoped.active.listings > 1 ? 's' : ''} (${scoped.active.onlineListings} annonce${scoped.active.onlineListings > 1 ? 's' : ''} en ligne). Chambre active : annonce validée, visible, non suspendue, avec au moins une nuit ouverte à la réservation dans les 30 prochains jours. État au ${date(today)}.`} onClick={() => go('SUPPLY', 'LISTINGS')} />
      <Figure label="Taux d’occupation" value={rate(occupancyRate(scoped.grid.total))} detail={`${number(booked(scoped.grid.total))} nuits-chambres réservées sur ${number(scoped.grid.total.open)} ouvertes, ${statsPeriodText(period)}.${scoped.grid.outside ? ` ${scoped.grid.outside} nuits d’annonces retirées depuis ne sont pas comptées.` : ''}`} onClick={() => go('SUPPLY', 'CITIES')} />
      <Figure label="Séjours confirmés" value={number(stays.confirmed)} detail={`Séjours payés pendant la période (date du paiement), annulés ensuite compris. ${stays.started} séjour${stays.started > 1 ? 's' : ''} commencé${stays.started > 1 ? 's' : ''} sur la période (date d’arrivée, hors annulés).`} onClick={() => go('STAYS')} />
      <Figure label="Nouveaux locataires" value={number(tenants.newTenants)} detail="Locataires dont le tout premier séjour a commencé pendant la période (jusqu’à aujourd’hui)." onClick={() => go('STAYS')} />
      <Figure label="Taux de retour" value={returnValue} badge={tenants.returnRate.rate !== null && !tenants.returnRate.enough ? 'Petit échantillon' : undefined}
        detail={`${tenants.returnRate.returned} sur ${tenants.returnRate.cohort} : locataires dont le premier séjour s’est terminé il y a plus de ${RETURN_WINDOW_DAYS} jours, revenus dans les ${RETURN_WINDOW_DAYS} jours suivants. Tous temps, indépendant de la période.`} onClick={() => go('STAYS')} />
      <Figure label="Revenus Haven des séjours commencés" value={indicators ? euros(indicators.revenue.cents) : finance === undefined ? '…' : 'Indisponible'}
        detail={indicators ? `Frais de service Haven, après frais remboursés, des ${indicators.revenue.stays} séjours arrivés sur la période (même règle que Finances, à valider par l’expert-comptable).` : canReadFinances ? 'Données financières en cours de chargement ou indisponibles.' : 'Réservé aux rôles qui voient les finances.'}
        onClick={canReadFinances ? () => onOpenFinances() : undefined} />
    </div>

    <Panel title="Activité et occupation" subtitle={`${unit === 'MONTH' ? 'Par mois' : 'Par semaine'}, ${statsPeriodText(period)} · ${scope}. ${OCCUPANCY_DEFINITION}`}
      action={<ExportButton filename={`occupation-${period.from}`} what={unit === 'MONTH' ? 'mois' : 'semaines'} heading={statsHeading('Activité et occupation', period, scope, includeTests)} header={['Début', 'Fin', 'Nuits ouvertes', 'Nuits payées', 'Prélèvement prévu', 'En attente', 'Occupation (%)']}
        rows={groups.map(group => [group.from, group.to, group.open, group.paid, group.scheduled, group.pending, group.rate ?? 'indisponible'])} />}>
      <OccupancyTrend points={toPoints(groups.filter(group => group.from <= today), unit)} label="Taux d’occupation par période" />
      {groups.some(group => group.from > today) && <p className="mt-1 text-xs text-gray-400">La courbe s’arrête aujourd’hui ; les semaines à venir sont plus bas (« Les 4 prochaines semaines »).</p>}
      <details className="mt-3 text-sm"><summary className="cursor-pointer text-gray-500 hover:text-haven-ink">Voir les valeurs exactes</summary><div className="mt-2"><NightsTable first={unit === 'MONTH' ? 'Mois' : 'Semaine du'} rows={groups.map(group => ({ ...group, label: unit === 'MONTH' ? monthName(group.key) : date(group.from) }))} /></div></details>
    </Panel>

    <Panel title="Où agir" subtitle="Quelques constats calculés, à vérifier avant de décider. Pas d’alerte sur une annonce validée depuis moins de 60 jours ni sous 10 recherches.">
      {facts.length ? <ul className="space-y-2">{facts.map(fact => <li key={fact.id}><button type="button" onClick={() => fact.kind === 'LISTING' && fact.listingId ? openDetail(fact.listingId) : fact.kind === 'CITY' ? (setCity(fact.city || ''), go('SUPPLY', 'CITIES')) : go('SUPPLY', 'UPCOMING')}
        className="flex w-full items-center gap-3 rounded-2xl border border-gray-200 p-4 text-left text-sm hover:bg-gray-50"><span className="min-w-0 flex-1"><span className="block font-semibold text-haven-ink">{fact.title}</span><span className="block text-xs text-gray-500">{fact.detail}</span></span><ArrowRight size={16} className="shrink-0 text-gray-400" /></button></li>)}</ul>
        : <p className="text-sm text-gray-500">Rien de particulier à signaler avec les données disponibles.</p>}
      {scoped.totals === null && <p className="mt-2 text-xs text-gray-400">Recherches indisponibles : les constats sur les villes ne sont pas calculés.</p>}
    </Panel>

    <Panel title="Les 4 prochaines semaines" subtitle={`Remplissage connu au ${date(today)}, pas une garantie.`} action={<button type="button" onClick={() => go('SUPPLY', 'UPCOMING')} className="inline-flex items-center gap-1 text-sm font-semibold text-haven-navy underline">Détail sur 12 semaines<ArrowRight size={14} /></button>}>
      <FillMeters rows={toPoints(weeks.map(week => ({ ...week, key: week.from })), 'RANGE')} label="Remplissage connu des 4 prochaines semaines" />
    </Panel>
  </div>;
}

// ---------------------------------------------------------------- Offre et occupation

function Cities({ scoped, period, demand, includeTests, scope, canEditCities, reload, setDemand, showListings }: {
  scoped: Scoped; period: Period; demand: CityDemand[] | null | undefined; includeTests: boolean; scope: string; canEditCities: boolean; reload: () => void; setDemand: (value: CityDemand[]) => void; showListings: (city: string) => void;
}) {
  const [name, setName] = useState('');
  const rows = cityRows({ grid: scoped.grid, active: scoped.active, bookings: scoped.bookings, listings: scoped.listings, period, searches: scoped.totals?.cities || null, demand: demand || null })
    .filter(row => scope === 'toutes les villes' || citySlug(row.name) === citySlug(scope));
  const set = async (city: string, open: boolean) => {
    if (!await askConfirm({ title: open ? `Ouvrir ${city} ?` : `Fermer ${city} ?`, confirmLabel: open ? 'Ouvrir' : 'Fermer', consequences: open ? ['La recherche fonctionne normalement dans cette ville.'] : ['Une recherche dans cette ville affiche « Haven arrive bientôt » et propose la liste d’attente.', 'Les annonces déjà en ligne ne sont pas retirées.'] })) return;
    try { setDemand((await call('/api/admin/growth/cities', { name: city, open })).cities); setName(''); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); reload(); }
  };
  const cell = (value: number | null, suffix = '') => value === null ? <span className="text-gray-400">indisponible</span> : `${number(value)}${suffix}`;
  return <Panel title="Villes et demande" subtitle={`Offre et occupation : ${statsPeriodText(period)}. Recherches enregistrées : même période (recherches, pas des personnes). Liste d’attente : personnes inscrites et pas encore prévenues. Recherches sans résultat : 4 dernières semaines, quelle que soit la période choisie. « 0 » signifie aucune demande mesurée ; « indisponible », donnée absente.`}
    action={<ExportButton filename={`villes-${period.from}`} what="villes" heading={statsHeading('Villes et demande', period, scope, includeTests)} header={['Ville', 'Statut', 'Logements en ligne', 'Chambres actives', 'Nuits ouvertes', 'Nuits réservées', 'Occupation (%)', 'Séjours commencés', 'Recherches (période)', 'Liste d’attente', 'Recherches sans résultat (4 semaines)']}
      rows={rows.map(row => [row.name, row.open === null ? 'inconnu' : row.open ? 'ouverte' : 'fermée', row.homes, row.activeRooms, row.nights.open, booked(row.nights), row.rate ?? 'indisponible', row.stays, row.searches ?? 'indisponible', row.waiting ?? 'indisponible', row.emptySearches ?? 'indisponible'])} />}>
    {canEditCities && <div className="mb-4 flex flex-wrap items-end gap-2"><label className="block text-sm font-semibold text-haven-ink">Ajouter une ville fermée (bientôt)<input value={name} onChange={event => setName(event.target.value)} placeholder="Ex. Nantes" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-normal" /></label><button type="button" disabled={name.trim().length < 2} onClick={() => void set(name.trim(), false)} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink disabled:opacity-40">Ajouter</button></div>}
    {demand === undefined && <p className="mb-2 flex items-center gap-2 text-xs text-gray-400"><Loader2 size={12} className="animate-spin" />Chargement des villes ouvertes et de la liste d’attente…</p>}
    {demand === null && <p className="mb-2 text-xs text-amber-800">Statut des villes, liste d’attente et recherches sans résultat indisponibles.</p>}
    <div className="overflow-x-auto rounded-2xl border border-gray-100"><table className="haven-table haven-table--compact haven-table--stats w-full md:min-w-[46rem] text-sm">
      <thead className="bg-gray-50 text-left text-[11px] uppercase tracking-wide text-gray-500"><tr><th className="p-3">Ville</th><th className="p-3 text-right">Logements</th><th className="p-3 text-right">Chambres actives</th><th className="p-3 text-right">Occupation</th><th className="p-3 text-right">Séjours</th><th className="p-3 text-right">Recherches</th><th className="p-3 text-right">Liste d’attente</th><th className="p-3 text-right">Sans résultat (4 sem.)</th><th className="p-3" /></tr></thead>
      <tbody className="divide-y divide-gray-100">{rows.map(row => <tr key={row.slug}>
        <td data-label="Ville" className="p-3 font-semibold text-haven-ink">{row.name}{row.open === false && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">Fermée</span>}</td>
        <td data-label="Logements" className="p-3 text-right">{number(row.homes)}</td><td data-label="Chambres actives" className="p-3 text-right">{number(row.activeRooms)}</td>
        <td data-label="Occupation" className="p-3 text-right" title={`${booked(row.nights)} réservées / ${row.nights.open} ouvertes`}>{rate(row.rate)}<span className="block whitespace-nowrap text-[11px] text-gray-400">{number(booked(row.nights))} / {number(row.nights.open)}</span></td>
        <td data-label="Séjours" className="p-3 text-right">{number(row.stays)}</td><td data-label="Recherches" className="p-3 text-right">{cell(row.searches)}</td><td data-label="Liste d’attente" className="p-3 text-right">{cell(row.waiting)}</td><td data-label="Sans résultat (4 sem.)" className="p-3 text-right">{cell(row.emptySearches)}</td>
        <td data-label="Actions" className="whitespace-nowrap p-3 text-right">{row.homes > 0 && <button type="button" onClick={() => showListings(row.name)} className="mr-3 text-xs font-semibold underline">Logements</button>}{canEditCities && row.open !== null && <button type="button" onClick={() => void set(row.name, !row.open)} className="text-xs font-semibold underline">{row.open ? 'Fermer' : 'Ouvrir'}</button>}</td>
      </tr>)}
        {!rows.length && <tr><td colSpan={9} className="p-6 text-center text-gray-500">Aucune ville.</td></tr>}</tbody>
    </table></div>
    <p className="mt-3 text-xs text-gray-500">Une ville fermée affiche « Haven arrive bientôt » et la liste d’attente ; les annonces déjà en ligne restent visibles. Les inscrits sont prévenus par e-mail dès qu’une chambre correspond.</p>
  </Panel>;
}

type SortKey = 'title' | 'city' | 'activeRooms' | 'open' | 'booked' | 'rate' | 'stays' | 'meanNights' | 'ageDays';
function Listings({ scoped, period, today, includeTests, scope, onOpen }: { scoped: Scoped; period: Period; today: string; includeTests: boolean; scope: string; onOpen: (id: string) => void }) {
  const [sort, setSort] = useKeptState<{ key: SortKey; up: boolean }>('stats-listing-sort', { key: 'rate', up: true });
  const rows = listingRows({ grid: scoped.grid, active: scoped.active, bookings: scoped.bookings, period, today, views: scoped.totals?.listings || null });
  const value = (row: ListingRow): number | string => ({ title: row.listing.title, city: row.city, activeRooms: row.activeRooms, open: row.nights.open, booked: booked(row.nights), rate: row.rate ?? -1, stays: row.stays, meanNights: row.meanNights ?? -1, ageDays: row.ageDays ?? -1 })[sort.key];
  const sorted = [...rows].sort((a, b) => { const x = value(a), y = value(b); const order = typeof x === 'string' ? x.localeCompare(String(y), 'fr') : x - Number(y); return sort.up ? order : -order; });
  const head = (key: SortKey, label: string, right = true) => <th className={`p-3 ${right ? 'text-right' : ''}`} aria-sort={sort.key === key ? (sort.up ? 'ascending' : 'descending') : 'none'}><button type="button" onClick={() => setSort({ key, up: sort.key === key ? !sort.up : true })} className="font-bold uppercase">{label}{sort.key === key ? (sort.up ? ' ↑' : ' ↓') : ''}</button></th>;
  return <Panel title="Performance par logement" subtitle={`Annonces en ligne, ${statsPeriodText(period)} · ${scope}. Cliquez une ligne pour le détail. Ancienneté : depuis la dernière validation par Haven (date de première mise en ligne non conservée). ${OCCUPANCY_DEFINITION}`}
    action={<ExportButton filename={`logements-${period.from}`} what="logements" heading={statsHeading('Performance par logement', period, scope, includeTests)} header={['Logement', 'Ville', 'Chambres actives', 'Nuits ouvertes', 'Nuits réservées', 'Occupation (%)', 'Séjours commencés', 'Durée moyenne (nuits)', 'Validée depuis (jours)', 'Consultations (période)']}
      rows={sorted.map(row => [row.listing.title, row.city, row.activeRooms, row.nights.open, booked(row.nights), row.rate ?? 'indisponible', row.stays, row.meanNights ?? '', row.ageDays ?? 'inconnue', row.views ?? 'indisponible'])} />}>
    <label className="mb-3 flex items-center gap-2 text-sm font-semibold text-haven-ink md:hidden">Trier par
      <select value={`${sort.key}-${sort.up ? 'up' : 'down'}`} onChange={event => { const [key, way] = event.target.value.split('-'); setSort({ key: key as SortKey, up: way === 'up' }); }} className="h-10 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 font-normal">
        <option value="rate-up">Moins occupés</option><option value="rate-down">Plus occupés</option><option value="stays-down">Plus de séjours</option><option value="ageDays-down">Plus anciens</option><option value="title-up">Nom (A → Z)</option><option value="city-up">Ville (A → Z)</option>
      </select></label>
    <div className="overflow-x-auto rounded-2xl border border-gray-100"><table className="haven-table haven-table--compact haven-table--stats w-full md:min-w-[52rem] text-sm">
      <thead className="bg-gray-50 text-left text-[11px] tracking-wide text-gray-500"><tr>{head('title', 'Logement', false)}{head('city', 'Ville', false)}{head('activeRooms', 'Chambres actives')}{head('open', 'Ouvertes')}{head('booked', 'Réservées')}{head('rate', 'Occupation')}{head('stays', 'Séjours')}{head('meanNights', 'Durée moy.')}{head('ageDays', 'Ancienneté')}</tr></thead>
      <tbody className="divide-y divide-gray-100">{sorted.map(row => { const idle = booked(row.nights) === 0, recent = row.ageDays !== null && row.ageDays < 60; return <tr key={row.listing.id} onClick={() => onOpen(row.listing.id)} className="cursor-pointer hover:bg-gray-50">
        <td data-label="Logement" className="p-3"><button type="button" onClick={() => onOpen(row.listing.id)} className="text-left font-semibold text-haven-ink">{row.listing.title}</button>{idle && !recent && row.nights.open > 0 && <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-haven-red">Aucune réservation</span>}{recent && <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600">Récente</span>}</td>
        <td data-label="Ville" className="p-3 text-gray-600">{row.city}</td><td data-label="Chambres actives" className="p-3 text-right">{number(row.activeRooms)}</td><td data-label="Ouvertes" className="p-3 text-right">{number(row.nights.open)}</td><td data-label="Réservées" className="p-3 text-right">{number(booked(row.nights))}</td>
        <td data-label="Occupation" className={`p-3 text-right font-semibold ${row.rate !== null && row.rate < 20 && !recent ? 'text-haven-red' : 'text-haven-ink'}`}>{rate(row.rate)}</td><td data-label="Séjours" className="p-3 text-right">{number(row.stays)}</td>
        <td data-label="Durée moy." className="p-3 text-right">{row.meanNights === null ? '—' : `${row.meanNights.toLocaleString('fr-FR')} n.`}</td><td data-label="Ancienneté" className="p-3 text-right text-gray-600">{row.ageDays === null ? 'inconnue' : `${row.ageDays} j`}</td>
      </tr>; })}
        {!sorted.length && <tr><td colSpan={9} className="p-6 text-center text-gray-500">Aucune annonce en ligne dans ce périmètre.</td></tr>}</tbody>
    </table></div>
  </Panel>;
}

function Upcoming({ scoped, today, includeTests, scope }: { scoped: Scoped; today: string; includeTests: boolean; scope: string }) {
  const [weeks, setWeeks] = useKeptState('stats-upcoming-weeks', 8);
  const list = upcomingWeeks({ bookings: scoped.bookings, listings: scoped.listings, today, weeks });
  const groups = list.map(week => ({ ...week, key: week.from }));
  return <Panel title="Occupation à venir" subtitle={`Observée le ${date(today)}, sur les ${weeks} prochaines semaines à partir d’aujourd’hui · ${scope}. Capacité ouverte : nuits-chambres des annonces en ligne, hors dates bloquées. Réservé = payé ou prélèvement prévu (séjours de série) ; les demandes en attente sont à part. Ce n’est pas une garantie de remplissage : les semaines lointaines se remplissent souvent plus tard.`}
    action={<div className="flex flex-wrap items-center gap-2">{[4, 8, 12].map(count => <button key={count} type="button" onClick={() => setWeeks(count)} className={chip(weeks === count)}>{count} semaines</button>)}
      <ExportButton filename={`a-venir-${today}`} what="semaines" heading={statsHeading(`Occupation à venir (observée le ${today})`, { from: today, to: addDays(today, weeks * 7) }, scope, includeTests)} header={['Du', 'Au', 'Nuits ouvertes', 'Payées', 'Prélèvement prévu', 'En attente', 'Remplissage connu (%)']} rows={list.map(week => [week.from, week.to, week.open, week.paid, week.scheduled, week.pending, week.rate ?? 'indisponible'])} /></div>}>
    <FillMeters rows={toPoints(groups, 'RANGE')} label="Remplissage connu des semaines à venir" />
    <div className="mt-3"><NightsTable first="Semaine" rows={list.map(week => ({ ...week, label: `${date(week.from, false)} – ${date(week.to, false)}` }))} /></div>
  </Panel>;
}

function Forecast({ scoped, today, finance, includeTests, users, scope, onOpenFinances }: { scoped: Scoped; today: string; finance: FinanceData | null | undefined; includeTests: boolean; users: User[]; scope: string; onOpenFinances: (listingId?: string) => void }) {
  const future = scoped.bookings.filter(booking => booking.status !== 'CANCELLED' && booking.startDate >= today && (booking.paymentStatus === 'PAID' || booking.seriesScheduled || booking.seriesActivatedAt));
  const months = new Map<string, { stays: number; nights: number; paidFeeCents: number; scheduledFeeCents: number; scheduledStays: number }>();
  for (const booking of future) {
    const key = booking.startDate.slice(0, 7), entry = months.get(key) || { stays: 0, nights: 0, paidFeeCents: 0, scheduledFeeCents: 0, scheduledStays: 0 };
    entry.stays += 1; entry.nights += countNights(booking.startDate, booking.endDate);
    if (booking.paymentStatus === 'PAID') entry.paidFeeCents += Math.round(booking.platformFee * 100); else { entry.scheduledFeeCents += Math.round(booking.platformFee * 100); entry.scheduledStays += 1; }
    months.set(key, entry);
  }
  const list = [...months.entries()].sort(([a], [b]) => a.localeCompare(b));
  const name = (id?: string) => { const user = users.find(item => item.id === id); return user ? `${user.firstName} ${user.lastName}` : 'Inconnu'; };
  return <div className="space-y-5">
    <Panel title="Séjours déjà réservés, par mois d’arrivée" subtitle={`Au ${date(today)} · ${scope}. Frais Haven estimés : frais de service prévus à la réservation, avant remboursements éventuels ; « déjà payés » et « prélèvement prévu » (séjours de série pas encore prélevés, donc conditionnels) sont séparés.`}
      action={<ExportButton filename={`previsions-${today}`} what="mois" heading={statsHeading(`Séjours réservés à venir (au ${today})`, null, scope, includeTests)} header={['Mois d’arrivée', 'Séjours', 'Nuits', 'Frais Haven estimés, séjours payés (€)', 'Frais Haven estimés, prélèvement prévu (€)', 'Séjours à prélever']}
        rows={list.map(([month, entry]) => [month, entry.stays, entry.nights, (entry.paidFeeCents / 100).toFixed(2), (entry.scheduledFeeCents / 100).toFixed(2), entry.scheduledStays])} />}>
      {list.length ? <div className="overflow-x-auto rounded-2xl border border-gray-100"><table className="haven-table haven-table--compact haven-table--stats w-full md:min-w-[36rem] text-sm">
        <thead className="bg-gray-50 text-left text-[11px] uppercase tracking-wide text-gray-500"><tr><th className="p-3">Mois</th><th className="p-3 text-right">Séjours</th><th className="p-3 text-right">Nuits</th><th className="p-3 text-right">Frais Haven estimés (payés)</th><th className="p-3 text-right">Dont conditionnels (à prélever)</th></tr></thead>
        <tbody className="divide-y divide-gray-100">{list.map(([month, entry]) => <tr key={month}><td data-label="Mois" className="p-3 font-semibold capitalize text-haven-ink">{monthName(month)}</td><td data-label="Séjours" className="p-3 text-right">{entry.stays}</td><td data-label="Nuits" className="p-3 text-right">{entry.nights}</td><td data-label="Frais Haven (payés)" className="p-3 text-right">{euros(entry.paidFeeCents)}</td><td data-label="Dont à prélever" className="p-3 text-right">{entry.scheduledFeeCents ? `${euros(entry.scheduledFeeCents)} (${entry.scheduledStays})` : '—'}</td></tr>)}</tbody>
      </table></div> : <p className="text-sm text-gray-500">Aucun séjour réservé à venir.</p>}
    </Panel>
    <Panel title="Encaissements prévus et marge par séjour" subtitle="Calendrier des prélèvements à venir et marge directe de chaque séjour payé. La marge directe (frais Haven − frais Stripe − gestes commerciaux − compléments de relogement) n’est pas le bénéfice : les autres charges de l’entreprise (outils, salaires, publicité…) n’y figurent pas. Un frais Stripe pas encore connu est compté comme zéro dans cette liste : la marge y est alors estimée."
      action={<button type="button" onClick={() => onOpenFinances()} className="inline-flex items-center gap-1 text-sm font-semibold text-haven-navy underline">Échéances et opérations dans Finances<ArrowRight size={14} /></button>}>
      {finance === undefined ? <Loader2 size={16} className="animate-spin text-gray-400" /> : finance === null ? <p className="text-sm text-gray-500">Données financières indisponibles.</p>
        : <AdminMargins bookings={scoped.bookings} payments={finance.payments} settlements={finance.settlements.map(item => ({ ...item }))} payouts={finance.payouts} includeTests={includeTests} name={name} title={booking => booking.listingTitle || scoped.listings.find(item => item.id === booking.listingId)?.title || 'Logement'} />}
    </Panel>
  </div>;
}

// ---------------------------------------------------------------- Listing detail

function ListingDetail({ listing, bookings, period, today, views, finance, includeTests, onClose, onOpenListing, onOpenFinances }: {
  listing: Listing; bookings: Booking[]; period: Period; today: string; views: number | null; finance: FinanceData | null | undefined; includeTests: boolean;
  onClose: () => void; onOpenListing: (id: string) => void; onOpenFinances: (listingId?: string) => void;
}) {
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); }; document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); }, [onClose]);
  const own = bookings.filter(booking => booking.listingId === listing.id);
  const months = monthlyOccupancy({ bookings: own, listing, today, before: 6, after: 3 });
  const grid = roomNights({ bookings: own, listings: [listing], period });
  const entry = grid.byListing[0];
  const stays = own.filter(booking => isHeldStay(booking) && booking.startDate >= period.from && booking.startDate < period.to).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const money = finance ? financeIndicators({ bookings: own, payments: finance.payments, settlements: finance.settlements, period, includeTests }) : null;
  return <div className="fixed inset-0 z-[130] flex items-stretch justify-end bg-haven-navy/50 backdrop-blur-sm" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <aside role="dialog" aria-modal="true" aria-label={`Statistiques de ${listing.title}`} className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
      <header className="flex items-start justify-between gap-3 border-b border-gray-100 p-5">
        <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wide text-haven-red">Performance du logement</p><h2 className="mt-0.5 truncate text-xl font-bold text-haven-ink">{listing.title}</h2><p className="text-sm text-gray-500">{listing.city} · {statsPeriodText(period)}</p></div>
        <button type="button" aria-label="Fermer" onClick={onClose} className="rounded-full bg-gray-100 p-3"><X size={18} /></button>
      </header>
      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        <div className="flex flex-wrap gap-2 text-sm">
          <button type="button" onClick={() => onOpenListing(listing.id)} className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 font-semibold text-haven-ink">Fiche du logement<ExternalLink size={12} /></button>
          {finance !== null && <button type="button" onClick={() => onOpenFinances(listing.id)} className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 font-semibold text-haven-ink">Opérations dans Finances<ArrowRight size={12} /></button>}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[['Occupation', rate(entry ? occupancyRate(entry) : null)], ['Nuits réservées / ouvertes', entry ? `${booked(entry)} / ${entry.open}` : 'hors ligne'], ['Séjours commencés', String(stays.length)], ['Consultations de l’annonce', views === null ? 'indisponible' : number(views)]].map(([label, value]) =>
            <div key={label} className="rounded-xl border border-gray-100 p-3"><p className="text-xs text-gray-500">{label}</p><p className="mt-1 font-bold text-haven-ink">{value}</p></div>)}
        </div>
        <p className="text-xs text-gray-500">Consultations : une par visite (mesure d’audience) ; séjours : réservations payées. Systèmes différents : aucun taux n’est calculé entre les deux.</p>
        <section><h3 className="mb-2 font-bold text-haven-ink">Occupation par mois</h3>{entry ? <>
          <OccupancyTrend todayKey={`${today.slice(0, 7)}-01`} points={toPoints(months, 'MONTH')} label={`Occupation mensuelle de ${listing.title}`} />
          <p className="mt-1 text-xs text-gray-400">Six mois passés, le mois en cours et trois mois à venir (déjà réservés). Avant la dernière validation, seules les nuits réservées sont comptées comme ouvertes.</p></> : <p className="text-sm text-gray-500">Annonce hors ligne : capacité non calculée.</p>}</section>
        {entry && <section><h3 className="mb-2 font-bold text-haven-ink">Chambres</h3><NightsTable first="Chambre" rows={entry.rooms.map(room => ({ ...room, label: room.name, rate: occupancyRate(room) }))} /></section>}
        <section><h3 className="mb-2 font-bold text-haven-ink">Séjours commencés sur la période</h3>{stays.length ? <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100 text-sm">{stays.map(booking => <li key={booking.id} className="flex justify-between gap-3 p-3"><span>{booking.roomName || 'Chambre'} · du {date(booking.startDate, false)} au {date(booking.endDate, false)}{booking.seriesId ? ' · série' : ''}</span><span className="text-gray-500">{countNights(booking.startDate, booking.endDate)} nuits</span></li>)}</ul> : <p className="text-sm text-gray-500">Aucun.</p>}</section>
        <section className="rounded-2xl border border-gray-100 p-4 text-sm"><h3 className="mb-1 font-bold text-haven-ink">Revenus Haven</h3>
          {money ? <><p>Frais Haven des séjours commencés : <strong>{euros(money.revenue.cents)}</strong></p><p>Marge directe : <strong>{euros(money.margin.cents)}</strong>{money.margin.complete ? '' : ` (estimée : ${money.margin.unknownFees} frais Stripe pas encore connu${money.margin.unknownFees > 1 ? 's' : ''})`}</p><p className="mt-1 text-xs text-gray-500">Mêmes règles que Finances. La marge directe n’est pas un bénéfice.</p></>
            : <p className="text-gray-500">{finance === undefined ? 'Chargement…' : 'Indisponible (réservé aux rôles qui voient les finances).'}</p>}
        </section>
      </div>
    </aside>
  </div>;
}

// ---------------------------------------------------------------- Locataires et réservations

function Stays({ scoped, period, today, includeTests, scope }: { scoped: Scoped; period: Period; today: string; includeTests: boolean; scope: string }) {
  const stays = stayStats({ bookings: scoped.bookings, period });
  const tenants = tenantStats({ bookings: scoped.bookings, period, today });
  const nightsInPeriod = booked(scoped.grid.total);
  const fig = (label: string, value: string, detail: string) => <div className="rounded-2xl border border-gray-100 p-4"><p className="text-sm text-gray-500">{label}</p><p className="mt-1 text-2xl font-bold text-haven-ink">{value}</p><p className="mt-1 text-xs leading-relaxed text-gray-500">{detail}</p></div>;
  const days = (value: number | null) => value === null ? '—' : `${value.toLocaleString('fr-FR')} j`;
  return <div className="space-y-6">
    <Panel title="Séjours" subtitle={`${statsPeriodText(period)} · ${scope}`}
      action={<ExportButton filename={`sejours-${period.from}`} what="indicateurs" heading={statsHeading('Locataires et réservations', period, scope, includeTests)} header={['Indicateur', 'Valeur', 'Définition']}
        rows={[['Séjours confirmés', stays.confirmed, 'payés pendant la période (date du paiement)'], ['Séjours commencés', stays.started, 'arrivée pendant la période, hors annulés'], ['Nuits réservées pendant la période', nightsInPeriod, 'nuits-chambres payées ou à prélèvement prévu qui ont lieu pendant la période'],
          ['Durée moyenne (nuits)', stays.nights.mean ?? '', 'séjours commencés'], ['Durée médiane (nuits)', stays.nights.median ?? '', 'séjours commencés'], ...stays.nights.buckets.map(bucket => [bucket.label, bucket.count, 'séjours commencés']),
          ['Séjours récurrents', stays.recurring.stays, 'séjours commencés faisant partie d’une série'], ['Séries', stays.recurring.series, 'séries ayant au moins un séjour commencé'], ['Séjours composant ces séries', stays.recurring.seriesStays, 'tous les séjours non annulés de ces séries'],
          ['Délai moyen réservation → arrivée (jours)', stays.lead.mean ?? '', 'séjours commencés'], ['Annulations', stays.cancellation.cancelled, 'séjours payés avec arrivée dans la période, annulés ensuite'], ['Taux d’annulation (%)', stays.cancellation.rate ?? 'indisponible', `sur ${stays.cancellation.population} séjours payés avec arrivée dans la période`],
          ['Nouveaux locataires', tenants.newTenants, 'premier séjour commencé pendant la période'], ['Locataires ayant séjourné', tenants.present, 'au moins une nuit pendant la période'], ['Dont 2 séjours ou plus', tenants.twoOrMore, 'séjours commencés jusqu’à la fin de la période'],
          ['Taux de retour (%)', tenants.returnRate.rate ?? 'indisponible', `${tenants.returnRate.returned} sur ${tenants.returnRate.cohort}, fenêtre ${RETURN_WINDOW_DAYS} jours, tous temps`]]} />}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {fig('Séjours confirmés', number(stays.confirmed), 'Payés pendant la période (date du paiement), annulés ensuite compris.')}
        {fig('Séjours commencés', number(stays.started), 'Arrivée pendant la période (date d’arrivée), hors annulés et non-présentations.')}
        {fig('Nuits pendant la période', number(nightsInPeriod), 'Nuits-chambres réservées qui ont lieu pendant la période, quel que soit le jour d’arrivée du séjour.')}
        {fig('Durée', stays.nights.mean === null ? '—' : `${stays.nights.mean.toLocaleString('fr-FR')} nuits`, `Moyenne des séjours commencés ; médiane ${stays.nights.median === null ? '—' : `${stays.nights.median.toLocaleString('fr-FR')} nuits`}.`)}
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <div><p className="mb-3 text-sm font-semibold text-haven-ink">Séjours commencés par durée</p><BarList rows={stays.nights.buckets.map(bucket => ({ label: bucket.label, count: bucket.count }))} total={stays.started} empty="Aucun séjour commencé sur la période." /></div>
        <div className="space-y-3 text-sm">
          <p className="font-semibold text-haven-ink">Récurrence</p>
          <p>{stays.recurring.share === null ? 'Aucun séjour commencé.' : <><strong>{stays.recurring.share} %</strong> des séjours commencés font partie d’une série ({stays.recurring.stays} séjour{stays.recurring.stays > 1 ? 's' : ''}).</>}</p>
          <p className="text-gray-600">{stays.recurring.series} série{stays.recurring.series > 1 ? 's' : ''} concernée{stays.recurring.series > 1 ? 's' : ''}, {stays.recurring.seriesStays} séjour{stays.recurring.seriesStays > 1 ? 's' : ''} au total dans ces séries (non annulés), {stays.recurring.tenants} locataire{stays.recurring.tenants > 1 ? 's' : ''} distinct{stays.recurring.tenants > 1 ? 's' : ''}.</p>
          <p className="font-semibold text-haven-ink">Délai entre réservation et arrivée</p>
          <p className="text-gray-600">Moyenne {days(stays.lead.mean)}, médiane {days(stays.lead.median)} ({stays.lead.counted} séjour{stays.lead.counted > 1 ? 's' : ''} commencé{stays.lead.counted > 1 ? 's' : ''} ; pour une série, date de création de la série).</p>
          <p className="font-semibold text-haven-ink">Annulations</p>
          <p className="text-gray-600">{stays.cancellation.rate === null ? 'Aucun séjour payé avec arrivée dans la période.' : <><strong className="text-haven-ink">{rate(stays.cancellation.rate)}</strong> : {stays.cancellation.cancelled} annulé{stays.cancellation.cancelled > 1 ? 's' : ''} sur {stays.cancellation.population} séjours payés dont l’arrivée tombe dans la période.</>} Les réservations jamais payées ne sont pas comptées. {stays.cancellation.datedInPeriod} annulation{stays.cancellation.datedInPeriod > 1 ? 's' : ''} enregistrée{stays.cancellation.datedInPeriod > 1 ? 's' : ''} pendant la période (date de l’annulation).</p>
        </div>
      </div>
    </Panel>
    <Panel title="Locataires et fidélisation" subtitle={`${statsPeriodText(period)} · ${scope}. Aucune donnée personnelle supplémentaire n’est collectée.`}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {fig('Nouveaux locataires', number(tenants.newTenants), 'Premier séjour de leur histoire commencé pendant la période.')}
        {fig('Locataires ayant séjourné', number(tenants.present), `Au moins une nuit pendant la période. ${tenants.twoOrMore} avec 2 séjours ou plus (jusqu’à la fin de la période).`)}
        {fig('Séjours par locataire', tenants.staysPerTenant === null ? '—' : tenants.staysPerTenant.toLocaleString('fr-FR'), `Moyenne, pour les locataires ayant séjourné. ${tenants.usingSeries} d’entre eux ont réservé en récurrence.`)}
        {fig('Taux de retour', tenants.returnRate.rate === null ? 'Indisponible' : `${tenants.returnRate.rate} %`, `${tenants.returnRate.returned} sur ${tenants.returnRate.cohort} locataires dont le premier séjour s’est terminé il y a plus de ${RETURN_WINDOW_DAYS} jours, revenus dans les ${RETURN_WINDOW_DAYS} jours.${tenants.returnRate.enough ? '' : ' Échantillon trop petit (moins de 10) pour en tirer une conclusion.'} Les clients récents, qui n’ont pas encore eu le temps de revenir, sont exclus.`)}
      </div>
    </Panel>
  </div>;
}

