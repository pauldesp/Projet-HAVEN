import test from 'node:test';
import assert from 'node:assert/strict';
import { havenThreadKey, havenThreadMessage, isHavenThreadKey, memberOfThread } from './havenThread';

test('a Haven message is addressed between the member and the team', () => {
  const out = havenThreadMessage({ id: 'm-1', memberId: 'u1', fromHaven: true, content: ' Bonjour ', authorId: 'a1', authorName: 'Paul', at: '2026-12-08T10:00:00Z' });
  assert.equal(out.senderId, 'HAVEN'); assert.equal(out.receiverId, 'u1'); assert.equal(out.content, 'Bonjour');
  assert.deepEqual(out.participants, ['u1', 'HAVEN']); assert.equal(out.bookingId, 'haven_u1');
  const back = havenThreadMessage({ id: 'm-2', memberId: 'u1', fromHaven: false, content: 'Merci', authorId: 'u1', authorName: 'Léa', at: '2026-12-08T10:05:00Z' });
  assert.equal(back.senderId, 'u1'); assert.equal(back.receiverId, 'HAVEN');
});

test('thread keys are recognised and an empty message is refused', () => {
  assert.equal(isHavenThreadKey(havenThreadKey('u9')), true); assert.equal(isHavenThreadKey('b-123'), false); assert.equal(memberOfThread('haven_u9'), 'u9');
  assert.throws(() => havenThreadMessage({ id: 'm', memberId: 'u', fromHaven: true, content: '   ', authorId: 'a', authorName: 'P', at: 'x' }));
});

test('members only see the first name of the team member', async () => {
  const { teamFirstName } = await import('./havenThread');
  assert.equal(teamFirstName('Paul Desplanques'), 'Paul');
  assert.equal(teamFirstName('  '), 'Haven');
});
