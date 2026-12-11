import test from 'node:test';
import assert from 'node:assert/strict';
import type { Booking } from '../types';
import { checkinReminderDue, checkinReminderMessage } from './checkinReminder';

const stay = (over: Partial<Booking> & { checkinReminders?: { first?: string; last?: string } } = {}) => ({ status: 'CONFIRMED', paymentStatus: 'PAID', startDate: '2026-12-11', checkInTime: '15:00', timeZone: 'Europe/Paris', ...over }) as Booking & { checkinReminders?: { first?: string; last?: string } };
const at = (iso: string) => new Date(iso);

test('first reminder 3 hours after the arrival time, on the arrival day', () => {
  assert.equal(checkinReminderDue(stay(), at('2026-12-11T16:30:00Z')), null); // 17:30 Paris
  assert.equal(checkinReminderDue(stay(), at('2026-12-11T17:05:00Z')), 'FIRST'); // 18:05 Paris
  assert.equal(checkinReminderDue(stay({ checkinReminders: { first: 'x' } }), at('2026-12-11T17:05:00Z')), null);
});

test('last reminder at 21:00, even when the first one was not sent, and never after the arrival day', () => {
  assert.equal(checkinReminderDue(stay({ checkinReminders: { first: 'x' } }), at('2026-12-11T20:10:00Z')), 'LAST');
  assert.equal(checkinReminderDue(stay(), at('2026-12-11T20:10:00Z')), 'LAST');
  assert.equal(checkinReminderDue(stay({ checkinReminders: { first: 'x', last: 'y' } }), at('2026-12-11T21:00:00Z')), null);
  assert.equal(checkinReminderDue(stay(), at('2026-12-12T08:00:00Z')), null);
});

test('no reminder once the report is made, for an unpaid, cancelled or no-show stay', () => {
  const late = at('2026-12-11T20:10:00Z');
  assert.equal(checkinReminderDue(stay({ checkInReportId: 'inv' }), late), null);
  assert.equal(checkinReminderDue(stay({ paymentStatus: 'PENDING' }), late), null);
  assert.equal(checkinReminderDue(stay({ status: 'CANCELLED' }), late), null);
  assert.equal(checkinReminderDue(stay({ noShow: { at: '', adminId: '', adminName: '', reason: '' } }), late), null);
});

test('a late arrival time pushes the first reminder after 21:00: only the last one is sent', () => {
  assert.equal(checkinReminderDue(stay({ checkInTime: '19:00' }), at('2026-12-11T19:30:00Z')), null); // 20:30 Paris: too early
  assert.equal(checkinReminderDue(stay({ checkInTime: '19:00' }), at('2026-12-11T20:05:00Z')), 'LAST'); // 21:05 Paris
});

test('the message names the person staying when the stay was booked for someone else', () => {
  assert.match(checkinReminderMessage('FIRST', { listingTitle: 'Coloc', roomName: 'Chambre A', occupant: { firstName: 'Tom' } }, 'Léa').text, /Tom doit réaliser/);
  assert.match(checkinReminderMessage('LAST', { listingTitle: 'Coloc' }, 'Léa').subject, /Dernier rappel/);
});
