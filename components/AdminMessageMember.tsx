import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, MessageSquare, X } from 'lucide-react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';

/**
 * « Écrire » next to a member in any back-office file: the message goes to the member's conversation with Haven in
 * « Messages » (back-office section Messages), where the exchange continues, whatever the subject.
 */
export function AdminMessageMember({ memberId, memberName, subject = '', bookingId, compact = false, label = 'Écrire', buttonClassName, initialText = '', onSent }: {
  memberId: string; memberName: string; subject?: string; bookingId?: string; compact?: boolean;
  /** Optional trigger wording and style (e.g. a main action in a support file), a first draft, and a callback once sent. */
  label?: string; buttonClassName?: string; initialText?: string; onSent?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(subject);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    if (text.trim().length < 2 || sending) return;
    setSending(true);
    try {
      // The subject (if any) opens the message; the conversation itself has no subject line.
      const content = title.trim() ? `${title.trim()}\n\n${text.trim()}` : text.trim();
      const response = await authenticatedFetch(`/api/admin/members/${encodeURIComponent(memberId)}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content, bookingId }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Message non envoyé.');
      toast.success(`Message envoyé à ${memberName}. La conversation se poursuit dans Messages.`);
      setOpen(false); setText(''); onSent?.();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Message non envoyé.'); }
    finally { setSending(false); }
  };
  return <>
    <button type="button" onClick={event => { event.stopPropagation(); setTitle(subject); if (!text) setText(initialText); setOpen(true); }}
      className={buttonClassName || (compact ? 'inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-semibold text-haven-ink hover:bg-gray-50' : 'inline-flex items-center gap-1.5 min-h-10 rounded-xl bg-haven-navy px-4 text-sm font-semibold text-white hover:bg-haven-navy/90')}>
      <MessageSquare size={compact ? 12 : 15} aria-hidden="true" />{label}
    </button>
    {open && createPortal(<div className="fixed inset-0 z-[140] flex items-center justify-center bg-haven-navy/50 p-4" onClick={() => !sending && setOpen(false)}>
      <section role="dialog" aria-modal="true" aria-labelledby="message-member-title" onClick={event => event.stopPropagation()} className="haven-dialog-panel w-full max-w-lg space-y-4 rounded-3xl bg-white p-6 text-haven-ink">
        <div className="flex items-start justify-between gap-3">
          <div><h3 id="message-member-title" className="text-lg font-bold">Écrire à {memberName}</h3><p className="text-sm text-gray-500">Le message arrive dans ses « Messages » ; il peut vous répondre, et la conversation se retrouve dans la section Messages du back-office.</p></div>
          <button type="button" aria-label="Fermer" onClick={() => setOpen(false)} disabled={sending} className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100"><X size={18} /></button>
        </div>
        <label className="block text-sm font-semibold">Objet (facultatif)
          <input value={title} onChange={event => setTitle(event.target.value)} maxLength={120} placeholder="Objet (facultatif)" className="mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 font-normal" />
        </label>
        <label className="block text-sm font-semibold">Message
          <textarea value={text} onChange={event => setText(event.target.value)} rows={6} maxLength={4000} autoFocus className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal" placeholder="Bonjour…" />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setOpen(false)} disabled={sending} className="min-h-11 rounded-xl px-4 font-semibold text-gray-600 hover:bg-gray-100">Annuler</button>
          <button type="button" onClick={() => void send()} disabled={sending || text.trim().length < 2} className="flex min-h-11 items-center gap-2 rounded-xl bg-haven-navy px-4 font-bold text-white disabled:opacity-40">{sending && <Loader2 size={16} className="animate-spin" />}Envoyer</button>
        </div>
      </section>
    </div>, document.body)}
  </>;
}
