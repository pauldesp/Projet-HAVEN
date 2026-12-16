import test from 'node:test';
import assert from 'node:assert/strict';
import { accessReminderDue } from './accessReminder';

const booking = (startDate: string, extra = {}) => ({ status: 'CONFIRMED', paymentStatus: 'PAID', startDate, checkInTime: '15:00', timeZone: 'Europe/Paris', ...extra }) as never;
const now = new Date('2026-12-10T10:00:00Z');

test('rien quand les consignes sont renseignées, la réservation non payée ou l’arrivée lointaine', () => {
  assert.equal(accessReminderDue(booking('2026-12-15'), true, now), null);
  assert.equal(accessReminderDue(booking('2026-12-15', { paymentStatus: 'PENDING' }), false, now), null);
  assert.equal(accessReminderDue(booking('2026-12-25'), false, now), null);
});

test('relance à 7 jours, puis à 4 jours, puis alerte à l’équipe à 72 heures', () => {
  assert.equal(accessReminderDue(booking('2026-12-16'), false, now), 'OWNER_7');
  assert.equal(accessReminderDue(booking('2026-12-16', { accessReminders: { owner7: 'x' } }), false, now), null);
  assert.equal(accessReminderDue(booking('2026-12-13', { accessReminders: { owner7: 'x' } }), false, now), 'OWNER_4');
  assert.equal(accessReminderDue(booking('2026-12-12', { accessReminders: { owner7: 'x', owner4: 'x' } }), false, now), 'TEAM');
  assert.equal(accessReminderDue(booking('2026-12-12', { accessReminders: { team: 'x' } }), false, now), null);
});

test('une réservation tardive passe directement à l’étape utile, et rien après l’arrivée', () => {
  assert.equal(accessReminderDue(booking('2026-12-13'), false, now), 'OWNER_4');
  assert.equal(accessReminderDue(booking('2026-12-11'), false, now), 'TEAM');
  assert.equal(accessReminderDue(booking('2026-12-09'), false, now), null);
});
