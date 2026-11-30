import type { Booking } from '../types';

const DAY = 86_400_000;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** A booking counts as collected on the day it was paid (creation day for older records without paidAt). */
const collectedOn = (booking: Booking) => booking.paymentStatus === 'PAID' && booking.status !== 'CANCELLED' ? (booking.paidAt || booking.createdAt) : null;

/** Amount collected per day over the last `days` days, oldest first, today included. */
export function dailyCollected(bookings: Booking[], now = Date.now(), days = 30): { day: string; amount: number }[] {
  const totals = new Map<string, number>();
  for (const booking of bookings) {
    const at = collectedOn(booking);
    if (at) totals.set(at.slice(0, 10), (totals.get(at.slice(0, 10)) || 0) + (Number(booking.totalPrice) || 0));
  }
  return Array.from({ length: days }, (_, index) => {
    const day = isoDay(now - (days - 1 - index) * DAY);
    return { day, amount: Math.round((totals.get(day) || 0) * 100) / 100 };
  });
}

/** Total of the last `days` days and of the `days` before, to show the trend. */
export function collectedTrend(bookings: Booking[], now = Date.now(), days = 30) {
  const sum = (from: number, to: number) => bookings.reduce((total, booking) => {
    const at = collectedOn(booking);
    const time = at ? Date.parse(at) : NaN;
    return time > from && time <= to ? total + (Number(booking.totalPrice) || 0) : total;
  }, 0);
  const current = sum(now - days * DAY, now);
  const previous = sum(now - 2 * days * DAY, now - days * DAY);
  return { current: Math.round(current * 100) / 100, previous: Math.round(previous * 100) / 100 };
}

/** Latest bookings first, for the activity feed. */
export const recentBookings = (bookings: Booking[], limit = 8) =>
  [...bookings].sort((a, b) => (b.paidAt || b.createdAt || '').localeCompare(a.paidAt || a.createdAt || '')).slice(0, limit);

/** "2 annonces à examiner, 1 compte à valider et 3 signalements" — only what is waiting, in plain words. */
export function waitingSummary(items: { count: number; one: string; many: string }[]): string {
  const parts = items.filter(item => item.count > 0).map(item => `${item.count} ${item.count > 1 ? item.many : item.one}`);
  if (!parts.length) return 'Rien n’attend votre intervention pour le moment.';
  const text = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
