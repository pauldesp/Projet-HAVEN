import { bookingReference } from './bookingReference';
import type { Booking } from '../types';
import { rulesOf } from './businessRules';
import { countNights } from './stay';

/**
 * Lot 7, legal and compliance (choices made by Paul on 5 December 2026, to be validated by a lawyer):
 * - a new version of a document is either "important" (accepted before booking or publishing) or "minor" (information);
 * - each booking has a contract frozen when it is paid (PDF attached to the confirmation);
 * - retention periods of the draft privacy policy, simulated first, then switched on by a Principal administrator;
 * - DAC7: yearly export of what each owner received, and a statement sent to each owner.
 */
export const ACCEPTANCE_DOCUMENTS = ['conditions-generales', 'conditions-generales-de-reservation', 'conditions-proprietaires'] as const;
export type AcceptanceDocument = typeof ACCEPTANCE_DOCUMENTS[number];
export const DOCUMENT_TITLES: Record<string, string> = {
  'conditions-generales': 'Conditions générales d’utilisation', 'conditions-generales-de-reservation': 'Conditions générales de réservation',
  'conditions-proprietaires': 'Conditions propriétaires', 'cahier-des-charges-logement-proprietaire': 'Cahier des charges du logement',
  'politique-de-confidentialite': 'Politique de confidentialité', 'mentions-legales': 'Mentions légales',
};

export interface LegalVersion { documentId: string; version: string; title: string; important: boolean; summary: string; publishedAt: string; publishedBy: string; contentHash: string }
export type Acceptances = Record<string, { version: string; at: string }>;

/** Latest important version of each document the member must accept, newer than what they accepted. */
export function pendingAcceptances(versions: LegalVersion[], accepted: Acceptances, isOwner: boolean) {
  const latest = new Map<string, LegalVersion>();
  for (const version of versions) {
    if (!(ACCEPTANCE_DOCUMENTS as readonly string[]).includes(version.documentId)) continue;
    const current = latest.get(version.documentId);
    if (!current || version.publishedAt > current.publishedAt) latest.set(version.documentId, version);
  }
  const result: { required: LegalVersion[]; information: LegalVersion[] } = { required: [], information: [] };
  for (const version of latest.values()) {
    if (version.documentId === 'conditions-proprietaires' && !isOwner) continue;
    const mine = accepted[version.documentId];
    if (mine && mine.version >= version.version) continue;
    // The last important version since the member's acceptance decides: an important one in between still counts.
    const important = versions.some(item => item.documentId === version.documentId && item.important && (!mine || item.version > mine.version));
    (important ? result.required : result.information).push(version);
  }
  return result;
}

/** The terms of the stay as they were when it was paid: they never change afterwards. */
export interface BookingContract {
  bookingId: string; reference?: string; frozenAt: string; isTest: boolean;
  tenant: { id: string; name: string; email: string }; occupant?: { name: string; minor: boolean };
  owner: { id: string; name: string; status: string };
  home: { title: string; room: string; address: string };
  stay: { startDate: string; endDate: string; nights: number; checkInTime: string; checkOutTime: string };
  price: { lodging: number; cleaning: number; serviceFee: number; total: number; series?: string };
  cancellation: string[]; deposit: string; cleaning: string; residence: string;
  documents: { id: string; title: string; version: string; contentHash: string }[];
}

export function bookingContract(input: {
  booking: Booking; tenant: { firstName?: string; lastName?: string; email?: string }; owner: { firstName?: string; lastName?: string }; ownerStatus: string;
  address: string; cleaningRule: string; documents: { id: string; title: string; version: string; contentHash: string }[]; at: string;
}): BookingContract {
  const { booking } = input;
  const { ownerCancellationDays: OWNER_CANCELLATION_DAYS, tenantFullRefundAfterDays: TENANT_FULL_REFUND_AFTER_DAYS, tenantHalfRefundFromDays: TENANT_HALF_REFUND_FROM_DAYS } = rulesOf(booking);
  return {
    bookingId: booking.id, reference: bookingReference(booking), frozenAt: input.at, isTest: booking.paymentIsTest === true || booking.paymentProvider === 'SIMULATION',
    tenant: { id: booking.tenantId, name: [input.tenant.firstName, input.tenant.lastName].filter(Boolean).join(' ') || 'Locataire', email: input.tenant.email || '' },
    ...(booking.occupant ? { occupant: { name: `${booking.occupant.firstName} ${booking.occupant.lastName}`, minor: booking.occupant.minor } } : {}),
    owner: { id: booking.ownerId, name: [input.owner.firstName, input.owner.lastName].filter(Boolean).join(' ') || 'Propriétaire', status: input.ownerStatus },
    home: { title: booking.listingTitle || 'Logement', room: booking.roomName || 'Chambre', address: input.address },
    stay: { startDate: booking.startDate, endDate: booking.endDate, nights: countNights(booking.startDate, booking.endDate), checkInTime: booking.checkInTime || '15:00', checkOutTime: booking.checkOutTime || '11:00' },
    price: { lodging: booking.basePrice, cleaning: booking.cleaningFee, serviceFee: booking.platformFee, total: booking.totalPrice, ...(booking.seriesId ? { series: `Séjour ${(booking.seriesIndex ?? 0) + 1} sur ${booking.seriesCount} d’une série` } : {}) },
    cancellation: [
      `Par le locataire, plus de ${TENANT_FULL_REFUND_AFTER_DAYS} jours avant l’arrivée : remboursement intégral.`,
      `De ${TENANT_FULL_REFUND_AFTER_DAYS} à ${TENANT_HALF_REFUND_FROM_DAYS} jours avant l’arrivée : 50 % de l’hébergement et du ménage remboursés, frais de service conservés.`,
      `Moins de ${TENANT_HALF_REFUND_FROM_DAYS} jours avant l’arrivée : aucun remboursement.`,
      `Le propriétaire n’annule seul qu’à ${OWNER_CANCELLATION_DAYS} jours ou plus (remboursement intégral) ; en dessous, seul Haven peut annuler.`,
    ],
    deposit: booking.depositConsent?.text || 'Aucune caution pour ce séjour.',
    cleaning: input.cleaningRule,
    residence: booking.residenceDeclaration?.text || '',
    documents: input.documents,
  };
}

/** Retention periods of the draft privacy policy (to be validated): what is deleted or anonymised, and when. */
export const RETENTION_RULES = [
  { id: 'INACTIVE_ACCOUNT', label: 'Compte inactif', period: '3 ans après la dernière connexion, après un e-mail d’avertissement 30 jours avant', action: 'Suppression du compte (réservations et paiements gardés sans le nom)', years: 3 },
  { id: 'BOOKINGS', label: 'Réservations, paiements, factures, accords de prélèvement', period: '10 ans', action: 'Suppression', years: 10 },
  { id: 'INVENTORIES', label: 'États des lieux et incidents', period: '5 ans après la fin du séjour', action: 'Suppression', years: 5 },
  { id: 'MESSAGES', label: 'Messages', period: '3 ans après le dernier séjour concerné', action: 'Suppression', years: 3 },
  { id: 'REPORTS', label: 'Signalements traités', period: '3 ans', action: 'Suppression', years: 3 },
] as const;
export type RetentionRule = typeof RETENTION_RULES[number]['id'];

export const yearsBefore = (now: number, years: number) => { const date = new Date(now); date.setUTCFullYear(date.getUTCFullYear() - years); return date.toISOString(); };

/** Accounts to warn (30 days before), and accounts to delete, from their last sign-in. */
export function inactiveAccounts(users: { id: string; lastSignInAt?: string; createdAt?: string; role?: string; retentionWarnedAt?: string }[], hasFutureStay: (id: string) => boolean, now = Date.now()) {
  const limit = yearsBefore(now, 3);
  const warnLimit = new Date(Date.parse(limit) + 30 * 86_400_000).toISOString();
  const warn: string[] = [], remove: string[] = [];
  for (const user of users) {
    if (user.role === 'ADMIN' || hasFutureStay(user.id)) continue;
    const last = user.lastSignInAt || user.createdAt;
    if (!last) continue;
    if (last < limit && user.retentionWarnedAt && Date.parse(user.retentionWarnedAt) <= now - 30 * 86_400_000) remove.push(user.id);
    else if (last < warnLimit && !user.retentionWarnedAt) warn.push(user.id);
  }
  return { warn, remove };
}

export interface Dac7Line { ownerId: string; quarters: [number, number, number, number]; feesCents: number; stays: number; listings: string[] }

/**
 * DAC7: per owner and per quarter of the year, what was paid for their stays (owner's share, after refunds),
 * Haven's fees and the number of stays. The quarter is the one of the payment (to be confirmed by the accountant).
 */
export function dac7Lines(year: number, stays: { ownerId: string; listingTitle?: string; paidAt?: string; ownerCents: number; feeCents: number }[]): Dac7Line[] {
  const lines = new Map<string, Dac7Line>();
  for (const stay of stays) {
    if (!stay.paidAt || Number(stay.paidAt.slice(0, 4)) !== year || stay.ownerCents <= 0) continue;
    const line = lines.get(stay.ownerId) || { ownerId: stay.ownerId, quarters: [0, 0, 0, 0] as [number, number, number, number], feesCents: 0, stays: 0, listings: [] };
    line.quarters[Math.floor((Number(stay.paidAt.slice(5, 7)) - 1) / 3)] += stay.ownerCents;
    line.feesCents += stay.feeCents; line.stays += 1;
    if (stay.listingTitle && !line.listings.includes(stay.listingTitle)) line.listings.push(stay.listingTitle);
    lines.set(stay.ownerId, line);
  }
  return [...lines.values()].sort((a, b) => a.ownerId.localeCompare(b.ownerId));
}
