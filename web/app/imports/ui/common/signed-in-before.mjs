// Set once a person has been signed in to an account on this browser: the next sign-in page
// greets them as returning. Storage may be missing or throw (a private window, blocked site data).
export const SIGNED_IN_BEFORE_KEY = 'slatebox.signedInBefore'

export function rememberSignedIn(storage) {
  try { storage?.setItem(SIGNED_IN_BEFORE_KEY, '1') } catch { /* nothing to remember with */ }
}

export function signedInBefore(storage) {
  try { return storage?.getItem(SIGNED_IN_BEFORE_KEY) === '1' } catch { return false }
}
