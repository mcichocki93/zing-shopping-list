// redirectSignIn.web.ts — odbiera wynik logowania przez przekierowanie.
//
// DLACZEGO TO MUSI ISTNIEĆ: zwykle SDK Firebase przetwarza powrót z
// przekierowania sam, przy inicjalizacji. Ale robi to tylko wtedy, gdy
// instancja Auth ma podłączony popupRedirectResolver. Nasza nie ma — config.ts
// używa initializeAuth, żeby ustawić persistence osobno dla weba i dla
// natywnego, a initializeAuth takiego resolvera nie dokłada. Trzeba więc
// wywołać getRedirectResult jawnie, z resolverem, inaczej powrót z logowania
// Google w PWA nigdy nie zostanie przetworzony.
//
// Samo zalogowanie i tak podniesie onAuthStateChanged (a onAuthChanged utworzy
// profil, jeśli go brak). To wywołanie jest po to, by (a) wymusić przetworzenie
// powrotu i (b) nie zgubić po cichu błędu, gdyby logowanie się nie udało.

import { getRedirectResult, browserPopupRedirectResolver } from 'firebase/auth';
import { auth } from './config';

export async function completePendingRedirect(): Promise<void> {
  try {
    await getRedirectResult(auth, browserPopupRedirectResolver);
  } catch (err) {
    // Nie ma tu sensownej ścieżki do interfejsu — w tym momencie użytkownik
    // widzi dopiero startującą aplikację. Zostaje log; jeśli logowanie padło,
    // zostanie na ekranie logowania i może spróbować ponownie.
    console.error('[auth] powrót z logowania przez przekierowanie nie udał się:', err);
  }
}
