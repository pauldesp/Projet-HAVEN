import { getMultiFactorResolver, multiFactor, TotpMultiFactorGenerator, type MultiFactorError, type TotpSecret, type User as FirebaseUser } from 'firebase/auth';
import { auth } from '../firebase';

/**
 * Second factor of administrators (lot 1, decided 2 December 2026): a code from an authenticator app
 * (Google Authenticator or similar). The server and the Firestore rules refuse back office access to a
 * session opened without it.
 */
export const isSecondFactorRequired = (error: unknown) => (error as { code?: string })?.code === 'auth/multi-factor-auth-required';

export const isValidCode = (code: string) => /^\d{6}$/.test(code.replace(/\s/g, ''));

/** Finishes a sign-in that asked for the second factor. */
export async function resolveTotpSignIn(error: unknown, code: string) {
  const resolver = getMultiFactorResolver(auth, error as MultiFactorError);
  const hint = resolver.hints.find(item => item.factorId === TotpMultiFactorGenerator.FACTOR_ID);
  if (!hint) throw new Error('Aucune application d’authentification n’est liée à ce compte.');
  return resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code.replace(/\s/g, '')));
}

export const hasEnrolledTotp = (user: FirebaseUser | null) =>
  Boolean(user && multiFactor(user).enrolledFactors.some(factor => factor.factorId === TotpMultiFactorGenerator.FACTOR_ID));

/** True when the current session was opened with the second factor (what the server requires). */
export async function sessionUsedSecondFactor(user: FirebaseUser | null) {
  if (!user) return false;
  const token = await user.getIdTokenResult();
  return Boolean(token.signInSecondFactor);
}

/** Step 1 of the setup: a secret and the address the authenticator app scans. */
export async function startTotpEnrollment(user: FirebaseUser) {
  const session = await multiFactor(user).getSession();
  const secret = await TotpMultiFactorGenerator.generateSecret(session);
  return { secret, qrUrl: secret.generateQrCodeUrl(user.email || 'Haven', 'Haven back-office') };
}

/** Step 2: the first code from the app confirms the link. */
export async function finishTotpEnrollment(user: FirebaseUser, secret: TotpSecret, code: string) {
  await multiFactor(user).enroll(TotpMultiFactorGenerator.assertionForEnrollment(secret, code.replace(/\s/g, '')), 'Application d’authentification');
}
