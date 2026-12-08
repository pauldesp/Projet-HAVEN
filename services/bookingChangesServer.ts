import { assignBookingReference } from './bookingReferenceServer';
import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import type Stripe from 'stripe';
import type { Booking, BookingAvailability, BookingChangeRefund, Listing } from '../types';
import { isRoomAvailableForStay } from './availability';
import { BookingChangeError, CHANGE_LABELS, assertNoShowPossible, isDate, isPaid, planOffer, planRelocation, planShorten, type Amounts, type ChangeKind } from './bookingChanges';
import { formatEuros } from './money';
import { refundOptionsFor, isOnBehalfPolicy, type RefundBearer } from './onBehalfPayments';
import { instructionsDueAt, type ReservationConfirmation } from './reservationFulfillment';
import { departureReminderDueAt, withLayout } from './reservationMail';
import { MAX_STAY_MESSAGE, MAX_STAY_NIGHTS, countNights, longestContinuousNights, parisDateKey } from './stay';
import { currentRules } from './businessRules';
import { ownerShareCents } from './stripeConnect';
import type { AdminActorRef } from './adminFinancesServer';

/**
 * Lot 3: changes of a stay by Haven, always in two steps. `simulate` reads and calculates without writing anything;
 * `apply` checks everything again inside the transaction (dates may have been booked in between) and then acts.
 * Every applied change is kept in `booking_changes` (before / after, money, who, why) and in the audit journal.
 */
export interface StayView { bookingId?: string; listingTitle: string; roomName: string; startDate: string; endDate: string; nights: number; totalPrice: number; status?: string }
export interface ChangePreview {
  kind: ChangeKind; label: string;
  before: StayView | null; after: StayView[];
  /** Money, in plain words: "Remboursé au locataire : 230 €". */
  money: { label: string; amount: number }[];
  consequences: string[];
  warnings: string[];
}
export interface ChangeMail { subject: string; text: string; button: string; route: string }
export interface BookingChangeRecord {
  id: string; kind: ChangeKind; bookingId: string; relatedBookingId?: string; at: string; adminId: string; adminName: string; reason: string;
  before: StayView | null; after: StayView[]; money: ChangePreview['money']; mails: { TENANT?: ChangeMail; OWNER?: ChangeMail };
}
export interface BookingChangeMailJob { kind: 'BOOKING_CHANGE'; changeId: string; audience: 'TENANT' | 'OWNER'; occurredAt: string; status: 'PENDING'; attempts: number; nextAttemptAt: string }
export const isBookingChangeMailJob = (job: { kind?: unknown }): job is BookingChangeMailJob => job.kind === 'BOOKING_CHANGE';

const ID = /^[a-zA-Z0-9_-]{1,160}$/;
const reasonOf = (value: unknown) => {
  const reason = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (reason.length < 3 || reason.length > 300) throw new BookingChangeError('Indiquez le motif, entre 3 et 300 caractères.', 422);
  return reason;
};
const optionalNightly = (value: unknown) => value === undefined || value === null || value === '' ? null : Number(String(value).replace(',', '.'));
const day = (value: string) => new Date(`${value}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const view = (booking: Pick<Booking, 'id' | 'listingTitle' | 'roomName' | 'startDate' | 'endDate' | 'totalPrice' | 'status'>, over: Partial<StayView> = {}): StayView => {
  const value = { bookingId: booking.id, listingTitle: booking.listingTitle || 'Logement', roomName: booking.roomName || 'Chambre', startDate: booking.startDate, endDate: booking.endDate, totalPrice: booking.totalPrice, status: booking.status, ...over };
  return { ...value, nights: countNights(value.startDate, value.endDate) };
};
const PAYMENT_DEADLINE = 'Le locataire a 24 h pour régler sur sa page de paiement habituelle ; sans paiement, les dates sont libérées.';

type Input = Record<string, unknown>;
type FollowUp = { bookingId: string; startDate: string; endDate: string };
type Prepared = {
  preview: ChangePreview;
  /** Writes of the change, run inside the transaction once everything has been checked again. */
  write?: (transaction: Transaction, change: BookingChangeRecord, followUps: FollowUp[]) => void;
  refunds?: { ownerCents: number; havenCents: number };
  mails: BookingChangeRecord['mails'];
  bookingId: string; relatedBookingId?: string;
  /** Relocation before arrival: the first stay is then cancelled by Haven through the usual cancellation. */
  cancelOriginal?: boolean;
};

export function createBookingChanges(deps: { db: Firestore; stripe: () => Stripe; notifyMail: () => void }) {
  const { db } = deps;

  const readBooking = async (get: (ref: FirebaseFirestore.DocumentReference) => Promise<FirebaseFirestore.DocumentSnapshot>, id: unknown) => {
    if (typeof id !== 'string' || !ID.test(id)) throw new BookingChangeError('Réservation invalide.', 422);
    const snap = await get(db.collection('bookings').doc(id));
    if (!snap.exists) throw new BookingChangeError('Réservation introuvable.', 404);
    return { ...snap.data(), id } as Booking;
  };
  const readListing = async (get: (ref: FirebaseFirestore.DocumentReference) => Promise<FirebaseFirestore.DocumentSnapshot>, id: unknown) => {
    if (typeof id !== 'string' || !ID.test(id)) throw new BookingChangeError('Logement invalide.', 422);
    const snap = await get(db.collection('listings').doc(id));
    if (!snap.exists) throw new BookingChangeError('Logement introuvable.', 404);
    return { ...snap.data(), id } as Listing;
  };

  /**
   * Everything a change needs, read through `get` (a transaction's reads when applying) and checked.
   * Throws a BookingChangeError with a plain message when the change is not possible.
   */
  async function prepare(input: Input, admin: AdminActorRef, get: (ref: FirebaseFirestore.DocumentReference) => Promise<FirebaseFirestore.DocumentSnapshot>, query: (q: FirebaseFirestore.Query) => Promise<FirebaseFirestore.QuerySnapshot>): Promise<Prepared> {
    const kind = input.kind as ChangeKind;
    const today = parisDateKey();
    const reason = reasonOf(input.reason);
    const at = new Date().toISOString();

    /** Checks the room and the 90-night limit, prices the offer and returns the writes creating it. */
    const offer = async (offerKind: 'CREATE' | 'EXTEND' | 'RELOCATE', tenantId: string, listingId: unknown, roomId: unknown, startDate: unknown, endDate: unknown, opts: { cleaning: boolean; capCents?: number; sourceBookingId?: string; ignoreBookingId?: string; exceptionalNightly?: number | null }) => {
      if (!isDate(startDate) || !isDate(endDate) || startDate >= endDate) throw new BookingChangeError('Les dates sont invalides.', 422);
      if (startDate < today) throw new BookingChangeError('La date d’arrivée est déjà passée.', 422);
      const listing = await readListing(get, listingId);
      if (listing.status !== 'APPROVED') throw new BookingChangeError('Ce logement n’est pas en ligne.');
      const room = listing.rooms?.find(item => item.id === roomId);
      if (!room || !(room.pricePerDay > 0)) throw new BookingChangeError('Chambre introuvable.', 404);
      const [availability, own, tenant, access] = await Promise.all([
        query(db.collection('booking_availability').where('listingId', '==', listing.id)),
        query(db.collection('bookings').where('tenantId', '==', tenantId)),
        get(db.collection('users').doc(tenantId)),
        get(db.collection('listing_access').doc(listing.id)),
      ]);
      if (!tenant.exists) throw new BookingChangeError('Membre introuvable.', 404);
      if (tenant.data()?.status === 'BANNED') throw new BookingChangeError('Ce membre est banni.');
      if (offerKind === 'CREATE' && tenant.data()?.status !== 'APPROVED') throw new BookingChangeError('Le compte de ce membre n’est pas encore validé.');
      if (listing.ownerId === tenantId) throw new BookingChangeError('Un propriétaire ne peut pas réserver son propre logement.');
      const others = availability.docs.map(doc => doc.data() as BookingAvailability).filter(item => item.bookingId !== opts.ignoreBookingId);
      if (!isRoomAvailableForStay(room, listing, others, startDate, endDate)) throw new BookingChangeError('La chambre n’est pas libre à ces dates.');
      const activeStays = own.docs.map(doc => doc.data() as Booking).filter(item => item.status !== 'CANCELLED' && item.listingId === listing.id && item.id !== opts.ignoreBookingId);
      if (longestContinuousNights([...activeStays, { startDate, endDate }]) > MAX_STAY_NIGHTS) throw new BookingChangeError(MAX_STAY_MESSAGE, 422);
      const plan = planOffer({ nights: countNights(startDate, endDate), roomNightly: room.pricePerDay, cleaningFee: opts.cleaning ? Math.max(0, Number(listing.cleaningFee) || 0) : 0, exceptionalNightly: opts.exceptionalNightly, capCents: opts.capCents });
      if (plan.amounts.havenTopUp) {
        const connect = await get(db.collection('owner_stripe_accounts').doc(listing.ownerId));
        if (connect.data()?.onBehalfReady !== true) throw new BookingChangeError('Le complément de Haven n’est possible que si le propriétaire reçoit les paiements à son nom (versements Stripe à jour). Choisissez un logement moins cher ou demandez-lui de finaliser ses versements.');
      }
      const id = `haven_${offerKind.toLowerCase()}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      const booking: Booking = {
        id, listingId: listing.id, listingTitle: listing.title, roomId: room.id, roomName: room.name || 'Chambre', tenantId, ownerId: listing.ownerId,
        startDate, endDate, status: 'APPROVED', approvedAt: at, createdAt: at, paymentStatus: 'PENDING', bookingMode: 'MANUAL', rules: currentRules(),
        ...plan.amounts, timeZone: access.data()?.timeZone || 'Europe/Paris', checkInTime: listing.checkInTime || '15:00', checkOutTime: listing.checkOutTime || '11:00',
        havenOffer: { kind: offerKind, adminId: admin.uid, adminName: admin.name, reason, createdAt: at, ...(opts.sourceBookingId ? { sourceBookingId: opts.sourceBookingId } : {}), ...(plan.exceptional ? { exceptionalNightly: plan.nightlyPrice } : {}) },
      } as Booking;
      const write = (transaction: Transaction) => {
        transaction.set(db.collection('room_booking_locks').doc(`${listing.id}_${room.id}`), { updatedAt: at });
        transaction.create(db.collection('bookings').doc(id), booking);
        transaction.create(db.collection('booking_availability').doc(id), { id, bookingId: id, listingId: listing.id, roomId: room.id, startDate, endDate, status: 'APPROVED', updatedAt: at });
      };
      return { booking, plan, write, listing };
    };

    const offerMail = (booking: Booking, intro: string): ChangeMail => ({
      subject: `Séjour proposé par Haven : ${booking.listingTitle} — à régler sous 24 h`,
      text: `${intro}\n\nLogement : ${booking.listingTitle} · ${booking.roomName}\nDu ${day(booking.startDate)} au ${day(booking.endDate)} (${countNights(booking.startDate, booking.endDate)} nuits)\nMontant à régler : ${formatEuros(booking.totalPrice)}\n\nPour confirmer ce séjour, réglez-le dans les 24 heures depuis votre espace. Sans paiement, les dates seront libérées.`,
      button: 'Régler mon séjour', route: `/payment/${booking.id}`,
    });

    if (kind === 'SHORTEN') {
      const booking = await readBooking(get, input.bookingId);
      if (!['CONFIRMED', 'PENDING'].includes(booking.status) || (booking.status === 'PENDING' && !booking.seriesScheduled)) throw new BookingChangeError('Seul un séjour confirmé, ou réservé dans une série, peut être raccourci.');
      const startDate = String(input.startDate || booking.startDate), endDate = String(input.endDate || booking.endDate);
      const plan = planShorten(booking, startDate, endDate, today);
      const settlement = plan.paid ? await get(db.collection('owner_settlements').doc(booking.id)) : null;
      if (plan.ownerRefundCents > 0 && settlement?.exists && !isOnBehalfPolicy(booking.connectPolicy) && !['WAITING_ARRIVAL', 'WAITING_ACCOUNT', 'RETRY', 'WAITING_TAX_INFO'].includes(settlement.data()?.state))
        throw new BookingChangeError('La part du propriétaire lui a déjà été versée : remboursez plutôt le locataire depuis Finances (pris sur la commission).');
      const refund = plan.ownerRefundCents + plan.havenRefundCents;
      const after = { ...booking, startDate, endDate, ...plan.after };
      const preview: ChangePreview = {
        kind, label: CHANGE_LABELS[kind], before: view(booking), after: [view(after)],
        money: plan.paid ? [
          { label: `Remboursé au locataire (${plan.rate} % des nuits retirées)`, amount: refund / 100 },
          ...(plan.ownerRefundCents ? [{ label: 'Pris sur la part du propriétaire', amount: plan.ownerRefundCents / 100 }] : []),
          ...(plan.havenRefundCents ? [{ label: 'Pris sur les frais Haven', amount: plan.havenRefundCents / 100 }] : []),
          { label: 'Nouveau prix du séjour', amount: plan.after.totalPrice },
        ] : [{ label: 'Nouveau montant qui sera prélevé', amount: plan.after.totalPrice }],
        consequences: [
          `${plan.removedNights} nuit${plan.removedNights > 1 ? 's' : ''} retirée${plan.removedNights > 1 ? 's' : ''} : la chambre redevient libre à ces dates.`,
          plan.paid ? (refund ? `Le locataire est remboursé de ${formatEuros(refund / 100)} sur sa carte, sous 5 à 10 jours.` : 'Aucun remboursement : les nuits retirées tombent à moins de 8 jours (conditions d’annulation).') : 'Le séjour n’est pas encore prélevé : seul le montant à prélever change.',
          'Le locataire et le propriétaire reçoivent un e-mail avec les nouvelles dates.',
        ],
        warnings: plan.paid && plan.rate < 100 ? ['Un geste au-delà se fait ensuite depuis Finances › Rembourser (pris sur la commission).'] : [],
      };
      return {
        preview, bookingId: booking.id, refunds: { ownerCents: plan.ownerRefundCents, havenCents: plan.havenRefundCents },
        mails: {
          TENANT: { subject: `Votre séjour est raccourci : ${booking.listingTitle}`, text: `Haven a modifié votre séjour à « ${booking.listingTitle} ».\n\nNouvelles dates : du ${day(startDate)} au ${day(endDate)}.${refund ? `\nRemboursement : ${formatEuros(refund / 100)} sur votre carte, sous 5 à 10 jours.` : ''}\n\nMotif : ${reason}`, button: 'Mes séjours', route: '/dashboard' },
          OWNER: { subject: `Séjour raccourci : ${booking.listingTitle}`, text: `Haven a modifié un séjour dans votre logement « ${booking.listingTitle} » (${booking.roomName}).\n\nNouvelles dates : du ${day(startDate)} au ${day(endDate)}. Les nuits retirées sont de nouveau disponibles.${plan.ownerRefundCents ? `\nVotre part est réduite de ${formatEuros(plan.ownerRefundCents / 100)}.` : ''}`, button: 'Mon espace propriétaire', route: '/owner/dashboard' },
        },
        write: (transaction, change, followUps) => {
          applyDates(transaction, followUps, booking, startDate, endDate, plan.after);
          if (settlement?.exists) transaction.update(settlement.ref, { amountCents: ownerShareCents({ ...booking, ...plan.after }), changeRefundedCents: FieldValue.increment(refund), updatedAt: change.at });
        },
      };
    }

    if (kind === 'EXTEND') {
      const booking = await readBooking(get, input.bookingId);
      const endDate = String(input.endDate || '');
      if (!isDate(endDate) || endDate <= booking.endDate) throw new BookingChangeError('La nouvelle date de départ doit être après la date actuelle.', 422);
      const exceptionalNightly = optionalNightly(input.exceptionalNightly);
      // A stay of a series not charged yet is extended in place: its amount is recalculated before the charge.
      if (!isPaid(booking) && booking.status === 'PENDING' && booking.seriesScheduled) {
        const listing = await readListing(get, booking.listingId);
        const room = listing.rooms.find(item => item.id === booking.roomId);
        if (!room) throw new BookingChangeError('Chambre introuvable.', 404);
        const others = (await query(db.collection('booking_availability').where('listingId', '==', listing.id))).docs.map(doc => doc.data() as BookingAvailability).filter(item => item.bookingId !== booking.id);
        if (!isRoomAvailableForStay(room, listing, others, booking.endDate, endDate)) throw new BookingChangeError('La chambre n’est pas libre à ces dates.');
        const own = (await query(db.collection('bookings').where('tenantId', '==', booking.tenantId))).docs.map(doc => doc.data() as Booking).filter(item => item.status !== 'CANCELLED' && item.listingId === listing.id && item.id !== booking.id);
        if (longestContinuousNights([...own, { startDate: booking.startDate, endDate }]) > MAX_STAY_NIGHTS) throw new BookingChangeError(MAX_STAY_MESSAGE, 422);
        const extra = planOffer({ nights: countNights(booking.endDate, endDate), roomNightly: room.pricePerDay, cleaningFee: 0, exceptionalNightly });
        const amounts: Amounts = { basePrice: booking.basePrice + extra.amounts.basePrice, cleaningFee: booking.cleaningFee, platformFee: booking.platformFee + extra.amounts.platformFee, totalPrice: booking.totalPrice + extra.amounts.totalPrice };
        const after = { ...booking, endDate, ...amounts };
        return {
          preview: { kind, label: CHANGE_LABELS[kind], before: view(booking), after: [view(after)],
            money: [{ label: `Ajouté (${extra.nights} nuit${extra.nights > 1 ? 's' : ''}${extra.exceptional ? ', prix exceptionnel' : ''})`, amount: extra.amounts.totalPrice }, { label: 'Nouveau montant qui sera prélevé', amount: amounts.totalPrice }],
            consequences: ['Séjour d’une série pas encore prélevé : il est prolongé directement, le nouveau montant sera prélevé à l’échéance prévue.', 'Le locataire et le propriétaire reçoivent un e-mail avec les nouvelles dates.'], warnings: [] },
          bookingId: booking.id,
          mails: {
            TENANT: { subject: `Votre séjour est prolongé : ${booking.listingTitle}`, text: `Haven a prolongé votre séjour à « ${booking.listingTitle} » jusqu’au ${day(endDate)}.\nNouveau montant prélevé à l’échéance : ${formatEuros(amounts.totalPrice)}.\n\nMotif : ${reason}`, button: 'Mes séjours', route: '/dashboard' },
            OWNER: { subject: `Séjour prolongé : ${booking.listingTitle}`, text: `Haven a prolongé un séjour dans votre logement « ${booking.listingTitle} » (${booking.roomName}) jusqu’au ${day(endDate)}.`, button: 'Mon espace propriétaire', route: '/owner/dashboard' },
          },
          write: (transaction, _change, followUps) => applyDates(transaction, followUps, booking, booking.startDate, endDate, amounts),
        };
      }
      if (booking.status !== 'CONFIRMED' || !isPaid(booking)) throw new BookingChangeError('Seul un séjour payé ou réservé dans une série peut être prolongé.');
      if (exceptionalNightly !== null && !reason) throw new BookingChangeError('Un prix exceptionnel demande un motif.', 422);
      const made = await offer('EXTEND', booking.tenantId, booking.listingId, booking.roomId, booking.endDate, endDate, { cleaning: false, sourceBookingId: booking.id, exceptionalNightly });
      return {
        preview: { kind, label: CHANGE_LABELS[kind], before: view(booking), after: [view(booking), view(made.booking, { status: 'APPROVED' })],
          money: [{ label: `À régler par le locataire (${made.plan.nights} nuit${made.plan.nights > 1 ? 's' : ''}, sans ménage${made.plan.exceptional ? ', prix exceptionnel' : ''})`, amount: made.booking.totalPrice }, { label: 'Part du propriétaire', amount: made.booking.basePrice }],
          consequences: [`Les nuits ajoutées forment un séjour qui suit le premier sans interruption, dans la même chambre.`, PAYMENT_DEADLINE, 'Le locataire reçoit un e-mail avec le lien de paiement ; le propriétaire est prévenu au paiement, comme pour une réservation.'],
          warnings: made.plan.exceptional ? [`Prix exceptionnel : ${formatEuros(made.plan.nightlyPrice)} par nuit au lieu de ${formatEuros(made.listing.rooms.find(room => room.id === booking.roomId)!.pricePerDay)}.`] : [] },
        bookingId: booking.id, relatedBookingId: made.booking.id,
        mails: { TENANT: offerMail(made.booking, `Haven vous propose de prolonger votre séjour à « ${booking.listingTitle} » jusqu’au ${day(endDate)}.`) },
        write: transaction => made.write(transaction),
      };
    }

    if (kind === 'CREATE') {
      const tenantId = String(input.tenantId || '');
      if (!ID.test(tenantId)) throw new BookingChangeError('Choisissez le membre.', 422);
      const exceptionalNightly = optionalNightly(input.exceptionalNightly);
      const made = await offer('CREATE', tenantId, input.listingId, input.roomId, input.startDate, input.endDate, { cleaning: true, exceptionalNightly });
      return {
        preview: { kind, label: CHANGE_LABELS[kind], before: null, after: [view(made.booking, { status: 'APPROVED' })],
          money: [{ label: `À régler par le locataire${made.plan.exceptional ? ' (prix exceptionnel)' : ''}`, amount: made.booking.totalPrice }, { label: 'Part du propriétaire', amount: made.booking.basePrice + made.booking.cleaningFee }, { label: 'Frais Haven', amount: made.booking.platformFee }],
          consequences: ['La chambre est retenue pour ce membre.', PAYMENT_DEADLINE, 'Avant de payer, le locataire confirme lui-même les conditions (ménage, caution, résidence principale).', 'Le propriétaire est prévenu au paiement, comme pour une réservation.'],
          warnings: made.plan.exceptional ? [`Prix exceptionnel : ${formatEuros(made.plan.nightlyPrice)} par nuit.`] : [] },
        bookingId: made.booking.id,
        mails: { TENANT: offerMail(made.booking, 'Comme convenu avec l’équipe Haven, voici le séjour réservé pour vous.') },
        write: transaction => made.write(transaction),
      };
    }

    if (kind === 'RELOCATE') {
      const booking = await readBooking(get, input.bookingId);
      const fromDate = String(input.fromDate || '');
      const relocation = planRelocation(booking, fromDate, today);
      const made = await offer('RELOCATE', booking.tenantId, input.listingId, input.roomId, fromDate, booking.endDate, { cleaning: relocation.wholeStay || input.listingId !== booking.listingId, capCents: relocation.capCents, sourceBookingId: booking.id });
      const settlement = !relocation.wholeStay ? await get(db.collection('owner_settlements').doc(booking.id)) : null;
      if (!relocation.wholeStay && settlement?.exists && !isOnBehalfPolicy(booking.connectPolicy) && !['WAITING_ARRIVAL', 'WAITING_ACCOUNT', 'RETRY', 'WAITING_TAX_INFO'].includes(settlement.data()?.state))
        throw new BookingChangeError('La part du premier propriétaire lui a déjà été versée : le relogement en cours de séjour n’est pas possible automatiquement.');
      const shortened = relocation.shorten;
      return {
        preview: { kind, label: CHANGE_LABELS[kind], before: view(booking),
          after: [...(shortened ? [view({ ...booking, endDate: fromDate, ...shortened.after })] : [view(booking, { status: 'CANCELLED' })]), view(made.booking, { status: 'APPROVED' })],
          money: [
            { label: relocation.wholeStay ? 'Remboursé au locataire (séjour annulé par Haven)' : 'Remboursé au locataire (nuits restantes)', amount: relocation.refundCents / 100 },
            { label: 'À régler pour le nouveau logement', amount: made.booking.totalPrice },
            ...(made.plan.havenCoversCents ? [{ label: 'Pris en charge par Haven', amount: made.plan.havenCoversCents / 100 }] : []),
            ...(made.booking.havenTopUp ? [{ label: 'Dont complément versé par Haven au nouveau propriétaire', amount: made.booking.havenTopUp }] : []),
          ],
          consequences: [
            relocation.wholeStay ? 'Le séjour actuel est annulé par Haven : remboursement intégral, propriétaire prévenu.' : `Le séjour actuel s’arrête le ${day(fromDate)} ; les nuits restantes sont remboursées en entier et le propriétaire ne touche rien pour elles.`,
            `Le nouveau séjour ne coûte jamais plus au locataire que ce qu’il avait payé${made.plan.havenCoversCents ? ' : Haven paie la différence' : ''}.`,
            PAYMENT_DEADLINE,
          ],
          warnings: [] },
        bookingId: booking.id, relatedBookingId: made.booking.id, cancelOriginal: relocation.wholeStay,
        refunds: shortened ? { ownerCents: shortened.ownerRefundCents, havenCents: shortened.havenRefundCents } : undefined,
        mails: {
          TENANT: offerMail(made.booking, `Haven vous reloge à « ${made.booking.listingTitle} » à partir du ${day(fromDate)}. ${relocation.wholeStay ? 'Votre séjour initial est annulé et remboursé intégralement.' : `Les nuits restantes de votre séjour initial vous sont remboursées (${formatEuros(relocation.refundCents / 100)}).`}`),
          ...(shortened ? { OWNER: { subject: `Séjour écourté par Haven : ${booking.listingTitle}`, text: `Haven a dû reloger le locataire de votre logement « ${booking.listingTitle} » (${booking.roomName}) à partir du ${day(fromDate)}.\n\nLes nuits du ${day(fromDate)} au ${day(booking.endDate)} sont de nouveau disponibles et ne vous sont pas versées.\n\nMotif : ${reason}`, button: 'Mon espace propriétaire', route: '/owner/dashboard' } } : {}),
        },
        write: (transaction, change, followUps) => {
          made.write(transaction);
          if (shortened) {
            applyDates(transaction, followUps, booking, booking.startDate, fromDate, shortened.after);
            if (settlement?.exists) transaction.update(settlement.ref, { amountCents: ownerShareCents({ ...booking, ...shortened.after }), changeRefundedCents: FieldValue.increment(relocation.refundCents), updatedAt: change.at });
          }
        },
      };
    }

    if (kind === 'NO_SHOW') {
      const booking = await readBooking(get, input.bookingId);
      assertNoShowPossible(booking);
      const release = input.release === true;
      const releasedFrom = release ? (today > booking.startDate ? today : booking.startDate) : undefined;
      return {
        preview: { kind, label: CHANGE_LABELS[kind], before: view(booking), after: [view(booking, { status: 'NO_SHOW' })],
          money: [{ label: 'Remboursé au locataire', amount: 0 }, { label: 'Part versée au propriétaire', amount: ownerShareCents(booking) / 100 }],
          consequences: ['Pas de remboursement, comme pour une annulation tardive.', 'La part du propriétaire est versée comme si l’arrivée avait eu lieu.', release ? `Les nuits à partir du ${day(releasedFrom!)} redeviennent réservables.` : 'La chambre reste réservée jusqu’à la date de départ prévue.', 'Le locataire et le propriétaire reçoivent un e-mail.'],
          warnings: [] },
        bookingId: booking.id,
        mails: {
          TENANT: { subject: `Non-présentation constatée : ${booking.listingTitle}`, text: `Vous n’êtes pas arrivé(e) au logement « ${booking.listingTitle} » le ${day(booking.startDate)} et n’avez pas annulé.\n\nConformément aux conditions de réservation, le séjour n’est pas remboursé.${release ? ' La chambre a été libérée.' : ''}\n\nSi vous pensez qu’il s’agit d’une erreur, répondez depuis votre espace en contactant Haven.`, button: 'Mes séjours', route: '/dashboard' },
          OWNER: { subject: `Non-présentation : ${booking.listingTitle}`, text: `Haven a constaté que le locataire attendu le ${day(booking.startDate)} dans votre logement « ${booking.listingTitle} » (${booking.roomName}) ne s’est pas présenté.\n\nVotre part vous est versée normalement.${release ? ` La chambre est de nouveau disponible à partir du ${day(releasedFrom!)}.` : ''}`, button: 'Mon espace propriétaire', route: '/owner/dashboard' },
        },
        write: (transaction, change) => {
          transaction.update(db.collection('bookings').doc(booking.id), { noShow: { at: change.at, adminId: admin.uid, adminName: admin.name, reason, ...(releasedFrom ? { releasedFrom } : {}) } });
          if (releasedFrom) {
            const ref = db.collection('booking_availability').doc(booking.id);
            // Nothing left to hold when the room is released from the arrival day.
            if (releasedFrom <= booking.startDate) transaction.set(ref, { id: booking.id, bookingId: booking.id, listingId: booking.listingId, roomId: booking.roomId, startDate: booking.startDate, endDate: booking.endDate, status: 'CANCELLED', updatedAt: change.at });
            else transaction.set(ref, { id: booking.id, bookingId: booking.id, listingId: booking.listingId, roomId: booking.roomId, startDate: booking.startDate, endDate: releasedFrom, status: booking.status, updatedAt: change.at });
          }
        },
      };
    }

    if (kind === 'MOVE') {
      // Simulation only: the existing move action applies it (same number of nights, same price).
      const booking = await readBooking(get, input.bookingId);
      const listing = await readListing(get, booking.listingId);
      const startDate = String(input.startDate || ''), endDate = String(input.endDate || '');
      const room = listing.rooms.find(item => item.id === (input.roomId || booking.roomId));
      if (!room) throw new BookingChangeError('Chambre introuvable.', 404);
      if (!isDate(startDate) || !isDate(endDate) || countNights(startDate, endDate) !== countNights(booking.startDate, booking.endDate)) throw new BookingChangeError('Le nouveau séjour doit garder le même nombre de nuits (le prix reste inchangé).', 422);
      const others = (await query(db.collection('booking_availability').where('listingId', '==', listing.id))).docs.map(doc => doc.data() as BookingAvailability).filter(item => item.bookingId !== booking.id);
      if (!isRoomAvailableForStay(room, listing, others, startDate, endDate)) throw new BookingChangeError('La chambre n’est pas libre à ces dates.');
      return {
        preview: { kind, label: CHANGE_LABELS[kind], before: view(booking), after: [view({ ...booking, startDate, endDate, roomName: room.name || 'Chambre' })], money: [{ label: 'Prix du séjour (inchangé)', amount: booking.totalPrice }],
          consequences: ['Même nombre de nuits, même prix : aucun paiement ni remboursement.', 'Les consignes d’arrivée et le rappel de départ suivent les nouvelles dates.'], warnings: [] },
        bookingId: booking.id, mails: {},
      };
    }
    throw new BookingChangeError('Modification inconnue.', 422);
  }

  /** New dates and amounts of a stay and its availability; the receipt and mails follow them (see apply). */
  function applyDates(transaction: Transaction, followUps: FollowUp[], booking: Booking, startDate: string, endDate: string, amounts: Amounts) {
    const at = new Date().toISOString();
    transaction.update(db.collection('bookings').doc(booking.id), { startDate, endDate, ...amounts });
    transaction.set(db.collection('booking_availability').doc(booking.id), { id: booking.id, bookingId: booking.id, listingId: booking.listingId, roomId: booking.roomId, startDate, endDate, status: booking.status, updatedAt: at });
    followUps.push({ bookingId: booking.id, startDate, endDate });
  }

  async function simulate(admin: AdminActorRef, input: Input): Promise<ChangePreview> {
    const prepared = await prepare(input, admin, ref => ref.get(), q => q.get());
    return prepared.preview;
  }

  async function refundTenant(booking: Booking, changeId: string, refunds: { ownerCents: number; havenCents: number }): Promise<BookingChangeRefund | null> {
    const total = refunds.ownerCents + refunds.havenCents;
    if (!total) return null;
    const at = new Date().toISOString();
    if (booking.paymentProvider !== 'STRIPE') return { id: `sim_change_${changeId}`, changeId, ownerCents: refunds.ownerCents, havenCents: refunds.havenCents, at, status: 'SIMULATED' };
    const sessionId = booking.checkoutSessionId || booking.stripeSessionId;
    if (!sessionId) throw new BookingChangeError('Le paiement d’origine est introuvable.', 503);
    const session = sessionId.startsWith('pi_') ? null : await deps.stripe().checkout.sessions.retrieve(sessionId);
    const paymentIntent = !session ? sessionId : typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
    if (!paymentIntent) throw new BookingChangeError('Le paiement d’origine est introuvable.', 503);
    // Two refunds so each side bears exactly its part: the owner's share (transfer reversed), then Haven's fee.
    const parts: [number, RefundBearer, string][] = [[refunds.ownerCents, 'OWNER_SHARE', 'owner'], [refunds.havenCents, 'HAVEN_ONLY', 'haven']];
    const ids: string[] = []; let pending = false;
    for (const [amount, bearer, side] of parts) {
      if (!amount) continue;
      const refund = await deps.stripe().refunds.create({ payment_intent: paymentIntent, amount, ...refundOptionsFor(booking.connectPolicy, bearer), metadata: { bookingId: booking.id, changeId, kind: 'haven-booking-change', side } },
        { idempotencyKey: `haven-change-${changeId}-${side}` });
      if (['failed', 'canceled'].includes(refund.status || '')) throw new BookingChangeError('Stripe a refusé le remboursement. Rien n’a été modifié.', 503);
      if (refund.status !== 'succeeded') pending = true;
      ids.push(refund.id);
    }
    return { id: ids.join('+'), changeId, ownerCents: refunds.ownerCents, havenCents: refunds.havenCents, at, status: pending ? 'PENDING' : 'COMPLETED' };
  }

  async function apply(admin: AdminActorRef, input: Input) {
    if (input.kind === 'MOVE') throw new BookingChangeError('Le déplacement s’applique avec l’action Déplacer.', 422);
    const changeRef = db.collection('booking_changes').doc();
    // The refund comes first (idempotent per change); the change is then written after checking everything again.
    const first = await prepare(input, admin, ref => ref.get(), q => q.get());
    const source = (await db.collection('bookings').doc(first.bookingId).get()).data() as Booking | undefined;
    let refund: BookingChangeRefund | null = null;
    if (source && first.refunds && (first.refunds.ownerCents || first.refunds.havenCents)) refund = await refundTenant({ ...source, id: first.bookingId }, changeRef.id, first.refunds);
    try {
      const change = await db.runTransaction(async transaction => {
        const prepared = await prepare(input, admin, ref => transaction.get(ref), q => transaction.get(q));
        if (refund && (prepared.refunds?.ownerCents !== refund.ownerCents || prepared.refunds?.havenCents !== refund.havenCents)) throw new BookingChangeError('Le séjour a changé pendant l’opération.', 409);
        // Every read happens before the first write of the transaction.
        const [receiptSnap, arrivalJob, departureJob] = await Promise.all([
          transaction.get(db.collection('reservation_confirmations').doc(prepared.bookingId)),
          transaction.get(db.collection('reservation_mail_outbox').doc(`${prepared.bookingId}-ARRIVAL`)),
          transaction.get(db.collection('reservation_mail_outbox').doc(`${prepared.bookingId}-DEPARTURE_REMINDER`)),
        ]);
        const at = new Date().toISOString();
        const record: BookingChangeRecord = { id: changeRef.id, kind: input.kind as ChangeKind, bookingId: prepared.bookingId, ...(prepared.relatedBookingId ? { relatedBookingId: prepared.relatedBookingId } : {}), at,
          adminId: admin.uid, adminName: admin.name, reason: reasonOf(input.reason), before: prepared.preview.before, after: prepared.preview.after, money: prepared.preview.money, mails: prepared.mails };
        const followUps: FollowUp[] = [];
        prepared.write?.(transaction, record, followUps);
        for (const followUp of followUps) {
          if (followUp.bookingId !== prepared.bookingId || !receiptSnap.exists) continue;
          const receipt = { ...receiptSnap.data(), startDate: followUp.startDate, endDate: followUp.endDate } as ReservationConfirmation;
          receipt.instructionsDueAt = instructionsDueAt({ startDate: followUp.startDate, checkInTime: receipt.checkInTime, paidAt: receipt.paidAt }, receipt.timeZone);
          transaction.update(receiptSnap.ref, { startDate: followUp.startDate, endDate: followUp.endDate, instructionsDueAt: receipt.instructionsDueAt });
          if (arrivalJob.exists && arrivalJob.data()?.status !== 'SENT') transaction.update(arrivalJob.ref, { nextAttemptAt: receipt.instructionsDueAt, status: 'PENDING' });
          if (departureJob.exists && departureJob.data()?.status !== 'SENT') transaction.update(departureJob.ref, { nextAttemptAt: departureReminderDueAt(receipt), status: 'PENDING' });
        }
        if (refund && source) {
          transaction.update(db.collection('bookings').doc(prepared.bookingId), { changeRefunds: FieldValue.arrayUnion(refund) });
          const paymentId = `change_${changeRef.id}`;
          transaction.set(db.collection('payments').doc(paymentId), { id: paymentId, bookingId: prepared.bookingId, listingId: source.listingId, ownerId: source.ownerId, tenantId: source.tenantId,
            amount: (refund.ownerCents + refund.havenCents) / 100, provider: source.paymentProvider || 'SIMULATION', isTest: source.paymentIsTest === true || source.paymentProvider !== 'STRIPE',
            currency: 'EUR', status: refund.status === 'PENDING' ? 'PENDING' : 'REFUNDED', type: 'REFUND', createdAt: at, changeId: changeRef.id });
        }
        transaction.create(changeRef, record);
        const audit = db.collection('admin_audit').doc();
        transaction.create(audit, { id: audit.id, actorId: admin.uid, actorName: admin.name, action: `BOOKING_${record.kind}`, category: 'BOOKING', targetType: 'BOOKING', targetId: record.bookingId, summary: `${CHANGE_LABELS[record.kind]} : ${record.reason}`, createdAt: at });
        for (const audience of ['TENANT', 'OWNER'] as const) {
          if (!record.mails[audience]) continue;
          const job: BookingChangeMailJob = { kind: 'BOOKING_CHANGE', changeId: changeRef.id, audience, occurredAt: at, status: 'PENDING', attempts: 0, nextAttemptAt: at };
          transaction.create(db.collection('reservation_mail_outbox').doc(`${changeRef.id}-${audience}`), job);
        }
        return { record, cancelOriginal: prepared.cancelOriginal === true };
      });
      deps.notifyMail();
      if (change.record.relatedBookingId) await assignBookingReference(db, change.record.relatedBookingId).catch(() => null);
      return { changeId: change.record.id, relatedBookingId: change.record.relatedBookingId, cancelOriginal: change.cancelOriginal };
    } catch (error) {
      if (!refund) throw error;
      // The tenant was refunded but the stay could not be changed: leave a trace and say so plainly.
      const audit = db.collection('admin_audit').doc();
      await audit.set({ id: audit.id, actorId: admin.uid, actorName: admin.name, action: 'BOOKING_CHANGE_INCOMPLETE', category: 'BOOKING', targetType: 'BOOKING', targetId: first.bookingId,
        summary: `Remboursement de ${formatEuros((refund.ownerCents + refund.havenCents) / 100)} fait (${refund.id}) mais séjour non modifié : ${error instanceof Error ? error.message : 'erreur'}`, createdAt: new Date().toISOString() }).catch(() => undefined);
      throw new BookingChangeError(`Le locataire a été remboursé, mais le séjour n’a pas pu être modifié (${error instanceof Error ? error.message : 'erreur'}). Vérifiez le séjour avant toute autre action : relancer la même modification ne rembourse pas une seconde fois.`, 409);
    }
  }

  /** History of a stay's changes, newest first (the stay itself or an offer made from it). */
  async function history(bookingId: string) {
    if (!ID.test(bookingId)) throw new BookingChangeError('Réservation invalide.', 422);
    const [own, related] = await Promise.all([
      db.collection('booking_changes').where('bookingId', '==', bookingId).get(),
      db.collection('booking_changes').where('relatedBookingId', '==', bookingId).get(),
    ]);
    const all = new Map([...own.docs, ...related.docs].map(doc => [doc.id, doc.data() as BookingChangeRecord]));
    return [...all.values()].map(({ mails: _mails, ...rest }) => rest).sort((a, b) => b.at.localeCompare(a.at));
  }

  /** E-mail of a change for the tenant or the owner, as recorded with the change. */
  async function mailFor(job: BookingChangeMailJob, appOrigin?: string) {
    const change = (await db.collection('booking_changes').doc(job.changeId).get()).data() as BookingChangeRecord | undefined;
    const content = change?.mails?.[job.audience];
    if (!change || !content) return null;
    const booking = (await db.collection('bookings').doc(job.audience === 'TENANT' && change.kind !== 'SHORTEN' && change.kind !== 'NO_SHOW' && change.relatedBookingId ? change.relatedBookingId : change.bookingId).get()).data() as Booking | undefined;
    if (!booking) return null;
    const person = (await db.collection('users').doc(job.audience === 'TENANT' ? booking.tenantId : booking.ownerId).get()).data();
    if (!person?.email) return null;
    const text = `Bonjour${person.firstName ? ` ${person.firstName}` : ''},\n\n${content.text}\n\nL’équipe Haven`;
    return { to: String(person.email), mail: withLayout(content.subject, text, { listingTitle: booking.listingTitle || 'Haven' }, appOrigin, content.button, content.route) };
  }

  return { simulate, apply, history, mailFor };
}
