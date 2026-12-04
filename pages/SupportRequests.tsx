import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { AttachmentLinks, AttachmentPicker, type PendingAttachment } from '../components/SupportAttachments';

/**
 * Lot 5, member side: the requests a member made to Haven and the team's answers, with a reply form
 * (attachments included). Internal notes of the team are never shown here.
 */
type Summary = { id: string; number: string; title: string; status: string; lastActivityAt: string };
type Thread = { id: string; number: string; title: string; closed: boolean; messages: { id: string; from: 'HAVEN' | 'YOU'; text: string; at: string; attachments: { id: string; name: string }[] }[] };
const STATUS: Record<string, string> = { OPEN: 'Reçue', IN_PROGRESS: 'En cours', WAITING_MEMBER: 'Réponse de Haven', CLOSED: 'Close' };
const moment = (value: string) => new Date(value).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Votre demande est indisponible.');
  return data;
};

export function SupportRequests() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('demande');
  const [list, setList] = useState<Summary[] | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<PendingAttachment[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setError('');
    try {
      if (openId) setThread(await call(`/api/support/cases/${encodeURIComponent(openId)}`));
      else setList((await call('/api/support/cases')).cases);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Vos demandes sont indisponibles.'); }
  }, [openId]);
  useEffect(() => { setThread(null); void load(); }, [load]);

  const send = async () => {
    if (!openId || busy || draft.trim().length < 2) return;
    setBusy(true);
    try { setThread(await call(`/api/support/cases/${encodeURIComponent(openId)}/reply`, { text: draft, attachments: files })); setDraft(''); setFiles([]); toast.success('Message envoyé à Haven.'); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Envoi impossible.'); }
    finally { setBusy(false); }
  };

  return <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
    {openId && <button type="button" onClick={() => setParams({})} className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-haven-stone hover:text-haven-ink"><ArrowLeft size={16} />Toutes mes demandes</button>}
    <h1 className="font-heading text-3xl text-haven-ink">{thread ? thread.title : 'Mes demandes à Haven'}</h1>
    {thread && <p className="mt-1 text-sm text-haven-stone">Demande {thread.number}</p>}
    {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    {!error && !openId && !list && <Loader2 className="mt-8 animate-spin text-haven-stone" aria-label="Chargement" />}
    {!openId && list && (list.length ? <ul className="mt-6 divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white">{list.map(item => <li key={item.id}>
      <button type="button" onClick={() => setParams({ demande: item.id })} className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-gray-50">
        <span><span className="block font-semibold text-haven-ink">{item.title}</span><span className="block text-xs text-haven-stone">{item.number} · {moment(item.lastActivityAt)}</span></span>
        <span className="shrink-0 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-haven-ink">{STATUS[item.status] || item.status}</span>
      </button>
    </li>)}</ul> : <p className="mt-6 text-sm text-haven-stone">Vous n’avez pas de demande en cours. Pour signaler un problème pendant un séjour, passez par <Link to="/dashboard" className="font-semibold underline">votre espace</Link>.</p>)}
    {openId && !thread && !error && <Loader2 className="mt-8 animate-spin text-haven-stone" aria-label="Chargement" />}
    {thread && <>
      <ol className="mt-6 space-y-3">{thread.messages.map(item => <li key={item.id} className={`rounded-2xl p-4 text-sm ${item.from === 'HAVEN' ? 'mr-8 bg-haven-navy/5' : 'ml-8 bg-blue-50'}`}>
        <p className="text-xs text-haven-stone">{item.from === 'HAVEN' ? 'Équipe Haven' : 'Vous'} · {moment(item.at)}</p>
        <p className="mt-1 whitespace-pre-line text-haven-ink">{item.text}</p>
        <AttachmentLinks items={item.attachments} path={id => `/api/support/attachments/${id}`} />
      </li>)}
      {!thread.messages.length && <li className="text-sm text-haven-stone">Haven n’a pas encore répondu à cette demande.</li>}</ol>
      {thread.closed ? <p className="mt-6 rounded-xl bg-gray-50 p-4 text-sm text-haven-stone">Cette demande est close.</p> : <div className="mt-6 space-y-3 rounded-2xl border border-gray-100 bg-white p-4">
        <label className="block text-sm font-semibold text-haven-ink">Votre réponse
          <textarea value={draft} onChange={event => setDraft(event.target.value)} rows={4} maxLength={5000} className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal" />
        </label>
        <AttachmentPicker value={files} onChange={setFiles} disabled={busy} />
        <button type="button" disabled={busy || draft.trim().length < 2} onClick={() => void send()} className="flex min-h-11 items-center gap-2 rounded-xl bg-haven-navy px-4 font-bold text-white disabled:opacity-40">{busy && <Loader2 size={16} className="animate-spin" />}Envoyer</button>
      </div>}
    </>}
  </main>;
}
