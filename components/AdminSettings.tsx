import { AdminPromoCodes } from './AdminPromoCodes';
import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { LEGACY_RULES, RULE_LABELS, type BusinessRules, type RulesVersion } from '../services/businessRules';
import { HELP_QUESTIONS, HELP_THEMES } from '../pages/HelpPage';
import { askConfirm } from './HavenDialogs';
import { useKeptState } from './AdminListKit';

/**
 * Lot 8, settings: business rules with a date of effect, switches of sensitive features and maintenance, the
 * information banner (never on the home page), automatic alerts (on/off, test without effect, history), and the
 * help questions (the current ones are the starting point).
 */
const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const field = 'mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-normal disabled:bg-gray-50';
type Section = 'RULES' | 'SWITCHES' | 'ALERTS' | 'HELP' | 'PROMOS';
const ALERT_LABELS: Record<string, string> = {
  MISSING_INVENTORY: 'État des lieux manquant 24 h après l’arrivée ou le départ', REPEATED_PROBLEMS: '3 incidents ou signalements en 30 jours sur un logement',
  BAD_REVIEW: 'Avis de 2/5 ou moins', INCONSISTENCY: 'Incohérences séjours, calendrier et paiements (chaque jour)', HIGH_DEMAND: '10 recherches sans résultat ou plus en une semaine sur une ville (chaque jour)',
};

export function AdminSettings({ isPrincipal, canWriteContent, canWriteMonitoring, canReadPromos = false, canWritePromos = false }: { isPrincipal: boolean; canWriteContent: boolean; canWriteMonitoring: boolean; canReadPromos?: boolean; canWritePromos?: boolean }) {
  const [section, setSection] = useKeptState<Section>('settings-section', 'RULES');
  return <section className="space-y-5">
    <div><h2 className="text-xl font-bold text-haven-ink">Paramètres</h2><p className="mt-1 text-sm text-gray-500">Règles métier, codes promo, interrupteurs, bandeau d’information, alertes automatiques et questions de l’aide.</p></div>
    <nav className="flex flex-wrap gap-2">{([['RULES', 'Règles métier'], ...(canReadPromos ? [['PROMOS', 'Codes promo']] : []), ['SWITCHES', 'Interrupteurs et bandeau'], ['ALERTS', 'Alertes automatiques'], ['HELP', 'Aide']] as [Section, string][]).map(([id, text]) =>
      <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)} className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${section === id ? 'border-haven-navy bg-haven-navy text-white' : 'border-gray-200 text-haven-ink'}`}>{text}</button>)}</nav>
    {section === 'RULES' && <Rules canEdit={isPrincipal} />}
    {section === 'PROMOS' && canReadPromos && <AdminPromoCodes canEdit={canWritePromos} />}
    {section === 'SWITCHES' && <Switches isPrincipal={isPrincipal} canWriteContent={canWriteContent} />}
    {section === 'ALERTS' && <Alerts canEdit={canWriteMonitoring} />}
    {section === 'HELP' && <Help canEdit={canWriteContent} />}
  </section>;
}

function Rules({ canEdit }: { canEdit: boolean }) {
  const [data, setData] = useState<{ current: BusinessRules; versions: RulesVersion[] } | null>(null);
  const [form, setForm] = useState<Record<keyof BusinessRules, string> | null>(null);
  const [effectiveFrom, setEffectiveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  useEffect(() => { void call('/api/admin/business-rules').then(setData).catch(cause => toast.error(cause.message)); }, []);
  const display = (rules: BusinessRules) => ({ commissionRate: `${Math.round(rules.commissionRate * 1000) / 10} %`, tenantFullRefundAfterDays: `${rules.tenantFullRefundAfterDays} j`, tenantHalfRefundFromDays: `${rules.tenantHalfRefundFromDays} j`, ownerCancellationDays: `${rules.ownerCancellationDays} j`, depositCents: `${rules.depositCents / 100} €`, maxNights: `${rules.maxNights} nuits`, referralCreditCents: `${rules.referralCreditCents / 100} €` });
  const start = () => { const rules = data?.current || LEGACY_RULES; setForm({ commissionRate: String(rules.commissionRate * 100), tenantFullRefundAfterDays: String(rules.tenantFullRefundAfterDays), tenantHalfRefundFromDays: String(rules.tenantHalfRefundFromDays), ownerCancellationDays: String(rules.ownerCancellationDays), depositCents: String(rules.depositCents / 100), maxNights: String(rules.maxNights), referralCreditCents: String(rules.referralCreditCents / 100) }); };
  const save = async () => {
    if (!form) return;
    const rules = { commissionRate: Number(form.commissionRate.replace(',', '.')) / 100, tenantFullRefundAfterDays: Number(form.tenantFullRefundAfterDays), tenantHalfRefundFromDays: Number(form.tenantHalfRefundFromDays), ownerCancellationDays: Number(form.ownerCancellationDays), depositCents: Math.round(Number(form.depositCents.replace(',', '.')) * 100), maxNights: Number(form.maxNights), referralCreditCents: Math.round(Number(form.referralCreditCents.replace(',', '.')) * 100) };
    if (!await askConfirm({ title: `Appliquer ces règles à partir du ${effectiveFrom} ?`, confirmLabel: 'Enregistrer', danger: true, consequences: ['Elles s’appliquent aux réservations créées à partir de cette date ; les réservations existantes gardent leurs règles.', 'Vérifiez que vos conditions générales et la page d’aide disent la même chose.', 'Le changement est inscrit au journal.'] })) return;
    try { setData(await call('/api/admin/business-rules', { rules, effectiveFrom, note })); setForm(null); setNote(''); toast.success('Règles enregistrées.'); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); }
  };
  if (!data) return <Loader2 size={16} className="animate-spin text-gray-400" />;
  const shown = display(data.current);
  const units: Record<keyof BusinessRules, string> = { commissionRate: '%', tenantFullRefundAfterDays: 'jours', tenantHalfRefundFromDays: 'jours', ownerCancellationDays: 'jours', depositCents: '€', maxNights: 'nuits', referralCreditCents: '€' };
  return <div className="space-y-4">
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{(Object.keys(RULE_LABELS) as (keyof BusinessRules)[]).map(key => <div key={key} className="rounded-xl border border-gray-100 bg-white p-3"><dt className="text-xs text-gray-500">{RULE_LABELS[key].replace(' (centimes)', '')}</dt><dd className="mt-1 font-bold text-haven-ink">{shown[key]}</dd></div>)}</dl>
    {canEdit ? !form ? <button type="button" onClick={start} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Préparer un changement</button> : <div className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{(Object.keys(RULE_LABELS) as (keyof BusinessRules)[]).map(key => <label key={key} className="block text-sm font-semibold text-haven-ink">{RULE_LABELS[key].replace(' (centimes)', '')} ({units[key]})<input inputMode="decimal" value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} className={field} /></label>)}</div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold text-haven-ink">Date d’effet<input type="date" min={new Date().toISOString().slice(0, 10)} value={effectiveFrom} onChange={event => setEffectiveFrom(event.target.value)} className={field} /></label>
        <label className="block text-sm font-semibold text-haven-ink">Motif<input value={note} onChange={event => setNote(event.target.value)} className={field} /></label></div>
      <div className="flex gap-2"><button type="button" disabled={note.trim().length < 3} onClick={() => void save()} className="min-h-11 rounded-xl bg-haven-red px-4 text-sm font-bold text-white disabled:opacity-40">Enregistrer</button><button type="button" onClick={() => setForm(null)} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-gray-600">Annuler</button></div>
    </div> : <p className="text-xs text-gray-500">Seul un administrateur Principal peut changer ces règles.</p>}
    {data.versions.length > 0 && <ul className="space-y-1 text-sm">{data.versions.map(version => <li key={version.id}><span className="text-gray-500">À partir du {version.effectiveFrom} · {version.createdBy} · </span>{Object.values(display(version.rules)).join(' · ')}<span className="block text-xs text-gray-500">{version.note}</span></li>)}</ul>}
  </div>;
}

function Switches({ isPrincipal, canWriteContent }: { isPrincipal: boolean; canWriteContent: boolean }) {
  const [data, setData] = useState<{ switches: Record<string, any>; banner: Record<string, any> } | null>(null);
  const [banner, setBanner] = useState<Record<string, any> | null>(null);
  useEffect(() => { void call('/api/admin/operations/settings').then(result => { setData(result); setBanner(result.banner); }).catch(cause => toast.error(cause.message)); }, []);
  const flip = async (key: string, value: boolean) => {
    const labels: Record<string, string> = { bookingsOpen: 'les réservations', paymentsOpen: 'les paiements', listingSubmissionsOpen: 'la publication d’annonces', maintenance: 'le mode maintenance' };
    if (!await askConfirm({ title: `${key === 'maintenance' ? (value ? 'Activer' : 'Arrêter') : value ? 'Rouvrir' : 'Suspendre'} ${labels[key]} ?`, confirmLabel: 'Confirmer', danger: key === 'maintenance' ? value : !value, consequences: key === 'maintenance' ? [value ? 'Réservations et paiements sont refusés, un bandeau prévient les visiteurs (sauf sur l’accueil).' : 'Le site fonctionne de nouveau normalement.'] : [value ? 'La fonction refonctionne immédiatement.' : 'La fonction est refusée par le serveur jusqu’à sa réouverture ; un bandeau prévient les visiteurs.'] })) return;
    try { const switches = await call('/api/admin/operations/switches', { [key]: value }); setData(current => current ? { ...current, switches } : current); toast.success('Enregistré.'); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
  };
  const saveBanner = async () => { try { setBanner(await call('/api/admin/operations/banner', banner)); toast.success(banner?.active ? 'Bandeau affiché.' : 'Bandeau retiré.'); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); } };
  if (!data || !banner) return <Loader2 size={16} className="animate-spin text-gray-400" />;
  return <div className="space-y-4">
    <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white text-sm">{([['bookingsOpen', 'Réservations'], ['paymentsOpen', 'Paiements'], ['listingSubmissionsOpen', 'Publication d’annonces'], ['maintenance', 'Mode maintenance']] as [string, string][]).map(([key, text]) => {
      const on = key === 'maintenance' ? data.switches.maintenance : data.switches[key];
      return <li key={key} className="flex flex-wrap items-center justify-between gap-2 p-3"><span className="font-semibold text-haven-ink">{text} <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${(key === 'maintenance' ? !on : on) ? 'bg-green-50 text-green-800' : 'bg-amber-100 text-amber-900'}`}>{key === 'maintenance' ? (on ? 'Active' : 'Arrêtée') : on ? 'Ouvert' : 'Suspendu'}</span></span>
        {isPrincipal && <button type="button" onClick={() => void flip(key, !on)} className="min-h-9 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-haven-ink">{key === 'maintenance' ? (on ? 'Arrêter' : 'Activer') : on ? 'Suspendre' : 'Rouvrir'}</button>}</li>; })}</ul>
    {!isPrincipal && <p className="text-xs text-gray-500">Seul un administrateur Principal peut actionner ces interrupteurs.</p>}
    <div className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
      <h3 className="font-bold text-haven-ink">Bandeau d’information</h3>
      <p className="text-xs text-gray-500">Affiché en haut de toutes les pages sauf l’accueil, qui reste inchangé.</p>
      <label className="block text-sm font-semibold text-haven-ink">Message<input disabled={!canWriteContent} value={banner.text || ''} maxLength={240} onChange={event => setBanner({ ...banner, text: event.target.value })} className={field} /></label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm font-semibold text-haven-ink">Ton<select disabled={!canWriteContent} value={banner.tone || 'INFO'} onChange={event => setBanner({ ...banner, tone: event.target.value })} className={field}><option value="INFO">Information</option><option value="WARNING">Avertissement</option></select></label>
        <label className="block text-sm font-semibold text-haven-ink">Jusqu’au (facultatif)<input disabled={!canWriteContent} type="date" value={banner.until || ''} onChange={event => setBanner({ ...banner, until: event.target.value })} className={field} /></label>
        <label className="flex items-end gap-2 pb-3 text-sm text-haven-ink"><input disabled={!canWriteContent} type="checkbox" checked={banner.active === true} onChange={event => setBanner({ ...banner, active: event.target.checked })} />Afficher</label>
      </div>
      {canWriteContent && <button type="button" onClick={() => void saveBanner()} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Enregistrer le bandeau</button>}
    </div>
  </div>;
}

function Alerts({ canEdit }: { canEdit: boolean }) {
  const [data, setData] = useState<{ alerts: Record<string, boolean>; runs: Record<string, any>[] } | null>(null);
  const [test, setTest] = useState<{ rule: string; title: string; detail: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setData(await call('/api/admin/operations/settings')); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Indisponible.'); } }, []);
  useEffect(() => { void load(); }, [load]);
  const toggle = async (rule: string, enabled: boolean) => { try { const result = await call('/api/admin/operations/alerts', { rule, enabled }); setData(current => current ? { ...current, alerts: result.alerts } : current); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); } };
  const runTest = async () => { setBusy(true); try { setTest((await call('/api/admin/operations/alerts', { test: true })).found); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Test impossible.'); } finally { setBusy(false); } };
  if (!data) return <Loader2 size={16} className="animate-spin text-gray-400" />;
  return <div className="space-y-4">
    <p className="text-sm text-gray-600">Chaque alerte ouvre un dossier dans Support (une seule fois) et prévient l’équipe par e-mail. Le test montre ce qui serait trouvé maintenant, sans rien ouvrir ni envoyer.</p>
    <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white text-sm">{Object.entries(ALERT_LABELS).map(([rule, text]) => <li key={rule} className="flex items-center justify-between gap-3 p-3">
      <span className="min-w-0 text-haven-ink">{text}</span>
      <label className="flex w-[5.5rem] shrink-0 items-center justify-end gap-2 whitespace-nowrap text-xs font-semibold"><input type="checkbox" disabled={!canEdit} checked={data.alerts[rule] !== false} onChange={event => void toggle(rule, event.target.checked)} />{data.alerts[rule] !== false ? 'Active' : 'Arrêtée'}</label>
    </li>)}</ul>
    <button type="button" disabled={busy} onClick={() => void runTest()} className="flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-haven-ink">{busy && <Loader2 size={14} className="animate-spin" />}Tester toutes les règles</button>
    {test && (test.length ? <ul className="space-y-2 text-sm">{test.map((item, index) => <li key={index} className="rounded-xl bg-amber-50 p-3"><span className="font-semibold text-haven-ink">{item.title}</span><span className="block text-xs text-gray-600">{item.detail}</span></li>)}</ul> : <p className="text-sm text-green-700">Rien à signaler aujourd’hui.</p>)}
    {data.runs.length > 0 && <div><h3 className="mb-1 text-sm font-bold text-haven-ink">Dernières exécutions</h3><ul className="space-y-1 text-xs text-gray-600">{[...data.runs].sort((a, b) => String(b.at).localeCompare(String(a.at))).map(run => <li key={run.id}>{new Date(run.at).toLocaleString('fr-FR')} · {run.kind === 'DAILY' ? 'quotidienne' : 'horaire'} · {run.found} trouvé(s), {run.opened} nouveau(x) dossier(s)</li>)}</ul></div>}
  </div>;
}

function Help({ canEdit }: { canEdit: boolean }) {
  const [questions, setQuestions] = useState<{ theme: string; q: string; a: string }[] | null>(null);
  const [published, setPublished] = useState<string | null>(null);
  useEffect(() => { void fetch('/api/help-content').then(response => response.json()).then(data => { setQuestions(Array.isArray(data?.questions) && data.questions.length ? data.questions : HELP_QUESTIONS); setPublished(data?.updatedAt ? `${String(data.updatedAt).slice(0, 10)} par ${data.updatedBy}` : null); }).catch(() => setQuestions(HELP_QUESTIONS)); }, []);
  const update = (index: number, patch: Partial<{ theme: string; q: string; a: string }>) => setQuestions(current => current!.map((item, other) => other === index ? { ...item, ...patch } : item));
  const move = (index: number, by: number) => setQuestions(current => { const next = [...current!]; const [item] = next.splice(index, 1); next.splice(Math.max(0, Math.min(next.length, index + by)), 0, item); return next; });
  const save = async () => {
    if (!await askConfirm({ title: 'Publier ces questions ?', confirmLabel: 'Publier', consequences: ['La page « Aide » affiche aussitôt cette liste.', 'Les réponses doivent rester fidèles aux conditions et au fonctionnement réel du site.'] })) return;
    try { const result = await call('/api/admin/operations/help', { questions }); setPublished(`${String(result.updatedAt).slice(0, 10)} par ${result.updatedBy}`); toast.success('Aide publiée.'); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Publication impossible.'); }
  };
  if (!questions) return <Loader2 size={16} className="animate-spin text-gray-400" />;
  return <div className="space-y-3">
    <p className="text-sm text-gray-600">{published ? `Version publiée le ${published}.` : 'La page affiche aujourd’hui les questions écrites dans le site ; elles servent de point de départ.'}</p>
    <ol className="space-y-3">{questions.map((item, index) => <li key={index} className="space-y-2 rounded-2xl border border-gray-100 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <select disabled={!canEdit} value={item.theme} onChange={event => update(index, { theme: event.target.value })} className="h-9 rounded-lg border border-gray-200 px-2 text-xs">{HELP_THEMES.map(theme => <option key={theme.id} value={theme.id}>{theme.label}</option>)}</select>
        {canEdit && <><button type="button" onClick={() => move(index, -1)} className="text-xs underline">Monter</button><button type="button" onClick={() => move(index, 1)} className="text-xs underline">Descendre</button><button type="button" onClick={() => setQuestions(current => current!.filter((_, other) => other !== index))} className="text-xs text-haven-red underline">Retirer</button></>}
      </div>
      <input disabled={!canEdit} value={item.q} onChange={event => update(index, { q: event.target.value })} className="h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-semibold" />
      <textarea disabled={!canEdit} value={item.a} onChange={event => update(index, { a: event.target.value })} rows={3} className="w-full rounded-xl border border-gray-200 p-3 text-sm" />
    </li>)}</ol>
    {canEdit && <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setQuestions(current => [...current!, { theme: HELP_THEMES[0].id, q: '', a: '' }])} className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-haven-ink">Ajouter une question</button><button type="button" onClick={() => void save()} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Publier</button></div>}
  </div>;
}
