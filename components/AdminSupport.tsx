import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowUpRight, ChevronRight, Clock, Loader2, RefreshCw, Search, ShieldAlert, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { SOURCE_LABELS, type SupportLevel, type SupportStatus } from '../services/support';
import type { SupportCase, SupportEvent } from '../services/supportServer';
import type { User } from '../types';
import { useKeptState, usePages, Pager } from './AdminListKit';
import { askConfirm, askText } from './HavenDialogs';
import { AttachmentLinks } from './SupportAttachments';
import { AdminMessageMember } from './AdminMessageMember';

/**
 * Support as a professional queue: what came up and needs Haven (reports Haven handles, contacts, fraud alerts,
 * sanctions), with its priority, its deadline, who follows it and where it stands. Each file opens on what happened,
 * what to do, the actions and its history. Conversations with members happen in « Messages »; owner-handled
 * incidents are followed in the other tab.
 */
const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const moment = (value?: string) => value ? new Date(value).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
type Queue = 'NEW' | 'LATE' | 'IN_PROGRESS' | 'MINE' | 'CLOSED';
const PRIORITY: Record<SupportLevel, { label: string; dot: string }> = { URGENT: { label: 'Urgent', dot: 'bg-haven-red' }, STAY: { label: 'Séjour en cours', dot: 'bg-amber-500' }, STANDARD: { label: 'Normal', dot: 'bg-gray-300' } };
const STATUS: Record<SupportStatus, { label: string; tone: string }> = {
  OPEN: { label: 'Nouveau', tone: 'bg-blue-50 text-blue-700' }, IN_PROGRESS: { label: 'En cours', tone: 'bg-amber-50 text-amber-800' },
  WAITING_MEMBER: { label: 'Réponse attendue', tone: 'bg-gray-100 text-gray-600' }, CLOSED: { label: 'Clos', tone: 'bg-green-50 text-green-700' },
};
const lastAction = (file: SupportCase) => file.lastActivityAt || file.closedAt || file.openedAt;
const isLate = (file: SupportCase) => file.status !== 'CLOSED' && !file.takenAt && Date.parse(file.dueAt) <= Date.now();
function deadline(file: SupportCase) {
  if (file.status === 'CLOSED') return { text: `Clos ${moment(file.closedAt)}`, tone: 'text-gray-400' };
  if (file.takenAt) return { text: `Pris en charge ${moment(file.takenAt)}`, tone: 'text-gray-500' };
  const left = Date.parse(file.dueAt) - Date.now();
  if (left <= 0) return { text: 'En retard', tone: 'font-semibold text-haven-red' };
  const minutes = Math.round(left / 60_000);
  return { text: `À prendre dans ${minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60)} h`}`, tone: minutes < 60 ? 'font-semibold text-amber-700' : 'text-gray-600' };
}
/** What to do, in plain words, for each kind of file. */
const GUIDE: Record<string, string[]> = {
  REPORT: ['Prenez le dossier en charge.', 'Échangez avec les personnes concernées (« Écrire »), ouvrez « Dossier du signalement » pour le séjour et les états des lieux.', 'Cliquez sur « Conclure le signalement » : écrivez la conclusion, envoyez-la au locataire si vous le souhaitez, et le dossier est clos.'],
  DENUNCIATION: ['Prenez le dossier en charge.', 'Écrivez à la personne signalée (« Écrire » dans le cadre rouge) pour entendre sa version, sans citer l’auteur du signalement.', 'Si besoin, ouvrez la fiche de la personne signalée pour un avertissement ou une sanction.', 'Cliquez sur « Conclure le signalement » : la conclusion peut être envoyée au locataire qui a signalé, et le dossier est clos.'],
  CONTACT: ['Cliquez sur « Répondre par e-mail » : votre messagerie s’ouvre avec l’adresse et le message de la personne. Si elle a un compte Haven, vous pouvez aussi lui répondre dans la messagerie Haven.', 'La suite de l’échange se fait par e-mail, ou dans Support › Messages si vous avez choisi la messagerie.', 'Une fois votre première réponse envoyée, cliquez sur « Classer : réponse envoyée ».'],
  FRAUD: ['Regardez la fiche des comptes concernés et leurs paiements.', 'Rien n’a été bloqué : décidez s’il faut avertir, suspendre ou bannir (fiche du membre).', 'Clôturez l’alerte avec une note expliquant votre décision.'],
  SANCTION: ['Lisez la réponse du membre à la sanction.', 'Maintenez ou levez la sanction depuis sa fiche.', 'Clôturez le dossier.'],
  ALERT: ['Lisez l’alerte et vérifiez la situation (paiement, versement, séjour…).', 'Agissez depuis l’écran concerné (Finances, Réservations…).', 'Clôturez avec une note.'],
  REPEATED_PROBLEMS: ['Ouvrez les problèmes ci-dessus : sont-ils traités par le propriétaire ?', 'Écrivez au propriétaire pour savoir ce qu’il a fait ou prévoit.', 'Si rien ne bouge : avertissement depuis sa fiche, ou suspension de l’annonce depuis la fiche du logement.', 'Clôturez avec une note de ce qui a été décidé.'],
  MESSAGE: ['Ancien message de Haven : la suite des échanges se fait désormais dans Messages.', 'Clôturez ce dossier quand il n’a plus d’utilité.'],
};

/** Files Haven still has to take in charge: the « À prendre en charge » queue, also the Support badge in the menu. */
export const toTakeCount = (cases: SupportCase[]) => cases.filter(file => file.source !== 'INCIDENT' && file.status !== 'CLOSED' && !file.takenAt).length;
/** Files still open for Haven: to take in charge (late ones included) and in progress. */
export const openCount = (cases: SupportCase[]) => cases.filter(file => file.source !== 'INCIDENT' && file.status !== 'CLOSED').length;
const counts = (cases: SupportCase[]) => ({ toTake: toTakeCount(cases), open: openCount(cases) });
const COUNT_EVENT = 'haven-support-to-take';

/** The Support badge: same count as the queue, refreshed every minute and as soon as the support screen reloads. */
export function useSupportToTake() {
  const [count, setCount] = useState({ toTake: 0, open: 0 });
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') call('/api/admin/support').then(data => setCount(counts(data.cases || []))).catch(() => undefined); };
    const onChange = (event: Event) => setCount((event as CustomEvent<{ toTake: number; open: number }>).detail);
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener(COUNT_EVENT, onChange);
    return () => { window.clearInterval(timer); window.removeEventListener(COUNT_EVENT, onChange); };
  }, []);
  return count;
}

export function AdminSupport({ myId, canWrite, users = [], onOpenMember, onOpenReport, onOpenBooking, onOpenListing }: {
  myId?: string; canWrite: boolean; users?: User[];
  onOpenMember: (id: string) => void; onOpenReport: (id: string) => void; onOpenBooking: (id: string) => void; onOpenListing?: (id: string) => void;
}) {
  const [cases, setCases] = useState<SupportCase[] | null>(null);
  const [error, setError] = useState('');
  const [queue, setQueue] = useKeptState<Queue>('support-queue', 'NEW');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError('');
    try { const loaded = (await call('/api/admin/support')).cases as SupportCase[]; setCases(loaded); window.dispatchEvent(new CustomEvent(COUNT_EVENT, { detail: counts(loaded) })); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Support indisponible.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // A report concluded or followed up from its own file refreshes the queue.
  useEffect(() => { const reload = () => void load(); window.addEventListener('haven-support-reload', reload); return () => window.removeEventListener('haven-support-reload', reload); }, [load]);
  const who = useCallback((file: SupportCase) => {
    if (file.contactName) return file.contactName;
    const member = users.find(user => user.id === file.memberIds[0]);
    return member ? `${member.firstName} ${member.lastName}`.trim() : file.source === 'FRAUD' || file.source === 'ALERT' ? 'Détection automatique' : '—';
  }, [users]);
  // Owner-handled incidents are followed in their own tab, never in this queue.
  const all = useMemo(() => (cases || []).filter(file => file.source !== 'INCIDENT'), [cases]);
  const inQueue = (file: SupportCase, value: Queue) => value === 'CLOSED' ? file.status === 'CLOSED' : file.status !== 'CLOSED' && (
    value === 'NEW' ? !file.takenAt : value === 'LATE' ? isLate(file) : value === 'IN_PROGRESS' ? Boolean(file.takenAt) : file.assigneeId === myId);
  const words = search.trim().toLocaleLowerCase('fr');
  const shown = all.filter(file => inQueue(file, queue)).filter(file => !words || `${who(file)} ${file.title} ${file.number}`.toLocaleLowerCase('fr').includes(words))
    // Closed files: latest action first. Open ones: most urgent, then nearest deadline.
    .sort((a, b) => queue === 'CLOSED' ? lastAction(b).localeCompare(lastAction(a)) : Number(b.level === 'URGENT') - Number(a.level === 'URGENT') || a.dueAt.localeCompare(b.dueAt));
  const pages = usePages(shown);
  if (error) return <div className="space-y-3"><p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p><button type="button" onClick={() => void load()} className="text-sm font-semibold underline">Réessayer</button></div>;
  if (!cases) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" />Chargement du support…</p>;
  const QUEUES: [Queue, string, string][] = [['NEW', 'À prendre en charge', 'text-blue-700'], ['LATE', 'En retard', 'text-haven-red'], ['IN_PROGRESS', 'En cours', 'text-amber-700'], ['MINE', 'Les miens', 'text-haven-ink'], ['CLOSED', 'Clos (30 j)', 'text-green-700']];

  return <section className="space-y-4">
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {QUEUES.map(([id, label, tone]) => <button key={id} type="button" aria-pressed={queue === id} onClick={() => setQueue(id)}
        className={`rounded-2xl border p-3 text-left transition-colors ${queue === id ? 'border-haven-navy bg-haven-navy/5' : 'border-gray-100 bg-white hover:border-gray-200'}`}>
        <span className={`block text-2xl font-bold ${tone}`}>{all.filter(file => inQueue(file, id)).length}</span>
        <span className="block text-xs font-semibold text-gray-600">{label}</span>
      </button>)}
    </div>
    <div className="flex items-center gap-2">
      <label className="relative block flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" /><span className="sr-only">Rechercher</span>
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Demandeur, sujet ou n° de dossier" className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm" /></label>
      <button type="button" onClick={() => void load()} aria-label="Actualiser" className="rounded-xl border border-gray-200 bg-white p-3 text-gray-500 hover:bg-gray-50"><RefreshCw size={16} /></button>
    </div>

    <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white">
      <div className="hidden grid-cols-[7rem_minmax(0,2fr)_minmax(0,1fr)_9rem_8rem_2rem] gap-3 border-b border-gray-100 bg-gray-50 px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-gray-500 md:grid">
        <span>Priorité</span><span>Dossier</span><span>Demandeur</span><span>Dernière action</span><span>Statut</span><span />
      </div>
      <ul className="divide-y divide-gray-100">
        {pages.visible.map(file => { const late = isLate(file); const priority = PRIORITY[file.level]; const status = STATUS[file.status]; return <li key={file.id}>
          <button type="button" onClick={() => file.source === 'REPORT' ? onOpenReport(file.sourceId) : setOpenId(file.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-gray-50 md:grid-cols-[7rem_minmax(0,2fr)_minmax(0,1fr)_9rem_8rem_2rem]">
            <span className="order-2 flex items-center gap-1.5 text-xs font-semibold text-haven-ink md:order-none"><span className={`h-2.5 w-2.5 rounded-full ${priority.dot}`} />{priority.label}</span>
            <span className="order-1 col-span-2 min-w-0 md:order-none md:col-span-1">
              <span className="block truncate text-sm font-semibold text-haven-ink">{file.title}</span>
              <span className="block truncate text-xs text-gray-500">{file.number} · {SOURCE_LABELS[file.source]} · {who(file)}{file.escalation ? ' · Principal prévenu' : ''}</span>
            </span>
            <span className="order-3 hidden truncate text-sm text-gray-700 md:order-none md:block">{who(file)}</span>
            <span className={`order-4 flex items-center gap-1 text-xs md:order-none ${late ? 'font-semibold text-haven-red' : 'text-gray-600'}`}><Clock size={12} aria-hidden="true" />{moment(lastAction(file))}{late ? ' · en retard' : ''}</span>
            <span className="order-5 hidden md:order-none md:block"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.tone}`}>{status.label}</span>{file.assigneeName && <span className="mt-0.5 block truncate text-[11px] text-gray-400">{file.assigneeId === myId ? 'Vous' : file.assigneeName}</span>}</span>
            <ChevronRight size={16} className="order-6 hidden text-gray-300 md:order-none md:block" aria-hidden="true" />
          </button>
        </li>; })}
        {!shown.length && <li className="p-10 text-center text-sm text-gray-500">{queue === 'NEW' ? 'Aucun nouveau dossier. Tout est pris en charge.' : queue === 'LATE' ? 'Aucun dossier en retard.' : 'Aucun dossier ici.'}</li>}
      </ul>
      <Pager {...pages} />
    </div>
    {openId && <SupportFile id={openId} myId={myId} who={who} canWrite={canWrite} users={users} onClose={() => { setOpenId(null); void load(); }} onOpenMember={onOpenMember}
      onOpenReport={reportId => { setOpenId(null); onOpenReport(reportId); }} onOpenBooking={bookingId => { setOpenId(null); onOpenBooking(bookingId); }} onOpenListing={onOpenListing ? listingId => { setOpenId(null); onOpenListing(listingId); } : undefined} />}
  </section>;
}

/**
 * The support follow-up of a report, shown inside the report file (the one page where a report is handled):
 * file number, status and deadline, taking in charge, warning the Principal, internal notes and history.
 */
export function SupportFollowUp({ caseId }: { caseId: string }) {
  const [data, setData] = useState<{ file: SupportCase; timeline: SupportEvent[] } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => { try { setData(await call(`/api/admin/support/${encodeURIComponent(caseId)}`)); } catch { setData(null); } }, [caseId]);
  useEffect(() => { void load(); const reload = () => void load(); window.addEventListener('haven-support-reload', reload); return () => window.removeEventListener('haven-support-reload', reload); }, [load]);
  const act = async (key: string, body: unknown, success: string) => {
    setBusy(key);
    try { setData(await call(`/api/admin/support/${encodeURIComponent(caseId)}/action`, body)); toast.success(success); window.dispatchEvent(new Event('haven-support-reload')); return true; }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); return false; }
    finally { setBusy(''); }
  };
  if (!data) return null;
  const file = data.file; const time = deadline(file); const open = file.status !== 'CLOSED';
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="font-bold text-gray-500">{file.number}</span>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-2.5 py-1 font-semibold"><span className={`h-2 w-2 rounded-full ${PRIORITY[file.level].dot}`} />{PRIORITY[file.level].label}</span>
      <span className={`rounded-full px-2.5 py-1 font-semibold ${STATUS[file.status].tone}`}>{STATUS[file.status].label}</span>
      <span className={`inline-flex items-center gap-1 ${time.tone}`}><Clock size={12} />{time.text}</span>
      <span className="text-gray-500">· {file.assigneeName ? `suivi par ${file.assigneeName}` : 'personne ne le suit encore'}</span>
    </div>
    {file.escalation && <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle size={16} className="mt-0.5 shrink-0" />Principal prévenu le {moment(file.escalation.at)} : {file.escalation.reason}</p>}
    {open && <div className="flex flex-wrap gap-2">
      {!file.takenAt && <button type="button" disabled={!!busy} onClick={() => void act('take', { type: 'TAKE' }, 'Dossier pris en charge.')} className="min-h-10 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Prendre en charge</button>}
      {!file.escalation && <button type="button" disabled={!!busy} onClick={async () => { const reason = await askText({ title: 'Prévenir le Principal', consequences: ['Les administrateurs Principal reçoivent un e-mail avec ce dossier.'], label: 'Pourquoi ?', confirmLabel: 'Prévenir' }); if (reason) void act('escalate', { type: 'ESCALATE', text: reason }, 'Principal prévenu.'); }} className="min-h-10 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-haven-ink">Prévenir le Principal</button>}
    </div>}
    <div className="space-y-2">
      <textarea value={note} onChange={event => setNote(event.target.value)} rows={2} maxLength={5000} placeholder="Note interne : ce que vous avez vérifié ou décidé — visible seulement par l’équipe" className="w-full rounded-xl border border-gray-200 p-3 text-sm" />
      <button type="button" disabled={note.trim().length < 2 || !!busy} onClick={async () => { if (await act('note', { type: 'NOTE', text: note }, 'Note ajoutée.')) setNote(''); }} className="min-h-10 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-40">Ajouter la note</button>
    </div>
    <details open className="rounded-xl border border-gray-100 p-3">
      <summary className="cursor-pointer text-sm font-bold text-haven-ink">Historique</summary>
      <ol className="mt-2 space-y-2 border-l-2 border-gray-100 pl-4">{[...data.timeline].sort((a, b) => b.at.localeCompare(a.at)).map(item => <li key={item.id} className="text-sm">
        <p className="text-xs text-gray-400">{moment(item.at)} · {item.kind === 'NOTE' ? `Note de ${item.authorName}` : item.authorName}</p>
        <p className={`whitespace-pre-line ${item.kind === 'NOTE' ? 'rounded-lg bg-amber-50 p-2 text-gray-800' : 'text-gray-600'}`}>{item.text}</p>
      </li>)}</ol>
    </details>
  </div>;
}

type HomeProblem = { id: string; kind: 'INCIDENT' | 'REPORT'; title: string; status: string; at: string; bookingId?: string; reporterId?: string };
const PROBLEM_STATUS: Record<string, string> = { NEW: 'Nouveau', INVESTIGATING: 'En cours', WAITING_OWNER: 'En attente du propriétaire', RESOLVED: 'Résolu', DISMISSED: 'Classé' };

function SupportFile({ id, myId, canWrite, users, onClose, onOpenMember, onOpenReport, onOpenBooking, onOpenListing }: {
  id: string; myId?: string; who: (file: SupportCase) => string; canWrite: boolean; users: User[];
  onClose: () => void; onOpenMember: (id: string) => void; onOpenReport: (id: string) => void; onOpenBooking: (id: string) => void; onOpenListing?: (id: string) => void;
}) {
  const [data, setData] = useState<{ file: SupportCase; timeline: SupportEvent[]; listing?: { id: string; title: string; city: string; ownerId: string }; problems?: HomeProblem[] } | null>(null);
  const [draft, setDraft] = useState('');
  const [concluding, setConcluding] = useState(false);
  const [conclusion, setConclusion] = useState('');
  const [tellReporter, setTellReporter] = useState(true);
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => { try { setData(await call(`/api/admin/support/${encodeURIComponent(id)}`)); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Dossier indisponible.'); onClose(); } }, [id, onClose]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); }; document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); }, [onClose]);
  const act = async (key: string, path: string, body: unknown, success: string) => {
    setBusy(key);
    try { setData(await call(path, body)); toast.success(success); return true; }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); return false; }
    finally { setBusy(''); }
  };
  const file = data?.file;
  const nameOf = (memberId: string) => { const user = users.find(item => item.id === memberId); return user ? `${user.firstName} ${user.lastName}`.trim() : 'Membre'; };
  const time = file ? deadline(file) : null;
  const open = file && file.status !== 'CLOSED';
  // A contact is answered from Haven's real mailbox; the conversation goes on by e-mail, outside the platform.
  const contact = file?.source === 'CONTACT' && file.contactEmail ? file : null;
  // The same address as a member account: the reply can also go through Haven's messaging.
  const account = contact ? users.find(user => user.role !== 'ADMIN' && user.email?.trim().toLowerCase() === contact.contactEmail!.trim().toLowerCase()) : undefined;
  const [channel, setChannel] = useState<'EMAIL' | 'MESSAGE'>('EMAIL');
  // A link to the mail app can only carry plain text: the message is quoted like a classic reply (header, then the text).
  const quoted = contact ? [
    '', '', '',
    '———————— Message d’origine ————————',
    `De : ${contact.contactName ? `${contact.contactName} <${contact.contactEmail}>` : contact.contactEmail}`,
    `Date : ${new Date(contact.openedAt).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`,
    `Objet : ${contact.title} (formulaire de contact Haven)`,
    '', (contact.detail || '').trim(),
  ].join('\n') : '';
  const mailto = contact ? `mailto:${encodeURIComponent(contact.contactEmail!)}?subject=${encodeURIComponent(`Haven — ${contact.title}`)}&body=${encodeURIComponent(`Bonjour${contact.contactName ? ` ${contact.contactName.split(' ')[0]}` : ''},${quoted}`)}` : '';
  const fileContact = async () => {
    if (!contact) return;
    const byMessage = channel === 'MESSAGE' && account;
    if (!await askConfirm({ title: 'Classer cette prise de contact ?', confirmLabel: 'Classer', consequences: [byMessage ? 'Vous avez répondu dans la messagerie Haven ; la suite se fait dans Support › Messages.' : `Vous avez répondu à ${contact.contactEmail} depuis votre messagerie ; la suite se fait par e-mail.`, 'La demande passe « traitée » et rejoint les dossiers clos.'] })) return;
    if (await act('note', `/api/admin/support/${id}/action`, { type: 'NOTE', text: byMessage ? `Réponse envoyée dans la messagerie Haven à ${account!.firstName} ${account!.lastName}. La suite se fait dans Support › Messages.` : `Réponse envoyée par e-mail à ${contact.contactEmail}. La suite se fait par e-mail, hors plateforme.` }, 'Réponse notée.'))
      await act('close', `/api/admin/support/${id}/action`, { type: 'STATUS', status: 'CLOSED' as SupportStatus }, 'Prise de contact classée.');
  };

  return createPortal(<div className="fixed inset-0 z-[130] flex items-stretch justify-end bg-haven-navy/50 backdrop-blur-sm" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <aside role="dialog" aria-modal="true" aria-label="Dossier support" className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
      <header className="border-b border-gray-100 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-400">{file ? `${file.number} · ${SOURCE_LABELS[file.source]}` : 'Dossier'}</p>
            <h2 className="mt-0.5 text-xl font-bold text-haven-ink">{file?.title || 'Chargement…'}</h2>
          </div>
          <button type="button" aria-label="Fermer" onClick={onClose} className="rounded-full bg-gray-100 p-3"><X size={18} /></button>
        </div>
        {file && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-2.5 py-1 font-semibold"><span className={`h-2 w-2 rounded-full ${PRIORITY[file.level].dot}`} />{PRIORITY[file.level].label}</span>
          <span className={`rounded-full px-2.5 py-1 font-semibold ${STATUS[file.status].tone}`}>{STATUS[file.status].label}</span>
          {time && <span className={`inline-flex items-center gap-1 ${time.tone}`}><Clock size={12} />{time.text}</span>}
          <span className="text-gray-500">· {file.assigneeName ? `suivi par ${file.assigneeId === myId ? 'vous' : file.assigneeName}` : 'personne ne le suit encore'}</span>
        </div>}
      </header>
      {!file ? <p className="flex items-center gap-2 p-5 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" />Chargement…</p> : <div className="flex-1 space-y-5 overflow-y-auto p-5">
        {canWrite && open && <div className="flex flex-wrap gap-2">
          {!file.takenAt && !contact && <button type="button" disabled={!!busy} onClick={() => void act('take', `/api/admin/support/${id}/action`, { type: 'TAKE' }, 'Dossier pris en charge.')} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Prendre en charge</button>}
          {contact
            ? <><a href={mailto} onClick={() => { if (!file.takenAt) void act('take', `/api/admin/support/${id}/action`, { type: 'TAKE' }, 'Dossier pris en charge.'); }} className="inline-flex min-h-11 items-center rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Répondre par e-mail</a>
              {account && <AdminMessageMember memberId={account.id} memberName={`${account.firstName} ${account.lastName}`.trim()} subject={`Votre message : ${contact.title}`}
                initialText={`Bonjour ${account.firstName},\n\n`} label="Répondre dans la messagerie Haven"
                buttonClassName="inline-flex min-h-11 items-center gap-2 rounded-xl border border-haven-navy bg-white px-4 text-sm font-bold text-haven-navy"
                onSent={() => { setChannel('MESSAGE'); if (!file.takenAt) void act('take', `/api/admin/support/${id}/action`, { type: 'TAKE' }, 'Dossier pris en charge.'); }} />}
              <button type="button" disabled={!!busy} onClick={() => void fileContact()} className="min-h-11 rounded-xl border border-green-200 bg-green-50 px-4 text-sm font-bold text-green-800">Classer : réponse envoyée</button></>
            : file.source === 'REPORT'
            ? <button type="button" aria-expanded={concluding} onClick={() => setConcluding(open => !open)} className="min-h-11 rounded-xl border border-green-200 bg-green-50 px-4 text-sm font-bold text-green-800">Conclure le signalement</button>
            : <button type="button" disabled={!!busy} onClick={async () => { if (await askConfirm({ title: 'Clôturer ce dossier ?', confirmLabel: 'Clôturer', consequences: [file.source === 'CONTACT' ? 'La demande de contact passe « traitée ».' : 'Le dossier passe dans « Clos » ; il reste dans l’historique.', 'Rien n’est envoyé automatiquement.'] })) void act('close', `/api/admin/support/${id}/action`, { type: 'STATUS', status: 'CLOSED' as SupportStatus }, 'Dossier clôturé.'); }} className="min-h-11 rounded-xl border border-green-200 bg-green-50 px-4 text-sm font-bold text-green-800">Clôturer</button>}
          {!file.escalation && <button type="button" disabled={!!busy} onClick={async () => { const reason = await askText({ title: 'Prévenir le Principal', consequences: ['Les administrateurs Principal reçoivent un e-mail avec ce dossier.'], label: 'Pourquoi ?', confirmLabel: 'Prévenir' }); if (reason) void act('escalate', `/api/admin/support/${id}/action`, { type: 'ESCALATE', text: reason }, 'Principal prévenu.'); }} className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-haven-ink">Prévenir le Principal</button>}
        </div>}
        {canWrite && open && concluding && file.source === 'REPORT' && <section className="space-y-3 rounded-2xl border border-green-200 bg-green-50/50 p-4">
          <h3 className="text-sm font-bold text-haven-ink">Conclure le signalement</h3>
          <textarea value={conclusion} onChange={event => setConclusion(event.target.value)} rows={3} maxLength={2000} autoFocus placeholder="Ce qui a été constaté et décidé. Ex. : rappel à l’ordre du colocataire, la situation est revenue au calme." className="w-full rounded-xl border border-gray-200 bg-white p-3 text-sm" />
          {file.memberIds[0] && <label className="flex items-start gap-2 text-sm text-gray-700"><input type="checkbox" checked={tellReporter} onChange={event => setTellReporter(event.target.checked)} className="mt-0.5 h-4 w-4 accent-haven-navy" />Envoyer aussi cette conclusion à {nameOf(file.memberIds[0])} dans sa messagerie Haven</label>}
          <div className="flex flex-wrap gap-2">
            {(['RESOLVED', 'DISMISSED'] as const).map(status => <button key={status} type="button" disabled={!!busy || conclusion.trim().length < 3} onClick={async () => {
              setBusy(status);
              try {
                await call(`/api/admin/reports/${encodeURIComponent(file.sourceId)}/status`, { status, note: conclusion.trim() });
                if (tellReporter && file.memberIds[0]) await call(`/api/admin/members/${encodeURIComponent(file.memberIds[0])}/chat`, { content: `À propos de votre signalement « ${file.title} »\n\n${conclusion.trim()}`, ...(file.bookingId ? { bookingId: file.bookingId } : {}) });
                toast.success(status === 'RESOLVED' ? 'Signalement résolu, dossier clos.' : 'Signalement classé sans suite, dossier clos.');
                onClose();
              } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
              finally { setBusy(''); }
            }} className={status === 'RESOLVED' ? 'flex min-h-11 items-center gap-2 rounded-xl bg-green-600 px-4 text-sm font-bold text-white disabled:opacity-40' : 'min-h-11 rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-700 disabled:opacity-40'}>{busy === status && <Loader2 size={16} className="animate-spin" />}{status === 'RESOLVED' ? 'Marquer résolu' : 'Classer sans suite'}</button>)}
          </div>
        </section>}

        <section className="space-y-2">
          <h3 className="text-sm font-bold text-haven-ink">Le problème</h3>
          {file.fraud && <p className="flex gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800"><ShieldAlert size={16} className="mt-0.5 shrink-0" /><span><strong>Alerte seulement</strong>, rien n’a été bloqué : {file.fraud.details}</span></p>}
          {file.escalation && <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle size={16} className="mt-0.5 shrink-0" />Principal prévenu le {moment(file.escalation.at)} : {file.escalation.reason}</p>}
          <p className="whitespace-pre-line rounded-xl bg-gray-50 p-3 text-sm text-gray-800">{file.detail || file.title}</p>
          <p className="text-xs text-gray-400">Ouvert le {moment(file.openedAt)}</p>
        </section>

        {data?.listing && <section className="space-y-3">
          <h3 className="text-sm font-bold text-haven-ink">Logement et propriétaire</h3>
          <div className="flex flex-wrap gap-2 text-sm">
            <button type="button" disabled={!onOpenListing} onClick={() => onOpenListing?.(data.listing!.id)} className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 font-semibold text-haven-ink">{data.listing.title}{data.listing.city ? ` · ${data.listing.city}` : ''}{onOpenListing && <ArrowUpRight size={13} />}</button>
            {data.listing.ownerId && <span className="inline-flex items-center gap-1 rounded-xl border border-gray-200 p-1 pl-3">
              <button type="button" onClick={() => onOpenMember(data.listing!.ownerId)} className="inline-flex items-center gap-1 font-semibold text-haven-ink">Propriétaire : {nameOf(data.listing.ownerId)}<ArrowUpRight size={13} /></button>
              {canWrite && <AdminMessageMember compact memberId={data.listing.ownerId} memberName={nameOf(data.listing.ownerId)} subject={`Problèmes signalés : ${data.listing.title}`} />}
            </span>}
          </div>
          <h4 className="pt-1 text-sm font-bold text-haven-ink">Problèmes des 30 derniers jours · {data.problems?.length || 0}</h4>
          {data.problems?.length ? <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">{data.problems.map(item => {
            const openable = item.kind === 'REPORT' || Boolean(item.bookingId);
            const solved = ['RESOLVED', 'DISMISSED'].includes(item.status);
            return <li key={`${item.kind}-${item.id}`}><button type="button" disabled={!openable} onClick={() => item.kind === 'REPORT' ? onOpenReport(item.id) : item.bookingId && onOpenBooking(item.bookingId)}
              className="flex w-full items-start gap-3 p-3 text-left text-sm hover:bg-gray-50 disabled:cursor-default">
              <span className="min-w-0 flex-1"><span className="block font-semibold text-haven-ink">{item.title}</span>
                <span className="block text-xs text-gray-500">{item.kind === 'INCIDENT' ? 'Incident géré par le propriétaire' : 'Signalement à Haven'}{item.at ? ` · ${moment(item.at)}` : ''}{item.reporterId ? ` · par ${nameOf(item.reporterId)}` : ''}</span></span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${solved ? 'bg-gray-100 text-gray-600' : 'bg-amber-100 text-amber-900'}`}>{PROBLEM_STATUS[item.status] || item.status || '—'}</span>
              {openable && <ArrowUpRight size={14} className="mt-0.5 shrink-0 text-gray-400" />}
            </button></li>; })}</ul> : <p className="text-sm text-gray-500">Aucun problème retrouvé sur 30 jours.</p>}
        </section>}

        <section className="space-y-2">
          <h3 className="text-sm font-bold text-haven-ink">Personnes et séjour</h3>
          {!!file.reportedMemberIds?.length && <div className="space-y-2 rounded-2xl border border-red-100 bg-red-50/60 p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-haven-red">{file.reportedMemberIds.length > 1 ? 'Personnes signalées' : 'Personne signalée'}</p>
            <div className="flex flex-wrap gap-2 text-sm">{file.reportedMemberIds.map(member => <span key={member} className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white p-1 pl-3">
              <button type="button" onClick={() => onOpenMember(member)} className="inline-flex items-center gap-1 font-semibold text-haven-ink">{nameOf(member)}<ArrowUpRight size={13} /></button>
              {canWrite && <AdminMessageMember compact memberId={member} memberName={nameOf(member)} subject="Votre séjour avec Haven" />}
            </span>)}</div>
            <p className="text-xs text-gray-600">Sa fiche donne accès à l’avertissement et aux sanctions. Ce dossier ne lui est jamais visible ; ne citez pas l’auteur du signalement.</p>
          </div>}
          <div className="flex flex-wrap gap-2 text-sm">
            {!!file.reportedMemberIds?.length && <span className="self-center text-xs font-semibold text-gray-500">Signalé par</span>}
            {file.memberIds.map(member => <span key={member} className="inline-flex items-center gap-1 rounded-xl border border-gray-200 p-1 pl-3">
              <button type="button" onClick={() => onOpenMember(member)} className="inline-flex items-center gap-1 font-semibold text-haven-ink">{nameOf(member)}<ArrowUpRight size={13} /></button>
              {canWrite && file.source !== 'FRAUD' && <AdminMessageMember compact memberId={member} memberName={nameOf(member)} subject={`À propos de votre dossier ${file.number}`} />}
            </span>)}
            {file.contactEmail && <span className="inline-flex items-center rounded-xl bg-gray-50 px-3 py-2 text-gray-700">{file.contactName} · {file.contactEmail}</span>}
            {contact && !account && <span className="self-center text-xs text-gray-500">Aucun compte Haven à cette adresse : réponse par e-mail uniquement.</span>}
            {account && <button type="button" onClick={() => onOpenMember(account.id)} className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 font-semibold text-haven-ink">Membre Haven : {account.firstName} {account.lastName}<ArrowUpRight size={13} /></button>}
            {file.bookingId && <button type="button" onClick={() => onOpenBooking(file.bookingId!)} className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 font-semibold text-haven-ink">Dossier du séjour<ArrowUpRight size={13} /></button>}
            {file.source === 'REPORT' && <button type="button" onClick={() => onOpenReport(file.sourceId)} className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 font-semibold text-haven-ink">Dossier du signalement<ArrowUpRight size={13} /></button>}
            {!file.memberIds.length && !file.contactEmail && !file.bookingId && <p className="text-sm text-gray-500">{data?.listing ? 'Voir le logement et le propriétaire ci-dessus.' : 'Aucune personne liée.'}</p>}
          </div>
        </section>

        <section className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4">
          <h3 className="text-sm font-bold text-haven-ink">Que faire ?</h3>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-gray-700">{(file.reportedMemberIds?.length ? GUIDE.DENUNCIATION : data?.listing ? GUIDE.REPEATED_PROBLEMS : GUIDE[file.source] || GUIDE.ALERT).map(step => <li key={step}>{step}</li>)}</ol>
        </section>

        {canWrite && open && <section className="space-y-2">
          <h3 className="text-sm font-bold text-haven-ink">Note interne</h3>
          <textarea value={draft} onChange={event => setDraft(event.target.value)} rows={3} maxLength={5000} placeholder={contact ? 'Par exemple : visio fixée le 15 décembre — visible seulement par l’équipe' : 'Ce que vous avez vérifié ou décidé — visible seulement par l’équipe'} className="w-full rounded-xl border border-gray-200 p-3 text-sm" />
          <button type="button" disabled={draft.trim().length < 2 || !!busy} onClick={async () => {
            const ok = await act('send', `/api/admin/support/${id}/action`, { type: 'NOTE', text: draft }, 'Note ajoutée.');
            if (ok) setDraft('');
          }} className="flex min-h-11 items-center gap-2 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-40">{busy === 'send' && <Loader2 size={16} className="animate-spin" />}Ajouter la note</button>
          {file.memberIds.length > 0 && <p className="text-xs text-gray-500">Pour échanger avec un membre, utilisez « Écrire » à côté de son nom : la conversation se poursuit dans Messages.</p>}
        </section>}

        <section className="space-y-2">
          <h3 className="text-sm font-bold text-haven-ink">Historique</h3>
          <ol className="space-y-2 border-l-2 border-gray-100 pl-4">{[...data!.timeline].sort((a, b) => b.at.localeCompare(a.at)).map(item => <li key={item.id} className="text-sm">
            <p className="text-xs text-gray-400">{moment(item.at)} · {item.kind === 'NOTE' ? `Note de ${item.authorName}` : item.kind === 'MESSAGE_OUT' ? `Message de ${item.authorName} (Haven)` : item.kind === 'MESSAGE_IN' ? `Message de ${item.authorName}` : item.authorName}</p>
            <p className={`whitespace-pre-line ${item.kind === 'NOTE' ? 'rounded-lg bg-amber-50 p-2 text-gray-800' : item.kind.startsWith('MESSAGE') ? 'rounded-lg bg-gray-50 p-2 text-gray-800' : 'text-gray-600'}`}>{item.text}</p>
            {item.attachments && <AttachmentLinks items={item.attachments} path={attachment => `/api/admin/support/attachments/${attachment}`} />}
          </li>)}</ol>
        </section>
      </div>}
    </aside>
  </div>, document.body);
}

/** The team's predefined replies: a few to start with, editable by support. */
export function SupportTemplates({ canWrite }: { canWrite: boolean }) {
  const [items, setItems] = useState<{ id: string; title: string; text: string }[] | null>(null);
  const [editing, setEditing] = useState<{ id?: string; title: string; text: string } | null>(null);
  useEffect(() => { void call('/api/admin/support/templates').then(result => setItems(result.templates)).catch(() => setItems([])); }, []);
  const save = async (body: unknown, success: string) => { try { setItems((await call('/api/admin/support/templates', body)).templates); setEditing(null); toast.success(success); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); } };
  if (!items) return null;
  return <details className="rounded-2xl border border-gray-100 bg-white p-4">
    <summary className="cursor-pointer text-sm font-bold text-haven-ink">Réponses prédéfinies ({items.length})</summary>
    <ul className="mt-3 space-y-2">{items.map(item => <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-gray-50 p-3 text-sm">
      <span className="flex-1 font-semibold text-haven-ink">{item.title}</span>
      {canWrite && <><button type="button" onClick={() => setEditing(item)} className="text-xs font-semibold underline">Modifier</button>
        <button type="button" onClick={async () => { if (await askConfirm({ title: `Supprimer « ${item.title} » ?`, confirmLabel: 'Supprimer', danger: true, consequences: ['La réponse disparaît de la liste ; les messages déjà envoyés ne changent pas.'] })) void save({ id: item.id, remove: true }, 'Réponse supprimée.'); }} className="text-xs font-semibold text-haven-red underline">Supprimer</button></>}
    </li>)}</ul>
    {canWrite && !editing && <button type="button" onClick={() => setEditing({ title: '', text: '' })} className="mt-3 min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Ajouter une réponse</button>}
    {editing && <div className="mt-3 space-y-2">
      <input value={editing.title} onChange={event => setEditing({ ...editing, title: event.target.value })} placeholder="Titre" maxLength={80} className="h-11 w-full rounded-xl border border-gray-200 px-3 text-sm" />
      <textarea value={editing.text} onChange={event => setEditing({ ...editing, text: event.target.value })} rows={5} maxLength={3000} className="w-full rounded-xl border border-gray-200 p-3 text-sm" />
      <div className="flex gap-2"><button type="button" onClick={() => void save(editing, 'Réponse enregistrée.')} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Enregistrer</button><button type="button" onClick={() => setEditing(null)} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-gray-600">Annuler</button></div>
    </div>}
  </details>;
}
