import { openInViewer } from './AdminViewer';
import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import { DOCUMENT_TITLES } from '../services/compliance';
import { ExportButton } from './AdminListKit';
import { askConfirm } from './HavenDialogs';

/**
 * Lot 7: compliance in the back office. Retention periods (simulation, then switched on by a Principal), the record
 * of processing, the registers of personal data breaches and of requests from authorities; versions of the legal
 * documents with who accepted them; DAC7 (yearly export and statement to each owner).
 */
const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const day = (value?: string) => value ? new Date(value.length === 10 ? `${value}T12:00:00Z` : value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const field = 'mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-normal';

/** What Haven processes, why and for how long (from the draft privacy policy; to be validated). */
const PROCESSING = [
  ['Compte, vérification d’identité et de domicile', 'Exécution du contrat ; lutte contre la fraude', 'Membres', '3 ans après la dernière connexion ; pièces supprimées à l’effacement'],
  ['Réservations, paiements, cautions, factures', 'Exécution du contrat ; obligations comptables', 'Locataires, propriétaires', '10 ans, sans le nom après suppression du compte'],
  ['États des lieux et incidents', 'Exécution du contrat ; preuve en cas de litige', 'Locataires, propriétaires', '5 ans après la fin du séjour'],
  ['Messagerie et support', 'Exécution du contrat ; assistance', 'Membres, visiteurs (contact)', '3 ans'],
  ['Informations fiscales des propriétaires (DAC7)', 'Obligation légale', 'Propriétaires', 'Selon l’obligation fiscale (à valider)'],
  ['Mesure d’audience', 'Intérêt légitime, sans cookie (exemption CNIL)', 'Visiteurs', 'Totaux par jour seulement'],
  ['E-mails de service', 'Exécution du contrat', 'Membres', 'Le temps de l’envoi et du suivi'],
];

export function AdminCompliance({ canGovern }: { canGovern: boolean }) {
  return <section className="space-y-6">
    <div>
      <h2 className="text-xl font-bold text-haven-ink">Conformité</h2>
      <p className="mt-1 text-sm text-gray-500">Durées de conservation, registre des traitements, violations de données et demandes des autorités. Choix du 5 décembre 2026, à faire valider par un juriste.</p>
    </div>
    <Retention canGovern={canGovern} />
    <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
      <h3 className="font-bold text-haven-ink">Registre des traitements</h3>
      <div className="overflow-x-auto"><table className="haven-table haven-table--stats w-full text-sm"><thead className="text-left text-[11px] uppercase tracking-wide text-gray-500"><tr><th className="p-2">Traitement</th><th className="p-2">Base légale</th><th className="p-2">Personnes</th><th className="p-2">Conservation</th></tr></thead>
        <tbody className="divide-y divide-gray-100">{PROCESSING.map(row => <tr key={row[0]}>{row.map((cell, index) => <td key={index} data-label={['Traitement', 'Base légale', 'Personnes', 'Conservation'][index]} className={`p-2 ${index === 0 ? 'font-semibold text-haven-ink' : 'text-gray-600'}`}>{cell}</td>)}</tr>)}</tbody></table></div>
      <p className="text-xs text-gray-500">Repris de la politique de confidentialité (brouillon). Sous-traitants : Google (hébergement, base, connexion), Stripe (paiements), Resend (e-mails).</p>
    </section>
    <Register kind="BREACH" />
    <Register kind="AUTHORITY" />
  </section>;
}

function Retention({ canGovern }: { canGovern: boolean }) {
  const [plan, setPlan] = useState<{ enabled: boolean; enabledBy: string | null; enabledAt: string | null; toWarn: number; rules: { id: string; label: string; period: string; action: string; count: number }[] } | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => { try { setPlan(await call('/api/admin/compliance/retention')); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Indisponible.'); } }, []);
  useEffect(() => { void load(); }, [load]);
  const toggle = async () => {
    if (!plan) return;
    if (!await askConfirm(plan.enabled
      ? { title: 'Arrêter la suppression automatique ?', confirmLabel: 'Arrêter', consequences: ['Plus rien n’est supprimé automatiquement ; la simulation reste visible.'] }
      : { title: 'Activer la suppression automatique ?', confirmLabel: 'Activer', danger: true, consequences: ['Chaque jour, ce qui a dépassé sa durée de conservation est supprimé, comme dans la simulation ci-dessus.', 'Les comptes inactifs reçoivent d’abord un e-mail, 30 jours avant.', 'Une suppression ne peut pas être annulée. À faire après validation des durées par un juriste.'] })) return;
    try { setPlan(await call('/api/admin/compliance/retention', { enabled: !plan.enabled })); toast.success(plan.enabled ? 'Suppression automatique arrêtée.' : 'Suppression automatique activée.'); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
  };
  return <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-bold text-haven-ink">Durées de conservation</h3>
      {plan && <span className={`rounded-full px-3 py-1 text-xs font-bold ${plan.enabled ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>{plan.enabled ? `Suppression automatique active (depuis le ${day(plan.enabledAt || '')}, ${plan.enabledBy})` : 'Simulation : rien n’est supprimé'}</span>}
    </div>
    {error && <p className="text-sm text-red-600">{error}</p>}
    {!plan && !error && <Loader2 size={16} className="animate-spin text-gray-400" />}
    {plan && <>
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100 text-sm">{plan.rules.map(rule => <li key={rule.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
        <span><span className="block font-semibold text-haven-ink">{rule.label}</span><span className="block text-xs text-gray-500">{rule.period} · {rule.action}</span></span>
        <span className={`font-semibold ${rule.count ? 'text-haven-red' : 'text-gray-500'}`}>{rule.count} à supprimer aujourd’hui</span>
      </li>)}</ul>
      <p className="text-xs text-gray-500">{plan.toWarn} compte{plan.toWarn > 1 ? 's' : ''} recevrai{plan.toWarn > 1 ? 'ent' : 't'} l’e-mail d’avertissement (30 jours avant la suppression).</p>
      {canGovern ? <button type="button" onClick={() => void toggle()} className={`min-h-11 rounded-xl px-4 text-sm font-bold ${plan.enabled ? 'border border-gray-200 text-haven-ink' : 'bg-haven-red text-white'}`}>{plan.enabled ? 'Arrêter la suppression automatique' : 'Activer la suppression automatique'}</button>
        : <p className="text-xs text-gray-500">Seul un administrateur Principal peut activer la suppression automatique.</p>}
    </>}
  </section>;
}

function Register({ kind }: { kind: 'BREACH' | 'AUTHORITY' }) {
  const [entries, setEntries] = useState<Record<string, string>[] | null>(null);
  const [form, setForm] = useState<Record<string, string> | null>(null);
  useEffect(() => { void call(`/api/admin/compliance/register?kind=${kind}`).then(result => setEntries(result.entries)).catch(() => setEntries([])); }, [kind]);
  const breach = kind === 'BREACH';
  const save = async () => {
    try { setEntries((await call('/api/admin/compliance/register', { kind, ...form })).entries); setForm(null); toast.success('Inscrit au registre.'); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); }
  };
  const fields: [string, string][] = breach
    ? [['description', 'Ce qui s’est passé'], ['data', 'Données concernées'], ['people', 'Nombre de personnes concernées'], ['consequences', 'Conséquences probables'], ['measures', 'Mesures prises'], ['cnilNotified', 'CNIL notifiée (date ou « non, risque faible »)'], ['membersInformed', 'Membres informés (date ou « non »)']]
    : [['authority', 'Autorité (police, impôts, mairie…)'], ['description', 'Ce qui est demandé'], ['legalBasis', 'Fondement invoqué (réquisition, article…)'], ['dataShared', 'Données transmises'], ['answeredOn', 'Réponse le (AAAA-MM-JJ)']];
  return <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-bold text-haven-ink">{breach ? 'Registre des violations de données' : 'Demandes des autorités'}</h3>
      {!form && <button type="button" onClick={() => setForm({ date: new Date().toISOString().slice(0, 10) })} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">{breach ? 'Inscrire une violation' : 'Inscrire une demande'}</button>}
    </div>
    {breach && <p className="text-xs text-gray-500">Toute violation est inscrite ici. Si elle présente un risque pour les personnes, la CNIL doit être prévenue dans les 72 heures (notifications.cnil.fr).</p>}
    {form && <div className="space-y-2 rounded-xl bg-gray-50 p-3">
      <label className="block text-sm font-semibold text-haven-ink">{breach ? 'Date de découverte' : 'Date de la demande'}<input type="date" value={form.date || ''} onChange={event => setForm({ ...form, date: event.target.value })} className={field} /></label>
      {fields.map(([key, label]) => <label key={key} className="block text-sm font-semibold text-haven-ink">{label}<input value={form[key] || ''} onChange={event => setForm({ ...form, [key]: event.target.value })} className={field} /></label>)}
      <div className="flex gap-2"><button type="button" onClick={() => void save()} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Inscrire</button><button type="button" onClick={() => setForm(null)} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-gray-600">Annuler</button></div>
    </div>}
    {entries && (entries.length ? <ul className="space-y-2 text-sm">{entries.map(entry => <li key={entry.id} className="rounded-xl bg-gray-50 p-3">
      <p className="font-semibold text-haven-ink">{day(entry.date)}{entry.authority ? ` · ${entry.authority}` : ''} · {entry.description}</p>
      {breach ? <p className="text-xs text-gray-600">Données : {entry.data || '—'} · Personnes : {entry.people || '—'} · Mesures : {entry.measures || '—'} · CNIL : {entry.cnilNotified || `à décider avant le ${day(entry.cnilDeadline)}`} · Membres : {entry.membersInformed || '—'}</p>
        : <p className="text-xs text-gray-600">Fondement : {entry.legalBasis || '—'} · Transmis : {entry.dataShared || '—'} · Réponse : {entry.answeredOn ? day(entry.answeredOn) : 'pas encore'}</p>}
      <p className="text-[11px] text-gray-400">Inscrit par {entry.createdBy}</p>
    </li>)}</ul> : <p className="text-sm text-gray-500">Aucune inscription.</p>)}
  </section>;
}

/** In the Légal tab: every published version, its kind of change, and how many members accepted the latest important one. */
export function LegalVersions() {
  const [data, setData] = useState<{ versions: { documentId: string; version: string; title: string; important: boolean; summary: string; publishedBy: string }[]; stats: { documentId: string; version: string; accepted: number; members: number }[] } | null>(null);
  useEffect(() => { void call('/api/admin/legal/versions').then(setData).catch(() => setData({ versions: [], stats: [] })); }, []);
  const open = async (documentId: string, version: string) => {
    try { const doc = await call(`/api/admin/legal/versions/${documentId}__${version.replace(/[^0-9]/g, '')}`); openInViewer({ kind: 'HTML', title: `${doc.title} · version ${version}`, html: `<!doctype html><meta charset="utf-8"><title>${doc.title}</title><body style="font-family:Arial;max-width:760px;margin:40px auto">${doc.content}</body>` }); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Version indisponible.'); }
  };
  if (!data) return null;
  return <section className="space-y-3 rounded-3xl border border-gray-100 bg-white p-4 sm:p-6">
    <h3 className="font-bold text-haven-ink">Versions publiées et acceptations</h3>
    {data.stats.length > 0 && <ul className="flex flex-wrap gap-2 text-xs">{data.stats.map(item => <li key={item.documentId} className="rounded-full bg-gray-100 px-3 py-1 text-haven-ink">{DOCUMENT_TITLES[item.documentId] || item.documentId} : {item.accepted}/{item.members} membres ont accepté la version du {day(item.version)}</li>)}</ul>}
    {data.versions.length ? <ul className="divide-y divide-gray-100 text-sm">{data.versions.map(item => <li key={`${item.documentId}-${item.version}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span><span className="font-semibold text-haven-ink">{item.title}</span> · {day(item.version)} · {item.important ? 'important' : 'mineur'} · {item.publishedBy}{item.summary ? <span className="block text-xs text-gray-500">{item.summary}</span> : null}</span>
      <button type="button" onClick={() => void open(item.documentId, item.version)} className="text-xs font-semibold underline">Lire cette version</button>
    </li>)}</ul> : <p className="text-sm text-gray-500">Aucune version archivée : la première sera créée à la prochaine publication.</p>}
  </section>;
}

/** In Finances: DAC7 yearly export and statement to each owner. */
export function AdminDac7() {
  const [year, setYear] = useState(() => new Date().getFullYear() - 1 < 2026 ? 2026 : new Date().getFullYear() - 1);
  const [lines, setLines] = useState<{ ownerId: string; name: string; email: string; hostStatus: string; taxNumber: string; siret: string; birthDate: string; address: string; quarters: number[]; feesCents: number; stays: number; listings: string[]; complete: boolean }[] | null>(null);
  useEffect(() => { setLines(null); void call(`/api/admin/compliance/dac7?year=${year}`).then(result => setLines(result.lines)).catch(cause => { toast.error(cause.message); setLines([]); }); }, [year]);
  const send = async () => {
    if (!await askConfirm({ title: `Envoyer les relevés ${year} ?`, confirmLabel: 'Envoyer', consequences: [`Chaque propriétaire payé en ${year} reçoit le relevé de ses revenus par trimestre, ses frais et son nombre de séjours.`, 'Un relevé déjà envoyé pour cette année ne repart pas.'] })) return;
    try { const result = await call('/api/admin/compliance/dac7/statements', { year }); toast.success(`${result.sent} relevé(s) envoyé(s)${result.already ? `, ${result.already} déjà envoyé(s)` : ''}.`); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Envoi impossible.'); }
  };
  const total = (line: { quarters: number[] }) => line.quarters.reduce((sum, value) => sum + value, 0);
  return <div className="space-y-4">
    <p className="text-sm text-gray-600">Revenus versés aux propriétaires via Haven (paiements réels seulement), par trimestre de paiement. À transmettre aux impôts avant le 31 janvier ; le format exact de la déclaration est à confirmer avec le comptable.</p>
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-sm font-semibold text-haven-ink">Année<input type="number" min={2026} max={2100} value={year} onChange={event => setYear(Number(event.target.value))} className="mt-1 block h-11 w-28 rounded-xl border border-gray-200 px-3 font-normal" /></label>
      {lines && <ExportButton filename={`dac7-${year}`} what="propriétaires" header={['Propriétaire', 'E-mail', 'Statut', 'Numéro fiscal', 'SIRET', 'Date de naissance', 'Adresse', 'T1 (€)', 'T2 (€)', 'T3 (€)', 'T4 (€)', 'Total (€)', 'Frais Haven (€)', 'Séjours', 'Logements', 'Dossier fiscal complet']}
        rows={lines.map(line => [line.name, line.email, line.hostStatus, line.taxNumber, line.siret, line.birthDate, line.address, ...line.quarters.map(value => (value / 100).toFixed(2)), (total(line) / 100).toFixed(2), (line.feesCents / 100).toFixed(2), line.stays, line.listings.join(' / '), line.complete ? 'oui' : 'non'])} />}
      {lines && lines.length > 0 && <button type="button" onClick={() => void send()} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Envoyer les relevés aux propriétaires</button>}
    </div>
    {!lines ? <Loader2 size={16} className="animate-spin text-gray-400" /> : lines.length ? <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100 text-sm">{lines.map(line => <li key={line.ownerId} className="flex flex-wrap items-center justify-between gap-2 p-3">
      <span><span className="font-semibold text-haven-ink">{line.name || line.ownerId}</span> · {line.stays} séjour{line.stays > 1 ? 's' : ''}{!line.complete && <span className="block text-xs text-haven-red">Informations fiscales incomplètes</span>}</span>
      <span className="font-semibold text-haven-ink">{formatEuros(total(line) / 100)}</span>
    </li>)}</ul> : <p className="text-sm text-gray-500">Aucun revenu réel versé cette année (les paiements de test ne comptent pas).</p>}
  </div>;
}
