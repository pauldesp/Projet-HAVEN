import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';
import type { PromoCode } from '../services/growth';

const call = async (path: string, body?: unknown) => {
  const response = await authenticatedFetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
  return data;
};
const field = 'mt-1 h-11 w-full rounded-xl border border-gray-200 px-3 text-sm font-normal';
const label = 'block text-sm font-semibold text-haven-ink';

/**
 * Codes promo (Paramètres, since 9 December 2026; formerly Croissance): same API, data and rules. A discount only lowers
 * Haven's fee (services/growth.ts discountOnFee); referral codes PARRAIN-… are created for each member in « Mon compte ».
 */
export function AdminPromoCodes({ canEdit }: { canEdit: boolean }) {
  const [promos, setPromos] = useState<PromoCode[] | null>(null);
  const [form, setForm] = useState<Record<string, string | boolean> | null>(null);
  useEffect(() => { void call('/api/admin/growth/promos').then(result => setPromos(result.promos)).catch(cause => toast.error(cause.message)); }, []);
  const save = async () => { try { setPromos((await call('/api/admin/growth/promos', { ...form, value: form?.kind === 'AMOUNT' ? Math.round(Number(String(form.value).replace(',', '.')) * 100) : Number(form?.value) })).promos); setForm(null); toast.success('Code enregistré.'); } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); } };
  const today = new Date().toISOString().slice(0, 10);
  return <div className="space-y-4">
    <p className="text-sm text-gray-600">Une remise baisse uniquement les frais Haven : la part du propriétaire ne change jamais. Un membre utilise un code une seule fois. Les codes de parrainage (PARRAIN-…) sont créés pour chaque membre dans « Mon compte ».</p>
    {canEdit && !form && <button type="button" onClick={() => setForm({ code: '', kind: 'PERCENT', value: '', startsAt: today, endsAt: today, maxUses: '', note: '', active: true })} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Créer un code</button>}
    {form && <div className="grid gap-3 rounded-2xl border border-gray-100 bg-white p-4 sm:grid-cols-3">
      <label className={label}>Code<input value={String(form.code)} onChange={event => setForm({ ...form, code: event.target.value.toUpperCase() })} className={field} /></label>
      <label className={label}>Type<select value={String(form.kind)} onChange={event => setForm({ ...form, kind: event.target.value })} className={field}><option value="PERCENT">% des frais Haven</option><option value="AMOUNT">Montant (€)</option></select></label>
      <label className={label}>{form.kind === 'AMOUNT' ? 'Montant (€)' : 'Pourcentage'}<input inputMode="decimal" value={String(form.value)} onChange={event => setForm({ ...form, value: event.target.value })} className={field} /></label>
      <label className={label}>Du<input type="date" value={String(form.startsAt)} onChange={event => setForm({ ...form, startsAt: event.target.value })} className={field} /></label>
      <label className={label}>Au<input type="date" value={String(form.endsAt)} onChange={event => setForm({ ...form, endsAt: event.target.value })} className={field} /></label>
      <label className={label}>Utilisations au plus (vide = illimité)<input inputMode="numeric" value={String(form.maxUses)} onChange={event => setForm({ ...form, maxUses: event.target.value })} className={field} /></label>
      <label className={`${label} sm:col-span-2`}>Note (partenaire, campagne…)<input value={String(form.note)} onChange={event => setForm({ ...form, note: event.target.value })} className={field} /></label>
      <label className="flex items-center gap-2 text-sm text-haven-ink"><input type="checkbox" checked={form.active !== false} onChange={event => setForm({ ...form, active: event.target.checked })} />Actif</label>
      <div className="flex gap-2 sm:col-span-3"><button type="button" onClick={() => void save()} className="min-h-11 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white">Enregistrer</button><button type="button" onClick={() => setForm(null)} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-gray-600">Annuler</button></div>
    </div>}
    {!promos ? <Loader2 size={16} className="animate-spin text-gray-400" /> : promos.length ? <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white text-sm">{promos.map(promo => <li key={promo.code} className="flex flex-wrap items-center justify-between gap-2 p-3">
      <span><span className="font-mono font-bold text-haven-ink">{promo.code}</span> · {promo.kind === 'PERCENT' ? `${promo.value} %` : formatEuros(promo.value / 100)} · du {promo.startsAt} au {promo.endsAt}{promo.note ? ` · ${promo.note}` : ''}<span className="block text-xs text-gray-500">{promo.uses} utilisation{promo.uses > 1 ? 's' : ''}{promo.maxUses ? ` sur ${promo.maxUses}` : ''}{promo.active ? '' : ' · désactivé'}</span></span>
      {canEdit && <button type="button" onClick={() => setForm({ ...promo, value: promo.kind === 'AMOUNT' ? String(promo.value / 100) : String(promo.value), maxUses: promo.maxUses ? String(promo.maxUses) : '', note: promo.note || '' } as unknown as Record<string, string | boolean>)} className="text-xs font-semibold underline">Modifier</button>}
    </li>)}</ul> : <p className="text-sm text-gray-500">Aucun code.</p>}
  </div>;
}
