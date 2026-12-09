import type { Incident, Report, ReportReason } from '../types';

export const HAVEN_REPORT_REASONS = [
  { id: 'CONFLICT', label: 'Conflit / comportement inadapté', reason: 'OTHER' },
  { id: 'CLEANING', label: 'Ménage non fait', reason: 'OTHER' },
  { id: 'INACCURATE', label: 'Annonce mensongère', reason: 'INACCURATE' },
  { id: 'FRAUD', label: 'Arnaque / fraude', reason: 'FRAUD' },
  { id: 'OFFENSIVE', label: 'Contenu inapproprié', reason: 'OFFENSIVE' },
  { id: 'SPAM', label: 'Spam', reason: 'SPAM' },
  { id: 'OTHER', label: 'Autre demande d’intervention', reason: 'OTHER' }
] as const;

// Without a booking, a visitor can only judge what the listing shows or what they know about the property.
export const LISTING_REPORT_REASONS = [
  { id: 'INACCURATE', label: 'Annonce mensongère ou inexacte', reason: 'INACCURATE' },
  { id: 'UNSAFE', label: 'Logement dangereux ou insalubre', reason: 'OTHER' },
  { id: 'FRAUD', label: 'Arnaque ou tentative de fraude', reason: 'FRAUD' },
  { id: 'OFFENSIVE', label: 'Contenu inapproprié (texte ou photos)', reason: 'OFFENSIVE' },
  { id: 'SPAM', label: 'Annonce en double ou spam', reason: 'SPAM' },
  { id: 'OTHER', label: 'Autre problème sur l’annonce', reason: 'OTHER' }
] as const;

export type ReportReasonOption = { id: string; label: string; reason: ReportReason };

/**
 * Who handles a problem during a stay (Paul, 9 December): Haven only for life in the flatshare (behaviour, conflicts)
 * and cleaning left undone on arrival; everything about the home itself — repairs, pests, hygiene, unhealthy housing —
 * goes to its owner. Owner problems stay visible to Haven, which acts if they repeat or are left unanswered.
 */
export function stayIssueDestination(category: string, subCategory: string): 'OWNER' | 'HAVEN' {
  return category === 'Voisinage / vie en colocation' || subCategory === 'Ménage non fait' ? 'HAVEN' : 'OWNER';
}

export function routeStayIssue(input: {
  id: string; bookingId: string; listingId: string; ownerId: string; reporterId: string;
  category: string; subCategory: string; description: string; photo?: string;
  priority?: Incident['priority']; createdAt: string; reportedUserIds?: string[];
}): { destination: 'OWNER'; incident: Incident } | { destination: 'HAVEN'; report: Report } {
  if (![input.bookingId, input.listingId, input.ownerId, input.reporterId, input.category, input.subCategory, input.description].every(value => typeof value === 'string' && value.trim())) throw new Error('Le séjour et la description du problème sont obligatoires.');
  if (input.description.trim().length >= 5000) throw new Error('La description doit faire moins de 5 000 caractères.');
  if (input.photo && (typeof input.photo !== 'string' || input.photo.length > 850 * 1024 || (!input.photo.startsWith('data:image/') && !input.photo.startsWith('https://')))) throw new Error('La photo doit être une image optimisée de 600 Ko maximum.');
  if (input.priority && !['LOW', 'MEDIUM', 'HIGH'].includes(input.priority)) throw new Error('Priorité invalide.');
  const reported = NAMES_HOUSEMATES(input.category) ? reportedHousemates(input.reportedUserIds, input.reporterId) : [];
  const title = `${input.category} - ${input.subCategory}`;
  if (stayIssueDestination(input.category, input.subCategory) === 'HAVEN') return {
    destination: 'HAVEN', report: {
      id: input.id, reporterId: input.reporterId, targetId: input.listingId, targetType: 'LISTING',
      bookingId: input.bookingId, listingId: input.listingId, ownerId: input.ownerId,
      reason: 'OTHER', supportCategory: title, description: input.description.trim(),
      status: 'NEW', timestamp: input.createdAt, photos: input.photo ? [input.photo] : [],
      ...(reported.length ? { reportedUserIds: reported } : {})
    }
  };
  return { destination: 'OWNER', incident: {
    id: input.id, bookingId: input.bookingId, listingId: input.listingId, ownerId: input.ownerId,
    reporterId: input.reporterId, title, description: input.description.trim(), status: 'NEW',
    createdAt: input.createdAt, photos: input.photo ? [input.photo] : [], priority: input.priority || 'MEDIUM'
  } };
}

/** A report about life in the flatshare may name the housemates concerned (at most 5, never the reporter). */
export const NAMES_HOUSEMATES = (category: string) => category === 'Voisinage / vie en colocation';
export function reportedHousemates(value: unknown, reporterId?: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 5 || value.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))) throw new Error('Personnes signalées invalides.');
  const ids = [...new Set(value as string[])];
  if (reporterId && ids.includes(reporterId)) throw new Error('Vous ne pouvez pas vous signaler vous-même.');
  return ids;
}
/** Every person named must share the stay (a confirmed, paid booking overlapping it in another room). */
export function assertReportedAreHousemates(ids: string[], housemateIds: string[]) {
  if (ids.some(id => !housemateIds.includes(id))) throw new Error('Une des personnes choisies n’est pas colocataire pendant votre séjour.');
}

export function havenReportReason(choice: string, options: readonly ReportReasonOption[] = HAVEN_REPORT_REASONS): { reason: ReportReason; supportCategory: string } {
  const selected = options.find(option => option.id === choice);
  if (!selected) throw new Error('Choisissez le motif du signalement.');
  return { reason: selected.reason, supportCategory: selected.label };
}

export function createIssueId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `issue_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
}

export function bindStayIssueToBooking(booking: { tenantId: string; listingId: string; ownerId: string; status: string }, actorId: string, input: Parameters<typeof routeStayIssue>[0]) {
  if (booking.tenantId !== actorId) throw new Error('Seul le locataire de ce séjour peut déclarer cet incident.');
  if (!['APPROVED', 'CONFIRMED', 'COMPLETED'].includes(booking.status)) throw new Error('Ce séjour ne permet pas de déclarer un incident.');
  return { ...input, reporterId: actorId, listingId: booking.listingId, ownerId: booking.ownerId };
}
