import { useMemo, useState } from 'react';
import { XCircle, Loader2, Check, X, Images, BedDouble, Ruler, Bath, Moon, Sparkles, Clock, MapPin, Expand, UserRound, AlertTriangle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type { Listing, User } from '../types';
import { Button } from './Button';
import { AdminMessageMember } from './AdminMessageMember';
import { PhotoLightbox } from './PhotoLightbox';
import { getListingPhotoUrls, hasMissingRoomPhoto } from '../services/media';
import { AMENITIES_LIST } from '../services/amenities';
import { CLEANING_POLICY_VERSION } from '../services/cleaningPolicy';
import { MIN_LISTING_ROOMS } from '../services/listingReview';
import { roomHasAtLeastOneOption } from '../services/roomValidation';
import { isAccountVerificationComplete } from '../services/profileVerification';

/**
 * Review of a listing by Haven, laid out like a marketplace moderation screen: photos first (all openable full screen),
 * the facts and rooms as the tenant will see them, and on the right a decision panel. The panel shows what the site
 * checks by itself (owner, rooms, photos, cleaning commitment) and what only a person can check on the photos, taken
 * from the housing specification. Unticked points pre-fill the reason sent to the owner when the listing is refused.
 */

type Photo = { url: string; label: string };

const MANUAL_CHECKS = [
  { id: 'photos', label: 'Photos nettes, lumineuses et fidèles', hint: 'Récentes, représentatives de chaque pièce importante, non trompeuses.' },
  { id: 'state', label: 'Logement propre et en bon état', hint: 'Murs, sols, mobilier corrects ; pas d’humidité, de désordre ni d’objet cassé visible.' },
  { id: 'rooms', label: 'Chaque chambre équipée', hint: 'Lit et literie, rangement, bureau ou espace de travail, occultation, éclairage.' },
  { id: 'common', label: 'Espaces communs adaptés à la colocation', hint: 'Cuisine fonctionnelle, espace repas, salle d’eau et WC.' },
  { id: 'equipment', label: 'Équipements obligatoires présents', hint: 'Réfrigérateur, plaques, évier, vaisselle, table et assises, chauffage, eau chaude.' },
  { id: 'consistency', label: 'Annonce cohérente avec les photos', hint: 'Surface, chambres, équipements et description correspondent à ce qu’on voit.' },
] as const;
type ManualCheckId = typeof MANUAL_CHECKS[number]['id'];

/** Strongly recommended by the housing specification (section 8): shown as present or missing. */
const RECOMMENDED = ['Lave-linge', 'Micro-ondes', 'Four', 'Bouilloire'];

const ROOM_OPTIONS = [
  { key: 'hasPrivateBath', label: 'Salle de bain privée' },
  { key: 'hasDesk', label: 'Bureau' },
  { key: 'hasLock', label: 'Verrou' },
  { key: 'hasWardrobe', label: 'Armoire / dressing' },
] as const;

const bedLabel = (size?: string) => size === 'Single' ? 'Lit simple' : size === 'Queen' ? 'Lit queen' : size === 'King' ? 'Lit king' : 'Lit double';

function CheckRow({ ok, label, detail }: { ok: boolean; label: string; detail?: string }) {
  return <li className="flex gap-2.5">
    <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${ok ? 'bg-green-600 text-white' : 'bg-red-100 text-red-700'}`}>{ok ? <Check size={12} strokeWidth={3} /> : <X size={12} strokeWidth={3} />}</span>
    <span className="text-sm"><span className={ok ? 'text-haven-ink' : 'font-semibold text-red-700'}>{label}</span>{detail && <span className="block text-xs text-gray-500">{detail}</span>}</span>
  </li>;
}

export function AdminListingReview({ listing, owner, ownerName, processing, error, onClose, onApprove, onReject, onEdit, onException, onOpenOwner }: {
  listing: Listing; owner?: User; ownerName: string; processing: boolean; error: string | null;
  onClose: () => void; onApprove: () => void; onReject: (reason: string) => void; onEdit: () => void; onException?: () => void; onOpenOwner?: () => void;
}) {
  const commonPhotos = getListingPhotoUrls(listing);
  const rooms = listing.rooms || [];
  const photos: Photo[] = useMemo(() => [
    ...commonPhotos.map((url, index) => ({ url, label: `Parties communes · photo ${index + 1}` })),
    ...rooms.flatMap(room => { const url = room.roomPhotos?.[0] || room.photoUrl; return url ? [{ url, label: room.name || 'Chambre' }] : []; }),
  ], [listing]);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [checked, setChecked] = useState<Set<ManualCheckId>>(new Set());
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState('');
  const openPhoto = (url: string) => setLightbox(Math.max(0, photos.findIndex(photo => photo.url === url)));

  const description = (listing.description || '').trim();
  const automatic = [
    { ok: Boolean(owner && (owner.role === 'ADMIN' || isAccountVerificationComplete(owner))), label: 'Compte du propriétaire validé', detail: owner ? undefined : 'Propriétaire introuvable' },
    { ok: listing.cleaningPolicyVersion === CLEANING_POLICY_VERSION, label: 'Engagement de ménage hebdomadaire' },
    { ok: rooms.length >= MIN_LISTING_ROOMS && rooms.length === listing.totalRooms, label: `${MIN_LISTING_ROOMS} chambres louables au minimum`, detail: `${rooms.length} chambre${rooms.length > 1 ? 's' : ''}` },
    { ok: rooms.every(room => room.name?.trim() && room.pricePerDay > 0 && room.size > 0), label: 'Nom, prix et surface de chaque chambre' },
    { ok: rooms.every(roomHasAtLeastOneOption), label: 'Au moins une option par chambre', detail: 'Salle de bain privée, bureau, verrou ou armoire' },
    { ok: commonPhotos.length >= 3, label: '3 photos des parties communes au minimum', detail: `${commonPhotos.length} photo${commonPhotos.length > 1 ? 's' : ''}` },
    { ok: !hasMissingRoomPhoto(rooms), label: 'Une photo par chambre' },
    { ok: description.length >= 80, label: 'Description suffisante', detail: `${description.length} caractères` },
    { ok: Boolean(listing.address?.trim() && listing.city?.trim()), label: 'Adresse renseignée' },
  ];
  const automaticOk = automatic.every(item => item.ok);
  const manualOk = MANUAL_CHECKS.every(item => checked.has(item.id));
  const canDecide = listing.status !== 'DRAFT' && listing.status !== 'APPROVED';
  const missingRecommended = RECOMMENDED.filter(name => !listing.amenities?.includes(name));
  const amenityIcon = (name: string) => AMENITIES_LIST.find(item => item.id === name)?.icon;

  const startRefusal = () => {
    // The reason lists what failed, so the owner knows exactly what to correct.
    const failed = [...automatic.filter(item => !item.ok).map(item => item.label), ...MANUAL_CHECKS.filter(item => !checked.has(item.id)).map(item => item.label)];
    setReason(failed.length ? `Votre annonce ne respecte pas encore le cahier des charges Haven. Points à corriger :\n${failed.map(item => `- ${item}`).join('\n')}` : '');
    setRefusing(true);
  };
  const toggle = (id: ManualCheckId) => setChecked(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const statusChip = listing.status === 'APPROVED' ? ['En ligne', 'bg-green-50 text-green-700 ring-green-200'] : listing.status === 'REJECTED' ? ['Refusée', 'bg-red-50 text-red-700 ring-red-200'] : listing.status === 'DRAFT' ? ['Brouillon', 'bg-gray-100 text-gray-600 ring-gray-200'] : listing.awaitingPayouts ? ['Validée · attente Stripe', 'bg-blue-50 text-blue-700 ring-blue-200'] : ['À examiner', 'bg-amber-50 text-amber-800 ring-amber-200'];

  return <div className="fixed inset-0 z-[100] flex items-stretch justify-center bg-haven-navy/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="listing-review-title" className="haven-dialog-panel flex h-full w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl sm:h-[92dvh] sm:rounded-3xl">
      <header className="flex items-start justify-between gap-4 border-b border-gray-100 px-5 py-4 sm:px-8">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400">Examen de l’annonce</p>
          <h2 id="listing-review-title" className="truncate font-heading text-2xl text-haven-ink">{listing.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${statusChip[1]}`}>{statusChip[0]}</span>
            <span className="inline-flex items-center gap-1"><MapPin size={14} />{listing.neighborhood ? `${listing.neighborhood}, ` : ''}{listing.city}</span>
            <button type="button" onClick={onOpenOwner} disabled={!onOpenOwner} className="inline-flex items-center gap-1 font-semibold text-haven-ink underline-offset-2 enabled:hover:underline"><UserRound size={14} />{ownerName}</button>
            {owner && <AdminMessageMember compact memberId={owner.id} memberName={ownerName} subject={`Votre annonce ${listing.title}`} />}
          </div>
        </div>
        <button aria-label="Fermer" onClick={onClose} disabled={processing} className="rounded-full p-2 text-gray-400 hover:bg-gray-100"><XCircle size={24} /></button>
      </header>

      <div className="grid flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_360px] lg:overflow-hidden">
        <div className="space-y-8 p-5 sm:p-8 lg:overflow-y-auto">
          {photos.length > 0 && <div className="relative grid h-72 grid-cols-4 grid-rows-2 gap-2 overflow-hidden rounded-2xl sm:h-96">
            {photos.slice(0, 5).map((photo, index) => <button key={photo.url + index} type="button" onClick={() => setLightbox(index)} aria-label={`Agrandir : ${photo.label}`}
              className={`group relative overflow-hidden bg-gray-100 ${index === 0 ? 'col-span-4 row-span-2 sm:col-span-2' : 'hidden sm:block'}`}>
              <img src={photo.url} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
              <span className="absolute bottom-2 left-2 rounded-md bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white">{photo.label}</span>
            </button>)}
            <button type="button" onClick={() => setLightbox(0)} className="absolute bottom-3 right-3 inline-flex items-center gap-2 rounded-lg border border-gray-900/10 bg-white px-3 py-1.5 text-sm font-semibold text-haven-ink shadow-sm"><Images size={16} />Voir les {photos.length} photos</button>
          </div>}

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[[Ruler, 'Surface', `${listing.surface || '—'} m²`], [BedDouble, 'Chambres', String(rooms.length)], [Bath, 'Salles de bain', String(listing.bathrooms ?? '—')], [Moon, 'Séjour minimum', `${listing.minStay || 4} nuits`],
              [Sparkles, 'Ménage', `${listing.cleaningFee || 0} € / location`], [Clock, 'Arrivée', `dès ${listing.checkInTime || '15:00'}`], [Clock, 'Départ', `avant ${listing.checkOutTime || '11:00'}`], [MapPin, 'Type', listing.type === 'HOUSE' ? 'Maison' : 'Appartement']].map(([Icon, label, value]) => {
              const I = Icon as typeof Ruler;
              return <div key={label as string} className="rounded-xl border border-gray-100 p-3"><dt className="flex items-center gap-1.5 text-xs text-gray-500"><I size={14} aria-hidden="true" />{label as string}</dt><dd className="mt-1 font-semibold text-haven-ink">{value as string}</dd></div>;
            })}
          </dl>

          <section><h3 className="mb-2 text-lg font-bold text-haven-ink">Description</h3><div className="prose prose-sm max-w-none text-gray-700"><ReactMarkdown>{description || '*Description manquante.*'}</ReactMarkdown></div></section>

          <section>
            <h3 className="mb-3 text-lg font-bold text-haven-ink">Chambres</h3>
            <div className="grid gap-4 sm:grid-cols-2">{rooms.map(room => { const url = room.roomPhotos?.[0] || room.photoUrl; const hasOption = roomHasAtLeastOneOption(room); return <article key={room.id} className={`overflow-hidden rounded-2xl border ${hasOption ? 'border-gray-100' : 'border-red-200'}`}>
              {url ? <button type="button" onClick={() => openPhoto(url)} className="group relative block h-44 w-full overflow-hidden bg-gray-100" aria-label={`Agrandir la photo de ${room.name}`}><img src={url} alt="" className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]" /><Expand size={16} className="absolute right-2 top-2 text-white drop-shadow" /></button>
                : <div className="flex h-44 items-center justify-center bg-red-50 text-sm font-semibold text-red-700">Photo manquante</div>}
              <div className="p-4">
                <div className="flex items-baseline justify-between gap-2"><h4 className="font-bold text-haven-ink">{room.name || 'Chambre sans nom'}</h4><span className="whitespace-nowrap font-bold text-haven-ink">{room.pricePerDay} € <span className="text-xs font-normal text-gray-500">/ nuit</span></span></div>
                <p className="text-sm text-gray-500">{room.size} m² · {bedLabel(room.bedSize)}</p>
                <ul className="mt-3 grid grid-cols-2 gap-1.5 text-sm">{ROOM_OPTIONS.map(option => { const on = Boolean(room[option.key]); return <li key={option.key} className={`flex items-center gap-1.5 ${on ? 'text-haven-ink' : 'text-gray-400 line-through decoration-gray-300'}`}>{on ? <Check size={14} className="text-green-600" /> : <X size={14} />}{option.label}</li>; })}</ul>
                {!hasOption && <p className="mt-2 text-xs font-semibold text-red-700">Aucune option : non conforme au cahier des charges.</p>}
              </div>
            </article>; })}</div>
          </section>

          <section>
            <h3 className="mb-3 text-lg font-bold text-haven-ink">Équipements <span className="text-sm font-normal text-gray-500">({listing.amenities?.length || 0})</span></h3>
            {listing.amenities?.length ? <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">{listing.amenities.map(name => <li key={name} className="flex items-center gap-2.5 rounded-xl border border-gray-100 px-3 py-2 text-sm text-haven-ink"><span className="text-gray-500 [&>svg]:h-[18px] [&>svg]:w-[18px]">{amenityIcon(name) || <Check size={18} />}</span>{name}</li>)}</ul>
              : <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">Aucun équipement renseigné.</p>}
            {missingRecommended.length > 0 && <p className="mt-3 text-sm text-amber-800">Fortement recommandés mais absents : {missingRecommended.join(', ')}.</p>}
          </section>

          {listing.rejectionReason && <section className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-800">
            <p className="font-bold">{listing.status === 'REJECTED' ? 'Refusée' : 'Refusée précédemment'}{listing.reviewedAt ? ` le ${new Date(listing.reviewedAt).toLocaleDateString('fr-FR')}` : ''}</p>
            <p className="mt-1 whitespace-pre-line">{listing.rejectionReason}</p>
            {listing.status === 'PENDING' && <p className="mt-2 font-semibold">Le propriétaire a corrigé son annonce et l’a renvoyée.</p>}
          </section>}
        </div>

        <aside className="border-t border-gray-100 bg-gray-50/70 p-5 sm:p-6 lg:overflow-y-auto lg:border-l lg:border-t-0">
          {listing.verificationException && <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Validation exceptionnelle de test : {listing.verificationException.reason}</p>}
          {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          {listing.status === 'PENDING' && listing.awaitingPayouts && <p className="mb-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-800">Déjà validée : elle passera en ligne dès que le propriétaire aura configuré ses versements Stripe.</p>}
          {listing.status === 'DRAFT' && <p className="mb-4 rounded-xl bg-orange-50 p-3 text-sm text-orange-800">Brouillon : le propriétaire doit d’abord transmettre son annonce.</p>}

          <h3 className="font-bold text-haven-ink">Contrôles automatiques</h3>
          <ul className="mt-3 space-y-2.5">{automatic.map(item => <CheckRow key={item.label} {...item} />)}</ul>

          {canDecide && <>
            <h3 className="mt-6 font-bold text-haven-ink">À vérifier sur les photos</h3>
            <p className="mt-1 text-xs text-gray-500">Cahier des charges, sections 4 à 12. Cochez ce qui est conforme.</p>
            <ul className="mt-3 space-y-2">{MANUAL_CHECKS.map(item => <li key={item.id}><label className={`flex cursor-pointer gap-3 rounded-xl border p-3 transition-colors ${checked.has(item.id) ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-white hover:border-gray-300'}`}>
              <input type="checkbox" checked={checked.has(item.id)} onChange={() => toggle(item.id)} className="mt-0.5 h-4 w-4 accent-green-600" />
              <span className="text-sm"><span className="font-semibold text-haven-ink">{item.label}</span><span className="block text-xs text-gray-500">{item.hint}</span></span>
            </label></li>)}</ul>
          </>}

          {refusing ? <div className="mt-6 space-y-3">
            <label htmlFor="refusal-reason" className="font-bold text-haven-ink">Motif envoyé au propriétaire</label>
            <textarea id="refusal-reason" value={reason} onChange={event => setReason(event.target.value)} rows={8} className="w-full rounded-xl border border-gray-200 p-3 text-sm" placeholder="Expliquez ce qu’il faut corriger." />
            <div className="flex gap-2"><Button variant="outline" onClick={() => setRefusing(false)} disabled={processing} className="flex-1">Annuler</Button>
              <Button onClick={() => onReject(reason.trim())} disabled={processing || !reason.trim()} className="flex-1 bg-red-600 text-white hover:bg-red-700">{processing && <Loader2 size={16} className="mr-2 animate-spin" />}Refuser</Button></div>
          </div> : canDecide && <div className="mt-6 space-y-2">
            {!automaticOk && <p className="flex gap-2 text-xs text-red-700"><AlertTriangle size={14} className="shrink-0" />Des contrôles automatiques échouent : le propriétaire doit corriger avant validation.</p>}
            <Button fullWidth onClick={onApprove} disabled={processing || !automaticOk || !manualOk} className="bg-green-600 text-white hover:bg-green-700">{processing && <Loader2 size={16} className="mr-2 animate-spin" />}Valider l’annonce</Button>
            {automaticOk && !manualOk && <p className="text-center text-xs text-gray-500">Cochez les {MANUAL_CHECKS.length} points ci-dessus pour valider.</p>}
            {listing.status !== 'REJECTED' && <Button fullWidth variant="outline" onClick={startRefusal} disabled={processing} className="text-red-700">Refuser et demander des corrections</Button>}
          </div>}

          <div className="mt-6 flex flex-wrap gap-2 border-t border-gray-200 pt-4 [&>*]:w-full sm:[&>*]:w-auto">
            <Button variant="ghost" size="sm" onClick={onEdit} disabled={processing}>Modifier l’annonce</Button>
            {onException && <Button variant="ghost" size="sm" onClick={onException} disabled={processing} className="text-amber-700">{listing.verificationException ? 'Retirer la dérogation de test' : 'Validation exceptionnelle (test)'}</Button>}
          </div>
        </aside>
      </div>
    </section>
    {lightbox !== null && <PhotoLightbox photos={photos.map(photo => photo.url)} initialIndex={lightbox} onClose={() => setLightbox(null)} />}
  </div>;
}
