import type { Booking } from '../types';
import { arrivalInstant } from './reservationFulfillment';
import { DEFAULT_CHECK_IN_TIME, stayLocalDate } from './inventoryTiming';

/**
 * Reminders to do the arrival report (Paul, 11 December 2026). The arrival report can only be made on the day of
 * arrival (services/inventoryTiming.ts), so both reminders are sent that day: 3 hours after the arrival time, then a
 * last one at 21:00 (local time of the home). Haven's own alert still comes 24 hours after arrival.
 */
export type CheckinReminder = 'FIRST' | 'LAST';
export const FIRST_REMINDER_DELAY_MS = 3 * 3600_000;
export const LAST_REMINDER_TIME = '21:00';

type ReminderBooking = Pick<Booking, 'status' | 'paymentStatus' | 'checkInReportId' | 'noShow' | 'startDate' | 'checkInTime' | 'timeZone'> & { checkinReminders?: { first?: string; last?: string } };

export function checkinReminderDue(booking: ReminderBooking, now = new Date()): CheckinReminder | null {
  if (booking.status !== 'CONFIRMED' || booking.paymentStatus !== 'PAID' || booking.checkInReportId || booking.noShow) return null;
  const timeZone = booking.timeZone || 'Europe/Paris';
  const day = booking.startDate.slice(0, 10);
  // After the arrival day the report can no longer be made: a reminder would only frustrate.
  if (stayLocalDate(now, timeZone) !== day) return null;
  const sent = booking.checkinReminders || {};
  const lastAt = arrivalInstant(day, LAST_REMINDER_TIME, timeZone);
  if (now >= lastAt) return sent.last ? null : 'LAST';
  const firstAt = new Date(arrivalInstant(day, booking.checkInTime || DEFAULT_CHECK_IN_TIME, timeZone).getTime() + FIRST_REMINDER_DELAY_MS);
  return now >= firstAt && !sent.first ? 'FIRST' : null;
}

/** The message, for the e-mail and the Haven messaging. A stay booked for someone else names the person staying. */
export function checkinReminderMessage(kind: CheckinReminder, booking: Pick<Booking, 'listingTitle' | 'roomName'> & { occupant?: { firstName: string } }, tenantFirstName: string) {
  const place = `${booking.listingTitle || 'votre logement'}${booking.roomName ? ` · ${booking.roomName}` : ''}`;
  const who = booking.occupant?.firstName;
  const action = who
    ? `${who} doit réaliser l’état des lieux d’entrée depuis son espace séjour (lien reçu par e-mail)`
    : 'Réalisez votre état des lieux d’entrée depuis votre espace (Mon espace › votre séjour › Entrée)';
  const subject = kind === 'LAST' ? 'Dernier rappel : état des lieux d’entrée à faire avant minuit' : 'Pensez à votre état des lieux d’entrée';
  const text = `Bonjour ${tenantFirstName},\n\n${kind === 'LAST'
    ? `L’état des lieux d’entrée de ${place} n’a pas encore été fait. Il n’est possible que le jour de l’arrivée : il reste jusqu’à minuit.`
    : `Bienvenue ! L’état des lieux d’entrée de ${place} n’a pas encore été fait.`}\n\n${action}. Il prend quelques minutes : quelques photos et cases à cocher.\n\nIl protège votre caution : il prouve l’état du logement à votre arrivée.\n\nL’équipe Haven`;
  return { subject, text };
}
