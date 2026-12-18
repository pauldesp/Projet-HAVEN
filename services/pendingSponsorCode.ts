import { normalizeCode } from './growth';
import { codeKind } from './sponsorship';

/**
 * A referral or introducer code met before the account exists (share link "?code=", or the sign-up field): kept for
 * this tab, then attached once the member is signed in (Paul, 17 December 2026).
 */
export const PENDING_CODE_KEY = 'haven-pending-code';

export function cleanSponsorCode(input: string | null | undefined) {
  const code = normalizeCode(input);
  const kind = codeKind(code);
  return kind === 'REFERRAL' || kind === 'INTRODUCER' ? code : '';
}
export function readPendingCode() { try { return sessionStorage.getItem(PENDING_CODE_KEY) || ''; } catch { return ''; } }
export function savePendingCode(code: string) {
  try { if (cleanSponsorCode(code)) sessionStorage.setItem(PENDING_CODE_KEY, cleanSponsorCode(code)); else sessionStorage.removeItem(PENDING_CODE_KEY); } catch { /* the code can still be added in Mon compte */ }
}
export function clearPendingCode() { try { sessionStorage.removeItem(PENDING_CODE_KEY); } catch { /* nothing to clear */ } }
/** Invitation link: opens the sign-up form directly with the code; an introducer's link signs up an owner. */
export const shareLink = (origin: string, code: string) => `${origin}/#/inscription?code=${encodeURIComponent(code)}${code.startsWith('APPORT-') ? '&role=OWNER' : ''}`;
