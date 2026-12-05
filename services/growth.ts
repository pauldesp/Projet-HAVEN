import type { Booking, Listing } from '../types';
import { countNights } from './stay';

/**
 * Lot 8 (Paul, 5 December 2026): discounts and referral always come out of Haven's fee (the owner's share never
 * goes down), waiting list on searches without results, alerts to the team, statistics by period and home.
 */
export type PromoKind = 'PERCENT' | 'AMOUNT';
export interface PromoCode { code: string; kind: PromoKind; value: number; startsAt: string; endsAt: string; maxUses: number | null; uses: number; active: boolean; partnerId?: string; note?: string }

export const normalizeCode = (value: unknown) => String(value || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);

/** Why a code cannot be used, or null. */
export function promoProblem(promo: PromoCode | undefined, today: string, alreadyUsedByMember: boolean) {
  if (!promo || !promo.active) return 'Ce code n’existe pas ou n’est plus actif.';
  if (today < promo.startsAt) return 'Ce code n’est pas encore valable.';
  if (today > promo.endsAt) return 'Ce code a expiré.';
  if (promo.maxUses !== null && promo.uses >= promo.maxUses) return 'Ce code a atteint son nombre d’utilisations.';
  if (alreadyUsedByMember) return 'Vous avez déjà utilisé ce code.';
  return null;
}

/** The discount never goes beyond Haven's fee: a code first, then the member's credit, on what is left of the fee. */
export function discountOnFee(feeCents: number, promo: Pick<PromoCode, 'kind' | 'value'> | null, creditCents: number) {
  const fromPromo = !promo ? 0 : promo.kind === 'PERCENT' ? Math.round(feeCents * Math.min(100, Math.max(0, promo.value)) / 100) : Math.min(feeCents, Math.max(0, Math.round(promo.value)));
  const promoCents = Math.min(feeCents, fromPromo);
  const credit = Math.min(feeCents - promoCents, Math.max(0, creditCents));
  return { promoCents, creditCents: credit, totalCents: promoCents + credit };
}

export const citySlug = (value: unknown) => String(value || '').toLocaleLowerCase('fr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

/** A waiting-list entry matches a published home in its city (and, with dates, a room free for them). */
export function waitlistMatches(entry: { city: string; startDate?: string; endDate?: string }, listings: Pick<Listing, 'id' | 'city' | 'status'>[], isFree: (listingId: string, start: string, end: string) => boolean) {
  return listings.filter(listing => listing.status === 'APPROVED' && citySlug(listing.city) === citySlug(entry.city) && (!entry.startDate || !entry.endDate || isFree(listing.id, entry.startDate, entry.endDate)));
}

// ---- Alerts to the team ----
const HOUR = 3_600_000;
const held = (booking: Booking) => booking.status !== 'CANCELLED' && booking.paymentStatus === 'PAID' && !booking.noShow;

/** No arrival report 24 h after arrival, or no departure report 24 h after departure (stays of the last 30 days). */
export function missingInventories(bookings: Booking[], now = Date.now()) {
  const alerts: { bookingId: string; kind: 'IN' | 'OUT' }[] = [];
  for (const booking of bookings) {
    if (!held(booking)) continue;
    const arrival = Date.parse(`${booking.startDate}T${booking.checkInTime || '15:00'}:00+01:00`);
    const departure = Date.parse(`${booking.endDate}T${booking.checkOutTime || '11:00'}:00+01:00`);
    if (now - arrival > 30 * 24 * HOUR) continue;
    if (!booking.checkInReportId && now >= arrival + 24 * HOUR && now < departure) alerts.push({ bookingId: booking.id, kind: 'IN' });
    if (!booking.checkOutReportId && now >= departure + 24 * HOUR && now - departure < 30 * 24 * HOUR) alerts.push({ bookingId: booking.id, kind: 'OUT' });
  }
  return alerts;
}

/** 3 incidents or reports or more within 30 days on the same home. */
export function repeatedProblems(items: { listingId?: string; at: string }[], now = Date.now()) {
  const counts = new Map<string, number>();
  for (const item of items) if (item.listingId && now - Date.parse(item.at) <= 30 * 24 * HOUR) counts.set(item.listingId, (counts.get(item.listingId) || 0) + 1);
  return [...counts.entries()].filter(([, count]) => count >= 3).map(([listingId, count]) => ({ listingId, count }));
}

export const isBadReview = (review: { rating?: number }) => Number(review.rating) > 0 && Number(review.rating) <= 2;

/** Daily consistency check between bookings, room availability and payments. */
export function inconsistencies(bookings: Booking[], availability: { bookingId: string; listingId: string; roomId: string; startDate: string; endDate: string; status: string }[]) {
  const found: { kind: string; bookingId: string; detail: string }[] = [];
  const byId = new Map(availability.map(item => [item.bookingId, item]));
  for (const booking of bookings) {
    const slot = byId.get(booking.id);
    if (held(booking) && booking.endDate >= new Date().toISOString().slice(0, 10)) {
      if (!slot || slot.status === 'CANCELLED') found.push({ kind: 'NO_AVAILABILITY', bookingId: booking.id, detail: 'Séjour payé sans chambre retenue au calendrier.' });
      else if (slot.startDate !== booking.startDate || slot.roomId !== booking.roomId) found.push({ kind: 'MISMATCH', bookingId: booking.id, detail: 'Dates ou chambre différentes entre le séjour et le calendrier.' });
    }
    if (booking.status === 'CONFIRMED' && booking.paymentStatus !== 'PAID') found.push({ kind: 'UNPAID_CONFIRMED', bookingId: booking.id, detail: 'Séjour confirmé sans paiement enregistré.' });
  }
  const blocking = availability.filter(item => ['PENDING', 'APPROVED', 'CONFIRMED'].includes(item.status));
  for (let i = 0; i < blocking.length; i++) for (let j = i + 1; j < blocking.length; j++) {
    const a = blocking[i], b = blocking[j];
    if (a.listingId === b.listingId && a.roomId === b.roomId && a.startDate < b.endDate && b.startDate < a.endDate) found.push({ kind: 'DOUBLE_BOOKING', bookingId: a.bookingId, detail: `Chambre réservée deux fois (avec ${b.bookingId}).` });
  }
  return found;
}

/** 10 searches without result or more in a week for the same city. */
export const highDemand = (emptySearches: Record<string, number>) => Object.entries(emptySearches).filter(([, count]) => count >= 10).map(([city, count]) => ({ city, count }));

// ---- Statistics by period ----
export interface PeriodStats {
  feeCents: number; lodgingCents: number; stays: number; nightsBooked: number; nightsOpen: number; occupancy: number; revparCents: number;
  loyalty: number; averageSeriesStays: number;
  byListing: { listingId: string; title: string; city: string; nightsBooked: number; nightsOpen: number; occupancy: number; lodgingCents: number; feeCents: number; revparCents: number }[];
  byCity: { city: string; nightsBooked: number; nightsOpen: number; occupancy: number; lodgingCents: number; feeCents: number }[];
}

/**
 * Nights and money of the stays overlapping a period, in proportion to the nights inside it. RevPAR: lodging
 * collected ÷ room-nights open. Loyalty: share of tenants with 2 stays or more (all time).
 */
export function periodStats(bookings: Booking[], listings: Listing[], from: string, to: string): PeriodStats {
  const days: string[] = [];
  for (let time = Date.parse(`${from}T00:00:00Z`); time < Date.parse(`${to}T00:00:00Z`); time += 24 * HOUR) days.push(new Date(time).toISOString().slice(0, 10));
  const paid = bookings.filter(held);
  const perListing = new Map<string, { nightsBooked: number; nightsOpen: number; lodgingCents: number; feeCents: number }>();
  for (const listing of listings) {
    if (listing.status !== 'APPROVED' && listing.status !== 'ARCHIVED') continue;
    const entry = { nightsBooked: 0, nightsOpen: 0, lodgingCents: 0, feeCents: 0 };
    for (const room of listing.rooms || []) {
      const blocked = new Set([...(room.blockedDates || []), ...(listing.blockedDates || [])]);
      for (const day of days) {
        const taken = paid.some(item => item.listingId === listing.id && item.roomId === room.id && item.startDate <= day && item.endDate > day);
        if (taken) { entry.nightsBooked += 1; entry.nightsOpen += 1; } else if (!blocked.has(day)) entry.nightsOpen += 1;
      }
    }
    perListing.set(listing.id, entry);
  }
  let stays = 0;
  for (const booking of paid) {
    const nights = countNights(booking.startDate, booking.endDate);
    const inside = days.filter(day => booking.startDate <= day && booking.endDate > day).length;
    if (!inside || !nights) continue;
    stays += 1;
    const entry = perListing.get(booking.listingId);
    if (!entry) continue;
    entry.lodgingCents += Math.round(booking.basePrice * 100 * inside / nights);
    entry.feeCents += Math.round(booking.platformFee * 100 * inside / nights);
  }
  const rows = listings.filter(listing => perListing.has(listing.id)).map(listing => {
    const entry = perListing.get(listing.id)!;
    return { listingId: listing.id, title: listing.title, city: listing.city, ...entry, occupancy: entry.nightsOpen ? Math.round(entry.nightsBooked / entry.nightsOpen * 100) : 0, revparCents: entry.nightsOpen ? Math.round(entry.lodgingCents / entry.nightsOpen) : 0 };
  });
  const cities = new Map<string, { city: string; nightsBooked: number; nightsOpen: number; lodgingCents: number; feeCents: number }>();
  for (const row of rows) {
    const city = cities.get(row.city) || { city: row.city, nightsBooked: 0, nightsOpen: 0, lodgingCents: 0, feeCents: 0 };
    city.nightsBooked += row.nightsBooked; city.nightsOpen += row.nightsOpen; city.lodgingCents += row.lodgingCents; city.feeCents += row.feeCents;
    cities.set(row.city, city);
  }
  const totals = rows.reduce((sum, row) => ({ nightsBooked: sum.nightsBooked + row.nightsBooked, nightsOpen: sum.nightsOpen + row.nightsOpen, lodgingCents: sum.lodgingCents + row.lodgingCents, feeCents: sum.feeCents + row.feeCents }), { nightsBooked: 0, nightsOpen: 0, lodgingCents: 0, feeCents: 0 });
  const perTenant = new Map<string, number>();
  for (const booking of paid) perTenant.set(booking.tenantId, (perTenant.get(booking.tenantId) || 0) + 1);
  const series = new Map<string, number>();
  for (const booking of bookings) if (booking.seriesId && booking.status !== 'CANCELLED') series.set(booking.seriesId, (series.get(booking.seriesId) || 0) + 1);
  return {
    ...totals, stays, occupancy: totals.nightsOpen ? Math.round(totals.nightsBooked / totals.nightsOpen * 100) : 0, revparCents: totals.nightsOpen ? Math.round(totals.lodgingCents / totals.nightsOpen) : 0,
    loyalty: perTenant.size ? Math.round([...perTenant.values()].filter(count => count >= 2).length / perTenant.size * 100) : 0,
    averageSeriesStays: series.size ? Math.round([...series.values()].reduce((sum, count) => sum + count, 0) / series.size * 10) / 10 : 0,
    byListing: rows.sort((a, b) => b.feeCents - a.feeCents),
    byCity: [...cities.values()].map(city => ({ ...city, occupancy: city.nightsOpen ? Math.round(city.nightsBooked / city.nightsOpen * 100) : 0 })).sort((a, b) => b.feeCents - a.feeCents),
  };
}

/** Each room's price against the median of the other homes of the same city, with a plain recommendation. */
export function priceAdvice(listing: Listing, listings: Listing[], occupancyRate: number) {
  const others = listings.filter(item => item.id !== listing.id && item.status === 'APPROVED' && citySlug(item.city) === citySlug(listing.city)).flatMap(item => (item.rooms || []).map(room => room.pricePerDay)).filter(price => price > 0).sort((a, b) => a - b);
  const median = others.length ? others[Math.floor(others.length / 2)] : null;
  return (listing.rooms || []).map(room => {
    const gap = median ? Math.round((room.pricePerDay - median) / median * 100) : null;
    const advice = median === null ? 'Pas encore d’autre logement dans cette ville pour comparer.'
      : gap! > 15 && occupancyRate < 40 ? `Plus cher que la moyenne de la ville (+${gap} %) et peu réservé : une baisse vers ${median} € par nuit aiderait.`
      : gap! < -15 && occupancyRate > 80 ? `Très demandé et moins cher que la ville (${gap} %) : une hausse vers ${median} € par nuit reste raisonnable.`
      : 'Prix cohérent avec la ville.';
    return { roomId: room.id, roomName: room.name, price: room.pricePerDay, cityMedian: median, gap, advice };
  });
}
