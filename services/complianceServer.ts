import { createHash, randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { Booking } from '../types';
import { DOCUMENT_TITLES, RETENTION_RULES, bookingContract, dac7Lines, inactiveAccounts, pendingAcceptances, yearsBefore, type Acceptances, type BookingContract, type LegalVersion } from './compliance';
import { TENANT_CLEANING_RULE } from './cleaningPolicy';
import { stayMoney, type SettlementLike } from './financeLedger';
import { hostStatusLabel } from './ownerTaxProfile';
import { parisDateKey } from './stay';
import type { AdminActorRef } from './adminFinancesServer';

/**
 * Lot 7, server side: versions of the legal documents and who accepted which, the contract of each booking frozen
 * at payment, retention periods (simulation, then switched on by a Principal), the GDPR registers (breaches,
 * requests from authorities) and DAC7 (yearly export and statement to each owner).
 */
export class ComplianceError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}
const ID = /^[a-zA-Z0-9_-]{1,160}$/;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const clean = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';

export function createCompliance(deps: {
  db: Firestore;
  listAuthUsers: () => Promise<{ uid: string; lastSignInTime?: string; creationTime?: string }[]>;
  eraseMember: (uid: string) => Promise<void>;
  notifyMail: () => void;
}) {
  const { db } = deps;
  const audit = async (admin: AdminActorRef, action: string, targetType: string, targetId: string, summary: string) => {
    const ref = db.collection('admin_audit').doc();
    await ref.set({ id: ref.id, actorId: admin.uid, actorName: admin.name, action, category: 'LEGAL', targetType, targetId, summary, createdAt: new Date().toISOString() });
  };

  // ---- Versions and acceptances ----
  async function versions(): Promise<LegalVersion[]> {
    return (await db.collection('legal_versions').get()).docs.map(doc => doc.data() as LegalVersion).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }

  /** Publishes a document: the live copy for the site, and an archived version that never changes. */
  async function publish(admin: AdminActorRef, input: { id?: unknown; title?: unknown; content?: unknown; important?: unknown; summary?: unknown }) {
    const id = String(input.id || '');
    const title = clean(input.title, 200), content = typeof input.content === 'string' ? input.content : '';
    if (!ID.test(id) || title.length < 2 || content.trim().length < 20) throw new ComplianceError('Titre et contenu requis.', 422);
    if (typeof input.important !== 'boolean') throw new ComplianceError('Indiquez si le changement est important (nouvelle acceptation) ou mineur (information).', 422);
    const summary = clean(input.summary, 1000);
    if (input.important && summary.length < 10) throw new ComplianceError('Résumez les changements pour les membres (10 caractères au moins).', 422);
    const at = new Date().toISOString();
    const version: LegalVersion = { documentId: id, version: at, title, important: input.important, summary, publishedAt: at, publishedBy: admin.name, contentHash: hash(content) };
    const batch = db.batch();
    batch.set(db.collection('settings').doc(id), { id, title, content, lastUpdated: at, updatedBy: admin.uid });
    batch.set(db.collection('legal_versions').doc(`${id}__${at.replace(/[^0-9]/g, '')}`), { ...version, content });
    await batch.commit();
    await audit(admin, 'LEGAL_PUBLISHED', 'LEGAL_DOCUMENT', id, `« ${title} » publié (${input.important ? 'changement important : nouvelle acceptation demandée' : 'changement mineur : information'}).`);
    return version;
  }

  async function versionContent(key: string) {
    if (!/^[a-zA-Z0-9_-]{1,200}$/.test(key)) throw new ComplianceError('Version invalide.', 422);
    const data = (await db.collection('legal_versions').doc(key).get()).data();
    if (!data) throw new ComplianceError('Version introuvable.', 404);
    return { title: data.title as string, version: data.version as string, content: data.content as string, summary: data.summary as string, important: data.important as boolean };
  }

  /** What the member accepted: the acceptances of lot 7, and the terms accepted at sign-up before them. */
  const acceptancesOf = (user: Record<string, any>): Acceptances => ({
    ...(user.legalAccepted && user.legalDocumentId && user.legalVersion ? { [user.legalDocumentId]: { version: user.legalVersion, at: user.legalAcceptedAt || '' } } : {}),
    ...(user.legalAcceptances || {}),
  });

  async function pendingFor(uid: string) {
    const [user, all, owned] = await Promise.all([db.collection('users').doc(uid).get(), versions(), db.collection('listings').where('ownerId', '==', uid).limit(1).get()]);
    const pending = pendingAcceptances(all, acceptancesOf(user.data() || {}), !owned.empty);
    const strip = (item: LegalVersion) => ({ documentId: item.documentId, version: item.version, title: item.title, summary: item.summary, important: item.important, key: `${item.documentId}__${item.version.replace(/[^0-9]/g, '')}` });
    return { required: pending.required.map(strip), information: pending.information.map(strip) };
  }

  async function accept(uid: string, documentId: unknown, version: unknown) {
    if (typeof documentId !== 'string' || !ID.test(documentId) || typeof version !== 'string') throw new ComplianceError('Document invalide.', 422);
    const exists = await db.collection('legal_versions').doc(`${documentId}__${version.replace(/[^0-9]/g, '')}`).get();
    if (!exists.exists) throw new ComplianceError('Cette version n’existe plus : rechargez la page.', 409);
    await db.collection('users').doc(uid).set({ legalAcceptances: { [documentId]: { version, at: new Date().toISOString() } } }, { merge: true });
    return pendingFor(uid);
  }

  /** Before booking: the important versions of the general and booking conditions must be accepted. */
  async function assertAcceptedForBooking(uid: string) {
    const pending = await pendingFor(uid);
    if (pending.required.some(item => item.documentId !== 'conditions-proprietaires')) throw new ComplianceError('Les conditions ont changé : acceptez-les avant de réserver.', 409);
  }

  async function acceptanceStats() {
    const [all, users] = await Promise.all([versions(), db.collection('users').where('status', 'in', ['APPROVED', 'PENDING', 'SUSPENDED']).get()]);
    const latestImportant = new Map<string, LegalVersion>();
    for (const version of all) if (version.important && (!latestImportant.has(version.documentId) || version.publishedAt > latestImportant.get(version.documentId)!.publishedAt)) latestImportant.set(version.documentId, version);
    return [...latestImportant.values()].map(version => ({ documentId: version.documentId, version: version.version, accepted: users.docs.filter(doc => (acceptancesOf(doc.data())[version.documentId]?.version || '') >= version.version).length, members: users.size }));
  }

  // ---- Contract of each booking ----
  /** Frozen once, when the stay is paid (idempotent: a second call keeps the first contract). */
  async function freezeContract(bookingId: string) {
    const ref = db.collection('booking_contracts').doc(bookingId);
    if ((await ref.get()).exists) return;
    const booking = { ...(await db.collection('bookings').doc(bookingId).get()).data(), id: bookingId } as Booking;
    if (booking.paymentStatus !== 'PAID') return;
    const [tenant, owner, listing, tax, ...documents] = await Promise.all([
      db.collection('users').doc(booking.tenantId).get(), db.collection('users').doc(booking.ownerId).get(), db.collection('listings').doc(booking.listingId).get(),
      db.collection('owner_tax_profiles').doc(booking.ownerId).get(),
      ...['conditions-generales', 'conditions-generales-de-reservation', 'conditions-proprietaires'].map(id => db.collection('settings').doc(id).get()),
    ]);
    const home = listing.data() || {};
    const contract = bookingContract({
      booking, tenant: tenant.data() || {}, owner: owner.data() || {}, ownerStatus: hostStatusLabel(tax.data()?.status) || 'Statut non renseigné',
      address: [home.address, [home.postalCode, home.city].filter(Boolean).join(' ')].filter(Boolean).join(', '), cleaningRule: TENANT_CLEANING_RULE,
      documents: documents.filter(doc => doc.exists).map(doc => ({ id: doc.id, title: String(doc.data()?.title || DOCUMENT_TITLES[doc.id] || doc.id), version: String(doc.data()?.lastUpdated || ''), contentHash: hash(String(doc.data()?.content || '')) })),
      at: booking.paidAt || new Date().toISOString(),
    });
    await ref.create(JSON.parse(JSON.stringify(contract))).catch(error => { if ((error as { code?: number }).code !== 6) throw error; });
  }

  async function contractFor(bookingId: string, viewer: { uid: string; admin: boolean }): Promise<BookingContract> {
    if (!ID.test(bookingId)) throw new ComplianceError('Réservation invalide.', 422);
    const booking = (await db.collection('bookings').doc(bookingId).get()).data() as Booking | undefined;
    if (!booking || (!viewer.admin && ![booking.tenantId, booking.ownerId].includes(viewer.uid))) throw new ComplianceError('Réservation introuvable.', 404);
    // Stays paid before this lot: the contract is frozen at the first request, from the stay as recorded.
    await freezeContract(bookingId);
    const contract = (await db.collection('booking_contracts').doc(bookingId).get()).data() as BookingContract | undefined;
    if (!contract) throw new ComplianceError('Le récapitulatif est disponible une fois le séjour payé.', 409);
    return contract;
  }

  // ---- Retention ----
  const retentionRef = db.collection('compliance_settings').doc('retention');
  async function retentionPlan(now = Date.now()) {
    const [settings, authUsers, profiles, futureStays] = await Promise.all([
      retentionRef.get(), deps.listAuthUsers(), db.collection('users').get(),
      db.collection('bookings').where('endDate', '>=', parisDateKey()).get(),
    ]);
    const busy = new Set(futureStays.docs.flatMap(doc => [doc.data().tenantId, doc.data().ownerId]));
    const auth = new Map(authUsers.map(user => [user.uid, user]));
    const accounts = inactiveAccounts(profiles.docs.filter(doc => !doc.data().erasedAt).map(doc => ({ id: doc.id, role: doc.data().role, retentionWarnedAt: doc.data().retentionWarnedAt,
      lastSignInAt: auth.get(doc.id)?.lastSignInTime ? new Date(auth.get(doc.id)!.lastSignInTime!).toISOString() : undefined, createdAt: doc.data().createdAt })), id => busy.has(id), now);
    const before = (years: number) => yearsBefore(now, years).slice(0, 10);
    const [oldBookings, oldStays, oldReports, oldIncidents] = await Promise.all([
      db.collection('bookings').where('endDate', '<', before(10)).get(), db.collection('bookings').where('endDate', '<', before(3)).get(),
      db.collection('reports').where('status', 'in', ['RESOLVED', 'DISMISSED']).get(), db.collection('incidents').where('createdAt', '<', yearsBefore(now, 5)).get(),
    ]);
    const staysForInventory = oldStays.docs.filter(doc => doc.data().endDate < before(5));
    return {
      enabled: settings.data()?.enabled === true, enabledBy: settings.data()?.enabledBy || null, enabledAt: settings.data()?.enabledAt || null,
      rules: RETENTION_RULES.map(rule => ({ ...rule, count: rule.id === 'INACTIVE_ACCOUNT' ? accounts.remove.length : rule.id === 'BOOKINGS' ? oldBookings.size : rule.id === 'INVENTORIES' ? staysForInventory.length + oldIncidents.size : rule.id === 'MESSAGES' ? oldStays.size : oldReports.docs.filter(doc => String(doc.data().updatedAt || doc.data().timestamp) < yearsBefore(now, 3)).length })),
      toWarn: accounts.warn.length,
      details: { warn: accounts.warn, remove: accounts.remove, bookings: oldBookings.docs.map(doc => doc.id), inventoryStays: staysForInventory.map(doc => doc.id), incidents: oldIncidents.docs.map(doc => doc.id), messageStays: oldStays.docs.map(doc => doc.id),
        reports: oldReports.docs.filter(doc => String(doc.data().updatedAt || doc.data().timestamp) < yearsBefore(now, 3)).map(doc => doc.id) },
    };
  }

  async function setRetention(admin: AdminActorRef, enabled: unknown) {
    if (typeof enabled !== 'boolean') throw new ComplianceError('Demande invalide.', 422);
    await retentionRef.set({ enabled, enabledBy: admin.name, enabledAt: new Date().toISOString() }, { merge: true });
    await audit(admin, enabled ? 'RETENTION_ENABLED' : 'RETENTION_DISABLED', 'SETTINGS', 'retention', enabled ? 'Suppression automatique selon les durées de conservation activée.' : 'Suppression automatique désactivée.');
    return retentionPlan();
  }

  /** Daily, only when switched on: warns, then deletes or anonymises what is past its retention period. */
  async function applyRetention() {
    const plan = await retentionPlan();
    if (!plan.enabled) return { applied: false };
    const at = new Date().toISOString();
    for (const uid of plan.details.warn) {
      await db.collection('users').doc(uid).set({ retentionWarnedAt: at }, { merge: true });
      await db.collection('reservation_mail_outbox').doc(`retention-${uid}`).create({ kind: 'MEMBER_NOTICE', userId: uid, subject: 'Votre compte Haven va être supprimé',
        text: 'Vous ne vous êtes pas connecté à Haven depuis bientôt 3 ans. Sans connexion de votre part dans les 30 jours, votre compte sera supprimé, comme l’indique notre politique de confidentialité. Vos réservations passées restent conservées sans votre nom pour nos obligations légales.\n\nPour garder votre compte, il suffit de vous connecter.',
        occurredAt: at, status: 'PENDING', attempts: 0, nextAttemptAt: at }).catch(() => undefined);
    }
    for (const uid of plan.details.remove) await deps.eraseMember(uid).catch(error => console.error('Retention erase failed', uid, error));
    const remove = async (collection: string, ids: string[]) => { for (const id of ids) await db.collection(collection).doc(id).delete(); };
    for (const bookingId of plan.details.messageStays) { const messages = await db.collection('messages').where('bookingId', '==', bookingId).get(); await Promise.all(messages.docs.map(doc => doc.ref.delete())); }
    for (const bookingId of plan.details.inventoryStays) { const reports = await db.collection('inventory').where('bookingId', '==', bookingId).get(); await Promise.all(reports.docs.map(doc => doc.ref.delete())); }
    await remove('incidents', plan.details.incidents);
    await remove('reports', plan.details.reports);
    for (const bookingId of plan.details.bookings) {
      await Promise.all([db.collection('bookings').doc(bookingId).delete(), db.collection('booking_availability').doc(bookingId).delete(), db.collection('reservation_confirmations').doc(bookingId).delete(), db.collection('booking_contracts').doc(bookingId).delete()]);
      const payments = await db.collection('payments').where('bookingId', '==', bookingId).get(); await Promise.all(payments.docs.map(doc => doc.ref.delete()));
    }
    deps.notifyMail();
    return { applied: true };
  }

  // ---- Registers: personal data breaches, requests from authorities ----
  async function register(kind: 'BREACH' | 'AUTHORITY') {
    return (await db.collection('compliance_register').where('kind', '==', kind).get()).docs.map(doc => doc.data()).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }
  async function addToRegister(admin: AdminActorRef, input: Record<string, unknown>) {
    const kind = input.kind === 'BREACH' ? 'BREACH' : input.kind === 'AUTHORITY' ? 'AUTHORITY' : null;
    const date = clean(input.date, 10);
    if (!kind || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ComplianceError('Type et date requis.', 422);
    const description = clean(input.description, 3000);
    if (description.length < 10) throw new ComplianceError('Décrivez les faits (10 caractères au moins).', 422);
    const id = randomUUID();
    const entry = kind === 'BREACH'
      ? { id, kind, date, description, data: clean(input.data, 1000), people: clean(input.people, 200), consequences: clean(input.consequences, 2000), measures: clean(input.measures, 2000), cnilNotified: clean(input.cnilNotified, 200), membersInformed: clean(input.membersInformed, 200),
          // The CNIL must be told within 72 hours of learning of a breach that carries a risk.
          cnilDeadline: new Date(Date.parse(`${date}T00:00:00Z`) + 72 * 3_600_000).toISOString() }
      : { id, kind, date, description, authority: clean(input.authority, 300), legalBasis: clean(input.legalBasis, 500), dataShared: clean(input.dataShared, 2000), answeredOn: clean(input.answeredOn, 10) };
    await db.collection('compliance_register').doc(id).set({ ...entry, createdAt: new Date().toISOString(), createdBy: admin.name });
    await audit(admin, kind === 'BREACH' ? 'BREACH_RECORDED' : 'AUTHORITY_REQUEST_RECORDED', 'REGISTER', id, kind === 'BREACH' ? `Violation de données du ${date} inscrite au registre.` : `Demande d’une autorité du ${date} inscrite au registre.`);
    return register(kind);
  }

  // ---- DAC7 ----
  async function dac7(year: number) {
    if (!Number.isInteger(year) || year < 2026 || year > 2100) throw new ComplianceError('Année invalide.', 422);
    const [bookings, settlements] = await Promise.all([db.collection('bookings').where('paymentStatus', '==', 'PAID').get(), db.collection('owner_settlements').get()]);
    const settlementOf = new Map(settlements.docs.map(doc => [doc.id, { ...doc.data(), bookingId: doc.id } as SettlementLike]));
    const stays = bookings.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Booking).filter(item => item.paymentProvider === 'STRIPE' && item.paymentIsTest !== true)
      .map(item => { const money = stayMoney(item, settlementOf.get(item.id)); return { ownerId: item.ownerId, listingTitle: item.listingTitle, paidAt: item.paidAt, ownerCents: money.ownerCents, feeCents: money.feeCents }; });
    const lines = dac7Lines(year, stays);
    const profiles = await Promise.all(lines.map(line => Promise.all([db.collection('owner_tax_profiles').doc(line.ownerId).get(), db.collection('users').doc(line.ownerId).get()])));
    return lines.map((line, index) => {
      const [tax, user] = profiles[index];
      const profile = tax.data() || {};
      const address = profile.address && typeof profile.address === 'object' ? Object.values(profile.address).filter(value => typeof value === 'string' && value).join(', ') : '';
      return { ...line, name: profile.companyName || `${user.data()?.firstName || ''} ${user.data()?.lastName || ''}`.trim(), email: user.data()?.email || '', hostStatus: hostStatusLabel(profile.status) || '',
        taxNumber: profile.nif || profile.siren || '', siret: profile.siret || '', birthDate: profile.birthDate || user.data()?.birthDate || '', address, complete: Boolean(profile.status && (profile.nif || profile.siren)) };
    });
  }

  /** Statement of the year to each owner (mail), with the totals Haven will declare. Sent once per owner and year. */
  async function sendDac7Statements(admin: AdminActorRef, year: number) {
    const lines = await dac7(year);
    const at = new Date().toISOString();
    let sent = 0;
    for (const line of lines) {
      const total = line.quarters.reduce((sum, value) => sum + value, 0);
      const euros = (cents: number) => `${(cents / 100).toFixed(2).replace('.', ',')} €`;
      const text = `Voici le relevé de vos revenus perçus via Haven en ${year}, que Haven déclare à l’administration fiscale (obligation DAC7) :\n\n1er trimestre : ${euros(line.quarters[0])}\n2e trimestre : ${euros(line.quarters[1])}\n3e trimestre : ${euros(line.quarters[2])}\n4e trimestre : ${euros(line.quarters[3])}\nTotal : ${euros(total)}\nFrais de service retenus par Haven : ${euros(line.feesCents)}\nNombre de séjours : ${line.stays}\n\nCes revenus sont à déclarer par vous selon votre situation. Pour toute question, répondez depuis votre espace propriétaire.`;
      const created = await db.collection('reservation_mail_outbox').doc(`dac7-${year}-${line.ownerId}`).create({ kind: 'MEMBER_NOTICE', userId: line.ownerId, subject: `Votre relevé de revenus Haven ${year}`, text, occurredAt: at, status: 'PENDING', attempts: 0, nextAttemptAt: at }).then(() => true).catch(() => false);
      if (created) sent += 1;
    }
    await audit(admin, 'DAC7_STATEMENTS_SENT', 'DAC7', String(year), `Relevés DAC7 ${year} : ${sent} envoyé(s), ${lines.length - sent} déjà envoyé(s).`);
    deps.notifyMail();
    return { sent, already: lines.length - sent };
  }

  return { versions, publish, versionContent, pendingFor, accept, assertAcceptedForBooking, acceptanceStats, freezeContract, contractFor, retentionPlan, setRetention, applyRetention, register, addToRegister, dac7, sendDac7Statements };
}
