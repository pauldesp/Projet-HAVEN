import { UserAvatar } from '../components/UserAvatar';
import { interestIcon } from '../components/interestIcons';
import { ContestReview } from '../components/ContestReview';
import { serviceFee } from '../services/businessRules';
import { CleaningPolicyNotice } from '../components/CleaningPolicyNotice';
import { trackListingView, trackStep } from '../services/analyticsClient';
import { ARRIVAL_METHODS } from '../components/ListingPublicInfoFields';
import { hasVerificationException } from '../services/verificationException';
import { hasRequiredPhoneNumber, isVerificationPending } from '../services/profileVerification';
import { countNights, isBookableStay } from '../services/stay';

import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { BookingModal } from '../components/BookingModal';
import { ListingCalendar } from '../components/ListingCalendar';
import ReactMarkdown from 'react-markdown';
import { Star, MapPin, Layout, Users, Check, Share, Heart, Calendar, Lock, Maximize2, Archive, ShieldCheck, AlertCircle, Loader2, ChevronDown, Home, GraduationCap } from 'lucide-react';
import { useListings } from '../contexts/ListingContext';
import { apiService } from '../services/api';
import { BookingAvailability, HousematePreview, Room, User } from '../types';
import { toast } from 'sonner';

import { useAuth } from '../contexts/AuthContext';
import { AccountStatusOverlay } from '../components/AccountStatusOverlay';
import { ReportModal } from '../components/ReportModal';
import { PhotoLightbox } from '../components/PhotoLightbox';
import { isRoomAvailableForStay } from '../services/availability';
import { getListingPhotoUrls } from '../services/media';
import { shareOrCopy } from '../services/share';
import { readSearchDates } from '../services/searchDates';
import { userFacingErrorMessage } from '../services/errorHandling';
import { minimumNights } from '../services/minimumStay';
import { isGapStay, isRoomBookableForStay, requiredNightsForStay } from '../services/gapStay';
import { parseRecurringPeriods, matchRecurringStays } from '../services/recurringSearch';
import { recurringPaymentSchedule } from '../services/recurringPaymentSchedule';
import { HostStatusBadge } from '../components/HostStatusBadge';

export const ListingDetails: React.FC = () => {
  const { id } = useParams();
  useEffect(() => { if (id) trackListingView(id); }, [id]);
  const { currentUser, refreshUser } = useAuth();
  const { getListingById, saveBlockedDates, isLoading: listingsLoading, error: listingsError, refreshListings } = useListings();
  const listing = getListingById(id || '');
  const calendarRef = useRef<HTMLDivElement>(null);

  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [bookAsSeries, setBookAsSeries] = useState(false);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [expandedRecurringStay, setExpandedRecurringStay] = useState<number | null>(null);
  const [blockTarget, setBlockTarget] = useState<string>('LISTING');
  const [isVerificationModalOpen, setIsVerificationModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [owner, setOwner] = useState<User | null>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [isReviewsLoading, setIsReviewsLoading] = useState(false);
  const [, setIsOwnerMode] = useState(false);
  const [availabilityReady, setAvailabilityReady] = useState(false);
  const [availabilityError, setAvailabilityError] = useState('');
  const [availability, setAvailability] = useState<BookingAvailability[]>([]);
  const [isFavoriteUpdating, setIsFavoriteUpdating] = useState(false);
  const [housemates, setHousemates] = useState<HousematePreview[]>([]);
  const [isHousematesLoading, setIsHousematesLoading] = useState(false);
  const [housematesError, setHousematesError] = useState<string | null>(null);

  const isApproved = Boolean(currentUser && hasVerificationException(currentUser)) || (currentUser?.status === 'APPROVED' && currentUser.emailVerified === true && hasRequiredPhoneNumber(currentUser) && currentUser.identityVerified === true) || currentUser?.role === 'ADMIN';
  const hasTenantDocuments = Boolean(currentUser?.documents?.idCard);
  const canBook = isApproved && (hasTenantDocuments || Boolean(currentUser && hasVerificationException(currentUser)));
  const isListingOwner = currentUser?.id === listing?.ownerId;
  const isHost = currentUser?.role === 'OWNER';

  useEffect(() => {
    if (isListingOwner) {
      setIsOwnerMode(true);
    }
  }, [isListingOwner]);

  // États pour les dates sélectionnées (synchronisés entre calendrier et sidebar)
  const [searchParams, setSearchParams] = useSearchParams();
  const { start: startDate, end: endDate } = readSearchDates(searchParams);
  const recurringPeriods = parseRecurringPeriods(searchParams);
  const recurringMatch = listing && availabilityReady && recurringPeriods.length > 1
    ? matchRecurringStays(listing, availability, recurringPeriods, searchParams.get('flex') === '1') : null;
  const recurringMoney = (amount: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount);
  const recurringDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  useEffect(() => {
    setOwner(null);
    // Member profiles are private: visitors and restricted profiles simply see no owner card.
    if (!listing?.ownerId || !currentUser) return;
    let isCurrent = true;
    apiService.users.getByIds([listing.ownerId])
      .then(([ownerData]) => { if (isCurrent && ownerData) setOwner(ownerData); })
      .catch(() => {});
    return () => { isCurrent = false; };
  }, [listing?.ownerId, currentUser?.id]);

  useEffect(() => {
    const fetchReviews = async () => {
      if (!listing?.id) return;
      setIsReviewsLoading(true);
      try {
        const data = await apiService.reviews.getByTargetId(listing.id);
        setReviews(data || []);
      } catch (e) {
        console.error("Error fetching reviews", e);
      } finally {
        setIsReviewsLoading(false);
      }
    };
    fetchReviews();
  }, [listing?.id]);

  useEffect(() => {
    if (!listing?.id) return;
    setAvailabilityReady(false); setAvailabilityError('');
    return apiService.availability.listenByListingId(listing.id, items => { setAvailability(items); setAvailabilityReady(true); setAvailabilityError(''); }, error => { setAvailabilityReady(false); setAvailabilityError(error.message); });
  }, [listing?.id]);

  // Free and long enough: the minimum of nights, or exactly a gap between two stays of this room.
  const isRoomAvailable = (room: Room) =>
    availabilityReady && Boolean(listing) && isRoomBookableForStay(room, listing, availability, startDate, endDate);
  const defaultRoom = listing?.rooms.find(isRoomAvailable) || listing?.rooms[0];
  const requestedRoom = selectedRoomId ? listing?.rooms.find(r => r.id === selectedRoomId) : undefined;
  // Keep the room chosen by the visitor even when it is unavailable. This lets
  // them see its booked dates in the calendar instead of silently switching to
  // another room with a different availability.
  const activeRoom = requestedRoom || defaultRoom;
  const activeRoomIsAvailable = activeRoom ? isRoomAvailable(activeRoom) : false;

  useEffect(() => {
    if (blockTarget !== 'LISTING' && !listing?.rooms.some(room => room.id === blockTarget)) {
      setBlockTarget('LISTING');
    }
  }, [blockTarget, listing?.rooms]);

  useEffect(() => {
    if (!currentUser || isListingOwner || !listing?.id || !activeRoom || !isBookableStay(startDate, endDate)) {
      setHousemates([]);
      setHousematesError(null);
      setIsHousematesLoading(false);
      return;
    }
    let cancelled = false;
    setHousemates([]);
    setIsHousematesLoading(true);
    setHousematesError(null);
    apiService.housemates.getForStay(listing.id, activeRoom.id, startDate, endDate)
      .then(items => {
        if (!cancelled) setHousemates(items);
      })
      .catch(error => {
        if (!cancelled) setHousematesError(userFacingErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setIsHousematesLoading(false);
      });
    return () => { cancelled = true; };
  }, [currentUser?.id, isListingOwner, listing?.id, activeRoom?.id, startDate, endDate]);

  // While the homes are still loading, wait instead of saying the home does not exist (Paul, 15 December 2026).
  if (!listing && listingsLoading) return <div role="status" className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
    <Loader2 size={32} className="animate-spin text-haven-red" aria-hidden="true" />
    <p className="text-sm text-gray-500">Chargement du logement…</p>
  </div>;
  if (!listing || !activeRoom) return <ListingUnavailable failed={Boolean(listingsError)} onRetry={() => void refreshListings()} />;

  const isBlockingWholeListing = isListingOwner && blockTarget === 'LISTING';
  const blockedRoom = blockTarget === 'LISTING'
    ? activeRoom
    : listing.rooms.find(room => room.id === blockTarget) || activeRoom;
  const calendarTargetLabel = isBlockingWholeListing
    ? 'tout le logement'
    : `la chambre « ${blockedRoom.name} »`;
  const calendarBookings = availability.filter(booking =>
    ['PENDING', 'APPROVED', 'CONFIRMED'].includes(booking.status) &&
    (isBlockingWholeListing || booking.roomId === blockedRoom.id)
  );

  // 2. TOUTES les réservations confirmées de la maison (pour afficher les visages sur le calendrier)
  const allHouseBookings = availability.filter(
    b => b.status === 'CONFIRMED'
  );

  const passesBookingGate = () => {
    if (!currentUser) {
      // Redirect to login or show login modal
      window.location.hash = `/login?redirect=${encodeURIComponent(`/listing/${id}?${searchParams.toString()}`)}`;
      return false;
    }

    if (isListingOwner) {
      toast.error('Vous ne pouvez pas réserver votre propre logement.');
      return false;
    }

    if (isHost && !isListingOwner) {
      toast.error('Basculez en mode locataire pour réserver ce logement.');
      return false;
    }

    if (!canBook) {
      if (isVerificationPending(currentUser)) {
        toast.info('Dossier en cours de validation', {
          id: 'booking-account-pending',
          description: 'Votre dossier a bien été transmis à Haven. Vous pourrez réserver dès qu’un administrateur aura validé votre compte.',
          duration: 8000
        });
        return false;
      }
      setIsVerificationModalOpen(true);
      return false;
    }

    return true;
  };

  const handleSeriesClick = () => {
    if (!availabilityReady || availabilityError) { toast.error('La disponibilité doit être vérifiée avant de réserver.'); return; }
    if (!seriesStays || seriesStays.length < 2 || !passesBookingGate()) return;
    setBookAsSeries(true);
    setIsBookingOpen(true);
    trackStep('booking_start');
  };

  const handleBookClick = async () => {
    setBookAsSeries(false);
    if (!availabilityReady || availabilityError) { toast.error('La disponibilité doit être vérifiée avant de réserver.'); return; }
    try {
      const fresh = await apiService.availability.getByListingId(listing!.id);
      setAvailability(fresh);
      if (!activeRoom || !isRoomAvailableForStay(activeRoom, listing!, fresh, startDate, endDate)) { toast.error('Cette chambre est indisponible aux dates choisies.'); return; }
    } catch { setAvailabilityReady(false); toast.error('Impossible de vérifier la disponibilité. Réessayez.'); return; }
    if (!isBookableStay(startDate, endDate)) {
      toast.error('La date d’arrivée doit être aujourd’hui ou ultérieure.');
      return;
    }
    if (!activeRoomIsAvailable) {
      toast.error('Cette chambre n’est pas disponible pour les dates sélectionnées.');
      return;
    }
    if (!passesBookingGate()) return;

    if (activeRoom && nights < requiredNightsForStay(activeRoom, listing, availability, startDate, endDate)) {
      toast.error(`Ce logement nécessite un séjour minimum de ${minimumNights(listing.minStay)} nuits.`);
      return;
    }

    setIsBookingOpen(true);
    trackStep('booking_start');
  };

  const handleDateSelect = (start: string, end: string) => {
    const next = new URLSearchParams(searchParams);
    if (start) next.set('start', start); else next.delete('start');
    if (end) next.set('end', end); else next.delete('end');
    setSearchParams(next, { replace: true });
  };

  const handleShare = async () => {
    const result = await shareOrCopy({
      title: `${listing.title} | HAVEN`,
      text: `Découvrez ${listing.title}, une colocation à ${listing.city}.`,
      url: window.location.href
    });

    if (result === 'shared') toast.success('Annonce partagée !');
    if (result === 'copied') toast.success('Lien de l’annonce copié.');
    if (result === 'unavailable') toast.error('Partage impossible : copiez le lien depuis la barre d’adresse.');
  };

  const handleFavorite = async () => {
    const returnTo = `/listing/${id}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    if (!currentUser) {
      window.location.hash = `/login?redirect=${encodeURIComponent(returnTo)}`;
      return;
    }

    const wasFavorite = currentUser.favorites?.includes(listing.id) ?? false;
    setIsFavoriteUpdating(true);
    try {
      await apiService.users.toggleFavorite(currentUser.id, listing.id);
      await refreshUser();
      toast.success(wasFavorite ? 'Annonce retirée de vos favoris.' : 'Annonce ajoutée à vos favoris.');
    } catch (error) {
      console.error('Erreur lors de la mise à jour des favoris', error);
      toast.error(userFacingErrorMessage(error));
    } finally {
      setIsFavoriteUpdating(false);
    }
  };

  const handleSaveBlockedDates = async (dates: string[]) => {
    if (!listing) return;

    try {
      // Only the dates change: no full re-validation of the listing.
      await saveBlockedDates(listing.id, isBlockingWholeListing ? 'LISTING' : blockedRoom.id, dates);
      toast.success(isBlockingWholeListing
        ? 'Les indisponibilités du logement ont été mises à jour.'
        : `Les indisponibilités de ${blockedRoom.name} ont été mises à jour.`);
    } catch (e) {
      console.error(e);
      toast.error(userFacingErrorMessage(e));
    }
  };

  const nights = countNights(startDate, endDate);

  const listingPhotos = getListingPhotoUrls(listing);
  const viewablePhotos = listingPhotos.length ? listingPhotos : [listing.mainPhotoUrl];
  const photoButtonClass = 'relative block h-full w-full cursor-pointer overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white';
  const isFavorite = currentUser?.favorites?.includes(listing.id) ?? false;
  const selectedRecurringIndex = recurringMatch?.periods.findIndex(period => period.stay?.start === startDate && period.stay?.end === endDate) ?? -1;
  const selectedRecurringPeriod = selectedRecurringIndex >= 0 ? recurringMatch?.periods[selectedRecurringIndex] : undefined;
  const selectedRecurringPrice = selectedRecurringPeriod && activeRoomIsAvailable
    ? activeRoom.pricePerDay * nights + (listing.cleaningFee || 0) + serviceFee(activeRoom.pricePerDay * nights) : null;
  // Each available period keeps the room being viewed when it is free, otherwise its cheapest free room.
  const seriesStays = recurringMatch?.periods.flatMap(period => {
    if (!period.stay) return [];
    const rooms = listing.rooms.filter(item => period.roomIds.includes(item.id));
    const chosen = rooms.find(item => item.id === activeRoom?.id) || [...rooms].sort((a, b) => a.pricePerDay - b.pricePerDay)[0];
    return chosen ? [{ room: chosen, startDate: period.stay.start, endDate: period.stay.end }] : [];
  }) ?? [];
  const canBookSeries = seriesStays.length > 1 && availabilityReady && !availabilityError;
  // Every stay is estimated with the room the series will book (same rule as the booking summary), so the amounts
  // shown here are the ones the tenant will pay.
  const seriesRoomByStart = new Map(seriesStays.map(stay => [stay.startDate, stay.room]));
  const seriesStayPrice = (room: { pricePerDay: number }, start: string, end: string) => {
    const base = room.pricePerDay * countNights(start, end);
    return base + (listing.cleaningFee || 0) + serviceFee(base);
  };
  const paymentSchedule = recurringMatch ? recurringPaymentSchedule(recurringMatch.periods.flatMap((period, index) => {
    if (!period.stay || period.total === null) return [];
    const room = seriesRoomByStart.get(period.stay.start);
    const amount = index === selectedRecurringIndex && selectedRecurringPrice !== null ? selectedRecurringPrice : room ? seriesStayPrice(room, period.stay.start, period.stay.end) : period.total;
    return [{ index, ...period.stay, amount }];
  })) : null;

  return (
    <>
      <div className="pt-4 md:pt-8 pb-40 md:pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          {/* Swipeable gallery on phones; every photo remains available. */}
          <div className="mb-6 flex snap-x snap-mandatory overflow-x-auto rounded-3xl md:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="region" aria-label="Photos du logement, faites défiler pour voir les suivantes" tabIndex={0}>
            {viewablePhotos.map((photo, index, photos) => <figure key={`${index}-${photo}`} className="relative w-full shrink-0 snap-center"><button type="button" aria-label={`Agrandir la photo ${index + 1} sur ${photos.length}`} className={photoButtonClass} onClick={() => setLightboxIndex(index)}><img src={photo} alt={`Photo ${index + 1} du logement`} className="aspect-[4/3] w-full object-cover" loading={index === 0 ? 'eager' : 'lazy'} /></button><figcaption className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-haven-navy/70 px-3 py-1 text-xs font-bold text-white">{index + 1} / {photos.length}</figcaption></figure>)}
          </div>
          {/* Gallery */}
          <div className="hidden md:grid grid-cols-2 gap-4 h-[500px] rounded-3xl overflow-hidden mb-8">
            <button type="button" aria-label={`Agrandir la photo 1 sur ${viewablePhotos.length}`} className={photoButtonClass} onClick={() => setLightboxIndex(0)}>
              <img src={viewablePhotos[0]} alt="Photo principale du logement" className="absolute inset-0 w-full h-full object-cover" />
            </button>
            <div className="grid grid-cols-2 gap-4">
               {listingPhotos.slice(1).length > 0 ? (
                  listingPhotos.slice(1).map((url, i) => (
                    <button key={`${i}-${url}`} type="button" aria-label={`Agrandir la photo ${i + 2} sur ${listingPhotos.length}`} className={photoButtonClass} onClick={() => setLightboxIndex(i + 1)}>
                      <img src={url} alt={`Photo ${i + 2} du logement`} className="absolute inset-0 w-full h-full object-cover" />
                      {i === listingPhotos.slice(1).length - 1 && (
                        <span className="absolute inset-0 bg-black/40 flex items-center justify-center text-white font-bold hover:bg-black/50 transition-colors">
                          {listingPhotos.length} photo{listingPhotos.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </button>
                  ))
               ) : (
                  <div className="bg-gray-200 w-full h-full flex items-center justify-center text-gray-500">Plus de photos bientôt</div>
               )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
            {/* Main Info */}
            <div className="lg:col-span-2">
              <div className="flex flex-wrap justify-between items-start gap-3 mb-6">
                <div>
                  <h1 className="font-heading font-normal text-2xl sm:text-3xl md:text-4xl text-haven-ink mb-2">{listing.title}</h1>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-600">
                    <span className="flex items-center gap-1"><MapPin size={16}/> {listing.city}{listing.neighborhood?.trim() ? ` · ${listing.neighborhood.trim()}` : ''}</span>
                    <span className="flex items-center gap-1"><Star size={16} className="text-haven-red fill-haven-red"/> {listing.reviewsCount ? `${listing.rating} (${listing.reviewsCount} avis)` : 'Nouveau'}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="p-3 rounded-full border border-gray-200 hover:bg-gray-50 text-haven-ink" title="Signaler cette annonce" aria-label="Signaler cette annonce" onClick={() => { if (currentUser) setIsReportModalOpen(true); else window.location.hash = `/login?redirect=${encodeURIComponent(`/listing/${id}?${searchParams.toString()}`)}`; }}><AlertCircle size={20} aria-hidden="true" /></button>
                  <button type="button" onClick={handleShare} aria-label="Partager cette annonce" title="Partager cette annonce" className="p-3 rounded-full border border-gray-200 hover:bg-gray-50 text-haven-ink"><Share size={20}/></button>
                  <button type="button" onClick={handleFavorite} disabled={isFavoriteUpdating} aria-label={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} title={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} className={`p-3 rounded-full border border-gray-200 hover:bg-gray-50 text-haven-ink disabled:cursor-wait ${isFavorite ? 'bg-haven-red/5 text-haven-red border-haven-red/20' : ''}`}>
                    {isFavoriteUpdating ? <Loader2 size={20} className="animate-spin" /> : <Heart size={20} className={isFavorite ? 'fill-current' : ''}/>}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 py-6 border-y border-gray-100 mb-8">
                 <div className="flex flex-col items-center">
                    <span className="font-bold text-haven-ink">{listing.totalRooms}</span>
                    <span className="text-sm text-gray-500">Chambres</span>
                 </div>
                 <div className="w-px h-10 bg-gray-200"></div>
                 <div className="flex flex-col items-center">
                    <span className="font-bold text-haven-ink">{listing.surface}m²</span>
                    <span className="text-sm text-gray-500">Surface</span>
                 </div>
                 <div className="w-px h-10 bg-gray-200"></div>
                 <div className="flex flex-col items-center">
                    <span className="font-bold text-haven-ink">{listing.type === 'HOUSE' ? 'Maison' : 'Appartement'}</span>
                    <span className="text-sm text-gray-500">Type</span>
                 </div>
              </div>

              <div className="mb-10">
                <h2 className="font-heading font-normal text-xl mb-4">À propos du logement</h2>
                <div className="prose prose-slate max-w-none prose-h1:text-2xl sm:prose-h1:text-4xl prose-h2:text-xl sm:prose-h2:text-2xl
                  prose-p:text-gray-600 prose-p:leading-relaxed prose-p:mb-4 prose-p:mt-0
                  prose-li:text-gray-600 prose-li:my-0.5
                  prose-ul:list-disc prose-ul:pl-5 prose-ul:mb-4
                  prose-ol:list-decimal prose-ol:pl-5 prose-ol:mb-4
                  prose-strong:text-haven-ink prose-strong:font-bold
                  break-words">
                  <ReactMarkdown>
                    {listing.description.replace(/\n/g, '  \n')}
                  </ReactMarkdown>
                </div>
              </div>

              <section className="mb-10 grid sm:grid-cols-2 gap-4" aria-label="Localisation et accès au logement">
                <div className="rounded-3xl border border-gray-100 bg-haven-cream/50 p-6">
                  <MapPin size={22} className="text-haven-red mb-4" />
                  <h2 className="font-heading font-normal text-xl mb-3">Le quartier</h2>
                  <p className="font-bold text-haven-ink">{listing.neighborhood?.trim() || listing.city}</p>
                  {listing.neighborhood?.trim() && <p className="text-sm text-gray-600 mt-1">{listing.city}</p>}
                  <p className="text-sm text-gray-500 mt-3">{listing.neighborhood?.trim() ? 'L’adresse exacte est communiquée après confirmation de la réservation.' : 'Le propriétaire n’a pas encore précisé le quartier. L’adresse exacte est communiquée après confirmation de la réservation.'}</p>
                </div>
                <div className="rounded-3xl border border-gray-100 bg-white p-6">
                  <Lock size={22} className="text-haven-red mb-4" />
                  <h2 className="font-heading font-normal text-xl mb-3">Arrivée et accès</h2>
                  <p className="font-bold text-haven-ink">{listing.arrivalMethod && ARRIVAL_METHODS[listing.arrivalMethod] || 'Modalités d’accueil à préciser avec le propriétaire'}</p>
                  <dl className="mt-4 space-y-2 text-sm text-gray-600">
                    <div className="flex justify-between gap-3"><dt>Arrivée à partir de</dt><dd className="font-bold text-haven-ink">{listing.checkInTime || '15:00'}</dd></div>
                    <div className="flex justify-between gap-3"><dt>Départ avant</dt><dd className="font-bold text-haven-ink">{listing.checkOutTime || '11:00'}</dd></div>
                  </dl>
                  <p className="text-sm text-gray-500 mt-4">Les consignes d’entrée sont communiquées 72 h avant l’arrivée, ou dès confirmation si vous réservez plus tard.</p>
                </div>
              </section>

              {listing.id && <HostStatusBadge listingId={listing.id} />}
              <div className="mb-10"><CleaningPolicyNotice /></div>

              {owner && (
                <div className="mb-10 p-4 sm:p-6 bg-white rounded-3xl border border-gray-100 shadow-sm flex flex-wrap items-center gap-4">
                  <Link to={`/profile/${owner.id}`} className="flex-shrink-0">
                    <div className="relative">
                      <UserAvatar user={owner} alt={owner.firstName} className="h-20 w-20 border-2 border-white text-2xl shadow-md transition-transform hover:scale-105" />
                      {owner.status === 'APPROVED' && (
                        <div className="absolute -bottom-1 -right-1 bg-green-500 text-white p-1 rounded-full border-2 border-white shadow-sm">
                          <ShieldCheck size={12} />
                        </div>
                      )}
                    </div>
                  </Link>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-bold text-haven-ink text-lg">Propriétaire : {owner.firstName}</h3>
                      {owner.status === 'APPROVED' && (
                        <span className="flex items-center gap-1 text-[11px] font-bold text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                          Vérifié
                        </span>
                      )}
                    </div>
                    {/* Only the owner's own words: no invented introduction when they wrote none. */}
                    {owner.bio && <p className="text-sm text-gray-500 mb-3 line-clamp-2">{owner.bio}</p>}
                    <Link to={`/profile/${owner.id}`}>
                      <Button variant="outline" size="sm">Voir le profil</Button>
                    </Link>
                  </div>
                </div>
              )}

              <div className="mb-10">
                <h2 className="font-heading font-normal text-xl mb-4">Équipements du logement</h2>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  {/* Haven standards first, then the owner's choices: one single style, no unexplained difference. */}
                  {[...new Set(['Cuisine équipée', 'Ménage hebdomadaire', ...listing.amenities])].map(item => (
                    <div key={item} className="flex items-center gap-3 text-gray-700">
                      <div className="shrink-0 w-8 h-8 rounded-lg bg-green-50 text-green-700 flex items-center justify-center">
                        <Check size={16} aria-hidden="true" />
                      </div>
                      {item}
                    </div>
                  ))}
                </div>
              </div>

              <div className="mb-10">
                <h2 id="listing-rooms" className="scroll-mt-24 font-heading font-normal text-xl mb-6">Chambres</h2>
                <div className="space-y-4">
                  {listing.rooms.map(room => {
                    const roomAvailable = isRoomAvailable(room);
                    const roomIsSelected = selectedRoomId === room.id || (!selectedRoomId && room.id === activeRoom.id);
                    return (
                    <div
                      key={room.id}
                      role="radio"
                      tabIndex={roomAvailable ? 0 : -1}
                      aria-checked={roomIsSelected}
                      onKeyDown={event => { if (roomAvailable && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); setSelectedRoomId(room.id); } }}
                      aria-disabled={!roomAvailable}
                      className={`border rounded-2xl p-4 flex flex-col md:flex-row gap-6 items-center transition-all ${!roomAvailable ? 'bg-gray-50 cursor-not-allowed' : 'cursor-pointer'} ${roomIsSelected ? 'border-haven-navy ring-1 ring-haven-navy bg-blue-50/50' : 'border-gray-200'} hover:border-haven-navy/30`}
                      onClick={() => { if (roomAvailable) setSelectedRoomId(room.id); }}
                    >
                      <div className="w-full md:w-48 h-32 rounded-xl overflow-hidden flex-shrink-0">
                        <img src={room.photoUrl} className="w-full h-full object-cover" alt={room.name} />
                      </div>
                      <div className="flex-1 w-full text-left">
                        <div className="flex flex-wrap justify-between items-start gap-2 mb-2">
                          <h3 className="font-bold text-lg text-haven-ink">{room.name}</h3>
                          {!availabilityReady ? <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded text-xs font-bold">{availabilityError ? 'Vérification impossible' : 'Vérification…'}</span> : roomAvailable ?
                            <span className="bg-green-100 text-green-700 px-2 py-1 rounded text-xs font-bold">Disponible</span> :
                            <span className="bg-gray-200 text-gray-600 px-2 py-1 rounded text-xs font-bold">Indisponible pour vos dates</span>
                          }
                        </div>
                        <div className="flex flex-wrap gap-3 text-[11px] text-gray-500 mb-3">
                           <span className="flex items-center gap-1 font-bold bg-gray-100 px-2 py-0.5 rounded-full"><Layout size={12}/> {room.size}m²</span>
                           <span className="flex items-center gap-1 font-bold bg-gray-100 px-2 py-0.5 rounded-full"><Users size={12}/> {room.bedSize === 'Single' ? 'Lit simple' : room.bedSize === 'Queen' ? 'Lit queen' : room.bedSize === 'King' ? 'Lit king' : 'Lit double'}</span>
                           <span className="flex items-center gap-1 font-bold bg-gray-100 px-2 py-0.5 rounded-full">{room.hasPrivateBath ? 'SDB Privée' : 'SDB Partagée'}</span>
                           {room.hasDesk && <span className="flex items-center gap-1 font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full"><Maximize2 size={12}/> Bureau</span>}
                           {room.hasLock && <span className="flex items-center gap-1 font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full"><Lock size={12}/> Verrou porte</span>}
                           {room.hasWardrobe && <span className="flex items-center gap-1 font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full"><Archive size={12}/> Armoire / dressing</span>}
                        </div>
                        <div className="flex justify-between items-center mt-2">
                          <div>
                            <span className="font-bold text-xl text-haven-ink">{room.pricePerDay}€</span>
                            <span className="text-gray-500 text-sm"> / nuit</span>
                          </div>
                          <div className={`w-6 h-6 rounded-full border flex items-center justify-center ${roomIsSelected ? 'bg-haven-navy border-haven-navy' : 'border-gray-300'}`}>
                            {roomIsSelected && <div className="w-2 h-2 bg-white rounded-full"></div>}
                          </div>
                        </div>
                      </div>
                    </div>
                  )})}
                </div>
              </div>

              {!isListingOwner && (
                <section className="mb-10 rounded-3xl border border-gray-200 bg-gray-50/70 p-5 sm:p-6" aria-labelledby="housemates-heading" aria-live="polite">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-gray-200 bg-white text-haven-ink">
                      <Users size={19} strokeWidth={1.8} />
                    </div>
                    <div>
                      <h2 id="housemates-heading" className="font-heading text-lg font-normal text-haven-ink">Avec qui partagerez-vous le logement ?</h2>
                      <p className="mt-1 text-sm leading-relaxed text-gray-500">Un aperçu des personnes présentes aux dates de votre séjour.</p>
                    </div>
                  </div>

                  {!isBookableStay(startDate, endDate) ? (
                    <div className="mt-5 rounded-2xl border border-dashed border-gray-200 bg-white px-4 py-4 text-sm text-gray-600">
                      <p>Choisissez vos dates pour découvrir les profils des autres colocataires.</p>
                      <button type="button" onClick={() => calendarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="mt-2 font-bold text-haven-ink underline underline-offset-4 hover:text-haven-red">Voir le calendrier</button>
                    </div>
                  ) : !currentUser ? (
                    <div className="mt-5 rounded-2xl border border-gray-200 bg-white px-4 py-4 text-sm text-gray-600">
                      <p>Connectez-vous pour voir les profils des colocataires présents aux mêmes dates.</p>
                      <Link to={`/login?redirect=${encodeURIComponent(`/listing/${id}?${searchParams.toString()}`)}`} className="mt-2 inline-block font-bold text-haven-ink underline underline-offset-4 hover:text-haven-red">Se connecter</Link>
                    </div>
                  ) : isHousematesLoading ? (
                    <div className="mt-5 flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" /> Recherche des profils disponibles…</div>
                  ) : housematesError ? (
                    <p className="mt-5 text-sm text-haven-red">L’aperçu des profils est momentanément indisponible.</p>
                  ) : housemates.length === 0 ? (
                    <p className="mt-5 rounded-2xl border border-gray-200 bg-white px-4 py-4 text-sm text-gray-600">Aucun autre colocataire confirmé pour ces dates.</p>
                  ) : (
                    <>
                      <div className="mt-5 grid gap-3 sm:grid-cols-2">
                        {housemates.slice(0, 4).map(housemate => (
                          // The roommate's own card (16 December 2026): picture or initials, first name, age, activity, interests.
                          <Link key={housemate.id} to={`/profile/${housemate.id}`} className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white transition-shadow hover:shadow-md">
                            <div className="h-10 bg-haven-navy" aria-hidden="true" />
                            <div className="-mt-7 flex min-w-0 flex-1 flex-col px-4 pb-4">
                              <UserAvatar user={housemate} className="h-14 w-14 border-[3px] border-white font-heading text-xl" />
                              <p className="mt-2 truncate font-heading text-lg text-haven-ink">{housemate.firstName}{housemate.age ? `, ${housemate.age} ans` : ''}</p>
                              {housemate.activity && <p className="flex min-w-0 items-center gap-1.5 text-sm text-gray-600"><GraduationCap size={14} className={`shrink-0 text-haven-red ${/^Étudiant|^En formation/.test(housemate.activity) ? '' : 'hidden'}`} aria-hidden="true" /><span className="truncate">{housemate.activity}</span></p>}
                              {!!housemate.interests?.length && <div className="mt-3 flex flex-wrap gap-1.5">
                                {housemate.interests.slice(0, 4).map(interest => { const Icon = interestIcon(interest); return <span key={interest} className="inline-flex items-center gap-1 rounded-full bg-haven-sand px-2.5 py-1 text-xs text-haven-ink"><Icon size={12} className="text-haven-red" aria-hidden="true" />{interest}</span>; })}
                                {housemate.interests.length > 4 && <span className="rounded-full bg-haven-sand px-2.5 py-1 text-xs text-gray-500">+{housemate.interests.length - 4}</span>}
                              </div>}
                              <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs">
                                <span className={`rounded-full px-2.5 py-1 font-semibold ${housemate.coverage === 'FULL' ? 'bg-haven-blush text-haven-red' : 'bg-gray-100 text-gray-600'}`}>{housemate.coverage === 'FULL' ? 'Présent tout votre séjour' : 'Quelques nuits en commun'}</span>
                                <span className="font-semibold text-haven-navy group-hover:underline">Voir le profil</span>
                              </div>
                            </div>
                          </Link>
                        ))}
                      </div>
                      {housemates.length > 4 && <p className="mt-3 text-sm text-gray-500">Et {housemates.length - 4} autre{housemates.length - 4 > 1 ? 's' : ''} colocataire{housemates.length - 4 > 1 ? 's' : ''}.</p>}
                    </>
                  )}
                  <p className="mt-4 text-xs text-gray-400">Seuls les colocataires avec une réservation confirmée aux mêmes dates apparaissent ici.</p>
                </section>
              )}

              {/* CALENDAR SECTION */}
              <div ref={calendarRef} className="mb-10 scroll-mt-24">
                <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
                  <h2 className="font-heading font-normal text-xl flex items-center gap-2">
                    <Calendar size={24} className="text-haven-ink"/>
                    Disponibilités
                  </h2>
                  {isListingOwner && (
                    <div className="bg-haven-red/10 text-haven-red px-3 py-1 rounded-full text-xs font-bold border border-haven-red/20">
                      Mode Gestion Immobilière active
                    </div>
                  )}
                </div>

                {isListingOwner ? (
                  <div className="mb-6 space-y-4">
                    <p className="text-gray-500 text-sm italic">
                      Choisissez la portée du blocage avant de sélectionner les dates. Les périodes réservées restent visibles, sans afficher les données personnelles des locataires.
                    </p>
                    <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4 sm:flex sm:items-end sm:justify-between sm:gap-5">
                      <div>
                        <p className="text-[11px] font-bold text-gray-400">Bloquer pour</p>
                        <p className="mt-1 text-sm font-bold text-haven-ink">
                          {isBlockingWholeListing ? 'Tout le logement' : blockedRoom.name}
                        </p>
                      </div>
                      <div className="mt-3 flex flex-col gap-2 sm:mt-0 sm:flex-row">
                        <button
                          type="button"
                          onClick={() => setBlockTarget('LISTING')}
                          className={`rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${isBlockingWholeListing ? 'bg-haven-navy text-white shadow-sm' : 'bg-white text-haven-ink border border-gray-200 hover:border-haven-navy/40'}`}
                        >
                          Tout le logement
                        </button>
                        <label className="sr-only" htmlFor="blocking-room">Choisir une chambre à bloquer</label>
                        <select
                          id="blocking-room"
                          value={blockTarget === 'LISTING' ? '' : blockTarget}
                          onChange={(event) => event.target.value && setBlockTarget(event.target.value)}
                          className={`rounded-xl border px-4 py-2.5 text-sm font-bold outline-none transition-colors ${!isBlockingWholeListing ? 'border-haven-red bg-white text-haven-red' : 'border-gray-200 bg-white text-haven-ink focus:border-haven-navy'}`}
                        >
                          <option value="" disabled>Une chambre précise</option>
                          {listing.rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-gray-500 mb-6 text-sm">
                    Sélectionnez vos dates pour <span className="font-bold text-haven-ink">{activeRoom.name}</span>.
                    Séjour minimum : <span className="font-bold text-haven-ink">{listing.minStay} nuits</span>{listing.allowGapStays !== false && ', ou moins pour remplir un trou entre deux séjours'}.
                    Les jours réservés sont indiqués sur le calendrier.
                  </p>
                )}

                <ListingCalendar
                  key={isListingOwner ? blockTarget : activeRoom.id}
                  activeRoomBookings={calendarBookings}
                  allHouseBookings={allHouseBookings}
                  selectedStart={startDate}
                  selectedEnd={endDate}
                  recurringStays={recurringMatch?.periods.map((period, index) => ({ ...(period.stay || period.requested), label: `Séjour ${index + 1}`, available: Boolean(period.stay) }))}
                  onDateSelect={handleDateSelect}
                  isOwner={isListingOwner}
                  blockedDates={isBlockingWholeListing ? (listing.blockedDates || []) : (blockedRoom.blockedDates || [])}
                  listingBlockedDates={isBlockingWholeListing ? [] : (listing.blockedDates || [])}
                  blockTargetLabel={calendarTargetLabel}
                  onSaveBlockedDates={handleSaveBlockedDates}
                />

              </div>

              {/* REVIEWS SECTION */}
              <div className="mb-10 pt-10 border-t border-gray-100">
                <div className="flex items-center justify-between mb-8">
                  <h2 className="font-heading font-normal text-2xl text-haven-ink flex items-center gap-2">
                    <Star size={24} className="text-haven-red fill-haven-red"/>
                    Avis de la communauté
                  </h2>
                  <div className="text-right">
                    <div className="text-2xl font-bold text-haven-ink">{listing.rating} / 5</div>
                    <div className="text-xs text-gray-500">{listing.reviewsCount} avis vérifiés</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {isReviewsLoading ? (
                    <div className="col-span-full py-12 text-center">
                      <Loader2 className="animate-spin mx-auto text-haven-ink mb-4" />
                      <p className="text-gray-500 font-medium italic">CHARGEMENT DES AVIS VÉRIFIÉS...</p>
                    </div>
                  ) : reviews.length > 0 ? (
                    reviews.map((review, idx) => (
                      <div key={idx} className="bg-haven-cream/30 p-8 rounded-[2rem] border border-gray-100 hover:shadow-premium transition-all">
                        <div className="flex items-center gap-4 mb-6">
                           <div className="relative">
                              <UserAvatar user={{ firstName: String(review.authorName || '').split(' ')[0], lastName: String(review.authorName || '').split(' ')[1] || '', avatarUrl: review.authorAvatarUrl }} className="h-14 w-14 border-2 border-white text-lg shadow-sm" />
                              <div className="absolute -bottom-1 -right-1 bg-green-500 text-white p-0.5 rounded-full border-2 border-white">
                                <ShieldCheck size={10} />
                              </div>
                           </div>
                           <div className="text-left">
                              <h4 className="font-bold text-haven-ink">{review.authorName}</h4>
                              <div className="flex gap-0.5 text-haven-red">
                                {[...Array(5)].map((_, i) => (
                                  <Star key={i} size={12} className={i < review.rating ? 'fill-haven-red' : 'text-gray-200'} />
                                ))}
                              </div>
                           </div>
                           <span className="ml-auto text-[11px] text-gray-400 font-bold uppercase tracking-tight">
                              {new Date(review.createdAt).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' })}
                           </span>
                        </div>
                        <p className="text-gray-600 text-sm leading-relaxed italic line-clamp-4">
                           "{review.comment}"
                        </p>
                        {/* Lot 8: the owner can contest a review of their home; Haven examines it in the support. */}
                        {currentUser && listing && currentUser.id === listing.ownerId && review.id && <ContestReview reviewId={review.id} />}
                      </div>
                    ))
                  ) : (
                    <div className="col-span-full py-12 text-center bg-gray-50 rounded-3xl border border-dashed border-gray-200">
                      <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto mb-4 text-gray-300">
                        <Star size={32} />
                      </div>
                      <p className="text-gray-500 font-medium">Aucun avis pour le moment sur ce logement.</p>
                      <p className="text-gray-400 text-sm mt-1">Les avis sont postés par les locataires à la fin de leur séjour.</p>
                    </div>
                  )}
                </div>

                <div className="mt-8 text-center">
                  <Button variant="outline">Voir tous les avis</Button>
                </div>
              </div>
            </div>

            {/* Sticky Sidebar */}
            {!isListingOwner && (
              <div className="lg:col-span-1">
                <div className="sticky top-24 bg-white p-6 rounded-3xl shadow-card border border-gray-100">
                  <h3 className="font-heading font-normal text-xl mb-4">{recurringPeriods.length > 1 ? 'Préparer vos séjours' : <>Réserver <span className="text-haven-red">{activeRoom.name}</span></>}</h3>
                  {recurringPeriods.length > 1 && <p className="mb-4 text-sm text-gray-500">{activeRoom.name} · {selectedRecurringIndex >= 0 ? `séjour ${selectedRecurringIndex + 1} sélectionné` : 'dates sélectionnées'}</p>}

                  {recurringPeriods.length < 2 && <><div
                    className="bg-haven-cream p-4 rounded-xl mb-4 cursor-pointer hover:bg-haven-cream/80 transition-colors border border-transparent hover:border-haven-navy/20"
                    onClick={() => calendarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                  >
                    <p className="text-sm font-medium text-gray-500 mb-2">{recurringPeriods.length > 1 ? 'Dates de ce séjour' : 'Dates souhaitées'}</p>
                    <div className="flex flex-col gap-2">
                      <div className="flex justify-between items-center bg-white p-2 rounded border border-gray-200">
                        <span className="text-xs text-gray-400">Arrivée</span>
                        <span className="font-medium text-sm text-haven-ink">{startDate ? new Date(startDate).toLocaleDateString() : '-'}</span>
                      </div>
                      <div className="flex justify-between items-center bg-white p-2 rounded border border-gray-200">
                        <span className="text-xs text-gray-400">Départ</span>
                        <span className="font-medium text-sm text-haven-ink">{endDate ? new Date(endDate).toLocaleDateString() : '-'}</span>
                      </div>
                    </div>
                    {availabilityReady && isBookableStay(startDate, endDate) && isGapStay(activeRoom, listing, availability, startDate, endDate) && <p className="mt-2 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800">Créneau court entre deux séjours : ces dates remplissent exactement un trou du calendrier, le minimum de {minimumNights(listing.minStay)} nuits ne s’applique pas.</p>}
                  </div>

                  <div className="space-y-3 mb-6 text-left">
                    <div className="flex justify-between text-sm text-gray-600">
                      <span>{activeRoom.pricePerDay}€ x {nights} nuit(s)</span>
                      <span>{activeRoom.pricePerDay * (nights)}€</span>
                    </div>
                    <div className="flex justify-between text-sm text-gray-600">
                      <span>Forfait ménage (par location)</span>
                      <span>{listing.cleaningFee}€</span>
                    </div>
                    <div className="flex justify-between text-sm text-gray-600">
                      <span>Frais HAVEN (15%)</span>
                      <span>{serviceFee(activeRoom.pricePerDay * (nights))}€</span>
                    </div>
                    <div className="h-px bg-gray-200 my-2"></div>
                    <div className="flex justify-between font-bold text-haven-ink text-lg">
                      <span>{recurringPeriods.length > 1 ? 'Total de ce séjour' : 'Total'}</span>
                      <span>{(activeRoom.pricePerDay * (nights)) + (listing.cleaningFee || 0) + serviceFee(activeRoom.pricePerDay * (nights))}€</span>
                    </div>
                  </div></>}

                  {paymentSchedule && <section className="mb-5" aria-label="Échéancier prévisionnel des séjours">
                    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold">Vos séjours et paiements</h4><span className="rounded-full bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">Prévisionnel</span></div>
                    <p className="mt-2 text-xs leading-relaxed text-gray-500">Cliquez sur un séjour pour le sélectionner et dérouler son détail. Premier séjour à la réservation ; suivants un mois avant l’arrivée. Si l’échéance est déjà passée, le règlement est immédiat.</p>
                    <ol className="mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
                      {paymentSchedule.entries.map(entry => <li key={entry.start}>
                        <button type="button" aria-pressed={entry.index === selectedRecurringIndex}
                          aria-expanded={entry.index === selectedRecurringIndex && expandedRecurringStay === entry.index}
                          aria-controls={`recurring-stay-detail-${entry.index}`}
                          onClick={() => {
                            setExpandedRecurringStay(entry.index === selectedRecurringIndex && expandedRecurringStay === entry.index ? null : entry.index);
                            if (entry.index !== selectedRecurringIndex) { setSelectedRoomId(null); handleDateSelect(entry.start, entry.end); }
                          }}
                          className={`w-full rounded-xl border p-3 text-left text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-haven-red ${entry.index === selectedRecurringIndex ? 'border-haven-navy bg-haven-navy/5' : 'border-gray-100 hover:border-haven-red'}`}>
                        <span className="sr-only">Sélectionner le séjour {entry.index + 1}. </span>
                        <div className="flex items-start justify-between gap-3"><span className="font-semibold">Séjour {entry.index + 1}</span><span className="flex shrink-0 items-center gap-2 font-bold">{recurringMoney(entry.amount)}<ChevronDown size={14} aria-hidden="true" className={`transition-transform ${entry.index === selectedRecurringIndex && expandedRecurringStay === entry.index ? 'rotate-180' : ''}`} /></span></div>
                        <p className="mt-1 text-gray-500">{recurringDate(entry.start)} → {recurringDate(entry.end)}</p>
                        <p className={`mt-2 font-medium ${entry.dueNow ? 'text-haven-ink' : 'text-gray-600'}`}>{entry.dueNow ? 'Prévu à la réservation' : `Prévu le ${recurringDate(entry.dueDate)}`}</p>
                        <p className="mt-1 text-[11px] text-gray-500">{entry.index === selectedRecurringIndex && selectedRecurringPrice !== null ? activeRoom.name : seriesRoomByStart.get(entry.start)?.name || 'Tarif dès · chambre à choisir'}</p>
                        </button>
                        <div id={`recurring-stay-detail-${entry.index}`} hidden={entry.index !== selectedRecurringIndex || expandedRecurringStay !== entry.index} className="mt-1 space-y-3 rounded-xl border border-gray-100 bg-gray-50 p-3 text-xs" role="region" aria-label={`Détail du séjour ${entry.index + 1}`}>
                          <div className="flex justify-between gap-3"><span>Arrivée</span><span>{recurringDate(entry.start)}</span></div>
                          <div className="flex justify-between gap-3"><span>Départ</span><span>{recurringDate(entry.end)}</span></div>
                          {entry.index === selectedRecurringIndex && <>
                            <div className="flex justify-between gap-3 border-t border-gray-200 pt-3"><span>{recurringMoney(activeRoom.pricePerDay)} × {nights} nuits</span><span>{recurringMoney(activeRoom.pricePerDay * nights)}</span></div>
                            <div className="flex justify-between gap-3"><span>Forfait ménage</span><span>{recurringMoney(listing.cleaningFee || 0)}</span></div>
                            <div className="flex justify-between gap-3"><span>Frais Haven (15 %)</span><span>{recurringMoney(Math.round(activeRoom.pricePerDay * nights * .15))}</span></div>
                            <div className="flex justify-between gap-3 border-t border-gray-200 pt-3 font-bold"><span>Total de ce séjour</span><span>{recurringMoney(selectedRecurringPrice ?? entry.amount)}</span></div>
                            {!activeRoomIsAvailable && <p className="text-haven-red">Cette chambre est indisponible : choisis une autre chambre pour confirmer le prix.</p>}
                          </>}
                        </div>
                      </li>)}
                    </ol>
                    {recurringMatch && recurringMatch.availableCount < recurringPeriods.length && <p className="mt-3 text-xs text-amber-800">Les périodes indisponibles sont exclues du total et de cet échéancier.</p>}
                    <dl className="mt-4 space-y-2 rounded-xl bg-haven-cream p-3 text-sm">
                      <div className="flex justify-between gap-3"><dt>Payé à la réservation</dt><dd className="font-bold">{recurringMoney(paymentSchedule.dueNow)}</dd></div>
                      <div className="flex justify-between gap-3 text-gray-500"><dt>Prélevé ensuite, avant chaque arrivée</dt><dd>{recurringMoney(paymentSchedule.later)}</dd></div>
                      <div className="flex justify-between gap-3 border-t border-gray-200 pt-2 font-bold"><dt>Total estimé</dt><dd>{recurringMoney(paymentSchedule.total)}</dd></div>
                    </dl>
                    <p className="mt-3 text-xs leading-relaxed text-gray-500">Frais inclus. Chaque séjour est chiffré avec la chambre indiquée (la même que celle que vous consultez quand elle est libre). Toutes vos dates sont bloquées dès le premier paiement. Les séjours suivants sont prélevés automatiquement un mois avant leur arrivée.</p>
                    <Link to="/reservation-recurrente" className="mt-2 inline-flex min-h-11 items-center text-xs text-haven-red underline underline-offset-4">Paiement, annulation et modification</Link>
                  </section>}

                  {recurringPeriods.length > 1 && <Button fullWidth size="lg" className="mb-3" onClick={handleSeriesClick} disabled={!canBookSeries}>
                    {!availabilityReady ? (availabilityError ? 'Vérification impossible' : 'Vérification…') : canBookSeries ? `Réserver mes ${seriesStays.length} séjours` : 'Moins de deux séjours disponibles'}
                  </Button>}
                  <Button fullWidth size="lg" variant={recurringPeriods.length > 1 ? 'outline' : 'primary'} onClick={handleBookClick} disabled={!activeRoomIsAvailable || !isBookableStay(startDate, endDate)}>
                    {!availabilityReady ? (availabilityError ? 'Vérification impossible' : 'Vérification…') : !startDate || !endDate ? 'Sélectionnez vos dates' : activeRoomIsAvailable ? recurringPeriods.length > 1 ? 'Réserver seulement ce séjour' : 'Réserver' : 'Indisponible'}
                  </Button>
                  {availabilityError && <p role="alert" className="mt-3 text-sm text-red-700">{availabilityError}</p>}
                  <p className="text-center text-xs text-gray-400 mt-4">{recurringPeriods.length > 1 ? 'Seul le premier séjour est payé à la réservation.' : "Vous ne serez débité qu'après validation"}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {!isListingOwner && <div className="haven-listing-actions fixed inset-x-0 z-30 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur-md md:hidden">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="min-w-0"><p className="truncate text-xs text-gray-500">{activeRoom.name}{recurringPeriods.length > 1 && selectedRecurringIndex >= 0 ? ` · séjour ${selectedRecurringIndex + 1}` : ''}</p><p className="text-sm font-bold text-haven-ink">{canBookSeries && paymentSchedule ? `${recurringMoney(paymentSchedule.dueNow)} à la réservation` : isBookableStay(startDate, endDate) ? `${activeRoom.pricePerDay * nights + (listing.cleaningFee || 0) + Math.round(activeRoom.pricePerDay * nights * .15)} € ${recurringPeriods.length > 1 ? 'ce séjour' : 'au total'}` : 'Choisissez vos dates'}</p></div>
          {canBookSeries ? <Button onClick={handleSeriesClick}>Réserver mes {seriesStays.length} séjours</Button> : <Button onClick={() => { if (!isBookableStay(startDate, endDate)) calendarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); else if (activeRoomIsAvailable) void handleBookClick(); else document.getElementById('listing-rooms')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
            {!isBookableStay(startDate, endDate) ? 'Voir les dates' : activeRoomIsAvailable ? recurringPeriods.length > 1 ? 'Réserver ce séjour' : 'Réserver' : 'Voir les chambres'}
          </Button>}
        </div>
      </div>}
      {lightboxIndex !== null && <PhotoLightbox photos={viewablePhotos} initialIndex={lightboxIndex} onClose={() => setLightboxIndex(null)} />}

      <BookingModal
        isOpen={isBookingOpen}
        onClose={() => setIsBookingOpen(false)}
        listing={listing}
        room={activeRoom}
        startDate={startDate}
        endDate={endDate}
        series={bookAsSeries ? seriesStays : undefined}
      />

      <AccountStatusOverlay
        isOpen={isVerificationModalOpen}
        onClose={() => setIsVerificationModalOpen(false)}
      />

      <ReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        targetId={listing.id}
        targetType="LISTING"
      />
    </>
  );
};

/** Shown when a home cannot be displayed: a loading problem (with « Réessayer ») or a home that is no longer online. */
function ListingUnavailable({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  return <div className="flex min-h-[60vh] items-center justify-center px-6 py-16">
    <div className="w-full max-w-md text-center">
      <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-haven-blush text-haven-red">
        {failed ? <AlertCircle size={28} aria-hidden="true" /> : <Home size={28} aria-hidden="true" />}
      </div>
      <h1 className="font-heading text-3xl font-normal text-haven-ink">{failed ? 'Le logement n’a pas pu s’afficher' : 'Ce logement n’est plus disponible'}</h1>
      <p className="mt-3 text-gray-500">{failed
        ? 'La connexion a été interrompue pendant le chargement. Réessayez dans un instant.'
        : 'L’annonce a peut-être été retirée par son propriétaire, ou le lien est incomplet. D’autres colocations vous attendent.'}</p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        {failed
          ? <Button onClick={onRetry}>Réessayer</Button>
          : <Link to="/search" className="inline-flex min-h-11 items-center justify-center rounded-full bg-haven-navy px-6 font-semibold text-white hover:bg-haven-navy-deep">Voir les logements</Link>}
        <Link to="/" className="inline-flex min-h-11 items-center justify-center rounded-full border border-gray-300 px-6 font-semibold text-haven-ink hover:bg-gray-100">Retour à l’accueil</Link>
      </div>
    </div>
  </div>;
}
