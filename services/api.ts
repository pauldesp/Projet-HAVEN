import { withStoredPhotos } from './listingPhotos';
import { conversationsByPerson } from './conversations';
import { isHavenThreadKey } from './havenThread';
import type { OwnerConnectView, OwnerSettlementView } from './stripeConnect';
import { assertCleaningPolicyAccepted } from './cleaningPolicy';
import { submitInventoryReport } from './inventorySubmission';
import { loadAvailability, listenAvailability } from './publicAvailability';
import { isOwnerBookingVisible } from './bookingVisibility';
import { hasVerificationException } from './verificationException';

import { routeStayIssue } from './stayIssueRouting';
import { db, auth } from '../firebase';
import { collection, getDocs, getDoc, doc, setDoc, updateDoc, query, where, deleteField, onSnapshot } from 'firebase/firestore';
import type { IdentityDocumentType } from '../types';
import { Listing, User, Booking, BookingAvailability, ListingStatus, UserStatus, Message, ContactRequest, Report, Incident, Payment, OwnerPayout, InventoryReport, AppDocument, HousematePreview, AdminAuditEntry } from '../types';
import { authenticatedFetch } from './serverApi';
import { needsNewReview } from './listingChanges';
import { hasMissingRoomPhoto, normalizeListingPhotos } from './media';
import { normalizeListingDescription } from './listingDescription';
import { hasIncompleteRoom, hasRoomWithoutOption } from './roomValidation';
import { HavenError, httpError, reportError, userFacingErrorMessage } from './errorHandling';


// Helper to handle firestore errors with context
const handleFirestoreError = (error: any, operation: string, path: string) => {
  const errorMessage = error instanceof Error ? error.message : String(error);
  const errInfo = {
    error: errorMessage,
    operationType: (operation.toLowerCase().includes('get') || operation.toLowerCase().includes('list')) ? 'get' : 'write',
    path: path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    }
  };
  reportError(errInfo, `Firebase ${operation} ${path}`);
  throw new Error(userFacingErrorMessage(error));
};

// A real-time listener can fail transiently while a mobile browser reconnects.
// Never throw from its error callback: doing so would take down the entire UI.
const logFirestoreListenerError = (error: unknown, operation: string, path: string) => {
  reportError(error, `Écoute Firebase ${operation} ${path}`);
};


/** Limited view of another member, served by the server (no e-mail, phone or documents). */
async function publicProfile(id: string): Promise<User | undefined> {
  const response = await authenticatedFetch(`/api/users/${encodeURIComponent(id)}/public-profile`);
  if (!response.ok) return undefined;
  const data = await response.json();
  return { lastName: '', avatarUrl: '', email: '', ...data, id } as User;
}

/** Sends one photo to Firebase Storage through the server and returns its address (services/listingPhotos.ts). */
async function uploadListingPhoto(listingId: string, photo: string): Promise<string> {
  const response = await authenticatedFetch('/api/listing-photos', { method: 'POST', body: JSON.stringify({ listingId, photo }) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || typeof payload.url !== 'string') throw httpError(payload.error || 'La photo n’a pas pu être enregistrée.', response.status);
  return payload.url;
}

export const apiService = {
  admin: {
    async setVerificationException(targetType: 'USER' | 'LISTING', id: string, mode: 'GRANT' | 'REVOKE', reason: string) {
      const response = await authenticatedFetch(`/api/admin/verification-exceptions/${targetType}/${encodeURIComponent(id)}`, {
        method: 'POST', body: JSON.stringify({ mode, reason })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return payload as ReturnType<typeof import('./verificationException').prepareVerificationException>;
    },
    async createAdministrator(input: { email: string; firstName: string; lastName: string; adminRole: string }) {
      const response = await authenticatedFetch('/api/admin/staff', {
        method: 'POST',
        body: JSON.stringify(input)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return payload.user as User;
    },
    async changeAdministratorRole(userId: string, adminRole: string) {
      const response = await authenticatedFetch(`/api/admin/staff/${encodeURIComponent(userId)}`, { method: 'PATCH', body: JSON.stringify({ adminRole }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
    },
    async revokeAdministrator(userId: string) {
      const response = await authenticatedFetch(`/api/admin/staff/${encodeURIComponent(userId)}`, { method: 'DELETE' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
    },
    async listAudit(): Promise<AdminAuditEntry[]> {
      const response = await authenticatedFetch('/api/admin/audit');
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return Array.isArray(payload.entries) ? payload.entries as AdminAuditEntry[] : [];
    },
    async recordAudit(entry: Omit<AdminAuditEntry, 'id' | 'actorId' | 'actorName' | 'createdAt'>) {
      const response = await authenticatedFetch('/api/admin/audit', {
        method: 'POST',
        body: JSON.stringify(entry)
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw httpError(payload.error, response.status);
      }
    }
  },
  users: {
    async moderateProfile(userId: string, status: 'REJECTED' | 'BANNED', reason: string) {
      const response = await authenticatedFetch(`/api/admin/users/${encodeURIComponent(userId)}/moderate`, {
        method: 'POST', body: JSON.stringify({ status, reason })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return payload as Partial<User>;
    },
    async requestCorrection(userId: string, message: string) {
      const response = await authenticatedFetch(`/api/admin/users/${encodeURIComponent(userId)}/request-correction`, { method: 'POST', body: JSON.stringify({ message }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return payload as Partial<User>;
    },
    async approveProfile(userId: string) {
      const response = await authenticatedFetch(`/api/admin/users/${encodeURIComponent(userId)}/approve`, {
        method: 'POST', body: JSON.stringify({ identityReviewed: true, residenceReviewed: true })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return payload as Pick<User, 'status' | 'identityVerified' | 'isVerified' | 'idVerifiedAt'>;
    },
    async getAll(): Promise<User[]> {
      try {
        const snapshot = await getDocs(collection(db, 'users'));
        return snapshot.docs.map(doc => doc.data() as User);
      } catch (e) {
        return handleFirestoreError(e, 'GET_ALL', 'users');
      }
    },
    async getById(id: string): Promise<User | undefined> {
      try {
        // Private profiles are readable only by their owner and administrators.
        if (auth.currentUser?.uid !== id) {
          const own = await getDoc(doc(db, 'users', id)).catch(() => undefined);
          if (own?.exists()) return { ...own.data(), id } as User;
          return await publicProfile(id);
        }
        const userDoc = await getDoc(doc(db, 'users', id));
        return userDoc.exists() ? (userDoc.data() as User) : undefined;
      } catch (e) {
        return handleFirestoreError(e, 'GET_BY_ID', `users/${id}`);
      }
    },
    async getByIds(ids: string[]): Promise<User[]> {
      if (!ids.length) return [];
      try {
        const results = await Promise.allSettled(ids.map(id => apiService.users.getById(id)));
        return results.flatMap((result, index) => {
          if (result.status === 'rejected') {
            console.warn('Profil indisponible', ids[index]);
            return [];
          }
          return result.value ? [result.value] : [];
        });
      } catch (e) {
        return handleFirestoreError(e, 'GET_BY_IDS', `users?ids=${ids.join(',')}`);
      }
    },
    async updateProfile(user: User) {
      try {
        await setDoc(doc(db, 'users', user.id), user);
      } catch (e) {
        handleFirestoreError(e, 'UPDATE', `users/${user.id}`);
      }
    },
    async updateStatus(id: string, status: UserStatus, rejectionReason?: string) {
      try {
        const updateData: any = { status };
        if (status === 'APPROVED') {
          updateData.rejectionReason = deleteField();
        } else if (rejectionReason) {
          updateData.rejectionReason = rejectionReason;
        }
        await updateDoc(doc(db, 'users', id), updateData);
      } catch (e) {
        handleFirestoreError(e, 'UPDATE_STATUS', `users/${id}`);
      }
    },
    async toggleFavorite(userId: string, listingId: string) {
      try {
        const userDoc = await getDoc(doc(db, 'users', userId));
        if (userDoc.exists()) {
          const user = userDoc.data() as User;
          const favorites = user.favorites || [];
          const newFavorites = favorites.includes(listingId)
            ? favorites.filter(id => id !== listingId)
            : [...favorites, listingId];
          await updateDoc(doc(db, 'users', userId), { favorites: newFavorites });
        }
      } catch (e) {
        handleFirestoreError(e, 'TOGGLE_FAVORITE', `users/${userId}`);
      }
    },
    async uploadDocument(userId: string, type: 'idCard' | 'proofOfAddress' | 'proofOfOwnership' | 'proofOfIncome' | 'studentCard', url: string, identity?: { side: 'FRONT' | 'BACK'; documentType: IdentityDocumentType }) {
      try {
        if (type !== 'idCard') throw new Error('Seule la pièce d’identité est demandée pour le moment.');
        if (auth.currentUser?.uid !== userId) throw new Error('Vous ne pouvez transmettre que votre propre pièce d’identité.');
        const response = await authenticatedFetch('/api/users/me/identity-document', {
          method: 'POST',
          body: JSON.stringify({ documentDataUrl: url, ...(identity || {}) })
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw httpError(payload.error, response.status);
        }
        return response.json() as Promise<{ status: 'PENDING'; identityVerified: false }>;
      } catch (e) {
        if (e instanceof Error) throw e;
        handleFirestoreError(e, 'UPLOAD_DOCUMENT', `users/${userId}`);
      }
    },
    async updatePersonalDetails(userId: string, details: { firstName: string; lastName: string; birthDate: string; phone: string }) {
      if (auth.currentUser?.uid !== userId) throw new Error('Session invalide. Reconnectez-vous puis réessayez.');
      const response = await authenticatedFetch('/api/users/me/personal-details', {
        method: 'POST', body: JSON.stringify(details)
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw httpError(payload.error, response.status);
      }
    },
    async updatePhoneForVerification(userId: string, phone: string) {
      if (auth.currentUser?.uid !== userId) throw new Error('Session invalide. Reconnectez-vous puis réessayez.');
      const response = await authenticatedFetch('/api/users/me/phone-for-verification', {
        method: 'POST', body: JSON.stringify({ phone })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw httpError(payload.error, response.status);
      }
    },
    async submitVerification(role: 'TENANT' | 'OWNER', terms?: { accepted: boolean; version: string }) {
      const response = await authenticatedFetch('/api/users/me/submit-verification', {
        method: 'POST',
        body: JSON.stringify({ role, acceptTerms: terms?.accepted, termsVersion: terms?.version })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw httpError(payload.error, response.status);
      }
      return response.json() as Promise<{ status: 'PENDING'; verificationSubmittedAt: string }>;
    },
    async confirmEmail() {
      const response = await authenticatedFetch('/api/users/me/confirm-email', { method: 'POST', body: '{}' });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw httpError(payload.error, response.status);
      }
      return response.json() as Promise<{ emailVerified: true; emailVerifiedAt: string }>;
    },
    async confirmPhone() {
      const response = await authenticatedFetch('/api/users/me/confirm-phone', { method: 'POST', body: '{}' });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw httpError(payload.error, response.status);
      }
      return response.json() as Promise<{ phoneVerified: true; phoneVerifiedAt: string }>;
    },
    async verifyIdentity(userId: string) {
      try {
        await updateDoc(doc(db, 'users', userId), {
          identityVerified: true,
          idVerifiedAt: new Date().toISOString(),
          isVerified: true
        });
      } catch (e) {
        handleFirestoreError(e, 'VERIFY_IDENTITY', `users/${userId}`);
      }
    },
    async delete(id: string) {
      try {
        // In a real app, we might want to soft delete or handle related data
        // For this admin tool, we'll do a direct delete for now if requested
        // But usually we just change status to REJECTED or BANNED
        await updateDoc(doc(db, 'users', id), { status: 'REJECTED' });
      } catch (e) {
        handleFirestoreError(e, 'DELETE_USER', `users/${id}`);
      }
    }
  },

  listings: {
    async review(id: string, status: 'APPROVED' | 'REJECTED', reviewed: boolean, reason?: string) {
      const response = await authenticatedFetch(`/api/admin/listings/${encodeURIComponent(id)}/review`, {
        method: 'POST', body: JSON.stringify({ status, reviewed, reason })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return payload;
    },
    async getAll() {
      try {
        const snapshot = await getDocs(collection(db, 'listings'));
        return snapshot.docs.map(doc => normalizeListingDescription(normalizeListingPhotos(doc.data() as Listing)));
      } catch (e) {
        return handleFirestoreError(e, 'GET_ALL', 'listings');
      }
    },
    async getById(id: string) {
      try {
        const userDoc = await getDoc(doc(db, 'listings', id));
        return userDoc.exists() ? normalizeListingDescription(normalizeListingPhotos(userDoc.data() as Listing)) : undefined;
      } catch (e) {
        return handleFirestoreError(e, 'GET_BY_ID', `listings/${id}`);
      }
    },
    async create(listing: Listing) {
      try {
        assertCleaningPolicyAccepted(listing.cleaningPolicyVersion);
        if (!auth.currentUser || listing.ownerId !== auth.currentUser.uid) throw new HavenError('Vous devez être connecté en tant que propriétaire pour créer ce logement.', '401');
        if (hasIncompleteRoom(listing.rooms)) throw new Error('Chaque chambre doit avoir un nom, un prix par nuit et une surface.');
        if (hasRoomWithoutOption(listing.rooms)) throw new Error('Chaque chambre doit disposer d’au moins une option du cahier des charges HAVEN.');
        if (listing.galleryUrls.length < 3 || hasMissingRoomPhoto(listing.rooms)) throw new Error('Ajoutez au moins trois photos des parties communes et une photo par chambre.');
        listing = await withStoredPhotos(listing, photo => uploadListingPhoto(listing.id, photo));
        const normalizedListing = normalizeListingDescription(normalizeListingPhotos({
          ...listing,
          bookingMode: 'INSTANT',
          // A proprietor may submit a listing, but only an administrator may publish it.
          status: 'PENDING'
        }));
        const profile = await getDoc(doc(db, 'users', auth.currentUser.uid));
        if (hasVerificationException(profile.data() || {})) {
          const response = await authenticatedFetch('/api/listings/test-create', { method: 'POST', body: JSON.stringify({ listing: normalizedListing }) });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw httpError(result.error, response.status);
          return result as Listing;
        }
        await setDoc(doc(db, 'listings', listing.id), normalizedListing);
        return normalizedListing;
      } catch (e) {
        return handleFirestoreError(e, 'CREATE', `listings/${listing.id}`);
      }
    },
    /** Blocks or unblocks dates for the whole listing or one room, without re-validating the listing. */
    async saveBlockedDates(listingId: string, target: string, dates: string[]) {
      const response = await authenticatedFetch(`/api/listings/${encodeURIComponent(listingId)}/blocked-dates`, { method: 'POST', body: JSON.stringify({ target, dates }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error || 'Les dates n’ont pas pu être enregistrées.', response.status);
      return payload as { target: string; dates: string[] };
    },
    async update(listing: Listing) {
      try {
        if (listing.cleaningPolicyVersion !== undefined) assertCleaningPolicyAccepted(listing.cleaningPolicyVersion);
        if (!auth.currentUser) throw new HavenError('Vous n’êtes pas autorisé à modifier ce logement.', '403');
        // An administrator may correct a listing (remove a photo, fix a text) without sending it back to review.
        const isAdminEditor = listing.ownerId !== auth.currentUser.uid && (await getDoc(doc(db, 'users', auth.currentUser.uid))).data()?.role === 'ADMIN';
        if (listing.ownerId !== auth.currentUser.uid && !isAdminEditor) throw new HavenError('Vous n’êtes pas autorisé à modifier ce logement.', '403');
        const existingSnapshot = await getDoc(doc(db, 'listings', listing.id));
        if (!existingSnapshot.exists()) throw new HavenError('Ce logement n’existe plus.', '404');
        const existingListing = existingSnapshot.data() as Listing;
        if (existingListing.ownerId !== auth.currentUser.uid && !isAdminEditor) throw new HavenError('Vous n’êtes pas autorisé à modifier ce logement.', '403');
        if (hasIncompleteRoom(listing.rooms)) throw new HavenError('Chaque chambre doit avoir un nom, un prix par nuit et une surface.', '422');
        if (hasRoomWithoutOption(listing.rooms)) throw new HavenError('Chaque chambre doit disposer d’au moins une option du cahier des charges HAVEN.', '422');
        if (listing.galleryUrls.length < 3 || hasMissingRoomPhoto(listing.rooms)) throw new HavenError('Ajoutez au moins trois photos des parties communes et une photo par chambre.', '422');
        const removedRoomIds = new Set((existingListing.rooms || [])
          .filter(existingRoom => !listing.rooms.some(room => room.id === existingRoom.id))
          .map(room => room.id));
        if (removedRoomIds.size > 0) {
          const availabilitySnapshot = await getDocs(query(collection(db, 'booking_availability'), where('listingId', '==', listing.id)));
          const hasActiveBooking = availabilitySnapshot.docs
            .map(item => item.data() as BookingAvailability)
            .some(item => removedRoomIds.has(item.roomId) && ['PENDING', 'APPROVED', 'CONFIRMED'].includes(item.status));
          if (hasActiveBooking) {
            throw new HavenError('Une chambre avec une réservation active ne peut pas être supprimée. Annulez d’abord la réservation concernée.', '409');
          }
        }
        listing = await withStoredPhotos(listing, photo => uploadListingPhoto(listing.id, photo));
        const normalizedListing = normalizeListingDescription(normalizeListingPhotos({
          ...listing,
          bookingMode: 'INSTANT',
          ownerId: existingListing.ownerId,
          // Modified texts, photos or address of a published listing go back to Haven's review.
          // A refused listing saved again by its owner is sent back to review too.
          status: !isAdminEditor && (needsNewReview(existingListing, listing) || existingListing.status === 'REJECTED') ? 'PENDING' : existingListing.status
        }));
        await setDoc(doc(db, 'listings', listing.id), normalizedListing);
        return normalizedListing;
      } catch (e) {
        return handleFirestoreError(e, 'UPDATE', `listings/${listing.id}`);
      }
    },
    async updateStatus(id: string, status: ListingStatus, rejectionReason?: string) {
      try {
        const updateData: any = { status };
        if (status === 'APPROVED') {
          updateData.rejectionReason = deleteField();
        } else if (rejectionReason) {
          updateData.rejectionReason = rejectionReason;
        }
        await updateDoc(doc(db, 'listings', id), updateData);
      } catch (e) {
        handleFirestoreError(e, 'UPDATE_STATUS', `listings/${id}`);
      }
    },
  },

  bookings: {
    async getById(id: string): Promise<Booking | undefined> {
      try {
        const bookingDoc = await getDoc(doc(db, 'bookings', id));
        if (!bookingDoc.exists()) return undefined;
        const b = bookingDoc.data() as Booking;
        if (b.ownerId === auth.currentUser?.uid && b.tenantId !== auth.currentUser?.uid && !isOwnerBookingVisible(b)) return undefined;
        return b;
      } catch (e) {
        return handleFirestoreError(e, 'GET_BY_ID', `bookings/${id}`);
      }
    },
    async create(booking: Booking, occupant: Record<string, unknown> = {}, promoCode = '') {
      try {
        if (!auth.currentUser || booking.tenantId !== auth.currentUser.uid) {
          throw new HavenError('Vous devez être connecté pour réserver.', '401');
        }
        const response = await authenticatedFetch('/api/bookings', {
          method: 'POST',
          body: JSON.stringify({ id: booking.id, listingId: booking.listingId, roomId: booking.roomId, startDate: booking.startDate, endDate: booking.endDate, cleaningPolicyVersion: booking.cleaningPolicyVersion, depositPolicyVersion: booking.depositConsent?.version, residenceDeclarationVersion: booking.residenceDeclaration?.version, ...occupant, promoCode })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw httpError(payload.error || 'Impossible de créer la réservation', response.status);
        return payload.booking as Booking;
      } catch (e) {
        throw e;
      }
    },
    /** Reserves every stay of a recurring search at once; only the first stay is paid now. */
    async createSeries(input: { seriesId: string; listingId: string; stays: { id: string; roomId: string; startDate: string; endDate: string }[]; cleaningPolicyVersion: string; autoChargeConsentVersion: string; depositPolicyVersion: string; residenceDeclarationVersion: string; forSomeoneElse?: boolean; occupant?: Record<string, string>; guardianDeclarationVersion?: string; parentalAuthorization?: string }) {
      if (!auth.currentUser) throw new HavenError('Vous devez être connecté pour réserver.', '401');
      const response = await authenticatedFetch('/api/booking-series', { method: 'POST', body: JSON.stringify(input) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error || 'Impossible de réserver ces séjours', response.status);
      return payload as { bookings: Booking[] };
    },
    async getByUserId(userId: string) {
      try {
        // Expired review windows are finalized idempotently on the server, even
        // if its scheduled worker was temporarily unavailable.
        try {
          await authenticatedFetch('/api/reviews/finalize-expired', { method: 'POST', body: '{}' });
        } catch (error) {
          console.warn('Automatic review catch-up will retry in the background', error);
        }
        const q = query(collection(db, 'bookings'), where('tenantId', '==', userId));
        const snapshot = await getDocs(q);
        const list = snapshot.docs.map(doc => doc.data() as Booking);
        return list;
      } catch (e) {
        return handleFirestoreError(e, 'GET_BOOKINGS_BY_USER', `bookings?tenantId=${userId}`);
      }
    },
    async getByListingId(listingId: string) {
      try {
        const q = query(collection(db, 'bookings'), where('listingId', '==', listingId));
        const snapshot = await getDocs(q);
        const list = snapshot.docs.map(doc => doc.data() as Booking);
        return list;
      } catch (e) {
        return handleFirestoreError(e, 'GET_BOOKINGS_BY_LISTING', `bookings?listingId=${listingId}`);
      }
    },
    async getByOwnerId(ownerId: string) {
      try {
        const q = query(collection(db, 'bookings'), where('ownerId', '==', ownerId), where('paymentStatus', '==', 'PAID'));
        const snapshot = await getDocs(q);
        const list = snapshot.docs.map(doc => doc.data() as Booking);
        return list.filter(isOwnerBookingVisible);
      } catch (e) {
        return handleFirestoreError(e, 'GET_BOOKINGS_BY_OWNER', `bookings?ownerId=${ownerId}`);
      }
    },
    async updateStatus(bookingId: string, status: Booking['status']) {
      if (status !== 'COMPLETED') throw new Error('Les réservations sont confirmées uniquement après paiement.');
      const path = 'complete';
      const response = await authenticatedFetch(`/api/bookings/${encodeURIComponent(bookingId)}/${path}`, {
        method: 'POST', body: JSON.stringify({ status })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error || 'Impossible de modifier cette réservation', response.status);
      return status === 'COMPLETED' ? payload.completedAt : payload;
    },
    listenByParticipant(userId: string, role: 'OWNER' | 'TENANT', callback: (bookings: Booking[]) => void, onError: () => void) {
      const fail = (error: Error) => { logFirestoreListenerError(error, 'BOOKINGS', userId); onError(); };
      if (role === 'TENANT') return onSnapshot(query(collection(db, 'bookings'), where('tenantId', '==', userId)), snapshot => callback(snapshot.docs.map(item => ({ ...item.data(), id: item.id } as Booking))), fail);
      // Owners see paid stays and the reserved later stays of recurring series, charged before arrival.
      const groups: Record<'paid' | 'scheduled', Booking[]> = { paid: [], scheduled: [] };
      const emit = () => callback([...new Map([...groups.paid, ...groups.scheduled].map(booking => [booking.id, booking])).values()].filter(isOwnerBookingVisible));
      const listen = (key: keyof typeof groups, field: 'paymentStatus' | 'seriesScheduled', value: string | boolean) => onSnapshot(
        query(collection(db, 'bookings'), where('ownerId', '==', userId), where(field, '==', value)),
        snapshot => { groups[key] = snapshot.docs.map(item => ({ ...item.data(), id: item.id } as Booking)); emit(); }, fail);
      const stops = [listen('paid', 'paymentStatus', 'PAID'), listen('scheduled', 'seriesScheduled', true)];
      return () => stops.forEach(stop => stop());
    },
    async cancel(bookingId: string, reason: string) {
      const response = await authenticatedFetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error || 'Annulation impossible', payload.code || response.status);
      return payload as { success: true; status: 'CANCELLED'; cancellation: NonNullable<Booking['cancellation']> };
    }
  },

  availability: {
    getByListingId: (listingId: string) => loadAvailability(listingId),
    listenAll: (callback: (items: BookingAvailability[]) => void, onError?: (error: Error) => void) => listenAvailability(undefined, callback, onError),
    listenByListingId: (listingId: string, callback: (items: BookingAvailability[]) => void, onError?: (error: Error) => void) => listenAvailability(listingId, callback, onError),
  },

  housemates: {
    async getForStay(listingId: string, roomId: string, startDate: string, endDate: string): Promise<HousematePreview[]> {
      try {
        const params = new URLSearchParams({ roomId, start: startDate, end: endDate });
        const response = await authenticatedFetch(`/api/listings/${encodeURIComponent(listingId)}/housemates?${params.toString()}`);
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw httpError(payload.error, response.status);
        }
        const payload = await response.json() as { housemates?: HousematePreview[] };
        return Array.isArray(payload.housemates) ? payload.housemates : [];
      } catch (e) {
        return handleFirestoreError(e, 'GET_HOUSEMATES', `listings/${listingId}/housemates`);
      }
    }
  },

  reviews: {
    async create(review: any) {
      try {
        const response = await authenticatedFetch(`/api/bookings/${encodeURIComponent(review.bookingId)}/review`, {
          method: 'POST', body: JSON.stringify({ rating: review.rating, comment: review.comment, ...(review.platformFeedback ? { platformFeedback: review.platformFeedback } : {}) })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Impossible d’enregistrer cet avis.');
        return data;
      } catch (e) {
        throw e;
      }
    },
    async getByAuthorId(authorId: string) {
      try {
        const q = query(collection(db, 'reviews'), where('authorId', '==', authorId));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(item => item.data());
      } catch (e) {
        return handleFirestoreError(e, 'GET_REVIEWS_BY_AUTHOR', `reviews?authorId=${authorId}`);
      }
    },
    async getByTargetId(targetId: string) {
      try {
        const q = query(collection(db, 'reviews'), where('targetId', '==', targetId));
        const snapshot = await getDocs(q);
        // Reviews hidden by Haven moderation are not shown publicly.
        return snapshot.docs.map(doc => doc.data()).filter(review => !review.hiddenByHaven);
      } catch (e) {
        return handleFirestoreError(e, 'GET_REVIEWS_BY_TARGET', `reviews?targetId=${targetId}`);
      }
    }
  },

  messages: {
    /** A member writes to the Haven team (server-side: this conversation has no booking). */
    async sendToHaven(content: string) {
      const response = await authenticatedFetch('/api/messages/haven', { method: 'POST', body: JSON.stringify({ content }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return payload as Message;
    },
    async create(message: Message) {
      try {
        await setDoc(doc(db, 'messages', message.id), message);
        return message;
      } catch (e) {
        return handleFirestoreError(e, 'CREATE_MESSAGE', `messages/${message.id}`);
      }
    },
    async getByBookingId(bookingId: string) {
      if (!auth.currentUser) return [];
      try {
        const q = query(
          collection(db, 'messages'), 
          where('bookingId', '==', bookingId),
          where('participants', 'array-contains', auth.currentUser.uid)
        );
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => doc.data() as Message).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
      } catch (e) {
        return handleFirestoreError(e, 'GET_MESSAGES_BY_BOOKING', `messages?bookingId=${bookingId}`);
      }
    },
    async markAsRead(bookingId: string, userId: string) {
      if (!userId) return;
      try {
        const q = query(
          collection(db, 'messages'),
          where('participants', 'array-contains', userId),
          where('bookingId', '==', bookingId),
          where('receiverId', '==', userId),
          where('isRead', '==', false)
        );
        const snapshot = await getDocs(q);
        if (snapshot.empty) return;
        
        const updates = snapshot.docs.map(d => updateDoc(doc(db, 'messages', d.id), { isRead: true }));
        await Promise.all(updates);
      } catch (e) {
        console.error('Error marking messages as read:', e);
        // Important: we don't necessarily want to crash the UI for markAsRead failures, 
        // but we want to log it if it's a permission issue
        const errorMsg = e instanceof Error ? e.message : String(e);
        if (errorMsg.toLowerCase().includes('permission')) {
           handleFirestoreError(e, 'MARK_AS_READ', `messages?bookingId=${bookingId}&userId=${userId}`);
        }
      }
    },
    listenToConversations(userId: string, callback: (conversations: any[]) => void) {
      if (!userId) {
        console.warn('listenToConversations called without userId');
        return () => {};
      }
      
      console.log(`Setting up conversation listener for user: ${userId}`);
      const q = query(
        collection(db, 'messages'),
        where('participants', 'array-contains', userId)
      );

      let version = 0;
      return onSnapshot(q, async (snapshot) => {
        const currentVersion = ++version;
        console.log(`Received ${snapshot.docs.length} messages for user ${userId}`);
        const allMessages = snapshot.docs.map(doc => doc.data() as Message);
        
        // Group by bookingId
        const groups = new Map<string, Message[]>();
        allMessages.forEach(msg => {
          const key = msg.bookingId;
          const group = groups.get(key) || [];
          group.push(msg);
          groups.set(key, group);
        });

        const bookingSnapshots = await Promise.all(Array.from(groups.keys()).filter(id => !isHavenThreadKey(id)).map(async id => {
          try { const snapshot = await getDoc(doc(db, 'bookings', id)); return snapshot.exists() ? snapshot.data() as Booking : undefined; }
          catch { return undefined; }
        }));
        if (currentVersion !== version) return;
        const visibleBookings = new Map(bookingSnapshots.filter(Boolean).map(booking => [booking!.id, booking!]));
        const conversations = [];
        for (const [bookingId, msgs] of groups.entries()) {
          // The conversation with the Haven team has no booking.
          if (isHavenThreadKey(bookingId)) {
            const sortedHaven = msgs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
            conversations.push({ bookingId, latestMessage: sortedHaven[0], otherUserId: 'HAVEN', haven: true, unreadCount: msgs.filter(m => !m.isRead && m.receiverId === userId).length });
            continue;
          }
          const booking = visibleBookings.get(bookingId);
          if (!booking || (booking.ownerId === userId && booking.tenantId !== userId && !isOwnerBookingVisible(booking))) continue;
          const sorted = msgs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
          const latest = sorted[0];
          
          if (!latest.participants) {
             console.warn(`Message ${latest.id} is missing participants array`);
             continue;
          }
          
          const otherUserId = latest.participants.find(p => p !== userId);
          
          conversations.push({
            bookingId,
            latestMessage: latest,
            otherUserId,
            unreadCount: msgs.filter(m => !m.isRead && m.receiverId === userId).length
          });
        }
        
        // One conversation per person, whatever the number of bookings with them (services/conversations.ts).
        callback(conversationsByPerson(conversations));
      }, (error) => {
        console.error('onSnapshot error in listenToConversations:', error);
        logFirestoreListenerError(error, 'LISTEN_CONVERSATIONS', `messages_inbox_${userId}`);
      });
    }
  },

  contactRequests: {
    async create(request: ContactRequest) {
      try {
        await setDoc(doc(db, 'contact_requests', request.id), request);
        return request;
      } catch (e) {
        return handleFirestoreError(e, 'CREATE_CONTACT_REQUEST', `contact_requests/${request.id}`);
      }
    },
    async getAll(): Promise<ContactRequest[]> {
      try {
        const snapshot = await getDocs(collection(db, 'contact_requests'));
        return snapshot.docs.map(doc => doc.data() as ContactRequest);
      } catch (e) {
        return handleFirestoreError(e, 'GET_ALL_CONTACT_REQUESTS', 'contact_requests');
      }
    },
    async updateStatus(id: string, status: ContactRequest['status']) {
      try {
        await updateDoc(doc(db, 'contact_requests', id), { status });
      } catch (e) {
        handleFirestoreError(e, 'UPDATE_CONTACT_STATUS', `contact_requests/${id}`);
      }
    }
  },

  reports: {
    async create(report: Report) {
      try {
        await setDoc(doc(db, 'reports', report.id), report);
        return report;
      } catch (e) {
        return handleFirestoreError(e, 'CREATE_REPORT', `reports/${report.id}`);
      }
    },
    async getAll(): Promise<Report[]> {
      try {
        const snapshot = await getDocs(collection(db, 'reports'));
        return snapshot.docs.map(doc => doc.data() as Report);
      } catch (e) {
        return handleFirestoreError(e, 'GET_ALL_REPORTS', 'reports');
      }
    },
    async updateStatus(id: string, status: Report['status'], adminNotes?: string, reviewDate?: string) {
      const response = await authenticatedFetch(`/api/admin/reports/${encodeURIComponent(id)}/status`, {
        method: 'POST', body: JSON.stringify({ status, note: adminNotes, reviewDate })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return payload;
    }
  },
  
  stayIssues: {
    async create(input: Parameters<typeof routeStayIssue>[0]) {
      const response = await authenticatedFetch('/api/stay-issues', { method: 'POST', body: JSON.stringify(input) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return payload.destination as 'OWNER' | 'HAVEN';
    }
  },
  incidents: {
    listenByReporterId(reporterId: string, onData: (incidents: Incident[]) => void, onError: (error: Error) => void) {
      return onSnapshot(query(collection(db, 'incidents'), where('reporterId', '==', reporterId)),
        snapshot => onData(snapshot.docs.map(item => item.data() as Incident)), error => onError(error));
    },
    async escalate(id: string, reason: string) {
      const response = await authenticatedFetch(`/api/incidents/${encodeURIComponent(id)}/escalate`, {
        method: 'POST', body: JSON.stringify({ reason })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return payload;
    },
    listenByOwnerId(ownerId: string, onData: (incidents: Incident[]) => void, onError: (error: Error) => void) {
      return onSnapshot(query(collection(db, 'incidents'), where('ownerId', '==', ownerId)), snapshot => {
        onData(snapshot.docs.map(item => item.data() as Incident).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      }, error => onError(error));
    },
    async create(incident: Incident) {
      try {
        await setDoc(doc(db, 'incidents', incident.id), incident);
        return incident;
      } catch (e) {
        return handleFirestoreError(e, 'CREATE_INCIDENT', `incidents/${incident.id}`);
      }
    },
    async getByListingId(listingId: string): Promise<Incident[]> {
      if (!auth.currentUser) return [];
      try {
        const q = query(
          collection(db, 'incidents'), 
          where('listingId', '==', listingId)
        );
        const snapshot = await getDocs(q);
        // Filter in memory to avoid needing composite indexes with OR
        const incidents = snapshot.docs.map(doc => doc.data() as Incident);
        return incidents.filter(i => i.reporterId === auth.currentUser?.uid || i.ownerId === auth.currentUser?.uid);
      } catch (e) {
        return handleFirestoreError(e, 'GET_INCIDENTS_BY_LISTING', `incidents?listingId=${listingId}`);
      }
    },
    async getByOwnerId(ownerId: string): Promise<Incident[]> {
      try {
        const q = query(collection(db, 'incidents'), where('ownerId', '==', ownerId));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => doc.data() as Incident);
      } catch (e) {
        return handleFirestoreError(e, 'GET_INCIDENTS_BY_OWNER', `incidents?ownerId=${ownerId}`);
      }
    },
    async updateStatus(id: string, status: Incident['status'], ownerNotes = '') {
      const response = await authenticatedFetch(`/api/incidents/${encodeURIComponent(id)}/status`, {
        method: 'POST', body: JSON.stringify({ status, ownerNotes })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw httpError(payload.error, response.status);
      return payload;
    }
  },

  ownerConnect: {
    async getMine(): Promise<{ account: OwnerConnectView; settlements: OwnerSettlementView[] }> {
      const response = await authenticatedFetch('/api/owner/connect');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'La vérification Stripe est indisponible.');
      return data;
    },
    async open(action: 'onboarding' | 'dashboard'): Promise<string> {
      const response = await authenticatedFetch(`/api/owner/connect/${action}`, { method: 'POST', body: '{}' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Le service Stripe est indisponible.');
      const destination = new URL(data.url);
      if (destination.protocol !== 'https:' || !destination.hostname.endsWith('.stripe.com')) throw new Error('Lien Stripe invalide.');
      return destination.href;
    }
  },

  ownerPayouts: {
    async getMine(): Promise<OwnerPayout[]> {
      const response = await authenticatedFetch('/api/owner/payouts');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Les virements sont indisponibles.');
      return data.payouts;
    }
  },

  payments: {
    async create(payment: Payment) {
      try {
        await setDoc(doc(db, 'payments', payment.id), payment);
        return payment;
      } catch (e) {
        return handleFirestoreError(e, 'CREATE_PAYMENT', `payments/${payment.id}`);
      }
    },
    async getByOwnerId(ownerId: string): Promise<Payment[]> {
      try {
        const q = query(collection(db, 'payments'), where('ownerId', '==', ownerId));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => doc.data() as Payment);
      } catch (e) {
        return handleFirestoreError(e, 'GET_PAYMENTS_BY_OWNER', `payments?ownerId=${ownerId}`);
      }
    },
    async getByTenantId(tenantId: string): Promise<Payment[]> {
      try {
        const q = query(collection(db, 'payments'), where('tenantId', '==', tenantId));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => doc.data() as Payment);
      } catch (e) {
        return handleFirestoreError(e, 'GET_PAYMENTS_BY_TENANT', `payments?tenantId=${tenantId}`);
      }
    }
  },
  
  settings: {
    async getAllLegalDocuments() {
      try {
        const snapshot = await getDocs(collection(db, 'settings'));
        return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as any);
      } catch (e) {
        return handleFirestoreError(e, 'GET_ALL_LEGAL_DOCUMENTS', 'settings');
      }
    },
    listenToAllLegalDocuments(callback: (docs: any[]) => void) {
      const q = collection(db, 'settings');
      return onSnapshot(q, (snapshot) => {
        const docs = snapshot.docs.map(doc => doc.data());
        callback(docs);
      }, (error) => {
        logFirestoreListenerError(error, 'LISTEN_LEGAL_DOCUMENTS', 'settings');
      });
    },
    async getLegalDocument(id: string) {
      try {
        const docRef = doc(db, 'settings', id);
        const docSnap = await getDoc(docRef);
        return docSnap.exists() ? docSnap.data() : null;
      } catch (e) {
        return handleFirestoreError(e, 'GET_LEGAL_DOCUMENT', `settings/${id}`);
      }
    },
    async updateLegalDocument(id: string, title: string, content: string, userId: string) {
      try {
        const docRef = doc(db, 'settings', id);
        await setDoc(docRef, {
          id,
          title,
          content,
          lastUpdated: new Date().toISOString(),
          updatedBy: userId
        });
      } catch (e) {
        handleFirestoreError(e, 'UPDATE_LEGAL_DOCUMENT', `settings/${id}`);
      }
    }
  },

  inventory: {
    async create(report: InventoryReport) {
      return submitInventoryReport(report, authenticatedFetch);
    },
    async getById(id: string): Promise<InventoryReport | undefined> {
      try {
        const docSnap = await getDoc(doc(db, 'inventory', id));
        return docSnap.exists() ? (docSnap.data() as InventoryReport) : undefined;
      } catch (e) {
        return handleFirestoreError(e, 'GET_INVENTORY', `inventory/${id}`);
      }
    },
    async getByBookingId(bookingId: string): Promise<InventoryReport[]> {
      if (!auth.currentUser) return [];
      try {
        const q = query(
          collection(db, 'inventory'), 
          where('bookingId', '==', bookingId)
        );
        const snapshot = await getDocs(q);
        const reports = snapshot.docs.map(doc => doc.data() as InventoryReport);
        return reports.filter(r => r.tenantId === auth.currentUser?.uid || r.ownerId === auth.currentUser?.uid);
      } catch (e) {
        return handleFirestoreError(e, 'GET_INVENTORY_BY_BOOKING', `inventory?bookingId=${bookingId}`);
      }
    }
  },

  documents: {
    async create(document: AppDocument) {
      try {
        await setDoc(doc(db, 'documents', document.id), document);
        return document;
      } catch (e) {
        return handleFirestoreError(e, 'CREATE_DOCUMENT', `documents/${document.id}`);
      }
    },
    async getByUserId(userId: string): Promise<AppDocument[]> {
      try {
        const q = query(collection(db, 'documents'), where('userId', '==', userId));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => doc.data() as AppDocument).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      } catch (e) {
        return handleFirestoreError(e, 'GET_DOCUMENTS_BY_USER', `documents?userId=${userId}`);
      }
    },
    listenToByUserId(userId: string, callback: (docs: AppDocument[]) => void) {
      const q = query(collection(db, 'documents'), where('userId', '==', userId));
      return onSnapshot(q, (snapshot) => {
        const docs = snapshot.docs.map(doc => doc.data() as AppDocument)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        callback(docs);
      }, (error) => {
        logFirestoreListenerError(error, 'LISTEN_DOCUMENTS_BY_USER', `documents?userId=${userId}`);
      });
    }
  }
};
