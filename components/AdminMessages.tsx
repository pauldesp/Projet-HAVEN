import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowLeft, MailOpen, Trash2, Loader2, MessageSquare, PenSquare, Search, Send, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { db } from '../firebase';
import { authenticatedFetch } from '../services/serverApi';
import type { User } from '../types';
import { askConfirm } from './HavenDialogs';

/**
 * Haven's conversations with members, in the site's messaging: one thread per member, whatever the subject (a
 * question, a reminder, a follow-up). The member reads and answers from « Messages » in their space. Support files
 * (reports, contacts, alerts) are handled in Support; this is only for talking with people.
 */
type ThreadMessage = { id: string; memberId: string; senderId: string; receiverId: string; content: string; timestamp: string; isRead: boolean; authorName?: string; authorId?: string };

const fetchJson = async (path: string, method: string) => {
  const response = await authenticatedFetch(path, { method });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, { method: 'POST', body: JSON.stringify(body ?? {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?';
const shortTime = (value: string) => { const date = new Date(value); return date.toDateString() === new Date().toDateString() ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }); };
const dayLabel = (value: string) => { const date = new Date(value); const today = new Date(); const yesterday = new Date(Date.now() - 86_400_000); return date.toDateString() === today.toDateString() ? 'Aujourd’hui' : date.toDateString() === yesterday.toDateString() ? 'Hier' : date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); };

/** Every Haven thread message, live (administrators may read them all). */
export function useHavenThreads() {
  const [messages, setMessages] = useState<ThreadMessage[] | null>(null);
  useEffect(() => onSnapshot(query(collection(db, 'messages'), where('thread', '==', 'HAVEN')), snapshot => setMessages(snapshot.docs.map(doc => doc.data() as ThreadMessage)), () => setMessages([])), []);
  return messages;
}
/** Messages from members not yet read by the team (badge of the menu). */
export const unreadForHaven = (messages: ThreadMessage[] | null) => (messages || []).filter(message => message.receiverId === 'HAVEN' && !message.isRead).length;

export function AdminMessages({ users, messages, canWrite, onOpenMember }: { users: User[]; messages: ThreadMessage[] | null; canWrite: boolean; onOpenMember: (id: string) => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [composing, setComposing] = useState(false);
  const nameOf = (id: string) => { const user = users.find(item => item.id === id); return user ? `${user.firstName} ${user.lastName}`.trim() : 'Membre'; };
  const threads = useMemo(() => {
    const groups = new Map<string, ThreadMessage[]>();
    for (const message of messages || []) groups.set(message.memberId, [...(groups.get(message.memberId) || []), message]);
    return [...groups.entries()].map(([memberId, list]) => {
      const sorted = list.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      return { memberId, last: sorted[sorted.length - 1], unread: sorted.filter(message => message.receiverId === 'HAVEN' && !message.isRead).length, list: sorted };
    }).sort((a, b) => b.last.timestamp.localeCompare(a.last.timestamp));
  }, [messages]);
  const words = search.trim().toLocaleLowerCase('fr');
  const unreadThreads = threads.filter(thread => thread.unread > 0).length;
  // The open conversation stays in the list even once read, so it does not vanish under the cursor.
  const shown = threads.filter(thread => !onlyUnread || thread.unread > 0 || thread.memberId === openId).filter(thread => !words || `${nameOf(thread.memberId)} ${thread.last.content}`.toLocaleLowerCase('fr').includes(words));
  const open = openId ? { memberId: openId, list: threads.find(thread => thread.memberId === openId)?.list || [] } : null;
  if (!messages) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" />Chargement des messages…</p>;

  return <section className="flex h-[calc(100dvh-13rem)] min-h-[32rem] overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm lg:h-[calc(100dvh-10rem)]">
    <aside className={`flex w-full flex-col border-r border-gray-100 md:w-[22rem] md:shrink-0 ${openId ? 'hidden md:flex' : 'flex'}`}>
      <div className="space-y-2 border-b border-gray-100 p-3">
        <label className="relative block"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" /><span className="sr-only">Rechercher</span>
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Rechercher une conversation" className="h-10 w-full rounded-xl border border-gray-200 bg-gray-50 pl-9 pr-3 text-sm" /></label>
        <div className="flex gap-1.5" role="group" aria-label="Filtrer les conversations">
          {([[false, 'Toutes'], [true, `Non lues${unreadThreads ? ` (${unreadThreads})` : ''}`]] as const).map(([value, label]) => <button key={label} type="button" aria-pressed={onlyUnread === value} onClick={() => setOnlyUnread(value)}
            className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${onlyUnread === value ? 'border-haven-navy bg-haven-navy text-white' : 'border-gray-200 bg-white text-haven-ink hover:bg-gray-50'}`}>{label}</button>)}
        </div>
        {canWrite && <button type="button" onClick={() => setComposing(true)} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-haven-navy text-sm font-semibold text-white"><PenSquare size={15} />Nouveau message</button>}
      </div>
      <ul className="flex-1 overflow-y-auto">
        {shown.map(thread => <li key={thread.memberId}>
          <button type="button" onClick={() => setOpenId(thread.memberId)} className={`flex w-full gap-3 border-b border-gray-50 px-3 py-3 text-left ${openId === thread.memberId ? 'bg-haven-navy/5' : 'hover:bg-gray-50'}`}>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-haven-navy text-sm font-bold text-white">{initials(nameOf(thread.memberId))}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2"><span className={`truncate text-sm ${thread.unread ? 'font-bold' : 'font-semibold'} text-haven-ink`}>{nameOf(thread.memberId)}</span><span className="shrink-0 text-[11px] text-gray-400">{shortTime(thread.last.timestamp)}</span></span>
              <span className="mt-0.5 flex items-center gap-2"><span className={`min-w-0 flex-1 truncate text-xs ${thread.unread ? 'font-semibold text-haven-ink' : 'text-gray-500'}`}>{thread.last.senderId === 'HAVEN' ? 'Vous : ' : ''}{thread.last.content}</span>
                {thread.unread > 0 && <span className="shrink-0 rounded-full bg-haven-red px-1.5 text-[10px] font-bold leading-4 text-white">{thread.unread}</span>}</span>
            </span>
          </button>
        </li>)}
        {!shown.length && <li className="p-8 text-center text-sm text-gray-500">{onlyUnread && !words ? 'Aucune conversation non lue : tout est traité.' : threads.length ? 'Aucune conversation ne correspond.' : 'Aucune conversation pour l’instant. « Nouveau message » pour écrire à un membre.'}</li>}
      </ul>
    </aside>
    <div className={`min-w-0 flex-1 ${openId ? 'flex' : 'hidden md:flex'}`}>
      {open ? <Thread key={open.memberId} users={users} memberId={open.memberId} name={nameOf(open.memberId)} list={open.list} canWrite={canWrite} onBack={() => setOpenId(null)} onOpenMember={onOpenMember} />
        : <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-gray-400"><MessageSquare size={40} strokeWidth={1.5} /><p className="text-sm">Choisissez une conversation, ou écrivez à un membre.</p></div>}
    </div>
    {composing && <MemberPicker users={users} onClose={() => setComposing(false)} onPick={id => { setComposing(false); setOpenId(id); }} />}
  </section>;
}

function Thread({ users, memberId, name, list, canWrite, onBack, onOpenMember }: { users: User[]; memberId: string; name: string; list: ThreadMessage[]; canWrite: boolean; onBack: () => void; onOpenMember: (id: string) => void }) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const unread = list.some(message => message.receiverId === 'HAVEN' && !message.isRead);
  const [keptUnread, setKeptUnread] = useState(false);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [list.length]);
  useEffect(() => { if (unread && !keptUnread) void call(`/api/admin/members/${encodeURIComponent(memberId)}/chat/read`).catch(() => undefined); }, [unread, memberId, keptUnread]);
  const withdraw = async (message: ThreadMessage) => {
    const ok = await askConfirm({ title: 'Retirer ce message ?', confirmLabel: 'Retirer', danger: true, consequences: [
      `Il disparaît de la conversation, chez vous et chez ${name}.`,
      message.isRead ? `${name} l’a déjà lu : il a pu en prendre connaissance.` : `${name} ne l’a pas encore lu.`,
      'Le retrait est inscrit au journal administratif avec un extrait du message.'] });
    if (!ok) return;
    try { await fetchJson(`/api/admin/members/${encodeURIComponent(memberId)}/chat/${encodeURIComponent(message.id)}`, 'DELETE'); toast.success('Message retiré.'); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Retrait impossible.'); }
  };
  const markUnread = async () => {
    setKeptUnread(true);
    try { await call(`/api/admin/members/${encodeURIComponent(memberId)}/chat/unread`); toast.success('Conversation remise en non lu.'); onBack(); }
    catch (cause) { setKeptUnread(false); toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
  };
  const send = async () => {
    if (!draft.trim() || sending) return;
    setSending(true);
    try { await call(`/api/admin/members/${encodeURIComponent(memberId)}/chat`, { content: draft }); setDraft(''); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Message non envoyé.'); }
    finally { setSending(false); }
  };
  const days = [...new Set(list.map(message => dayLabel(message.timestamp)))];
  return <div className="flex min-w-0 flex-1 flex-col">
    <header className="flex items-center gap-3 border-b border-gray-100 px-3 py-2.5 sm:px-4">
      <button type="button" onClick={onBack} aria-label="Retour" className="rounded-full p-2 text-gray-500 hover:bg-gray-100 md:hidden"><ArrowLeft size={18} /></button>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-haven-navy text-sm font-bold text-white">{initials(name)}</span>
      <p className="min-w-0 flex-1 truncate font-bold text-haven-ink">{name}</p>
      {list.some(message => message.receiverId === 'HAVEN') && <button type="button" onClick={() => void markUnread()} title="Marquer non lu" className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink"><MailOpen size={14} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Marquer non lu</span></button>}
      <button type="button" onClick={() => onOpenMember(memberId)} title="Fiche du membre" className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink"><UserRound size={14} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Fiche</span></button>
    </header>
    <div className="flex-1 space-y-2 overflow-y-auto bg-gray-50/60 px-3 py-4 sm:px-6">
      {!list.length && <p className="py-10 text-center text-sm text-gray-400">Écrivez le premier message à {name}.</p>}
      {days.map(day => <div key={day} className="mx-auto max-w-2xl space-y-2">
        <p className="py-1 text-center text-[11px] font-semibold uppercase tracking-wider text-gray-400 first-letter:uppercase">{day}</p>
        {list.filter(message => dayLabel(message.timestamp) === day).map(message => {
          const fromHaven = message.senderId === 'HAVEN';
          const time = new Date(message.timestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
          return <div key={message.id} className={`flex ${fromHaven ? 'justify-end' : 'justify-start'}`}>
            <div className={`group relative max-w-[85%] rounded-2xl px-4 py-2.5 shadow-sm ${fromHaven ? 'rounded-br-md bg-haven-navy text-white' : 'rounded-bl-md bg-white text-haven-ink'}`}>
              {fromHaven && canWrite && <button type="button" onClick={() => void withdraw(message)} aria-label="Retirer ce message" title="Retirer ce message" className="absolute -left-9 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-gray-300 hover:bg-gray-100 hover:text-haven-red sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"><Trash2 size={15} /></button>}
              <p className="whitespace-pre-line text-sm">{message.content}</p>
              <p className={`mt-1 text-right text-[10px] ${fromHaven ? 'text-white/60' : 'text-gray-400'}`}>{fromHaven ? `${(author => author?.firstName || message.authorName || 'Haven')(users.find(user => user.id === message.authorId))} · Équipe Haven · ` : ''}{time}{fromHaven && message.isRead ? ' · lu' : ''}</p>
            </div>
          </div>;
        })}
      </div>)}
      <div ref={bottom} />
    </div>
    {canWrite && <footer className="border-t border-gray-100 bg-white p-3">
      <div className="mx-auto flex max-w-2xl items-end gap-2 rounded-2xl border border-gray-200 p-2">
        <textarea value={draft} onChange={event => setDraft(event.target.value)} rows={Math.min(6, Math.max(1, draft.split('\n').length))} maxLength={4999}
          placeholder={`Écrire à ${name}…`} className="max-h-40 min-h-[2.5rem] flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none" />
        <button type="button" disabled={!draft.trim() || sending} onClick={() => void send()} aria-label="Envoyer" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-haven-navy text-white disabled:opacity-30">{sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}</button>
      </div>
      <p className="mx-auto mt-1 max-w-2xl text-[11px] text-gray-400">{name} le lit dans « Messages », dans son espace.</p>
    </footer>}
  </div>;
}

/** Choose any member (search by name or e-mail) to open or start their conversation. */
function MemberPicker({ users, onClose, onPick }: { users: User[]; onClose: () => void; onPick: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const words = query.trim().toLocaleLowerCase('fr');
  const list = users.filter(user => user.role !== 'ADMIN' && (!words || `${user.firstName} ${user.lastName} ${user.email}`.toLocaleLowerCase('fr').includes(words)))
    .sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, 'fr'));
  return createPortal(<div className="fixed inset-0 z-[140] flex items-end justify-center bg-haven-navy/50 sm:items-center sm:p-4" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-label="Nouveau message" onClick={event => event.stopPropagation()} className="haven-dialog-panel flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-3xl bg-white p-5 sm:rounded-3xl">
      <div className="mb-3 flex items-center justify-between"><h3 className="text-lg font-bold text-haven-ink">Écrire à…</h3><button type="button" aria-label="Fermer" onClick={onClose} className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100"><X size={18} /></button></div>
      <input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Nom ou e-mail du membre" className="h-11 w-full rounded-xl border border-gray-200 px-3" />
      <p className="mt-2 text-xs text-gray-500">{list.length} membre{list.length > 1 ? 's' : ''}</p>
      <ul className="mt-1 flex-1 divide-y divide-gray-100 overflow-y-auto">
        {list.map(user => <li key={user.id}><button type="button" onClick={() => onPick(user.id)} className="flex w-full items-center gap-3 px-1 py-2.5 text-left hover:bg-gray-50">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-haven-navy text-xs font-bold text-white">{initials(`${user.firstName} ${user.lastName}`)}</span>
          <span className="min-w-0"><span className="block truncate text-sm font-semibold text-haven-ink">{user.firstName} {user.lastName}</span><span className="block truncate text-xs text-gray-500">{user.email}</span></span>
        </button></li>)}
      </ul>
    </section>
  </div>, document.body);
}
