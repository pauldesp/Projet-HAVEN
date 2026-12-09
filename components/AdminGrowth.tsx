import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import type { PromoCode } from '../services/growth';
import { askConfirm } from './HavenDialogs';
import { useKeptState } from './AdminListKit';

/**
 * Lot 8, growth: promo codes (taken from Haven's fee), open cities with supply and demand, business development
 * (prospects and partners) and e-mail campaigns (only to members who agreed, test e-mail first).
 */
const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const field = 'mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-normal';
const label = 'block text-sm font-semibold text-haven-ink';
type Section = 'PROMOS' | 'CITIES' | 'PROSPECTS' | 'CAMPAIGNS';

export function AdminGrowth() {
  const [section, setSection] = useKeptState<Section>('growth-section', 'PROMOS');
  return <section className="space-y-5">
    <div><h2 className="text-xl font-bold text-haven-ink">Croissance</h2><p className="mt-1 text-sm text-gray-500">Remises et parrainage (toujours pris sur la commission Haven), villes et liste d’attente, prospection, campagnes d’e-mails.</p></div>
    <nav className="flex flex-wrap gap-2">{([['PROMOS', 'Codes promo'], ['CITIES', 'Villes et demande'], ['PROSPECTS', 'Prospection'], ['CAMPAIGNS', 'Campagnes']] as [Section, string][]).map(([id, text]) =>
      <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)} className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${section === id ? 'border-haven-navy bg-haven-navy text-white' : 'border-gray-200 text-haven-ink'}`}>{text}</button>)}</nav>
    {section === 'PROMOS' && <Promos />}
    {section === 'CITIES' && <Cities />}
    {section === 'PROSPECTS' && <Prospects />}
    {section === 'CAMPAIGNS' && <Campaigns />}
  </section>;
}

function Promos() {
  const [promos, setPromos] = useState<PromoCode[] | null>(null);
  const [form, setForm] = useState<Record<string, string | boolean> | null>(null);
  useEffect(() => { void call('/api/admin/growth/promos').then(result => setPromos(result.promos)).catch(cause => toast.error(cause.message)); }, []);
  const save = async () => { try { setPromos((await call('/api/admin/growth/promos', { ...form, value: form?.kind === 'AMOUNT' ? Math.round(Number(String(form.value).replace(',', '.')) * 100) : Number(form?.value) })).promos); setForm(null); toast.success('Code enregistré.'); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); } };
  const today = new Date().toISOString().slice(0, 10);
  return <div className="space-y-4">
    <p className="text-sm text-gray-600">Une remise baisse uniquement les frais Haven : la part du propriétaire ne change jamais. Un membre utilise un code une seule fois. Les codes de parrainage (PARRAIN-…) sont créés pour chaque membre dans « Mon compte ».</p>
    {!form && <button type="button" onClick={() => setForm({ code: '', kind: 'PERCENT', value: '', startsAt: today, endsAt: today, maxUses: '', note: '', active: true })} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Créer un code</button>}
    {form && <div className="grid gap-3 rounded-2xl border border-gray-100 bg-white p-4 sm:grid-cols-3">
      <label className={label}>Code<input value={String(form.code)} onChange={event => setForm({ ...form, code: event.target.value.toUpperCase() })} className={field} /></label>
      <label className={label}>Type<select value={String(form.kind)} onChange={event => setForm({ ...form, kind: event.target.value })} className={field}><option value="PERCENT">% des frais Haven</option><option value="AMOUNT">Montant (€)</option></select></label>
      <label className={label}>{form.kind === 'AMOUNT' ? 'Montant (€)' : 'Pourcentage'}<input inputMode="decimal" value={String(form.value)} onChange={event => setForm({ ...form, value: event.target.value })} className={field} /></label>
      <label className={label}>Du<input type="date" value={String(form.startsAt)} onChange={event => setForm({ ...form, startsAt: event.target.value })} className={field} /></label>
      <label className={label}>Au<input type="date" value={String(form.endsAt)} onChange={event => setForm({ ...form, endsAt: event.target.value })} className={field} /></label>
      <label className={label}>Utilisations au plus (vide = illimité)<input inputMode="numeric" value={String(form.maxUses)} onChange={event => setForm({ ...form, maxUses: event.target.value })} className={field} /></label>
      <label className={`${label} sm:col-span-2`}>Note (partenaire, campagne…)<input value={String(form.note)} onChange={event => setForm({ ...form, note: event.target.value })} className={field} /></label>
      <label className="flex items-center gap-2 text-sm text-haven-ink"><input type="checkbox" checked={form.active !== false} onChange={event => setForm({ ...form, active: event.target.checked })} />Actif</label>
      <div className="flex gap-2 sm:col-span-3"><button type="button" onClick={() => void save()} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Enregistrer</button><button type="button" onClick={() => setForm(null)} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-gray-600">Annuler</button></div>
    </div>}
    {!promos ? <Loader2 size={16} className="animate-spin text-gray-400" /> : promos.length ? <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white text-sm">{promos.map(promo => <li key={promo.code} className="flex flex-wrap items-center justify-between gap-2 p-3">
      <span><span className="font-mono font-bold text-haven-ink">{promo.code}</span> · {promo.kind === 'PERCENT' ? `${promo.value} %` : formatEuros(promo.value / 100)} · du {promo.startsAt} au {promo.endsAt}{promo.note ? ` · ${promo.note}` : ''}<span className="block text-xs text-gray-500">{promo.uses} utilisation{promo.uses > 1 ? 's' : ''}{promo.maxUses ? ` sur ${promo.maxUses}` : ''}{promo.active ? '' : ' · désactivé'}</span></span>
      <button type="button" onClick={() => setForm({ ...promo, value: promo.kind === 'AMOUNT' ? String(promo.value / 100) : String(promo.value), maxUses: promo.maxUses ? String(promo.maxUses) : '', note: promo.note || '' } as unknown as Record<string, string | boolean>)} className="text-xs font-semibold underline">Modifier</button>
    </li>)}</ul> : <p className="text-sm text-gray-500">Aucun code.</p>}
  </div>;
}

function Cities() {
  const [cities, setCities] = useState<{ slug: string; name: string; open: boolean; homes: number; rooms: number; waiting: number; emptySearches: number }[] | null>(null);
  const [name, setName] = useState('');
  useEffect(() => { void call('/api/admin/growth/cities').then(result => setCities(result.cities)).catch(cause => toast.error(cause.message)); }, []);
  const set = async (city: string, open: boolean) => {
    if (!await askConfirm({ title: open ? `Ouvrir ${city} ?` : `Fermer ${city} ?`, confirmLabel: open ? 'Ouvrir' : 'Fermer', consequences: open ? ['La recherche fonctionne normalement dans cette ville.'] : ['Une recherche dans cette ville affiche « Haven arrive bientôt » et propose la liste d’attente.', 'Les annonces déjà en ligne ne sont pas retirées.'] })) return;
    try { setCities((await call('/api/admin/growth/cities', { name: city, open })).cities); setName(''); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
  };
  return <div className="space-y-4">
    <p className="text-sm text-gray-600">Offre (logements et chambres en ligne) et demande (personnes en liste d’attente, recherches sans résultat sur 4 semaines). Les inscrits reçoivent un e-mail dès qu’une chambre correspond.</p>
    <div className="flex flex-wrap items-end gap-2"><label className={label}>Ajouter une ville fermée (bientôt)<input value={name} onChange={event => setName(event.target.value)} placeholder="Ex. Nantes" className={field} /></label><button type="button" disabled={name.trim().length < 2} onClick={() => void set(name.trim(), false)} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink disabled:opacity-40">Ajouter</button></div>
    {!cities ? <Loader2 size={16} className="animate-spin text-gray-400" /> : <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white"><table className="w-full text-sm"><thead className="bg-gray-50 text-left text-[11px] uppercase tracking-wide text-gray-500"><tr><th className="p-3">Ville</th><th className="p-3">Logements</th><th className="p-3">Chambres</th><th className="p-3">En attente</th><th className="p-3">Recherches sans résultat</th><th className="p-3" /></tr></thead>
      <tbody className="divide-y divide-gray-100">{cities.map(city => <tr key={city.slug}><td className="p-3 font-semibold text-haven-ink">{city.name}{!city.open && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">Fermée</span>}</td><td className="p-3">{city.homes}</td><td className="p-3">{city.rooms}</td><td className="p-3">{city.waiting}</td><td className="p-3">{city.emptySearches}</td>
        <td className="p-3 text-right"><button type="button" onClick={() => void set(city.name, !city.open)} className="text-xs font-semibold underline">{city.open ? 'Fermer' : 'Ouvrir'}</button></td></tr>)}
        {!cities.length && <tr><td colSpan={6} className="p-6 text-center text-gray-500">Aucune ville.</td></tr>}</tbody></table></div>}
  </div>;
}

const STAGES: [string, string][] = [['A_CONTACTER', 'À contacter'], ['CONTACTE', 'Contacté'], ['INTERESSE', 'Intéressé'], ['INSCRIT', 'Inscrit'], ['PERDU', 'Perdu']];
function Prospects() {
  const [items, setItems] = useState<Record<string, any>[] | null>(null);
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const load = useCallback(async () => { try { setItems((await call('/api/admin/growth/prospects')).prospects); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Indisponible.'); } }, []);
  useEffect(() => { void load(); }, [load]);
  const save = async (body: Record<string, unknown>) => { try { setItems((await call('/api/admin/growth/prospects', body)).prospects); setForm(null); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); } };
  const importContacts = async () => { try { const result = await call('/api/admin/growth/prospects', { import: true }); setItems(result.prospects); toast.success(`${result.added} partenaire(s) importé(s) depuis les contacts.`); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Import impossible.'); } };
  const today = new Date().toISOString().slice(0, 10);
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setForm({ type: 'OWNER', stage: 'A_CONTACTER' })} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Ajouter un contact</button>
      <button type="button" onClick={() => void importContacts()} className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-haven-ink">Importer les demandes partenaires</button>
    </div>
    {form && <div className="grid gap-3 rounded-2xl border border-gray-100 bg-white p-4 sm:grid-cols-3">
      <label className={label}>Type<select value={form.type} onChange={event => setForm({ ...form, type: event.target.value })} className={field}><option value="OWNER">Propriétaire</option><option value="PARTNER">Partenaire (école, entreprise…)</option></select></label>
      {(['name', 'company', 'city', 'email', 'phone'] as const).map(key => <label key={key} className={label}>{{ name: 'Nom', company: 'Structure', city: 'Ville', email: 'E-mail', phone: 'Téléphone' }[key]}<input value={form[key] || ''} onChange={event => setForm({ ...form, [key]: event.target.value })} className={field} /></label>)}
      <label className={label}>Étape<select value={form.stage} onChange={event => setForm({ ...form, stage: event.target.value })} className={field}>{STAGES.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
      <label className={label}>Prochaine action le<input type="date" value={form.nextActionAt || ''} onChange={event => setForm({ ...form, nextActionAt: event.target.value })} className={field} /></label>
      <label className={label}>Code partenaire<input value={form.partnerCode || ''} onChange={event => setForm({ ...form, partnerCode: event.target.value.toUpperCase() })} className={field} /></label>
      <label className={`${label} sm:col-span-3`}>Note<input value={form.note || ''} onChange={event => setForm({ ...form, note: event.target.value })} className={field} /></label>
      <div className="flex gap-2 sm:col-span-3"><button type="button" onClick={() => void save(form)} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Enregistrer</button><button type="button" onClick={() => setForm(null)} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-gray-600">Annuler</button></div>
    </div>}
    {!items ? <Loader2 size={16} className="animate-spin text-gray-400" /> : <div className="grid gap-3 lg:grid-cols-5">{STAGES.map(([id, text]) => <div key={id} className="rounded-2xl bg-gray-50 p-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">{text} · {items.filter(item => item.stage === id).length}</p>
      <ul className="space-y-2">{items.filter(item => item.stage === id).map(item => <li key={item.id}><button type="button" onClick={() => setForm({ ...item, note: '' })} className="w-full rounded-xl bg-white p-3 text-left text-sm shadow-sm">
        <span className="block font-semibold text-haven-ink">{item.name}{item.company ? ` · ${item.company}` : ''}</span>
        <span className="block text-xs text-gray-500">{item.type === 'PARTNER' ? 'Partenaire' : 'Propriétaire'}{item.city ? ` · ${item.city}` : ''}{item.partnerCode ? ` · code ${item.partnerCode}` : ''}</span>
        {item.nextActionAt && <span className={`block text-xs ${item.nextActionAt < today ? 'font-semibold text-haven-red' : 'text-gray-500'}`}>Action le {item.nextActionAt}</span>}
        {Array.isArray(item.notes) && item.notes.length > 0 && <span className="mt-1 block text-xs text-gray-600">{item.notes[item.notes.length - 1].text}</span>}
      </button></li>)}</ul>
    </div>)}</div>}
  </div>;
}

function Campaigns() {
  const [form, setForm] = useState({ subject: '', text: '', segment: 'ALL', city: '', service: false });
  const [count, setCount] = useState<number | null>(null);
  const [history, setHistory] = useState<Record<string, any>[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void call('/api/admin/growth/campaigns').then(result => setHistory(result.campaigns)).catch(() => undefined); }, []);
  useEffect(() => { setCount(null); const timer = setTimeout(() => void call('/api/admin/growth/campaigns/preview', form).then(result => setCount(result.recipients)).catch(() => undefined), 400); return () => clearTimeout(timer); }, [form.segment, form.city, form.service]);
  const send = async (test: boolean) => {
    if (!test && !await askConfirm({ title: `Envoyer à ${count ?? '?'} membre(s) ?`, confirmLabel: 'Envoyer', danger: true, consequences: [form.service ? 'Message de service : envoyé à tous les membres concernés, sans tenir compte des préférences (à réserver aux informations importantes).' : 'Envoyé seulement aux membres qui ont accepté les nouvelles de Haven, avec un lien de désinscription.', 'Un envoi ne peut pas être annulé.'] })) return;
    setBusy(true);
    try { const result = await call('/api/admin/growth/campaigns', { ...form, test }); toast.success(test ? 'Test envoyé à votre adresse.' : `Envoyé à ${result.sent} membre(s).`); if (!test) { setHistory((await call('/api/admin/growth/campaigns')).campaigns); setForm({ subject: '', text: '', segment: 'ALL', city: '', service: false }); } }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Envoi impossible.'); }
    finally { setBusy(false); }
  };
  const ready = form.subject.trim().length >= 3 && form.text.trim().length >= 20;
  return <div className="space-y-4">
    <div className="grid gap-3 rounded-2xl border border-gray-100 bg-white p-4 sm:grid-cols-3">
      <label className={label}>Destinataires<select value={form.segment} onChange={event => setForm({ ...form, segment: event.target.value })} className={field}><option value="ALL">Tous les membres</option><option value="TENANTS">Locataires ayant déjà séjourné</option><option value="OWNERS">Propriétaires</option></select></label>
      <label className={label}>Ville (facultatif)<input value={form.city} onChange={event => setForm({ ...form, city: event.target.value })} className={field} /></label>
      <label className="flex items-end gap-2 pb-3 text-sm text-haven-ink"><input type="checkbox" checked={form.service} onChange={event => setForm({ ...form, service: event.target.checked })} />Message de service (information importante, sans consentement marketing)</label>
      <label className={`${label} sm:col-span-3`}>Objet<input value={form.subject} onChange={event => setForm({ ...form, subject: event.target.value })} maxLength={150} className={field} /></label>
      <label className={`${label} sm:col-span-3`}>Message<textarea value={form.text} onChange={event => setForm({ ...form, text: event.target.value })} rows={8} maxLength={8000} className="mt-1 w-full rounded-xl border border-gray-200 p-3 text-sm font-normal" /></label>
      <p className="text-sm text-gray-600 sm:col-span-3">{count === null ? 'Calcul des destinataires…' : `${count} destinataire${count > 1 ? 's' : ''}.`}</p>
      <div className="flex flex-wrap gap-2 sm:col-span-3">
        <button type="button" disabled={!ready || busy} onClick={() => void send(true)} className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-haven-ink disabled:opacity-40">M’envoyer un test</button>
        <button type="button" disabled={!ready || busy || !count} onClick={() => void send(false)} className="min-h-11 rounded-xl bg-haven-red px-4 text-sm font-bold text-white disabled:opacity-40">Envoyer</button>
      </div>
    </div>
    {history.length > 0 && <ul className="space-y-1 text-sm">{[...history].sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt))).map(item => <li key={item.id}><span className="text-gray-500">{String(item.sentAt).slice(0, 10)} · {item.sentBy} · </span>{item.subject} · {item.recipients} destinataire(s){item.service ? ' · service' : ''}</li>)}</ul>}
  </div>;
}
