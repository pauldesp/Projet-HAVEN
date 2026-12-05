import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { authenticatedFetch } from '../services/serverApi';
import { sanitizeHtml } from '../services/sanitizeHtml';

/**
 * Lot 7: when Haven publishes a new version of its conditions, members see it once. An important change must be
 * accepted before booking or publishing (the server refuses a booking otherwise); a minor one is only shown.
 */
type Pending = { documentId: string; version: string; title: string; summary: string; important: boolean; key: string };
const SEEN_KEY = 'haven-legal-seen';

export function LegalUpdateGate() {
  const { currentUser } = useAuth();
  const [pending, setPending] = useState<{ required: Pending[]; information: Pending[] } | null>(null);
  const [reading, setReading] = useState<{ title: string; content: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const isMember = Boolean(currentUser && currentUser.role !== 'ADMIN');

  useEffect(() => {
    if (!isMember) return;
    let active = true;
    void authenticatedFetch('/api/legal/pending').then(async response => { if (response.ok && active) setPending(await response.json()); }).catch(() => undefined);
    return () => { active = false; };
  }, [isMember, currentUser?.id]);

  const seen = (() => { try { return JSON.parse(sessionStorage.getItem(SEEN_KEY) || '[]') as string[]; } catch { return []; } })();
  const information = (pending?.information || []).filter(item => !seen.includes(item.key));
  const items = [...(pending?.required || []), ...information];
  if (!isMember || !items.length) return null;

  const accept = async () => {
    setBusy(true);
    try {
      let next = pending;
      for (const item of items) {
        const response = await authenticatedFetch('/api/legal/accept', { method: 'POST', body: JSON.stringify({ documentId: item.documentId, version: item.version }) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Acceptation non enregistrée.');
        next = data;
      }
      try { sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen, ...items.map(item => item.key)])); } catch { /* private mode */ }
      setPending(next);
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Acceptation non enregistrée.'); }
    finally { setBusy(false); }
  };
  const read = async (item: Pending) => {
    try {
      const response = await authenticatedFetch(`/api/legal/versions/${encodeURIComponent(item.key)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setReading({ title: data.title, content: data.content });
    } catch { toast.error('Document indisponible.'); }
  };
  const required = (pending?.required || []).length > 0;

  return <div className="fixed inset-0 z-[150] flex items-center justify-center bg-haven-navy/60 p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="legal-update-title" className="haven-dialog-panel max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl bg-white p-6">
      {reading ? <>
        <h2 id="legal-update-title" className="text-xl font-bold text-haven-ink">{reading.title}</h2>
        <div className="legal-content prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: sanitizeHtml(reading.content) }} />
        <button type="button" onClick={() => setReading(null)} className="min-h-11 rounded-xl border border-gray-200 px-4 font-semibold text-haven-ink">Retour</button>
      </> : <>
        <h2 id="legal-update-title" className="text-xl font-bold text-haven-ink">{required ? 'Nos conditions ont changé' : 'Mise à jour de nos conditions'}</h2>
        <ul className="space-y-3">{items.map(item => <li key={item.key} className="rounded-2xl border border-gray-100 p-4 text-sm">
          <p className="font-semibold text-haven-ink">{item.title}</p>
          {item.summary && <p className="mt-1 whitespace-pre-line text-gray-600">{item.summary}</p>}
          <button type="button" onClick={() => void read(item)} className="mt-2 text-sm font-semibold underline">Lire la nouvelle version</button>
        </li>)}</ul>
        {required && <p className="text-xs text-gray-500">Vos séjours restent consultables ; l’acceptation est nécessaire pour réserver ou publier une annonce.</p>}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          {required && <button type="button" onClick={() => setPending(current => current ? { ...current, required: [], information: [] } : current)} className="min-h-11 rounded-xl px-4 font-semibold text-gray-600 hover:bg-gray-100">Plus tard</button>}
          <button type="button" disabled={busy} onClick={() => void accept()} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-haven-navy px-5 font-bold text-white disabled:opacity-50">{busy && <Loader2 size={16} className="animate-spin" />}{required ? 'J’accepte' : 'J’ai compris'}</button>
        </div>
      </>}
    </section>
  </div>;
}
