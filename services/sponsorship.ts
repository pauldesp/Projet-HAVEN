/**
 * Referral of tenants and introducers of owners (Paul, 17 December 2026). Pure rules, shared by the server and the pages.
 *
 * Referral: a member shares a PARRAIN- code. The new member (the "filleul") keeps the campaign in force the day the code
 * is attached; their first booking gets the filleul's discount, and once they have really arrived (entry inventory) the
 * sponsor receives a reward for a next stay, valid 12 months. Every discount comes out of Haven's fee: the owner's share
 * never changes. One code per booking (referral or promo); rewards and credit stay usable on top.
 *
 * Introducer: every member has an APPORT- code. An owner attached to it earns the introducer a share of the Haven fee
 * really kept on each stay (after the tenant's arrival), for a duration counted from the owner's first paid booking.
 * The rate and duration in force on the day of attachment are kept for that owner. Paul pays by bank transfer from a
 * monthly statement.
 */
export type RewardKind = 'PERCENT' | 'AMOUNT';
/** A percentage (1 to 100) of Haven's fee, or an amount in cents. */
export type RewardValue = { kind: RewardKind; value: number };
export interface ReferralCampaign {
  id: string; name: string; startsAt: string; endsAt: string;
  /** Discount of the filleul's first booking. */
  tenant: RewardValue;
  /** Reward of the sponsor, for one of their next stays. */
  sponsor: RewardValue;
  createdAt?: string; createdBy?: string;
}
export interface IntroducerTerms { id: string; ratePercent: number; durationMonths: number; effectiveFrom: string; createdAt?: string; createdBy?: string; note?: string }
export interface ReferralLink {
  tenantId: string; sponsorId: string; code: string; attachedAt: string; source: 'SIGNUP' | 'BOOKING' | 'ACCOUNT';
  campaignId: string; tenant: RewardValue; sponsor: RewardValue;
  /** bookingId: the stay whose arrival rewarded the sponsor; usedBookingId: the booking that used the filleul's discount. */
  bookingId?: string; rewardedAt?: string; rewardId?: string; usedBookingId?: string;
}
export interface MemberReward {
  id: string; uid: string; kind: RewardKind; value: number;
  /** For an amount: what is left, in cents. */
  remainingCents?: number;
  grantedAt: string; expiresAt: string; usedAt?: string; usedBookingIds?: string[]; reason: string; sourceId: string;
}
export interface IntroducerLink {
  ownerId: string; introducerId: string; code: string; attachedAt: string; source: 'SIGNUP' | 'ACCOUNT' | 'ADMIN';
  ratePercent: number; durationMonths: number; termsId: string;
  firstPaidAt?: string; endsAt?: string; attachedBy?: string;
  /** Raised by Haven after attachment (18 December 2026), with what it was before. */
  boostedAt?: string; boostedBy?: string; before?: { ratePercent: number; durationMonths: number };
}
export type EarningStatus = 'DUE' | 'PAID' | 'CANCELLED';
export interface IntroducerEarning {
  id: string; introducerId: string; ownerId: string; bookingId: string; listingTitle?: string;
  keptFeeCents: number; ratePercent: number; cents: number; arrivedAt: string; month: string; status: EarningStatus;
  /** Paul pays by bank transfer outside the platform, then records it: when it was sent and its reference. */
  paidAt?: string; paidBy?: string; paidOn?: string; paidReference?: string; cancelledAt?: string; cancelledBy?: string; cancelReason?: string;
}

/** End date of a campaign left open (« sans date de fin », 18 December 2026): it runs until stopped or replaced. */
export const OPEN_END = '9999-12-31';
export const hasEnd = (endsAt: string | null | undefined) => Boolean(endsAt && endsAt < OPEN_END);
export const REFERRAL_PREFIX = 'PARRAIN-';
export const INTRODUCER_PREFIX = 'APPORT-';
export const REWARD_VALIDITY_MONTHS = 12;
export const DEFAULT_INTRODUCER_TERMS: IntroducerTerms = { id: 'default', ratePercent: 10, durationMonths: 12, effectiveFrom: '2026-01-01' };

export const codeKind = (code: string): 'REFERRAL' | 'INTRODUCER' | 'PROMO' | null =>
  !code ? null : code.startsWith(REFERRAL_PREFIX) ? 'REFERRAL' : code.startsWith(INTRODUCER_PREFIX) ? 'INTRODUCER' : 'PROMO';

/** The campaign in force on a date: the latest started one that has not ended; otherwise the default amounts. */
export function campaignAt(campaigns: ReferralCampaign[], date: string, defaultCents: number): ReferralCampaign {
  const day = date.slice(0, 10);
  const running = campaigns.filter(item => item.startsAt <= day && day <= item.endsAt)
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
  return running || { id: 'default', name: 'Montant habituel', startsAt: '2026-01-01', endsAt: OPEN_END, tenant: { kind: 'AMOUNT', value: defaultCents }, sponsor: { kind: 'AMOUNT', value: defaultCents } };
}

/**
 * Where each campaign or terms version stands on a date (18 December 2026). Several campaigns may overlap: the one that
 * started last applies (same day: the one created last). Terms versions: the latest date of effect already reached.
 */
export type RuleState = 'CURRENT' | 'UPCOMING' | 'REPLACED' | 'ENDED';
export function campaignStates(campaigns: ReferralCampaign[], date: string): Record<string, RuleState> {
  const day = date.slice(0, 10);
  const current = campaigns.filter(item => item.startsAt <= day && day <= item.endsAt)
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
  return Object.fromEntries(campaigns.map(item => [item.id, item.id === current?.id ? 'CURRENT' : item.endsAt < day || item.endsAt < item.startsAt ? 'ENDED' : item.startsAt > day ? 'UPCOMING' : 'REPLACED']));
}
export function termsStates(versions: IntroducerTerms[], date: string): Record<string, RuleState> {
  const day = date.slice(0, 10);
  const current = versions.filter(item => item.effectiveFrom <= day)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
  return Object.fromEntries(versions.map(item => [item.id, item.id === current?.id ? 'CURRENT' : item.effectiveFrom > day ? 'UPCOMING' : 'REPLACED']));
}

/** The introducer terms in force on a date. */
export function introducerTermsAt(versions: IntroducerTerms[], date: string): IntroducerTerms {
  return versions.filter(item => item.effectiveFrom <= date.slice(0, 10))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0] || DEFAULT_INTRODUCER_TERMS;
}

export function validateRewardValue(input: unknown, label: string): RewardValue {
  const data = (input || {}) as { kind?: unknown; value?: unknown };
  const kind: RewardKind = data.kind === 'PERCENT' ? 'PERCENT' : 'AMOUNT';
  const value = Math.round(Number(data.value));
  if (kind === 'PERCENT' ? !(value >= 1 && value <= 100) : !(value >= 100 && value <= 50_000)) {
    throw new Error(kind === 'PERCENT' ? `${label} : pourcentage entre 1 et 100.` : `${label} : montant entre 1 € et 500 €.`);
  }
  return { kind, value };
}

/** What a reward is worth on a given Haven fee, never more than the fee. */
export const rewardOnFee = (reward: RewardValue, feeCents: number) => Math.max(0, Math.min(feeCents,
  reward.kind === 'PERCENT' ? Math.round(feeCents * Math.min(100, Math.max(0, reward.value)) / 100) : Math.round(reward.value)));

/**
 * A referral discount applies only when Haven's fee on the booking is at least its amount (Paul, 18 December 2026):
 * Haven never gives more than it earns on that booking. Otherwise it is kept for a later booking.
 * A percentage always fits (never more than the fee).
 */
export const fitsFee = (reward: RewardValue, feeCents: number) => reward.kind === 'PERCENT' || feeCents >= reward.value;
/** The filleul's discount waits for a booking that meets the condition, for 12 months after the code was recorded. */
export const referralOpen = (link: Pick<ReferralLink, 'attachedAt' | 'usedBookingId'>, now: string) => !link.usedBookingId && now < addMonths(link.attachedAt, REWARD_VALIDITY_MONTHS);

/** Estimate shown in the booking window, with the same order and rules as the server. */
export function estimateDiscount(feeCents: number, code: (RewardValue & { referral?: boolean }) | null, amountRewards: number[], legacyCents: number, percentReward: number) {
  const codeCents = !code ? 0 : code.referral ? (fitsFee(code, feeCents) ? rewardOnFee(code, feeCents) : 0) : rewardOnFee(code, feeCents);
  let left = feeCents - codeCents;
  let rewardCents = 0;
  for (const amount of amountRewards) if (amount > 0 && amount <= left) { rewardCents += amount; left -= amount; }
  const legacy = Math.min(left, Math.max(0, legacyCents)); left -= legacy;
  const percent = percentReward && left ? Math.min(left, Math.round((feeCents - codeCents) * percentReward / 100)) : 0;
  return { codeCents, creditCents: rewardCents + legacy + percent, totalCents: codeCents + rewardCents + legacy + percent, codeKept: Boolean(code?.referral && !codeCents) };
}

export const describeReward = (reward: RewardValue) => reward.kind === 'PERCENT'
  ? `${reward.value} % des frais Haven`
  : `${(reward.value / 100).toLocaleString('fr-FR', { minimumFractionDigits: reward.value % 100 ? 2 : 0, maximumFractionDigits: 2 })} € sur les frais Haven`;

export function addMonths(iso: string, months: number): string {
  const date = new Date(iso);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.toISOString();
}

export const isRewardUsable = (reward: MemberReward, now: string) => !reward.usedAt && reward.expiresAt > now
  && (reward.kind === 'PERCENT' || (reward.remainingCents ?? reward.value) > 0);

/**
 * The member's rewards on what is left of Haven's fee once the code is applied: amounts first (the one expiring first
 * first, each used whole and only if it fits), then the former credit balance, then a single percentage reward (the largest).
 */
export function useRewards(feeLeftCents: number, rewards: MemberReward[], legacyBalanceCents: number, now: string) {
  let left = Math.max(0, feeLeftCents);
  const uses: { id: string; cents: number }[] = [];
  const usable = rewards.filter(reward => isRewardUsable(reward, now));
  for (const reward of usable.filter(item => item.kind === 'AMOUNT').sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))) {
    // A reward is used whole, only if what is left of Haven's fee covers it; otherwise it is kept for later.
    const cents = reward.remainingCents ?? reward.value;
    if (cents > 0 && cents <= left) { uses.push({ id: reward.id, cents }); left -= cents; }
  }
  const legacyCents = Math.min(left, Math.max(0, legacyBalanceCents));
  left -= legacyCents;
  const percent = usable.filter(item => item.kind === 'PERCENT').sort((a, b) => b.value - a.value || a.expiresAt.localeCompare(b.expiresAt))[0];
  if (percent && left) {
    const cents = Math.min(left, Math.round(feeLeftCents * percent.value / 100));
    if (cents > 0) { uses.push({ id: percent.id, cents }); left -= cents; }
  }
  return { uses, legacyCents, totalCents: Math.max(0, feeLeftCents) - left };
}

/** An introducer earns on a stay paid while the owner's window is open (it opens with the owner's first paid booking). */
export function introducerWindow(link: Pick<IntroducerLink, 'durationMonths' | 'firstPaidAt'>, firstPaidAt?: string) {
  const start = link.firstPaidAt || firstPaidAt;
  return start ? { start, end: addMonths(start, link.durationMonths) } : null;
}

export function earningFor(link: Pick<IntroducerLink, 'ratePercent' | 'durationMonths' | 'firstPaidAt'>, booking: { platformFee: number; paidAt?: string; createdAt?: string; havenRefunds?: { amountCents: number; status: string }[] }, firstPaidAt?: string) {
  const window = introducerWindow(link, firstPaidAt);
  const paidAt = booking.paidAt || booking.createdAt || '';
  if (!window || !paidAt || paidAt < window.start || paidAt >= window.end) return null;
  // A refund decided by Haven is taken from its fee first: it lowers what Haven kept.
  const refunded = (booking.havenRefunds || []).filter(item => item.status !== 'SIMULATED').reduce((sum, item) => sum + Math.max(0, item.amountCents), 0);
  const keptFeeCents = Math.max(0, Math.round(Number(booking.platformFee || 0) * 100) - refunded);
  return { keptFeeCents, cents: Math.round(keptFeeCents * link.ratePercent / 100) };
}

/** Earnings still due, by introducer and month (no minimum: everything due can be paid). */
export function introducerStatements(earnings: IntroducerEarning[]) {
  const rows = new Map<string, { introducerId: string; month: string; cents: number; count: number; earningIds: string[] }>();
  for (const earning of earnings) {
    if (earning.status !== 'DUE') continue;
    const key = `${earning.introducerId}|${earning.month}`;
    const row = rows.get(key) || { introducerId: earning.introducerId, month: earning.month, cents: 0, count: 0, earningIds: [] };
    row.cents += earning.cents; row.count += 1; row.earningIds.push(earning.id);
    rows.set(key, row);
  }
  const totals = new Map<string, number>();
  for (const row of rows.values()) totals.set(row.introducerId, (totals.get(row.introducerId) || 0) + row.cents);
  return [...rows.values()].map(row => ({ ...row, introducerDueCents: totals.get(row.introducerId) || 0 }))
    .sort((a, b) => b.month.localeCompare(a.month) || b.cents - a.cents);
}

/** IBAN check (ISO 13616 mod 97), spaces ignored. */
export function isValidIban(input: string) {
  const iban = input.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const moved = `${iban.slice(4)}${iban.slice(0, 4)}`.replace(/[A-Z]/g, letter => String(letter.charCodeAt(0) - 55));
  let rest = 0;
  for (const digit of moved) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1;
}
export const maskIban = (iban: string) => { const clean = iban.replace(/\s+/g, '').toUpperCase(); return clean ? `${clean.slice(0, 4)} •••• ${clean.slice(-4)}` : ''; };
export const isValidSiret = (input: string) => {
  const siret = input.replace(/\s+/g, '');
  if (!/^\d{14}$/.test(siret)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) { let digit = Number(siret[13 - i]); if (i % 2 === 1) { digit *= 2; if (digit > 9) digit -= 9; } sum += digit; }
  return sum % 10 === 0;
};

/** Transfers already recorded as paid, one line per introducer, month and payment, most recent first. */
export function introducerPayments(earnings: IntroducerEarning[]) {
  const rows = new Map<string, { introducerId: string; month: string; cents: number; count: number; paidOn: string; paidAt: string; paidBy: string; reference: string }>();
  for (const earning of earnings) {
    if (earning.status !== 'PAID') continue;
    const key = `${earning.introducerId}|${earning.month}|${earning.paidAt || ''}`;
    const row = rows.get(key) || { introducerId: earning.introducerId, month: earning.month, cents: 0, count: 0, paidOn: earning.paidOn || String(earning.paidAt || '').slice(0, 10), paidAt: earning.paidAt || '', paidBy: earning.paidBy || '', reference: earning.paidReference || '' };
    row.cents += earning.cents; row.count += 1;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.paidAt.localeCompare(a.paidAt));
}
