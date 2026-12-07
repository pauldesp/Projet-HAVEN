import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowUpRight, Loader2, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { LEVEL_LABELS, SOURCE_LABELS, STATUS_LABELS, type SupportStatus } from '../services/support';
import type { SupportCase, SupportEvent } from '../services/supportServer';
import { useKeptState, usePages, Pager, ResultCount } from './AdminListKit';
import { askConfirm, askText } from './HavenDialogs';
import { AttachmentLinks, AttachmentPicker, type PendingAttachment } from './SupportAttachments';

/**
 * Lot 5: one support centre for reports, stay incidents, contacts and fraud alerts. Every file has a number,
 * a target, an assignee; the conversation with the member is kept apart from the internal notes.
 */
const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const moment = (value?: string) => value ? new Date(value).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
type Filter = 'OPEN' | 'NOT_TAKEN' | 'LATE' | 'ESCALATED' | 'FRAUD' | 'MINE' | 'WAITING' | 'CLOSED';
const FILTERS: [Filter, string][] = [['OPEN', 'Ouverts'], ['NOT_TAKEN', 'À prendre en charge'], ['LATE', 'En retard'], ['ESCALATED', 'Remontés'], ['FRAUD', 'Fraude'], ['WAITING', 'Réponse du membre'], ['MINE', 'Les miens'], ['CLOSED', 'Clos (30 j)']];

function timing(file: SupportCase, now: number) {
  if (file.status === 'CLOSED') return { text: `Clos le ${moment(file.closedAt)}`, tone: 'text-gray-500' };
  if (file.takenAt) return { text: `Pris en charge ${moment(file.takenAt)}`, tone: 'text-gray-500' };
  const left = Date.parse(file.dueAt) - now;
  if (left <= 0) return { text: `En retard depuis ${moment(file.dueAt)}`, tone: 'font-semibold text-haven-red' };
  const minutes = Math.round(left / 60_000);
  return { text: `À prendre en charge dans ${minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60)} h`}`, tone: minutes < 60 ? 'font-semibold text-amber-700' : 'text-gray-600' };
}

export function AdminSupport({ myId, canWrite, onOpenMember, onOpenReport, onOpenBooking }: { myId?: string; canWrite: boolean; onOpenMember: (id: string) => void; onOpenReport: (id: string) => void; onOpenBooking: (id: string) => void }) {
  const [cases, setCases] = useState<SupportCase[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useKeptState<Filter>('support-filter', 'OPEN');
  const [openId, setOpenId] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError('');
    try { setCases((await call('/api/admin/support')).cases); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Support indisponible.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const now = Date.now();
  const matches = (file: SupportCase, value: Filter) => value === 'CLOSED' ? file.status === 'CLOSED' : file.status !== 'CLOSED' && (
    value === 'OPEN' || (value === 'NOT_TAKEN' && !file.takenAt) || (value === 'LATE' && !file.takenAt && Date.parse(file.dueAt) <= now) || (value === 'ESCALATED' && Boolean(file.escalation))
    || (value === 'FRAUD' && file.source === 'FRAUD') || (value === 'WAITING' && Boolean(file.memberWaiting)) || (value === 'MINE' && file.assigneeId === myId));
  const shown = useMemo(() => (cases || []).filter(file => matches(file, filter)), [cases, filter, myId]);
  const pages = usePages(shown);
  if (error) return <div className="space-y-3"><p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p><button type="button" onClick={() => void load()} className="text-sm font-semibold underline">Réessayer</button></div>;
  if (!cases) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" />Chargement du support…</p>;
  return <section className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="hidden md:block">
        <h2 className="text-xl font-bold text-haven-ink">Support</h2>
        <p className="mt-1 text-sm text-gray-500">Tous les signalements, contacts et alertes, numérotés (les incidents restent gérés par les propriétaires : onglet « Incidents (suivi) »). Délais de prise en charge : urgent 1 h, séjour en cours 12 h, le reste 24 h ; un dossier en retard, de sécurité ou d’argent remonte au Principal par e-mail.</p>
      </div>
      <button type="button" onClick={() => void load()} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink"><RefreshCw size={15} />Actualiser</button>
    </div>
    <nav className="flex flex-wrap gap-2" aria-label="Filtrer les dossiers">
      {FILTERS.map(([id, label]) => { const count = cases.filter(file => matches(file, id)).length; return <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
        className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${filter === id ? 'border-haven-navy bg-haven-navy text-white' : 'border-gray-200 text-haven-ink'}`}>{label} <span className={filter === id ? 'text-white/70' : 'text-gray-400'}>{count}</span></button>; })}
    </nav>
    <ResultCount shown={shown.length} total={cases.length} noun={['dossier', 'dossiers']} />
    <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white">
      {pages.visible.map(file => { const time = timing(file, now); return <li key={file.id}>
        <button type="button" onClick={() => setOpenId(file.id)} className="flex w-full flex-wrap items-start gap-3 p-4 text-left text-sm hover:bg-gray-50">
          <span className="w-28 shrink-0 font-mono text-xs text-gray-500">{file.number}</span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              {file.level === 'URGENT' && <span className="rounded-full bg-haven-red px-2 py-0.5 text-[11px] font-bold text-white">Urgent</span>}
              {file.escalation && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">Remonté</span>}
              {file.memberWaiting && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">Nouveau message</span>}
              <span className="font-semibold text-haven-ink">{file.title}</span>
            </span>
            <span className="block text-xs text-gray-500">{SOURCE_LABELS[file.source]} · {STATUS_LABELS[file.status]}{file.assigneeName ? ` · ${file.assigneeName}` : ' · personne'}</span>
            <span className={`block text-xs ${time.tone}`}>{time.text}</span>
          </span>
        </button>
      </li>; })}
      {!shown.length && <li className="p-8 text-center text-sm text-gray-500">Aucun dossier ici.</li>}
    </ul>
    <Pager {...pages} />
    {openId && <SupportFile id={openId} canWrite={canWrite} onClose={() => { setOpenId(null); void load(); }} onOpenMember={onOpenMember} onOpenReport={reportId => { setOpenId(null); onOpenReport(reportId); }} onOpenBooking={bookingId => { setOpenId(null); onOpenBooking(bookingId); }} />}
  </section>;
}

function SupportFile({ id, canWrite, onClose, onOpenMember, onOpenReport, onOpenBooking }: { id: string; canWrite: boolean; onClose: () => void; onOpenMember: (id: string) => void; onOpenReport: (id: string) => void; onOpenBooking: (id: string) => void }) {
  const [data, setData] = useState<{ file: SupportCase; timeline: SupportEvent[] } | null>(null);
  const [templates, setTemplates] = useState<{ id: string; title: string; text: string }[]>([]);
  const [mode, setMode] = useState<'REPLY' | 'NOTE'>('REPLY');
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<PendingAttachment[]>([]);
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => { try { setData(await call(`/api/admin/support/${encodeURIComponent(id)}`)); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Dossier indisponible.'); onClose(); } }, [id, onClose]);
  useEffect(() => { void load(); void call('/api/admin/support/templates').then(result => setTemplates(result.templates)).catch(() => undefined); }, [load]);
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); }; document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); }, [onClose]);
  const act = async (key: string, path: string, body: unknown, success: string) => {
    setBusy(key);
    try { setData(await call(path, body)); toast.success(success); return true; }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); return false; }
    finally { setBusy(''); }
  };
  const file = data?.file;
  const canReply = file && file.source !== 'FRAUD' && (file.memberIds.length > 0 || Boolean(file.contactEmail));
  const send = async () => {
    if (mode === 'NOTE') { if (await act('send', `/api/admin/support/${id}/action`, { type: 'NOTE', text: draft }, 'Note ajoutée.')) setDraft(''); return; }
    if (!await askConfirm({ title: 'Envoyer ce message au membre ?', confirmLabel: 'Envoyer', consequences: [file?.memberIds.length ? 'Le membre reçoit un e-mail et peut répondre depuis son espace, pièces jointes comprises.' : `Un e-mail part à ${file?.contactEmail} (sans espace pour répondre : il repasse par le formulaire de contact).`, 'Le dossier passe « en attente du membre ».'] })) return;
    if (await act('send', `/api/admin/support/${id}/reply`, { text: draft, attachments: files }, 'Message envoyé.')) { setDraft(''); setFiles([]); }
  };
  return <div className="fixed inset-0 z-[95] flex items-stretch justify-end bg-haven-navy/50 backdrop-blur-sm" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <aside role="dialog" aria-modal="true" aria-label="Dossier support" className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
      <header className="flex items-start justify-between gap-4 border-b border-gray-100 p-5">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-haven-red">{file ? `${file.number} · ${SOURCE_LABELS[file.source]}` : 'Dossier support'}</p>
          <h2 className="text-xl font-bold text-haven-ink">{file?.title || 'Chargement…'}</h2>
          {file && <p className="text-sm text-gray-500">{LEVEL_LABELS[file.level]} · {STATUS_LABELS[file.status]} · ouvert {moment(file.openedAt)} · {file.assigneeName ? `suivi par ${file.assigneeName}` : 'personne ne le suit'}</p>}
        </div>
        <button type="button" aria-label="Fermer" onClick={onClose} className="rounded-full bg-gray-100 p-3"><X size={18} /></button>
      </header>
      {!file ? <p className="flex items-center gap-2 p-5 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" />Chargement…</p> : <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {file.escalation && <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle size={16} className="mt-0.5 shrink-0" />Remonté au Principal le {moment(file.escalation.at)} : {file.escalation.reason}</p>}
        {file.fraud && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800"><strong>Alerte seulement :</strong> rien n’a été bloqué automatiquement. {file.fraud.details}</p>}
        {file.detail && <p className="whitespace-pre-line rounded-xl bg-gray-50 p-3 text-sm text-gray-700">{file.detail}</p>}
        <div className="flex flex-wrap gap-2 text-sm">
          {file.source === 'REPORT' && <button type="button" onClick={() => onOpenReport(file.sourceId)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-gray-200 px-3 font-semibold text-haven-ink"><ArrowUpRight size={14} />Dossier du signalement</button>}
          {file.bookingId && <button type="button" onClick={() => onOpenBooking(file.bookingId!)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-gray-200 px-3 font-semibold text-haven-ink"><ArrowUpRight size={14} />Séjour</button>}
          {file.memberIds.map((member, index) => <button key={member} type="button" onClick={() => onOpenMember(member)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-gray-200 px-3 font-semibold text-haven-ink"><ArrowUpRight size={14} />{file.memberIds.length > 1 ? `Compte ${index + 1}` : 'Fiche du membre'}</button>)}
          {file.contactEmail && <span className="inline-flex min-h-9 items-center rounded-lg bg-gray-50 px-3 text-gray-600">{file.contactName} · {file.contactEmail}</span>}
        </div>
        {canWrite && file.status !== 'CLOSED' && <div className="flex flex-wrap gap-2">
          {!file.assigneeId && <button type="button" disabled={!!busy} onClick={() => void act('take', `/api/admin/support/${id}/action`, { type: 'TAKE' }, 'Dossier pris en charge.')} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Prendre en charge</button>}
          {!file.escalation && <button type="button" disabled={!!busy} onClick={async () => { const reason = await askText({ title: 'Remonter au Principal', consequences: ['Les administrateurs Principal reçoivent un e-mail avec ce dossier.', 'Le dossier reste suivi par la même personne.'], label: 'Pourquoi ?', confirmLabel: 'Remonter' }); if (reason) void act('escalate', `/api/admin/support/${id}/action`, { type: 'ESCALATE', text: reason }, 'Dossier remonté.'); }} className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-haven-ink">Remonter au Principal</button>}
          {(file.source === 'CONTACT' || file.source === 'FRAUD' || file.source === 'SANCTION' || file.source === 'ALERT') && <button type="button" disabled={!!busy} onClick={async () => { if (await askConfirm({ title: 'Clore ce dossier ?', confirmLabel: 'Clore', consequences: [file.source === 'CONTACT' ? 'La demande de contact passe « traitée ».' : 'L’alerte est close ; elle reste dans l’historique.', 'Rien n’est envoyé au membre.'] })) void act('close', `/api/admin/support/${id}/action`, { type: 'STATUS', status: 'CLOSED' as SupportStatus }, 'Dossier clos.'); }} className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-haven-ink">Clore</button>}
        </div>}

        <ol className="space-y-3">{data!.timeline.map(item => <li key={item.id} className={`rounded-xl p-3 text-sm ${item.kind === 'MESSAGE_OUT' ? 'ml-8 bg-haven-navy/5' : item.kind === 'MESSAGE_IN' ? 'mr-8 bg-blue-50' : item.kind === 'NOTE' ? 'border border-dashed border-amber-200 bg-amber-50/50' : 'bg-gray-50 text-gray-600'}`}>
          <p className="text-xs text-gray-500">{item.kind === 'MESSAGE_OUT' ? `Message de Haven (${item.authorName})` : item.kind === 'MESSAGE_IN' ? `Message de ${item.authorName}` : item.kind === 'NOTE' ? `Note interne · ${item.authorName}` : item.authorName} · {moment(item.at)}</p>
          <p className="mt-1 whitespace-pre-line text-haven-ink">{item.text}</p>
          {item.attachments && <AttachmentLinks items={item.attachments} path={attachment => `/api/admin/support/attachments/${attachment}`} />}
        </li>)}</ol>

        {canWrite && file.status !== 'CLOSED' && <div className="space-y-3 rounded-2xl border border-gray-100 p-4">
          <div className="inline-flex rounded-xl border border-gray-200 p-1" role="group" aria-label="Type d’écrit">
            {canReply && <button type="button" aria-pressed={mode === 'REPLY'} onClick={() => setMode('REPLY')} className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${mode === 'REPLY' ? 'bg-haven-navy text-white' : 'text-haven-ink'}`}>Répondre au membre</button>}
            <button type="button" aria-pressed={mode === 'NOTE' || !canReply} onClick={() => setMode('NOTE')} className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${mode === 'NOTE' || !canReply ? 'bg-amber-500 text-white' : 'text-haven-ink'}`}>Note interne</button>
          </div>
          {mode === 'REPLY' && canReply && templates.length > 0 && <label className="block text-sm"><span className="sr-only">Réponse prédéfinie</span>
            <select value="" onChange={event => { const template = templates.find(item => item.id === event.target.value); if (template) setDraft(template.text); }} className="h-11 w-full rounded-xl border border-gray-200 px-3">
              <option value="">Utiliser une réponse prédéfinie…</option>
              {templates.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>}
          <textarea value={draft} onChange={event => setDraft(event.target.value)} rows={5} maxLength={5000} placeholder={mode === 'NOTE' || !canReply ? 'Visible seulement par l’équipe Haven' : 'Votre message au membre'} className="w-full rounded-xl border border-gray-200 p-3 text-sm" />
          {mode === 'REPLY' && canReply && <AttachmentPicker value={files} onChange={setFiles} disabled={!!busy} />}
          <button type="button" disabled={draft.trim().length < 2 || !!busy} onClick={() => void send()} className="flex min-h-11 items-center gap-2 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-40">{busy === 'send' && <Loader2 size={16} className="animate-spin" />}{mode === 'NOTE' || !canReply ? 'Ajouter la note' : 'Envoyer au membre'}</button>
        </div>}
      </div>}
    </aside>
  </div>;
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
