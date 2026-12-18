import { roleCan, type AdminPermission, type AdminRole } from './adminRoles';

/**
 * The back office "to do" list and notification centre (lot 2 of the specification).
 * Tasks: what needs an administrator now, until the underlying file is dealt with; they disappear on their own.
 * Notifications: what happened recently (14 days), to be acknowledged once; an acknowledgement is kept with who and when.
 * Both point to their source; ids come from the source, so the same event is never listed twice.
 */
export type InboxSection = 'LISTINGS' | 'USERS' | 'REPORTS' | 'CONTACTS' | 'INCIDENTS' | 'FINANCES' | 'MONITORING' | 'SUPPORT' | 'SPONSORSHIP';
export type Priority = 'URGENT' | 'HIGH' | 'NORMAL';

export interface InboxTask { id: string; priority: Priority; nature: string; title: string; detail?: string; dueAt?: string; section: InboxSection; targetId?: string }
export interface InboxNotification { id: string; at: string; nature: string; title: string; section: InboxSection; targetId?: string; acknowledged?: { by: string; at: string } }

export interface InboxSources {
  listingsToReview: { id: string; title: string; updatedAt?: string }[];
  membersToReview: { id: string; name: string; submittedAt?: string }[];
  reports: { id: string; status: string; createdAt: string; subject?: string }[];
  contacts: { id: string; name: string; createdAt: string }[];
  incidents: { id: string; status: string; createdAt: string; title?: string }[];
  claims: { bookingId: string; status: string; createdAt: string; listingTitle: string; tenantResponded: boolean }[];
  failedInstallments: { bookingId: string; title: string; dueDate?: string; attempts: number }[];
  transfersToReview: { bookingId: string; title: string }[];
  taxRequests: { ownerId: string; name: string; deadlineAt: string }[];
  mailsToCheck: number;
  openErrors: number;
  /** Lot 5: fraud alerts and files sent up to the Principal, still open. */
  supportAlerts?: { id: string; number: string; title: string; fraud: boolean; at: string }[];
  /** Introducers asking to be paid (18 December 2026): Haven makes the bank transfer. */
  payoutRequests?: { introducerId: string; name: string; amountCents: number; requestedAt: string }[];
}

const DAY = 86_400_000;
const PERMISSION: Record<InboxSection, AdminPermission> = {
  LISTINGS: 'listings.write', USERS: 'members.write', REPORTS: 'support.write', CONTACTS: 'support.write',
  INCIDENTS: 'support.read', FINANCES: 'finances.write', MONITORING: 'monitoring.write', SUPPORT: 'support.write', SPONSORSHIP: 'finances.write',
};
const RANK: Record<Priority, number> = { URGENT: 0, HIGH: 1, NORMAL: 2 };
const addDays = (iso: string | undefined, days: number) => iso ? new Date(Date.parse(iso) + days * DAY).toISOString() : undefined;

export function buildTasks(sources: InboxSources, role: AdminRole | null, now = Date.now()): InboxTask[] {
  const tasks: InboxTask[] = [];
  // A report already taken in charge is followed in Support › En cours: it is not « to handle now » any more.
  for (const report of sources.reports.filter(item => item.status === 'NEW')) {
    const fresh = true;
    tasks.push({ id: `REPORT_${report.id}`, priority: fresh ? 'URGENT' : 'HIGH', nature: 'Signalement', title: fresh ? 'Nouveau signalement à prendre en charge' : 'Signalement en cours', detail: report.subject, dueAt: addDays(report.createdAt, fresh ? 1 : 3), section: 'REPORTS', targetId: report.id });
  }
  for (const item of sources.failedInstallments) tasks.push({ id: `INSTALLMENT_${item.bookingId}`, priority: 'URGENT', nature: 'Prélèvement', title: `Prélèvement en échec (${item.attempts} tentative${item.attempts > 1 ? 's' : ''})`, detail: item.title, dueAt: addDays(item.dueDate, 5), section: 'FINANCES', targetId: item.bookingId });
  for (const claim of sources.claims) {
    if (claim.status === 'CHARGE_FAILED') tasks.push({ id: `CLAIM_${claim.bookingId}`, priority: 'HIGH', nature: 'Caution', title: 'Prélèvement de caution refusé', detail: claim.listingTitle, section: 'FINANCES', targetId: claim.bookingId });
    else tasks.push({ id: `CLAIM_${claim.bookingId}`, priority: claim.tenantResponded ? 'HIGH' : 'NORMAL', nature: 'Caution', title: claim.tenantResponded ? 'Dégradation à trancher : le locataire a répondu' : 'Dégradation déclarée, réponse du locataire attendue', detail: claim.listingTitle, dueAt: addDays(claim.createdAt, 3), section: 'FINANCES', targetId: claim.bookingId });
  }
  for (const item of sources.transfersToReview) tasks.push({ id: `TRANSFER_${item.bookingId}`, priority: 'HIGH', nature: 'Versement', title: 'Versement au propriétaire à vérifier', detail: item.title, section: 'FINANCES', targetId: item.bookingId });
  for (const request of sources.taxRequests) {
    const late = now >= Date.parse(request.deadlineAt);
    // Waiting for the owner's answer (reminders are automatic): nothing to do for Haven until the deadline passes.
    if (!late) continue;
    tasks.push({ id: `TAX_${request.ownerId}`, priority: late ? 'HIGH' : 'NORMAL', nature: 'Fiscalité', title: late ? 'Versements suspendus : informations fiscales manquantes' : 'Informations fiscales attendues', detail: request.name, dueAt: request.deadlineAt, section: 'FINANCES', targetId: request.ownerId });
  }
  for (const contact of sources.contacts) tasks.push({ id: `CONTACT_${contact.id}`, priority: 'NORMAL', nature: 'Contact', title: 'Message à traiter', detail: contact.name, dueAt: addDays(contact.createdAt, 2), section: 'CONTACTS', targetId: contact.id });
  for (const listing of sources.listingsToReview) tasks.push({ id: `LISTING_${listing.id}`, priority: 'NORMAL', nature: 'Annonce', title: 'Annonce à examiner', detail: listing.title, dueAt: addDays(listing.updatedAt, 2), section: 'LISTINGS', targetId: listing.id });
  for (const member of sources.membersToReview) tasks.push({ id: `MEMBER_${member.id}`, priority: 'NORMAL', nature: 'Membre', title: 'Dossier d’identité à vérifier', detail: member.name, dueAt: addDays(member.submittedAt, 2), section: 'USERS', targetId: member.id });
  // Stay incidents belong to the owners: no task for Haven until one is escalated (it then becomes a report).
  for (const alert of sources.supportAlerts || []) tasks.push({ id: `SUPPORT_${alert.id}`, priority: alert.fraud ? 'URGENT' : 'HIGH', nature: alert.fraud ? 'Fraude' : 'Support', title: alert.fraud ? `Alerte fraude ${alert.number}` : `Dossier ${alert.number} remonté au Principal`, detail: alert.title, section: 'SUPPORT', targetId: alert.id });
  const euros = (cents: number) => `${(cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  for (const request of sources.payoutRequests || []) tasks.push({ id: `PAYOUT_${request.introducerId}_${request.requestedAt}`, priority: 'NORMAL', nature: 'Apporteur', title: `Paiement demandé : ${euros(request.amountCents)}`, detail: request.name, dueAt: addDays(request.requestedAt, 7), section: 'SPONSORSHIP', targetId: request.introducerId });
  if (sources.mailsToCheck) tasks.push({ id: 'MAILS', priority: 'HIGH', nature: 'E-mails', title: `${sources.mailsToCheck} e-mail${sources.mailsToCheck > 1 ? 's' : ''} à vérifier`, section: 'MONITORING' });
  if (sources.openErrors) tasks.push({ id: 'ERRORS', priority: 'NORMAL', nature: 'Erreurs', title: `${sources.openErrors} erreur${sources.openErrors > 1 ? 's' : ''} de l’application à traiter`, section: 'MONITORING' });
  // Late first, then by priority, then by due date.
  return tasks.filter(task => roleCan(role, PERMISSION[task.section]))
    .map(task => task.dueAt && Date.parse(task.dueAt) < now && task.priority === 'NORMAL' ? { ...task, priority: 'HIGH' as Priority } : task)
    .sort((a, b) => RANK[a.priority] - RANK[b.priority] || (a.dueAt || '9').localeCompare(b.dueAt || '9'));
}

/** Recent events (14 days), newest first, each with its acknowledgement if any. */
export function buildNotifications(sources: InboxSources, role: AdminRole | null, acks: Map<string, { by: string; at: string }>, now = Date.now()): InboxNotification[] {
  const since = now - 14 * DAY;
  const items: InboxNotification[] = [
    ...sources.reports.filter(item => item.status === 'NEW').map(item => ({ id: `REPORT_${item.id}`, at: item.createdAt, nature: 'Signalement', title: `Nouveau signalement${item.subject ? ` : ${item.subject}` : ''}`, section: 'REPORTS' as const, targetId: item.id })),
    ...sources.contacts.map(item => ({ id: `CONTACT_${item.id}`, at: item.createdAt, nature: 'Contact', title: `Nouveau message de ${item.name}`, section: 'CONTACTS' as const, targetId: item.id })),
    ...sources.claims.filter(item => item.status === 'SUBMITTED').map(item => ({ id: `CLAIM_${item.bookingId}`, at: item.createdAt, nature: 'Caution', title: `Dégradation déclarée : ${item.listingTitle}`, section: 'FINANCES' as const, targetId: item.bookingId })),
    ...(sources.supportAlerts || []).map(item => ({ id: `SUPPORT_${item.id}`, at: item.at, nature: item.fraud ? 'Fraude' : 'Support', title: item.fraud ? `Alerte fraude : ${item.title}` : `Dossier ${item.number} remonté : ${item.title}`, section: 'SUPPORT' as const, targetId: item.id })),
    ...sources.listingsToReview.filter(item => item.updatedAt).map(item => ({ id: `LISTING_${item.id}_${item.updatedAt}`, at: item.updatedAt!, nature: 'Annonce', title: `Annonce transmise : ${item.title}`, section: 'LISTINGS' as const, targetId: item.id })),
    ...sources.membersToReview.filter(item => item.submittedAt).map(item => ({ id: `MEMBER_${item.id}_${item.submittedAt}`, at: item.submittedAt!, nature: 'Membre', title: `Dossier d’identité transmis : ${item.name}`, section: 'USERS' as const, targetId: item.id })),
    ...(sources.payoutRequests || []).map(item => ({ id: `PAYOUT_${item.introducerId}_${item.requestedAt}`, at: item.requestedAt, nature: 'Apporteur', title: `${item.name} demande le paiement de ses gains`, section: 'SPONSORSHIP' as const, targetId: item.introducerId })),
  ];
  return items.filter(item => Date.parse(item.at) >= since && roleCan(role, PERMISSION[item.section]))
    .map(item => acks.has(item.id) ? { ...item, acknowledged: acks.get(item.id) } : item)
    .sort((a, b) => b.at.localeCompare(a.at));
}
