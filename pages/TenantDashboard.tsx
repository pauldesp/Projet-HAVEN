import { bookingReference } from '../services/bookingReference';
import { PageSkeleton } from '../components/PageSkeleton';
import { formatEuros } from '../services/money';
import { trackStep } from '../services/analyticsClient';
import { ScrollableRow } from '../components/ScrollableRow';
import { TenantDamageClaims, useDamageClaims } from '../components/DamageClaims';
import { installmentDateLabel, installmentDeadlineLabel, installmentState } from '../services/recurringInstallments';
import { useLanguage } from '../contexts/LanguageContext';
import { compactCheckinComments } from '../services/inventoryPayload';
import { bookingCategory } from '../services/bookingLifecycle';
import { ReservationInformation, ReservationInformationDisclosure, downloadPaymentReceipt } from '../components/ReservationInformation';
import { BookingCountdown } from '../components/BookingCountdown';
import { inventoryDocumentHtml } from '../services/inventoryDocument';
import { hasVerificationException } from '../services/verificationException';
import type { Incident } from '../types';
import { IncidentMonitor } from '../components/IncidentMonitor';
import { hasRequiredPhoneNumber, isVerificationPending } from '../services/profileVerification';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { Logo } from '../components/Logo';
import { Calendar, FileText, MessageCircle, Clock, CheckCircle, ClipboardCheck, Sparkles, MapPin, Heart, ShieldCheck, AlertTriangle, X, ChevronRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useListings } from '../contexts/ListingContext';
import { apiService } from '../services/api';
import { Booking, Listing, UserRole, AppDocument } from '../types';
import { InventoryModal } from '../components/InventoryModal';
import { ReviewModal } from '../components/ReviewModal';
import { ReportModal } from '../components/ReportModal';
import { AccountStatusOverlay } from '../components/AccountStatusOverlay';
import { CancellationModal } from '../components/CancellationModal';
import { toast } from 'sonner';
import { stayReviewDeadline } from '../services/reviewPolicy';
import { formatScheduledMoment, getInventoryTiming, stayLocalDate } from '../services/inventoryTiming';
import { OccupantBookingNote } from '../components/OccupantBookingNote';

export const TenantDashboard: React.FC = () => {
  const paymentReturnId = useRef(new URLSearchParams(window.location.search).get('booking') === 'pending' ? new URLSearchParams(window.location.search).get('id') : null);
  const navigate = useNavigate();
  const { tr } = useLanguage();
  const { currentUser } = useAuth();
  const { listings: allListings } = useListings();
  const [activeTab, setActiveTab] = useState<'UPCOMING' | 'HISTORY' | 'FAVORITES' | 'INCIDENTS'>('UPCOMING');
  const damageClaims = useDamageClaims(Boolean(currentUser?.id));
  const [clockNow, setClockNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setClockNow(new Date());
    const timer = setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  const [bookings, setBookings] = useState<(Booking & { listing?: Listing })[]>([]);
  const [favorites, setFavorites] = useState<Listing[]>([]);
  const [documents, setDocuments] = useState<AppDocument[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [reviewedBookingIds, setReviewedBookingIds] = useState<Set<string>>(() => new Set());
  const [isVerificationModalOpen, setIsVerificationModalOpen] = useState(false);
  const [cancellationBooking, setCancellationBooking] = useState<Booking | null>(null);

  const isApproved = Boolean(currentUser && hasVerificationException(currentUser)) || currentUser?.status === 'APPROVED' && currentUser.emailVerified === true && hasRequiredPhoneNumber(currentUser) && currentUser.identityVerified === true;
  const isSubmittedForReview = Boolean(currentUser && isVerificationPending(currentUser));
  const hasTenantDocuments = Boolean(currentUser?.documents?.idCard);
  const canBook = currentUser?.role === UserRole.ADMIN || (isApproved && (hasTenantDocuments || Boolean(currentUser && hasVerificationException(currentUser))));

  // Modal State
  const [inventoryState, setInventoryState] = useState<{
    isOpen: boolean;
    type: 'IN' | 'OUT';
    selectedBooking: (Booking & { listing?: Listing }) | null;
  }>({
    isOpen: false,
    type: 'IN',
    selectedBooking: null
  });

  const [reviewState, setReviewState] = useState<{
    isOpen: boolean;
    targetId: string;
    targetName: string;
    targetType: 'LISTING' | 'USER';
    bookingId: string;
  }>({
    isOpen: false,
    targetId: '',
    targetName: '',
    targetType: 'LISTING',
    bookingId: ''
  });

  const [tenantIncidents, setTenantIncidents] = useState<Incident[]>([]);
  const [incidentError, setIncidentError] = useState('');
  const [reportState, setReportState] = useState({
    isOpen: false,
    targetId: '',
    targetType: 'TECHNICAL' as any,
    listingId: '',
    bookingId: '',
    ownerId: ''
  });

  const [viewingDocument, setViewingDocument] = useState<AppDocument | null>(null);
  const [viewedReportHtml, setViewedReportHtml] = useState('');
  useEffect(() => {
    let active = true;
    setViewedReportHtml('');
    if (viewingDocument?.reportId) void apiService.inventory.getById(viewingDocument.reportId).then(report => {
      if (active && report) setViewedReportHtml(inventoryDocumentHtml(report, viewingDocument.title, { booking: bookings.find(item => item.id === report.bookingId), listing: allListings.find(item => item.id === bookings.find(booking => booking.id === report.bookingId)?.listingId), tenant: currentUser || undefined }));
    }).catch(() => toast.error('Impossible de charger cet état des lieux.'));
    return () => { active = false; };
  }, [viewingDocument, bookings, allListings, currentUser]);


  useEffect(() => {
    if (!currentUser) return;

    // Handle Stripe redirect result
    const handlePaymentResult = async () => {
      const params = new URLSearchParams(window.location.search);
      const bookingResult = params.get('booking');
      const bookingId = params.get('id');

      if (bookingResult === 'pending' && bookingId) {
        trackStep('payment_return');
        try {
          toast.info("Vérification du paiement en cours. Votre séjour apparaîtra comme confirmé dès validation du paiement.");

          // Clear query params without refreshing page
          const newUrl = window.location.pathname + window.location.hash;
          window.history.replaceState({}, '', newUrl);
        } catch (e) {
          console.error("Error handling payment return", e);
        }
      } else if (bookingResult === 'cancel' && bookingId) {
        toast.info('Paiement non finalisé. Vous pouvez réessayer depuis votre réservation tant que le délai n’est pas expiré.');
        const newUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, '', newUrl);
      }
    };

    handlePaymentResult();

    // 1. Listen to Documents (Real-time)
    const unsubscribeDocs = apiService.documents.listenToByUserId(currentUser.id, (userDocs) => {
      setDocuments(userDocs);
    });

    // 2. Fetch other data once
    let loadVersion = 0;
    const fetchOtherData = async (myBookings: Booking[]) => {
      if (paymentReturnId.current && myBookings.some(booking => booking.id === paymentReturnId.current && booking.status === 'CONFIRMED' && booking.paymentStatus === 'PAID')) {
        paymentReturnId.current = null;
        toast.success('Réservation confirmée ! Retrouvez votre séjour dans « Séjours à venir ».');
      }
      const version = ++loadVersion;
      setIsLoading(true);
      try {

        const myReviews = await apiService.reviews.getByAuthorId(currentUser.id).catch(() => []);
        if (version !== loadVersion) return;
        setReviewedBookingIds(new Set(myReviews.map((review: any) => review.bookingId).filter(Boolean)));
        const enrichedBookings = myBookings.map(b => ({
          ...b,
          listing: allListings.find(l => l.id === b.listingId)
        }));

        // Sort by proximity: upcoming first (sooner first), then past (recent first)
        const sortedBookings = enrichedBookings.sort((a, b) => {
          const dateA = new Date(a.startDate).getTime();
          const dateB = new Date(b.startDate).getTime();
          const now = Date.now();

          if (dateA >= now && dateB >= now) return dateA - dateB;
          if (dateA < now && dateB < now) return dateB - dateA;
          return dateA >= now ? -1 : 1;
        });

        setBookings(sortedBookings);

        if (currentUser.favorites && currentUser.favorites.length > 0) {
          const favListings = currentUser.favorites
            .map(id => allListings.find(l => l.id === id))
            .filter(l => !!l) as Listing[];
          setFavorites(favListings);
        }
      } catch (e) {
        console.error("Error fetching other tenant data", e);
      } finally {
        setIsLoading(false);
      }
    };

    const unsubscribeBookings = apiService.bookings.listenByParticipant(currentUser.id, 'TENANT', bookings => void fetchOtherData(bookings), () => {
      setIsLoading(false); toast.error('Impossible de charger les réservations. Actualisez la page.');
    });
    return () => {
      loadVersion++;
      unsubscribeBookings();
      unsubscribeDocs();
    };
  }, [currentUser, allListings]);

  const [isPayingBookingId] = useState<string | null>(null);

  const handleProceedToPayment = (booking: Booking) => {
    navigate(`/payment/${encodeURIComponent(booking.id)}`);
  };

  const handleBookingCancelled = (bookingId: string, cancellation: NonNullable<Booking['cancellation']>) => {
    setBookings(previous => previous.map(booking => booking.id === bookingId ? { ...booking, status: 'CANCELLED', cancellation } : booking));
    toast.success(cancellation.refundAmount > 0 ? `Séjour annulé. ${formatEuros(cancellation.refundAmount)} seront remboursés.` : 'Séjour annulé. Les dates ont été libérées.');
    // The cancelled stay leaves the list: back to the top instead of staying on the footer.
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleInventoryComplete = async (data: any) => {
    if (!inventoryState.selectedBooking || !currentUser) return;

    const bookingId = inventoryState.selectedBooking.id;
    const type = inventoryState.type;

    try {
      const reportId = `inv_${type.toLowerCase()}_${bookingId}`;
      const savedReport = await apiService.inventory.create({
        id: reportId, bookingId, tenantId: currentUser.id, ownerId: inventoryState.selectedBooking.ownerId,
        type, date: new Date().toISOString(), identityValidated: true, items: [],
        comments: type === 'IN' ? compactCheckinComments(JSON.stringify({ checkinVersion: data.checkinVersion, assessments: data.checkinAssessments })) : JSON.stringify({
          cleaningPolicyVersion: data.cleaningPolicyVersion, checklist: data.checklist, photos: data.photos, incident: data.incidentReport,
          earlyDeparture: data.isEarlyDeparture ? { reason: data.earlyDepartureReason, scheduledDepartureAt: data.scheduledDepartureAt } : undefined
        }),
        status: 'COMPLETED', roomRating: 0, houseRating: 0, cleanlinessRating: 0, signature: 'USER_SIGNED',
        ...(type === 'OUT' ? { isEarlyDeparture: Boolean(data.isEarlyDeparture), ...(data.earlyDepartureReason ? { earlyDepartureReason: data.earlyDepartureReason } : {}), scheduledDepartureAt: data.scheduledDepartureAt } : {})
      });
      setBookings(previous => previous.map(item => item.id !== bookingId ? item : { ...item, ...(type === 'IN' ? { checkInReportId: savedReport.id } : { checkOutReportId: savedReport.id }) }));
      if (type === 'OUT') {
        // Use the server's authoritative recording time.
        const completedAt = savedReport.date;
        setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, status: 'COMPLETED', completedAt: typeof completedAt === 'string' ? completedAt : new Date().toISOString() } : b));

        toast.success("Départ validé ! Vos documents sont disponibles dans « Mon compte ».");
      } else {
        // For IN inventory
        toast.success("État des lieux d'entrée validé. Bon séjour chez HAVEN !");
      }
    } catch (e) {
      console.error("Error finalizing inventory", e);
      throw e;
    }
  };

  const handleOpenInventory = (booking: Booking & { listing?: Listing }, type: 'IN' | 'OUT') => {
    const timing = getInventoryTiming(booking, booking.listing, type);
    if (booking.status !== 'CONFIRMED' || booking.paymentStatus !== 'PAID' || timing.isExpired) {
      toast.info('Ce séjour ne permet plus de réaliser cet état des lieux.'); return;
    }
    if (type === 'OUT' && (!booking.checkInReportId || booking.checkOutReportId || (!timing.isAvailable && !timing.isEarlyDeparture))) {
      toast.info(booking.checkOutReportId ? 'Le départ a déjà été validé.' : 'Le départ est accessible pendant le séjour, après validation de l’entrée.'); return;
    }
    if (type === 'IN') {
      const alreadyDone = Boolean(booking.checkInReportId) || documents.some(d => d.bookingId === booking.id && d.type === 'INVENTORY_IN');
      if (alreadyDone) {
        toast.info("L'état des lieux d'entrée a déjà été réalisé. Vous pouvez le retrouver dans « Mon compte », rubrique « Mes documents ». ");
        navigate('/account');
        return;
      }
      if (!timing.isAvailable) {
        toast.info(`L’état des lieux d’entrée sera disponible le ${formatScheduledMoment(timing.scheduledAt, timing.timeZone)}.`);
        return;
      }
    }
    setInventoryState({ isOpen: true, type, selectedBooking: booking });
  };

  const upcoming = bookings.filter(booking => bookingCategory(booking, clockNow) !== 'PAST');
  const history = bookings.filter(booking => bookingCategory(booking, clockNow) === 'PAST');
  const nextStay = [...upcoming].filter(booking => booking.status !== 'CANCELLED').sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  // Scheduled installments are charged automatically: only what needs an action is "to pay".
  const toPay = upcoming.filter(booking => ['PENDING', 'APPROVED'].includes(booking.status) && booking.paymentStatus !== 'PAID' && ['NONE', 'FAILED'].includes(installmentState(booking, clockNow)));
  const scheduled = upcoming.filter(booking => installmentState(booking, clockNow) === 'SCHEDULED');
  const nextInstallment = upcoming.filter(booking => installmentState(booking, clockNow) === 'SCHEDULED').sort((a, b) => (a.installmentDueDate || '').localeCompare(b.installmentDueDate || ''))[0];
  const openIncidents = tenantIncidents.filter(incident => incident.status === 'NEW' || incident.status === 'INVESTIGATING').length;
  const shortDate = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

  const handleDownload = async (doc: AppDocument) => {
    if (doc.receiptId) {
      try { await downloadPaymentReceipt(doc.receiptId); } catch { toast.error('Impossible de télécharger le justificatif.'); }
      return;
    }
    if (doc?.reportId) {
      try {
        const report = await apiService.inventory.getById(doc.reportId);
        if (!report) throw new Error('État des lieux introuvable.');
        const url = URL.createObjectURL(new Blob([inventoryDocumentHtml(report, doc.title, { booking: bookings.find(item => item.id === report.bookingId), listing: allListings.find(item => item.id === bookings.find(booking => booking.id === report.bookingId)?.listingId), tenant: currentUser || undefined })], { type: 'text/html;charset=utf-8' }));
        const link = document.createElement('a'); link.href = url; link.download = `${doc.title}.html`;
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch { toast.error('Impossible de télécharger cet état des lieux.'); }
      return;
    }
    if (!doc || !doc.url) {
      toast.error("URL du document non disponible.");
      return;
    }

    toast.info(`Préparation du téléchargement : ${doc.title}`);

    try {
      // Method 1: Anchor tag
      const link = document.createElement('a');
      link.href = doc.url;
      link.setAttribute('download', `${doc.title}.pdf`);
      link.setAttribute('target', '_blank');
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      setTimeout(() => document.body.removeChild(link), 100);


      toast.success(`Action déclenchée pour "${doc.title}".`);
    } catch (error) {
      console.error("Global download error:", error);
      toast.error("Erreur lors de l'ouverture du document.");
    }
  };

  useEffect(() => {
    setTenantIncidents([]); setIncidentError('');
    if (!currentUser?.id) return;
    return apiService.incidents.listenByReporterId(currentUser.id, setTenantIncidents,
      () => setIncidentError('Impossible de charger vos incidents. Actualisez la page pour réessayer.'));
  }, [currentUser?.id]);

  if (isLoading) return <PageSkeleton label="Chargement de votre espace…" />;

  return (
    <div className="min-h-screen bg-white pb-20 font-body">
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-10 lg:px-8">
        <header className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-heading text-2xl font-normal tracking-tight text-haven-ink sm:text-3xl">Bonjour, {currentUser?.firstName || 'Locataire'}</h1>
            <Link to={`/profile/${currentUser?.id}`} className="mt-1 inline-block text-sm text-gray-500 underline underline-offset-4 decoration-gray-300 hover:text-haven-ink">Voir mon profil public</Link>
          </div>
        </header>

        {!canBook && currentUser?.role !== 'ADMIN' && (
          <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-gray-200 bg-haven-sand p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-start gap-3">
              <ShieldCheck size={22} className="mt-0.5 shrink-0 text-haven-red" aria-hidden="true" />
              <div>
                <h2 className="font-bold text-haven-ink">{isSubmittedForReview ? 'Dossier en cours de vérification' : 'Dossier de vérification requis'}</h2>
                <p className="text-sm text-gray-600">{isSubmittedForReview ? 'Votre dossier a été transmis à Haven. Un administrateur vérifie votre identité avant d’activer les réservations.' : 'Votre pièce d’identité doit être validée avant toute réservation.'}</p>
              </div>
            </div>
            <Button variant="primary" size="sm" className="shrink-0 px-6" onClick={() => setIsVerificationModalOpen(true)}>
              {isSubmittedForReview ? 'Dossier en cours de validation' : 'Compléter mon dossier'}
            </Button>
          </div>
        )}

        {currentUser && <TenantDamageClaims claims={damageClaims.claims} tenantId={currentUser.id} onChanged={() => void damageClaims.reload()} />}

        <section aria-label="Vos séjours" className="mt-6 grid grid-cols-2 gap-3 sm:mt-8 sm:gap-4">
          <button type="button" onClick={() => setActiveTab('UPCOMING')} className="min-w-0 rounded-2xl border border-gray-200 p-4 text-left transition-shadow hover:shadow-md sm:p-6">
            <p className="font-bold text-haven-ink">{nextStay && bookingCategory(nextStay, clockNow) === 'CURRENT' ? 'Séjour en cours' : 'Prochain séjour'}</p>
            <p className="truncate text-sm text-gray-500">{nextStay ? nextStay.listing?.title || nextStay.listingTitle || 'Logement' : 'Aucun séjour prévu'}</p>
            <p className="mt-4 text-xl font-bold text-haven-ink sm:mt-6 sm:text-3xl">{nextStay ? shortDate(nextStay.startDate) : '—'}</p>
            {nextStay && <p className="mt-1 text-xs text-gray-500">au {shortDate(nextStay.endDate)}</p>}
          </button>
          <button type="button" onClick={() => setActiveTab('UPCOMING')} className="min-w-0 rounded-2xl border border-gray-200 p-4 text-left transition-shadow hover:shadow-md sm:p-6">
            {/* Payments (16 December 2026): what the tenant must pay themselves first; otherwise the series stays charged
                automatically, so « 0 € » no longer hides payments still to come. */}
            {toPay.length || !scheduled.length ? <>
              <p className="font-bold text-haven-ink">À régler</p>
              <p className="text-sm text-gray-500">{toPay.length ? `${toPay.length} réservation${toPay.length > 1 ? 's' : ''} en attente de paiement` : 'Tout est réglé'}</p>
              {nextInstallment && <p className="mt-1 text-xs text-gray-500">Prochain prélèvement : {formatEuros(nextInstallment.totalPrice)} le {installmentDateLabel(nextInstallment.installmentDueDate!)}</p>}
              <p className="mt-4 text-xl font-bold text-haven-ink sm:mt-6 sm:text-3xl">{formatEuros(toPay.reduce((sum, booking) => sum + booking.totalPrice, 0))}</p>
            </> : <>
              <p className="font-bold text-haven-ink">Prélèvements à venir</p>
              <p className="text-sm text-gray-500">{scheduled.length} séjour{scheduled.length > 1 ? 's' : ''} · prélevé{scheduled.length > 1 ? 's' : ''} automatiquement, rien à faire</p>
              {nextInstallment && <p className="mt-1 text-xs text-gray-500">Prochain : {formatEuros(nextInstallment.totalPrice)} le {installmentDateLabel(nextInstallment.installmentDueDate!)}</p>}
              <p className="mt-4 text-xl font-bold text-haven-ink sm:mt-6 sm:text-3xl">{formatEuros(scheduled.reduce((sum, booking) => sum + booking.totalPrice, 0))}</p>
            </>}
          </button>
        </section>

        <div className="mt-8">
          <ScrollableRow as="nav" ariaLabel="Sections de l’espace locataire" label="onglets" fadeFrom="from-white" outerClassName="-mx-4 mb-6 sm:mx-0 sm:mb-8" className="haven-tabs flex gap-6 border-b border-gray-200 px-4 sm:gap-8 sm:px-0">
            {[
              { id: 'UPCOMING', label: 'Séjours', count: upcoming.length },
              { id: 'HISTORY', label: 'Historique', count: 0 },
              { id: 'FAVORITES', label: 'Favoris', count: 0 },
              { id: 'INCIDENTS', label: 'Signalements', count: openIncidents },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                aria-current={activeTab === tab.id ? 'page' : undefined}
                className={`relative flex min-h-12 shrink-0 items-center gap-1.5 whitespace-nowrap pb-3 text-sm font-semibold transition-colors ${activeTab === tab.id ? 'text-haven-ink' : 'text-gray-500 hover:text-haven-ink'}`}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
              >
                {tab.label}
                {tab.count > 0 && <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${tab.id === 'INCIDENTS' ? 'bg-haven-red text-white' : 'bg-gray-100 text-gray-600'}`}>{tab.count}</span>}
                {activeTab === tab.id && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-haven-navy" />}
              </button>
            ))}
          </ScrollableRow>

          <div className="space-y-6">
            {activeTab === 'INCIDENTS' && <IncidentMonitor tenant incidents={tenantIncidents} listings={allListings} error={incidentError} />}
            {activeTab === 'UPCOMING' && (
              <>
                {upcoming.map((booking, index) => (
                  <div key={booking.id} className="group overflow-hidden rounded-[2rem] border border-gray-100 bg-white shadow-sm transition-all duration-500 hover:border-haven-navy/15 hover:shadow-xl lg:grid lg:grid-cols-[minmax(220px,.8fr)_minmax(0,1.45fr)_280px]">
                    <div className="relative h-56 w-full overflow-hidden lg:h-full lg:min-h-[285px]">
                      <img src={booking.listing?.mainPhotoUrl} className="h-full w-full object-cover transition-transform duration-1000 group-hover:scale-105" alt="" />
                      <div className="absolute inset-0 bg-gradient-to-t from-haven-navy/35 via-transparent to-transparent" />
                      <div className={`absolute left-5 top-5 px-3 py-1.5 rounded-full text-[11px] font-bold uppercase shadow-sm ${
                        booking.status === 'CONFIRMED' ? bookingCategory(booking, clockNow) === 'CURRENT' ? 'bg-green-500/90 text-white' : 'bg-blue-500/90 text-white' :
                        booking.status === 'APPROVED' ? 'bg-amber-500/90 text-white animate-pulse' :
                        'bg-blue-500/90 text-white'
                      }`}>
                        {booking.status === 'CONFIRMED' ? bookingCategory(booking, clockNow) === 'CURRENT' ? 'En cours' : 'À venir' : booking.status === 'APPROVED' ? 'À régler' : installmentState(booking, clockNow) === 'SCHEDULED' || installmentState(booking, clockNow) === 'DUE' ? 'Réservé · prélèvement prévu' : 'Paiement à finaliser'}
                      </div>
                      {booking.roomName && <div className="absolute bottom-5 left-5 rounded-full bg-white/90 px-3 py-1.5 text-[11px] font-bold text-haven-ink backdrop-blur-sm">{booking.roomName}</div>}
                    </div>

                    <div className="flex min-w-0 flex-col justify-center p-6 text-left sm:p-8">
                      <p className="mb-1 text-[11px] text-gray-400">Réservation {bookingReference(booking)}</p>
                      <p className="mb-3 text-[11px] font-bold text-haven-red">{bookingCategory(booking, clockNow) === 'CURRENT' ? 'Votre séjour en cours' : index === 0 || bookingCategory(upcoming[index - 1], clockNow) === 'CURRENT' ? 'Votre prochain séjour' : booking.seriesId ? `Séjour ${(booking.seriesIndex ?? 0) + 1} sur ${booking.seriesCount}` : 'Séjour à venir'}</p>
                      <div>
                        <h3 className="mb-2 font-heading text-2xl font-normal text-haven-ink transition-colors group-hover:text-haven-red sm:text-3xl">{booking.listing?.title}</h3>
                        <p className="flex items-center gap-1.5 text-[11px] font-bold text-gray-400"><MapPin size={13} className="text-haven-red"/> {booking.listing?.city}</p>
                      </div>

                      <div className="mt-7 grid gap-3 sm:grid-cols-2">
                        <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4">
                          <div className="mb-2 flex items-center gap-2 text-[11px] font-bold text-gray-400"><Calendar size={14} className="text-haven-red" /> Dates du séjour</div>
                          <span className="text-sm font-bold text-haven-ink">{new Date(booking.startDate).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} — {new Date(booking.endDate).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                        </div>
                        <div className="rounded-2xl border border-haven-navy/10 bg-haven-navy/[0.03] p-4">
                          <div className="mb-2 text-[11px] font-bold text-gray-400">Montant du séjour</div>
                          <span className="text-lg font-bold text-haven-ink">{formatEuros(booking.totalPrice)} <span className="text-xs font-bold text-gray-400">TTC</span></span>
                        </div>
                      </div>
                      <div className="mt-4"><BookingCountdown booking={booking} /></div>
                    </div>

                    <div className="grid w-full grid-cols-1 gap-2 border-t border-gray-100 bg-haven-cream/40 p-5 sm:grid-cols-2 lg:block lg:space-y-2 lg:border-l lg:border-t-0 lg:p-6">
                      {booking.status === 'CONFIRMED' && (
                        <>
                          <Link to={`/messages/${booking.id}`}>
                            <Button
                              variant="outline"
                              className="w-full h-12 rounded-2xl text-[11px] font-bold border-haven-navy/10 text-haven-ink hover:bg-haven-navy hover:text-white transition-all gap-2"
                            >
                              <MessageCircle size={16} /> Contacter le propriétaire
                            </Button>
                          </Link>

                          <ReservationInformationDisclosure bookingId={booking.id} />
                          {/* Entry Inventory */}
                          {Boolean(booking.checkInReportId) || documents.some(d => d.bookingId === booking.id && d.type === 'INVENTORY_IN') ? (
                            <div className="space-y-2">
                              <div className="w-full h-12 rounded-2xl bg-green-50 border border-green-200 flex items-center justify-center gap-2">
                                <CheckCircle size={16} className="text-green-600" />
                                <span className="text-[11px] font-bold uppercase text-green-700">Entrée Réalisée</span>
                              </div>
                              <Button
                                variant="outline"
                                className="w-full h-10 rounded-xl text-[11px] font-bold border-green-100 text-green-700 hover:bg-green-100/50 transition-all gap-2"
                                onClick={() => {
                                  try {
                                    const doc = documents.find(d => d.bookingId === booking.id && d.type === 'INVENTORY_IN');
                                    if (doc) {
                                      setViewingDocument(doc);
                                      toast.success("Ouverture de l'aperçu...");
                                    } else {
                                      toast.error("Document introuvable dans la liste.");
                                      navigate('/account');
                                    }
                                  } catch (err) {
                                    console.error("View error:", err);
                                    toast.error("Erreur lors de l'ouverture.");
                                  }
                                }}
                              >
                                <FileText size={14} /> Voir mon état des lieux
                              </Button>
                            </div>
                          ) : (
                            <Button
                              variant="primary"
                              className="w-full h-12 rounded-2xl text-[11px] font-bold bg-haven-navy shadow-lg gap-2"
                              disabled={!getInventoryTiming(booking, booking.listing, 'IN', clockNow).isAvailable || booking.paymentStatus !== 'PAID'}
                              onClick={() => handleOpenInventory(booking, 'IN')}
                            >
                              <ClipboardCheck size={16} /> {(() => {
                                const timing = getInventoryTiming(booking, booking.listing, 'IN', clockNow);
                                if (timing.isExpired) return 'Entrée : délai dépassé';
                                // Before the arrival time the button stays closed: say when it opens.
                                if (!timing.isAvailable && clockNow < timing.scheduledAt) {
                                  const sameDay = booking.startDate.slice(0, 10) === stayLocalDate(clockNow, timing.timeZone);
                                  const day = new Date(`${booking.startDate.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
                                  return sameDay ? `Entrée dès ${timing.scheduledTime}` : `Entrée le ${day} dès ${timing.scheduledTime}`;
                                }
                                return 'État des lieux entrée';
                              })()}
                            </Button>
                          )}

                          {/* Departure Inventory */}
                          <Button
                            variant="secondary"
                            className="w-full h-12 rounded-2xl text-[11px] font-bold gap-2 shadow-lg"
                            disabled={!booking.checkInReportId || Boolean(booking.checkOutReportId) || (!getInventoryTiming(booking, booking.listing, 'OUT', clockNow).isAvailable && !getInventoryTiming(booking, booking.listing, 'OUT', clockNow).isEarlyDeparture)}
                            onClick={() => handleOpenInventory(booking, 'OUT')}
                          >
                            <Sparkles size={16} /> {getInventoryTiming(booking, booking.listing, 'OUT', clockNow).isEarlyDeparture ? 'Départ anticipé' : 'Départ & Ménage'}
                          </Button>

                          {/* Incident Button */}
                          <Button
                            variant="ghost"
                            className="w-full h-10 rounded-2xl text-[11px] font-bold text-haven-red bg-haven-sand hover:bg-gray-100 border border-dashed border-gray-200 transition-all gap-2"
                            onClick={() => setReportState({
                              isOpen: true,
                              targetId: booking.listingId,
                              targetType: 'TECHNICAL',
                              listingId: booking.listingId,
                              bookingId: booking.id,
                              ownerId: booking.ownerId
                            })}
                          >
                            <AlertTriangle size={13} /> Incident / signalement
                          </Button>

                          <button
                            onClick={() => setCancellationBooking(booking)}
                            className="w-full h-10 text-[11px] text-haven-red hover:bg-red-50 font-bold uppercase tracking-tight transition-colors rounded-xl"
                          >
                            Annuler ce séjour
                          </button>
                        </>
                      )}

                      {booking.status === 'PENDING' && (() => {
                        const installment = installmentState(booking, clockNow);
                        return (
                        <div className="flex flex-col gap-3 py-2 text-center lg:text-left">
                          {booking.seriesId && <p className="text-[11px] font-bold text-gray-400">Séjour {(booking.seriesIndex ?? 0) + 1} sur {booking.seriesCount}</p>}
                          {installment !== 'AWAITING_FIRST' && <Button variant={installment === 'SCHEDULED' || installment === 'DUE' ? 'outline' : 'primary'} disabled={isPayingBookingId === booking.id} onClick={() => handleProceedToPayment(booking)}>{isPayingBookingId === booking.id ? 'Redirection…' : installment === 'SCHEDULED' ? `Payer dès maintenant · ${formatEuros(booking.totalPrice)}` : `Payer ${formatEuros(booking.totalPrice)}`}</Button>}
                          <p className="text-xs text-haven-stone leading-relaxed">
                            {installment === 'SCHEDULED' ? `Réservé. ${formatEuros(booking.totalPrice)} seront prélevés automatiquement le ${installmentDateLabel(booking.installmentDueDate!)} sur la carte de votre premier séjour. Rappel par e-mail 3 jours avant.`
                              : installment === 'DUE' ? 'Le prélèvement automatique de ce séjour est en cours.'
                              : installment === 'FAILED' ? `Le prélèvement n’a pas abouti${booking.installmentLastError ? ` (${booking.installmentLastError})` : ''}. Payez avant le ${installmentDeadlineLabel(booking)}, sinon ce séjour sera annulé. Vos autres séjours ne sont pas concernés.`
                              : installment === 'AWAITING_FIRST' ? 'Ce séjour sera confirmé avec votre série dès le paiement du premier séjour.'
                              : 'Finalisez votre paiement pour confirmer la réservation.'}
                          </p>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setCancellationBooking(booking)}
                            className="text-haven-stone border-gray-200 hover:text-haven-red hover:bg-red-50 hover:border-red-100 text-[11px] font-bold h-10 rounded-xl"
                          >
                            {installment === 'SCHEDULED' || installment === 'DUE' || installment === 'FAILED' ? 'Annuler ce séjour sans frais' : 'Annuler cette réservation'}
                          </Button>
                        </div>
                        );
                      })()}

                      {booking.status === 'APPROVED' && (
                        <div className="flex flex-col gap-3 py-2 text-center lg:text-left">
                          <div className="p-3 bg-haven-sand border border-gray-200 rounded-2xl text-left">
                            <p className="text-xs font-bold text-gray-700 flex items-center gap-1.5 justify-center lg:justify-start">
                              <Clock size={14} className="animate-pulse" />
                              Paiement à finaliser
                            </p>
                            <p className="text-[11px] text-haven-red mt-1 leading-relaxed">
                              {booking.approvedAt ? (
                                <span>Il vous reste <strong>{Math.max(1, 24 - Math.floor((Date.now() - new Date(booking.approvedAt).getTime()) / (1000 * 60 * 60)))}h</strong> pour régler votre séjour afin de bloquer définitivement votre place.</span>
                              ) : (
                                <span>Réglez sous 24 heures pour sécuriser la colocation.</span>
                              )}
                            </p>
                          </div>
                          <Button
                            variant="primary"
                            size="lg"
                            disabled={isPayingBookingId === booking.id}
                            onClick={() => handleProceedToPayment(booking)}
                            className="bg-haven-red hover:bg-haven-red/90 text-white font-bold text-[11px] h-12 rounded-2xl shadow-lg animate-bounce"
                          >
                            {isPayingBookingId === booking.id ? 'Redirection...' : `Payer ${formatEuros(booking.totalPrice)}`}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setCancellationBooking(booking)}
                            className="text-haven-stone hover:text-haven-red hover:bg-red-50 text-[11px] font-bold h-10 rounded-xl"
                          >
                            Annuler cette réservation
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {upcoming.length === 0 && (
                  <div className="text-center py-10 sm:py-20 bg-gray-50/50 rounded-[1.75rem] sm:rounded-[2rem] border-2 border-dashed border-gray-100">
                    <Calendar size={48} className="mx-auto text-gray-200 mb-4" />
                    <p className="text-gray-400 font-bold">Rien de prévu ?</p>
                    <Link to="/" className="text-haven-red font-bold text-xs hover:underline mt-2 inline-block">Trouver ma prochaine chambre</Link>
                  </div>
                )}
              </>
            )}

            {activeTab === 'HISTORY' && (
              <div className="grid md:grid-cols-2 gap-6">
                <div className="md:col-span-2 flex items-start gap-3 rounded-2xl border border-gray-100 bg-haven-cream p-5">
                  <FileText size={22} className="mt-0.5 shrink-0 text-haven-red" />
                  <p className="text-sm leading-relaxed text-gray-600">
                    {tr('Retrouvez les documents de vos locations (confirmation de réservation, justificatif de paiement ou facture, états des lieux d’entrée et de sortie) ainsi que les éléments associés à vos séjours dans')} <Link to="/account" className="font-bold text-haven-ink underline underline-offset-4 hover:text-haven-red">{tr('Mon compte')}</Link>.
                  </p>
                </div>
                {history.map(booking => (
                  <div key={booking.id} className="overflow-hidden rounded-[2rem] border border-gray-100 bg-white p-5 shadow-sm transition-all hover:border-haven-navy/15 hover:shadow-xl sm:p-6">
                    <div className="flex items-start gap-4">
                      <img src={booking.listing?.mainPhotoUrl} className="h-24 w-24 flex-shrink-0 rounded-2xl object-cover sm:h-28 sm:w-28" alt="" />
                      <div className="min-w-0 flex-1">
                        <div className={`mb-2 inline-block rounded-full px-2.5 py-1 text-[11px] font-bold ${booking.status === 'CANCELLED' ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>{booking.status === 'CANCELLED' ? 'Annulée' : booking.status === 'COMPLETED' || booking.paymentStatus === 'PAID' ? 'Terminée' : 'Réservation expirée'}</div>
                        <h4 className="truncate font-heading text-xl font-normal text-haven-ink">{booking.listing?.title}</h4>
                        <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-gray-400"><MapPin size={12} className="text-haven-red" /> {booking.listing?.city || 'Ville non renseignée'}</p>
                        <p className="mt-2 text-xs font-medium text-gray-500">{booking.status === 'CANCELLED' ? `Annulé le ${new Date(booking.cancellation?.cancelledAt || booking.createdAt).toLocaleDateString('fr-FR')}` : `${booking.status === 'COMPLETED' ? 'Terminé le' : 'Fin prévue le'} ${new Date(booking.endDate).toLocaleDateString('fr-FR')}`}</p>
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-3 border-t border-gray-100 pt-5 text-sm">
                      <div className="rounded-xl bg-gray-50 px-3 py-2.5">
                        <p className="text-[11px] font-bold text-gray-400">Séjour</p>
                        <p className="mt-1 font-bold text-haven-ink">{new Date(booking.startDate).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                        <p className="text-xs text-gray-500">au {new Date(booking.endDate).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                      </div>
                      <div className="rounded-xl bg-haven-navy/[0.03] px-3 py-2.5">
                        <p className="text-[11px] font-bold text-gray-400">Montant</p>
                        <p className="mt-1 text-lg font-bold text-haven-ink">{formatEuros(booking.totalPrice)} <span className="text-[11px] text-gray-400">TTC</span></p>
                        <p className="text-xs text-gray-500">{booking.roomName || 'Chambre réservée'}</p>
                      </div>
                    </div>

                    {booking.status === 'CONFIRMED' && booking.paymentStatus === 'PAID' && !booking.checkOutReportId && <p className="mt-4 rounded-xl bg-gray-50 p-3 text-xs text-gray-600">Séjour terminé dans le calendrier. L’état des lieux de sortie n’a pas été enregistré et ne peut plus être réalisé après la date de départ.</p>}

                    {booking.occupant && <OccupantBookingNote booking={booking} />}

                    {booking.status === 'CANCELLED' && booking.cancellation && (
                      <div className="mt-3 rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-800">
                        Remboursement : <strong>{formatEuros(booking.cancellation.refundAmount)}</strong> ({booking.cancellation.refundPercent} %)
                      </div>
                    )}

                    <div className="mt-5 flex flex-wrap gap-2">
                      <Link to={`/listing/${booking.listingId}`}>
                        <Button variant="outline" size="sm" className="h-10 rounded-xl text-[11px] font-bold">Voir le logement</Button>
                      </Link>
                      {booking.status === 'COMPLETED' && (() => {
                        const deadline = stayReviewDeadline(booking.completedAt, booking.endDate);
                        if (reviewedBookingIds.has(booking.id)) return <span className="self-center text-xs font-bold text-green-700">Avis définitif publié</span>;
                        if (Date.now() >= deadline) return <span className="self-center text-xs font-bold text-gray-500">Note automatique : 5/5</span>;
                        return <div className="flex flex-col gap-1"><Button variant="ghost" size="sm" className="h-10 rounded-xl bg-gray-50 text-[11px] font-bold" onClick={() => setReviewState({isOpen: true, targetId: booking.listingId, targetName: booking.listing?.title || 'Logement', targetType: 'LISTING', bookingId: booking.id})}>Noter</Button><span className="text-[11px] text-gray-500">Jusqu’au {new Date(deadline).toLocaleDateString('fr-FR')}</span></div>;
                      })()}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'FAVORITES' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {favorites.map(listing => (
                  <div key={listing.id} onClick={() => navigate(`/listing/${listing.id}`)} className="group bg-white rounded-3xl overflow-hidden border border-gray-100 hover:shadow-xl transition-all duration-500 cursor-pointer">
                    <div className="relative h-48 overflow-hidden">
                      <img src={listing.mainPhotoUrl} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" alt="" />
                      <div className="absolute top-4 right-4 p-2 bg-white/90 backdrop-blur-md rounded-full shadow-sm">
                        <Heart className="w-4 h-4 text-haven-red fill-haven-red" />
                      </div>
                    </div>
                    <div className="p-6">
                      <h4 className="font-bold text-haven-ink group-hover:text-haven-red transition-colors">{listing.title}</h4>
                      <p className="text-xs text-gray-500 mt-1 flex items-center gap-1"><MapPin size={12}/> {listing.city}</p>
                      <div className="mt-4 flex justify-between items-center">
                        <span className="text-sm font-bold text-haven-ink">{listing.rooms[0]?.pricePerDay}€ <span className="text-[11px] text-gray-400 font-medium">/ nuit</span></span>
                        <ChevronRight className="w-5 h-5 text-gray-300 group-hover:text-haven-ink transition-colors" />
                      </div>
                    </div>
                  </div>
                ))}
                {favorites.length === 0 && (
                  <div className="col-span-full text-center py-10 sm:py-20 bg-gray-50/50 rounded-[1.75rem] sm:rounded-[2rem] border-2 border-dashed border-gray-100">
                    <Heart size={48} className="mx-auto text-gray-200 mb-4" />
                    <p className="text-gray-400 font-bold">Coup de cœur ?</p>
                    <p className="text-sm text-gray-500">Ajoutez des logements à vos favoris pour les retrouver ici.</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* RENDER MODAL */}
      {inventoryState.selectedBooking && (
        <InventoryModal
          isOpen={inventoryState.isOpen}
          onClose={() => setInventoryState(prev => ({ ...prev, isOpen: false }))}
          type={inventoryState.type}
          booking={inventoryState.selectedBooking}
          listing={inventoryState.selectedBooking.listing}
          room={inventoryState.selectedBooking.listing?.rooms.find(room => room.id === inventoryState.selectedBooking?.roomId)}
          onComplete={handleInventoryComplete}
        />
      )}
      {/* ... ReviewModal, AccountStatusOverlay, ReportModal remain ... */}
      <ReviewModal
        isOpen={reviewState.isOpen}
        onClose={() => setReviewState(prev => ({ ...prev, isOpen: false }))}
        targetId={reviewState.targetId}
        targetName={reviewState.targetName}
        targetType={reviewState.targetType}
        bookingId={reviewState.bookingId}
        onComplete={() => setReviewedBookingIds(previous => new Set(previous).add(reviewState.bookingId))}
      />

      <AccountStatusOverlay
        isOpen={isVerificationModalOpen}
        onClose={() => setIsVerificationModalOpen(false)}
      />

      <ReportModal
        isOpen={reportState.isOpen}
        onClose={() => setReportState(prev => ({ ...prev, isOpen: false }))}
        targetId={reportState.targetId}
        targetType={reportState.targetType}
        listingId={reportState.listingId}
        bookingId={reportState.bookingId}
        ownerId={reportState.ownerId}
      />

      {/* Document Preview Modal */}
      <AnimatePresence mode="wait">
        {viewingDocument && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 overflow-hidden">
            <motion.div
              key="modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-haven-navy/90 backdrop-blur-xl"
              onClick={() => setViewingDocument(null)}
            />
            <motion.div
              key="modal-content"
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative bg-white rounded-[2rem] w-full max-w-4xl max-h-[90dvh] overflow-hidden shadow-[0_0_100px_rgba(0,0,0,0.5)] flex flex-col z-[10000]"
            >
              <div className="p-4 sm:p-8 md:p-10 border-b border-gray-100 flex justify-between items-center bg-haven-cream/20">
                <div className="flex items-center gap-5">
                  <div className="w-14 h-14 bg-haven-navy text-white rounded-2xl flex items-center justify-center shadow-lg">
                    <FileText size={28} />
                  </div>
                  <div>
                    <h3 className="font-heading font-normal text-haven-ink text-2xl tracking-tight">{viewingDocument.title}</h3>
                    <p className="text-sm text-haven-stone font-medium">{viewingDocument.listingTitle}</p>
                  </div>
                </div>
                <button onClick={() => setViewingDocument(null)} className="w-12 h-12 flex items-center justify-center bg-gray-50 hover:bg-gray-100 rounded-full transition-all group">
                  <X size={24} className="text-gray-400 group-hover:text-haven-ink group-transition-all duration-300" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 sm:p-10 md:p-16">
                 {viewingDocument.receiptId && <ReservationInformation bookingId={viewingDocument.receiptId} />}
                 {viewingDocument.reportId && <iframe title={viewingDocument.title} srcDoc={viewedReportHtml || '<p>Chargement de l’état des lieux…</p>'} sandbox="" className="w-full h-[60vh] border-0" />}
                 <div className={`max-w-2xl mx-auto space-y-12 ${viewingDocument.reportId || viewingDocument.receiptId ? 'hidden' : ''}`}>
                    <div className="text-center space-y-4 mb-16">
                       <div className="inline-block px-4 py-1.5 bg-haven-navy text-white text-[11px] font-bold rounded-full mb-4">
                          {viewingDocument.type.replace('_', ' ')}
                       </div>
                       <h2 className="text-haven-ink font-heading font-normal text-[1.75rem] sm:text-4xl leading-tight">Certificat de conformité</h2>
                       <p className="text-haven-stone font-medium">Référence d'archivage : <span className="font-mono text-gray-400">{viewingDocument.id}</span></p>
                       <p className="text-xs text-gray-400 pt-2">Généré numériquement le {new Date(viewingDocument.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-12 border-y border-gray-100 py-10">
                       <div className="space-y-2">
                          <p className="text-[11px] font-bold text-gray-400 leading-none mb-4">Émetteur du document</p>
                          <Logo className="h-10 w-auto mb-2" />
                          <p className="text-sm text-haven-stone leading-relaxed">Département Gestion & Conformité<br/>Service des États des Lieux</p>
                       </div>
                       <div className="space-y-2 text-right">
                          <p className="text-[11px] font-bold text-gray-400 leading-none mb-4">Porteur des droits</p>
                          <p className="font-bold text-haven-ink text-lg">{currentUser?.firstName} {currentUser?.lastName}</p>
                          <p className="text-sm text-haven-stone">{currentUser?.email}</p>
                       </div>
                    </div>

                    <div className="space-y-8">
                       <div className="flex items-center gap-3">
                          <div className="h-px flex-1 bg-gray-100"></div>
                          <h4 className="font-bold text-heaven-stone text-[11px]">Informations certifiées</h4>
                          <div className="h-px flex-1 bg-gray-100"></div>
                       </div>

                       <div className="bg-gray-50/50 p-5 sm:p-10 rounded-[1.75rem] sm:rounded-[2rem] space-y-6 border border-gray-100 shadow-inner">
                          <div className="flex justify-between items-center text-sm">
                             <div className="flex items-center gap-3 text-haven-stone">
                                <FileText size={16} />
                                <span>Type réglementaire</span>
                             </div>
                             <span className="font-bold text-haven-ink">{viewingDocument.type}</span>
                          </div>
                          <div className="flex justify-between items-center text-sm">
                             <div className="flex items-center gap-3 text-haven-stone">
                                <Calendar size={16} />
                                <span>Dossier de réservation</span>
                             </div>
                             <span className="font-bold text-haven-ink">{viewingDocument.bookingId}</span>
                          </div>
                          <div className="flex justify-between items-center text-sm">
                             <div className="flex items-center gap-3 text-haven-stone">
                                <ShieldCheck size={16} />
                                <span>Validité juridique</span>
                             </div>
                             <span className="px-4 py-1.5 bg-green-500 text-white rounded-full text-[11px] font-bold shadow-md shadow-green-500/20">Signé & Certifié</span>
                          </div>
                       </div>
                    </div>

                    <div className="pt-8">
                       <div className="bg-haven-navy text-white rounded-[1.75rem] sm:rounded-[2rem] p-5 sm:p-12 text-center relative overflow-hidden group">
                          <Sparkles className="absolute -top-4 -right-4 text-white/5 opacity-0 group-hover:opacity-100 transition-opacity duration-1000" size={120} />
                          <div className="relative z-10 space-y-4">
                             <CheckCircle className="mx-auto text-green-400 mb-6" size={48} />
                             <p className="text-lg font-medium text-blue-100 leading-relaxed">
                                Le document complet incluant les signatures numériques infalsifiables et l'index photographique certifié a été archivé.
                             </p>
                             <p className="text-xs text-white/40 italic">
                                Cette prévisualisation est un résumé administratif conforme à l'original.
                             </p>
                          </div>
                       </div>
                    </div>
                 </div>
              </div>

              <div className="p-4 sm:p-8 md:p-10 bg-gray-50 border-t border-gray-100 flex flex-col md:flex-row justify-between items-center gap-6">
                 <p className="text-xs text-gray-400 font-medium md:max-w-sm">
                    Ce document est confidentiel et généré automatiquement par HAVEN. En cas de litige, seule la version archivée sur nos serveurs fait foi.
                 </p>
                 <div className="flex gap-4 w-full md:w-auto">
                    <Button variant="outline" className="flex-1 md:flex-none rounded-2xl px-10 h-14 font-bold text-[11px]" onClick={() => setViewingDocument(null)}>Fermer</Button>
                    <Button variant="primary" className="flex-1 md:flex-none rounded-2xl px-12 h-14 font-bold text-[11px] shadow-xl" onClick={() => handleDownload(viewingDocument)}>Télécharger le document</Button>
                 </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {cancellationBooking && (
        <CancellationModal
          booking={cancellationBooking}
          actor="TENANT"
          onClose={() => setCancellationBooking(null)}
          onCancelled={handleBookingCancelled}
        />
      )}
    </div>
  );
};
