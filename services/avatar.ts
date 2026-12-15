/**
 * Member avatars (Paul, 16 December 2026): either an uploaded photo, or initials on a colour the member picks.
 * Initials are drawn by the site itself: no outside service receives the member's name.
 */
export const AVATAR_COLORS = {
  NAVY: { label: 'Marine', bg: '#0B245B', fg: '#FFFFFF' },
  BORDEAUX: { label: 'Bordeaux', bg: '#9A073C', fg: '#FFFFFF' },
  BLUSH: { label: 'Rose poudré', bg: '#F3E5EA', fg: '#9A073C' },
  SAND: { label: 'Sable', bg: '#E4E1DA', fg: '#0B245B' },
  SAGE: { label: 'Sauge', bg: '#DCE8DF', fg: '#2F5D46' },
  SKY: { label: 'Ciel', bg: '#DCE6F5', fg: '#0B245B' },
} as const;
export type AvatarColor = keyof typeof AVATAR_COLORS;
export const DEFAULT_AVATAR_COLOR: AvatarColor = 'BLUSH';
export const isAvatarColor = (value: unknown): value is AvatarColor => typeof value === 'string' && Object.hasOwn(AVATAR_COLORS, value);

/** A real photo: stored by Haven (or a former upload), never a generated placeholder. */
export const isRealPhoto = (url?: string) => Boolean(url) && !/ui-avatars|placeholder/i.test(String(url));

export function initialsOf(user: { firstName?: string; lastName?: string }) {
  const first = (user.firstName || '').trim()[0] || '';
  const last = (user.lastName || '').trim()[0] || '';
  return (first + last).toUpperCase() || '?';
}
