import { translateActivity } from '../services/uiTranslations';
import { useLanguage } from '../contexts/LanguageContext';
import { useEffect, useState } from 'react';
import { BookOpen, Briefcase, CalendarDays, Eye, GraduationCap, Home, Lock, Pencil, Star, UserRound, type LucideIcon } from 'lucide-react';
import { interestIcon } from './interestIcons';
import { UserAvatar } from './UserAvatar';
import { AvatarPicker } from './AvatarPicker';
import type { User } from '../types';
import { ACTIVITIES, INTERESTS, profileActivity, profileAge, profileInterests, type Activity } from '../services/publicProfile';
import { authenticatedFetch } from '../services/serverApi';

export function TenantCommunityProfile({ user, own, onSaved }: { user: User; own: boolean; onSaved: (updates: Partial<User>) => Promise<void> }) {
  const { tr, language } = useLanguage();
  const [activity, setActivity] = useState<Activity | ''>(user.activity || (user.school ? 'STUDENT' : user.job ? 'EMPLOYED' : ''));
  const [school, setSchool] = useState(user.school || '');
  const [job, setJob] = useState(user.job || '');
  const [interests, setInterests] = useState(profileInterests(user.interests));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(false);
  // Stays, rating and membership as others see them (served with the public profile).
  const [stats, setStats] = useState<{ staysCount: number; rating: number; reviewsCount: number; createdAt?: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void authenticatedFetch(`/api/users/${encodeURIComponent(user.id)}/public-profile`).then(response => response.ok ? response.json() : null)
      .then(data => { if (!cancelled && data && typeof data.staysCount === 'number') setStats(data); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [user.id]);
  const age = own ? profileAge(user.birthDate) : user.age;
  const save = async () => {
    setBusy(true); setMessage('');
    try {
      const response = await authenticatedFetch('/api/users/me/community-profile', { method: 'PATCH', body: JSON.stringify({ activity, school, job, interests }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || tr("Enregistrement impossible."));
      await onSaved(data); setEditing(false); setMessage(tr("Profil enregistré."));
    } catch (error) { setMessage(error instanceof Error ? error.message : tr("Enregistrement impossible.")); }
    finally { setBusy(false); }
  };
  const interestsShown = profileInterests(user.interests);
  const activityText = user.activityLabel || profileActivity(user) || '';
  const ActivityIcon = ACTIVITY_ICONS[(user.activity as string) || (user.school ? 'STUDENT' : user.job ? 'EMPLOYED' : '')]
    || (/^Étudiant/.test(activityText) ? GraduationCap : /^En formation/.test(activityText) ? BookOpen : /^(Actif|Indépendant)/.test(activityText) ? Briefcase : UserRound);
  const memberSince = (stats?.createdAt || user.createdAt) ? new Date(String(stats?.createdAt || user.createdAt)).toLocaleDateString(language === 'en' ? 'en-GB' : 'fr-FR', { month: 'short', year: 'numeric' }) : '';
  const rating = Number(stats?.rating ?? user.rating ?? 0), reviews = Number(stats?.reviewsCount ?? user.reviewsCount ?? 0);
  const showOwn = own && !preview;
  // Option A chosen by Paul (16 December 2026): a roommate card — navy band, photo or initial, rating, trust markers.
  return <section className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-soft">
    <div className="h-24 bg-haven-navy sm:h-28" aria-hidden="true" />
    <div className="px-5 pb-6 sm:px-10 sm:pb-10">
      <div className="-mt-12 flex flex-wrap items-end justify-between gap-3">
        <UserAvatar user={user} className="h-24 w-24 border-4 border-white font-heading text-3xl shadow-soft" />
        {own && <div className="flex flex-wrap gap-2 pb-1">
          {!preview && <button type="button" disabled={busy} onClick={() => setEditing(!editing)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-haven-navy px-4 text-sm font-semibold text-white hover:bg-haven-navy-deep"><Pencil size={14} aria-hidden="true" />{editing ? tr("Fermer la modification") : tr("Modifier mon profil")}</button>}
          <button type="button" aria-pressed={preview} onClick={() => { setPreview(value => !value); setEditing(false); }} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 text-sm font-semibold text-haven-ink hover:bg-gray-50"><Eye size={14} aria-hidden="true" />{preview ? tr("Revenir à mon profil") : tr("Aperçu public")}</button>
        </div>}
      </div>
      {preview && <p className="mt-4 rounded-xl bg-haven-sand px-4 py-2 text-sm text-gray-600">{tr("Voici votre fiche telle que la voient les propriétaires et vos colocataires.")}</p>}
      <p className="mt-4 text-xs font-bold uppercase tracking-wide text-haven-red">{showOwn ? tr("Mon profil public") : tr("Profil locataire")}</p>
      <h1 className="mt-1 font-heading text-3xl font-normal text-haven-ink sm:text-4xl">{user.firstName}{age !== undefined ? `, ${age} ${language === 'en' ? 'years old' : 'ans'}` : ''}</h1>
      <p className="mt-2 flex items-center gap-2 text-gray-600"><ActivityIcon size={17} className="shrink-0 text-haven-red" aria-hidden="true" />{translateActivity(user.activityLabel || profileActivity(user) || tr("Activité non renseignée"), language)}</p>
      <div className="mt-5 flex flex-wrap gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-haven-sand px-3 py-2 text-haven-ink">
          {reviews > 0 ? <><Stars value={rating} /><b className="font-semibold">{rating.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}</b><span className="text-gray-500">· {reviews} {tr(reviews > 1 ? 'avis' : 'avis')}</span></>
            : <><Star size={15} className="text-haven-red" aria-hidden="true" />{stats?.staysCount ? tr("Pas encore d’avis") : tr("Nouveau membre")}</>}
        </span>
        {stats && <span className="inline-flex items-center gap-1.5 rounded-xl bg-haven-sand px-3 py-2 text-haven-ink"><Home size={15} className="text-haven-red" aria-hidden="true" />{stats.staysCount} {tr(stats.staysCount > 1 ? 'séjours' : 'séjour')}</span>}
        {memberSince && <span className="inline-flex items-center gap-1.5 rounded-xl bg-haven-sand px-3 py-2 text-haven-ink"><CalendarDays size={15} className="text-haven-red" aria-hidden="true" />{tr("Membre depuis")} {memberSince}</span>}
      </div>
      <h2 className="mt-7 font-body text-xs font-bold uppercase tracking-wide text-haven-red">{tr("Centres d’intérêt")}</h2>
      <div className="mt-3 flex flex-wrap gap-2">{interestsShown.map(interest => { const Icon = interestIcon(interest); return <span key={interest} className="inline-flex items-center gap-1.5 rounded-full bg-haven-sand px-4 py-2 text-sm text-haven-ink"><Icon size={15} className="text-haven-red" aria-hidden="true" />{tr(interest)}</span>; })}</div>
      {!interestsShown.length && <p className="mt-2 text-sm text-gray-500">{tr("Pas encore renseignés.")}</p>}
    {showOwn && <>
      <p className="mt-6 flex gap-2 text-xs leading-relaxed text-gray-500"><Lock size={13} className="mt-0.5 shrink-0" aria-hidden="true" />{tr("Les propriétaires et les colocataires voient votre prénom, votre photo (ou vos initiales), votre âge, votre activité et vos centres d’intérêt. Votre date de naissance et vos coordonnées ne figurent pas sur cette fiche.")}</p>
      {editing && <div className="mt-6 space-y-5 border-t border-gray-100 pt-6">
        <AvatarPicker user={user} onSaved={onSaved} />
        <label className="block text-sm font-bold text-haven-ink">{tr("Mon activité")} <select value={activity} onChange={event => setActivity(event.target.value as Activity)} className="mt-2 block w-full rounded-xl border p-3 font-normal"><option value="">{tr("Choisir une activité")}</option>{Object.entries(ACTIVITIES).map(([key, label]) => <option key={key} value={key}>{tr(label)}</option>)}</select>
        </label>
        {['STUDENT', 'TRAINING'].includes(activity) && <label className="block text-sm font-bold text-haven-ink">{activity === 'STUDENT' ? tr("Mon école ou université") : tr("Mon organisme de formation")}<input value={school} maxLength={100} onChange={event => setSchool(event.target.value)} className="mt-2 block w-full rounded-xl border p-3 font-normal" /></label>}
        {['EMPLOYED', 'SELF_EMPLOYED'].includes(activity) && <label className="block text-sm font-bold text-haven-ink">{tr("Mon domaine d’activité")}<input value={job} maxLength={100} placeholder={tr("Ex. Santé, enseignement, informatique…")} onChange={event => setJob(event.target.value)} className="mt-2 block w-full rounded-xl border p-3 font-normal" /></label>}
        <fieldset><legend className="text-sm font-bold text-haven-ink">{tr("Mes centres d’intérêt ·")} {interests.length}/8</legend><div className="mt-3 flex flex-wrap gap-2">{INTERESTS.map(interest => <button type="button" key={interest} aria-pressed={interests.includes(interest)} disabled={!interests.includes(interest) && interests.length >= 8} onClick={() => setInterests(current => current.includes(interest) ? current.filter(item => item !== interest) : [...current, interest])} className={`rounded-full border px-4 py-2 text-sm disabled:opacity-40 ${interests.includes(interest) ? 'border-haven-navy bg-haven-navy text-white' : 'border-gray-200 text-gray-600'}`}>{tr(interest)}</button>)}</div></fieldset>
        <button type="button" disabled={busy} onClick={() => void save()} className="rounded-xl bg-haven-navy px-5 py-3 font-bold text-white disabled:opacity-50">{busy ? tr("Enregistrement…") : tr("Enregistrer")}</button>
      </div>}
    </>}
    {message && <p role="status" className="mt-4 text-sm text-haven-ink">{tr(message)}</p>}
    </div>
  </section>;
}

const ACTIVITY_ICONS: Record<string, LucideIcon> = { STUDENT: GraduationCap, TRAINING: BookOpen, EMPLOYED: Briefcase, SELF_EMPLOYED: Briefcase };

/** Five stars filled to the rating (halves included), in Haven's bordeaux. */
function Stars({ value }: { value: number }) {
  return <span className="inline-flex" role="img" aria-label={`Note ${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} sur 5`}>
    {[1, 2, 3, 4, 5].map(index => {
      const fill = Math.max(0, Math.min(1, value - index + 1));
      return <span key={index} className="relative inline-block h-[15px] w-[15px]">
        <Star size={15} className="absolute inset-0 text-gray-300" aria-hidden="true" />
        <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}><Star size={15} className="fill-haven-red text-haven-red" aria-hidden="true" /></span>
      </span>;
    })}
  </span>;
}
