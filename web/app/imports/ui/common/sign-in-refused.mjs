// What the sign-in page says when the server refused a password. Pure (scripts/sign-in-refused.test.mjs).
// The server says that an account is turned off only once its password was right (server/scim/deprovision.mjs
// disabledLoginRefusal); every other refusal reads the same.
const NO_MATCH = 'That email and password don’t match. Try again, or reset your password.'

export const signInRefusedWords = (error) => (error?.details === 'account-off' && error.reason) || NO_MATCH

/** Why a sign-in link that was asked for is not on its way: a company's people sign in with it (the server's words), too many asked for, or the mail could not be sent. */
export const signInLinkRefusedWords = (error) => {
  if (error?.error === 403 && error.reason) return error.reason
  if (error?.error === 'too-many-requests') return 'That was a lot of tries. Wait a minute, then ask for the link again.'
  return 'The sign-in link could not be sent just now. Sign in another way, or try again in a minute.'
}
