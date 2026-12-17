import { UserRole } from '../types';
import { serviceFee } from './businessRules';

/**
 * One way in for every "publish" button (Paul's instructions of 16 December 2026, point 15): owners and
 * administrators go straight to the publishing page; anyone else signs in first, and a signed-in tenant is
 * offered the switch to owner mode on the sign-in page.
 */
export const OWNER_PUBLISH_PATH = '/owner/publish';
export const OWNER_LOGIN_PATH = `/login?redirect=${OWNER_PUBLISH_PATH}&role=OWNER`;

export function ownerPublishTarget(user: { role?: UserRole | string } | null | undefined): string {
  return user && (user.role === UserRole.OWNER || user.role === UserRole.ADMIN) ? OWNER_PUBLISH_PATH : OWNER_LOGIN_PATH;
}

/** A signed-in tenant arriving on the sign-in page to publish: the page offers the switch instead of redirecting. */
export function needsOwnerSwitch(user: { role?: UserRole | string } | null | undefined, requestedRole: string | null, redirect: string | null): boolean {
  return Boolean(user && user.role === UserRole.TENANT && requestedRole === UserRole.OWNER && redirect?.startsWith('/owner/'));
}

/**
 * The owner example shown on the owner pages (6 nights at 22 € + 15 € of cleaning), computed with the service fee
 * in force so that the amounts follow the rate if it changes.
 */
export function ownerPayoutExample(nights = 6, nightly = 22, cleaning = 15, rate?: number) {
  const lodging = nights * nightly;
  const fee = rate === undefined ? serviceFee(lodging) : serviceFee(lodging, rate);
  return { nights, nightly, cleaning, lodging, owner: lodging + cleaning, fee, tenant: lodging + cleaning + fee };
}
