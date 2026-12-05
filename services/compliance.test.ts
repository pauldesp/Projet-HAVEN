import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Booking } from '../types';
import { bookingContract, dac7Lines, inactiveAccounts, pendingAcceptances, type LegalVersion } from './compliance';

const version = (documentId: string, versionId: string, important: boolean): LegalVersion => ({ documentId, version: versionId, title: documentId, important, summary: '', publishedAt: versionId, publishedBy: 'Paul', contentHash: 'h' });

test('acceptances: an important version blocks, a minor one only informs', () => {
  const versions = [version('conditions-generales', '2026-11-01', true), version('conditions-generales', '2026-12-01', false), version('conditions-generales-de-reservation', '2026-12-02', true), version('conditions-proprietaires', '2026-12-03', true)];
  const accepted = { 'conditions-generales': { version: '2026-11-01', at: '' } };
  const tenant = pendingAcceptances(versions, accepted, false);
  assert.deepEqual(tenant.required.map(item => item.documentId), ['conditions-generales-de-reservation']);
  assert.deepEqual(tenant.information.map(item => item.documentId), ['conditions-generales']);
  assert.deepEqual(pendingAcceptances(versions, accepted, true).required.map(item => item.documentId).sort(), ['conditions-generales-de-reservation', 'conditions-proprietaires']);
  // An important version in between still has to be accepted even if a minor one followed.
  const skipped = pendingAcceptances([version('conditions-generales', '2026-11-01', true), version('conditions-generales', '2026-11-15', true), version('conditions-generales', '2026-12-01', false)], accepted, false);
  assert.deepEqual(skipped.required.map(item => item.version), ['2026-12-01']);
});

test('the contract freezes parties, stay, price, cancellation and the versions accepted', () => {
  const booking = { id: 'B1', listingTitle: 'Coloc', roomName: 'Chambre 1', tenantId: 'T', ownerId: 'O', startDate: '2027-01-10', endDate: '2027-01-15', basePrice: 250, cleaningFee: 40, platformFee: 38, totalPrice: 328, depositConsent: { text: 'Caution', version: 'v', amountCents: 30000, acceptedAt: '' }, residenceDeclaration: { text: 'Résidence', version: 'v', declaredAt: '' } } as Booking;
  const contract = bookingContract({ booking, tenant: { firstName: 'Léa', lastName: 'M', email: 'l@x.fr' }, owner: { firstName: 'Marc' }, ownerStatus: 'Particulier', address: '1 rue X', cleaningRule: 'Ménage', documents: [{ id: 'conditions-generales', title: 'CGU', version: '2026-12-01', contentHash: 'abc' }], at: '2026-12-05T10:00:00Z' });
  assert.equal(contract.stay.nights, 5);
  assert.equal(contract.price.total, 328);
  assert.equal(contract.cancellation.length, 4);
  assert.equal(contract.documents[0].version, '2026-12-01');
});

test('retention: warn 30 days before 3 years of inactivity, delete after the warning', () => {
  const now = Date.parse('2030-01-15T00:00:00Z');
  const users = [
    { id: 'old', lastSignInAt: '2026-12-01T00:00:00Z' },
    { id: 'warned', lastSignInAt: '2026-12-01T00:00:00Z', retentionWarnedAt: '2029-12-01T00:00:00Z' },
    { id: 'recent', lastSignInAt: '2029-06-01T00:00:00Z' },
    { id: 'admin', role: 'ADMIN', lastSignInAt: '2020-01-01T00:00:00Z' },
    { id: 'staying', lastSignInAt: '2020-01-01T00:00:00Z' },
  ];
  assert.deepEqual(inactiveAccounts(users, id => id === 'staying', now), { warn: ['old'], remove: ['warned'] });
});

test('DAC7: owner share per quarter of payment, fees and stays', () => {
  const lines = dac7Lines(2026, [
    { ownerId: 'O1', listingTitle: 'A', paidAt: '2026-02-10T00:00:00Z', ownerCents: 10000, feeCents: 1500 },
    { ownerId: 'O1', listingTitle: 'A', paidAt: '2026-11-10T00:00:00Z', ownerCents: 20000, feeCents: 3000 },
    { ownerId: 'O1', listingTitle: 'B', paidAt: '2027-01-02T00:00:00Z', ownerCents: 5000, feeCents: 0 },
    { ownerId: 'O2', paidAt: '2026-05-01T00:00:00Z', ownerCents: 0, feeCents: 0 },
  ]);
  assert.deepEqual(lines, [{ ownerId: 'O1', quarters: [10000, 0, 0, 20000], feesCents: 4500, stays: 2, listings: ['A'] }]);
});
