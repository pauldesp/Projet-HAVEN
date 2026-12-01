import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminRoleOf, roleCan, rolesWith } from './adminRoles';

test('older admin accounts keep their access: primary is Principal, others Opérations', () => {
  assert.equal(adminRoleOf({ role: 'ADMIN', adminLevel: 'PRIMARY' }), 'PRINCIPAL');
  assert.equal(adminRoleOf({ role: 'ADMIN', adminLevel: 'STANDARD' }), 'OPERATIONS');
  assert.equal(adminRoleOf({ role: 'ADMIN', adminRole: 'FINANCES' }), 'FINANCES');
  assert.equal(adminRoleOf({ role: 'TENANT', adminRole: 'PRINCIPAL' }), null, 'a member is never an administrator');
  assert.equal(adminRoleOf({ role: 'ADMIN', adminRole: 'ROOT' }), 'OPERATIONS', 'an unknown role falls back safely');
});

test('identity documents are visible to Principal and Opérations only', () => {
  assert.deepEqual(rolesWith('identity.view'), ['PRINCIPAL', 'OPERATIONS']);
});

test('read-only administrators can look but never act', () => {
  for (const permission of ['bookings.write', 'listings.write', 'members.write', 'members.rgpd', 'support.write', 'finances.write', 'monitoring.write', 'content.write', 'governance', 'identity.view'] as const) {
    assert.equal(roleCan('LECTURE', permission), false, permission);
  }
  assert.equal(roleCan('LECTURE', 'finances.read'), true);
});

test('each role acts only in its area', () => {
  assert.equal(roleCan('FINANCES', 'finances.write'), true);
  assert.equal(roleCan('FINANCES', 'bookings.write'), false);
  assert.equal(roleCan('OPERATIONS', 'finances.write'), false);
  assert.equal(roleCan('CONTENU', 'content.write'), true);
  assert.equal(roleCan('CONTENU', 'members.read'), false);
  assert.deepEqual(rolesWith('governance'), ['PRINCIPAL']);
});
