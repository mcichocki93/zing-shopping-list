// redirectSignIn.ts — na platformach natywnych nie ma czego dokańczać.
//
// Wariant webowy (redirectSignIn.web.ts) odbiera wynik logowania przez
// przekierowanie po powrocie do aplikacji. Natywnie logowanie Google idzie
// przez moduł Google i kończy się w miejscu wywołania.

export async function completePendingRedirect(): Promise<void> {
  /* no-op */
}
