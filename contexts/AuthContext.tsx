import React, { createContext, useContext, useState, ReactNode, useEffect, useMemo, useCallback } from 'react';
import { trackSignup } from '../services/analyticsClient';
import { User, UserRole, UserStatus } from '../types';
import { auth, db, googleProvider } from '../firebase';

// Demo data seeding, loaded on demand after a sign-in only.
const seedFirestore = () => import('../services/seedFirestore').then(module => module.seedFirestore());
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, signInWithPopup, getRedirectResult, User as FirebaseUser } from 'firebase/auth';
import { requestPasswordResetEmail } from '../services/authEmailApi';
import { doc, getDoc, setDoc, onSnapshot, runTransaction } from 'firebase/firestore';
import { createPendingMemberProfile } from '../services/memberProfile';
import { registrationPasswordError } from '../services/accountTerms';
import { createGooglePopupSignIn } from '../services/googleSignIn';
import { authenticatedFetch } from '../services/serverApi';

let legacyRedirectResult: ReturnType<typeof getRedirectResult> | undefined;

interface AuthContextType {
  currentUser: User | null;
  accountRole: UserRole | null;
  isLoading: boolean;
  login: (email: string, password?: string) => Promise<boolean>;
  register: (userData: User, password?: string) => Promise<boolean>;
  loginWithGoogle: () => Promise<boolean>;
  logout: () => void;
  authError: unknown | null;
  updateUserRole: (role: UserRole) => Promise<void>;
  refreshUser: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [accountUser, setCurrentUser] = useState<User | null>(null);
  // Display preference only: never changes the account's database permissions.
  const [modeChoice, setModeChoice] = useState<{ uid: string; role: UserRole } | null>(null);
  const currentUser = useMemo(() => {
    if (!accountUser || accountUser.role === UserRole.ADMIN) return accountUser;
    let mode: string | null = modeChoice?.uid === accountUser.id ? modeChoice.role : null;
    if (!mode) {
      try { mode = localStorage.getItem(`haven-mode:${accountUser.id}`); } catch { /* Storage is optional. */ }
    }
    return mode === UserRole.TENANT || mode === UserRole.OWNER
      ? { ...accountUser, role: mode }
      : accountUser;
  }, [accountUser, modeChoice]);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<unknown | null>(null);

  const completeSocialSignIn = useCallback(async (firebaseUser: FirebaseUser) => {
    const reference = doc(db, 'users', firebaseUser.uid);
    // Never overwrite an existing member's dossier when callbacks overlap.
    let isNewMember = false;
    const profile = await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(reference);
      if (snapshot.exists()) return snapshot.data() as User;
      const pendingProfile = createPendingMemberProfile(firebaseUser);
      transaction.set(reference, pendingProfile);
      isNewMember = true;
      return pendingProfile;
    });
    if (isNewMember) trackSignup();
    seedFirestore().catch(console.error);
    if (auth.currentUser?.uid === firebaseUser.uid) setCurrentUser(profile);
    return profile;
  }, []);

  const googlePopupSignIn = useMemo(() => createGooglePopupSignIn({
    openPopup: () => signInWithPopup(auth, googleProvider),
    completeProfile: completeSocialSignIn,
  }), [completeSocialSignIn]);

  // Vérifier la session au chargement
  useEffect(() => {
    let unsubscribeSnapshot: (() => void) | null = null;

    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (firebaseUser) {
        try {
          // Listen for real-time updates to the user document
          if (unsubscribeSnapshot) unsubscribeSnapshot();
          let received = false;
          // If the live channel has not answered within 4 s, read the profile through Haven's server
          // so the page never waits on it; the live listener takes over as soon as it connects.
          fallbackTimer = setTimeout(() => {
            if (received) return;
            authenticatedFetch('/api/me/profile')
              .then(response => response.ok ? response.json() as Promise<User> : null)
              .then(profile => {
                if (received || auth.currentUser?.uid !== firebaseUser.uid) return;
                if (profile) setCurrentUser(profile);
                setIsLoading(false);
              })
              .catch(() => undefined);
          }, 4000);

          unsubscribeSnapshot = onSnapshot(doc(db, 'users', firebaseUser.uid), (docSnapshot) => {
            received = true;
            if (docSnapshot.exists()) {
              let userData = docSnapshot.data() as User;
              
              setCurrentUser(userData);
            } else {
              setCurrentUser(null);
            }
            setIsLoading(false);
          }, (error) => {
            console.error("User snapshot error", error);
            setIsLoading(false);
          });
        } catch (e) {
          console.error("Auth init error", e);
          setCurrentUser(null);
          setIsLoading(false);
        }
      } else {
        if (unsubscribeSnapshot) {
          unsubscribeSnapshot();
          unsubscribeSnapshot = null;
        }
        setCurrentUser(null);
        setIsLoading(false);
      }
    });

    return () => {
      unsubscribeAuth();
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (unsubscribeSnapshot) unsubscribeSnapshot();
    };
  }, []);

  // Finish any redirect started before popup sign-in was introduced.
  useEffect(() => {
    let active = true;
    const finishGoogleRedirect = async () => {
      try {
        legacyRedirectResult ??= getRedirectResult(auth);
        const result = await legacyRedirectResult;
        if (active && result?.user) await completeSocialSignIn(result.user);
      } catch (error) {
        console.error('Google redirect error', error);
        if (active) setAuthError(error);
      }
    };
    void finishGoogleRedirect();
    return () => { active = false; };
  }, [completeSocialSignIn]);

  const login = async (email: string, password?: string): Promise<boolean> => {
    if (!password) return false;
    setIsLoading(true);
    console.log("Attempting login for", email);
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      console.log("Firebase auth success", userCredential.user.uid);
      seedFirestore().catch(console.error);
      // Safari (content blockers, private relay) sometimes cannot open Firestore's channel although sign-in worked:
      // read the profile through Haven's server instead of failing the whole sign-in.
      let userDoc: Awaited<ReturnType<typeof getDoc>> | null = null;
      try { userDoc = await getDoc(doc(db, 'users', userCredential.user.uid)); }
      catch (firestoreError) {
        const response = await authenticatedFetch('/api/me/profile').catch(() => null);
        if (!response?.ok) throw firestoreError;
        setCurrentUser(await response.json() as User);
        setIsLoading(false);
        return true;
      }
      console.log("User doc fetch result", userDoc.exists());
      
      let userData: User;
      
      if (userDoc.exists()) {
        userData = userDoc.data() as User;
      } else {
        // Auto-bootstrap Firestore profile if user exists in Firebase Auth but document is missing
        console.log("Firestore profile missing. Self-bootstrapping profile document.");
        userData = createPendingMemberProfile(userCredential.user, email);
        await setDoc(doc(db, 'users', userCredential.user.uid), userData);
      }
      
      setCurrentUser(userData);
      setIsLoading(false);
      return true;
    } catch (e: any) {
      // The second-factor step is a normal part of signing in, not an error.
      if (e?.code !== 'auth/multi-factor-auth-required') console.error("Login error", e);
      if (e.code === 'auth/operation-not-allowed') {
        throw new Error("La connexion par email n'est pas activée dans la console Firebase. Veuillez l'activer dans Authentication > Sign-in method.");
      }
      throw e;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (userData: User, password?: string): Promise<boolean> => {
    if (!password) return false;
    const passwordError = registrationPasswordError(password, password);
    if (passwordError) throw new Error(passwordError);
    setIsLoading(true);
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, userData.email, password);
      const newUser = { 
        ...userData, 
        id: userCredential.user.uid, 
        role: UserRole.TENANT,
        status: 'PENDING' as UserStatus,
        createdAt: new Date().toISOString()
      };
      await setDoc(doc(db, 'users', userCredential.user.uid), newUser);
      trackSignup();
      seedFirestore().catch(console.error);
      setCurrentUser(newUser);
      setIsLoading(false);
      return true;
    } catch (e: any) {
      console.error("Register error", e);
      if (e.code === 'auth/operation-not-allowed') {
        throw new Error("L'inscription par email n'est pas activée dans la console Firebase. Veuillez l'activer dans Authentication > Sign-in method.");
      }
      throw e;
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithGoogle = async (): Promise<boolean> => {
    setIsLoading(true);
    setAuthError(null);
    try {
      // Cross-domain redirects lose their result in Safari's partitioned
      // storage. Open Google's window directly from the visitor's click.
      return await googlePopupSignIn();
    } catch (error: any) {
      console.error("Google Login error", error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    await signOut(auth);
    setCurrentUser(null);
  };

  const updateUserRole = async (role: UserRole) => {
    if (!accountUser || accountUser.role === UserRole.ADMIN) return;
    if (role !== UserRole.TENANT && role !== UserRole.OWNER) return;
    setModeChoice({ uid: accountUser.id, role });
    try { localStorage.setItem(`haven-mode:${accountUser.id}`, role); } catch { /* Switching still works without storage. */ }
  };

  const refreshUser = async () => {
    if (!auth.currentUser) return;
    try {
      const userDoc = await getDoc(doc(db, 'users', auth.currentUser.uid));
      if (userDoc.exists()) {
        setCurrentUser(userDoc.data() as User);
      }
    } catch (e) {
      console.error("Error refreshing user profile", e);
    }
  };

  const resetPassword = async (email: string) => {
    setIsLoading(true);
    try {
      await requestPasswordResetEmail(email);
    } catch (e) {
      console.error("Reset password error", e);
      throw e;
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthContext.Provider value={{ 
      currentUser, 
      accountRole: accountUser?.role ?? null,
      isLoading, 
      login, 
      register,
      loginWithGoogle,
      logout,
      authError,
      updateUserRole,
      refreshUser,
      resetPassword
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
