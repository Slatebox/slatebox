// A first sign-in that finds the address or the identity taken when it writes the new account: another sign-in of the same
// person made the account a moment earlier. The sign-in runs once more from the start, with every rule asked again, and now
// it finds the account. Plain Node, no Meteor (sso/index.js and social-signin/meteor.js use it).
import { isDuplicate } from '../lti/first-account.mjs'

// What Accounts says when an insert met the unique index on addresses or names; any other field stays the database's error.
const TAKEN = /^(Email|Username) already exists\.$/

export const accountTaken = (error) => isDuplicate(error) || (error?.error === 403 && TAKEN.test(error.reason))

/** signIn(): the whole sign-in. A second refusal is the answer. */
export async function onceMoreIfTaken(signIn) {
  try {
    return await signIn()
  } catch (error) {
    if (!accountTaken(error)) throw error
    return signIn()
  }
}
