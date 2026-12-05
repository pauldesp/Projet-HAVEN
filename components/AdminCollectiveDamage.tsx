import { useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type { Listing } from '../types';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import { prepareImageForStorage } from '../services/images';
import { localDateKey } from '../services/stay';
import { askConfirm } from './HavenDialogs';

/**
 * Lot 6 (rule decided by Paul on 5 December 2026): damage in the common areas without an identified person is
 * shared equally among the tenants present that day, on their deposit (300 € at most each). Simulated first; each
 * share then follows the usual deposit steps (tenant's answer, decision in Cautions).
 */
type Line = { bookingId: string; roomName: string; tenantName: string; shareCents: number; chargeable: boolean; why?: string };
const post = async (path: string, body: unknown) => {
  const response = await authenticatedFetch(path, { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};

export function AdminCollectiveDamage({ listings, onDone }: { listings: Listing[]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ listingId: '', date: localDateKey(new Date()), amount: '', description: '' });
  const [photos, setPhotos] = useState<string[]>([]);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const homes = useMemo(() => listings.filter(item => item.status === 'APPROVED' || String(item.status) === 'ARCHIVED').sort((a, b) => a.title.localeCompare(b.title, 'fr')), [listings]);
  const amountCents = Math.round(Number(form.amount.replace(',', '.')) * 100);
  const set = (patch: Partial<typeof form>) => { setForm(current => ({ ...current, ...patch })); setLines(null); };
  const simulate = async () => {
    setBusy(true);
    try { setLines((await post('/api/admin/collective-damage/simulate', { listingId: form.listingId, date: form.date, amountCents })).lines); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Simulation impossible.'); }
    finally { setBusy(false); }
  };
  const confirm = async () => {
    const chargeable = (lines || []).filter(line => line.chargeable);
    if (!await askConfirm({ title: `Déclarer ${chargeable.length} part${chargeable.length > 1 ? 's' : ''} ?`, confirmLabel: 'Déclarer', consequences: [
      `${chargeable.map(line => `${line.tenantName} : ${formatEuros(line.shareCents / 100)}`).join(' ; ')}.`,
      'Chaque locataire reçoit un e-mail et peut répondre ; rien n’est prélevé avant votre décision dans la liste ci-dessous.',
      'Les parts qui ne peuvent pas être prélevées ne sont pas reportées sur les autres.'] })) return;
    setBusy(true);
    try {
      const result = await post('/api/admin/collective-damage', { listingId: form.listingId, date: form.date, amountCents, description: form.description, photos });
      const failed = result.results.filter((item: { ok: boolean }) => !item.ok);
      if (failed.length) toast.error(`${failed.length} part(s) non déclarée(s) : ${failed.map((item: { error?: string }) => item.error).join(' ; ')}`);
      else toast.success('Parts déclarées. Les locataires sont prévenus.');
      setOpen(false); setLines(null); setPhotos([]); setForm({ listingId: '', date: localDateKey(new Date()), amount: '', description: '' }); onDone();
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Déclaration impossible.'); }
    finally { setBusy(false); }
  };
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Dégradation des parties communes…</button>;
  const field = 'mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 font-normal';
  const ready = form.listingId && form.date && amountCents >= 100 && form.description.trim().length >= 20 && photos.length >= 1;
  return <section className="space-y-3 rounded-2xl border border-gray-200 p-4">
    <h4 className="font-bold text-haven-ink">Dégradation des parties communes sans responsable identifié</h4>
    <p className="text-sm text-gray-600">Le montant est réparti à parts égales entre les colocataires présents ce jour-là, sur leur caution (300 € au plus chacun).</p>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="block text-sm font-semibold text-haven-ink sm:col-span-3">Logement<select value={form.listingId} onChange={event => set({ listingId: event.target.value })} className={field}><option value="">Choisir…</option>{homes.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      <label className="block text-sm font-semibold text-haven-ink">Date constatée<input type="date" max={localDateKey(new Date())} value={form.date} onChange={event => set({ date: event.target.value })} className={field} /></label>
      <label className="block text-sm font-semibold text-haven-ink">Montant total (€)<input inputMode="decimal" value={form.amount} onChange={event => set({ amount: event.target.value })} placeholder="Ex. 120" className={field} /></label>
    </div>
    <label className="block text-sm font-semibold text-haven-ink">Description (transmise aux locataires)<textarea value={form.description} onChange={event => set({ description: event.target.value })} rows={3} maxLength={2000} className="mt-1 w-full rounded-xl border border-gray-200 p-3 font-normal" placeholder="Ex. : plan de travail brûlé dans la cuisine, devis de remplacement joint" /></label>
    <div>
      <input ref={input} type="file" accept="image/*" multiple className="sr-only" onChange={async event => { const files = [...(event.target.files || [])].slice(0, 6 - photos.length); event.target.value = ''; try { const ready = await Promise.all(files.map(file => prepareImageForStorage(file, 20 * 1024 * 1024))); setPhotos(current => [...current, ...ready].slice(0, 6)); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Photo refusée.'); } }} />
      <button type="button" onClick={() => input.current?.click()} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink">Ajouter des photos ({photos.length}/6)</button>
      {photos.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{photos.map((photo, index) => <button key={index} type="button" title="Retirer" onClick={() => setPhotos(current => current.filter((_, other) => other !== index))}><img src={photo} alt={`Photo ${index + 1}`} className="h-16 w-16 rounded-lg object-cover" /></button>)}</div>}
    </div>
    {lines && <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100 text-sm">{lines.map(line => <li key={line.bookingId} className="flex flex-wrap items-center justify-between gap-2 p-3">
      <span>{line.roomName} · {line.tenantName}{line.why && <span className="block text-xs text-haven-red">{line.why}</span>}</span>
      <span className={`font-semibold ${line.chargeable ? 'text-haven-ink' : 'text-gray-400 line-through'}`}>{formatEuros(line.shareCents / 100)}</span>
    </li>)}</ul>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!ready || busy} onClick={() => void simulate()} className="flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-haven-ink disabled:opacity-40">{busy && !lines && <Loader2 size={14} className="animate-spin" />}Simuler la répartition</button>
      {lines && <button type="button" disabled={busy || !lines.some(line => line.chargeable)} onClick={() => void confirm()} className="flex min-h-11 items-center gap-2 rounded-xl bg-haven-red px-4 text-sm font-bold text-white disabled:opacity-40">{busy && <Loader2 size={14} className="animate-spin" />}Déclarer les parts</button>}
      <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-gray-600">Fermer</button>
    </div>
  </section>;
}
