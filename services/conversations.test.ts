import test from 'node:test';
import assert from 'node:assert/strict';
import { conversationsByPerson, messagesWithPerson } from './conversations';

const message = (bookingId: string, timestamp: string, senderId = 'owner', receiverId = 'me') =>
  ({ id: `${bookingId}-${timestamp}`, bookingId, timestamp, senderId, receiverId, content: 'x', isRead: false, participants: [senderId, receiverId] });

test('les réservations avec une même personne ne forment qu’une conversation', () => {
  const merged = conversationsByPerson([
    { bookingId: 'b1', otherUserId: 'owner', latestMessage: message('b1', '2026-11-01T10:00:00Z'), unreadCount: 1 },
    { bookingId: 'b2', otherUserId: 'owner', latestMessage: message('b2', '2026-12-01T10:00:00Z'), unreadCount: 2 },
    { bookingId: 'b3', otherUserId: 'autre', latestMessage: message('b3', '2026-11-15T10:00:00Z', 'autre'), unreadCount: 0 },
    { bookingId: 'haven_me', otherUserId: 'HAVEN', haven: true, latestMessage: message('haven_me', '2026-10-01T10:00:00Z'), unreadCount: 0 },
  ]);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].bookingId, 'b2');
  assert.deepEqual(merged[0].bookingIds, ['b2', 'b1']);
  assert.equal(merged[0].unreadCount, 3);
  assert.ok(merged.some(item => item.haven));
});

test('la conversation réunit les messages de toutes les réservations avec cette personne, du plus ancien au plus récent', () => {
  const all = [message('b2', '2026-12-01T10:00:00Z'), message('b1', '2026-11-01T10:00:00Z', 'me', 'owner'), message('b3', '2026-11-20T10:00:00Z', 'autre'), message('haven_me', '2026-11-25T10:00:00Z', 'HAVEN')];
  assert.deepEqual(messagesWithPerson(all, 'me', 'owner').map(item => item.bookingId), ['b1', 'b2']);
});
