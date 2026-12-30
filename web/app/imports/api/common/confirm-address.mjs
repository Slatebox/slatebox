// Confirming an address: the words and limits both sides share (no Meteor import).
// The rules: server/confirm-address/core.mjs. The page: imports/ui/pages/ConfirmAddress.jsx.

export const KINDS = Object.freeze(['verify', 'link'])

export const CONFIRM_METHODS = Object.freeze({
  look: 'confirmAddress.look',
  confirm: 'confirmAddress.confirm',
  passkeyOptions: 'confirmAddress.passkeyOptions',
  startProvider: 'confirmAddress.startProvider',
  setPassword: 'confirmAddress.setPassword',
  resendChange: 'confirmAddress.resendChange',
  cancelChange: 'confirmAddress.cancelChange',
  closeNotice: 'confirmAddress.closeNotice',
})
export const REVIEW_METHODS = Object.freeze({
  list: 'accountReview.list',
  decide: 'accountReview.decide',
  keepAll: 'accountReview.keepAll',
})

// Tries of a proof: per link and per account, whichever browser they come from.
export const PASSWORD_TRIES = Object.freeze({
  link: Object.freeze([{ count: 10, seconds: 15 * 60 }]),
  account: Object.freeze([{ count: 20, seconds: 60 * 60 }]),
})
export const PASSWORD_MIN = 8

/** The longest address mail can be sent to (RFC 5321). */
export const ADDRESS_MOST = 254
const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** Whether this is an address an account can be made for, or change to. An account that has another kind already keeps it. */
export const isAddress = (value) => typeof value === 'string' && value.length <= ADDRESS_MOST && ADDRESS.test(value)

// A change of address that nobody confirms ends by itself after this many days; sending its email again starts them again.
export const CHANGE_DAYS = 3
/** The change of address that is waiting, or null when there is none or its time is over. */
export const waitingChange = (user, now = Date.now()) => (user?.pendingEmail?.address && new Date(user.pendingEmail.endsAt).getTime() > now ? user.pendingEmail : null)

export const CONFIRM_REFUSALS = Object.freeze({
  gone: 'This link does not work any more. Ask for a new one.',
  done: 'This address is already confirmed. Sign in to open your account.',
  prove: 'Show that this account is yours first.',
  clearing: 'This account is being set up again for its address. Open the newest link in your email to finish.',
  'confirm-first': 'Confirm this address first. Reload this page to do that.',
  'wrong-password': 'That did not work. Check your password and try again.',
  'not-proven': 'That sign-in does not open this account. Try another way.',
  'too-many': 'Too many tries. Wait a few minutes, then try again.',
  taken: 'Another account uses that address. Choose a different one.',
  'change-ended': 'That change was not confirmed in time, so your address stays as it was. Ask for it again.',
  'email-invalid': 'Enter a valid email address.',
  'merge-failed': 'We could not move Slatebox Pro just now. Open the link again in a minute.',
  'weak-password': `Choose a password of at least ${PASSWORD_MIN} characters.`,
  'not-now': 'Set or change your password from your profile.',
  'second-address': 'This address is on an account with another address, and is not confirmed there. On the sign-in page, ask for an emailed link to this address and open it.',
  // where only the company's sign-on works, no emailed link opens: its administrator settles it (Admin tools › Users)
  'second-address-admin': 'This address is on an account with another address, and is not confirmed there. Ask your company\'s Slatebox administrator to take it off that account, then sign in again.',
  'admin-owner': 'Only the team owner can change their own address.',
  'admin-confirmed': 'This person confirmed their own address, so only they can change it.',
  held: 'This waits until you have looked at what is on your account.',
})
