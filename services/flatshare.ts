import type { Booking, Listing } from '../types';
import { countNights } from './stay';

/**
 * Lot 6 (rules decided by Paul on 5 December 2026): flatshares, listings and members.
 * - Damage in the common areas without an identified person: the amount validated by Haven is shared equally
 *   among the tenants present on that date, on their deposit (300 € at most each).
 * - Access instructions: visible during the stay only.
 * - Sanctions: written warning, suspension of 7 or 30 days lifted automatically, permanent ban; reason required,
 *   kept in a history, appeal through the support.
 */
const DAY = 86_400_000;
export const DEPOSIT_CAP_CENTS = 30_000;

/** A stay is "held" when paid (or reserved in a series) and not cancelled; a no-show is not a presence. */
const held = (booking: Booking) => booking.status !== 'CANCELLED' && !booking.noShow && (booking.paymentStatus === 'PAID' || (booking.status === 'PENDING' && Boolean(booking.seriesScheduled)));

/** Tenants present in a home on a date (the night from that date to the next). */
export function presentOn(bookings: Booking[], listingId: string, date: string) {
  return bookings.filter(booking => booking.listingId === listingId && held(booking) && booking.startDate <= date && booking.endDate > date)
    .sort((a, b) => (a.roomName || '').localeCompare(b.roomName || '', 'fr'));
}

export interface ShareLine { bookingId: string; tenantId: string; roomName: string; shareCents: number; chargeable: boolean; why?: string }

/**
 * Equal shares of a collective damage among the tenants present. A share that cannot be charged (no deposit
 * agreed, or another claim already open on that stay) is not passed on to the others.
 */
export function splitCollectiveDamage(totalCents: number, present: (Booking & { hasClaim?: boolean })[]): ShareLine[] {
  if (!Number.isSafeInteger(totalCents) || totalCents < 100) throw new Error('Indiquez un montant d’au moins 1 €.');
  if (!present.length) throw new Error('Personne n’était présent dans le logement à cette date.');
  const base = Math.floor(totalCents / present.length);
  let rest = totalCents - base * present.length;
  return present.map(booking => {
    const share = Math.min(booking.depositConsent?.amountCents ?? DEPOSIT_CAP_CENTS, base + (rest-- > 0 ? 1 : 0));
    const why = !booking.depositConsent ? 'Réservé avant la caution : rien ne peut être prélevé.' : booking.hasClaim ? 'Une autre déclaration est déjà ouverte sur ce séjour.' : undefined;
    return { bookingId: booking.id, tenantId: booking.tenantId, roomName: booking.roomName || 'Chambre', shareCents: share, chargeable: !why, ...(why ? { why } : {}) };
  });
}

/** Within which time a collective damage can be declared for a stay: from the date of the damage to 7 days after departure. */
export function canDeclareCollective(booking: Pick<Booking, 'startDate' | 'endDate'>, damageDate: string, today: string) {
  const limit = new Date(Date.parse(`${booking.endDate}T00:00:00Z`) + 7 * DAY).toISOString().slice(0, 10);
  return damageDate <= today && today <= limit && booking.startDate <= damageDate && booking.endDate > damageDate;
}

/** Share of room-nights booked over a period, blocked nights excluded from what could be booked. */
export function occupancy(listing: Pick<Listing, 'id' | 'rooms' | 'blockedDates'>, bookings: Booking[], from: string, to: string) {
  const days: string[] = [];
  for (let time = Date.parse(`${from}T00:00:00Z`); time < Date.parse(`${to}T00:00:00Z`); time += DAY) days.push(new Date(time).toISOString().slice(0, 10));
  let open = 0, booked = 0;
  for (const room of listing.rooms || []) {
    const blocked = new Set([...(room.blockedDates || []), ...(listing.blockedDates || [])]);
    for (const day of days) {
      const taken = bookings.some(booking => booking.listingId === listing.id && booking.roomId === room.id && held(booking) && booking.startDate <= day && booking.endDate > day);
      if (taken) { booked += 1; open += 1; } else if (!blocked.has(day)) open += 1;
    }
  }
  return { bookedNights: booked, openNights: open, rate: open ? Math.round((booked / open) * 100) : 0 };
}

const normalize = (value: unknown) => String(value || '').toLocaleLowerCase('fr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Other listings that look like the same home: same address, same main photo, or same title in the same city. */
export function duplicateCandidates(listing: Listing, others: Listing[]) {
  const address = normalize((listing as Listing & { address?: string }).address);
  return others.filter(other => other.id !== listing.id).map(other => {
    const reasons: string[] = [];
    if (address && address.length > 8 && normalize((other as Listing & { address?: string }).address) === address) reasons.push('même adresse');
    if (listing.mainPhotoUrl && listing.mainPhotoUrl === other.mainPhotoUrl) reasons.push('même photo principale');
    if (normalize(listing.title) && normalize(listing.title) === normalize(other.title) && normalize(listing.city) === normalize(other.city)) reasons.push('même titre dans la même ville');
    return { listing: other, reasons };
  }).filter(item => item.reasons.length > 0);
}

export type SanctionKind = 'WARNING' | 'SUSPEND_7' | 'SUSPEND_30' | 'BAN';
export const SANCTION_LABELS: Record<SanctionKind, string> = { WARNING: 'Avertissement', SUSPEND_7: 'Suspension de 7 jours', SUSPEND_30: 'Suspension de 30 jours', BAN: 'Bannissement définitif' };

/** What a sanction does to the account: a warning changes nothing, a suspension ends by itself. */
export function sanctionEffect(kind: SanctionKind, at: string) {
  if (kind === 'WARNING') return { status: null, until: null };
  if (kind === 'BAN') return { status: 'BANNED' as const, until: null };
  const days = kind === 'SUSPEND_7' ? 7 : 30;
  return { status: 'SUSPENDED' as const, until: new Date(Date.parse(at) + days * DAY).toISOString() };
}

export const isSuspended = (user: { status?: string; suspendedUntil?: string }, now = Date.now()) =>
  user.status === 'SUSPENDED' && Boolean(user.suspendedUntil) && now < Date.parse(user.suspendedUntil!);

/** The access instructions are shown until the end of the departure day (Paris), never after. */
export function stayStillRunning(booking: Pick<Booking, 'endDate'>, now = Date.now()) {
  return now < Date.parse(`${booking.endDate}T23:59:59+01:00`);
}

export const nightsOf = (booking: Pick<Booking, 'startDate' | 'endDate'>) => countNights(booking.startDate, booking.endDate);
