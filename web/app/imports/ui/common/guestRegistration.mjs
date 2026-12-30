import { isAddress } from '../../api/common/confirm-address.mjs'

export const REGISTRATION_MODES = Object.freeze({
  signedOut: 'signed-out',
  loading: 'loading',
  anonymous: 'anonymous',
  identified: 'identified',
})

const field = (value = '', valid = null) => ({ value, valid })

export function getRegistrationMode(user) {
  if (!user) return REGISTRATION_MODES.signedOut
  if (typeof user.isAnonymous !== 'boolean') {
    return REGISTRATION_MODES.loading
  }
  return user.isAnonymous
    ? REGISTRATION_MODES.anonymous
    : REGISTRATION_MODES.identified
}

/**
 * The mode the form is drawn in. The account turns member on the page before the save's answer comes back (the answer
 * waits for the confirmation email to be sent), and the form closes on that answer (afterGuestSave). In between, the
 * guest's form stays as it is: it turned into a full-screen "Verify your email" that closed by itself under the
 * person's pointer (2026-12-18).
 *   claiming: this form has sent the guest's save and it has not failed
 */
export function shownRegistrationMode(user, { claiming = false } = {}) {
  return claiming && user ? REGISTRATION_MODES.anonymous : getRegistrationMode(user)
}

/**
 * The save's answer, or STILL_WAITING once the account has been a member on this page for `limit` without one: the server
 * saves the account first and answers when the confirmation email is sent, which a slow mail server holds for minutes, and
 * an answer lost with the connection may never come. The work is saved either way, so nobody waits on the form for it.
 * A save that has not gone through (still a guest) is waited for.
 *   answer: the save's promise; isMember: () => whether this page's account is a member now
 */
export const STILL_WAITING = Object.freeze({ verificationEmailSent: false, stillWaiting: true })
export async function answerOrSaved(answer, { isMember, limit = 8000, every = 250 }) {
  let timer = null
  const waited = new Promise((resolve) => {
    let since = null
    timer = setInterval(() => {
      if (!isMember()) since = null
      else if (since === null) since = Date.now()
      else if (Date.now() - since >= limit) resolve(STILL_WAITING)
    }, every)
  })
  try {
    return await Promise.race([answer, waited])
  } finally {
    clearInterval(timer)
  }
}

export function isValidEmail(value) {
  return isAddress(value.trim())
}

/**
 * Whether the "Account already exists" check on a guest's email still has a question to ask. It runs a
 * moment after typing stops, so it can land after the guest saved: by then the account is no longer a
 * guest and the address is their own. Asked before the check and again when its answer comes back.
 *   user: Meteor.user() now; email: the address typed; submitted: the form was sent since the typing.
 */
export function emailCheckDue({ user, email, submitted = false }) {
  if (submitted || user?.isAnonymous !== true) return false
  const address = typeof email === 'string' ? email.trim().toLowerCase() : ''
  if (!isValidEmail(address)) return false
  return !(user.emails || []).some(entry => typeof entry?.address === 'string' && entry.address.trim().toLowerCase() === address)
}

// A guest account is made with a stand-in address on a reserved domain (server/common/accounts.js
// createGuestAccount). It is never a person's address and is never shown as one.
export const GUEST_PLACEHOLDER_DOMAIN = 'anonymous.slatebox.invalid'

export function isGuestPlaceholderEmail(address) {
  if (typeof address !== 'string') return false
  return address.trim().toLowerCase().endsWith(`@${GUEST_PLACEHOLDER_DOMAIN}`)
}

/**
 * The address the "Verify your email" step names and fills in, for an account that is no longer a guest.
 * The account's own address, unless the page still holds the guest's stand-in: the server saves the guest
 * flag and the address in one write, but they reach the page through two publications (the guest flag
 * with the session, server/publications.js sessionAccountFlag; the address with Meteor's own account
 * fields), so for a moment the page can hold a member with the guest's address (growth tick 53). Then
 * the address the person just saved with (claimed) is the one, and otherwise nothing.
 *   user: Meteor.user(); claimed: the address sent with the save, if this page sent one.
 */
export function verificationAddress(user, { claimed = '' } = {}) {
  const own = typeof user?.emails?.[0]?.address === 'string' ? user.emails[0].address.trim() : ''
  if (own && !isGuestPlaceholderEmail(own)) return own
  const typed = typeof claimed === 'string' ? claimed.trim() : ''
  return typed && !isGuestPlaceholderEmail(typed) ? typed : ''
}

/**
 * The verification form's email field when the address above changes (the account's address arriving
 * after the guest flag, or a new address saved): it follows the address unless the person has typed
 * another one into it. current: the field ({ value, valid }); address: the address now; previous: the
 * address the field was last filled with.
 */
export function syncVerificationEmail(current, { address, previous = '' }) {
  const value = typeof current?.value === 'string' ? current.value.trim() : ''
  const untouched = value === '' || isGuestPlaceholderEmail(value) || value === (previous || '').trim()
  if (!untouched || !address || value === address) return current
  return field(address, isValidEmail(address))
}

/**
 * How the account form is drawn. A guest saving or signing up fills in a form, so it takes the whole
 * screen. A member verifying their email has just saved what they made: on a phone the step is a
 * compact sheet at the foot of the screen that leaves the slate in view and closes with its X, and from
 * a tablet up it stays the full form (growth tick 53).
 *   guest: the account is a guest's (or not known yet); phone: usePhoneView() (common/phoneView.mjs).
 */
export function registrationLayout({ guest, phone }) {
  return !guest && phone ? 'sheet' : 'full'
}

export function buildRegistrationForm(user, mode, { claimed = '' } = {}) {
  const canUseAccountDetails = mode === REGISTRATION_MODES.identified
  const email = canUseAccountDetails ? verificationAddress(user, { claimed }) : ''
  return {
    firstName: field(
      canUseAccountDetails ? user?.profile?.firstName || '' : ''
    ),
    lastName: field(canUseAccountDetails ? user?.profile?.lastName || '' : ''),
    email: field(email, canUseAccountDetails ? isValidEmail(email) : null),
    password: field(),
  }
}

// A guest saves with an email and a password, or with an email and a passkey (no password field).
export function isClaimFormComplete(form, { passkey = false } = {}) {
  return form.email.valid === true && (passkey || form.password.valid === true)
}

export function markClaimFieldsInvalid(form, { passkey = false } = {}) {
  return {
    ...form,
    email: {
      ...form.email,
      valid: form.email.valid === true,
    },
    password: passkey ? form.password : {
      ...form.password,
      valid: form.password.valid === true,
    },
  }
}

/**
 * What happens right after a guest saves their work (Save my Slatebox, Create account). The HN walk on PROD (2026-12-06)
 * found a full-screen "Verify your email" page replacing the canvas, though the form had just promised "Your slate
 * remains available while you verify" (and on a phone a verify sheet stacked under the toast). Now the form always
 * closes and the person stays on their slate: one toast says where the link went, with Resend beside it. Confirming
 * the email never blocks the canvas. Pure, so the words are tested without a browser.
 *   sent      users.identify's answer: true when the verification email went out (anything else: no mail here)
 *   email     the address saved with
 *   saved     what opened the form says was saved (registrationDetails.savedNote), else "Your work is saved."
 *   passkey   saved with a passkey (the no-mail words say how to sign in)
 * → { close: true, text, resend: boolean }
 */
export const AFTER_SAVE_WORDS = Object.freeze({
  saved: 'Your work is saved.',
  resend: 'Resend',
  resent: (address) => `Sent again. Check ${address || 'your inbox'} for the link.`,
})

export function afterGuestSave({ sent, email = '', saved = '', passkey = false } = {}) {
  const what = saved || AFTER_SAVE_WORDS.saved
  const address = String(email || '').trim()
  if (sent === true) {
    return { close: true, text: `${what} Check ${address} to confirm your email. Keep working while you wait.`, resend: true }
  }
  return { close: true, text: `${what} You can sign in with ${passkey ? 'your passkey' : 'your email and password'}.`, resend: false }
}

/**
 * Where the after-save toast sits on the page the person lands on. A course being played (/library/<slug>/play) keeps
 * its title and course bar along the top, so the toast goes to the bottom left there, over no control (Back and Next
 * are bottom right; on a phone it sits above them). The 60-second "Your account is ready" toast covered the course
 * title at 1440 (TEST course walk, 2026-12-06). Anywhere else: null (the usual top center).
 */
export function afterSavePlace(path = '') {
  const at = String(path || '').split(/[?#]/)[0]
  return /^\/library\/[^/]+\/play\/?$/.test(at) ? 'course' : null
}

/**
 * A save whose account was made but whose confirmation email could not be sent (users.identify, passkeys: Meteor.Error
 * 'verification-delivery'): the account is saved, so the save goes on as saved (the form closes, a page that sent the
 * person to make an account gets them back), and the toast says the email failed. Before 2026-12-17 it ended as a
 * failed save: someone who made an account from an agent's consent page stayed on My slates with the connection
 * waiting. → { verificationEmailSent: false, deliveryFailed: true, text } for that error, else null.
 */
export function savedWithoutEmail(error) {
  if (error?.error !== 'verification-delivery') return null
  return { verificationEmailSent: false, deliveryFailed: true, text: String(error.reason || 'Your account is saved. Email delivery failed.') }
}
