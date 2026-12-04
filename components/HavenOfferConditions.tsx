import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { authenticatedFetch } from '../services/serverApi';
import { CLEANING_POLICY_VERSION, TENANT_CLEANING_RULE } from '../services/cleaningPolicy';
import { DAMAGE_DEPOSIT_CONSENT_TEXT, DAMAGE_DEPOSIT_POLICY } from '../services/damageDeposit';
import { RESIDENCE_DECLARATION_TEXT, RESIDENCE_DECLARATION_VERSION } from '../services/residenceDeclaration';

/**
 * A stay offered by Haven (manual creation, extension, relocation): the tenant ticks the same conditions as when
 * booking alone, then continues to the payment. Nothing is accepted on their behalf.
 */
export function HavenOfferConditions({ bookingId, onAccepted }: { bookingId: string; onAccepted: () => void }) {
  const [ticked, setTicked] = useState({ cleaning: false, deposit: false, residence: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const all = ticked.cleaning && ticked.deposit && ticked.residence;
  const items: { key: keyof typeof ticked; text: string }[] = [
    { key: 'cleaning', text: TENANT_CLEANING_RULE },
    { key: 'deposit', text: DAMAGE_DEPOSIT_CONSENT_TEXT },
    { key: 'residence', text: RESIDENCE_DECLARATION_TEXT },
  ];
  return <section className="mx-auto max-w-2xl px-6 py-10">
    <div className="rounded-3xl border border-gray-200/80 bg-white p-6 shadow-sm sm:p-8">
      <h1 className="font-heading text-2xl text-haven-ink">Séjour proposé par Haven</h1>
      <p className="mt-2 text-sm text-haven-stone">Avant de régler ce séjour, confirmez les conditions habituelles de réservation.</p>
      <form className="mt-6 space-y-4" onSubmit={async event => {
        event.preventDefault();
        if (!all || busy) return;
        setBusy(true); setError('');
        try {
          const response = await authenticatedFetch(`/api/bookings/${encodeURIComponent(bookingId)}/accept-offer`, { method: 'POST', body: JSON.stringify({ cleaningPolicyVersion: CLEANING_POLICY_VERSION, depositPolicyVersion: DAMAGE_DEPOSIT_POLICY.version, residenceDeclarationVersion: RESIDENCE_DECLARATION_VERSION }) });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || 'La confirmation n’a pas pu être enregistrée.');
          onAccepted();
        } catch (cause) { setError(cause instanceof Error ? cause.message : 'La confirmation n’a pas pu être enregistrée.'); }
        finally { setBusy(false); }
      }}>
        {items.map(item => <label key={item.key} className="flex items-start gap-3 rounded-2xl border border-gray-100 p-4 text-sm leading-relaxed text-haven-ink">
          <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-haven-navy" checked={ticked[item.key]} onChange={event => setTicked(current => ({ ...current, [item.key]: event.target.checked }))} />
          <span>{item.text}</span>
        </label>)}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={!all || busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-haven-navy px-4 font-bold text-white disabled:opacity-50">{busy && <Loader2 size={18} className="animate-spin" />}Confirmer et continuer</button>
      </form>
    </div>
  </section>;
}
