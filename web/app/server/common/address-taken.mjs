// An address another account already has. Every address is in one account only (Meteor's unique index on
// emails.address), so the database refuses the write, and the person read "Internal server error". Pure
// (scripts/address-taken.test.mjs).

/** The code and the words the passkey sign-up answers with too (passkeys/core.mjs). */
export const ADDRESS_TAKEN = 'email-taken'
export const ADDRESS_TAKEN_REASON = 'There is already an account with that email. Sign in to it instead.'

/** Whether a write was refused because another account has the address; any other refusal is not this one. */
export function addressTaken(error) {
  if (error?.code !== 11000) return false
  if (error.keyPattern) return Object.hasOwn(error.keyPattern, 'emails.address')
  return /emails\.address/.test(String(error.message || error.errmsg || ''))
}
