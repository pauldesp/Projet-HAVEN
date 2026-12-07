/**
 * Lot 5: support rules decided by Paul on 4 December 2026.
 * - Target to take a file in charge: urgent (safety, cannot get in, damage in progress) 1 h, a problem during a
 *   stay 12 h, everything else 24 h.
 * - Two escalation levels: Opérations handles; a missed target, safety or money at stake sends the file up to
 *   the Principal administrators, warned by e-mail.
 * - Fraud signals: card or phone shared by several accounts, 3 refused payments or more within 24 h, a bank
 *   dispute, a message proposing to pay outside Haven. Reaction: an alert only, nothing is blocked automatically.
 */
export type SupportSource = 'REPORT' | 'INCIDENT' | 'CONTACT' | 'FRAUD' | 'SANCTION' | 'ALERT' | 'MESSAGE';
export type SupportLevel = 'URGENT' | 'STAY' | 'STANDARD';
export type SupportStatus = 'OPEN' | 'IN_PROGRESS' | 'WAITING_MEMBER' | 'CLOSED';
export type FraudSignal = 'SHARED_CARD' | 'SHARED_PHONE' | 'DECLINES' | 'DISPUTE' | 'OFF_PLATFORM';

export const TARGET_HOURS: Record<SupportLevel, number> = { URGENT: 1, STAY: 12, STANDARD: 24 };
export const LEVEL_LABELS: Record<SupportLevel, string> = { URGENT: 'Urgent · 1 h', STAY: 'Séjour en cours · 12 h', STANDARD: 'Standard · 24 h' };
export const STATUS_LABELS: Record<SupportStatus, string> = { OPEN: 'À prendre en charge', IN_PROGRESS: 'En cours', WAITING_MEMBER: 'En attente du membre', CLOSED: 'Clos' };
export const SOURCE_LABELS: Record<SupportSource, string> = { REPORT: 'Signalement', INCIDENT: 'Incident de séjour', CONTACT: 'Contact', FRAUD: 'Alerte fraude', SANCTION: 'Sanction et recours', ALERT: 'Alerte automatique', MESSAGE: 'Message de Haven' };
export const FRAUD_LABELS: Record<FraudSignal, string> = {
  SHARED_CARD: 'Même carte bancaire sur plusieurs comptes',
  SHARED_PHONE: 'Même numéro de téléphone sur plusieurs comptes',
  DECLINES: '3 paiements refusés ou plus en 24 h',
  DISPUTE: 'Contestation bancaire',
  OFF_PLATFORM: 'Paiement hors Haven proposé dans un message',
};

const HOUR = 3_600_000;

/** Safety, cannot get in, damage in progress: the stay-issue choices that make a file urgent. */
const URGENT_ITEMS = new Set([
  'Fuite d’eau', 'Absence d’eau', 'Panne électrique dans tout le logement', 'Porte d’entrée bloquée', 'Clé perdue', 'Clé cassée',
  'Badge / télécommande ne fonctionne plus', 'Problème de serrure', 'Impossible de fermer à clé', 'Vitre cassée', 'Dégradation volontaire suspectée',
]);
const URGENT_WORDS = /odeur de (gaz|brûlé)|incendie|fumée|intrusion|dégât des eaux|inond|ne ferme plus|impossible d[’']entrer|enferm|agress|menace|danger/i;

/** Level of a file from what the member chose and wrote. */
export function supportLevel(input: { source: SupportSource; category?: string; description?: string; bookingId?: string; reason?: string }): SupportLevel {
  if (input.source === 'FRAUD') return 'URGENT';
  const category = input.category || '';
  const [theme, item] = category.split(' - ');
  if (theme === 'Sécurité' || URGENT_ITEMS.has(item || '') || URGENT_WORDS.test(`${category} ${input.description || ''}`)) return 'URGENT';
  if (input.bookingId) return 'STAY';
  return 'STANDARD';
}

/** Safety or money at stake: the file goes up to the Principal at once. */
export function escalatesAtOnce(input: { source: SupportSource; level: SupportLevel; category?: string; reason?: string }) {
  return input.source === 'FRAUD' || input.reason === 'FRAUD' || (input.category || '').startsWith('Sécurité') || (input.level === 'URGENT' && /incendie|gaz|intrusion|agress/i.test(input.category || ''));
}

export const dueAt = (openedAt: string, level: SupportLevel) => new Date(Date.parse(openedAt) + TARGET_HOURS[level] * HOUR).toISOString();

/** A file not taken in charge by its target goes up (once). */
export function needsEscalation(file: { status: SupportStatus; takenAt?: string; dueAt: string; escalation?: unknown }, now = Date.now()) {
  return !file.escalation && file.status !== 'CLOSED' && !file.takenAt && now >= Date.parse(file.dueAt);
}

export function caseNumber(year: number, sequence: number) {
  return `S-${year}-${String(sequence).padStart(5, '0')}`;
}

/** Proposals to pay outside Haven: bank transfer details, cash, payment apps. */
const OFF_PLATFORM = /\b(iban|rib|virement|western ?union|paypal|lydia|wero|paylib|revolut|esp[eè]ces|cash|bitcoin|crypto|mandat cash)\b|(pay\w*|r[ée]gl\w*|paiement)\s+(en\s+)?(direct|directement|de\s+la\s+main)|hors\s+(de\s+)?haven|sans\s+(passer\s+par\s+)?haven|FR\d{2}\s?\d{4}/i;
export const proposesOffPlatformPayment = (text: string) => OFF_PLATFORM.test(text || '');

/** Phone numbers compared without spaces, dots or +33 / 0 differences. */
export function normalizePhone(value: unknown) {
  const digits = String(value || '').replace(/[^\d+]/g, '');
  if (!digits) return '';
  const national = digits.replace(/^\+33/, '0').replace(/^0033/, '0');
  return national.length >= 9 ? national : '';
}

/** Groups of accounts sharing the same value (phone or card), only groups of two accounts or more. */
export function sharedGroups(items: { userId: string; value: string }[]) {
  const groups = new Map<string, Set<string>>();
  for (const item of items) { if (!item.value) continue; if (!groups.has(item.value)) groups.set(item.value, new Set()); groups.get(item.value)!.add(item.userId); }
  return [...groups.entries()].filter(([, users]) => users.size >= 2).map(([value, users]) => ({ value, users: [...users].sort() }));
}

/** 3 refused payments or more within 24 hours for the same account. */
export function repeatedDeclines(failures: { userId: string; at: string }[], now = Date.now()) {
  const counts = new Map<string, number>();
  for (const failure of failures) if (now - Date.parse(failure.at) <= 24 * HOUR) counts.set(failure.userId, (counts.get(failure.userId) || 0) + 1);
  return [...counts.entries()].filter(([, count]) => count >= 3).map(([userId, count]) => ({ userId, count }));
}

export const ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
// A Firestore document holds 1 MiB at most: a file, encoded, must stay below.
export const ATTACHMENT_MAX_BYTES = 700_000;
export const ATTACHMENTS_PER_MESSAGE = 3;

/** An attachment as sent by the browser (data URL), checked before it is stored apart from the message. */
export function checkAttachment(input: unknown): { name: string; type: string; size: number; dataUrl: string } {
  const value = input as { name?: unknown; dataUrl?: unknown };
  const name = typeof value?.name === 'string' ? value.name.replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 80) || 'pièce jointe' : 'pièce jointe';
  const dataUrl = typeof value?.dataUrl === 'string' ? value.dataUrl : '';
  const match = /^data:([a-z/+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match || !(ATTACHMENT_TYPES as readonly string[]).includes(match[1])) throw new Error('Pièce jointe refusée : photo (JPEG, PNG, WebP) ou PDF seulement.');
  const size = Math.floor(match[2].length * 3 / 4);
  if (size > ATTACHMENT_MAX_BYTES) throw new Error('Pièce jointe trop lourde (700 Ko au plus ; les photos sont réduites automatiquement).');
  return { name, type: match[1], size, dataUrl };
}

export const DEFAULT_TEMPLATES: { title: string; text: string }[] = [
  { title: 'Accusé de réception', text: 'Bonjour,\n\nNous avons bien reçu votre demande et la prenons en charge. Nous revenons vers vous très rapidement.\n\nL’équipe Haven' },
  { title: 'Demande de photo', text: 'Bonjour,\n\nPour avancer, pouvez-vous nous envoyer une ou deux photos de la situation, en réponse à ce message ?\n\nMerci,\nL’équipe Haven' },
  { title: 'Propriétaire prévenu', text: 'Bonjour,\n\nNous avons prévenu le propriétaire, qui va organiser l’intervention. Nous suivons le dossier jusqu’à sa résolution.\n\nL’équipe Haven' },
  { title: 'Dossier résolu', text: 'Bonjour,\n\nLe problème est réglé de notre côté et nous clôturons votre demande. N’hésitez pas à répondre ici si ce n’est pas le cas.\n\nL’équipe Haven' },
];
