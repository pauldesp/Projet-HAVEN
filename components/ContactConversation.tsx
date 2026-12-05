import { useCallback, useEffect, useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import type { ContactRequest } from '../types';
import { authenticatedFetch } from '../services/serverApi';
import type { SupportEvent } from '../services/supportServer';

/**
 * A contact request shown as a conversation: the visitor's message on the left, Haven's answers on the right,
 * and a reply box. Answers go out by e-mail and are kept in the support file of the request (same history).
 */
const moment = (value: string) => new Date(value).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Action impossible.'), { status: response.status });
  return data;
};

export function ContactConversation({ request, canReply }: { request: ContactRequest; canReply: boolean }) {
  const caseId = `CONTACT_${request.id}`;
  const [messages, setMessages] = useState<SupportEvent[] | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setMessages(((await call(`/api/admin/support/${caseId}`)).timeline as SupportEvent[]).filter(item => item.kind === 'MESSAGE_OUT' || item.kind === 'MESSAGE_IN')); }
    catch (cause) {
      // The support file of a new request is created on the next refresh of the support list.
      if ((cause as { status?: number }).status === 404 && request.status !== 'RESOLVED') {
        try { await call('/api/admin/support'); setMessages(((await call(`/api/admin/support/${caseId}`)).timeline as SupportEvent[]).filter(item => item.kind === 'MESSAGE_OUT' || item.kind === 'MESSAGE_IN')); return; } catch { /* below */ }
      }
      setMessages([]);
    }
  }, [caseId, request.status]);
  useEffect(() => { void load(); }, [load]);
  const send = async () => {
    if (draft.trim().length < 2 || busy) return;
    setBusy(true);
    try {
      const result = await call(`/api/admin/support/${caseId}/reply`, { text: draft.trim(), attachments: [] });
      setMessages((result.timeline as SupportEvent[]).filter(item => item.kind === 'MESSAGE_OUT' || item.kind === 'MESSAGE_IN'));
      setDraft(''); toast.success(`Réponse envoyée à ${request.email}.`);
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Envoi impossible.'); }
    finally { setBusy(false); }
  };
  const initials = (request.name || '?').trim().split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase();

  return <div className="space-y-3">
    <div className="flex items-end gap-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-200 text-xs font-bold text-haven-ink" aria-hidden="true">{initials}</span>
      <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-gray-100 px-4 py-3">
        <p className="whitespace-pre-wrap text-sm text-haven-ink">{request.message}</p>
        <p className="mt-1 text-[11px] text-gray-500">{request.name} · {moment(request.timestamp)}</p>
      </div>
    </div>
    {messages === null && <Loader2 size={14} className="animate-spin text-gray-400" />}
    {messages?.map(item => item.kind === 'MESSAGE_OUT'
      ? <div key={item.id} className="flex justify-end"><div className="max-w-[85%] rounded-2xl rounded-br-md bg-haven-navy px-4 py-3 text-white">
          <p className="whitespace-pre-wrap text-sm">{item.text}</p>
          <p className="mt-1 text-right text-[11px] text-white/70">{item.authorName} · {moment(item.at)} · envoyé par e-mail</p>
        </div></div>
      : <div key={item.id} className="flex items-end gap-2"><span className="h-8 w-8 shrink-0" /><div className="max-w-[85%] rounded-2xl rounded-bl-md bg-gray-100 px-4 py-3">
          <p className="whitespace-pre-wrap text-sm text-haven-ink">{item.text}</p>
          <p className="mt-1 text-[11px] text-gray-500">{item.authorName} · {moment(item.at)}</p>
        </div></div>)}
    {canReply && request.status !== 'RESOLVED' && messages !== null && <div className="flex items-end gap-2 pt-1">
      <label className="flex-1"><span className="sr-only">Répondre à {request.name}</span>
        <textarea value={draft} onChange={event => setDraft(event.target.value)} rows={2} maxLength={5000} placeholder={`Répondre à ${request.name} (envoyé à ${request.email})`} className="w-full resize-y rounded-2xl border border-gray-200 px-4 py-3 text-sm" />
      </label>
      <button type="button" aria-label="Envoyer la réponse" disabled={busy || draft.trim().length < 2} onClick={() => void send()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-haven-navy text-white disabled:opacity-40">{busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}</button>
    </div>}
  </div>;
}
