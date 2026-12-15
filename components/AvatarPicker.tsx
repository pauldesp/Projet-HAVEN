import { useRef, useState } from 'react';
import { Camera, Check, Loader2 } from 'lucide-react';
import { UserAvatar } from './UserAvatar';
import { AVATAR_COLORS, DEFAULT_AVATAR_COLOR, isAvatarColor, isRealPhoto, type AvatarColor } from '../services/avatar';
import { prepareImageForStorage } from '../services/images';
import { authenticatedFetch } from '../services/serverApi';
import type { User } from '../types';

/**
 * Choosing one's picture (Paul, 16 December 2026): an uploaded photo, or initials on one of six colours.
 * The server checks the photo and stores it in Storage (Paris); the profile keeps only its address.
 */
export function AvatarPicker({ user, onSaved }: { user: User; onSaved: (updates: Partial<User>) => Promise<void> | void }) {
  const [busy, setBusy] = useState<'' | 'photo' | AvatarColor>('');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const hasPhoto = isRealPhoto(user.avatarUrl);
  const current = isAvatarColor(user.avatarColor) ? user.avatarColor : DEFAULT_AVATAR_COLOR;

  const send = async (body: Record<string, unknown>, kind: '' | 'photo' | AvatarColor) => {
    setBusy(kind); setError('');
    try {
      const response = await authenticatedFetch('/api/users/me/avatar', { method: 'POST', body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'La vignette n’a pas pu être enregistrée.');
      await onSaved({ avatarUrl: data.avatarUrl, avatarColor: data.avatarColor || undefined });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'La vignette n’a pas pu être enregistrée.'); }
    finally { setBusy(''); }
  };

  return <fieldset className="space-y-4">
    <legend className="text-sm font-bold text-haven-ink">Ma vignette</legend>
    <div className="flex flex-wrap items-center gap-4">
      <UserAvatar user={user} className="h-16 w-16 text-xl" alt="Votre vignette actuelle" />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={Boolean(busy)} onClick={() => input.current?.click()} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 text-sm font-semibold text-haven-ink hover:bg-gray-50 disabled:opacity-50">
          {busy === 'photo' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Camera size={15} aria-hidden="true" />}{hasPhoto ? 'Changer de photo' : 'Ajouter une photo'}
        </button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="sr-only" tabIndex={-1} aria-hidden="true"
          onChange={async event => { const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
            try { await send({ photo: await prepareImageForStorage(file) }, 'photo'); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Photo illisible.'); } }} />
      </div>
    </div>
    <div>
      <p className="text-sm text-gray-600">{hasPhoto ? 'Ou utilisez vos initiales, sur la couleur de votre choix :' : 'Vos initiales, sur la couleur de votre choix :'}</p>
      <div className="mt-3 flex flex-wrap gap-3" role="radiogroup" aria-label="Couleur de la vignette">
        {(Object.keys(AVATAR_COLORS) as AvatarColor[]).map(key => {
          const chosen = !hasPhoto && current === key;
          return <button key={key} type="button" role="radio" aria-checked={chosen} aria-label={AVATAR_COLORS[key].label} title={AVATAR_COLORS[key].label} disabled={Boolean(busy)}
            onClick={() => void send({ color: key }, key)}
            className={`relative rounded-full p-0.5 transition ${chosen ? 'ring-2 ring-haven-navy ring-offset-2' : 'hover:scale-105'}`}>
            <UserAvatar user={{ ...user, avatarUrl: '', avatarColor: key }} className="h-11 w-11 text-sm" />
            {busy === key && <Loader2 size={14} className="absolute inset-0 m-auto animate-spin text-white" aria-hidden="true" />}
            {chosen && <Check size={14} className="absolute -bottom-1 -right-1 rounded-full bg-haven-navy p-0.5 text-white" aria-hidden="true" />}
          </button>;
        })}
      </div>
    </div>
    {error && <p role="alert" className="text-sm text-haven-red">{error}</p>}
  </fieldset>;
}
