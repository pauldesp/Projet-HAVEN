import { useEffect, useState } from 'react';
import { copyText } from '../services/share';
import { Gift } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { authenticatedFetch } from '../services/serverApi';
import { formatEuros } from '../services/money';

/**
 * Lot 8, in "Mon compte": the member's referral code and credit, and their choice about Haven's news by e-mail
 * (never sent without this explicit agreement; e-mails about stays are not concerned).
 */
export function AccountGrowth() {
  const { currentUser } = useAuth();
  const [referral, setReferral] = useState<{ code: string; creditCents: number; referred: number; rewardCents: number } | null>(null);
  const [consent, setConsent] = useState<boolean>(Boolean((currentUser as { marketingConsent?: { granted?: boolean } } | null)?.marketingConsent?.granted));
  useEffect(() => { void authenticatedFetch('/api/me/referral').then(async response => { if (response.ok) setReferral(await response.json()); }).catch(() => undefined); }, []);
  const toggle = async (granted: boolean) => {
    setConsent(granted);
    try { const response = await authenticatedFetch('/api/me/marketing', { method: 'POST', body: JSON.stringify({ granted }) }); if (!response.ok) throw new Error(); toast.success(granted ? 'Vous recevrez les nouvelles de Haven.' : 'Vous ne recevrez plus les nouvelles de Haven.'); }
    catch { setConsent(!granted); toast.error('Votre choix n’a pas pu être enregistré.'); }
  };
  const copy = async () => { if (!referral) return; if (await copyText(referral.code)) toast.success('Code copié.'); else toast.error('Copie impossible : le code reste affiché ci-dessus.'); };
  return <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-soft md:p-8">
    <h2 className="flex items-center gap-3 font-heading text-xl font-normal text-haven-ink"><Gift size={22} />Parrainage et nouvelles de Haven</h2>
    {referral && <div className="mt-4 space-y-2 text-sm text-gray-600">
      <p>Partagez votre code : quand la personne parrainée paie son premier séjour, vous recevez chacun {formatEuros(referral.rewardCents / 100)} de crédit, déduits des frais Haven de votre prochaine réservation.</p>
      <div className="flex flex-wrap items-center gap-2"><span className="rounded-xl bg-haven-sand px-4 py-2 font-mono font-bold text-haven-ink">{referral.code}</span><button type="button" onClick={() => void copy()} className="min-h-11 rounded-xl border border-gray-200 px-4 font-semibold text-haven-ink">Copier</button></div>
      <p>Crédit disponible : <strong className="text-haven-ink">{formatEuros(referral.creditCents / 100)}</strong>{referral.referred ? ` · ${referral.referred} parrainage${referral.referred > 1 ? 's' : ''} réussi${referral.referred > 1 ? 's' : ''}` : ''}</p>
    </div>}
    <label className="mt-4 flex items-start gap-3 text-sm text-gray-700"><input type="checkbox" className="mt-1" checked={consent} onChange={event => void toggle(event.target.checked)} />J’accepte de recevoir par e-mail les nouvelles et offres de Haven. Je peux me désinscrire à tout moment, ici ou par le lien présent dans chaque message.</label>
  </section>;
}
