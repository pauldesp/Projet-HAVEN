import type { Message } from '../types';
import { createRandomId } from './randomId';

/**
 * Messages written by the site, not by a member (payment confirmed, booking cancelled): shown as a notice from Haven,
 * never as a bubble sent by the owner or the tenant (Paul, 16 December 2026). Older ones are recognised by their id.
 */
export const isAutomaticMessage = (message: Pick<Message, 'id'> & { automatic?: boolean }) =>
  message.automatic === true || /^m-(payment|cancel)-/.test(String(message.id || ''));

export function createChatMessage(content: string, senderId: string, receiverId: string, bookingId: string, random: Pick<Crypto, 'getRandomValues'> = globalThis.crypto): Message {
  const trimmed = content.trim();
  if (!trimmed || trimmed.length >= 5000) throw new Error('Le message doit contenir entre 1 et 4 999 caractères.');
  return { id: `m-${createRandomId(random)}`, senderId, receiverId, bookingId, content: trimmed,
    timestamp: new Date().toISOString(), isRead: false, participants: [senderId, receiverId] };
}
