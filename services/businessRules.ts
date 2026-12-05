import { setMaxStayNights } from './stay';
import { setDepositAmount } from './damageDeposit';

/**
 * Lot 8 (Paul, 5 December 2026): business settings changed from the back office with a date of effect.
 * A booking keeps the rules in force when it was created (`booking.rules`); bookings made before this lot keep the
 * original rules below. New bookings use the version in force today.
 */
export interface BusinessRules {
  /** Haven's service fee, share of the lodging (0.15 = 15 %). */
  commissionRate: number;
  /** Tenant cancellation: full refund when more than this many days remain… */
  tenantFullRefundAfterDays: number;
  /** …half of the lodging and cleaning from this many days, nothing below. */
  tenantHalfRefundFromDays: number;
  /** An owner cancels alone only this early. */
  ownerCancellationDays: number;
  depositCents: number;
  maxNights: number;
  /** Credit given to the sponsor and to the new member at the new member's first paid stay. */
  referralCreditCents: number;
}

export const LEGACY_RULES: BusinessRules = Object.freeze({ commissionRate: 0.15, tenantFullRefundAfterDays: 14, tenantHalfRefundFromDays: 8, ownerCancellationDays: 30, depositCents: 30_000, maxNights: 90, referralCreditCents: 2_000 });

export const RULE_LABELS: Record<keyof BusinessRules, string> = {
  commissionRate: 'Commission Haven (part de l’hébergement)', tenantFullRefundAfterDays: 'Remboursement intégral au-delà de (jours)',
  tenantHalfRefundFromDays: 'Remboursement à 50 % à partir de (jours)', ownerCancellationDays: 'Annulation seul par le propriétaire jusqu’à (jours)',
  depositCents: 'Caution (centimes)', maxNights: 'Durée maximale d’affilée (nuits)', referralCreditCents: 'Crédit de parrainage (centimes)',
};

let current: BusinessRules = { ...LEGACY_RULES };
export const currentRules = (): BusinessRules => current;

/** Applies a set of rules to the whole app (server at start and every minute, browser at load). */
export function setCurrentRules(rules: BusinessRules) {
  current = { ...rules };
  setMaxStayNights(rules.maxNights);
  setDepositAmount(rules.depositCents);
}

export const serviceFee = (basePrice: number, rate = current.commissionRate) => Math.round(basePrice * rate);

/** The rules a booking was made under. */
export const rulesOf = (booking: { rules?: Partial<BusinessRules> } | undefined): BusinessRules => ({ ...LEGACY_RULES, ...(booking?.rules || {}) });

export class RulesError extends Error {
  constructor(message: string, public status = 422) { super(message); }
}

export function validateRules(input: Partial<Record<keyof BusinessRules, unknown>>): BusinessRules {
  const number = (key: keyof BusinessRules, min: number, max: number, integer = true) => {
    const value = Number(input[key]);
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new RulesError(`${RULE_LABELS[key]} : valeur entre ${min} et ${max}.`);
    return value;
  };
  const rules: BusinessRules = {
    commissionRate: number('commissionRate', 0, 0.4, false), tenantFullRefundAfterDays: number('tenantFullRefundAfterDays', 1, 90), tenantHalfRefundFromDays: number('tenantHalfRefundFromDays', 0, 90),
    ownerCancellationDays: number('ownerCancellationDays', 0, 180), depositCents: number('depositCents', 0, 200_000), maxNights: number('maxNights', 1, 365), referralCreditCents: number('referralCreditCents', 0, 20_000),
  };
  if (rules.tenantHalfRefundFromDays > rules.tenantFullRefundAfterDays) throw new RulesError('Le seuil des 50 % doit être inférieur ou égal à celui du remboursement intégral.');
  return rules;
}

export interface RulesVersion { id: string; rules: BusinessRules; effectiveFrom: string; createdAt: string; createdBy: string; note: string }

/** The version in force on a date: the latest one whose date of effect has come. */
export function rulesAt(versions: RulesVersion[], date: string): BusinessRules {
  const inForce = versions.filter(version => version.effectiveFrom <= date).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.createdAt.localeCompare(a.createdAt))[0];
  return inForce ? { ...LEGACY_RULES, ...inForce.rules } : { ...LEGACY_RULES };
}
