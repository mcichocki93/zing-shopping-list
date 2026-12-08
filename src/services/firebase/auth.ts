import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  updateProfile,
  signInWithCredential,
  OAuthProvider,
  type User as FirebaseUser,
  type Unsubscribe,
} from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import i18n from '../../i18n';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp, onSnapshot } from 'firebase/firestore';
import { googleSignIn, googleSignOut } from './googleSignIn';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Platform } from 'react-native';
import { auth, db, functions } from './config';
import { sanitizeString } from './validation';
import { COLLECTIONS } from '../../constants';
import type { User, CustomCategory } from '../../types/user';

async function fetchUserProfile(uid: string): Promise<User | null> {
  const snapshot = await getDoc(doc(db, COLLECTIONS.USERS, uid));
  if (!snapshot.exists()) return null;
  return { id: snapshot.id, ...snapshot.data() } as User;
}

/**
 * Real-time subscription to the user profile document. Keeps client-side state
 * (e.g. isPremium after a purchase, or revoked premium from the scheduler) in
 * sync without an app restart. Fires only when the document exists.
 */
export function subscribeToUserProfile(
  uid: string,
  callback: (user: User) => void,
): Unsubscribe {
  return onSnapshot(doc(db, COLLECTIONS.USERS, uid), (snapshot) => {
    if (snapshot.exists()) {
      callback({ id: snapshot.id, ...snapshot.data() } as User);
    }
  });
}

async function createUserProfile(firebaseUser: FirebaseUser, displayName: string): Promise<User> {
  const now = new Date();
  const profile: Omit<User, 'id'> = {
    email: firebaseUser.email ?? '',
    displayName,
    sharedListIds: [],
    createdAt: now,
    lastActiveAt: now,
    isPremium: false,
    aiUsageThisMonth: 0,
    aiUsageResetDate: new Date(0), // epoch = immediately available
  };
  await setDoc(doc(db, COLLECTIONS.USERS, firebaseUser.uid), {
    ...profile,
    createdAt: serverTimestamp(),
    lastActiveAt: serverTimestamp(),
  });
  return { id: firebaseUser.uid, ...profile };
}

async function getOrCreateProfile(firebaseUser: FirebaseUser, fallbackName: string): Promise<User> {
  const profile = await fetchUserProfile(firebaseUser.uid);
  if (profile) return profile;
  return createUserProfile(firebaseUser, fallbackName || i18n.t('common.defaultUser'));
}

export async function signUp(
  email: string,
  password: string,
  displayName: string,
): Promise<User> {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(credential.user, { displayName });
  return createUserProfile(credential.user, displayName);
}

export async function signIn(
  email: string,
  password: string,
): Promise<User> {
  const credential = await signInWithEmailAndPassword(auth, email, password);
  const profile = await fetchUserProfile(credential.user.uid);
  if (!profile) {
    return createUserProfile(credential.user, credential.user.displayName ?? '');
  }
  return profile;
}

export async function signInWithGoogle(): Promise<User> {
  // googleSignIn ma wariant .web.ts — natywnie idzie przez moduł Google,
  // w przeglądarce przez signInWithPopup. Tutaj to bez różnicy.
  const firebaseUser = await googleSignIn();
  return getOrCreateProfile(firebaseUser, firebaseUser.displayName ?? '');
}

export async function signInWithApple(): Promise<User> {
  if (Platform.OS !== 'ios') throw new Error(i18n.t('errors.appleIosOnly'));
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
  });
  if (!credential.identityToken) throw new Error('Brak tokenu Apple');
  const provider = new OAuthProvider('apple.com');
  const oauthCredential = provider.credential({ idToken: credential.identityToken });
  const result = await signInWithCredential(auth, oauthCredential);
  const rawName = credential.fullName
    ? `${credential.fullName.givenName ?? ''} ${credential.fullName.familyName ?? ''}`.trim()
    : result.user.displayName ?? '';
  const displayName = sanitizeString(rawName, 100);
  return getOrCreateProfile(result.user, displayName);
}

export async function signOut(): Promise<void> {
  await firebaseSignOut(auth);
  // Sesja Google żyje osobno od sesji Firebase — wariant webowy to no-op.
  await googleSignOut();
}

export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email);
}

export async function saveCustomCategories(uid: string, categories: CustomCategory[]): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.USERS, uid), { customCategories: categories });
}

export async function saveListOrder(uid: string, listOrder: string[]): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.USERS, uid), { listOrder });
}

export async function deleteAccount(): Promise<void> {
  const fn = httpsCallable(functions, 'deleteUserAccount');
  await fn({});
}

export function onAuthChanged(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, async (firebaseUser) => {
    if (!firebaseUser) {
      callback(null);
      return;
    }
    try {
      // Celowo getOrCreateProfile, nie fetchUserProfile. Przy PIERWSZYM
      // logowaniu — a przez Google/Apple zawsze, bo nie ma tam kroku
      // rejestracji — stan Firebase Auth zmienia się ZANIM powstanie dokument
      // w Firestore. fetchUserProfile zwracał wtedy null, co useAuth
      // interpretował jako isAuthenticated: false, czyli "niezalogowany" dla
      // w pełni zalogowanego użytkownika. Apka przeskakiwała na ekran
      // logowania w środku procesu.
      //
      // Tworzenie profilu tutaj domyka też przypadek konta, któremu dokument
      // zniknął, oraz sytuację, gdy createUserProfile padło po drodze.
      const profile = await getOrCreateProfile(firebaseUser, firebaseUser.displayName ?? '');
      callback(profile);
    } catch (err) {
      console.error('[auth] nie udało się pobrać ani utworzyć profilu:', err);
      callback(null);
    }
  });
}
