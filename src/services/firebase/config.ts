import { Platform } from 'react-native';
import { initializeApp, getApp, getApps } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  // @ts-ignore — exists in the RN bundle resolved by Metro, not in browser TS types
  getReactNativePersistence,
  browserLocalPersistence,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import ReactNativeAsyncStorage from '@react-native-async-storage/async-storage';
import { firebaseConfig } from '../../config/env';
import type { FirebaseServices } from '../../types/firebase';

/**
 * Na webie podmieniamy authDomain na własny host aplikacji.
 *
 * Powód: logowanie przez przekierowanie (jedyne, które działa w PWA
 * zainstalowanej na iOS) wymaga, by handler Firebase był na TYM SAMYM originie
 * co aplikacja. Safari blokuje magazyn stron trzecich, więc handler pod
 * <projekt>.firebaseapp.com traci sesję w drodze powrotnej i użytkownik wraca
 * niezalogowany. nginx.conf przepuszcza /__/auth/ do Firebase, dzięki czemu
 * handler jest dostępny pod naszą domeną.
 *
 * Na localhost zostawiamy oryginalny authDomain — tam nie ma proxy, a zwykła
 * przeglądarka i tak radzi sobie z popupem.
 */
function resolveConfig() {
  if (Platform.OS !== 'web') return firebaseConfig;
  const host = typeof window !== 'undefined' ? window.location?.host : undefined;
  if (!host || /^(localhost|127.0.0.1|[::1])(:d+)?$/.test(host)) return firebaseConfig;
  return { ...firebaseConfig, authDomain: host };
}

function initializeFirebase(): FirebaseServices {
  const isFirstInit = getApps().length === 0;
  const app = isFirstInit ? initializeApp(resolveConfig()) : getApp();

  let auth;
  if (isFirstInit) {
    if (Platform.OS === 'web') {
      auth = initializeAuth(app, {
        persistence: browserLocalPersistence,
      });
    } else {
      auth = initializeAuth(app, {
        persistence: getReactNativePersistence(ReactNativeAsyncStorage),
      });
    }
  } else {
    auth = getAuth(app);
  }

  const db = getFirestore(app);
  const functions = getFunctions(app);

  return { app, auth, db, functions };
}

const firebase = initializeFirebase();

export const { app, auth, db, functions } = firebase;
export default firebase;
