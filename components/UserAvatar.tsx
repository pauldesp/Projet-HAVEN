import { AVATAR_COLORS, DEFAULT_AVATAR_COLOR, initialsOf, isAvatarColor, isRealPhoto } from '../services/avatar';

/** A member's photo, or their initials on the colour they chose (services/avatar.ts). Size and shape come from className. */
export function UserAvatar({ user, className = 'h-10 w-10 text-sm', alt = '' }: {
  user: { firstName?: string; lastName?: string; avatarUrl?: string; avatarColor?: string };
  className?: string; alt?: string;
}) {
  if (isRealPhoto(user.avatarUrl)) return <img src={user.avatarUrl} alt={alt} referrerPolicy="no-referrer" className={`shrink-0 rounded-full object-cover ${className}`} />;
  const color = AVATAR_COLORS[isAvatarColor(user.avatarColor) ? user.avatarColor : DEFAULT_AVATAR_COLOR];
  return <span role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}
    className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold ${className}`} style={{ background: color.bg, color: color.fg }}>
    {initialsOf(user)}
  </span>;
}
