import { openInViewer } from './AdminViewer';
import { askText } from './HavenDialogs';
import { useCallback, useEffect, useState } from 'react';
import { Loader2, MoreHorizontal, Search, Star } from 'lucide-react';
import { createPortal } from 'react-dom';
import { collection, getDocs } from 'firebase/firestore';
import { toast } from 'sonner';
import { db } from '../firebase';
import type { Listing, Review, User } from '../types';
import { authenticatedFetch } from '../services/serverApi';

const post = async (path: string, body: unknown) => {
  const response = await authenticatedFetch(path, { method: 'POST', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action impossible.');
};

/** Hide or restore abusive reviews. Listings are moderated from the Listings tab (ListingModerationActions). */
export function AdminModeration({ listings, users }: { listings: Listing[]; users: User[] }) {
  const [search, setSearch] = useState('');
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [busy, setBusy] = useState('');
  const loadReviews = useCallback(async () => {
    const snapshot = await getDocs(collection(db, 'reviews'));
    setReviews(snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Review).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }, []);
  useEffect(() => { if (!reviews) void loadReviews().catch(() => toast.error('Avis indisponibles.')); }, [reviews, loadReviews]);

  const name = (id?: string) => { if (!id) return 'Inconnu'; const user = users.find(item => item.id === id); return user ? `${user.firstName} ${user.lastName}` : `Compte ${id.slice(0, 8)}`; };
  const matches = (value: string) => !search.trim() || value.toLocaleLowerCase('fr').includes(search.trim().toLocaleLowerCase('fr'));
  const shownReviews = (reviews || []).filter(review => matches(`${review.comment} ${review.authorName || ''} ${listings.find(item => item.id === review.targetId)?.title || ''}`));

  const act = async (key: string, path: string, body: unknown, success: string, after?: () => Promise<void>) => {
    setBusy(key);
    try { await post(path, body); toast.success(success); await after?.(); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
    finally { setBusy(''); }
  };
  const askReason = (question: string) => askText({ title: 'Masquer cet avis', consequences: ['L’avis disparaît de la fiche du logement.', 'La note moyenne du logement est recalculée sans lui.', 'Le motif est inscrit au journal ; vous pourrez rendre l’avis visible plus tard.'], label: question, minLength: 3, multiline: true, confirmLabel: 'Masquer', danger: true });

  return <section className="space-y-5">
    <div>
      <h2 className="text-xl font-bold text-haven-ink">Avis publiés</h2>
      <p className="mt-1 text-sm text-gray-500">Masquer un avis abusif (insulte, hors sujet, données personnelles) ou le rendre de nouveau visible. Chaque action est inscrite au journal.</p>
    </div>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <label className="relative block flex-1">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        <span className="sr-only">Rechercher</span>
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Rechercher un avis, un auteur, un logement…" className="h-11 w-full rounded-xl border border-gray-200 pl-9 pr-3 text-sm" />
      </label>
    </div>

    {(!reviews ? <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" /> Chargement des avis…</p> : <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
      {shownReviews.map(review => <li key={review.id} className="flex flex-col gap-3 p-4 text-sm sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-1 font-semibold text-haven-ink"><Star size={14} className="fill-haven-red text-haven-red" aria-hidden="true" />{review.rating}/5 · {review.targetType === 'LISTING' ? listings.find(item => item.id === review.targetId)?.title || 'Logement' : name(review.targetId)}{review.hiddenByHaven && <span className="ml-1 text-haven-red">· masqué</span>}</p>
          <p className="mt-1 whitespace-pre-wrap text-gray-600">{review.comment || 'Sans commentaire.'}</p>
          <p className="mt-1 text-xs text-gray-400">Par {review.authorName || name(review.authorId)} · {new Date(review.createdAt).toLocaleDateString('fr-FR')}{review.hiddenReason ? ` · motif : ${review.hiddenReason}` : ''}</p>
        </div>
        {review.hiddenByHaven
          ? <button type="button" disabled={busy === review.id} onClick={() => void act(review.id, `/api/admin/reviews/${review.id}/hide`, { hide: false }, 'Avis de nouveau visible.', loadReviews)} className="min-h-11 shrink-0 rounded-xl border border-green-200 px-3 font-semibold text-green-700">Rendre visible</button>
          : <button type="button" disabled={busy === review.id} onClick={async () => { const reason = await askReason('Motif du masquage (insulte, hors sujet, données personnelles…)'); if (reason) void act(review.id, `/api/admin/reviews/${review.id}/hide`, { hide: true, reason }, 'Avis masqué, note recalculée.', loadReviews); }} className="min-h-11 shrink-0 rounded-xl border border-red-100 px-3 font-semibold text-haven-red">Masquer</button>}
      </li>)}
      {!shownReviews.length && <li className="p-8 text-center text-sm text-gray-500">Aucun avis.</li>}
    </ul>)}
  </section>;
}

/** Listings tab: view, correct, suspend or restore a published listing — grouped in a ⋯ menu so a row stays on one line. */
export function ListingModerationActions({ listing }: { listing: Listing }) {
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{ top: number; right: number } | null>(null);
  const act = async (body: unknown, success: string) => {
    setBusy(true);
    try { await post(`/api/admin/listings/${listing.id}/suspend`, body); toast.success(success); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : 'Action impossible.'); }
    finally { setBusy(false); }
  };
  const suspend = async () => {
    setMenu(null);
    const reason = await askText({ title: 'Suspendre cette annonce', consequences: ['L’annonce disparaît des recherches et ne peut plus être réservée.', 'Les séjours déjà réservés ne sont pas annulés.', 'Le propriétaire voit le motif dans son espace.', 'Vous pourrez la remettre en ligne à tout moment.'], label: 'Motif (visible par le propriétaire)', minLength: 3, multiline: true, confirmLabel: 'Suspendre', danger: true });
    if (reason) void act({ suspend: true, reason }, 'Annonce suspendue.');
  };
  const moderable = listing.status === 'APPROVED' || listing.suspendedByHaven;
  const item = 'block w-full px-4 py-2 text-left text-sm hover:bg-gray-50';
  return <>
    <button type="button" aria-label="Autres actions" aria-expanded={Boolean(menu)} disabled={busy}
      onClick={event => { const rect = event.currentTarget.getBoundingClientRect(); setMenu(menu ? null : { top: rect.bottom + 4, right: window.innerWidth - rect.right }); }}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-haven-ink hover:bg-gray-50">{busy ? <Loader2 size={14} className="animate-spin" /> : <MoreHorizontal size={16} />}</button>
    {menu && createPortal(<div className="fixed inset-0 z-[95]" onClick={() => setMenu(null)}>
      <div role="menu" style={{ top: menu.top, right: menu.right }} className="fixed w-52 overflow-hidden rounded-xl border border-gray-100 bg-white py-1 shadow-lg" onClick={event => event.stopPropagation()}>
        <button role="menuitem" type="button" className={item} onClick={() => { setMenu(null); openInViewer({ kind: 'PAGE', title: listing.title, path: `/listing/${listing.id}` }); }}>Voir l’annonce</button>
        <button role="menuitem" type="button" className={item} onClick={() => { setMenu(null); openInViewer({ kind: 'PAGE', title: `Corriger · ${listing.title}`, path: `/owner/edit/${listing.id}` }); }}>Corriger l’annonce</button>
        {moderable && (listing.suspendedByHaven
          ? <button role="menuitem" type="button" className={`${item} text-green-700`} onClick={() => { setMenu(null); void act({ suspend: false }, 'Annonce remise en ligne.'); }}>Remettre en ligne</button>
          : <button role="menuitem" type="button" className={`${item} text-haven-red hover:bg-red-50`} onClick={() => void suspend()}>Suspendre l’annonce</button>)}
      </div>
    </div>, document.body)}
  </>;
}
