import { FileSection } from './AdminFileShell';
import { askText } from './HavenDialogs';
import { useCallback, useEffect, useState } from 'react';
import { Banknote, CalendarDays, CreditCard, Flag, Loader2, Mail, ShieldCheck, Star, TriangleAlert, StickyNote } from 'lucide-react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import type { MemberFile } from '../services/memberFile';

const KIND_LABEL: Record<string, string> = { BOOKING: 'Séjour', PAYMENT: 'Paiement', PAYOUT: 'Virement', REPORT: 'Signalement', INCIDENT: 'Incident', REVIEW: 'Avis', MAIL: 'E-mail', ADMIN: 'Haven', NOTE: 'Note' };
// One icon and colour per kind of event, so the history reads at a glance.
const KIND_STYLE: Record<string, { icon: typeof Mail; tone: string }> = {
  BOOKING: { icon: CalendarDays, tone: 'bg-blue-50 text-blue-700' }, PAYMENT: { icon: CreditCard, tone: 'bg-green-50 text-green-700' }, PAYOUT: { icon: Banknote, tone: 'bg-green-50 text-green-700' },
  REPORT: { icon: Flag, tone: 'bg-red-50 text-red-700' }, INCIDENT: { icon: TriangleAlert, tone: 'bg-amber-50 text-amber-800' }, REVIEW: { icon: Star, tone: 'bg-amber-50 text-amber-800' },
  MAIL: { icon: Mail, tone: 'bg-gray-100 text-gray-600' }, ADMIN: { icon: ShieldCheck, tone: 'bg-haven-navy/10 text-haven-navy' }, NOTE: { icon: StickyNote, tone: 'bg-amber-50 text-amber-800' },
};
const dayLabel = (value: string) => {
  const date = new Date(value); const today = new Date(); const yesterday = new Date(Date.now() - 86_400_000);
  if (date.toDateString() === today.toDateString()) return 'Aujourd’hui';
  if (date.toDateString() === yesterday.toDateString()) return 'Hier';
  return date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};
const hour = (value: string) => new Date(value).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const when = (value: string) => new Date(value).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** 360° view of a member for the Haven team: key figures, internal notes and full timeline. */
export function AdminMemberFile({ userId, isOwner }: { userId: string; isOwner: boolean }) {
  const [file, setFile] = useState<MemberFile | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const load = useCallback(async () => {
    setError('');
    try {
      const response = await authenticatedFetch(`/api/admin/users/${encodeURIComponent(userId)}/file`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Fiche indisponible.');
      setFile(data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Fiche indisponible.'); }
  }, [userId]);
  useEffect(() => { setFile(null); void load(); }, [load]);

  const addNote = async () => {
    if (note.trim().length < 2 || saving) return;
    setSaving(true);
    try {
      const response = await authenticatedFetch(`/api/admin/users/${encodeURIComponent(userId)}/notes`, { method: 'POST', body: JSON.stringify({ text: note }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Note non enregistrée.');
      setNote(''); await load();
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Note non enregistrée.'); }
    finally { setSaving(false); }
  };

  const exportData = async () => {
    try {
      const response = await authenticatedFetch(`/api/admin/users/${encodeURIComponent(userId)}/export`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Export impossible.');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      link.download = `haven-donnees-${userId}.json`; link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Export impossible.'); }
  };
  const erase = async () => {
    const confirm = await askText({ title: 'Effacer ce compte ?', consequences: ['Le compte est anonymisé et ne peut plus se connecter.', 'Les données comptables (réservations, paiements) sont conservées, sans identité.', 'L’effacement est inscrit au journal des actions.', 'Cette action est définitive.'], label: 'Tapez EFFACER pour confirmer', mustEqual: 'EFFACER', confirmLabel: 'Effacer', danger: true });
    if (confirm !== 'EFFACER') return;
    try {
      const response = await authenticatedFetch(`/api/admin/users/${encodeURIComponent(userId)}/erase`, { method: 'POST', body: JSON.stringify({ confirm }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Effacement impossible.');
      toast.success('Compte effacé et anonymisé.'); await load();
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Effacement impossible.'); }
  };

  if (error) return <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  if (!file) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" /> Chargement de la fiche complète…</p>;
  const { counters } = file;
  // Newest first, like every history in the back office.
  const events = (filter === 'ALL' ? file.events : file.events.filter(event => event.kind === filter)).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));

  // Owner figures only for owners, tenant figures only when the member has stayed: no rows of zeros.
  const figures: [string, string][] = [
    ...(counters.stays || !isOwner ? [['Séjours payés', String(counters.stays)], ['Payé net', formatEuros(counters.paidAsTenant)]] as [string, string][] : []),
    ...(isOwner ? [['Séjours reçus', String(counters.ownerStays)], ['Versé au propriétaire', formatEuros(counters.earnedAsOwner)]] as [string, string][] : []),
    ['Annulations', String(counters.cancelled)], ['Avis', String(counters.reviews)],
    ['Signalements envoyés', String(counters.reportsMade)], ['Signalements le concernant', String(counters.reportsReceived)],
    ...(counters.incidents ? [['Incidents', String(counters.incidents)]] as [string, string][] : []),
  ];
  return <>
    <FileSection icon={<Banknote size={16} />} title="En chiffres">
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {figures.map(([label, value]) => (
        <div key={label} className="rounded-xl border border-gray-100 p-3"><dt className="text-xs text-gray-500">{label}</dt><dd className="mt-1 font-bold text-haven-ink">{value}</dd></div>
      ))}
    </dl>
    </FileSection>

    <FileSection icon={<StickyNote size={16} />} title="Notes internes">
      <p className="mb-3 text-xs text-gray-500">Visibles uniquement par les administrateurs. Elles ne peuvent pas être modifiées après enregistrement.</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <textarea value={note} onChange={event => setNote(event.target.value)} rows={2} maxLength={2000} placeholder="Ex. : appel le 12/11, propriétaire prévenu du retard de versement" className="min-h-11 flex-1 rounded-xl border border-gray-200 p-3 text-sm" />
        <button type="button" disabled={note.trim().length < 2 || saving} onClick={() => void addNote()} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-40">{saving ? 'Enregistrement…' : 'Ajouter'}</button>
      </div>
      <ul className="space-y-2">
        {[...file.notes].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map(item => <li key={item.id} className="rounded-xl bg-amber-50 p-3 text-sm"><p className="whitespace-pre-wrap text-gray-800">{item.text}</p><p className="mt-1 text-xs text-gray-500">{item.authorName} · {when(item.createdAt)}</p></li>)}
        {!file.notes.length && <li className="text-sm text-gray-400">Aucune note.</li>}
      </ul>
    </FileSection>

    <FileSection icon={<CalendarDays size={16} />} title="Chronologie" aside={
        <select value={filter} onChange={event => setFilter(event.target.value)} className="h-11 rounded-xl border border-gray-200 px-3 text-sm" aria-label="Filtrer la chronologie">
          <option value="ALL">Tout</option>
          {Object.entries(KIND_LABEL).filter(([key]) => key !== 'NOTE').map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>}>
      {!events.length && <p className="text-sm text-gray-400">Rien à afficher.</p>}
      <div className="space-y-5">
        {[...new Set(events.map(event => dayLabel(event.at)))].map(day => <section key={day}>
          <h6 className="mb-2 text-xs font-bold uppercase tracking-widest text-gray-400 first-letter:uppercase">{day}</h6>
          <ol className="space-y-1">
            {events.filter(event => dayLabel(event.at) === day).map((event, index) => { const style = KIND_STYLE[event.kind] || KIND_STYLE.ADMIN; const Icon = style.icon; return <li key={`${event.at}-${index}`} className="flex gap-3 rounded-xl p-2 hover:bg-gray-50">
              <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${style.tone}`}><Icon size={15} aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-semibold text-haven-ink">{event.label}</span><span className="text-xs text-gray-400">{hour(event.at)}</span></p>
                {event.detail && <p className="mt-0.5 line-clamp-3 break-words text-sm text-gray-500">{event.detail}</p>}
              </div>
            </li>; })}
          </ol>
        </section>)}
      </div>
    </FileSection>
    {isOwner && <AdminTaxProfile userId={userId} />}
    <FileSection icon={<ShieldCheck size={16} />} title="Données personnelles (RGPD)">
      <p className="mb-3 text-xs text-gray-500">L’export répond à une demande d’accès du membre. L’effacement anonymise le compte et supprime sa connexion ; les réservations et paiements sont conservés pour les obligations comptables. Il est refusé tant qu’un séjour est à venir ou qu’une annonce est en ligne.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void exportData()} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Exporter ses données (JSON)</button>
        <button type="button" onClick={() => void erase()} className="min-h-11 rounded-xl border border-red-100 px-3 text-sm font-semibold text-haven-red">Effacer et anonymiser le compte</button>
      </div>
    </FileSection>
  </>;
}


/** Owner status and DAC7 tax details, for Haven only (payouts wait while they are incomplete). */
function AdminTaxProfile({ userId }: { userId: string }) {
  const [data, setData] = useState<{ profile: Record<string, any> | null; complete: boolean } | null>(null);
  useEffect(() => {
    void authenticatedFetch(`/api/admin/owners/${encodeURIComponent(userId)}/tax-profile`).then(response => response.ok ? response.json() : null).then(setData).catch(() => setData(null));
  }, [userId]);
  if (!data) return null;
  const profile = data.profile;
  if (!profile) return <FileSection icon={<Banknote size={16} />} title="Informations fiscales (DAC7)"><p className="text-sm text-gray-500">Non renseignées : elles sont demandées après la première réservation payée.</p></FileSection>;
  return <FileSection icon={<Banknote size={16} />} title={`Informations fiscales (DAC7) · ${data.complete ? 'complètes' : 'incomplètes'}`}><div className="text-sm text-gray-700">
    <p className="mt-1">{profile.status === 'PROFESSIONNEL' ? `Professionnel (${profile.legalForm === 'SOCIETE' ? 'société' : 'entreprise individuelle'}) · SIRET ${profile.siret}` : 'Particulier'}{profile.companyName ? ` · ${profile.companyName}` : ''}</p>
    {profile.nif && <p>NIF {profile.nif} ({profile.nifCountry}) · né(e) le {profile.birthDate}</p>}
    <p>{[profile.address?.street, profile.address?.postalCode, profile.address?.city, profile.address?.country].filter(Boolean).join(', ')}</p>
  </div></FileSection>;
}
