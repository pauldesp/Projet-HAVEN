import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import { describeReward, type IntroducerEarning, type IntroducerTerms, type ReferralCampaign, type RewardValue } from '../services/sponsorship';
import { ScrollableRow } from './ScrollableRow';

/**
 * Back office, « Parrainage et apporteurs » (Paul, 17 December 2026): referral campaigns and introducer terms, who
 * brought whom, monthly statements to pay by bank transfer, and blocking a code in case of abuse.
 */
type Person = { id: string; name: string; email: string };
type Overview = {
  campaigns: ReferralCampaign[]; current: ReferralCampaign; terms: IntroducerTerms[]; currentTerms: IntroducerTerms;
  referrals: { tenant: Person; sponsor: Person; code: string; attachedAt: string; source: string; tenantReward: RewardValue; sponsorReward: RewardValue; booked: boolean; rewardedAt: string | null }[];
  rewardsOutstanding: number;
  introducers: { owner: Person; introducer: Person; code: string; attachedAt: string; source: string; ratePercent: number; durationMonths: number; firstPaidAt: string | null; endsAt: string | null }[];
  statements: { introducerId: string; month: string; cents: number; count: number; introducerDueCents: number; payable: boolean; introducer: Person; payout: { status: string; holder: string; iban: string; siret: string } | null }[];
  earnings: (IntroducerEarning & { introducerName: string })[];
  blockedCodes: { code: string; uid: string; blockedAt?: string }[];
};
type Section = 'SETTINGS' | 'REFERRALS' | 'INTRODUCERS' | 'STATEMENTS' | 'CODES';

const call = async (path: string, body?: unknown): Promise<Overview> => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const field = 'mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-normal';
const labelClass = 'block text-sm font-semibold text-haven-ink';
const day = (iso?: string | null) => iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const monthFr = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const SOURCES: Record<string, string> = { SIGNUP: 'à l’inscription', BOOKING: 'à la réservation', ACCOUNT: 'dans Mon compte', ADMIN: 'par l’équipe' };

function RewardInput({ label, value, onChange }: { label: string; value: { kind: string; value: string }; onChange: (value: { kind: string; value: string }) => void }) {
  return <fieldset className="rounded-xl border border-gray-100 p-3"><legend className="px-1 text-sm font-semibold text-haven-ink">{label}</legend>
    <div className="flex gap-2">
      <select aria-label={`${label} : type`} value={value.kind} onChange={event => onChange({ ...value, kind: event.target.value })} className="h-11 rounded-xl border border-gray-200 px-2 text-sm"><option value="AMOUNT">Montant (€)</option><option value="PERCENT">Pourcentage des frais Haven</option></select>
      <input aria-label={`${label} : valeur`} inputMode="decimal" value={value.value} onChange={event => onChange({ ...value, value: event.target.value })} className="h-11 w-24 rounded-xl border border-gray-200 px-3 text-sm" placeholder={value.kind === 'AMOUNT' ? '20' : '50'} />
    </div>
  </fieldset>;
}
const toReward = (input: { kind: string; value: string }) => ({ kind: input.kind, value: input.kind === 'AMOUNT' ? Math.round(Number(input.value.replace(',', '.')) * 100) : Number(input.value.replace(',', '.')) });

export function AdminSponsorship({ canEdit }: { canEdit: boolean }) {
  const [data, setData] = useState<Overview | null>(null);
  const [section, setSection] = useState<Section>('SETTINGS');
  const [busy, setBusy] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const [campaign, setCampaign] = useState({ name: '', startsAt: today, endsAt: today, tenant: { kind: 'AMOUNT', value: '' }, sponsor: { kind: 'AMOUNT', value: '' } });
  const [terms, setTerms] = useState({ ratePercent: '', durationMonths: '', effectiveFrom: today, note: '' });
  const [attach, setAttach] = useState({ owner: '', code: '' });
  const [block, setBlock] = useState('');
  const load = () => { void call('/api/admin/sponsorship').then(setData).catch(cause => toast.error(cause.message)); };
  useEffect(load, []);
  const run = async (path: string, body: unknown, done: string, after?: () => void) => {
    setBusy(true);
    try { setData(await call(path, body)); toast.success(done); after?.(); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
    finally { setBusy(false); }
  };
  if (!data) return <div className="flex justify-center py-12"><Loader2 className="animate-spin text-haven-navy" aria-label="Chargement" /></div>;
  const due = data.statements.reduce((sum, row) => sum + row.cents, 0);
  const sections: [Section, string][] = [['SETTINGS', 'Réglages'], ['REFERRALS', `Parrainages (${data.referrals.length})`], ['INTRODUCERS', `Apporteurs (${data.introducers.length})`], ['STATEMENTS', `Relevés à payer${data.statements.length ? ` (${data.statements.length})` : ''}`], ['CODES', 'Codes bloqués']];

  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl border border-gray-100 bg-white p-4"><p className="text-sm text-gray-600">Parrainage en vigueur</p><p className="mt-1 font-semibold text-haven-ink">Filleul : {describeReward(data.current.tenant)}<br />Parrain : {describeReward(data.current.sponsor)}</p><p className="mt-1 text-xs text-gray-600">{data.current.id === 'default' ? 'Montant habituel (Paramètres › règles)' : `Campagne « ${data.current.name} » jusqu’au ${day(data.current.endsAt)}`}</p></div>
      <div className="rounded-2xl border border-gray-100 bg-white p-4"><p className="text-sm text-gray-600">Apporteurs, nouveaux rattachements</p><p className="mt-1 font-semibold text-haven-ink">{data.currentTerms.ratePercent.toLocaleString('fr-FR')} % des frais Haven pendant {data.currentTerms.durationMonths} mois</p></div>
      <div className="rounded-2xl border border-gray-100 bg-white p-4"><p className="text-sm text-gray-600">À verser aux apporteurs</p><p className="mt-1 font-semibold text-haven-ink">{formatEuros(due / 100)}</p><p className="mt-1 text-xs text-gray-600">{data.rewardsOutstanding} récompense{data.rewardsOutstanding > 1 ? 's' : ''} de parrain en attente d’utilisation</p></div>
    </div>
    <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Toutes les réductions sont prises sur les frais Haven. Les sommes versées aux apporteurs sont à faire valider par votre comptable (TVA et déclarations non encore fixées).</p>

    <ScrollableRow><div className="flex gap-2" role="tablist" aria-label="Parrainage et apporteurs">
      {sections.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={section === id} onClick={() => setSection(id)} className={`min-h-11 whitespace-nowrap rounded-full border px-4 text-sm font-semibold ${section === id ? 'border-haven-navy bg-haven-navy text-white' : 'border-gray-200 bg-white text-haven-ink'}`}>{label}</button>)}
    </div></ScrollableRow>

    {section === 'SETTINGS' && <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-gray-100 bg-white p-5" aria-labelledby="campaigns-title">
        <h3 id="campaigns-title" className="font-heading text-lg text-haven-ink">Campagnes de parrainage</h3>
        <p className="mt-1 text-sm text-gray-600">Hors campagne, le montant habituel s’applique. Un filleul garde la campagne en vigueur le jour où il enregistre le code.</p>
        {canEdit && <form className="mt-3 space-y-3" onSubmit={event => { event.preventDefault(); void run('/api/admin/sponsorship/campaigns', { name: campaign.name, startsAt: campaign.startsAt, endsAt: campaign.endsAt, tenant: toReward(campaign.tenant), sponsor: toReward(campaign.sponsor) }, 'Campagne enregistrée.', () => setCampaign({ ...campaign, name: '' })); }}>
          <label className={labelClass}>Nom<input required value={campaign.name} onChange={event => setCampaign({ ...campaign, name: event.target.value })} className={field} placeholder="Rentrée 2027" /></label>
          <div className="grid grid-cols-2 gap-3"><label className={labelClass}>Du<input type="date" required value={campaign.startsAt} onChange={event => setCampaign({ ...campaign, startsAt: event.target.value })} className={field} /></label><label className={labelClass}>Au<input type="date" required value={campaign.endsAt} onChange={event => setCampaign({ ...campaign, endsAt: event.target.value })} className={field} /></label></div>
          <RewardInput label="Filleul (1re réservation)" value={campaign.tenant} onChange={tenant => setCampaign({ ...campaign, tenant })} />
          <RewardInput label="Parrain (prochaine location)" value={campaign.sponsor} onChange={sponsor => setCampaign({ ...campaign, sponsor })} />
          <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-50">Enregistrer la campagne</button>
        </form>}
        <ul className="mt-4 divide-y divide-gray-100 text-sm">{data.campaigns.length ? data.campaigns.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span><strong>{item.name}</strong> · {day(item.startsAt)} → {day(item.endsAt)}<br /><span className="text-gray-600">Filleul {describeReward(item.tenant)} · parrain {describeReward(item.sponsor)}</span></span>
          {canEdit && item.endsAt >= today && <button type="button" disabled={busy} onClick={() => void run(`/api/admin/sponsorship/campaigns/${item.id}/end`, {}, 'Campagne arrêtée.')} className="min-h-11 rounded-xl border border-gray-200 px-3 font-semibold text-haven-ink">Arrêter</button>}
        </li>) : <li className="py-2 text-gray-600">Aucune campagne pour l’instant.</li>}</ul>
      </section>
      <section className="rounded-2xl border border-gray-100 bg-white p-5" aria-labelledby="terms-title">
        <h3 id="terms-title" className="font-heading text-lg text-haven-ink">Rémunération des apporteurs</h3>
        <p className="mt-1 text-sm text-gray-600">S’applique aux propriétaires rattachés à partir de la date d’effet ; les propriétaires déjà rattachés gardent leurs conditions.</p>
        {canEdit && <form className="mt-3 grid grid-cols-2 gap-3" onSubmit={event => { event.preventDefault(); void run('/api/admin/sponsorship/terms', { ratePercent: Number(terms.ratePercent.replace(',', '.')), durationMonths: Number(terms.durationMonths), effectiveFrom: terms.effectiveFrom, note: terms.note }, 'Conditions enregistrées.'); }}>
          <label className={labelClass}>Part des frais Haven (%)<input required inputMode="decimal" value={terms.ratePercent} onChange={event => setTerms({ ...terms, ratePercent: event.target.value })} className={field} placeholder={String(data.currentTerms.ratePercent)} /></label>
          <label className={labelClass}>Durée (mois)<input required inputMode="numeric" value={terms.durationMonths} onChange={event => setTerms({ ...terms, durationMonths: event.target.value })} className={field} placeholder={String(data.currentTerms.durationMonths)} /></label>
          <label className={labelClass}>À partir du<input type="date" required value={terms.effectiveFrom} min={today} onChange={event => setTerms({ ...terms, effectiveFrom: event.target.value })} className={field} /></label>
          <label className={labelClass}>Note<input value={terms.note} onChange={event => setTerms({ ...terms, note: event.target.value })} className={field} placeholder="Campagne de lancement" /></label>
          <button type="submit" disabled={busy} className="col-span-2 min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-50">Enregistrer</button>
        </form>}
        <ul className="mt-4 divide-y divide-gray-100 text-sm">{data.terms.length ? data.terms.map(item => <li key={item.id} className="py-2">{item.ratePercent.toLocaleString('fr-FR')} % pendant {item.durationMonths} mois, à partir du {day(item.effectiveFrom)}<span className="text-gray-600">{item.createdBy ? ` · ${item.createdBy}` : ''}{item.note ? ` · ${item.note}` : ''}</span></li>)
          : <li className="py-2 text-gray-600">Valeurs de départ : 10 % pendant 12 mois.</li>}</ul>
      </section>
    </div>}

    {section === 'REFERRALS' && <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white">
      <table className="haven-table haven-table--stats w-full text-sm"><thead><tr className="text-left text-gray-600"><th className="p-3">Filleul</th><th className="p-3">Parrain</th><th className="p-3">Enregistré</th><th className="p-3">Conditions</th><th className="p-3">État</th></tr></thead>
        <tbody>{data.referrals.map(item => <tr key={item.tenant.id} className="border-t border-gray-100"><td className="p-3" data-label="Filleul">{item.tenant.name}<br /><span className="text-gray-600">{item.tenant.email}</span></td><td className="p-3" data-label="Parrain">{item.sponsor.name}<br /><span className="font-mono text-xs text-gray-600">{item.code}</span></td><td className="p-3" data-label="Enregistré">{day(item.attachedAt)}<br /><span className="text-gray-600">{SOURCES[item.source] || ''}</span></td><td className="p-3" data-label="Conditions">Filleul {describeReward(item.tenantReward)}<br />Parrain {describeReward(item.sponsorReward)}</td><td className="p-3" data-label="État">{item.rewardedAt ? `Arrivé, parrain récompensé le ${day(item.rewardedAt)}` : item.booked ? 'A réservé' : 'Inscrit'}</td></tr>)}
          {!data.referrals.length && <tr><td colSpan={5} className="p-4 text-gray-600">Aucun parrainage pour l’instant.</td></tr>}</tbody></table>
    </div>}

    {section === 'INTRODUCERS' && <div className="space-y-4">
      {canEdit && <form className="grid gap-3 rounded-2xl border border-gray-100 bg-white p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={event => { event.preventDefault(); void run('/api/admin/sponsorship/attach-owner', attach, 'Propriétaire rattaché.', () => setAttach({ owner: '', code: '' })); }}>
        <label className={labelClass}>E-mail du propriétaire<input required type="email" value={attach.owner} onChange={event => setAttach({ ...attach, owner: event.target.value })} className={field} /></label>
        <label className={labelClass}>Code de l’apporteur<input required value={attach.code} onChange={event => setAttach({ ...attach, code: event.target.value.toUpperCase() })} className={`${field} font-mono`} placeholder="APPORT-…" /></label>
        <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-50">Rattacher</button>
        <p className="text-sm text-gray-600 sm:col-span-3">Pour corriger un oubli à l’inscription : les membres ne peuvent enregistrer un code qu’à la création de leur compte.</p>
      </form>}
      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white">
        <table className="haven-table haven-table--stats w-full text-sm"><thead><tr className="text-left text-gray-600"><th className="p-3">Propriétaire</th><th className="p-3">Apporteur</th><th className="p-3">Conditions</th><th className="p-3">Période</th></tr></thead>
          <tbody>{data.introducers.map(item => <tr key={item.owner.id} className="border-t border-gray-100"><td className="p-3" data-label="Propriétaire">{item.owner.name}<br /><span className="text-gray-600">{item.owner.email}</span></td><td className="p-3" data-label="Apporteur">{item.introducer.name}<br /><span className="font-mono text-xs text-gray-600">{item.code}</span></td><td className="p-3" data-label="Conditions">{item.ratePercent.toLocaleString('fr-FR')} % · {item.durationMonths} mois<br /><span className="text-gray-600">rattaché {SOURCES[item.source] || ''} le {day(item.attachedAt)}</span></td><td className="p-3" data-label="Période">{item.firstPaidAt ? `${day(item.firstPaidAt)} → ${day(item.endsAt)}` : 'Commence à la 1re réservation payée'}</td></tr>)}
            {!data.introducers.length && <tr><td colSpan={4} className="p-4 text-gray-600">Aucun propriétaire apporté pour l’instant.</td></tr>}</tbody></table>
      </div>
    </div>}

    {section === 'STATEMENTS' && <div className="space-y-4">
      <p className="text-sm text-gray-600">Payez par virement depuis votre banque, puis marquez le relevé comme payé : l’apporteur est prévenu. Un apporteur est payable dès {formatEuros(50)} dus au total.</p>
      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white">
        <table className="haven-table haven-table--stats w-full text-sm"><thead><tr className="text-left text-gray-600"><th className="p-3">Apporteur</th><th className="p-3">Mois</th><th className="p-3">Montant</th><th className="p-3">Coordonnées</th><th className="p-3"><span className="sr-only">Action</span></th></tr></thead>
          <tbody>{data.statements.map(row => <tr key={`${row.introducerId}-${row.month}`} className="border-t border-gray-100"><td className="p-3" data-label="Apporteur">{row.introducer.name}<br /><span className="text-gray-600">{row.introducer.email}</span></td><td className="p-3" data-label="Mois">{monthFr(row.month)}<br /><span className="text-gray-600">{row.count} séjour{row.count > 1 ? 's' : ''}</span></td><td className="p-3" data-label="Montant">{formatEuros(row.cents / 100)}{!row.payable && <><br /><span className="text-gray-600">Sous le seuil ({formatEuros(row.introducerDueCents / 100)} dus)</span></>}</td>
            <td className="p-3" data-label="Coordonnées">{row.payout ? <>{row.payout.holder} · {row.payout.status === 'PROFESSIONNEL' ? `pro, SIRET ${row.payout.siret}` : 'particulier'}<br /><span className="font-mono text-xs">{row.payout.iban}</span></> : <span className="text-haven-red">Coordonnées non transmises</span>}</td>
            <td className="p-3">{canEdit && <button type="button" disabled={busy || !row.payout} onClick={() => { if (window.confirm(`Confirmer le virement de ${formatEuros(row.cents / 100)} à ${row.introducer.name} pour ${monthFr(row.month)} ?`)) void run('/api/admin/sponsorship/statements/paid', { introducerId: row.introducerId, month: row.month }, 'Relevé marqué payé.'); }} className="min-h-11 rounded-xl bg-haven-navy px-3 font-bold text-white disabled:opacity-40">Marquer payé</button>}</td></tr>)}
            {!data.statements.length && <tr><td colSpan={5} className="p-4 text-gray-600">Rien à payer.</td></tr>}</tbody></table>
      </div>
      <details className="rounded-2xl border border-gray-100 bg-white p-4"><summary className="min-h-11 cursor-pointer font-semibold text-haven-ink">Détail des gains ({data.earnings.length})</summary>
        <ul className="mt-2 divide-y divide-gray-100 text-sm">{data.earnings.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span>{day(item.arrivedAt)} · {item.introducerName} · {item.listingTitle || item.bookingId}<br /><span className="text-gray-600">{item.ratePercent.toLocaleString('fr-FR')} % de {formatEuros(item.keptFeeCents / 100)} = {formatEuros(item.cents / 100)} · {item.status === 'DUE' ? 'à verser' : item.status === 'PAID' ? `versé le ${day(item.paidAt)}` : `annulé : ${item.cancelReason}`}</span></span>
          {canEdit && item.status === 'DUE' && <button type="button" disabled={busy} onClick={() => { const reason = window.prompt('Raison de l’annulation de ce gain ?'); if (reason) void run(`/api/admin/sponsorship/earnings/${item.id}/cancel`, { reason }, 'Gain annulé.'); }} className="min-h-11 rounded-xl border border-gray-200 px-3 font-semibold text-haven-ink">Annuler</button>}
        </li>)}{!data.earnings.length && <li className="py-2 text-gray-600">Aucun gain pour l’instant.</li>}</ul>
      </details>
    </div>}

    {section === 'CODES' && <div className="space-y-4">
      {canEdit && <form className="flex flex-wrap items-end gap-2 rounded-2xl border border-gray-100 bg-white p-4" onSubmit={event => { event.preventDefault(); void run('/api/admin/sponsorship/codes/block', { code: block, blocked: true }, 'Code bloqué.', () => setBlock('')); }}>
        <label className={`${labelClass} min-w-0 flex-1`}>Code à bloquer<input required value={block} onChange={event => setBlock(event.target.value.toUpperCase())} className={`${field} font-mono`} placeholder="PARRAIN-… ou APPORT-…" /></label>
        <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-haven-red px-4 text-sm font-bold text-white disabled:opacity-50">Bloquer</button>
      </form>}
      <p className="text-sm text-gray-600">Un code bloqué ne peut plus être enregistré par de nouvelles personnes ; ce qui est déjà acquis reste dû.</p>
      <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white text-sm">{data.blockedCodes.map(item => <li key={item.code} className="flex items-center justify-between gap-2 p-3"><span className="font-mono">{item.code}</span>
        {canEdit && <button type="button" disabled={busy} onClick={() => void run('/api/admin/sponsorship/codes/block', { code: item.code, blocked: false }, 'Code débloqué.')} className="min-h-11 rounded-xl border border-gray-200 px-3 font-semibold text-haven-ink">Débloquer</button>}</li>)}
        {!data.blockedCodes.length && <li className="p-3 text-gray-600">Aucun code bloqué.</li>}</ul>
    </div>}
  </div>;
}
