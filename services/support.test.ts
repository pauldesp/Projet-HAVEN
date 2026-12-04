import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caseNumber, checkAttachment, dueAt, escalatesAtOnce, needsEscalation, normalizePhone, proposesOffPlatformPayment, repeatedDeclines, sharedGroups, supportLevel } from './support';

test('level: safety and access are urgent, a stay problem 12 h, the rest 24 h', () => {
  assert.equal(supportLevel({ source: 'REPORT', category: 'Sécurité - Odeur de gaz', bookingId: 'B' }), 'URGENT');
  assert.equal(supportLevel({ source: 'INCIDENT', category: 'Serrurerie / accès - Porte d’entrée bloquée', bookingId: 'B' }), 'URGENT');
  assert.equal(supportLevel({ source: 'REPORT', category: 'Autre - Autre incident non listé', description: 'il y a de la fumée dans la cuisine', bookingId: 'B' }), 'URGENT');
  assert.equal(supportLevel({ source: 'INCIDENT', category: 'Internet / équipements connectés - Wifi ne fonctionne pas', bookingId: 'B' }), 'STAY');
  assert.equal(supportLevel({ source: 'CONTACT', description: 'Question sur les tarifs' }), 'STANDARD');
  assert.equal(supportLevel({ source: 'FRAUD' }), 'URGENT');
});

test('targets: 1 h, 12 h, 24 h, and escalation once the target is missed', () => {
  assert.equal(dueAt('2026-12-04T10:00:00.000Z', 'URGENT'), '2026-12-04T11:00:00.000Z');
  assert.equal(dueAt('2026-12-04T10:00:00.000Z', 'STAY'), '2026-12-04T22:00:00.000Z');
  const file = { status: 'OPEN' as const, dueAt: '2026-12-04T11:00:00.000Z' };
  assert.equal(needsEscalation(file, Date.parse('2026-12-04T10:59:00Z')), false);
  assert.equal(needsEscalation(file, Date.parse('2026-12-04T11:00:00Z')), true);
  assert.equal(needsEscalation({ ...file, takenAt: '2026-12-04T10:30:00Z' }, Date.parse('2026-12-04T12:00:00Z')), false);
  assert.equal(needsEscalation({ ...file, escalation: { at: 'x' } }, Date.parse('2026-12-04T12:00:00Z')), false);
});

test('safety and money go up at once', () => {
  assert.equal(escalatesAtOnce({ source: 'FRAUD', level: 'URGENT' }), true);
  assert.equal(escalatesAtOnce({ source: 'REPORT', level: 'URGENT', category: 'Sécurité - Intrusion / tentative d’intrusion' }), true);
  assert.equal(escalatesAtOnce({ source: 'REPORT', level: 'STANDARD', reason: 'FRAUD' }), true);
  assert.equal(escalatesAtOnce({ source: 'INCIDENT', level: 'URGENT', category: 'Plomberie / eau - Fuite d’eau' }), false);
});

test('fraud signals', () => {
  assert.equal(proposesOffPlatformPayment('Je vous envoie mon RIB pour payer directement'), true);
  assert.equal(proposesOffPlatformPayment('On peut régler en espèces à l’arrivée ?'), true);
  assert.equal(proposesOffPlatformPayment('Payez hors Haven, c’est moins cher'), true);
  assert.equal(proposesOffPlatformPayment('Les clés sont dans la boîte, bonne arrivée !'), false);
  assert.equal(normalizePhone('+33 6 12 34 56 78'), normalizePhone('06.12.34.56.78'));
  assert.deepEqual(sharedGroups([{ userId: 'a', value: '0612345678' }, { userId: 'b', value: '0612345678' }, { userId: 'c', value: '0700000000' }, { userId: 'a', value: '0612345678' }]), [{ value: '0612345678', users: ['a', 'b'] }]);
  const now = Date.parse('2026-12-04T12:00:00Z');
  assert.deepEqual(repeatedDeclines([{ userId: 'a', at: '2026-12-04T01:00:00Z' }, { userId: 'a', at: '2026-12-04T02:00:00Z' }, { userId: 'a', at: '2026-12-04T03:00:00Z' }, { userId: 'b', at: '2026-12-04T03:00:00Z' }], now), [{ userId: 'a', count: 3 }]);
  assert.deepEqual(repeatedDeclines([{ userId: 'a', at: '2026-12-01T01:00:00Z' }, { userId: 'a', at: '2026-12-04T02:00:00Z' }, { userId: 'a', at: '2026-12-04T03:00:00Z' }], now), []);
});

test('numbers and attachments', () => {
  assert.equal(caseNumber(2026, 42), 'S-2026-00042');
  assert.equal(checkAttachment({ name: 'photo.jpg', dataUrl: 'data:image/jpeg;base64,AAAA' }).type, 'image/jpeg');
  assert.throws(() => checkAttachment({ name: 'x.exe', dataUrl: 'data:application/x-msdownload;base64,AAAA' }), /refusée/);
  assert.throws(() => checkAttachment({ name: 'big.pdf', dataUrl: `data:application/pdf;base64,${'A'.repeat(2_100_000)}` }), /lourde/);
});
