import { createHash } from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { adminRoleOf } from './adminRoles';
import { withLayout } from './reservationMail';
import {
  ATTACHMENTS_PER_MESSAGE, DEFAULT_TEMPLATES, FRAUD_LABELS, SOURCE_LABELS, caseNumber, checkAttachment, dueAt, escalatesAtOnce, needsEscalation,
  normalizePhone, proposesOffPlatformPayment, repeatedDeclines, sharedGroups, supportLevel,
  type FraudSignal, type SupportLevel, type SupportSource, type SupportStatus,
} from './support';
import type { AdminActorRef } from './adminFinancesServer';

/**
 * Lot 5: one numbered support file over every report, stay incident and contact request (the sources keep their
 * own screens and rules), plus fraud alerts. A file has a level and a target, an assignee, a conversation with the
 * member kept apart from internal notes, and goes up to the Principal administrators when needed.
 */
export class SupportError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

export interface SupportCase {
  id: string; number: string; source: SupportSource; sourceId: string; title: string; detail?: string;
  level: SupportLevel; status: SupportStatus; openedAt: string; dueAt: string; takenAt?: string;
  assigneeId?: string; assigneeName?: string; memberIds: string[];
  /** Housemates named by the reporter: shown to the team only, never given access to the file. */
  reportedMemberIds?: string[]; contactEmail?: string; contactName?: string; bookingId?: string;
  /** Alerts about a home (repeated problems): the home concerned. */
  listingId?: string;
  escalation?: { at: string; reason: string; mailed: boolean }; fraud?: { signal: FraudSignal; details: string };
  lastActivityAt: string; memberWaiting?: boolean; closedAt?: string;
  /** Last message or note, for the inbox list (« aperçu »). */
  lastMessage?: { text: string; kind: SupportEvent['kind']; authorName: string; at: string };
}
export interface SupportEvent {
  id: string; caseId: string; kind: 'NOTE' | 'MESSAGE_OUT' | 'MESSAGE_IN' | 'STATUS' | 'ASSIGN' | 'ESCALATED' | 'OPENED';
  text: string; authorId?: string; authorName: string; at: string; attachments?: { id: string; name: string; type: string; size: number }[];
}
export interface SupportMailJob { kind: 'SUPPORT_MAIL'; caseId: string; eventId?: string; audience: 'MEMBER' | 'CONTACT' | 'PRINCIPAL' | 'TEAM'; userId?: string; occurredAt: string; status: 'PENDING'; attempts: number; nextAttemptAt: string }
export const isSupportMailJob = (job: { kind?: unknown }): job is SupportMailJob => job.kind === 'SUPPORT_MAIL';

const ID = /^[a-zA-Z0-9_-]{1,200}$/;
const OPEN: SupportStatus[] = ['OPEN', 'IN_PROGRESS', 'WAITING_MEMBER'];
/** Files about a member that only the team sees: fraud signals and automatic alerts (never in « Mes demandes »). */
const TEAM_ONLY: SupportSource[] = ['FRAUD', 'ALERT'];
const hash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);
const text = (value: unknown, max: number, message: string) => {
  const result = typeof value === 'string' ? value.trim() : '';
  if (result.length < 2 || result.length > max) throw new SupportError(message, 422);
  return result;
};

export function createSupport(deps: { db: Firestore; notifyMail: () => void; teamRecipient: () => string | undefined }) {
  const { db } = deps;
  const cases = db.collection('support_cases');
  const events = db.collection('support_events');

  const mailJob = (transaction: FirebaseFirestore.Transaction, job: Omit<SupportMailJob, 'kind' | 'status' | 'attempts' | 'nextAttemptAt' | 'occurredAt'>, at: string) => {
    const full: SupportMailJob = { kind: 'SUPPORT_MAIL', ...job, occurredAt: at, status: 'PENDING', attempts: 0, nextAttemptAt: at };
    transaction.create(db.collection('reservation_mail_outbox').doc(`support-${job.caseId}-${job.audience}-${job.eventId || hash(at + (job.userId || ''))}`), full);
  };
  const event = (transaction: FirebaseFirestore.Transaction, item: Omit<SupportEvent, 'id'>) => {
    const ref = events.doc();
    transaction.create(ref, { ...item, id: ref.id });
    // The inbox shows the last message of each file without reading its whole conversation.
    if (item.kind === 'MESSAGE_IN' || item.kind === 'MESSAGE_OUT' || item.kind === 'NOTE' || item.kind === 'OPENED') {
      transaction.set(cases.doc(item.caseId), { lastMessage: { text: item.text.slice(0, 160), kind: item.kind, authorName: item.authorName, at: item.at } }, { merge: true });
    }
    return ref.id;
  };
  const principals = async () => (await db.collection('users').where('role', '==', 'ADMIN').get()).docs.filter(doc => adminRoleOf(doc.data()) === 'PRINCIPAL').map(doc => doc.id);

  /** Escalation: the file is marked and every Principal administrator receives an e-mail (unless `silent`). */
  async function escalateIn(transaction: FirebaseFirestore.Transaction, file: SupportCase, reason: string, at: string, silent: boolean, recipients: string[]) {
    transaction.update(cases.doc(file.id), { escalation: { at, reason, mailed: !silent }, lastActivityAt: at });
    const eventId = event(transaction, { caseId: file.id, kind: 'ESCALATED', text: reason, authorName: 'Haven', at });
    if (!silent) for (const userId of recipients) mailJob(transaction, { caseId: file.id, eventId: `${eventId}-${userId.slice(0, 12)}`, audience: 'PRINCIPAL', userId }, at);
  }

  /** Creates a file with the next number of the year (no gap), and its opening event. */
  async function open(input: Omit<SupportCase, 'number' | 'dueAt' | 'status' | 'lastActivityAt'> & { status?: SupportStatus; reason?: string; category?: string }, recipients: string[]) {
    const ref = cases.doc(input.id);
    const now = Date.now();
    return db.runTransaction(async transaction => {
      if ((await transaction.get(ref)).exists) return null;
      const year = new Date(input.openedAt).getUTCFullYear();
      const counterRef = db.collection('support_counters').doc(String(year));
      const sequence = (Number((await transaction.get(counterRef)).data()?.last) || 0) + 1;
      const at = new Date().toISOString();
      const { reason, category, ...rest } = input;
      const file: SupportCase = { ...rest, number: caseNumber(year, sequence), status: input.status || (input.takenAt ? 'IN_PROGRESS' : 'OPEN'), dueAt: dueAt(input.openedAt, input.level), lastActivityAt: at };
      transaction.set(counterRef, { last: sequence, updatedAt: at });
      transaction.create(ref, JSON.parse(JSON.stringify(file)));
      event(transaction, { caseId: file.id, kind: 'OPENED', text: `${SOURCE_LABELS[file.source]} : ${file.title}`, authorName: 'Haven', at });
      if (escalatesAtOnce({ source: file.source, level: file.level, category, reason })) await escalateIn(transaction, file, file.source === 'FRAUD' ? `Alerte fraude : ${file.title}` : 'Sécurité ou argent en jeu', at, false, recipients);
      // A file already late when the support centre first saw it is marked, without mailing anyone about the past.
      else if (needsEscalation(file, now)) await escalateIn(transaction, file, 'Déjà en retard à l’ouverture du dossier', at, true, recipients);
      if (file.source === 'FRAUD' || file.source === 'ALERT') { const team = deps.teamRecipient(); if (team) mailJob(transaction, { caseId: file.id, audience: 'TEAM' }, at); }
      return file;
    });
  }

  /** Files for every open report, incident and contact; files whose source is settled are closed. */
  async function sync() {
    const [reports, incidents, contacts, openCases, recipients] = await Promise.all([
      db.collection('reports').where('status', 'in', ['NEW', 'INVESTIGATING', 'WAITING_OWNER']).get(),
      db.collection('incidents').where('status', 'in', ['NEW', 'INVESTIGATING']).get(),
      db.collection('contact_requests').where('status', 'in', ['NEW', 'IN_PROGRESS']).get(),
      cases.where('status', 'in', OPEN).get(),
      principals(),
    ]);
    const known = new Set(openCases.docs.map(doc => doc.id));
    let created = 0;
    for (const doc of reports.docs) {
      const report = doc.data();
      if (known.has(`REPORT_${doc.id}`)) continue;
      const category = String(report.supportCategory || report.reason || 'Signalement');
      const made = await open({ id: `REPORT_${doc.id}`, source: 'REPORT', sourceId: doc.id, title: category, detail: String(report.description || '').slice(0, 300), category, reason: report.reason,
        level: supportLevel({ source: 'REPORT', category, description: report.description, bookingId: report.bookingId }), openedAt: report.timestamp || new Date().toISOString(),
        ...(report.status !== 'NEW' ? { takenAt: report.updatedAt || report.timestamp } : {}), memberIds: [report.reporterId].filter(Boolean), ...(report.reportedUserIds?.length ? { reportedMemberIds: report.reportedUserIds } : {}), ...(report.bookingId ? { bookingId: report.bookingId } : {}) }, recipients);
      if (made) created += 1;
    }
    // Stay incidents are handled by the owners and get no support file (Paul, 5 December 2026); an incident
    // escalated to Haven becomes a report, which has one.
    for (const doc of [] as typeof incidents.docs) {
      const incident = doc.data();
      if (known.has(`INCIDENT_${doc.id}`)) continue;
      const made = await open({ id: `INCIDENT_${doc.id}`, source: 'INCIDENT', sourceId: doc.id, title: String(incident.title || 'Incident'), detail: String(incident.description || '').slice(0, 300), category: incident.title,
        level: supportLevel({ source: 'INCIDENT', category: incident.title, description: incident.description, bookingId: incident.bookingId }), openedAt: incident.createdAt || new Date().toISOString(),
        // The owner handles a stay incident first: Haven checks that they took it in charge in time.
        ...(incident.takenInChargeAt ? { takenAt: incident.takenInChargeAt } : {}), memberIds: [incident.reporterId].filter(Boolean), bookingId: incident.bookingId }, recipients);
      if (made) created += 1;
    }
    for (const doc of contacts.docs) {
      const contact = doc.data();
      if (known.has(`CONTACT_${doc.id}`)) continue;
      const made = await open({ id: `CONTACT_${doc.id}`, source: 'CONTACT', sourceId: doc.id, title: String(contact.subject || 'Demande de contact'), detail: String(contact.message || '').slice(0, 300),
        level: 'STANDARD', openedAt: contact.timestamp || new Date().toISOString(), ...(contact.status === 'IN_PROGRESS' ? { takenAt: contact.timestamp } : {}),
        memberIds: [], contactEmail: contact.email, contactName: contact.name }, recipients);
      if (made) created += 1;
    }
    // Sources settled elsewhere close their file; a source taken in charge elsewhere marks it taken.
    const stillOpen = new Set([...reports.docs.map(doc => `REPORT_${doc.id}`), ...contacts.docs.map(doc => `CONTACT_${doc.id}`)]);
    const at = new Date().toISOString();
    for (const doc of openCases.docs) {
      const file = doc.data() as SupportCase;
      if (file.source === 'FRAUD' || file.source === 'SANCTION' || file.source === 'ALERT') continue;
      if (!stillOpen.has(file.id)) {
        // A report concluded from its own file: its conclusion is written in the file's history.
        const settled = file.source === 'REPORT' ? (await db.collection('reports').doc(file.sourceId).get()).data() : undefined;
        await db.runTransaction(async transaction => {
          transaction.update(doc.ref, { status: 'CLOSED', closedAt: at, lastActivityAt: at });
          if (settled) event(transaction, { caseId: file.id, kind: 'STATUS', text: `${settled.status === 'DISMISSED' ? 'Classé sans suite' : 'Signalement résolu'}${settled.adminNotes ? ` : ${String(settled.adminNotes).slice(0, 2000)}` : ''}`, authorId: String(settled.updatedBy || 'HAVEN'), authorName: 'Équipe Haven', at });
        });
        continue;
      }
      if (!file.takenAt) {
        const source = file.source === 'REPORT' ? reports.docs.find(item => `REPORT_${item.id}` === file.id)?.data() : file.source === 'INCIDENT' ? incidents.docs.find(item => `INCIDENT_${item.id}` === file.id)?.data() : contacts.docs.find(item => `CONTACT_${item.id}` === file.id)?.data();
        const taken = file.source === 'REPORT' ? source?.status !== 'NEW' && (source?.updatedAt || at) : file.source === 'INCIDENT' ? source?.takenInChargeAt : source?.status === 'IN_PROGRESS' && at;
        if (taken) await doc.ref.update({ takenAt: taken, status: file.status === 'OPEN' ? 'IN_PROGRESS' : file.status });
      }
    }
    return created;
  }

  /** Missed targets go up to the Principal (once), with an e-mail. */
  async function escalateLate() {
    const [openCases, recipients] = await Promise.all([cases.where('status', 'in', OPEN).get(), principals()]);
    let count = 0;
    for (const doc of openCases.docs) {
      if (!needsEscalation(doc.data() as SupportCase)) continue;
      await db.runTransaction(async transaction => {
        const fresh = (await transaction.get(doc.ref)).data() as SupportCase | undefined;
        if (!fresh || !needsEscalation(fresh)) return;
        await escalateIn(transaction, fresh, `Délai de prise en charge dépassé (${new Date(fresh.dueAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })})`, new Date().toISOString(), false, recipients);
        count += 1;
      });
    }
    if (count) deps.notifyMail();
    return count;
  }

  /** Fraud alerts: shared phones and cards, repeated refusals, disputes, payment outside Haven proposed in a message. */
  async function scanFraud() {
    const recipients = await principals();
    const raise = (signal: FraudSignal, key: string, details: string, memberIds: string[], bookingId?: string) =>
      open({ id: `FRAUD_${signal}_${hash(key)}`, source: 'FRAUD', sourceId: key.slice(0, 200), title: FRAUD_LABELS[signal], detail: details, level: 'URGENT', openedAt: new Date().toISOString(),
        memberIds, ...(bookingId ? { bookingId } : {}), fraud: { signal, details } }, recipients);
    const [users, cards, failures, disputes, state] = await Promise.all([
      db.collection('users').get(), db.collection('card_fingerprints').get(),
      db.collection('payment_failures').where('at', '>=', new Date(Date.now() - 24 * 3_600_000).toISOString()).get(),
      db.collection('stripe_disputes').get(), db.collection('support_state').doc('fraud_scan').get(),
    ]);
    for (const group of sharedGroups(users.docs.map(doc => ({ userId: doc.id, value: normalizePhone(doc.data().phone) })))) await raise('SHARED_PHONE', `phone:${group.value}`, `${group.users.length} comptes avec le même numéro de téléphone.`, group.users);
    for (const doc of cards.docs) { const ids = (doc.data().users || []) as string[]; if (new Set(ids).size >= 2) await raise('SHARED_CARD', `card:${doc.id}`, `${new Set(ids).size} comptes ont payé avec la même carte.`, [...new Set(ids)]); }
    for (const item of repeatedDeclines(failures.docs.map(doc => doc.data() as { userId: string; at: string }))) await raise('DECLINES', `declines:${item.userId}:${new Date().toISOString().slice(0, 10)}`, `${item.count} paiements refusés en 24 h.`, [item.userId]);
    for (const doc of disputes.docs) { const dispute = doc.data(); await raise('DISPUTE', `dispute:${doc.id}`, `Contestation de ${(Number(dispute.amount) / 100).toFixed(2)} € (motif : ${dispute.reason || 'inconnu'}).`, [dispute.tenantId].filter(Boolean), dispute.bookingId); }
    // Messages are read once: from the last one scanned.
    const since = String(state.data()?.messagesUntil || new Date(Date.now() - 7 * 86_400_000).toISOString());
    const messages = await db.collection('messages').where('timestamp', '>', since).orderBy('timestamp').limit(500).get();
    let until = since;
    for (const doc of messages.docs) {
      const message = doc.data();
      until = message.timestamp;
      if (proposesOffPlatformPayment(String(message.content || ''))) await raise('OFF_PLATFORM', `message:${message.bookingId || doc.id}`, `Extrait : « ${String(message.content).slice(0, 200)} »`, [message.senderId].filter(Boolean), message.bookingId);
    }
    await state.ref.set({ messagesUntil: until, scannedAt: new Date().toISOString() }, { merge: true });
    deps.notifyMail();
  }

  async function sweep() { await sync(); await scanFraud(); await escalateLate(); }

  /** Webhook side: a refused payment, a card fingerprint, a dispute; all kept for the fraud scan. */
  async function recordFailure(userId: string, intentId: string) {
    await db.collection('payment_failures').doc(intentId.slice(0, 200)).set({ userId, at: new Date().toISOString() }, { merge: true });
  }
  async function recordCard(userId: string, fingerprint: string) {
    if (!fingerprint || !userId) return;
    await db.collection('card_fingerprints').doc(hash(fingerprint)).set({ users: FieldValue.arrayUnion(userId), updatedAt: new Date().toISOString() }, { merge: true });
  }
  async function recordDispute(input: { id: string; amount: number; reason: string; bookingId?: string; tenantId?: string }) {
    await db.collection('stripe_disputes').doc(input.id).set({ ...input, recordedAt: new Date().toISOString() }, { merge: true });
  }

  // ---- Back office ----
  async function list() {
    await sync();
    const [openCases, recent] = await Promise.all([cases.where('status', 'in', OPEN).get(), cases.where('closedAt', '>=', new Date(Date.now() - 30 * 86_400_000).toISOString()).get()]);
    const all = new Map([...openCases.docs, ...recent.docs].map(doc => [doc.id, doc.data() as SupportCase]));
    return [...all.values()].sort((a, b) => Number(b.status !== 'CLOSED') - Number(a.status !== 'CLOSED') || a.dueAt.localeCompare(b.dueAt));
  }

  async function detail(id: string) {
    if (!ID.test(id)) throw new SupportError('Dossier invalide.', 422);
    const file = (await cases.doc(id).get()).data() as SupportCase | undefined;
    if (!file) throw new SupportError('Dossier introuvable.', 404);
    const timeline = (await events.where('caseId', '==', id).get()).docs.map(doc => doc.data() as SupportEvent).sort((a, b) => a.at.localeCompare(b.at) || Number(b.kind === 'OPENED') - Number(a.kind === 'OPENED'));
    // A file about a home (repeated problems): the home, its owner and every problem of the last 30 days, to act from here.
    // Older alert files only carry the home in their source id.
    const listingId = file.listingId || /^ALERT_REPEATED_(.+)_\d{4}-\d{2}$/.exec(file.sourceId)?.[1];
    if (!listingId) return { file, timeline };
    const since = new Date(Date.now() - 31 * 86_400_000).toISOString();
    const [listingSnap, incidentSnap, reportSnap, targetSnap] = await Promise.all([
      db.collection('listings').doc(listingId).get(),
      db.collection('incidents').where('listingId', '==', listingId).get(),
      db.collection('reports').where('listingId', '==', listingId).get(),
      db.collection('reports').where('targetId', '==', listingId).get(),
    ]);
    const home = listingSnap.data();
    const reports = new Map([...reportSnap.docs, ...targetSnap.docs].map(doc => [doc.id, doc.data()]));
    const problems = [
      ...incidentSnap.docs.map(doc => ({ id: doc.id, kind: 'INCIDENT' as const, title: String(doc.data().title || doc.data().subCategory || doc.data().category || 'Incident'), status: String(doc.data().status || ''), at: String(doc.data().createdAt || ''), bookingId: doc.data().bookingId as string | undefined, reporterId: doc.data().reporterId as string | undefined })),
      ...[...reports.entries()].map(([reportId, data]) => ({ id: reportId, kind: 'REPORT' as const, title: String(data.supportCategory || data.reason || 'Signalement'), status: String(data.status || ''), at: String(data.timestamp || ''), bookingId: data.bookingId as string | undefined, reporterId: data.reporterId as string | undefined })),
    ].filter(item => item.at >= since).sort((a, b) => b.at.localeCompare(a.at));
    return { file, timeline, listing: home ? { id: listingId, title: String(home.title || 'Logement'), city: String(home.city || ''), ownerId: String(home.ownerId || '') } : { id: listingId, title: 'Logement supprimé', city: '', ownerId: '' }, problems };
  }

  async function change(admin: AdminActorRef, id: string, action: { type: 'TAKE' | 'STATUS' | 'ESCALATE' | 'NOTE'; status?: SupportStatus; text?: string }) {
    if (!ID.test(id)) throw new SupportError('Dossier invalide.', 422);
    const recipients = action.type === 'ESCALATE' ? await principals() : [];
    await db.runTransaction(async transaction => {
      const ref = cases.doc(id);
      const file = (await transaction.get(ref)).data() as SupportCase | undefined;
      if (!file) throw new SupportError('Dossier introuvable.', 404);
      const at = new Date().toISOString();
      if (action.type === 'TAKE') {
        // The source follows: a new report or contact becomes "in progress", as when taken from its own screen (read before any write).
        const source = file.source === 'REPORT' ? db.collection('reports').doc(file.sourceId) : file.source === 'CONTACT' ? db.collection('contact_requests').doc(file.sourceId) : null;
        const sourceData = source ? (await transaction.get(source)).data() : undefined;
        transaction.update(ref, { assigneeId: admin.uid, assigneeName: admin.name, takenAt: file.takenAt || at, status: file.status === 'OPEN' ? 'IN_PROGRESS' : file.status, lastActivityAt: at });
        event(transaction, { caseId: id, kind: 'ASSIGN', text: `Pris en charge par ${admin.name}`, authorId: admin.uid, authorName: admin.name, at });
        if (source && sourceData?.status === 'NEW') transaction.update(source, file.source === 'REPORT' ? { status: 'INVESTIGATING', updatedAt: at } : { status: 'IN_PROGRESS' });
      } else if (action.type === 'STATUS') {
        if (!action.status || !['IN_PROGRESS', 'WAITING_MEMBER', 'CLOSED'].includes(action.status)) throw new SupportError('Statut invalide.', 422);
        if (action.status === 'CLOSED' && (file.source === 'REPORT' || file.source === 'INCIDENT')) throw new SupportError('Ce dossier se clôt depuis le signalement ou l’incident lui-même (conclusion et e-mails prévus).');
        transaction.update(ref, { status: action.status, ...(action.status === 'CLOSED' ? { closedAt: at, memberWaiting: false } : {}), lastActivityAt: at });
        if (action.status === 'CLOSED' && file.source === 'CONTACT') transaction.update(db.collection('contact_requests').doc(file.sourceId), { status: 'RESOLVED' });
        event(transaction, { caseId: id, kind: 'STATUS', text: `Statut : ${action.status === 'CLOSED' ? 'clos' : action.status === 'WAITING_MEMBER' ? 'en attente du membre' : 'en cours'}`, authorId: admin.uid, authorName: admin.name, at });
      } else if (action.type === 'ESCALATE') {
        if (file.escalation) throw new SupportError('Ce dossier est déjà remonté au Principal.');
        await escalateIn(transaction, file, `Remonté par ${admin.name} : ${text(action.text, 500, 'Indiquez pourquoi le dossier remonte.')}`, at, false, recipients);
      } else {
        transaction.update(ref, { lastActivityAt: at });
        event(transaction, { caseId: id, kind: 'NOTE', text: text(action.text, 4000, 'La note doit contenir entre 2 et 4 000 caractères.'), authorId: admin.uid, authorName: admin.name, at });
      }
    });
    deps.notifyMail();
    return detail(id);
  }

  /** Attachments are stored apart from the conversation and read through the server only. */
  function storeAttachments(transaction: FirebaseFirestore.Transaction, caseId: string, input: unknown, at: string) {
    const items = Array.isArray(input) ? input : [];
    if (items.length > ATTACHMENTS_PER_MESSAGE) throw new SupportError(`${ATTACHMENTS_PER_MESSAGE} pièces jointes au plus par message.`, 422);
    return items.map(item => {
      let checked; try { checked = checkAttachment(item); } catch (error) { throw new SupportError((error as Error).message, 422); }
      const ref = db.collection('support_attachments').doc();
      transaction.create(ref, { id: ref.id, caseId, name: checked.name, type: checked.type, size: checked.size, dataUrl: checked.dataUrl, at });
      return { id: ref.id, name: checked.name, type: checked.type, size: checked.size };
    });
  }

  async function reply(admin: AdminActorRef, id: string, body: { text?: unknown; attachments?: unknown }) {
    if (!ID.test(id)) throw new SupportError('Dossier invalide.', 422);
    await db.runTransaction(async transaction => {
      const ref = cases.doc(id);
      const file = (await transaction.get(ref)).data() as SupportCase | undefined;
      if (!file) throw new SupportError('Dossier introuvable.', 404);
      // Fraud files never write to the members concerned from here: the team decides who to contact.
      if (TEAM_ONLY.includes(file.source)) throw new SupportError('Ce dossier interne ne s’écrit pas au membre : utilisez « Écrire », qui passe par la messagerie Haven.');
      if (!file.memberIds.length && !file.contactEmail) throw new SupportError('Aucun destinataire pour ce dossier.');
      const at = new Date().toISOString();
      const attachments = storeAttachments(transaction, id, body.attachments, at);
      const eventId = event(transaction, { caseId: id, kind: 'MESSAGE_OUT', text: text(body.text, 5000, 'Le message doit contenir entre 2 et 5 000 caractères.'), authorId: admin.uid, authorName: admin.name, at, attachments });
      transaction.update(ref, { status: 'WAITING_MEMBER', memberWaiting: false, takenAt: file.takenAt || at, assigneeId: file.assigneeId || admin.uid, assigneeName: file.assigneeName || admin.name, lastActivityAt: at });
      if (file.memberIds[0]) mailJob(transaction, { caseId: id, eventId, audience: 'MEMBER', userId: file.memberIds[0] }, at);
      else mailJob(transaction, { caseId: id, eventId, audience: 'CONTACT' }, at);
    });
    deps.notifyMail();
    return detail(id);
  }

  async function templates() {
    const snap = await db.collection('support_templates').get();
    if (snap.empty) return DEFAULT_TEMPLATES.map((item, index) => ({ id: `default-${index}`, ...item, builtIn: true }));
    return snap.docs.map(doc => ({ id: doc.id, ...(doc.data() as { title: string; text: string }) })).sort((a, b) => a.title.localeCompare(b.title, 'fr'));
  }
  async function saveTemplate(admin: AdminActorRef, input: { id?: unknown; title?: unknown; text?: unknown; remove?: unknown }) {
    const collection = db.collection('support_templates');
    // The built-in replies become editable ones the first time the team changes the list.
    if ((await collection.limit(1).get()).empty) { const batch = db.batch(); DEFAULT_TEMPLATES.forEach((item, index) => batch.set(collection.doc(`default-${index}`), { ...item, updatedAt: new Date().toISOString(), updatedBy: 'Haven' })); await batch.commit(); }
    const id = typeof input.id === 'string' && ID.test(input.id) ? input.id : collection.doc().id;
    if (input.remove === true) await collection.doc(id).delete();
    else await collection.doc(id).set({ title: text(input.title, 80, 'Le titre doit contenir entre 2 et 80 caractères.'), text: text(input.text, 3000, 'Le texte doit contenir entre 2 et 3 000 caractères.'), updatedAt: new Date().toISOString(), updatedBy: admin.name });
    return templates();
  }

  // ---- Member side ----
  async function memberCases(uid: string) {
    const snap = await cases.where('memberIds', 'array-contains', uid).get();
    return snap.docs.map(doc => doc.data() as SupportCase).filter(file => !TEAM_ONLY.includes(file.source) && file.lastActivityAt)
      .map(file => ({ id: file.id, number: file.number, title: file.title, status: file.status, openedAt: file.openedAt, lastActivityAt: file.lastActivityAt }))
      .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  }
  async function memberCase(uid: string, id: string) {
    if (!ID.test(id)) throw new SupportError('Demande invalide.', 422);
    const file = (await cases.doc(id).get()).data() as SupportCase | undefined;
    if (!file || TEAM_ONLY.includes(file.source) || !file.memberIds.includes(uid)) throw new SupportError('Demande introuvable.', 404);
    // Internal notes, assignments and escalations are never shown to the member.
    const messages = (await events.where('caseId', '==', id).get()).docs.map(doc => doc.data() as SupportEvent).filter(item => item.kind === 'MESSAGE_OUT' || item.kind === 'MESSAGE_IN')
      .sort((a, b) => a.at.localeCompare(b.at)).map(item => ({ id: item.id, from: item.kind === 'MESSAGE_OUT' ? 'HAVEN' : 'YOU', text: item.text, at: item.at, attachments: item.attachments || [] }));
    return { id: file.id, number: file.number, title: file.title, status: file.status, closed: file.status === 'CLOSED', messages };
  }
  async function memberReply(uid: string, id: string, body: { text?: unknown; attachments?: unknown }) {
    if (!ID.test(id)) throw new SupportError('Demande invalide.', 422);
    await db.runTransaction(async transaction => {
      const ref = cases.doc(id);
      const file = (await transaction.get(ref)).data() as SupportCase | undefined;
      if (!file || file.source === 'FRAUD' || !file.memberIds.includes(uid)) throw new SupportError('Demande introuvable.', 404);
      if (file.status === 'CLOSED') throw new SupportError('Cette demande est close. Ouvrez un nouveau signalement si besoin.');
      const at = new Date().toISOString();
      const author = (await transaction.get(db.collection('users').doc(uid))).data();
      const attachments = storeAttachments(transaction, id, body.attachments, at);
      event(transaction, { caseId: id, kind: 'MESSAGE_IN', text: text(body.text, 5000, 'Le message doit contenir entre 2 et 5 000 caractères.'), authorId: uid, authorName: `${author?.firstName || ''} ${author?.lastName || ''}`.trim() || 'Membre', at, attachments });
      transaction.update(ref, { status: 'IN_PROGRESS', memberWaiting: true, lastActivityAt: at });
    });
    return memberCase(uid, id);
  }

  /** An attachment for the administrators, or for the member of the file. */
  async function attachment(id: string, viewer: { uid: string; admin: boolean }) {
    if (!ID.test(id)) throw new SupportError('Pièce jointe invalide.', 422);
    const item = (await db.collection('support_attachments').doc(id).get()).data();
    if (!item) throw new SupportError('Pièce jointe introuvable.', 404);
    if (!viewer.admin) { const file = (await cases.doc(item.caseId).get()).data() as SupportCase | undefined; if (!file || !file.memberIds.includes(viewer.uid) || file.source === 'FRAUD') throw new SupportError('Pièce jointe introuvable.', 404); }
    return { name: item.name as string, type: item.type as string, dataUrl: item.dataUrl as string };
  }

  /** E-mails of the support: a message to the member or contact, an escalation to a Principal, a fraud alert to the team. */
  async function mailFor(job: SupportMailJob, appOrigin?: string) {
    const file = (await cases.doc(job.caseId).get()).data() as SupportCase | undefined;
    if (!file) return null;
    if (job.audience === 'PRINCIPAL' || job.audience === 'TEAM') {
      const to = job.audience === 'TEAM' ? deps.teamRecipient() : String((await db.collection('users').doc(job.userId || '-').get()).data()?.email || '');
      if (!to) return null;
      const subject = `${file.source === 'FRAUD' ? 'Alerte fraude' : file.source === 'ALERT' ? 'Alerte' : 'Dossier remonté'} ${file.number} : ${file.title}`;
      const body = `Bonjour,\n\nLe dossier ${file.number} (${SOURCE_LABELS[file.source]}) demande votre attention.\n\n${file.escalation?.reason || file.fraud?.details || ''}\n${file.detail ? `\n« ${file.detail} »\n` : ''}\nAucune mesure n’a été prise automatiquement : décidez depuis le back-office.`;
      return { to, mail: withLayout(subject, body, { listingTitle: 'Administration Haven' }, appOrigin, 'Ouvrir le support', '/admin/dashboard') };
    }
    const message = job.eventId ? (await events.doc(job.eventId).get()).data() as SupportEvent | undefined : undefined;
    if (!message) return null;
    if (job.audience === 'CONTACT') {
      if (!file.contactEmail) return null;
      return { to: file.contactEmail, mail: withLayout(`Réponse de Haven : ${file.title}`, `Bonjour${file.contactName ? ` ${file.contactName}` : ''},\n\n${message.text}${message.attachments?.length ? '\n\n(Des pièces jointes sont disponibles sur demande.)' : ''}\n\nPour nous répondre, utilisez le formulaire de contact du site en rappelant la référence ${file.number}.`, { listingTitle: 'Haven' }, appOrigin, 'Nous contacter', '/contact') };
    }
    const member = (await db.collection('users').doc(job.userId || '-').get()).data();
    if (!member?.email) return null;
    return { to: String(member.email), mail: withLayout(`Votre demande ${file.number} : réponse de Haven`, `Bonjour${member.firstName ? ` ${member.firstName}` : ''},\n\n${message.text}\n\nRépondez directement depuis votre espace, pièces jointes comprises.`, { listingTitle: 'Haven' }, appOrigin, 'Voir et répondre', `/support?demande=${encodeURIComponent(file.id)}`) };
  }

  /**
   * A file opened by Haven with a first message to the member (a sanction, whose appeal goes through this file).
   * Taken in charge by its author; the member answers from their space.
   */
  async function openWithMessage(admin: AdminActorRef, input: { id: string; source: SupportSource; title: string; memberId: string; text: string; bookingId?: string }) {
    const at = new Date().toISOString();
    await open({ id: input.id, source: input.source, sourceId: input.id, title: input.title, level: 'STANDARD', openedAt: at, takenAt: at, assigneeId: admin.uid, assigneeName: admin.name, memberIds: [input.memberId], status: 'WAITING_MEMBER', ...(input.bookingId ? { bookingId: input.bookingId } : {}) }, []);
    await db.runTransaction(async transaction => {
      const eventId = event(transaction, { caseId: input.id, kind: 'MESSAGE_OUT', text: input.text, authorId: admin.uid, authorName: admin.name, at });
      transaction.update(cases.doc(input.id), { lastActivityAt: at, status: 'WAITING_MEMBER' });
      mailJob(transaction, { caseId: input.id, eventId, audience: 'MEMBER', userId: input.memberId }, at);
    });
    deps.notifyMail();
  }

  /**
   * Haven writes to a member from any file of the back office (stay, report, listing, member). The message opens a
   * conversation the member finds in « Mes demandes », with an e-mail; their answers come back to the support.
   */
  async function messageMember(admin: AdminActorRef, memberId: string, body: { subject?: unknown; text?: unknown; bookingId?: unknown }) {
    if (!ID.test(memberId)) throw new SupportError('Membre invalide.', 422);
    const member = await db.collection('users').doc(memberId).get();
    if (!member.exists) throw new SupportError('Membre introuvable.', 404);
    const text = String(body.text ?? '').trim();
    if (text.length < 2 || text.length > 4000) throw new SupportError('Le message doit faire entre 2 et 4 000 caractères.', 422);
    const subject = String(body.subject ?? '').trim().slice(0, 120) || 'Message de Haven';
    const bookingId = typeof body.bookingId === 'string' && ID.test(body.bookingId) ? body.bookingId : undefined;
    const id = `MESSAGE_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    await openWithMessage(admin, { id, source: 'MESSAGE', title: subject, memberId, text, bookingId });
    return { caseId: id };
  }

  /** Lot 8: an automatic alert opens one file (never twice for the same key) and warns the team by e-mail. */
  async function openAlert(input: { id: string; title: string; detail: string; bookingId?: string; memberIds?: string[]; listingId?: string }) {
    const made = await open({ id: input.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 180), source: 'ALERT', sourceId: input.id.slice(0, 200), title: input.title, detail: input.detail, level: 'STANDARD', openedAt: new Date().toISOString(), memberIds: input.memberIds || [], ...(input.bookingId ? { bookingId: input.bookingId } : {}), ...(input.listingId ? { listingId: input.listingId } : {}) }, []);
    if (made) deps.notifyMail();
    return Boolean(made);
  }

  return { openWithMessage, messageMember, openAlert, sync, sweep, list, detail, change, reply, templates, saveTemplate, memberCases, memberCase, memberReply, attachment, mailFor, recordFailure, recordCard, recordDispute, escalateLate, scanFraud };
}
