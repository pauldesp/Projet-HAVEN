import type { Booking, Listing } from '../types';
import { countNights } from './stay';
import { citySlug } from './growth';
import { isTestBooking } from './financeOverview';

/**
 * Statistiques (refonte du 9 décembre) — pure calculations shared by the cards, charts and exports, so that they all use
 * the same filters and definitions.
 *
 * Definitions
 * - A period is [from, to): `to` is excluded. Dates are calendar days (French time on Paul's computer).
 * - Room-night: one room for one night. A night belongs to the day of arrival (night of 3 → 4 December = 3 December).
 * - Open room-night: a room of a listing online today (validated, visible, not suspended), on a day on or after its last
 *   validation by Haven, and not blocked by the owner. A night already booked is always open (the booking proves it).
 *   Listings withdrawn since are not counted: their past opening dates are not kept.
 * - Booked room-night: a night of a paid stay, or of a series stay held until its charge (« prélèvement prévu »).
 *   Requests still waiting (payment or owner) are shown apart and never counted as booked.
 * - Occupancy = booked ÷ open room-nights. No open night → occupancy unavailable (null), never 0 %.
 */
export type Period = { from: string; to: string };
export type NightState = 'PAID' | 'SCHEDULED' | 'PENDING';
export type PresetKey = 'D7' | 'D30' | 'MONTH' | 'QUARTER' | 'YEAR';

const DAY = 86_400_000;
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);
export const daysOf = (period: Period) => { const list: string[] = []; for (let day = period.from; day < period.to; day = addDays(day, 1)) list.push(day); return list; };
const inPeriod = (date: string | undefined | null, period: Period) => Boolean(date) && date!.slice(0, 10) >= period.from && date!.slice(0, 10) < period.to;

export function statsPeriods(today: string): Record<PresetKey, { label: string; period: Period }> {
  const [year, month] = today.split('-').map(Number);
  const first = (y: number, m: number) => new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10);
  const quarter = Math.floor((month - 1) / 3) * 3 + 1;
  return {
    D7: { label: '7 jours', period: { from: addDays(today, -6), to: addDays(today, 1) } },
    D30: { label: '30 jours', period: { from: addDays(today, -29), to: addDays(today, 1) } },
    MONTH: { label: 'Mois en cours', period: { from: first(year, month), to: first(year, month + 1) } },
    QUARTER: { label: 'Trimestre en cours', period: { from: first(year, quarter), to: first(year, quarter + 3) } },
    YEAR: { label: 'Année en cours', period: { from: `${year}-01-01`, to: `${year + 1}-01-01` } },
  };
}

export const isOnline = (listing: Listing) => listing.status === 'APPROVED' && !listing.awaitingPayouts && !listing.suspendedByHaven;
/** First day counted as open: the last validation by Haven (the original publication date is not kept). */
export const openSince = (listing: Listing) => listing.reviewedAt ? listing.reviewedAt.slice(0, 10) : null;

/** What a booking makes of its nights: paid, held for a later charge, waiting, or nothing (cancelled, released). */
export function nightState(booking: Booking): NightState | null {
  if (booking.status === 'CANCELLED') return null;
  if (booking.paymentStatus === 'PAID') return 'PAID';
  if (booking.seriesScheduled || booking.seriesActivatedAt) return 'SCHEDULED';
  if (booking.status === 'PENDING') return 'PENDING';
  return null;
}
const counted = (booking: Booking, includeTests: boolean) => includeTests || !isTestBooking(booking);
/** A paid stay that took place (or will): not cancelled, not a no-show. */
export const isHeldStay = (booking: Booking) => booking.status !== 'CANCELLED' && booking.paymentStatus === 'PAID' && !booking.noShow;

export type Filters = { includeTests: boolean; city?: string; listingId?: string };
const sameCity = (a?: string, b?: string) => citySlug(a) === citySlug(b);
export function filterListings(listings: Listing[], filters: Filters) {
  return listings.filter(listing => (!filters.city || sameCity(listing.city, filters.city)) && (!filters.listingId || listing.id === filters.listingId));
}
export function filterBookings(bookings: Booking[], listings: Listing[], filters: Filters) {
  const cityOf = new Map(listings.map(listing => [listing.id, listing.city]));
  return bookings.filter(booking => counted(booking, filters.includeTests) && (!filters.listingId || booking.listingId === filters.listingId)
    && (!filters.city || sameCity(cityOf.get(booking.listingId) || booking.listing?.city, filters.city)));
}

// ---------------------------------------------------------------- Room-nights

export type Nights = { open: number; paid: number; scheduled: number; pending: number };
const emptyNights = (): Nights => ({ open: 0, paid: 0, scheduled: 0, pending: 0 });
export const booked = (nights: Nights) => nights.paid + nights.scheduled;
export const occupancyRate = (nights: Nights): number | null => nights.open > 0 ? Math.round(booked(nights) / nights.open * 1000) / 10 : null;
const add = (target: Nights, value: Nights) => { target.open += value.open; target.paid += value.paid; target.scheduled += value.scheduled; target.pending += value.pending; };

export type RoomNights = Nights & { roomId: string; name: string };
export type ListingNights = Nights & { listing: Listing; rooms: RoomNights[]; since: string | null };
export type Grid = { total: Nights; byDay: Map<string, Nights>; byListing: ListingNights[]; outside: number };

/**
 * Room-nights of the online listings over a period. `outside`: booked nights of listings not online any more, left out
 * of both sides of the ratio because their opening dates are unknown.
 */
export function roomNights(input: { bookings: Booking[]; listings: Listing[]; period: Period }): Grid {
  const days = daysOf(input.period);
  const byRoom = new Map<string, { start: string; end: string; until?: string; state: NightState }[]>();
  for (const booking of input.bookings) {
    const state = nightState(booking);
    if (!state || booking.endDate <= input.period.from || booking.startDate >= input.period.to) continue;
    const key = `${booking.listingId}|${booking.roomId}`;
    const list = byRoom.get(key) || [];
    list.push({ start: booking.startDate, end: booking.endDate, until: booking.noShow?.releasedFrom, state });
    byRoom.set(key, list);
  }
  const total = emptyNights(), byDay = new Map(days.map(day => [day, emptyNights()]));
  const byListing: ListingNights[] = [];
  const onlineIds = new Set<string>();
  for (const listing of input.listings) {
    if (!isOnline(listing)) continue;
    onlineIds.add(listing.id);
    const since = openSince(listing);
    const listingBlocked = new Set(listing.blockedDates || []);
    const entry: ListingNights = { ...emptyNights(), listing, rooms: [], since };
    for (const room of listing.rooms || []) {
      const blocked = new Set(room.blockedDates || []);
      const stays = byRoom.get(`${listing.id}|${room.id}`) || [];
      const roomEntry: RoomNights = { ...emptyNights(), roomId: room.id, name: room.name || 'Chambre' };
      for (const day of days) {
        const stay = stays.find(item => item.start <= day && item.end > day && (!item.until || day < item.until));
        const night = emptyNights();
        if (stay) { night.open = 1; if (stay.state === 'PAID') night.paid = 1; else if (stay.state === 'SCHEDULED') night.scheduled = 1; else night.pending = 1; }
        else if ((!since || day >= since) && !blocked.has(day) && !listingBlocked.has(day)) night.open = 1;
        add(roomEntry, night); add(byDay.get(day)!, night);
      }
      add(entry, roomEntry); entry.rooms.push(roomEntry);
    }
    add(total, entry); byListing.push(entry);
  }
  let outside = 0;
  for (const booking of input.bookings) {
    if (onlineIds.has(booking.listingId)) continue;
    const state = nightState(booking);
    if (state === 'PAID' || state === 'SCHEDULED') outside += days.filter(day => booking.startDate <= day && booking.endDate > day).length;
  }
  return { total, byDay, byListing, outside };
}

/** Days grouped by week (from Monday) or by month, for the activity chart. */
export function groupNights(byDay: Map<string, Nights>, unit: 'WEEK' | 'MONTH') {
  const groups = new Map<string, Nights & { key: string; from: string; to: string }>();
  for (const [day, nights] of byDay) {
    const key = unit === 'MONTH' ? `${day.slice(0, 7)}-01` : addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
    const group = groups.get(key) || { ...emptyNights(), key, from: day, to: day };
    add(group, nights); group.to = day; groups.set(key, group);
    if (day < group.from) group.from = day;
  }
  return [...groups.values()].sort((a, b) => a.key.localeCompare(b.key)).map(group => ({ ...group, rate: occupancyRate(group) }));
}

/** Active room: online listing, with at least one night open to booking in the next 30 days (not blocked). */
export function activeRooms(listings: Listing[], bookings: Booking[], today: string) {
  const grid = roomNights({ bookings, listings, period: { from: today, to: addDays(today, 30) } });
  const rooms = grid.byListing.flatMap(entry => entry.rooms.filter(room => room.open > 0).map(room => ({ listing: entry.listing, room })));
  const perListing = new Map<string, number>();
  for (const item of rooms) perListing.set(item.listing.id, (perListing.get(item.listing.id) || 0) + 1);
  return { rooms: rooms.length, listings: perListing.size, perListing, onlineListings: grid.byListing.length };
}

// ---------------------------------------------------------------- Stays and tenants

const median = (values: number[]) => { if (!values.length) return null; const sorted = [...values].sort((a, b) => a - b); const middle = Math.floor(sorted.length / 2); return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2; };
const mean = (values: number[]) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10 : null;
export const DURATION_BUCKETS = [{ key: 'W1', label: 'Une semaine ou moins (1 à 7 nuits)', max: 7 }, { key: 'W2', label: 'Deux semaines (8 à 14 nuits)', max: 14 }, { key: 'W4', label: 'Trois à quatre semaines (15 à 28 nuits)', max: 28 }, { key: 'MORE', label: 'Plus de quatre semaines (29 nuits et plus)', max: Infinity }] as const;

export function stayStats(input: { bookings: Booking[]; period: Period }) {
  const { bookings, period } = input;
  const paidInPeriod = bookings.filter(booking => booking.paymentStatus === 'PAID' && inPeriod(booking.paidAt, period));
  const started = bookings.filter(booking => isHeldStay(booking) && inPeriod(booking.startDate, period));
  const nights = started.map(booking => countNights(booking.startDate, booking.endDate)).filter(value => value > 0);
  const buckets = DURATION_BUCKETS.map(bucket => ({ ...bucket, count: 0 }));
  for (const value of nights) buckets.find(bucket => value <= bucket.max)!.count += 1;
  const inSeries = started.filter(booking => booking.seriesId);
  const seriesIds = new Set(inSeries.map(booking => booking.seriesId!));
  const seriesStays = bookings.filter(booking => booking.seriesId && seriesIds.has(booking.seriesId) && booking.status !== 'CANCELLED');
  const leads = started.map(booking => booking.createdAt ? Math.round((Date.parse(`${booking.startDate}T12:00:00Z`) - Date.parse(booking.createdAt)) / DAY) : NaN).filter(value => Number.isFinite(value) && value >= 0);
  // Cancellation: stays paid, arriving in the period (date of reference: the arrival), cancelled afterwards.
  const paidArriving = bookings.filter(booking => booking.paymentStatus === 'PAID' && inPeriod(booking.startDate, period));
  const cancelled = paidArriving.filter(booking => booking.status === 'CANCELLED');
  const cancelledDuring = bookings.filter(booking => booking.status === 'CANCELLED' && inPeriod(booking.cancellation?.cancelledAt, period));
  return {
    confirmed: paidInPeriod.length, started: started.length,
    nights: { mean: mean(nights), median: median(nights), buckets },
    recurring: { stays: inSeries.length, share: started.length ? Math.round(inSeries.length / started.length * 100) : null, series: seriesIds.size, seriesStays: seriesStays.length, tenants: new Set(inSeries.map(booking => booking.tenantId)).size },
    lead: { mean: mean(leads), median: median(leads), counted: leads.length },
    cancellation: { population: paidArriving.length, cancelled: cancelled.length, rate: paidArriving.length ? Math.round(cancelled.length / paidArriving.length * 1000) / 10 : null, datedInPeriod: cancelledDuring.length },
  };
}

export const RETURN_WINDOW_DAYS = 90;
/**
 * Tenants. Return rate (descriptive, all time, independent of the period): among the tenants whose first stay ended at
 * least 90 days ago, the share who started another stay within 90 days of that departure. Recent tenants, who have not
 * had the time to come back, are left out.
 */
export function tenantStats(input: { bookings: Booking[]; period: Period; today: string }) {
  const held = input.bookings.filter(isHeldStay).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const byTenant = new Map<string, Booking[]>();
  for (const booking of held) byTenant.set(booking.tenantId, [...(byTenant.get(booking.tenantId) || []), booking]);
  const present = [...byTenant.entries()].filter(([, stays]) => stays.some(stay => stay.startDate < input.period.to && stay.endDate > input.period.from));
  const upToEnd = (stays: Booking[]) => stays.filter(stay => stay.startDate < input.period.to);
  const newTenants = [...byTenant.values()].filter(stays => inPeriod(stays[0].startDate, input.period) && stays[0].startDate <= input.today).length;
  const cutoff = addDays(input.today, -RETURN_WINDOW_DAYS);
  const cohort = [...byTenant.values()].filter(stays => stays[0].endDate <= cutoff);
  const returned = cohort.filter(stays => stays.slice(1).some(stay => stay.startDate >= stays[0].endDate && stay.startDate <= addDays(stays[0].endDate, RETURN_WINDOW_DAYS)));
  return {
    present: present.length, newTenants,
    twoOrMore: present.filter(([, stays]) => upToEnd(stays).length >= 2).length,
    staysPerTenant: present.length ? Math.round(present.reduce((sum, [, stays]) => sum + upToEnd(stays).length, 0) / present.length * 10) / 10 : null,
    usingSeries: present.filter(([, stays]) => stays.some(stay => stay.seriesId)).length,
    returnRate: { cohort: cohort.length, returned: returned.length, rate: cohort.length ? Math.round(returned.length / cohort.length * 100) : null, enough: cohort.length >= 10 },
  };
}

// ---------------------------------------------------------------- Cities, listings, where to act

export type CityDemand = { slug: string; name: string; open: boolean; homes: number; rooms: number; waiting: number; emptySearches: number };
export type CityRow = { slug: string; name: string; open: boolean | null; homes: number; activeRooms: number; nights: Nights; rate: number | null; stays: number; searches: number | null; waiting: number | null; emptySearches: number | null };

/** One line per city: supply and occupancy (period), stays started (period), searches (period), waiting list and searches without result (4 weeks). */
export function cityRows(input: { grid: Grid; active: ReturnType<typeof activeRooms>; bookings: Booking[]; listings: Listing[]; period: Period; searches: Record<string, number> | null; demand: CityDemand[] | null }): CityRow[] {
  const rows = new Map<string, CityRow>();
  const row = (name: string) => { const slug = citySlug(name); if (!slug) return null; if (!rows.has(slug)) rows.set(slug, { slug, name, open: null, homes: 0, activeRooms: 0, nights: emptyNights(), rate: null, stays: 0, searches: input.searches ? 0 : null, waiting: input.demand ? 0 : null, emptySearches: input.demand ? 0 : null }); return rows.get(slug)!; };
  for (const entry of input.grid.byListing) { const item = row(entry.listing.city); if (!item) continue; item.homes += 1; add(item.nights, entry); item.activeRooms += input.active.perListing.get(entry.listing.id) || 0; }
  const cityOf = new Map(input.listings.map(listing => [listing.id, listing.city]));
  for (const booking of input.bookings) if (isHeldStay(booking) && inPeriod(booking.startDate, input.period)) { const item = row(cityOf.get(booking.listingId) || booking.listing?.city || ''); if (item) item.stays += 1; }
  for (const [city, count] of Object.entries(input.searches || {})) { const item = row(city); if (item) item.searches = (item.searches || 0) + count; }
  for (const city of input.demand || []) { const item = row(city.name); if (!item) continue; item.open = city.open; item.name = city.name; item.waiting = city.waiting; item.emptySearches = city.emptySearches; }
  return [...rows.values()].map(item => ({ ...item, rate: occupancyRate(item.nights) })).sort((a, b) => b.activeRooms - a.activeRooms || (b.searches || 0) - (a.searches || 0) || a.name.localeCompare(b.name, 'fr'));
}

export type ListingRow = { listing: Listing; city: string; activeRooms: number; nights: Nights; rate: number | null; stays: number; meanNights: number | null; since: string | null; ageDays: number | null; views: number | null };
export function listingRows(input: { grid: Grid; active: ReturnType<typeof activeRooms>; bookings: Booking[]; period: Period; today: string; views: Record<string, number> | null }): ListingRow[] {
  return input.grid.byListing.map(entry => {
    const stays = input.bookings.filter(booking => booking.listingId === entry.listing.id && isHeldStay(booking) && inPeriod(booking.startDate, input.period));
    const nights = stays.map(booking => countNights(booking.startDate, booking.endDate)).filter(Boolean);
    return { listing: entry.listing, city: entry.listing.city, activeRooms: input.active.perListing.get(entry.listing.id) || 0, nights: entry, rate: occupancyRate(entry), stays: stays.length, meanNights: mean(nights),
      since: entry.since, ageDays: entry.since ? Math.round((Date.parse(`${input.today}T12:00:00Z`) - Date.parse(`${entry.since}T12:00:00Z`)) / DAY) : null, views: input.views ? input.views[entry.listing.id] || 0 : null };
  });
}

/** Occupancy of one listing month by month (past and already booked future). */
export function monthlyOccupancy(input: { bookings: Booking[]; listing: Listing; today: string; before: number; after: number }) {
  const [year, month] = input.today.split('-').map(Number);
  const first = (offset: number) => new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10);
  const grid = roomNights({ bookings: input.bookings.filter(booking => booking.listingId === input.listing.id), listings: [input.listing], period: { from: first(-input.before), to: first(input.after + 1) } });
  return groupNights(grid.byDay, 'MONTH');
}

export const MIN_SEARCHES = 10;
export const MIN_AGE_DAYS = 60;
export type Fact = { id: string; kind: 'CITY' | 'LISTING' | 'ARRIVALS'; title: string; detail: string; listingId?: string; city?: string };

/** A few facts worth a look; never on small samples or on listings too recent to judge. */
export function whereToAct(input: { cities: CityRow[]; rows60: ListingRow[]; upcoming60: Map<string, number>; arrivals7: number; searchPeriodLabel: string }): Fact[] {
  const facts: Fact[] = [];
  for (const city of input.cities) {
    if (city.searches !== null && city.searches >= MIN_SEARCHES && city.activeRooms <= 2) facts.push({ id: `city-${city.slug}`, kind: 'CITY', city: city.name, title: `${city.name} : ${city.searches} recherches, ${city.activeRooms} chambre${city.activeRooms > 1 ? 's' : ''} active${city.activeRooms > 1 ? 's' : ''}`,
      detail: `Recherches enregistrées ${input.searchPeriodLabel} (une même personne peut chercher plusieurs fois).${city.open === false ? ' Ville fermée.' : ''} Piste de prospection, pas la preuve d’un manque d’offre.` });
    else if (city.emptySearches !== null && city.emptySearches >= MIN_SEARCHES) facts.push({ id: `empty-${city.slug}`, kind: 'CITY', city: city.name, title: `${city.name} : ${city.emptySearches} recherches sans résultat`, detail: 'Sur les 4 dernières semaines (une même personne peut chercher plusieurs fois).' });
  }
  for (const row of input.rows60) {
    if (row.ageDays === null || row.ageDays < MIN_AGE_DAYS || row.nights.open < 30) continue;
    const ahead = input.upcoming60.get(row.listing.id) || 0;
    if (booked(row.nights) === 0 && ahead === 0) facts.push({ id: `idle-${row.listing.id}`, kind: 'LISTING', listingId: row.listing.id, title: `${row.listing.title} : aucune réservation`, detail: `Aucune nuit réservée sur les 60 derniers jours ni sur les 60 prochains (${row.nights.open} nuits-chambres ouvertes ; validée il y a ${row.ageDays} jours).` });
    else if (row.rate !== null && row.rate < 20) facts.push({ id: `low-${row.listing.id}`, kind: 'LISTING', listingId: row.listing.id, title: `${row.listing.title} : ${row.rate.toLocaleString('fr-FR')} % d’occupation`, detail: `${booked(row.nights)} nuits réservées sur ${row.nights.open} ouvertes, 60 derniers jours ; ${ahead} nuit${ahead > 1 ? 's' : ''} déjà réservée${ahead > 1 ? 's' : ''} sur les 60 prochains.` });
  }
  if (input.arrivals7) facts.push({ id: 'arrivals', kind: 'ARRIVALS', title: `${input.arrivals7} arrivée${input.arrivals7 > 1 ? 's' : ''} dans les 7 prochains jours`, detail: 'Séjours payés ou à prélèvement prévu.' });
  return facts.slice(0, 8);
}

/** Weeks ahead from today: open capacity, booked (paid / charge planned) and waiting nights, known fill rate. */
export function upcomingWeeks(input: { bookings: Booking[]; listings: Listing[]; today: string; weeks: number }) {
  const grid = roomNights({ bookings: input.bookings, listings: input.listings, period: { from: input.today, to: addDays(input.today, input.weeks * 7) } });
  return Array.from({ length: input.weeks }, (_, index) => {
    const from = addDays(input.today, index * 7), nights = emptyNights();
    for (let day = 0; day < 7; day += 1) { const value = grid.byDay.get(addDays(from, day)); if (value) add(nights, value); }
    return { from, to: addDays(from, 6), ...nights, rate: occupancyRate(nights) };
  });
}

export function statsHeading(what: string, period: Period | null, scope: string, includeTests: boolean, now = new Date()) {
  return [`Haven · ${what}`, period ? `Période : du ${period.from} au ${addDays(period.to, -1)} inclus` : 'Période : voir le titre', `Périmètre : ${scope}`, `Généré le ${now.toISOString().slice(0, 16).replace('T', ' ')} (UTC)`, includeTests ? 'Données de test incluses' : 'Données de test exclues'];
}
