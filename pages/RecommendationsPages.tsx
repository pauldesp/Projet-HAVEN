import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BadgeEuro, ChevronRight, Copy, Gift, Handshake, Info, Landmark, ListChecks, QrCode, Send } from 'lucide-react';
import { toast } from 'sonner';
import QRCode from 'qrcode';
import { authenticatedFetch } from '../services/serverApi';
import { copyText, shareOrCopy } from '../services/share';
import { formatEuros } from '../services/money';
import { type RewardValue } from '../services/sponsorship';
import { shareLink } from '../services/pendingSponsorCode';
import { introducerInvitation, referralInvitation } from '../services/invitationMessage';

/**
 * « Recommander Haven » (Paul, 18 December 2026): a space of its own for the referral and introducer programmes,
 * organised like a banking app: a menu of short entries (invite, follow, understand), each opening a short page.
 * The rules are unchanged (services/sponsorship*.ts).
 */
export type SponsorshipData = {
  referral: { code: string; campaign: { tenant: RewardValue; sponsor: RewardValue; endsAt: string | null }; sponsored: { name: string; attachedAt: string; status: 'SIGNED_UP' | 'BOOKED' | 'REWARDED' }[];
    rewards: { id: string; kind: 'PERCENT' | 'AMOUNT'; value: number; remainingCents?: number; expiresAt: string }[]; legacyCreditCents: number; mine: { tenant: RewardValue; used: boolean } | null };
  introducer: { code: string; terms: { ratePercent: number; durationMonths: number }; owners: { name: string; attachedAt: string; ratePercent: number; durationMonths: number; endsAt: string | null }[];
    earnings: { id: string; month: string; cents: number; status: 'DUE' | 'PAID' | 'CANCELLED'; listingTitle?: string }[]; dueCents: number; paidCents: number; payments: { month: string; cents: number; paidOn: string }[];
    payout: { status: string; holder: string; iban: string; siret: string } | null; payoutNeeded: boolean; broughtBy: { attachedAt: string } | null;
    payoutRequest: { amountCents: number; requestedAt: string } | null };
};
const dateFr = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const monthFr = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const STATUS = { SIGNED_UP: 'Inscrit', BOOKED: 'A réservé', REWARDED: 'Arrivé : récompense reçue' } as const;
const EARNING = { DUE: 'À verser', PAID: 'Versé', CANCELLED: 'Annulé' } as const;

async function call<T>(url: string, body?: unknown): Promise<T> {
  const response = await authenticatedFetch(url, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Action impossible pour le moment.');
  return data as T;
}

function useSponsorship() {
  const [data, setData] = useState<SponsorshipData | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); void call<SponsorshipData>('/api/me/sponsorship').then(setData).catch(() => setFailed(true)); };
  useEffect(load, []);
  return { data, failed, load };
}

// ---- Layout pieces ----
function Page({ title, back, children }: { title: string; back?: { to: string; label: string }; children: React.ReactNode }) {
  return <div className="min-h-screen bg-haven-cream px-4 py-6 sm:py-10">
    <div className="mx-auto max-w-2xl">
      {back && <Link to={back.to} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-gray-700 hover:text-haven-red"><ArrowLeft size={18} aria-hidden="true" />{back.label}</Link>}
      <h1 className="mt-2 font-heading text-[1.75rem] font-normal text-haven-ink sm:text-4xl">{title}</h1>
      <div className="mt-6 space-y-6">{children}</div>
    </div>
  </div>;
}
function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <section aria-label={title}>
    <h2 className="font-heading text-xl font-normal text-haven-ink">{title}</h2>
    {hint && <p className="mt-1 text-sm text-gray-700">{hint}</p>}
    <div className="mt-3 divide-y divide-gray-100 overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-soft">{children}</div>
  </section>;
}
const rowClass = 'flex min-h-16 w-full items-center gap-4 px-5 py-4 text-left text-base text-haven-ink hover:bg-haven-sand/60 focus-visible:bg-haven-sand focus-visible:outline-none';
function RowLink({ to, icon: Icon, label, detail, badge }: { to: string; icon: React.ElementType; label: string; detail?: string; badge?: string }) {
  return <Link to={to} className={rowClass}>
    <Icon size={22} className="shrink-0 text-haven-navy" aria-hidden="true" />
    <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span>{detail && <span className="block text-sm text-gray-600">{detail}</span>}</span>
    {badge && <span className="rounded-full bg-haven-red px-2.5 py-0.5 text-xs font-bold text-white">{badge}</span>}
    <ChevronRight size={20} className="shrink-0 text-gray-500" aria-hidden="true" />
  </Link>;
}
function RowButton({ onClick, icon: Icon, label, detail, expanded }: { onClick: () => void; icon: React.ElementType; label: string; detail?: string; expanded?: boolean }) {
  return <button type="button" onClick={onClick} aria-expanded={expanded} className={rowClass}>
    <Icon size={22} className="shrink-0 text-haven-navy" aria-hidden="true" />
    <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span>{detail && <span className="block text-sm text-gray-600">{detail}</span>}</span>
    <ChevronRight size={20} className={`shrink-0 text-gray-500 transition-transform ${expanded ? 'rotate-90' : ''}`} aria-hidden="true" />
  </button>;
}
function Loading({ failed, retry }: { failed: boolean; retry: () => void }) {
  return failed
    ? <p className="rounded-3xl bg-white p-6 text-base text-gray-700">Vos informations ne peuvent pas être chargées pour le moment. <button type="button" onClick={retry} className="font-semibold text-haven-red underline">Réessayer</button></p>
    : <p role="status" className="text-base text-gray-600">Chargement…</p>;
}
/** A big figure, as on a banking offer: the amount, or the percentage of Haven's fee. */
function Offer({ tag, tone, reward, text }: { tag: string; tone: 'red' | 'navy'; reward: RewardValue | { label: string }; text: string }) {
  // Whole euros without decimals, like a banking offer (« 20 € »).
  const big = 'label' in reward ? reward.label : reward.kind === 'PERCENT' ? `${reward.value.toLocaleString('fr-FR')} %` : reward.value % 100 ? formatEuros(reward.value / 100) : `${(reward.value / 100).toLocaleString('fr-FR')}\u00a0€`;
  const unit = 'label' in reward ? '' : reward.kind === 'PERCENT' ? 'des frais Haven' : 'sur les frais Haven';
  return <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-soft">
    <span className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${tone === 'red' ? 'bg-haven-blush text-haven-red' : 'bg-haven-navy/5 text-haven-navy'}`}>{tag}</span>
    <p className={`mt-3 font-heading text-4xl ${tone === 'red' ? 'text-haven-red' : 'text-haven-navy'}`}>{big}{unit && <span className="ml-2 font-body text-base text-gray-700">{unit}</span>}</p>
    <p className="mt-2 text-base text-gray-700">{text}</p>
  </div>;
}

/** Invite: share (or copy) the link, show a QR code to scan, copy the code. */
function Invite({ code, message }: { code: string; message: (link: string) => string }) {
  const link = shareLink(window.location.origin, code);
  const [qr, setQr] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  useEffect(() => { if (qrOpen && !qr) void QRCode.toDataURL(link, { margin: 1, width: 240, color: { dark: '#0B245B', light: '#FFFFFF' } }).then(setQr).catch(() => toast.error('Le QR code n’a pas pu être créé.')); }, [qrOpen, qr, link]);
  // The phone's share sheet (Messages, WhatsApp, Mail…) with a ready-made message that contains the link. Where the
  // browser has no share sheet (computer, or a test address without https), the whole message is copied instead.
  const share = async () => {
    const result = await shareOrCopy({ title: 'Haven', text: message(link) });
    if (result === 'copied') toast.success('Message d’invitation copié : collez-le dans un SMS, un e-mail ou une messagerie.');
    else if (result === 'unavailable') toast.error('Partage impossible : copiez le lien affiché sous « Copier mon code ».');
  };
  const copy = async (text: string, done: string) => { if (await copyText(text)) toast.success(done); else toast.error('Copie impossible : sélectionnez le texte affiché.'); };
  return <Group title="Invitez">
    <RowButton onClick={() => void share()} icon={Send} label="Envoyez une invitation" detail="Par message, e-mail ou réseau social" />
    <RowButton onClick={() => setQrOpen(open => !open)} expanded={qrOpen} icon={QrCode} label="Faites scanner le QR code" detail="La personne l’ouvre avec l’appareil photo de son téléphone" />
    {qrOpen && <div className="flex justify-center bg-haven-sand/40 p-5">{qr ? <img src={qr} alt={`QR code de votre lien d’invitation ${code}`} width={240} height={240} className="rounded-2xl bg-white p-2" /> : <p role="status" className="text-sm text-gray-600">Création du QR code…</p>}</div>}
    <RowButton onClick={() => setCodeOpen(open => !open)} expanded={codeOpen} icon={Copy} label="Copier mon code ou mon lien" detail={code} />
    {codeOpen && <div className="space-y-3 bg-haven-sand/40 p-5">
      <p className="break-all rounded-xl bg-white px-4 py-3 font-mono text-sm text-haven-ink">{link}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copy(code, 'Code copié.')} className="min-h-11 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-haven-ink">Copier le code</button>
        <button type="button" onClick={() => void copy(link, 'Lien copié.')} className="min-h-11 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-haven-ink">Copier le lien</button>
      </div>
    </div>}
  </Group>;
}

// ---- Pages ----
export function RecommendationsHub() {
  const { data } = useSponsorship();
  const rewardsCount = data ? data.referral.rewards.length + (data.referral.legacyCreditCents > 0 ? 1 : 0) : 0;
  return <Page title="Recommander Haven">
    <p className="text-base text-gray-700">Recommandez Haven à quelqu’un qui n’a pas encore de compte, et soyez récompensé.</p>
    <Group title="Parrainage" hint="Pour quelqu’un qui cherche une chambre">
      <RowLink to="/recommandations/parrainage" icon={Gift} label="Parrainer vos proches" />
      <RowLink to="/recommandations/parrainage/suivi" icon={ListChecks} label="Suivre vos parrainages" badge={rewardsCount ? `${rewardsCount} récompense${rewardsCount > 1 ? 's' : ''}` : undefined} />
      <RowLink to="/parrainage" icon={Info} label="Comprendre le parrainage" />
    </Group>
    <Group title="Apport d’affaires" hint="Pour un propriétaire qui a des chambres à louer">
      <RowLink to="/recommandations/apport" icon={Handshake} label="Recommander un propriétaire" />
      <RowLink to="/recommandations/apport/suivi" icon={BadgeEuro} label="Suivre vos apports et vos gains" badge={data?.introducer.payoutNeeded ? 'Coordonnées à donner' : data?.introducer.dueCents ? formatEuros(data.introducer.dueCents / 100) : undefined} />
      <RowLink to="/apporteur" icon={Info} label="Comprendre l’apport d’affaires" />
    </Group>
  </Page>;
}

export function ReferralInvitePage() {
  const { data, failed, load } = useSponsorship();
  return <Page title="Parrainer vos proches" back={{ to: '/recommandations', label: 'Recommander Haven' }}>
    {!data ? <Loading failed={failed} retry={load} /> : <>
      <Invite code={data.referral.code} message={link => referralInvitation(link, data.referral.campaign.tenant)} />
      <section aria-labelledby="referral-offer" className="space-y-3">
        <h2 id="referral-offer" className="font-heading text-xl font-normal text-haven-ink">Votre offre</h2>
        <Offer tag="Pour vous" tone="red" reward={data.referral.campaign.sponsor} text="pour chaque filleul arrivé dans son logement, à utiliser sur une prochaine location dans les 12 mois." />
        <Offer tag="Pour votre filleul" tone="navy" reward={data.referral.campaign.tenant} text="sur une prochaine réservation, s’il crée son compte avec votre lien ou votre code." />
        <p className="text-sm text-gray-600">{data.referral.campaign.endsAt ? `Offre valable jusqu’au ${dateFr(data.referral.campaign.endsAt)}. ` : ''}Réservé aux personnes qui n’ont pas encore de compte Haven. Chaque réduction s’applique à une réservation dont les frais de service Haven atteignent au moins son montant. <Link to="/parrainage" className="font-semibold text-haven-red underline underline-offset-4">Comprendre le parrainage</Link></p>
      </section>
    </>}
  </Page>;
}

export function ReferralFollowPage() {
  const { data, failed, load } = useSponsorship();
  return <Page title="Suivre vos parrainages" back={{ to: '/recommandations', label: 'Recommander Haven' }}>
    {!data ? <Loading failed={failed} retry={load} /> : <>
      <Group title="Vos récompenses">
        {data.referral.rewards.map(item => <div key={item.id} className="flex items-center justify-between gap-3 px-5 py-4 text-base"><span className="font-semibold text-haven-ink">{item.kind === 'PERCENT' ? `${item.value} % des frais Haven` : formatEuros((item.remainingCents ?? item.value) / 100)}</span><span className="text-sm text-gray-600">jusqu’au {dateFr(item.expiresAt)}</span></div>)}
        {data.referral.legacyCreditCents > 0 && <div className="flex items-center justify-between gap-3 px-5 py-4 text-base"><span className="font-semibold text-haven-ink">{formatEuros(data.referral.legacyCreditCents / 100)}</span><span className="text-sm text-gray-600">crédit Haven</span></div>}
        {!data.referral.rewards.length && !data.referral.legacyCreditCents && <p className="px-5 py-4 text-base text-gray-600">Aucune récompense en attente.</p>}
      </Group>
      <p className="-mt-3 text-sm text-gray-600">Vos récompenses sont déduites automatiquement des frais Haven d’une prochaine réservation, dès que ces frais atteignent au moins leur montant.</p>
      <Group title="Vos filleuls">
        {data.referral.sponsored.map((item, index) => <div key={`${item.attachedAt}-${index}`} className="flex items-center justify-between gap-3 px-5 py-4 text-base"><span className="font-semibold text-haven-ink">{item.name}</span><span className="text-sm text-gray-600">{STATUS[item.status]}</span></div>)}
        {!data.referral.sponsored.length && <p className="px-5 py-4 text-base text-gray-600">Personne pour l’instant. <Link to="/recommandations/parrainage" className="font-semibold text-haven-red underline underline-offset-4">Inviter un proche</Link></p>}
      </Group>
      {data.referral.mine && <p className="rounded-2xl bg-white p-4 text-base text-haven-ink">Vous avez été parrainé : {data.referral.mine.used ? 'votre réduction a été utilisée.' : 'votre réduction s’appliquera automatiquement à une prochaine réservation dont les frais de service Haven atteignent au moins son montant.'}</p>}
    </>}
  </Page>;
}

export function IntroducerInvitePage() {
  const { data, failed, load } = useSponsorship();
  return <Page title="Recommander un propriétaire" back={{ to: '/recommandations', label: 'Recommander Haven' }}>
    {!data ? <Loading failed={failed} retry={load} /> : <>
      <Invite code={data.introducer.code} message={introducerInvitation} />
      <section aria-labelledby="introducer-offer" className="space-y-3">
        <h2 id="introducer-offer" className="font-heading text-xl font-normal text-haven-ink">Votre offre</h2>
        <Offer tag="Pour vous" tone="red" reward={{ kind: 'PERCENT', value: data.introducer.terms.ratePercent }} text={`sur chacune de ses locations pendant ${data.introducer.terms.durationMonths} mois, à partir de sa première réservation payée. Versé par virement.`} />
        <Offer tag="Pour le propriétaire" tone="navy" reward={{ label: '0 %' }} text="de commission propriétaire et une publication gratuite : il garde 100 % du prix de ses nuits et de son forfait ménage." />
        <p className="text-sm text-gray-600">Réservé aux propriétaires qui n’ont pas encore de compte Haven. <Link to="/apporteur" className="font-semibold text-haven-red underline underline-offset-4">Comprendre l’apport d’affaires</Link></p>
      </section>
    </>}
  </Page>;
}

function PayoutForm({ current, onSaved }: { current: SponsorshipData['introducer']['payout']; onSaved: () => void }) {
  const [form, setForm] = useState({ status: current?.status || '', holder: current?.holder || '', iban: '', siret: current?.siret || '' });
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try { await call('/api/me/introducer/payout', form); toast.success('Coordonnées enregistrées.'); setForm(previous => ({ ...previous, iban: '' })); onSaved(); }
    catch (error) { toast.error((error as Error).message); }
    finally { setBusy(false); }
  };
  const field = 'mt-1 h-11 w-full rounded-xl border border-gray-300 px-3 text-base font-normal';
  return <form onSubmit={submit} className="grid gap-3 p-5 sm:grid-cols-2">
    <fieldset className="sm:col-span-2"><legend className="text-sm font-semibold text-haven-ink">Vous êtes</legend>
      <div className="mt-1 flex flex-wrap gap-4">{[['PARTICULIER', 'Un particulier'], ['PROFESSIONNEL', 'Un professionnel (SIRET)']].map(([value, label]) =>
        <label key={value} className="inline-flex min-h-11 items-center gap-2 text-base"><input type="radio" name="payout-status" checked={form.status === value} onChange={() => setForm({ ...form, status: value })} />{label}</label>)}</div>
    </fieldset>
    <label className="text-sm font-semibold text-haven-ink">Titulaire du compte<input required value={form.holder} onChange={event => setForm({ ...form, holder: event.target.value })} className={field} autoComplete="name" /></label>
    <label className="text-sm font-semibold text-haven-ink">IBAN{current && <span className="font-normal text-gray-600"> (enregistré : {current.iban})</span>}<input required value={form.iban} onChange={event => setForm({ ...form, iban: event.target.value.toUpperCase() })} className={`${field} font-mono`} placeholder="FR76 …" autoComplete="off" /></label>
    {form.status === 'PROFESSIONNEL' && <label className="text-sm font-semibold text-haven-ink">SIRET<input required value={form.siret} onChange={event => setForm({ ...form, siret: event.target.value })} inputMode="numeric" className={field} /></label>}
    <div className="sm:col-span-2"><button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-haven-navy px-5 text-sm font-bold text-white disabled:opacity-50">Enregistrer mes coordonnées</button>
      <p className="mt-2 text-sm text-gray-600">Visibles uniquement par l’équipe Haven, pour vous verser vos gains.</p></div>
  </form>;
}

/** Advised minimum before asking to be paid: a recommendation, never a block (Paul, 18 December 2026). */
const ADVISED_PAYOUT_CENTS = 5_000;

/** The introducer asks Haven to pay what is due; Haven makes the bank transfer. One request at a time. */
function PayoutRequest({ data, onDone }: { data: SponsorshipData['introducer']; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    if (data.dueCents < ADVISED_PAYOUT_CENTS && !window.confirm(`Vous avez ${formatEuros(data.dueCents / 100)} à recevoir. Pour faciliter l’organisation, nous vous conseillons d’attendre d’avoir cumulé 50 €. Demander le paiement quand même ?`)) return;
    setBusy(true);
    try { await call('/api/me/introducer/payout-request', {}); toast.success('Demande envoyée : l’équipe Haven va vous faire le virement.'); onDone(); }
    catch (error) { toast.error((error as Error).message); }
    finally { setBusy(false); }
  };
  if (data.payoutRequest) return <p role="status" className="rounded-2xl bg-white p-4 text-base text-haven-ink shadow-soft">Paiement demandé le {dateFr(data.payoutRequest.requestedAt)} ({formatEuros(data.payoutRequest.amountCents / 100)}) : l’équipe Haven va vous faire le virement. Il apparaîtra ci-dessous une fois effectué.</p>;
  return <div className="space-y-2">
    <button type="button" onClick={() => void ask()} disabled={busy || !data.dueCents || !data.payout}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-haven-red px-6 font-bold text-white hover:bg-haven-red/90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
      <BadgeEuro size={18} aria-hidden="true" />Demander le paiement de mes gains
    </button>
    <p className="text-sm text-gray-600">{!data.dueCents ? 'Vous pourrez demander le paiement dès que vous aurez des gains.' : !data.payout ? 'Indiquez d’abord vos coordonnées bancaires ci-dessous.' : 'Haven vous verse vos gains par virement. Pour faciliter l’organisation, nous vous conseillons de demander le paiement à partir de 50 € cumulés.'}</p>
  </div>;
}

export function IntroducerFollowPage() {
  const { data, failed, load } = useSponsorship();
  return <Page title="Suivre vos apports et vos gains" back={{ to: '/recommandations', label: 'Recommander Haven' }}>
    {!data ? <Loading failed={failed} retry={load} /> : <>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-soft"><p className="text-sm text-gray-600">À verser</p><p className="mt-1 font-heading text-3xl text-haven-red">{formatEuros(data.introducer.dueCents / 100)}</p></div>
        <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-soft"><p className="text-sm text-gray-600">Déjà versé</p><p className="mt-1 font-heading text-3xl text-haven-navy">{formatEuros(data.introducer.paidCents / 100)}</p></div>
      </div>
      <PayoutRequest data={data.introducer} onDone={load} />
      {/* Always available, so that the bank details can be given before the first gains. */}
      <Group title="Vos coordonnées bancaires" hint={data.introducer.payoutNeeded ? 'Vous avez des gains : indiquez vos coordonnées pour être payé.' : data.introducer.payout ? 'Pour recevoir vos virements.' : 'À remplir dès maintenant ou à vos premiers gains.'}>
        <PayoutForm current={data.introducer.payout} onSaved={load} />
      </Group>
      <Group title="Virements reçus de Haven">
        {data.introducer.payments.map(item => <div key={`${item.month}-${item.paidOn}`} className="flex items-center justify-between gap-3 px-5 py-4 text-base"><span><span className="block font-semibold text-haven-ink">Le {dateFr(item.paidOn)}</span><span className="text-sm text-gray-600">gains de {monthFr(item.month)}</span></span><span className="font-semibold text-haven-ink">{formatEuros(item.cents / 100)}</span></div>)}
        {!data.introducer.payments.length && <p className="flex items-center gap-3 px-5 py-4 text-base text-gray-600"><Landmark size={20} aria-hidden="true" />Aucun virement pour l’instant.</p>}
      </Group>
      <Group title="Propriétaires apportés">
        {data.introducer.owners.map((item, index) => <div key={`${item.attachedAt}-${index}`} className="flex items-center justify-between gap-3 px-5 py-4 text-base"><span className="font-semibold text-haven-ink">{item.name}</span><span className="text-right text-sm text-gray-600">{item.ratePercent.toLocaleString('fr-FR')} %{item.endsAt ? ` · jusqu’au ${dateFr(item.endsAt)}` : ' · en attente d’une 1re réservation'}</span></div>)}
        {!data.introducer.owners.length && <p className="px-5 py-4 text-base text-gray-600">Aucun pour l’instant. <Link to="/recommandations/apport" className="font-semibold text-haven-red underline underline-offset-4">Recommander un propriétaire</Link></p>}
      </Group>
      {data.introducer.earnings.length > 0 && <Group title="Détail de vos gains">
        {data.introducer.earnings.map(item => <div key={item.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><span className="text-gray-700">{monthFr(item.month)}{item.listingTitle ? ` · ${item.listingTitle}` : ''}</span><span className="text-right"><span className="font-semibold text-haven-ink">{formatEuros(item.cents / 100)}</span><span className="block text-gray-600">{EARNING[item.status]}</span></span></div>)}
      </Group>}
      {data.introducer.broughtBy && <p className="rounded-2xl bg-white p-4 text-base text-haven-ink">Un apporteur est enregistré pour vos annonces depuis le {dateFr(data.introducer.broughtBy.attachedAt)}.</p>}
    </>}
  </Page>;
}
