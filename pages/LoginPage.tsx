
import React, { useState, useEffect, useRef } from 'react';
import { apiService } from '../services/api';
import { SecondFactorCode } from '../components/SecondFactorCode';
import { isSecondFactorRequired } from '../services/secondFactor';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Button } from '../components/Button';
import { BirthDateInput } from '../components/BirthDateInput';
import { HavenPhotoBackground } from '../components/HavenPhotoBackground';
import { ArrowLeft, ChevronDown, Mail, Lock, Loader2, AlertCircle, Phone, CheckCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { UserRole, User } from '../types';
import { userFacingErrorMessage } from '../services/errorHandling';
import { RecaptchaVerifier, signInWithPhoneNumber, type ConfirmationResult } from 'firebase/auth';
import { auth } from '../firebase';
import { normalizeAccountIdentifier, normalizeEmailInput } from '../services/accountEntry';
import { clearPhoneRecaptcha, normalizePhoneForVerification, isValidPhoneForVerification, phoneVerificationErrorMessage } from '../services/phoneVerification';
import { ADULT_REQUIRED_MESSAGE, isAdultBirthDate, isValidPastBirthDate } from '../services/profileVerification';
import { registrationPasswordError } from '../services/accountTerms';
import { needsOwnerSwitch } from '../services/ownerEntry';
import { cleanSponsorCode, readPendingCode, savePendingCode } from '../services/pendingSponsorCode';
import { googleSignInErrorMessage } from '../services/googleSignIn';

type AuthStep = 'IDENTIFIER' | 'LOGIN' | 'PROFILE' | 'PHONE_VERIFY' | 'FORGOT_PASSWORD' | 'FORGOT_PASSWORD_SUCCESS';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, register, loginWithGoogle, currentUser, resetPassword, authError, updateUserRole } = useAuth();

  const queryParams = new URLSearchParams(location.search);
  const redirectPath = queryParams.get('redirect');
  const initialRole = queryParams.get('role') as UserRole || UserRole.TENANT;

  // Multi-step state
  // An invitation link (?code=PARRAIN-… or APPORT-…) opens the sign-up form directly, the code already filled in.
  const invitationCode = cleanSponsorCode(queryParams.get('code'));
  const [step, setStep] = useState<AuthStep>(invitationCode ? 'PROFILE' : 'IDENTIFIER');
  const [invitedSignup, setInvitedSignup] = useState(Boolean(invitationCode));
  // Administrators sign in with a second factor: the code step replaces the password form.
  const [pendingMfa, setPendingMfa] = useState<unknown>(null);
  const [identifier, setIdentifier] = useState(''); // Email or Phone
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [phoneVerificationCode, setPhoneVerificationCode] = useState('');
  const [phoneConfirmation, setPhoneConfirmation] = useState<ConfirmationResult | null>(null);
  const recaptchaVerifier = useRef<RecaptchaVerifier | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  // Sign-up form (18 December 2026): both the e-mail and the phone are shown; the one typed at the first step is filled in.
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  // Referral or introducer code (17 December 2026): from a share link (?code=) or typed; attached once signed in.
  const [sponsorCode, setSponsorCode] = useState(() => cleanSponsorCode(queryParams.get('code')) || readPendingCode());
  useEffect(() => { const fromLink = cleanSponsorCode(queryParams.get('code')); if (fromLink) savePendingCode(fromLink); }, [location.search]);
  // The privacy policy link appears once the document is published from the back office.
  const [privacyPublished, setPrivacyPublished] = useState(false);
  useEffect(() => { void apiService.settings.getLegalDocument('politique-de-confidentialite').then(doc => setPrivacyPublished(Boolean(doc?.content))).catch(() => undefined); }, []);
  
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);

  // Point 15: a signed-in tenant who wants to publish is offered the switch to owner mode here, never sent in a loop.
  const offerOwnerSwitch = needsOwnerSwitch(currentUser, queryParams.get('role'), redirectPath);
  const [switchError, setSwitchError] = useState('');
  const switchToOwner = async () => {
    setSwitchError('');
    try { await updateUserRole(UserRole.OWNER); }
    catch { setSwitchError('Le passage en mode propriétaire n’a pas abouti. Réessayez, ou utilisez le bouton à flèches en haut de l’écran.'); }
  };

  useEffect(() => {
    if (currentUser) {
      if (needsOwnerSwitch(currentUser, new URLSearchParams(location.search).get('role'), redirectPath)) return;
      if (redirectPath) {
        navigate(redirectPath);
      } else {
        const path = currentUser.role === UserRole.ADMIN ? '/admin/dashboard' : 
                     currentUser.role === UserRole.OWNER ? '/owner/dashboard' : '/dashboard';
        navigate(path);
      }
    }
  }, [currentUser, navigate, redirectPath, location.search]);

  useEffect(() => () => clearPhoneRecaptcha(recaptchaVerifier), []);

  useEffect(() => {
    if (authError) setError(googleSignInErrorMessage(authError));
  }, [authError]);

  const handleIdentifierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      const normalized = normalizeAccountIdentifier(identifier);
      const response = await fetch('/api/auth/identify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: normalized.value }), signal: AbortSignal.timeout(10000)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Impossible de vérifier ce compte.');
      setIdentifier(normalized.value);
      setPassword('');
      if (!result.exists) {
        setRegEmail(normalized.kind === 'email' ? normalized.value : '');
        setRegPhone(normalized.kind === 'email' ? '' : normalized.value);
        setStep('PROFILE');
      }
      else if (normalized.kind === 'email') setStep('LOGIN');
      else {
        setStep('PHONE_VERIFY');
        await startPhoneVerification(normalized.value);
      }
    } catch (error) {
      setError((error as { code?: string })?.code ? phoneVerificationErrorMessage(error)
        : error instanceof Error ? error.message : 'Impossible de vérifier ce compte.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      const success = await login(normalizeEmailInput(identifier).trim(), password);
      if (!success) {
        setError('Mot de passe incorrect.');
      }
    } catch (err: any) {
      if (isSecondFactorRequired(err)) { setPendingMfa(err); return; }
      console.error("Login catch", err);
      const errorCode = err.code || (err.error && err.error.code);
      const errorMessage = err.message || "";
      
      if (errorCode === 'auth/invalid-credential' || 
          errorCode === 'auth/user-not-found' || 
          errorCode === 'auth/wrong-password' ||
          errorMessage.includes('invalid-credential') ||
          errorMessage.includes('user-not-found')) {
        setError('Email ou mot de passe incorrect.');
      } else if (errorCode === 'auth/network-request-failed' || errorCode === 'unavailable' || /client is offline|network-request-failed/i.test(errorMessage)) {
        // Sign-in or database blocked by the browser itself (content blocker, private relay): say so plainly.
        setError('Votre navigateur n’arrive pas à joindre le service de connexion. Désactivez le bloqueur de contenu pour ce site (bouclier à gauche de l’adresse dans Safari), ou essayez un autre navigateur.');
      } else if (errorCode === 'auth/too-many-requests' || errorMessage.includes('too-many-requests')) {
        setError('Trop de tentatives de connexion. Veuillez réessayer plus tard.');
      } else {
        setError(userFacingErrorMessage(err));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const email = normalizeEmailInput(regEmail).trim();
    const phone = normalizePhone(regPhone);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Saisissez une adresse e-mail valide.');
      return;
    }
    if (!isValidPhoneForVerification(phone)) {
      setError('Saisissez un numéro de téléphone valide avec son indicatif, par exemple +33 6 12 34 56 78.');
      return;
    }
    if (!isValidPastBirthDate(birthDate)) {
      setError('Saisissez une date de naissance valide et passée.');
      return;
    }
    if (!isAdultBirthDate(birthDate)) {
      setError(ADULT_REQUIRED_MESSAGE);
      return;
    }
    setError('');
    const passwordError = registrationPasswordError(password, passwordConfirmation);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    void handleFinalRegister();
  };

  const normalizePhone = normalizePhoneForVerification;

  // SMS on this page is only for signing in to an existing phone account.
  // New members verify their number later in the account-validation form.
  const startPhoneVerification = async (number = identifier) => {
    clearPhoneRecaptcha(recaptchaVerifier);
    setPhoneConfirmation(null);
    setStep('PHONE_VERIFY');
    recaptchaVerifier.current = new RecaptchaVerifier(auth, 'registration-recaptcha', { size: 'invisible' });
    const result = await signInWithPhoneNumber(auth, number, recaptchaVerifier.current);
    setPhoneConfirmation(result);
  };

  const handlePhoneVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneConfirmation) {
      setError('Demandez un nouveau code SMS pour continuer.');
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      await phoneConfirmation.confirm(phoneVerificationCode.trim());
      clearPhoneRecaptcha(recaptchaVerifier);
    } catch (err: unknown) {
      setError(userFacingErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleFinalRegister = async () => {
    setError('');
    setIsLoading(true);
    try {
      const newUser: User = {
        id: '',
        firstName,
        lastName,
        email: normalizeEmailInput(regEmail).trim(),
        phone: normalizePhone(regPhone),
        birthDate,
        marketingOptIn,
        legalAccepted: false,
        role: initialRole,
        // Initials are drawn by the site (components/UserAvatar.tsx): no outside service receives the name.
        avatarUrl: '',
        isVerified: false,
        emailVerified: false,
        phoneVerified: false,
        identityVerified: false,
        status: 'PENDING'
      };
      const success = await register(newUser, password);
      if (!success) {
        setError('Erreur lors de la création du compte.');
        return;
      }
      // Verification mail is requested explicitly from account validation,
      // avoiding an automatic send immediately followed by another request.
    } catch (err: any) {
      console.error("Register catch", err);
      const errorCode = err.code || (err.error && err.error.code);
      const errorMessage = err.message || "";

      if (errorCode === 'auth/email-already-in-use' || errorMessage.includes('email-already-in-use')) {
        setIdentifier(normalizeEmailInput(regEmail).trim());
        setError("Un compte existe déjà avec cette adresse e-mail. Veuillez vous connecter à l'aide de votre mot de passe.");
        setStep('LOGIN');
      } else if (errorCode === 'auth/weak-password' || errorMessage.includes('weak-password')) {
        setError('Le mot de passe doit contenir au moins 8 caractères, une majuscule et un chiffre.');
      } else {
        setError(userFacingErrorMessage(err));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    setIsLoading(true);
    setIsGoogleSigningIn(true);
    try {
      await loginWithGoogle();
    } catch (err: unknown) {
      if (isSecondFactorRequired(err)) { setStep('LOGIN'); setPendingMfa(err); return; }
      setError(googleSignInErrorMessage(err));
    } finally {
      setIsLoading(false);
      setIsGoogleSigningIn(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier || !identifier.includes('@')) {
      setError('Veuillez saisir votre adresse e-mail dans le champ identifiant.');
      setStep('IDENTIFIER');
      return;
    }
    
    setError('');
    setIsLoading(true);
    try {
      await resetPassword(normalizeEmailInput(identifier).trim());
      setStep('FORGOT_PASSWORD_SUCCESS');
    } catch (err: unknown) {
      console.error("Forgot password error", err);
      setError(userFacingErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  const renderStep = () => {
    switch (step) {
      case 'IDENTIFIER':
        return (
          <form onSubmit={handleIdentifierSubmit} className="space-y-4">
            <div className="space-y-0">
              <div className="relative">
                <input 
                  type="text" 
                  required 
                  value={identifier} 
                  onChange={(e) => setIdentifier(normalizeEmailInput(e.target.value))}
                  autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username"
                  placeholder="Numéro de téléphone ou adresse e-mail"
                  className="w-full px-4 py-4 bg-white rounded-xl border border-gray-300 outline-none focus:ring-2 focus:ring-black/5 focus:border-black transition-all text-base placeholder:text-gray-500"
                />
              </div>
            </div>
            
            <Button 
              type="submit" 
              fullWidth 
              size="lg" 
              disabled={isLoading}
              className="bg-haven-red hover:bg-haven-red/90 text-white font-bold py-3.5 rounded-xl border-none shadow-none"
            >
              {isLoading ? <Loader2 className="animate-spin" /> : "Continuer"}
            </Button>
          </form>
        );

      case 'LOGIN':
        if (pendingMfa) return <SecondFactorCode pendingError={pendingMfa} onDone={() => setPendingMfa(null)} onCancel={() => setPendingMfa(null)} />;
        return (
          <form onSubmit={handleLoginSubmit} className="space-y-6">
            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-haven-stone ml-1">Mot de passe</label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300" size={18} />
                <input 
                  type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-12 pr-4 py-4 bg-gray-50 rounded-2xl border border-gray-100 outline-none focus:border-haven-navy transition-all"
                />
                <button 
                  type="button" 
                  onClick={() => setStep('FORGOT_PASSWORD')}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-haven-stone hover:text-haven-ink"
                >
                  Oublié ?
                </button>
              </div>
            </div>
            <Button type="submit" fullWidth size="lg" disabled={isLoading}>
              {isLoading ? <Loader2 className="animate-spin" /> : "Se connecter"}
            </Button>
            <button type="button" onClick={() => { setError(''); setRegEmail(normalizeEmailInput(identifier).trim()); setRegPhone(''); setStep('PROFILE'); }} disabled={isLoading} className="w-full text-center text-sm font-bold text-haven-red hover:text-haven-red/80 disabled:opacity-50">
              Créer un compte Haven
            </button>
            <button type="button" onClick={() => setStep('IDENTIFIER')} className="w-full text-center text-sm font-bold text-haven-stone hover:text-haven-ink">
              Utiliser un autre compte
            </button>
          </form>
        );

      case 'PROFILE':
        return (
          <form onSubmit={handleProfileSubmit} className="space-y-6">
            <div className="space-y-1">
              <h3 className="text-xl font-heading font-normal text-haven-ink">Créez votre compte Haven</h3>
              <p className="text-sm text-haven-stone">{invitedSignup ? 'Vous avez été invité : votre code est déjà enregistré ci-dessous.' : 'Complétez vos informations pour créer votre compte.'}</p>
            </div>
            {invitedSignup && sponsorCode && <InvitationBanner code={sponsorCode} />}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-haven-stone ml-1">Prénom</label>
                <input 
                  type="text" required value={firstName} onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-50 rounded-xl border border-gray-100 outline-none focus:border-haven-navy text-sm"
                />
              </div>
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-haven-stone ml-1">Nom</label>
                <input 
                  type="text" required value={lastName} onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-50 rounded-xl border border-gray-100 outline-none focus:border-haven-navy text-sm"
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-haven-stone ml-1">Date de naissance</label>
              <BirthDateInput value={birthDate} onChange={setBirthDate} />
            </div>
            <div className="space-y-2">
              <label htmlFor="registration-email" className="block text-[11px] font-bold text-haven-stone ml-1">Adresse e-mail</label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300" size={18} aria-hidden="true" />
                <input id="registration-email" type="email" required value={regEmail} onChange={(e) => setRegEmail(normalizeEmailInput(e.target.value))}
                  autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="email" placeholder="email@example.com"
                  className="w-full pl-12 pr-4 py-3 bg-gray-50 rounded-xl border border-gray-100 outline-none focus:border-haven-navy text-sm" />
              </div>
            </div>
            <div className="space-y-2">
              <label htmlFor="registration-phone" className="block text-[11px] font-bold text-haven-stone ml-1">Numéro de téléphone</label>
              <div className="relative">
                <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300" size={18} aria-hidden="true" />
                <input id="registration-phone" type="tel" required value={regPhone} onChange={(e) => setRegPhone(e.target.value)}
                  autoComplete="tel" placeholder="+33 6..."
                  className="w-full pl-12 pr-4 py-3 bg-gray-50 rounded-xl border border-gray-100 outline-none focus:border-haven-navy text-sm" />
              </div>
            </div>
            <div className="space-y-2">
              <label htmlFor="registration-password" className="block text-[11px] font-bold text-haven-stone ml-1">Définir un mot de passe</label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300" size={18} />
                <input 
                  id="registration-password" type="password" autoComplete="new-password" required minLength={8} pattern="(?=.*[A-Z])(?=.*[0-9]).{8,}" title="Au moins 8 caractères, une majuscule et un chiffre" value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  aria-describedby="registration-password-rules"
                  className="w-full pl-12 pr-4 py-3 bg-gray-50 rounded-xl border border-gray-100 outline-none focus:border-haven-navy text-sm"
                />
              </div>
              <p id="registration-password-rules" className="text-xs text-haven-stone">Au moins 8 caractères, une majuscule et un chiffre.</p>
            </div>
            <div className="space-y-2">
              <label htmlFor="registration-password-confirmation" className="block text-[11px] font-bold text-haven-stone ml-1">Confirmer le mot de passe</label>
              <input id="registration-password-confirmation" type="password" autoComplete="new-password" required minLength={8}
                value={passwordConfirmation} onChange={e => setPasswordConfirmation(e.target.value)}
                className="w-full px-4 py-3 bg-gray-50 rounded-xl border border-gray-100 outline-none focus:border-haven-navy text-sm" />
            </div>
            {/* Without an invitation the code stays folded away; it opens on click (Paul, 18 December 2026). */}
            <details open={Boolean(invitationCode || readPendingCode())} className="group rounded-2xl border border-gray-100 bg-gray-50">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-haven-ink [&::-webkit-details-marker]:hidden">
                Vous avez un code de parrainage ou d’apporteur ?
                <ChevronDown size={18} className="shrink-0 text-gray-500 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="space-y-2 px-4 pb-4">
                <label htmlFor="registration-sponsor-code" className="block text-[11px] font-bold text-haven-stone ml-1">Code de parrainage ou d’apporteur (facultatif)</label>
                <input id="registration-sponsor-code" type="text" value={sponsorCode} maxLength={24} autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                  onChange={e => { const value = e.target.value.toUpperCase(); setSponsorCode(value); savePendingCode(value); }}
                  placeholder="PARRAIN-… ou APPORT-…" aria-describedby="registration-sponsor-code-help"
                  className="w-full px-4 py-3 bg-white rounded-xl border border-gray-200 outline-none focus:border-haven-navy text-sm font-mono" />
                <p id="registration-sponsor-code-help" className="text-xs text-haven-stone">Une personne vous a recommandé Haven ? Saisissez son code maintenant : il ne pourra plus être ajouté après la création du compte.</p>
              </div>
            </details>
            <div className="flex items-start gap-3 p-4 bg-gray-50 rounded-2xl border border-gray-100">
              <input 
                type="checkbox" id="marketing" checked={marketingOptIn} onChange={(e) => setMarketingOptIn(e.target.checked)}
                className="mt-1 w-5 h-5 rounded border-gray-300 text-haven-red focus:ring-haven-red"
              />
              <label htmlFor="marketing" className="text-xs text-haven-stone leading-relaxed">
                J'accepte de recevoir des communications marketing, des offres personnalisées et des actualités de la part de HAVEN.
              </label>
            </div>
            <Button type="submit" fullWidth size="lg" disabled={isLoading}>{isLoading ? <Loader2 className="animate-spin" /> : 'Créer mon compte'}</Button>
            {invitedSignup && <button type="button" onClick={() => { setError(''); setInvitedSignup(false); setStep('IDENTIFIER'); }} className="w-full min-h-11 text-center text-sm font-bold text-haven-stone hover:text-haven-ink">J’ai déjà un compte : me connecter</button>}
            {/* Information owed at collection time (GDPR art. 13). */}
            <p className="text-[11px] leading-relaxed text-haven-stone">
              Haven utilise vos informations pour créer votre compte, vérifier votre identité et gérer vos réservations et paiements. Elles ne sont jamais vendues. Vous pouvez les télécharger ou supprimer votre compte à tout moment depuis « Mon compte ». <Link to="/cookies" className="underline">Cookies et mesure d’audience</Link>{privacyPublished && <> · <Link to="/legal/politique-de-confidentialite" className="underline">Politique de confidentialité</Link></>}.
            </p>
          </form>
        );

      case 'PHONE_VERIFY':
        return (
          <form onSubmit={handlePhoneVerification} className="space-y-6">
            <div className="text-center space-y-2">
              <div className="w-16 h-16 bg-green-50 rounded-2xl flex items-center justify-center text-green-600 mx-auto"><Phone size={30} /></div>
              <h3 className="text-xl font-heading font-normal text-haven-ink">Connexion par SMS</h3>
              <p className="text-sm text-haven-stone">Saisissez le code envoyé par SMS au <strong>{identifier.includes('@') ? normalizePhone(regPhone) : identifier}</strong>.</p>
            </div>
            <input
              type="text" inputMode="numeric" autoComplete="one-time-code" required
              value={phoneVerificationCode} onChange={(e) => setPhoneVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Code à 6 chiffres" maxLength={6}
              className="w-full px-4 py-4 bg-gray-50 rounded-2xl border border-gray-100 outline-none focus:border-haven-navy text-center text-2xl tracking-[0.5em] font-bold"
            />
            <Button type="submit" fullWidth size="lg" disabled={isLoading || phoneVerificationCode.length < 6}>
              {isLoading ? <Loader2 className="animate-spin" /> : 'Confirmer mon numéro'}
            </Button>
            <button type="button" disabled={isLoading} onClick={() => { void startPhoneVerification().catch((err: unknown) => setError(userFacingErrorMessage(err))); }} className="w-full text-center text-sm font-bold text-haven-red disabled:opacity-50">
              Renvoyer un code SMS
            </button>
          </form>
        );

      case 'FORGOT_PASSWORD':
        return (
          <div className="space-y-6">
            <div className="text-center space-y-4">
              <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center text-haven-ink mx-auto">
                <Lock size={32} />
              </div>
              <h3 className="text-xl font-heading font-normal text-haven-ink">Mot de passe oublié ?</h3>
              <p className="text-haven-stone text-sm">Saisissez votre e-mail ci-dessous pour recevoir un lien de réinitialisation.</p>
            </div>

            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-haven-stone ml-1">E-mail</label>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300" size={18} />
                  <input 
                    type="email" 
                    required 
                    value={identifier} 
                    onChange={(e) => setIdentifier(normalizeEmailInput(e.target.value))}
                    autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="email"
                    placeholder="votre@email.com"
                    className="w-full pl-12 pr-4 py-4 bg-gray-50 rounded-2xl border border-gray-100 outline-none focus:border-haven-navy transition-all"
                  />
                </div>
              </div>
              <Button type="submit" fullWidth size="lg" disabled={isLoading}>
                {isLoading ? <Loader2 className="animate-spin" /> : "Envoyer le lien"}
              </Button>
              <button 
                type="button" 
                onClick={() => setStep('LOGIN')} 
                className="w-full text-center text-sm font-bold text-haven-stone hover:text-haven-ink"
              >
                Retour à la connexion
              </button>
            </form>
          </div>
        );

      case 'FORGOT_PASSWORD_SUCCESS':
        return (
          <div className="space-y-8 py-4">
            <div className="text-center space-y-4">
              <div className="w-20 h-20 bg-green-50 rounded-[2rem] flex items-center justify-center text-green-600 mx-auto">
                <CheckCircle size={40} />
              </div>
              <h3 className="text-2xl font-heading font-normal text-haven-ink">Email envoyé !</h3>
              <p className="text-haven-stone">Si un compte correspond à <strong>{identifier}</strong>, vous recevrez un lien de réinitialisation. Veuillez vérifier votre boîte de réception et vos courriers indésirables.</p>
            </div>
            <Button 
              fullWidth 
              size="lg" 
              onClick={() => setStep('LOGIN')}
              className="py-4"
            >
              Retour à la connexion
            </Button>
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-white">
      {/* Below the form on mobile, beside it on desktop. */}
      <aside className="order-2 lg:order-1 flex w-full lg:w-1/2 relative overflow-hidden flex-col justify-end p-6 sm:p-10 xl:p-16 text-white bg-haven-navy min-h-[320px] sm:min-h-[380px] lg:min-h-screen">
        <HavenPhotoBackground imageClassName="object-[35%_center]" />
        <div className="relative z-10 max-w-md lg:pb-8">
          <h1 className="font-heading font-normal text-2xl sm:text-3xl lg:text-4xl xl:text-5xl leading-tight tracking-tight">Bienvenue chez Haven.</h1>
          <p className="mt-4 text-base xl:text-lg leading-relaxed text-white/85">{initialRole === UserRole.OWNER ? 'Proposez vos chambres aux dates qui vous conviennent.' : 'Réservez votre chambre en toute simplicité.'}</p>
        </div>
      </aside>

      {/* Right side: Auth Flow */}
      <div className="order-1 lg:order-2 w-full lg:w-1/2 flex flex-col items-center justify-center px-4 py-8 sm:p-8 bg-haven-cream relative overflow-y-auto">
        <div className="w-full max-w-md animate-fade-in-up pb-4 sm:pb-8 lg:py-12 lg:-translate-y-48">
          <div id="registration-recaptcha" aria-hidden="true" />
          <div className="bg-white rounded-3xl shadow-premium border border-gray-100 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-center relative">
              <button 
                type="button" aria-label="Retour à l’accueil"
                onClick={() => navigate('/')} 
                className="absolute left-3 flex h-11 w-11 items-center justify-center text-gray-500 hover:text-black transition-colors"
              >
                <ArrowLeft size={20} />
              </button>
              <h2 className="text-base font-bold text-haven-ink">
                {step === 'PROFILE' ? 'Inscription' : initialRole === UserRole.OWNER ? 'Connectez-vous pour préparer votre annonce' : 'Connexion ou inscription'}
              </h2>
            </div>

            <div className="p-6">
              {error && (
                <div className="mb-6 p-4 bg-red-50 border border-red-100 rounded-xl flex items-start gap-3 text-red-700 text-sm animate-shake">
                  <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* A tenant already signed in: switch to owner mode (allowed for every member), or stay a tenant. */}
              {offerOwnerSwitch && (
                <div className="mb-6 p-5 bg-haven-sand border border-gray-200 rounded-2xl animate-fade-in" role="region" aria-labelledby="owner-switch-title">
                  <p id="owner-switch-title" className="text-base font-bold text-haven-ink mb-1">Vous êtes connecté en mode locataire</p>
                  <p className="text-sm text-gray-700 leading-relaxed mb-4">Pour préparer votre annonce, passez en mode propriétaire. Vous gardez le même compte et pourrez revenir au mode locataire à tout moment.</p>
                  {switchError && <p role="alert" className="mb-3 text-sm font-semibold text-red-700">{switchError}</p>}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button type="button" onClick={() => void switchToOwner()} className="min-h-11 rounded-xl bg-haven-red px-4 text-sm font-bold text-white hover:bg-haven-red/90">Passer en mode propriétaire</button>
                    <button type="button" onClick={() => navigate('/dashboard', { replace: true })} className="min-h-11 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-haven-ink hover:bg-gray-50">Rester en mode locataire</button>
                  </div>
                </div>
              )}

              {!offerOwnerSwitch && renderStep()}

              {step === 'IDENTIFIER' && !offerOwnerSwitch && (
                <>
                  <div className="relative py-6">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-gray-200"></div>
                    </div>
                    <div className="relative flex justify-center text-[12px]">
                      <span className="bg-white px-4 text-gray-500">ou</span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={handleGoogleLogin}
                      disabled={isLoading}
                      aria-busy={isGoogleSigningIn}
                      className="w-full flex items-center justify-between px-4 py-3 bg-white border border-gray-900 rounded-xl font-bold text-haven-ink hover:bg-gray-50 transition-all"
                    >
                      <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-5 h-5" />
                      <span className="flex flex-grow items-center justify-center gap-2 text-center text-sm">{isGoogleSigningIn && <Loader2 size={18} className="animate-spin" />}{isGoogleSigningIn ? 'Connexion Google en cours…' : 'Continuer avec Google'}</span>
                      <div className="w-5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-5px); }
          75% { transform: translateX(5px); }
        }
        .animate-shake {
          animation: shake 0.3s ease-in-out;
        }
      `}</style>
    </div>
  );
};

/** What the invitation gives, shown at the top of the sign-up form (amounts in force, read from the server). */
function InvitationBanner({ code }: { code: string }) {
  const [text, setText] = useState('');
  useEffect(() => {
    let active = true;
    void fetch('/api/sponsorship/terms').then(response => response.ok ? response.json() : null).then(terms => {
      if (!active || !terms) return;
      const reward = terms.tenant as { kind: 'PERCENT' | 'AMOUNT'; value: number };
      const value = reward.kind === 'PERCENT' ? `${reward.value} % des frais Haven` : `${(reward.value / 100).toLocaleString('fr-FR')} € sur les frais Haven`;
      setText(code.startsWith('PARRAIN-') ? `Votre avantage : ${value} sur une prochaine réservation.` : 'Vous avez été recommandé par un membre Haven.');
    }).catch(() => undefined);
    return () => { active = false; };
  }, [code]);
  return <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-900" role="status">
    <p className="font-bold">Code {code} appliqué</p>
    {text && <p className="mt-1">{text}</p>}
  </div>;
}
