/**
 * Conversations between Haven and one member, in the site's messaging (« Messages »), whatever the subject.
 * They sit next to the stay conversations: same collection, a key of their own (« haven_<memberId> ») instead of a
 * booking, and the team as the other participant (« HAVEN »), so any administrator can read and answer.
 */
export const HAVEN_TEAM = 'HAVEN';
export const havenThreadKey = (memberId: string) => `haven_${memberId}`;
export const isHavenThreadKey = (key: string | undefined) => typeof key === 'string' && key.startsWith('haven_');
export const memberOfThread = (key: string) => key.replace(/^haven_/, '');

/** Members only see the first name of the team member who writes (« Paul · équipe Haven »), never the full name. */
export const teamFirstName = (fullName: string) => fullName.trim().split(/\s+/)[0] || 'Haven';

export function havenThreadMessage(input: { id: string; memberId: string; fromHaven: boolean; content: string; authorId: string; authorName: string; at: string }) {
  const content = input.content.trim();
  if (content.length < 1 || content.length >= 5000) throw new Error('Le message doit contenir entre 1 et 4 999 caractères.');
  return {
    id: input.id, thread: 'HAVEN' as const, memberId: input.memberId, bookingId: havenThreadKey(input.memberId),
    senderId: input.fromHaven ? HAVEN_TEAM : input.memberId, receiverId: input.fromHaven ? input.memberId : HAVEN_TEAM,
    participants: [input.memberId, HAVEN_TEAM], authorId: input.authorId, authorName: input.authorName,
    content, timestamp: input.at, isRead: false,
  };
}
