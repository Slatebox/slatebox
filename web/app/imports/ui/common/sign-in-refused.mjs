// What the sign-in page says when the server refused a password. Pure (scripts/sign-in-refused.test.mjs).
// The server says that an account is turned off only once its password was right (server/scim/deprovision.mjs
// disabledLoginRefusal); every other refusal reads the same.
const NO_MATCH = 'That email and password don’t match. Try again, or reset your password.'

export const signInRefusedWords = (error) => (error?.details === 'account-off' && error.reason) || NO_MATCH
