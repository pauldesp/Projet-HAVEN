import { randomUUID } from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type { Booking, Listing } from '../types';
import { stayMoney, type SettlementLike } from './financeLedger';
import { DEPOSIT_CAP_CENTS, SANCTION_LABELS, canDeclareCollective, duplicateCandidates, occupancy, presentOn, sanctionEffect, splitCollectiveDamage, type SanctionKind } from './flatshare';
import { parisDateKey } from './stay';
import type { AdminActorRef } from './adminFinancesServer';

/**
 * Lot 6, server side: the 360° file of a listing (rooms, stays, money, occupancy, incidents, reviews, history,
 * duplicates, who lives there on a date, photos of the common areas), corrections and archiving, member sanctions
 * with automatic lifting, account actions, and damage in the common areas shared among the tenants present.
 */
export class FlatshareError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}
const ID = /^[a-zA-Z0-9_-]{1,160}$/;
const DAY = 86_400_000;
const keyOf = (time: number) => new Date(time).toISOString().slice(0, 10);
const reasonOf = (value: unknown, min = 3) => {
  const reason = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (reason.length < min || reason.length > 1000) throw new FlatshareError('Indiquez le motif (3 caractères au moins).', 422);
  return reason;
};

export function createFlatshare(deps: {
  db: Firestore;
  revokeSessions: (uid: string) => Promise<void>;
  sendPasswordReset: (uid: string) => Promise<void>;
  openSupportMessage: (admin: AdminActorRef, input: { id: string; source: 'SANCTION'; title: string; memberId: string; text: string }) => Promise<void>;
  declareShare: (bookingId: string, body: Record<string, unknown>, declaredBy: { adminId: string; adminName: string }, collective: { groupId: string; date: string; totalCents: number; tenants: number }) => Promise<unknown>;
  notifyMail: () => void;
}) {
  const { db } = deps;
  const audit = (transaction: FirebaseFirestore.Transaction, admin: AdminActorRef, action: string, targetType: string, targetId: string, summary: string) => {
    const ref = db.collection('admin_audit').doc();
    transaction.create(ref, { id: ref.id, actorId: admin.uid, actorName: admin.name, action, category: targetType === 'LISTING' ? 'LISTING' : 'ACCOUNT', targetType, targetId, summary, createdAt: new Date().toISOString() });
  };

  async function listingFile(listingId: string) {
    if (!ID.test(listingId)) throw new FlatshareError('Logement invalide.', 422);
    const snap = await db.collection('listings').doc(listingId).get();
    if (!snap.exists) throw new FlatshareError('Logement introuvable.', 404);
    const listing = { ...snap.data(), id: listingId } as Listing;
    const by = (collection: string, field: string, value = listingId) => db.collection(collection).where(field, '==', value).get().then(result => result.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Record<string, any>));
    const [bookings, reports, incidents, reviews, history, owner, all] = await Promise.all([
      by('bookings', 'listingId'), by('reports', 'listingId'), by('incidents', 'listingId'), by('reviews', 'targetId'), by('admin_audit', 'targetId'),
      db.collection('users').doc(listing.ownerId).get(), db.collection('listings').get(),
    ]);
    const stays = bookings as unknown as Booking[];
    const settlements = await Promise.all(stays.filter(item => item.paymentStatus === 'PAID').map(item => db.collection('owner_settlements').doc(item.id).get()));
    const settlementOf = new Map(settlements.filter(doc => doc.exists).map(doc => [doc.id, { ...doc.data(), bookingId: doc.id } as SettlementLike]));
    const money = stays.filter(item => item.paymentStatus === 'PAID').map(item => stayMoney(item, settlementOf.get(item.id)))
      .reduce((total, item) => ({ paidCents: total.paidCents + item.paidCents, ownerCents: total.ownerCents + item.ownerCents, feeCents: total.feeCents + item.feeCents, marginCents: total.marginCents + item.marginCents }), { paidCents: 0, ownerCents: 0, feeCents: 0, marginCents: 0 });
    const today = parisDateKey();
    const ownerData = owner.data();
    return {
      listing,
      owner: ownerData ? { id: owner.id, name: `${ownerData.firstName || ''} ${ownerData.lastName || ''}`.trim(), email: ownerData.email || '', phone: ownerData.phone || '', status: ownerData.status } : null,
      stays: stays.sort((a, b) => b.startDate.localeCompare(a.startDate)),
      money,
      occupancy: { past90: occupancy(listing, stays, keyOf(Date.parse(`${today}T00:00:00Z`) - 90 * DAY), today), next90: occupancy(listing, stays, today, keyOf(Date.parse(`${today}T00:00:00Z`) + 90 * DAY)) },
      reports: reports.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp))).slice(0, 50),
      incidents: incidents.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 50),
      reviews: reviews.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 50),
      history: history.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 100),
      duplicates: duplicateCandidates(listing, all.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Listing)).map(item => ({ id: item.listing.id, title: item.listing.title, city: item.listing.city, status: item.listing.status, reasons: item.reasons })),
    };
  }

  /** Photos of the common areas at each arrival and departure, newest first, to compare one tenant with the next. */
  async function commonAreaPhotos(listingId: string, limit = 6) {
    if (!ID.test(listingId)) throw new FlatshareError('Logement invalide.', 422);
    const stays = (await db.collection('bookings').where('listingId', '==', listingId).get()).docs.map(doc => ({ ...doc.data(), id: doc.id }) as Booking)
      .filter(item => item.checkInReportId || item.checkOutReportId).sort((a, b) => b.startDate.localeCompare(a.startDate)).slice(0, limit);
    const read = async (id?: string) => id ? (await db.collection('inventory').doc(id).get()).data() : undefined;
    return Promise.all(stays.map(async stay => {
      const [checkIn, checkOut] = await Promise.all([read(stay.checkInReportId), read(stay.checkOutReportId)]);
      const parse = (report?: Record<string, any>) => { try { return report ? JSON.parse(String(report.comments || '{}')) || {} : {}; } catch { return {}; } };
      const arrival = parse(checkIn), departure = parse(checkOut);
      return { bookingId: stay.id, roomName: stay.roomName || 'Chambre', tenantId: stay.tenantId, startDate: stay.startDate, endDate: stay.endDate,
        arrival: { at: checkIn?.date || null, photos: (arrival.checkinAssessments?.COMMONS?.photos || []) as string[], comment: String(arrival.checkinAssessments?.COMMONS?.comment || '') },
        departure: { at: checkOut?.date || null, kitchen: (departure.photos?.KITCHEN || []) as string[], commons: (departure.photos?.COMMONS || []) as string[], bathroom: (departure.photos?.BATHROOM || []) as string[] } };
    }));
  }

  async function occupantsOn(listingId: string, date: string) {
    if (!ID.test(listingId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new FlatshareError('Demande invalide.', 422);
    const stays = (await db.collection('bookings').where('listingId', '==', listingId).get()).docs.map(doc => ({ ...doc.data(), id: doc.id }) as Booking);
    const present = presentOn(stays, listingId, date);
    const people = await Promise.all(present.map(stay => db.collection('users').doc(stay.tenantId).get()));
    return present.map((stay, index) => ({ bookingId: stay.id, roomName: stay.roomName || 'Chambre', startDate: stay.startDate, endDate: stay.endDate, tenantId: stay.tenantId,
      tenantName: `${people[index].data()?.firstName || ''} ${people[index].data()?.lastName || ''}`.trim() || 'Locataire', occupant: stay.occupant ? `${stay.occupant.firstName} ${stay.occupant.lastName}` : null, hasDeposit: Boolean(stay.depositConsent) }));
  }

  /** The listing goes back to its owner with what to correct (refusal with a "corrections" reason, as the owner screens know it). */
  async function requestCorrections(admin: AdminActorRef, listingId: string, message: unknown) {
    const text = reasonOf(message, 10);
    if (!ID.test(listingId)) throw new FlatshareError('Logement invalide.', 422);
    const ref = db.collection('listings').doc(listingId);
    await db.runTransaction(async transaction => {
      const listing = (await transaction.get(ref)).data() as Listing | undefined;
      if (!listing) throw new FlatshareError('Logement introuvable.', 404);
      if (listing.status !== 'PENDING') throw new FlatshareError('Les corrections se demandent sur une annonce en attente d’examen.');
      const at = new Date().toISOString();
      transaction.update(ref, { status: 'REJECTED', rejectionReason: `Corrections demandées par Haven : ${text}`, correctionRequest: { text, at, adminId: admin.uid, adminName: admin.name }, reviewedBy: admin.uid, reviewedAt: at });
      transaction.create(db.collection('reservation_mail_outbox').doc(`listing-corrections-${listingId}-${Date.now()}`), { kind: 'LISTING_CORRECTIONS', listingId, ownerId: listing.ownerId, text, occurredAt: at, status: 'PENDING', attempts: 0, nextAttemptAt: at });
      audit(transaction, admin, 'LISTING_CORRECTIONS_REQUESTED', 'LISTING', listingId, `Corrections demandées : ${text}`);
    });
    deps.notifyMail();
  }

  /** Archived: out of search and of the lists, kept for the record; refused while stays are still to come. */
  async function archive(admin: AdminActorRef, listingId: string, archived: unknown, reasonInput: unknown) {
    if (!ID.test(listingId) || typeof archived !== 'boolean') throw new FlatshareError('Demande invalide.', 422);
    const reason = archived ? reasonOf(reasonInput) : '';
    const ref = db.collection('listings').doc(listingId);
    const today = parisDateKey();
    await db.runTransaction(async transaction => {
      const [snap, stays] = await Promise.all([transaction.get(ref), transaction.get(db.collection('bookings').where('listingId', '==', listingId))]);
      const listing = snap.data() as (Listing & { archivedFrom?: string }) | undefined;
      if (!listing) throw new FlatshareError('Logement introuvable.', 404);
      if (archived) {
        if (String(listing.status) === 'ARCHIVED') throw new FlatshareError('Cette annonce est déjà archivée.');
        const coming = stays.docs.map(doc => doc.data() as Booking).filter(item => item.status !== 'CANCELLED' && item.endDate >= today && (item.paymentStatus === 'PAID' || item.seriesScheduled));
        if (coming.length) throw new FlatshareError(`${coming.length} séjour${coming.length > 1 ? 's sont' : ' est'} encore à venir ou en cours : annulez-les ou attendez leur fin avant d’archiver.`);
        transaction.update(ref, { status: 'ARCHIVED', archivedFrom: listing.status, archivedAt: new Date().toISOString(), archiveReason: reason });
      } else {
        if (String(listing.status) !== 'ARCHIVED') throw new FlatshareError('Cette annonce n’est pas archivée.');
        // Back through review: an archived listing never comes back online without a check.
        transaction.update(ref, { status: 'PENDING', archivedFrom: FieldValue.delete(), archivedAt: FieldValue.delete(), archiveReason: FieldValue.delete() });
      }
      audit(transaction, admin, archived ? 'LISTING_ARCHIVED' : 'LISTING_UNARCHIVED', 'LISTING', listingId, archived ? `Annonce archivée : ${reason}` : 'Annonce désarchivée, à réexaminer.');
    });
  }

  // ---- Members ----
  async function sanctions(userId: string) {
    if (!ID.test(userId)) throw new FlatshareError('Membre invalide.', 422);
    return (await db.collection('member_sanctions').where('userId', '==', userId).get()).docs.map(doc => doc.data()).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }

  async function sanction(admin: AdminActorRef, userId: string, kindInput: unknown, reasonInput: unknown) {
    const kind = kindInput as SanctionKind;
    if (!ID.test(userId) || !(kind in SANCTION_LABELS)) throw new FlatshareError('Sanction invalide.', 422);
    const reason = reasonOf(reasonInput);
    const at = new Date().toISOString();
    const effect = sanctionEffect(kind, at);
    const id = randomUUID();
    const user = await db.runTransaction(async transaction => {
      const ref = db.collection('users').doc(userId);
      const data = (await transaction.get(ref)).data();
      if (!data) throw new FlatshareError('Membre introuvable.', 404);
      if (data.role === 'ADMIN') throw new FlatshareError('Un administrateur se retire depuis la Gouvernance.');
      if (data.status === 'BANNED') throw new FlatshareError('Ce compte est déjà banni.');
      if (effect.status) transaction.update(ref, { status: effect.status, ...(effect.until ? { suspendedUntil: effect.until } : { suspendedUntil: FieldValue.delete() }),
        statusBeforeSanction: data.status === 'SUSPENDED' ? data.statusBeforeSanction || 'APPROVED' : data.status || 'APPROVED', ...(kind === 'BAN' ? { rejectionReason: reason, moderatedAt: at } : {}) });
      transaction.create(db.collection('member_sanctions').doc(id), { id, userId, kind, reason, at, adminId: admin.uid, adminName: admin.name, ...(effect.until ? { until: effect.until } : {}) });
      audit(transaction, admin, `MEMBER_${kind}`, 'USER', userId, `${SANCTION_LABELS[kind]} : ${reason}`);
      return data;
    });
    // A suspended or banned member is signed out everywhere at once.
    if (effect.status) await deps.revokeSessions(userId).catch(() => undefined);
    const until = effect.until ? new Date(effect.until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : '';
    const text = kind === 'WARNING'
      ? `Haven vous adresse un avertissement.\n\nMotif : ${reason}\n\nVotre compte reste actif. En cas de nouveau manquement, il pourra être suspendu.\n\nSi vous contestez cet avertissement, répondez à ce message : un membre de l’équipe réexaminera la situation.`
      : kind === 'BAN'
        ? `Votre compte Haven est fermé définitivement.\n\nMotif : ${reason}\n\nSi vous contestez cette décision, écrivez-nous depuis le formulaire de contact du site en indiquant votre adresse e-mail.`
        : `Votre compte Haven est suspendu jusqu’au ${until}.\n\nMotif : ${reason}\n\nPendant la suspension, vous ne pouvez ni réserver ni publier d’annonce ; vos séjours déjà réservés ne sont pas annulés. Le compte se réactive tout seul à la fin de la suspension.\n\nSi vous contestez cette décision, répondez à ce message : un membre de l’équipe la réexaminera.`;
    // A banned member can no longer sign in: the notice goes by the contact route instead of the support space.
    if (kind !== 'BAN') await deps.openSupportMessage(admin, { id: `SANCTION_${id}`, source: 'SANCTION', title: `${SANCTION_LABELS[kind]}`, memberId: userId, text });
    else if (user.email) {
      await db.collection('reservation_mail_outbox').doc(`ban-${id}`).create({ kind: 'MEMBER_NOTICE', userId, subject: 'Fermeture de votre compte Haven', text, occurredAt: at, status: 'PENDING', attempts: 0, nextAttemptAt: at });
      deps.notifyMail();
    }
    return sanctions(userId);
  }

  /** Lifts a suspension early (or after an appeal); a ban is lifted the same way, after a decision. */
  async function lift(admin: AdminActorRef, userId: string, reasonInput: unknown) {
    if (!ID.test(userId)) throw new FlatshareError('Membre invalide.', 422);
    const reason = reasonOf(reasonInput);
    await db.runTransaction(async transaction => {
      const ref = db.collection('users').doc(userId);
      const data = (await transaction.get(ref)).data();
      if (!data || !['SUSPENDED', 'BANNED'].includes(data.status)) throw new FlatshareError('Ce compte n’est ni suspendu ni banni.');
      transaction.update(ref, { status: data.statusBeforeSanction || 'APPROVED', suspendedUntil: FieldValue.delete(), statusBeforeSanction: FieldValue.delete(), ...(data.status === 'BANNED' ? { rejectionReason: FieldValue.delete() } : {}) });
      const id = randomUUID();
      transaction.create(db.collection('member_sanctions').doc(id), { id, userId, kind: 'LIFTED', reason, at: new Date().toISOString(), adminId: admin.uid, adminName: admin.name });
      audit(transaction, admin, 'MEMBER_SANCTION_LIFTED', 'USER', userId, `Sanction levée : ${reason}`);
    });
    return sanctions(userId);
  }

  /** Suspensions end by themselves (background sweep). */
  async function liftExpired() {
    const now = new Date().toISOString();
    const suspended = await db.collection('users').where('status', '==', 'SUSPENDED').get();
    let lifted = 0;
    for (const doc of suspended.docs) {
      const data = doc.data();
      if (!data.suspendedUntil || data.suspendedUntil > now) continue;
      await db.runTransaction(async transaction => {
        const fresh = (await transaction.get(doc.ref)).data();
        if (!fresh || fresh.status !== 'SUSPENDED' || !fresh.suspendedUntil || fresh.suspendedUntil > now) return;
        transaction.update(doc.ref, { status: fresh.statusBeforeSanction || 'APPROVED', suspendedUntil: FieldValue.delete(), statusBeforeSanction: FieldValue.delete() });
        const id = randomUUID();
        transaction.create(db.collection('member_sanctions').doc(id), { id, userId: doc.id, kind: 'LIFTED', reason: 'Fin de la suspension', at: now, adminId: 'system', adminName: 'Haven' });
      });
      lifted += 1;
    }
    return lifted;
  }

  async function accountAction(admin: AdminActorRef, userId: string, action: unknown) {
    if (!ID.test(userId) || !['SIGN_OUT', 'PASSWORD_RESET'].includes(String(action))) throw new FlatshareError('Action invalide.', 422);
    if (action === 'SIGN_OUT') await deps.revokeSessions(userId);
    else await deps.sendPasswordReset(userId);
    await db.runTransaction(async transaction => audit(transaction, admin, action === 'SIGN_OUT' ? 'MEMBER_SIGNED_OUT' : 'MEMBER_PASSWORD_RESET_SENT', 'USER', userId, action === 'SIGN_OUT' ? 'Déconnecté de tous ses appareils.' : 'Lien de réinitialisation du mot de passe envoyé.'));
  }

  /** What the member sees in their space, read-only: stays, listings, requests, deposits. */
  async function memberPreview(userId: string) {
    if (!ID.test(userId)) throw new FlatshareError('Membre invalide.', 422);
    const by = (collection: string, field: string) => db.collection(collection).where(field, '==', userId).get().then(result => result.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Record<string, any>));
    const [asTenant, listings, cases, claims] = await Promise.all([by('bookings', 'tenantId'), by('listings', 'ownerId'), db.collection('support_cases').where('memberIds', 'array-contains', userId).get(), by('damage_claims', 'tenantId')]);
    return {
      stays: asTenant.filter(item => item.status !== 'CANCELLED' || item.paymentStatus === 'PAID').sort((a, b) => String(b.startDate).localeCompare(String(a.startDate))).slice(0, 30)
        .map(item => ({ id: item.id, listingTitle: item.listingTitle, roomName: item.roomName, startDate: item.startDate, endDate: item.endDate, status: item.status, paymentStatus: item.paymentStatus, totalPrice: item.totalPrice })),
      listings: listings.map(item => ({ id: item.id, title: item.title, city: item.city, status: item.status, rejectionReason: item.rejectionReason || null })),
      requests: cases.docs.map(doc => doc.data()).filter(item => item.source !== 'FRAUD').map(item => ({ id: item.id, number: item.number, title: item.title, status: item.status })),
      deposits: claims.map(item => ({ bookingId: item.bookingId, listingTitle: item.listingTitle, requestedCents: item.requestedCents, status: item.status })),
    };
  }

  // ---- Damage in the common areas ----
  async function collectivePlan(listingId: string, date: unknown, amountCents: unknown) {
    if (!ID.test(listingId) || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new FlatshareError('Indiquez le logement et la date de la dégradation.', 422);
    const today = parisDateKey();
    if (date > today) throw new FlatshareError('La date de la dégradation ne peut pas être dans le futur.', 422);
    const total = Number(amountCents);
    const stays = (await db.collection('bookings').where('listingId', '==', listingId).get()).docs.map(doc => ({ ...doc.data(), id: doc.id }) as Booking);
    const present = presentOn(stays, listingId, date);
    const claims = await Promise.all(present.map(stay => db.collection('damage_claims').doc(stay.id).get()));
    let lines;
    try { lines = splitCollectiveDamage(total, present.map((stay, index) => ({ ...stay, hasClaim: claims[index].exists }))); }
    catch (error) { throw new FlatshareError((error as Error).message, 422); }
    const people = await Promise.all(present.map(stay => db.collection('users').doc(stay.tenantId).get()));
    return lines.map((line, index) => {
      const late = !canDeclareCollective(present[index], date, today);
      return { ...line, tenantName: `${people[index].data()?.firstName || ''} ${people[index].data()?.lastName || ''}`.trim() || 'Locataire', chargeable: line.chargeable && !late, why: line.why || (late ? 'Plus de 7 jours après le départ : trop tard pour la caution.' : undefined) };
    });
  }

  async function declareCollective(admin: AdminActorRef, input: { listingId?: unknown; date?: unknown; amountCents?: unknown; description?: unknown; photos?: unknown }) {
    const listingId = String(input.listingId || '');
    const lines = await collectivePlan(listingId, input.date, input.amountCents);
    const chargeable = lines.filter(line => line.chargeable);
    if (!chargeable.length) throw new FlatshareError('Aucune part ne peut être prélevée sur une caution : rien n’est déclaré.');
    const groupId = randomUUID();
    const collective = { groupId, date: String(input.date), totalCents: Number(input.amountCents), tenants: lines.length };
    const results: { bookingId: string; ok: boolean; error?: string }[] = [];
    for (const line of chargeable) {
      try { await deps.declareShare(line.bookingId, { amountCents: line.shareCents, description: input.description, photos: input.photos }, { adminId: admin.uid, adminName: admin.name }, collective); results.push({ bookingId: line.bookingId, ok: true }); }
      catch (error) { results.push({ bookingId: line.bookingId, ok: false, error: (error as Error).message }); }
    }
    await db.runTransaction(async transaction => audit(transaction, admin, 'COLLECTIVE_DAMAGE_DECLARED', 'LISTING', listingId,
      `Dégradation des parties communes du ${collective.date} : ${(collective.totalCents / 100).toFixed(2)} € répartis entre ${lines.length} présents, ${results.filter(item => item.ok).length} part(s) déclarée(s).`));
    return { groupId, results, capCents: DEPOSIT_CAP_CENTS };
  }

  return { listingFile, commonAreaPhotos, occupantsOn, requestCorrections, archive, sanctions, sanction, lift, liftExpired, accountAction, memberPreview, collectivePlan, declareCollective };
}
