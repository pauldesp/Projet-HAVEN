import { useEffect, useState } from 'react';
import { authenticatedFetch } from '../services/serverApi';
import { rewardOnFee } from '../services/sponsorship';

/**
 * Lot 8: promo code or referral code, and the member's credit. Only an estimate here: the server applies the
 * discount when the booking is created, always on Haven's fee (the owner's share never changes).
 */
export type PromoQuote = { discountCents: number; label: string };
type Check = { ok: boolean; message: string; creditCents: number; percentReward?: number; kind?: 'PERCENT' | 'AMOUNT'; value?: number; referral?: boolean };

export function PromoCodeField({ feeCents, value, onChange, onQuote }: { feeCents: number; value: string; onChange: (code: string) => void; onQuote: (quote: PromoQuote | null) => void }) {
  const [draft, setDraft] = useState(value);
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (code: string) => {
    setBusy(true);
    try {
      const response = await authenticatedFetch(`/api/promo/check?code=${encodeURIComponent(code)}`);
      const data = await response.json().catch(() => null);
      if (response.ok && data) { setCheck(data); onChange(data.ok ? code : ''); }
    } catch { /* the field stays optional */ }
    finally { setBusy(false); }
  };
  useEffect(() => { void run(''); }, []);
  useEffect(() => {
    if (!check) { onQuote(null); return; }
    // Same order as the server: the code (promo or referral), then credits, then one percentage reward.
    const codeCents = check.ok && check.kind ? rewardOnFee({ kind: check.kind, value: check.value || 0 }, feeCents) : 0;
    const creditCents = Math.min(feeCents - codeCents, Math.max(0, check.creditCents));
    const percentCents = check.percentReward ? Math.min(feeCents - codeCents - creditCents, Math.round((feeCents - codeCents) * check.percentReward / 100)) : 0;
    const total = codeCents + creditCents + percentCents;
    const codeLabel = check.referral ? 'Parrainage' : 'Code promo';
    onQuote(total ? { discountCents: total, label: codeCents && (creditCents || percentCents) ? `${codeLabel} et récompenses` : codeCents ? codeLabel : 'Récompenses Haven' } : null);
  }, [check, feeCents]);
  return <div className="space-y-1 pt-2">
    <div className="flex gap-2">
      <label className="flex-1"><span className="sr-only">Code promo ou de parrainage</span>
        <input value={draft} onChange={event => setDraft(event.target.value.toUpperCase())} placeholder="Code promo ou de parrainage" maxLength={24} autoCapitalize="characters" className="h-11 w-full rounded-xl border border-gray-200 px-3 text-sm" />
      </label>
      <button type="button" disabled={busy || !draft.trim()} onClick={() => void run(draft.trim())} className="min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-haven-ink disabled:opacity-40">Appliquer</button>
    </div>
    {check?.message && <p className={`text-xs ${check.ok ? 'text-green-700' : 'text-haven-red'}`}>{check.message}</p>}
  </div>;
}
