import { useState } from 'react';
import { Mail } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { authenticatedFetch } from '../services/serverApi';

/**
 * Lot 8, in "Mon compte": the member's choice about Haven's news by e-mail
 * (never sent without this explicit agreement; e-mails about stays are not concerned).
 */
export function AccountGrowth() {
  const { currentUser } = useAuth();
  const [consent, setConsent] = useState<boolean>(Boolean((currentUser as { marketingConsent?: { granted?: boolean } } | null)?.marketingConsent?.granted));
  const toggle = async (granted: boolean) => {
    setConsent(granted);
    try { const response = await authenticatedFetch('/api/me/marketing', { method: 'POST', body: JSON.stringify({ granted }) }); if (!response.ok) throw new Error(); toast.success(granted ? 'Vous recevrez les nouvelles de Haven.' : 'Vous ne recevrez plus les nouvelles de Haven.'); }
    catch { setConsent(!granted); toast.error('Votre choix n’a pas pu être enregistré.'); }
  };
  return <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-soft md:p-8">
    <h2 className="flex items-center gap-3 font-heading text-xl font-normal text-haven-ink"><Mail size={22} />Nouvelles de Haven</h2>
    <label className="mt-4 flex items-start gap-3 text-sm text-gray-700"><input type="checkbox" className="mt-1" checked={consent} onChange={event => void toggle(event.target.checked)} />J’accepte de recevoir par e-mail les nouvelles et offres de Haven. Je peux me désinscrire à tout moment, ici ou par le lien présent dans chaque message.</label>
  </section>;
}
