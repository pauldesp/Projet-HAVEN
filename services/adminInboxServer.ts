import type { Firestore } from 'firebase-admin/firestore';
import type { Booking } from '../types';
import type { AdminRole } from './adminRoles';
import { buildNotifications, buildTasks, type InboxSources } from './adminInbox';
import { installmentState } from './recurringInstallments';
import { isVerificationPending } from './profileVerification';

/** Acknowledgements are shared by the team: once someone has seen a notification, the others see who and when. */
export const ACKS = 'admin_notification_acks';
const text = (value: unknown) => typeof value === 'string' ? value : '';

/** Reads only what is waiting (narrow queries), never whole collections of finished records. */
export async function loadInboxSources(db: Firestore): Promise<InboxSources> {
  const pending = (name: string, field: string, values: string[]) => db.collection(name).where(field, 'in', values).get();
  const [listings, members, reports, contacts, incidents, claims, installments, transfers, taxes, mails, errors, supportCases, payoutRequests] = await Promise.all([
    pending('listings', 'status', ['PENDING']),
    pending('users', 'status', ['PENDING']),
    pending('reports', 'status', ['NEW', 'INVESTIGATING', 'WAITING_OWNER']),
    pending('contact_requests', 'status', ['NEW']),
    pending('incidents', 'status', ['NEW', 'INVESTIGATING']),
    pending('damage_claims', 'status', ['SUBMITTED', 'CHARGE_FAILED']),
    db.collection('bookings').where('installmentAttempts', '>', 0).get(),
    pending('owner_settlements', 'state', ['REVIEW_REQUIRED']),
    pending('owner_tax_requests', 'status', ['PENDING']),
    pending('reservation_mail_outbox', 'status', ['REVIEW_REQUIRED']),
    pending('error_reports', 'status', ['OPEN']),
    pending('support_cases', 'status', ['OPEN', 'IN_PROGRESS', 'WAITING_MEMBER']),
    pending('introducer_payout_requests', 'status', ['OPEN']),
  ]);
  const listingTitles = new Map(listings.docs.map(doc => [doc.id, text(doc.data().title)]));
  const titleOf = async (listingId: string) => listingTitles.get(listingId) || text((await db.collection('listings').doc(listingId).get()).data()?.title) || 'Logement';
  const ownerName = async (id: string) => { const data = (await db.collection('users').doc(id).get()).data(); return [text(data?.firstName), text(data?.lastName)].join(' ').trim() || 'Propriétaire'; };
  const failed = installments.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Booking).filter(booking => installmentState(booking) === 'FAILED');
  return {
    listingsToReview: listings.docs.filter(doc => !doc.data().awaitingPayouts).map(doc => ({ id: doc.id, title: text(doc.data().title) || 'Annonce', updatedAt: text(doc.data().updatedAt) || text(doc.data().createdAt) || undefined })),
    membersToReview: members.docs.filter(doc => isVerificationPending(doc.data())).map(doc => ({ id: doc.id, name: [text(doc.data().firstName), text(doc.data().lastName)].join(' ').trim() || 'Membre', submittedAt: text(doc.data().verificationSubmittedAt) || undefined })),
    reports: reports.docs.map(doc => ({ id: doc.id, status: text(doc.data().status), createdAt: text(doc.data().timestamp) || text(doc.data().updatedAt), subject: text(doc.data().supportCategory) || undefined })),
    contacts: contacts.docs.map(doc => ({ id: doc.id, name: text(doc.data().name) || 'Contact', createdAt: text(doc.data().timestamp) })),
    incidents: incidents.docs.map(doc => ({ id: doc.id, status: text(doc.data().status), createdAt: text(doc.data().createdAt), title: text(doc.data().title) || undefined })),
    claims: claims.docs.map(doc => ({ bookingId: text(doc.data().bookingId) || doc.id, status: text(doc.data().status), createdAt: text(doc.data().createdAt), listingTitle: text(doc.data().listingTitle) || 'Logement', tenantResponded: Boolean(doc.data().tenantResponse) })),
    failedInstallments: await Promise.all(failed.map(async booking => ({ bookingId: booking.id, title: await titleOf(booking.listingId), dueDate: booking.installmentDueDate, attempts: booking.installmentAttempts || 1 }))),
    transfersToReview: await Promise.all(transfers.docs.map(async doc => { const booking = (await db.collection('bookings').doc(doc.id).get()).data(); return { bookingId: doc.id, title: booking?.listingId ? await titleOf(booking.listingId) : 'Séjour' }; })),
    taxRequests: await Promise.all(taxes.docs.map(async doc => ({ ownerId: doc.id, name: await ownerName(doc.id), deadlineAt: text(doc.data().deadlineAt) }))),
    mailsToCheck: mails.size,
    openErrors: errors.size,
    payoutRequests: await Promise.all(payoutRequests.docs.map(async doc => ({ introducerId: doc.id, name: await ownerName(doc.id), amountCents: Number(doc.data().amountCents) || 0, requestedAt: text(doc.data().requestedAt) }))),
    supportAlerts: supportCases.docs.map(doc => doc.data()).filter(file => file.source === 'FRAUD' || file.escalation).map(file => ({ id: String(file.id), number: String(file.number), title: String(file.title), fraud: file.source === 'FRAUD', at: String(file.escalation?.at || file.openedAt) })),
  };
}

export async function adminInbox(db: Firestore, role: AdminRole) {
  const sources = await loadInboxSources(db);
  const recent = await db.collection(ACKS).where('at', '>=', new Date(Date.now() - 15 * 86_400_000).toISOString()).get();
  const acks = new Map(recent.docs.map(doc => [doc.id, { by: text(doc.data().by), at: text(doc.data().at) }]));
  return { tasks: buildTasks(sources, role), notifications: buildNotifications(sources, role, acks) };
}

/** Marks notifications as seen, for the whole team, keeping the first acknowledgement. */
export async function acknowledge(db: Firestore, ids: string[], actor: { uid: string; name: string }) {
  const at = new Date().toISOString();
  const valid = ids.filter(value => /^[A-Za-z0-9_:.\-]{1,200}$/.test(value)).slice(0, 100);
  const batch = db.batch();
  for (const id of valid) batch.create(db.collection(ACKS).doc(id), { by: actor.name, byId: actor.uid, at });
  await batch.commit().catch(async () => {
    // One already acknowledged: write the others one by one, leaving the first acknowledgement untouched.
    await Promise.all(valid.map(id => db.collection(ACKS).doc(id).create({ by: actor.name, byId: actor.uid, at }).catch(() => undefined)));
  });
}
