import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BadgeEuro, Copy, Gift, Handshake } from 'lucide-react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { copyText } from '../services/share';
import { formatEuros } from '../services/money';
import { describeReward, type RewardValue } from '../services/sponsorship';
import { shareLink } from '../services/pendingSponsorCode';

/**
 * "Mon compte" (Paul, 17 December 2026): the member's referral code and introducer code, what they brought and earned,
 * a code to enter when someone recommended Haven to them, and the bank details needed to pay an introducer.
 */
type Mine = {
  referral: { code: string; campaign: { tenant: RewardValue; sponsor: RewardValue; endsAt: string | null }; sponsored: { name: string; attachedAt: string; status: 'SIGNED_UP' | 'BOOKED' | 'REWARDED' }[];
    rewards: { id: string; kind: 'PERCENT' | 'AMOUNT'; value: number; remainingCents?: number; expiresAt: string }[]; legacyCreditCents: number; mine: { tenant: RewardValue; used: boolean } | null; canAttach: boolean };
  introducer: { code: string; terms: { ratePercent: number; durationMonths: number }; owners: { name: string; attachedAt: string; ratePercent: number; durationMonths: number; endsAt: string | null }[];
    earnings: { id: string; month: string; cents: number; status: 'DUE' | 'PAID' | 'CANCELLED'; listingTitle?: string }[]; dueCents: number; paidCents: number; thresholdCents: number;
    payout: { status: string; holder: string; iban: string; siret: string } | null; payoutNeeded: boolean; broughtBy: { attachedAt: string } | null; canAttach: boolean };
};
const dateFr = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const monthFr = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const STATUS = { SIGNED_UP: 'Inscrit', BOOKED: 'A réservé', REWARDED: 'Arrivé : récompense reçue' } as const;
const EARNING = { DUE: 'À verser', PAID: 'Versé', CANCELLED: 'Annulé' } as const;

async function call<T>(url: string, body?: unknown): Promise<T> {
  const response = await authenticatedFetch(url, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Action impossible pour le moment.');
  return data as T;
}

function CodeBox({ code, label }: { code: string; label: string }) {
  const link = shareLink(window.location.origin, code);
  const copy = async (text: string, done: string) => { if (await copyText(text)) toast.success(done); else toast.error('Copie impossible : sélectionnez le texte affiché.'); };
  return <div className="rounded-2xl bg-haven-sand p-4">
    <p className="text-sm font-semibold text-gray-700">{label}</p>
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <span className="rounded-xl bg-white px-4 py-2 font-mono text-base font-bold text-haven-ink">{code}</span>
      <button type="button" onClick={() => void copy(code, 'Code copié.')} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-haven-ink"><Copy size={16} aria-hidden="true" />Copier le code</button>
      <button type="button" onClick={() => void copy(link, 'Lien d’invitation copié.')} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-haven-ink">Copier le lien d’invitation</button>
    </div>
  </div>;
}

function AttachCode({ placeholder, onDone }: { placeholder: string; onDone: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try { const result = await call<{ message: string }>('/api/me/sponsorship/attach', { code, source: 'ACCOUNT' }); toast.success(result.message); setCode(''); onDone(); }
    catch (error) { toast.error((error as Error).message); }
    finally { setBusy(false); }
  };
  return <form onSubmit={submit} className="flex flex-wrap gap-2">
    <label className="min-w-0 flex-1"><span className="sr-only">{placeholder}</span>
      <input value={code} onChange={event => setCode(event.target.value.toUpperCase())} placeholder={placeholder} maxLength={24} autoCapitalize="characters" className="h-11 w-full rounded-xl border border-gray-300 px-3 font-mono text-base" />
    </label>
    <button type="submit" disabled={busy || !code.trim()} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-50">Enregistrer</button>
  </form>;
}

function PayoutForm({ current, onSaved }: { current: Mine['introducer']['payout']; onSaved: () => void }) {
  const [form, setForm] = useState({ status: current?.status || '', holder: current?.holder || '', iban: '', siret: current?.siret || '' });
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try { await call('/api/me/introducer/payout', form); toast.success('Coordonnées enregistrées.'); setForm(previous => ({ ...previous, iban: '' })); onSaved(); }
    catch (error) { toast.error((error as Error).message); }
    finally { setBusy(false); }
  };
  const field = 'h-11 w-full rounded-xl border border-gray-300 px-3 text-base';
  return <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
    <fieldset className="sm:col-span-2"><legend className="text-sm font-semibold text-haven-ink">Vous êtes</legend>
      <div className="mt-1 flex flex-wrap gap-4">{[['PARTICULIER', 'Un particulier'], ['PROFESSIONNEL', 'Un professionnel (SIRET)']].map(([value, label]) =>
        <label key={value} className="inline-flex min-h-11 items-center gap-2 text-base"><input type="radio" name="payout-status" checked={form.status === value} onChange={() => setForm({ ...form, status: value })} />{label}</label>)}</div>
    </fieldset>
    <label className="text-sm font-semibold text-haven-ink">Titulaire du compte<input required value={form.holder} onChange={event => setForm({ ...form, holder: event.target.value })} className={`${field} mt-1 font-normal`} autoComplete="name" /></label>
    <label className="text-sm font-semibold text-haven-ink">IBAN{current && <span className="font-normal text-gray-600"> (enregistré : {current.iban})</span>}<input required value={form.iban} onChange={event => setForm({ ...form, iban: event.target.value.toUpperCase() })} className={`${field} mt-1 font-mono font-normal`} placeholder="FR76 …" autoComplete="off" /></label>
    {form.status === 'PROFESSIONNEL' && <label className="text-sm font-semibold text-haven-ink">SIRET<input required value={form.siret} onChange={event => setForm({ ...form, siret: event.target.value })} inputMode="numeric" className={`${field} mt-1 font-normal`} /></label>}
    <div className="sm:col-span-2"><button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-haven-navy px-5 text-sm font-bold text-white disabled:opacity-50">Enregistrer mes coordonnées</button>
      <p className="mt-2 text-sm text-gray-600">Visibles uniquement par l’équipe Haven, pour vous verser vos gains.</p></div>
  </form>;
}

export function AccountSponsorship() {
  const [mine, setMine] = useState<Mine | null>(null);
  const [failed, setFailed] = useState(false);
  const location = useLocation();
  const load = () => { void call<Mine>('/api/me/sponsorship').then(data => { setMine(data); setFailed(false); }).catch(() => setFailed(true)); };
  useEffect(load, []);
  // Opened from the footer pages: the section asked for comes into view.
  useEffect(() => {
    const section = new URLSearchParams(location.search).get('section');
    if (!mine || (section !== 'parrainage' && section !== 'apporteur')) return;
    const target = document.getElementById(`account-${section}`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target?.focus({ preventScroll: true });
  }, [mine, location.search]);

  if (failed) return <section className="rounded-3xl border border-gray-100 bg-white p-6 text-base text-gray-700 shadow-soft md:p-8">Le parrainage et l’espace apporteur ne peuvent pas être chargés pour le moment. <button type="button" onClick={load} className="font-semibold text-haven-red underline">Réessayer</button></section>;
  if (!mine) return null;
  const { referral, introducer } = mine;
  const totalRewards = referral.rewards.filter(item => item.kind === 'AMOUNT').reduce((sum, item) => sum + (item.remainingCents ?? item.value), 0) + referral.legacyCreditCents;

  return <>
    <section id="account-parrainage" tabIndex={-1} aria-labelledby="account-parrainage-title" className="scroll-mt-24 rounded-3xl border border-gray-100 bg-white p-6 shadow-soft focus:outline-none md:p-8">
      <h2 id="account-parrainage-title" className="flex items-center gap-3 font-heading text-xl font-normal text-haven-ink"><Gift size={22} aria-hidden="true" />Parrainage</h2>
      <p className="mt-3 text-base text-gray-700">Votre filleul bénéficie d’une réduction de <strong>{describeReward(referral.campaign.tenant)}</strong> pour sa première réservation ; vous, de <strong>{describeReward(referral.campaign.sponsor)}</strong> pour une prochaine location, dès qu’il est arrivé{referral.campaign.endsAt ? ` (offre valable jusqu’au ${dateFr(`${referral.campaign.endsAt}T12:00:00Z`)})` : ''}. <Link to="/parrainage" className="font-semibold text-haven-red underline underline-offset-4">Comment ça marche</Link></p>
      <div className="mt-4"><CodeBox code={referral.code} label="Votre code de parrainage" /></div>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div><h3 className="font-semibold text-haven-ink">Vos filleuls</h3>
          {referral.sponsored.length ? <ul className="mt-2 space-y-1 text-base text-gray-700">{referral.sponsored.map((item, index) => <li key={`${item.attachedAt}-${index}`} className="flex justify-between gap-3"><span>{item.name}</span><span className="text-sm text-gray-600">{STATUS[item.status]}</span></li>)}</ul>
            : <p className="mt-2 text-base text-gray-600">Personne pour l’instant.</p>}
        </div>
        <div><h3 className="font-semibold text-haven-ink">Vos récompenses</h3>
          {referral.rewards.length || referral.legacyCreditCents ? <ul className="mt-2 space-y-1 text-base text-gray-700">
            {referral.rewards.map(item => <li key={item.id} className="flex justify-between gap-3"><span>{item.kind === 'PERCENT' ? `${item.value} % des frais Haven` : formatEuros((item.remainingCents ?? item.value) / 100)}</span><span className="text-sm text-gray-600">jusqu’au {dateFr(item.expiresAt)}</span></li>)}
            {referral.legacyCreditCents > 0 && <li className="flex justify-between gap-3"><span>{formatEuros(referral.legacyCreditCents / 100)}</span><span className="text-sm text-gray-600">crédit Haven</span></li>}
          </ul> : <p className="mt-2 text-base text-gray-600">Aucune récompense en attente.</p>}
          {totalRewards > 0 && <p className="mt-2 text-sm text-gray-600">Déduites automatiquement des frais Haven de votre prochaine réservation.</p>}
        </div>
      </div>
      {referral.mine && <p className="mt-4 rounded-xl bg-haven-sand p-3 text-base text-haven-ink">Vous avez été parrainé : {referral.mine.used ? 'votre réduction a été utilisée.' : `réduction de ${describeReward(referral.mine.tenant)} pour votre première réservation, appliquée automatiquement.`}</p>}
      {referral.canAttach && <div className="mt-4"><p className="mb-2 text-base text-gray-700">Une personne vous a recommandé Haven ? Saisissez son code avant votre première réservation.</p><AttachCode placeholder="PARRAIN-…" onDone={load} /></div>}
    </section>

    <section id="account-apporteur" tabIndex={-1} aria-labelledby="account-apporteur-title" className="scroll-mt-24 rounded-3xl border border-gray-100 bg-white p-6 shadow-soft focus:outline-none md:p-8">
      <h2 id="account-apporteur-title" className="flex items-center gap-3 font-heading text-xl font-normal text-haven-ink"><Handshake size={22} aria-hidden="true" />Espace apporteur</h2>
      <p className="mt-3 text-base text-gray-700">Recommandez Haven à un propriétaire : vous touchez <strong>{introducer.terms.ratePercent.toLocaleString('fr-FR')} % des frais Haven</strong> de chacune de ses locations pendant <strong>{introducer.terms.durationMonths} mois</strong> à partir de sa première réservation payée. <Link to="/apporteur" className="font-semibold text-haven-red underline underline-offset-4">Comment ça marche</Link></p>
      <div className="mt-4"><CodeBox code={introducer.code} label="Votre code apporteur" /></div>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div><h3 className="font-semibold text-haven-ink">Propriétaires apportés</h3>
          {introducer.owners.length ? <ul className="mt-2 space-y-1 text-base text-gray-700">{introducer.owners.map((item, index) => <li key={`${item.attachedAt}-${index}`} className="flex justify-between gap-3"><span>{item.name}</span><span className="text-sm text-gray-600">{item.ratePercent.toLocaleString('fr-FR')} %{item.endsAt ? ` · jusqu’au ${dateFr(item.endsAt)}` : ' · en attente d’une 1re réservation'}</span></li>)}</ul>
            : <p className="mt-2 text-base text-gray-600">Aucun pour l’instant.</p>}
        </div>
        <div><h3 className="flex items-center gap-2 font-semibold text-haven-ink"><BadgeEuro size={18} aria-hidden="true" />Vos gains</h3>
          <p className="mt-2 text-base text-gray-700">À verser : <strong>{formatEuros(introducer.dueCents / 100)}</strong> · déjà versé : {formatEuros(introducer.paidCents / 100)}</p>
          <p className="text-sm text-gray-600">Versement par virement dès {formatEuros(introducer.thresholdCents / 100)} de gains.</p>
          {introducer.earnings.length > 0 && <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-sm text-gray-700">{introducer.earnings.map(item => <li key={item.id} className="flex justify-between gap-3"><span>{monthFr(item.month)}{item.listingTitle ? ` · ${item.listingTitle}` : ''}</span><span>{formatEuros(item.cents / 100)} · {EARNING[item.status]}</span></li>)}</ul>}
        </div>
      </div>
      {(introducer.payoutNeeded || introducer.payout) && <div className="mt-5 rounded-2xl border border-gray-200 p-4">
        <h3 className="font-semibold text-haven-ink">Coordonnées pour vos versements</h3>
        {introducer.payoutNeeded && <p className="mt-1 text-base text-haven-red">Vous avez des gains : indiquez vos coordonnées bancaires pour être payé.</p>}
        <PayoutForm current={introducer.payout} onSaved={load} />
      </div>}
      {introducer.broughtBy && <p className="mt-4 rounded-xl bg-haven-sand p-3 text-base text-haven-ink">Un apporteur est enregistré pour vos annonces depuis le {dateFr(introducer.broughtBy.attachedAt)}.</p>}
      {introducer.canAttach && <div className="mt-4"><p className="mb-2 text-base text-gray-700">Propriétaire, quelqu’un vous a conseillé Haven ? Saisissez son code avant votre première réservation reçue.</p><AttachCode placeholder="APPORT-…" onDone={load} /></div>}
    </section>
  </>;
}
