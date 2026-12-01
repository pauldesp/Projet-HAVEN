import { useState } from 'react';
import { ShieldCheck, Loader2 } from 'lucide-react';
import { isValidCode, resolveTotpSignIn } from '../services/secondFactor';

/** Second step of an administrator's sign-in: the 6-digit code from their authenticator app. */
export function SecondFactorCode({ pendingError, onDone, onCancel, dark = false }: { pendingError: unknown; onDone: () => void; onCancel: () => void; dark?: boolean }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const text = dark ? 'text-white' : 'text-haven-ink';
  const muted = dark ? 'text-white/60' : 'text-haven-stone';

  return <form className="space-y-4" onSubmit={async event => {
    event.preventDefault();
    if (!isValidCode(code)) { setError('Saisissez les 6 chiffres affichés par votre application.'); return; }
    setBusy(true); setError('');
    try { await resolveTotpSignIn(pendingError, code); onDone(); }
    catch (cause) {
      const failure = (cause as { code?: string })?.code;
      setError(failure === 'auth/invalid-verification-code' || failure === 'auth/invalid-credential' ? 'Code incorrect ou expiré. Saisissez le code affiché maintenant.' : 'La vérification a échoué. Recommencez la connexion.');
    } finally { setBusy(false); }
  }}>
    <div className="flex items-start gap-3">
      <ShieldCheck className="mt-0.5 shrink-0 text-haven-red" size={22} aria-hidden="true" />
      <div>
        <p className={`font-semibold ${text}`}>Double authentification</p>
        <p className={`mt-1 text-sm ${muted}`}>Ouvrez votre application d’authentification et saisissez le code à 6 chiffres affiché pour Haven.</p>
      </div>
    </div>
    <input value={code} onChange={event => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={7}
      aria-label="Code à 6 chiffres" placeholder="123 456"
      className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-center text-xl tracking-[0.4em] text-haven-ink outline-none focus:border-haven-red" />
    {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    <button type="submit" disabled={busy} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-haven-red px-4 font-semibold text-white disabled:opacity-60">
      {busy && <Loader2 className="animate-spin" size={17} />}Valider
    </button>
    <button type="button" onClick={onCancel} className={`w-full text-sm ${muted} hover:underline`}>Revenir à l’identifiant et au mot de passe</button>
  </form>;
}
