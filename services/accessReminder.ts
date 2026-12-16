import type { Booking } from '../types';
import { arrivalInstant } from './reservationFulfillment';
import { DEFAULT_CHECK_IN_TIME } from './inventoryTiming';

/**
 * Access instructions not filled in (Paul, 16 December 2026). Haven sends them to the tenant 72 hours before arrival;
 * if the owner has not written them, the owner is reminded 7 then 4 days before arrival (e-mail and Haven messaging),
 * and the team gets an alert in « À traiter » from 72 hours before arrival, to call the owner.
 */
export type AccessReminder = 'OWNER_7' | 'OWNER_4' | 'TEAM';
export const ACCESS_REMINDER_FIELDS: Record<AccessReminder, 'owner7' | 'owner4' | 'team'> = { OWNER_7: 'owner7', OWNER_4: 'owner4', TEAM: 'team' };
const DAY = 86_400_000;

type ReminderBooking = Pick<Booking, 'status' | 'paymentStatus' | 'startDate' | 'checkInTime' | 'timeZone' | 'checkInReportId'> & { accessReminders?: { owner7?: string; owner4?: string; team?: string } };

export function accessReminderDue(booking: ReminderBooking, hasInstructions: boolean, now = new Date()): AccessReminder | null {
  if (hasInstructions || booking.status !== 'CONFIRMED' || booking.paymentStatus !== 'PAID' || booking.checkInReportId) return null;
  const arrival = arrivalInstant(booking.startDate.slice(0, 10), booking.checkInTime || DEFAULT_CHECK_IN_TIME, booking.timeZone || 'Europe/Paris').getTime();
  const left = arrival - now.getTime();
  if (left <= 0) return null;
  const sent = booking.accessReminders || {};
  // The most urgent step not yet taken; a late booking skips the steps already past.
  if (left <= 3 * DAY) return sent.team ? null : 'TEAM';
  if (left <= 4 * DAY) return sent.owner4 ? null : 'OWNER_4';
  if (left <= 7 * DAY) return sent.owner7 || sent.owner4 ? null : 'OWNER_7';
  return null;
}

const day = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** The owner's reminder (e-mail and Haven messaging). */
export function accessReminderMessage(kind: Exclude<AccessReminder, 'TEAM'>, booking: Pick<Booking, 'listingTitle' | 'roomName' | 'startDate'>, ownerFirstName: string) {
  const place = `${booking.listingTitle || 'votre logement'}${booking.roomName ? ` · ${booking.roomName}` : ''}`;
  const subject = kind === 'OWNER_4' ? 'Dernier rappel : consignes d’accès à renseigner' : 'Pensez à renseigner vos consignes d’accès';
  const text = `Bonjour ${ownerFirstName},\n\nUn locataire arrive le ${day(booking.startDate)} dans ${place}, et vos consignes d’accès ne sont pas encore renseignées.\n\nHaven les lui envoie 72 heures avant son arrivée : adresse précise, remise des clés, codes, wifi. Ajoutez-les depuis votre espace propriétaire : modifiez l’annonce, puis cliquez sur « Guide du séjour ».\n\nL’équipe Haven`;
  return { subject, text };
}
