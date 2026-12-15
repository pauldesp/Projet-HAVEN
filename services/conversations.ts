import type { Message } from '../types';

/**
 * One conversation per person (Paul, 16 December 2026): every booking used to open its own conversation, so a tenant who
 * booked three times with the same owner saw three. Messages keep their booking (the rules check it), but the inbox and
 * the chat show everything exchanged with one person together; a new message goes with the most recent booking.
 */
export type BookingConversation = { bookingId: string; latestMessage: Message; otherUserId?: string; unreadCount: number; haven?: boolean };
export type PersonConversation = BookingConversation & { bookingIds: string[] };

export function conversationsByPerson(conversations: BookingConversation[]): PersonConversation[] {
  const byPerson = new Map<string, PersonConversation>();
  const time = (conversation: BookingConversation) => new Date(conversation.latestMessage.timestamp).getTime();
  for (const conversation of [...conversations].sort((a, b) => time(b) - time(a))) {
    const key = conversation.haven ? `haven:${conversation.bookingId}` : `person:${conversation.otherUserId || conversation.bookingId}`;
    const existing = byPerson.get(key);
    // Sorted newest first: the first one met carries the latest message and the booking a new message goes with.
    if (!existing) byPerson.set(key, { ...conversation, bookingIds: [conversation.bookingId] });
    else byPerson.set(key, { ...existing, unreadCount: existing.unreadCount + conversation.unreadCount, bookingIds: [...existing.bookingIds, conversation.bookingId] });
  }
  return [...byPerson.values()];
}

/** The messages exchanged with one person, whatever the booking, oldest first. */
export function messagesWithPerson(messages: Message[], meId: string, otherId: string): Message[] {
  return messages
    .filter(message => !String(message.bookingId).startsWith('haven_') && message.participants?.includes(meId) && message.participants?.includes(otherId))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}
