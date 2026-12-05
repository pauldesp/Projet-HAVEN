import type { Booking } from '../types';
import { countNights } from './stay';
import { LEGACY_RULES, rulesOf, serviceFee as feeFor, type BusinessRules } from './businessRules';

/**
 * Changes Haven makes to a stay (lot 3, rules decided by Paul on 4 December 2026). Pure calculations: the server
 * runs them twice, once to show the simulation, once inside the transaction that applies the change.
 *
 * - Shortening: the removed nights are refunded like a cancellation on the date of the first removed night
 *   (100 % more than 14 days ahead, 50 % of the lodging from 14 to 8 days, nothing below). A stay not yet charged
 *   is simply recalculated.
 * - Extension, manual creation, relocation: a new stay offered to the tenant, paid through the usual Stripe page.
 *   An extension adds no cleaning fee. An exceptional price needs a reason.
 * - Relocation: the remaining nights of the first stay are refunded in full; the new stay never costs the tenant
 *   more than what they had paid for those nights. Haven covers the difference from its fee, then tops up the owner.
 */
export type ChangeKind = 'MOVE' | 'SHORTEN' | 'EXTEND' | 'CREATE' | 'RELOCATE' | 'NO_SHOW';

export const CHANGE_LABELS: Record<ChangeKind, string> = {
  MOVE: 'Déplacement', SHORTEN: 'Raccourcissement', EXTEND: 'Prolongation', CREATE: 'Création manuelle', RELOCATE: 'Relogement', NO_SHOW: 'Non-présentation',
};

export class BookingChangeError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

const DAY = 86_400_000;
const cents = (euros: number) => Math.round((Number(euros) || 0) * 100);
const euros = (value: number) => Math.round(value) / 100;
const dayValue = (date: string) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
const daysBetween = (from: string, to: string) => Math.floor((dayValue(to) - dayValue(from)) / DAY);
export const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(dayValue(value));

export interface Amounts { basePrice: number; cleaningFee: number; platformFee: number; totalPrice: number; havenTopUp?: number }

/** Haven's service fee, as at checkout: 15 % of the lodging, rounded to the euro. */
export const serviceFee = (basePrice: number) => feeFor(basePrice);

export const isPaid = (booking: Pick<Booking, 'paymentStatus'>) => booking.paymentStatus === 'PAID';

/** Refund rate of nights removed from a paid stay, from the date of the first removed night. */
export function removedNightsRate(firstRemovedNight: string, today: string, rules: BusinessRules = LEGACY_RULES): 0 | 50 | 100 {
  const days = daysBetween(today, firstRemovedNight);
  if (days > rules.tenantFullRefundAfterDays) return 100;
  if (days >= rules.tenantHalfRefundFromDays) return 50;
  return 0;
}

export interface ShortenPlan {
  removedNights: number; keptNights: number; rate: 0 | 50 | 100; paid: boolean;
  /** Refunded to the tenant: taken from the owner's share, and from Haven's fee. */
  ownerRefundCents: number; havenRefundCents: number;
  after: Amounts;
}

/**
 * New dates inside the current stay. `forceFull` is a relocation decided by Haven: everything removed is refunded.
 * Nights already spent can never be removed.
 */
export function planShorten(booking: Booking, startDate: string, endDate: string, today: string, forceFull = false): ShortenPlan {
  if (!isDate(startDate) || !isDate(endDate) || startDate >= endDate) throw new BookingChangeError('Les nouvelles dates sont invalides.', 422);
  if (startDate < booking.startDate || endDate > booking.endDate) throw new BookingChangeError('Pour allonger le séjour, utilisez la prolongation.', 422);
  const nights = countNights(booking.startDate, booking.endDate);
  const keptNights = countNights(startDate, endDate);
  const removedNights = nights - keptNights;
  if (removedNights <= 0) throw new BookingChangeError('Les dates n’ont pas changé.', 422);
  if (startDate > booking.startDate && booking.startDate < today) throw new BookingChangeError('Le séjour a commencé : seule la date de départ peut être avancée.', 422);
  if (endDate < booking.endDate && endDate < today) throw new BookingChangeError('La nouvelle date de départ est déjà passée.', 422);
  const base = cents(booking.basePrice), fee = cents(booking.platformFee), cleaning = cents(booking.cleaningFee), topUp = cents(booking.havenTopUp || 0);
  const removedBase = Math.round(base * removedNights / nights);
  const removedFee = Math.round(fee * removedNights / nights);
  const paid = isPaid(booking);
  const firstRemoved = startDate > booking.startDate ? booking.startDate : endDate;
  const rate = !paid ? 100 : forceFull ? 100 : removedNightsRate(firstRemoved, today, rulesOf(booking));
  const ownerRefundCents = !paid ? 0 : rate === 100 ? removedBase : rate === 50 ? Math.round(removedBase / 2) : 0;
  const havenRefundCents = !paid ? 0 : rate === 100 ? removedFee : 0;
  // Not charged yet: the stay is simply recalculated; charged: the stay keeps what was not refunded.
  const newBase = paid ? base - ownerRefundCents : base - removedBase;
  const newFee = paid ? fee - havenRefundCents : fee - removedFee;
  return { removedNights, keptNights, rate, paid, ownerRefundCents, havenRefundCents,
    after: { basePrice: euros(newBase), cleaningFee: euros(cleaning), platformFee: euros(newFee), totalPrice: euros(newBase + cleaning + newFee - topUp), ...(topUp ? { havenTopUp: euros(topUp) } : {}) } };
}

export interface OfferPlan { nights: number; nightlyPrice: number; exceptional: boolean; amounts: Amounts; havenCoversCents: number }

/**
 * Price of a stay offered by Haven: the room's current price, or an exceptional nightly price (reason required).
 * `capCents`: the most the tenant pays (relocation); Haven covers the rest, first from its fee, then by a top-up.
 */
export function planOffer(input: { nights: number; roomNightly: number; cleaningFee: number; exceptionalNightly?: number | null; capCents?: number }): OfferPlan {
  if (!Number.isInteger(input.nights) || input.nights <= 0) throw new BookingChangeError('Les dates sont invalides.', 422);
  const exceptional = input.exceptionalNightly !== undefined && input.exceptionalNightly !== null;
  const nightlyPrice = exceptional ? Number(input.exceptionalNightly) : input.roomNightly;
  if (!Number.isFinite(nightlyPrice) || nightlyPrice <= 0 || nightlyPrice > 1000) throw new BookingChangeError('Indiquez un prix par nuit entre 1 et 1 000 €.', 422);
  const base = cents(nightlyPrice * input.nights), cleaning = cents(input.cleaningFee), fee = cents(serviceFee(nightlyPrice * input.nights));
  const total = base + cleaning + fee;
  const cover = input.capCents !== undefined ? Math.max(0, total - input.capCents) : 0;
  const keptFee = Math.max(0, fee - cover);
  const topUp = Math.max(0, cover - fee);
  return { nights: input.nights, nightlyPrice, exceptional, havenCoversCents: cover,
    amounts: { basePrice: euros(base), cleaningFee: euros(cleaning), platformFee: euros(keptFee), totalPrice: euros(total - cover), ...(topUp ? { havenTopUp: euros(topUp) } : {}) } };
}

/** What a relocation refunds on the first stay and the most the tenant pays for the new one. */
export function planRelocation(booking: Booking, fromDate: string, today: string) {
  if (!isPaid(booking) || booking.status !== 'CONFIRMED') throw new BookingChangeError('Seul un séjour payé et confirmé peut être relogé.');
  if (!isDate(fromDate) || fromDate < booking.startDate || fromDate >= booking.endDate) throw new BookingChangeError('La date de relogement doit tomber pendant le séjour.', 422);
  if (fromDate < today) throw new BookingChangeError('La date de relogement est déjà passée.', 422);
  // Before arrival the whole stay is cancelled by Haven (full refund, cleaning included).
  if (fromDate === booking.startDate) {
    const total = cents(booking.totalPrice);
    return { wholeStay: true as const, nights: countNights(fromDate, booking.endDate), refundCents: total, capCents: total, shorten: null };
  }
  const shorten = planShorten(booking, booking.startDate, fromDate, today, true);
  const refundCents = shorten.ownerRefundCents + shorten.havenRefundCents;
  return { wholeStay: false as const, nights: countNights(fromDate, booking.endDate), refundCents, capCents: refundCents, shorten };
}

/** A no-show is declared at the earliest 24 h after the arrival time. */
export function noShowAllowedAt(booking: Pick<Booking, 'startDate' | 'checkInTime'>) {
  const [hours, minutes] = (booking.checkInTime || '15:00').split(':').map(Number);
  // Paris time is UTC+1 or +2: counting from UTC+0 only makes the earliest moment one or two hours later, never earlier.
  return dayValue(booking.startDate) + ((hours || 0) * 60 + (minutes || 0)) * 60_000 + DAY;
}

export function assertNoShowPossible(booking: Booking, now = Date.now()) {
  if (booking.status !== 'CONFIRMED' || !isPaid(booking)) throw new BookingChangeError('Seul un séjour payé et confirmé peut être déclaré en non-présentation.');
  if (booking.checkInReportId) throw new BookingChangeError('L’arrivée du locataire est enregistrée : ce n’est pas une non-présentation.');
  if (booking.noShow) throw new BookingChangeError('La non-présentation est déjà enregistrée.');
  if (now < noShowAllowedAt(booking)) throw new BookingChangeError('La non-présentation se déclare au plus tôt 24 h après l’heure d’arrivée.');
}

/** Stays of the same tenant that follow each other without a night off count together for the 90-night limit. */
export const stayLine = (booking: Pick<Booking, 'startDate' | 'endDate' | 'roomName' | 'listingTitle'>) =>
  `${booking.listingTitle ? `${booking.listingTitle} · ` : ''}${booking.roomName || 'Chambre'} · ${booking.startDate} → ${booking.endDate}`;
