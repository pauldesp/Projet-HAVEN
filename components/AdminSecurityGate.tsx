import { useEffect, useState, type ReactNode } from 'react';
import { ShieldCheck, Loader2, LogOut } from 'lucide-react';
import QRCode from 'qrcode';
import type { TotpSecret } from 'firebase/auth';
import { auth } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { finishTotpEnrollment, hasEnrolledTotp, isValidCode, sessionUsedSecondFactor, startTotpEnrollment } from '../services/secondFactor';

type Gate = 'CHECKING' | 'SETUP' | 'SIGN_IN_AGAIN' | 'OPEN';

/**
 * The back office opens only to a session signed in with the second factor (the server and the Firestore
 * rules refuse the others). An administrator without an authenticator app links one here first.
 */
export function AdminSecurityGate({ children }: { children: ReactNode }) {
  const { logout } = useAuth();
  const [gate, setGate] = useState<Gate>('CHECKING');
  const [setup, setSetup] = useState<{ secret: TotpSecret; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;
    void sessionUsedSecondFactor(user).then(used => setGate(used ? 'OPEN' : hasEnrolledTotp(user) ? 'SIGN_IN_AGAIN' : 'SETUP')).catch(() => setGate('SETUP'));
  }, []);

  if (gate === 'OPEN') return <>{children}</>;

  const signInAgain = async () => { await logout(); window.location.hash = '#/admin/login'; };
  const card = 'mx-auto my-16 max-w-lg rounded-3xl border border-gray-100 bg-white p-6 shadow-card sm:p-8';

  if (gate === 'CHECKING') return <div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="animate-spin text-haven-red" /></div>;

  if (gate === 'SIGN_IN_AGAIN') return <div className={card}>
    <ShieldCheck className="text-haven-red" size={28} aria-hidden="true" />
    <h1 className="mt-4 font-heading text-2xl text-haven-ink">Reconnectez-vous avec votre code</h1>
    <p className="mt-2 text-sm leading-relaxed text-haven-stone">Votre application d’authentification est bien liée. Pour ouvrir le back-office, reconnectez-vous : Haven vous demandera le code à 6 chiffres.</p>
    <button type="button" onClick={() => void signInAgain()} className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-haven-navy px-5 font-semibold text-white"><LogOut size={16} aria-hidden="true" />Se reconnecter</button>
  </div>;

  return <div className={card}>
    <ShieldCheck className="text-haven-red" size={28} aria-hidden="true" />
    <h1 className="mt-4 font-heading text-2xl text-haven-ink">Activez la double authentification</h1>
    <p className="mt-2 text-sm leading-relaxed text-haven-stone">Le back-office est réservé aux sessions protégées par un code d’application (Google Authenticator, Microsoft Authenticator, 1Password…). Cela prend une minute, une seule fois.</p>

    {!setup ? <>
      <button type="button" disabled={busy} onClick={async () => {
        const user = auth.currentUser; if (!user) return;
        setBusy(true); setError('');
        try { const started = await startTotpEnrollment(user); setSetup({ secret: started.secret, qr: await QRCode.toDataURL(started.qrUrl, { margin: 1, width: 220 }) }); }
        catch (cause) { setError((cause as { code?: string })?.code === 'auth/requires-recent-login' ? 'Par sécurité, reconnectez-vous puis recommencez.' : 'Impossible de démarrer la configuration. Réessayez dans un instant.'); }
        finally { setBusy(false); }
      }} className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-haven-navy px-5 font-semibold text-white disabled:opacity-60">{busy && <Loader2 className="animate-spin" size={16} />}Commencer</button>
      {error && <div className="mt-4 space-y-3"><p role="alert" className="text-sm text-red-600">{error}</p><button type="button" onClick={() => void signInAgain()} className="text-sm font-semibold text-haven-ink underline">Se reconnecter</button></div>}
    </> : <form className="mt-6 space-y-4" onSubmit={async event => {
      event.preventDefault();
      const user = auth.currentUser; if (!user) return;
      if (!isValidCode(code)) { setError('Saisissez les 6 chiffres affichés par l’application.'); return; }
      setBusy(true); setError('');
      try { await finishTotpEnrollment(user, setup.secret, code); setGate('SIGN_IN_AGAIN'); }
      catch { setError('Code incorrect. Vérifiez l’heure de votre téléphone et saisissez le code affiché maintenant.'); }
      finally { setBusy(false); }
    }}>
      <ol className="list-decimal space-y-2 pl-5 text-sm text-haven-ink">
        <li>Dans votre application d’authentification, ajoutez un compte et scannez ce code.</li>
        <li>Saisissez le code à 6 chiffres qu’elle affiche pour Haven.</li>
      </ol>
      <img src={setup.qr} alt="Code QR à scanner avec l’application d’authentification" className="mx-auto h-48 w-48 rounded-xl border border-gray-100" />
      <p className="text-center text-xs text-haven-stone">Impossible de scanner ? Saisissez cette clé dans l’application :<br /><span className="select-all font-mono text-sm text-haven-ink">{setup.secret.secretKey}</span></p>
      <input value={code} onChange={event => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={7} aria-label="Code à 6 chiffres" placeholder="123 456"
        className="w-full rounded-xl border border-gray-200 px-4 py-3 text-center text-xl tracking-[0.4em] text-haven-ink outline-none focus:border-haven-red" />
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={busy} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-haven-red font-semibold text-white disabled:opacity-60">{busy && <Loader2 className="animate-spin" size={16} />}Lier l’application</button>
    </form>}
  </div>;
}
