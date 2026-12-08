// googleSignIn.web.ts — logowanie Google w przeglądarce.
//
// @react-native-google-signin to moduł natywny i w przeglądarce nie istnieje,
// więc przycisk Google nie działał na webie w ogóle. Tutaj robi to SDK Firebase
// przez okno popup — ta sama tożsamość, ten sam użytkownik w Firebase Auth,
// więc konto założone na Androidzie i na webie to jedno konto.
//
// WYMAGA: domena musi być dodana w Firebase Console → Authentication →
// Settings → Authorized domains. Bez tego popup zamyka się z auth/unauthorized-
// domain, nawet gdy wszystko inne jest poprawne.

import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  browserPopupRedirectResolver,
  type User as FirebaseUser,
} from 'firebase/auth';
import i18n from '../../i18n';
import { auth } from './config';

/**
 * Czy aplikacja działa jako zainstalowana PWA (tryb standalone).
 *
 * To rozróżnienie decyduje o metodzie logowania. W PWA na iOS popup NIE DZIAŁA:
 * okno otwiera się w osobnej aplikacji Safari, więc nie ma relacji
 * window.opener i uzgodnienie przez postMessage, na którym stoi Firebase, nigdy
 * się nie kończy. Objaw: widać wybór konta, a aplikacja zostaje na białym
 * ekranie w nieskończoność.
 *
 * `navigator.standalone` to wariant iOS-owy, `display-mode: standalone`
 * standardowy.
 */
function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const displayMode = window.matchMedia?.('(display-mode: standalone)')?.matches === true;
  return iosStandalone || displayMode;
}

export async function googleSignIn(): Promise<FirebaseUser> {
  const provider = new GoogleAuthProvider();
  // Bez tego przeglądarka z jedną sesją Google loguje od razu, co myli przy
  // kilku kontach — a listy zakupów bywają współdzielone rodzinnie.
  provider.setCustomParameters({ prompt: 'select_account' });

  // Resolver MUSI być podany jawnie w obu ścieżkach. config.ts tworzy instancję
  // przez initializeAuth (żeby ustawić persistence per platforma), a
  // initializeAuth — w odróżnieniu od getAuth() — nie dołącza obsługi popupów
  // ani przekierowań. Bez trzeciego argumentu leci auth/argument-error, co nie
  // mówi nic o prawdziwej przyczynie.
  if (isStandalonePWA()) {
    // Przekierowanie opuszcza stronę i nigdy nie wraca do tego miejsca —
    // sygnatura signInWithRedirect to Promise<never>. Zalogowanego użytkownika
    // odbiera po powrocie completePendingRedirect() przy starcie aplikacji,
    // a onAuthChanged i tak utworzy profil, jeśli go jeszcze nie ma.
    return signInWithRedirect(auth, provider, browserPopupRedirectResolver);
  }

  try {
    const result = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
    return result.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? '';

    // useAuth wycisza błędy zawierające "cancel" — zamknięcie popupu przez
    // użytkownika nie jest awarią i nie powinno wyświetlać komunikatu.
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Google sign-in cancelled');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(i18n.t('errors.googlePopupBlocked'));
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(i18n.t('errors.googleUnauthorizedDomain'));
    }
    throw err;
  }
}

/**
 * Na webie nie ma osobnej sesji Google do posprzątania — signInWithPopup nie
 * zostawia nic poza sesją Firebase, którą firebaseSignOut i tak kończy.
 */
export async function googleSignOut(): Promise<void> {
  /* no-op */
}
