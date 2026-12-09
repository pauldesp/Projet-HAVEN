import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CheckCheck, ChevronRight, Loader2 } from 'lucide-react';
import { authenticatedFetch } from '../services/serverApi';
import type { InboxNotification, InboxSection, InboxTask, Priority } from '../services/adminInbox';

/**
 * Lot 2: what needs doing (tasks, until the file is dealt with) and what happened (notifications, seen once).
 * Both come from /api/admin/inbox, already filtered by the administrator's role, and refresh every two minutes.
 */
export type AdminInboxState = { tasks: InboxTask[]; notifications: InboxNotification[]; loading: boolean; error: string; reload: () => void; acknowledge: (ids: string[]) => void };

export function useAdminInbox(): AdminInboxState {
  const [data, setData] = useState<{ tasks: InboxTask[]; notifications: InboxNotification[] }>({ tasks: [], notifications: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      const response = await authenticatedFetch('/api/admin/inbox');
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Tâches indisponibles.');
      setData({ tasks: body.tasks || [], notifications: body.notifications || [] }); setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Tâches indisponibles.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, 120_000);
    // As soon as the support queue changes (a file taken, concluded or filed), the overview follows.
    const refresh = () => void reload();
    window.addEventListener('haven-support-to-take', refresh);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('haven-support-to-take', refresh); window.removeEventListener('focus', refresh); };
  }, [reload]);
  const acknowledge = useCallback((ids: string[]) => {
    if (!ids.length) return;
    const at = new Date().toISOString();
    setData(current => ({ ...current, notifications: current.notifications.map(item => ids.includes(item.id) && !item.acknowledged ? { ...item, acknowledged: { by: 'vous', at } } : item) }));
    void authenticatedFetch('/api/admin/inbox/acknowledge', { method: 'POST', body: JSON.stringify({ ids }) }).catch(() => undefined);
  }, []);
  return { ...data, loading, error, reload: () => void reload(), acknowledge };
}

const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const PRIORITY: Record<Priority, { label: string; tone: string } | null> = {
  URGENT: { label: 'Urgent', tone: 'bg-haven-red text-white' },
  HIGH: { label: 'Prioritaire', tone: 'bg-amber-100 text-amber-800' },
  NORMAL: null,
};

function dueText(dueAt: string | undefined, now: number) {
  if (!dueAt) return '';
  return Date.parse(dueAt) < now ? `En retard depuis le ${dayLabel(dueAt)}` : `Avant le ${dayLabel(dueAt)}`;
}

/** "À traiter maintenant", at the top of the overview: most urgent first, each line opens its section. */
export function AdminTaskList({ inbox, onOpen }: { inbox: AdminInboxState; onOpen: (section: InboxSection, targetId?: string) => void }) {
  const [all, setAll] = useState(false);
  const now = Date.now();
  const shown = all ? inbox.tasks : inbox.tasks.slice(0, 6);
  return <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-card sm:p-8" aria-labelledby="admin-tasks-title">
    <div className="flex items-center justify-between gap-3">
      <h3 id="admin-tasks-title" className="font-semibold text-haven-ink">À traiter maintenant{inbox.tasks.length ? ` · ${inbox.tasks.length}` : ''}</h3>
      {inbox.loading && <Loader2 size={16} className="animate-spin text-haven-stone" aria-label="Chargement" />}
    </div>
    {inbox.error ? <p className="mt-3 text-sm text-red-600">{inbox.error}</p>
      : !inbox.loading && !inbox.tasks.length ? <p className="mt-3 text-sm text-haven-stone">Rien à traiter pour le moment.</p>
      : <ul className="mt-3 divide-y divide-gray-100">
        {shown.map(task => {
          const priority = PRIORITY[task.priority];
          const due = dueText(task.dueAt, now);
          return <li key={task.id}>
            <button type="button" onClick={() => onOpen(task.section, task.targetId)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-haven-sand/40">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 text-xs text-haven-stone">
                  {priority && <span className={`rounded-full px-2 py-0.5 font-bold ${priority.tone}`}>{priority.label}</span>}
                  <span className="font-semibold uppercase tracking-wide">{task.nature}</span>
                  {due && <span className={due.startsWith('En retard') ? 'font-semibold text-haven-red' : ''}>{due}</span>}
                </span>
                <span className="mt-1 block text-sm font-semibold text-haven-ink">{task.title}</span>
                {task.detail && <span className="block truncate text-xs text-haven-stone">{task.detail}</span>}
              </span>
              <ChevronRight size={16} className="shrink-0 text-haven-stone" aria-hidden="true" />
            </button>
          </li>;
        })}
      </ul>}
    {inbox.tasks.length > 6 && <button type="button" onClick={() => setAll(value => !value)} className="mt-2 text-sm font-semibold text-haven-stone hover:text-haven-ink">{all ? 'Afficher moins' : `Afficher les ${inbox.tasks.length} tâches`}</button>}
  </section>;
}

/** Bell with the number of notifications nobody has seen yet; the panel lists the last 14 days. */
export function AdminNotificationsButton({ inbox, onOpen, tone = 'light' }: { inbox: AdminInboxState; onOpen: (section: InboxSection, targetId?: string) => void; tone?: 'light' | 'dark' }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // The panel is drawn over the page (portal), not inside the side menu which scrolls and would cut it.
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!open || !box.current) return;
    const update = () => { const rect = box.current!.getBoundingClientRect(); const width = Math.min(352, window.innerWidth - 32); setPlace({ top: rect.bottom + 8, left: Math.max(16, Math.min(rect.left, window.innerWidth - width - 16)) }); };
    update();
    window.addEventListener('resize', update); window.addEventListener('scroll', update, true);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [open]);
  const unseen = inbox.notifications.filter(item => !item.acknowledged);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node) && !panel.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  return <div ref={box} className="relative">
    <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-haspopup="dialog"
      aria-label={unseen.length ? `Notifications, ${unseen.length} non vue${unseen.length > 1 ? 's' : ''}` : 'Notifications'}
      className={`relative flex h-11 w-11 items-center justify-center rounded-xl ${tone === 'dark' ? 'text-white hover:bg-white/10' : 'text-haven-ink hover:bg-gray-100'}`}>
      <Bell size={18} aria-hidden="true" />
      {unseen.length > 0 && <span className="absolute right-1 top-1 min-w-[18px] rounded-full bg-haven-red px-1 text-center text-[10px] font-bold leading-[18px] text-white">{unseen.length > 99 ? '99+' : unseen.length}</span>}
    </button>
    {open && place && createPortal(<div ref={panel} role="dialog" aria-label="Notifications" style={{ top: place.top, left: place.left }} className="fixed z-[200] w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-gray-100 bg-white text-left shadow-xl">
      <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
        <p className="font-semibold text-haven-ink">Notifications</p>
        {unseen.length > 0 && <button type="button" onClick={() => inbox.acknowledge(unseen.map(item => item.id))} className="inline-flex items-center gap-1 text-xs font-semibold text-haven-stone hover:text-haven-ink"><CheckCheck size={14} aria-hidden="true" />Tout marquer comme vu</button>}
      </div>
      <ul className="max-h-[60vh] divide-y divide-gray-100 overflow-y-auto">
        {inbox.notifications.map(item => <li key={item.id}>
          <button type="button" onClick={() => { inbox.acknowledge([item.id]); setOpen(false); onOpen(item.section, item.targetId); }} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-haven-sand/40">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.acknowledged ? 'bg-transparent' : 'bg-haven-red'}`} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className={`block text-sm ${item.acknowledged ? 'text-haven-stone' : 'font-semibold text-haven-ink'}`}>{item.title}</span>
              <span className="block text-xs text-haven-stone">{item.nature} · {dayLabel(item.at)}{item.acknowledged ? ` · vu par ${item.acknowledged.by} le ${dayLabel(item.acknowledged.at)}` : ''}</span>
            </span>
          </button>
        </li>)}
        {!inbox.notifications.length && <li className="px-4 py-6 text-center text-sm text-haven-stone">Aucune notification ces 14 derniers jours.</li>}
      </ul>
    </div>, document.body)}
  </div>;
}
