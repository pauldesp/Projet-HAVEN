import { useState } from 'react';
import { toast } from 'sonner';
import { authenticatedFetch } from '../services/serverApi';
import { askText } from './HavenDialogs';

/** Lot 8: the person a review is about can contest it; the request reaches Haven's support, which decides. */
export function ContestReview({ reviewId }: { reviewId: string }) {
  const [sent, setSent] = useState(false);
  if (sent) return <p className="mt-3 text-xs text-gray-500">Contestation envoyée à Haven.</p>;
  return <button type="button" onClick={async () => {
    const reason = await askText({ title: 'Contester cet avis', label: 'Pourquoi cet avis vous semble-t-il injuste ou contraire aux règles ?', multiline: true, minLength: 20, confirmLabel: 'Envoyer à Haven', consequences: ['Haven examine l’avis au regard de ses règles ; il peut le masquer s’il ne les respecte pas.', 'Vous recevez la réponse dans « Mes demandes ».'] });
    if (!reason) return;
    try {
      const response = await authenticatedFetch(`/api/reviews/${encodeURIComponent(reviewId)}/contest`, { method: 'POST', body: JSON.stringify({ reason }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Envoi impossible.');
      setSent(true); toast.success('Contestation envoyée à Haven.');
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Envoi impossible.'); }
  }} className="mt-3 text-xs font-semibold text-gray-500 underline">Contester cet avis</button>;
}
