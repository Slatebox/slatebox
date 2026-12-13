// Account first (growth, 2026-12-09): a guest, or someone not signed in, who opens Get Pro, Business or a top-up sees
// the choice and our own figures with "Continue with Google" and "Sign in with a passkey" where Pay would be. Nothing
// is asked of the processor until they have an account: the payment session is made once they are signed in (the
// launch-day data: guests opened the sheet, a Checkout session was made on open, the sheet closed two seconds later
// and the session expired unpaid; 21 such sessions in a week). Once signed in, the same sheet goes on to the payment
// with the plan or amount they picked. A sign-in that leaves the page (a phone's redirect to Google, the email form)
// is remembered here for this tab, so the sheet opens again with that choice when they come back as a member.
// Pure: the sheet machine, PaySheetHost.jsx and AccountStep.jsx use it (scripts/account-first-paysheet.test.mjs).

export const ACCOUNT_FIRST_ACTIONS = Object.freeze(['pro', 'business', 'topup'])

/** Whether this open shows the account step first: a guest (or nobody signed in) opening a pane that pays. */
export const accountFirst = ({ action, guest = false } = {}) => guest === true && ACCOUNT_FIRST_ACTIONS.includes(action)

/** A guest by the account the page has: none at all, or an anonymous one. A member, and an account still loading, are not. */
export const isGuestAccount = ({ userId = null, user = null } = {}) => !userId || user?.isAnonymous === true

export const PENDING_PAY_KEY = 'sb-pay-after-sign-in'
// a sign-in that takes longer than this (an email never confirmed, a tab left open) does not open a sheet later
export const PENDING_PAY_TTL_MS = 30 * 60 * 1000

const SURFACE = /^[a-z-]{1,24}$/

function clean(request, choice) {
  const action = request?.action
  if (!ACCOUNT_FIRST_ACTIONS.includes(action)) return null
  const out = { action, wallet: action === 'topup' ? (request.wallet === 'team' ? 'team' : 'me') : null, from: SURFACE.test(request.from || '') ? request.from : 'profile' }
  if (SURFACE.test(request.surface || '')) out.surface = request.surface
  let picked = null
  if (action === 'pro' || action === 'business') picked = { interval: choice?.interval === 'year' ? 'year' : 'month', ...(choice?.endPro === false && { endPro: false }) }
  if (action === 'topup' && Number.isInteger(choice?.amountCents) && choice.amountCents > 0) picked = { amountCents: choice.amountCents }
  return { request: out, choice: picked }
}

/** The person chose a way to sign in from the sheet: keep what they were buying, for this tab only. Never a card, never an email. */
export function rememberPendingPay(storage, { request, choice } = {}, now = Date.now()) {
  const kept = clean(request, choice)
  if (!storage || !kept) return false
  try { storage.setItem(PENDING_PAY_KEY, JSON.stringify({ ...kept, at: now })) } catch { return false }
  return true
}

/** What a guest was buying when they went to sign in, once (it is removed), or null when none or too old. */
export function takePendingPay(storage, now = Date.now()) {
  if (!storage) return null
  let raw = null
  try { raw = storage.getItem(PENDING_PAY_KEY); storage.removeItem(PENDING_PAY_KEY) } catch { return null }
  if (!raw) return null
  try {
    const kept = JSON.parse(raw)
    if (!Number.isFinite(kept?.at) || now - kept.at > PENDING_PAY_TTL_MS || kept.at - now > 60 * 1000) return null
    return clean(kept.request, kept.choice)
  } catch {
    return null
  }
}

/** Whether a pending payment is kept (without taking it). */
export function hasPendingPay(storage) {
  try { return Boolean(storage?.getItem(PENDING_PAY_KEY)) } catch { return false }
}

/**
 * The page came back from the browser's back-forward cache (`pageshow` with `persisted`) and its person is still a guest: a
 * sign-in that left the page (a phone's redirect to Google) was given up with Back. The kept choice goes, so a later
 * sign-in (the save card, the sign-in page) within the 30 minutes never opens the sheet by itself. A sign-in that finished
 * comes back as a fresh load (`persisted` false), and a member's return is taken by the sheet, so neither drops it. The
 * account form still open (Use email instead, back from a link in it) is a sign-in still under way: the form's own close
 * forgets the choice if it ends with no account.
 */
export const abandonedSignIn = ({ persisted = false, guest = false, formOpen = false } = {}) => persisted === true && guest === true && formOpen !== true

/** The sheet closed before the sign-in finished: nothing opens later. */
export function dropPendingPay(storage) {
  try { storage?.removeItem(PENDING_PAY_KEY) } catch { /* nothing kept */ }
}

// The words (plain, US spelling, "agent" never "AI"). The pay button's place says what happens next.
const WHAT = { pro: 'Slatebox Pro', business: 'Slatebox Business', topup: 'Your balance' }
export const ACCOUNT_WORDS = Object.freeze({
  heading: 'First, sign in',
  lead: action => `${WHAT[action] || 'This'} goes on your Slatebox account. Sign in with one tap, then pay right here with the ${action === 'topup' ? 'amount' : 'plan'} you picked. Your slates come with you.`,
  passkey: 'Sign in with a passkey',
  passkeyWaiting: 'Waiting for your passkey…',
  email: 'Use email instead',
  fine: 'Nothing is charged until you pay on the next step.',
  // no sign-in provider and no passkeys on this server: the email form is the way in
  emailOnly: 'Continue with email',
})
