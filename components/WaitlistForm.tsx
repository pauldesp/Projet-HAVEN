import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

/**
 * Lot 8: "Prévenez-moi". When a search finds nothing (or the city is not open yet), the visitor leaves an e-mail;
 * Haven writes once, as soon as a home of that city is available for the dates. Explicit consent is required.
 */
export function WaitlistForm({ city, startDate, endDate, closed = false }: { city: string; startDate?: string; endDate?: string; closed?: boolean }) {
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<'IDLE' | 'BUSY' | 'DONE'>('IDLE');
  const [error, setError] = useState('');
  // Counted once per search, without personal data, to see where demand is not met.
  useEffect(() => { if (city) void fetch('/api/search-demand', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ city }) }).catch(() => undefined); }, [city, startDate, endDate]);
  if (!city) return null;
  if (state === 'DONE') return <p className="mx-auto mt-6 max-w-sm rounded-2xl bg-green-50 p-4 text-sm text-green-800">C’est noté : nous vous écrirons dès qu’une chambre est disponible à {city}.</p>;
  return <form className="mx-auto mt-6 max-w-sm space-y-3 text-left" onSubmit={async event => {
    event.preventDefault();
    setState('BUSY'); setError('');
    try {
      const response = await fetch('/api/waitlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, city, startDate, endDate, consent }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Inscription impossible pour le moment.');
      setState('DONE');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Inscription impossible pour le moment.'); setState('IDLE'); }
  }}>
    <p className="text-sm font-semibold text-haven-ink">{closed ? `Haven arrive bientôt à ${city}.` : 'Prévenez-moi quand une chambre se libère'}</p>
    <input type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="Votre adresse e-mail" autoComplete="email" className="h-11 w-full rounded-xl border border-gray-200 px-3 text-sm" />
    <label className="flex items-start gap-2 text-xs text-gray-600"><input type="checkbox" className="mt-0.5" checked={consent} onChange={event => setConsent(event.target.checked)} />J’accepte que Haven m’écrive une fois pour me prévenir d’une disponibilité à {city}. Mon adresse ne sert à rien d’autre.</label>
    {error && <p role="alert" className="text-xs text-haven-red">{error}</p>}
    <button type="submit" disabled={!consent || state === 'BUSY'} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-haven-navy px-4 text-sm font-bold text-white disabled:opacity-40">{state === 'BUSY' && <Loader2 size={14} className="animate-spin" />}Me prévenir</button>
  </form>;
}
