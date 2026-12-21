// The in-place button a refusal offers (design §4.1): which pane of the pay sheet, and its label.
// Pure, so the rules are tested (scripts/refusal-pay.test.mjs). The server's answer (the error's
// details.pay, refusal-pay.mjs) comes first; a refusal without one (an older server, a chat row) is
// worked out here from its code and the person's own meter.summary.

import { PAY_ACTIONS, payRoute } from '../../../../api/billing/pay-route.mjs'
import { proHeld, proPaused } from '../../../../api/pro/buy-rule.mjs'
import { proPriceWords } from '../../../../api/pro/prices.mjs'

export const PAY_LABELS = Object.freeze({
  pro: 'Get Pro',
  topup: 'Top up',
  card: 'Update your card',
  manage: 'Your Pro',
  verify: 'Confirm your email',
  'own-key': 'Use your own key',
  help: 'Get help',
  'sign-in': 'Sign in',
})

const labelOf = ({ action, wallet }) => (action === 'topup' && wallet === 'team' ? 'Top up the team balance' : PAY_LABELS[action])

// Only the actions pay-route knows, with a wallet only for a top-up: nothing from the wire is used as is.
function known(pay) {
  if (!pay || !PAY_ACTIONS.includes(pay.action)) return null
  if (pay.action !== 'topup') return { action: pay.action, wallet: null }
  return { action: 'topup', wallet: pay.wallet === 'team' ? 'team' : 'me' }
}

/**
 * refusal: a Meteor error ({ error, reason, details: { pay } }), or { code, pay?, details? }.
 * summary: the person's meter.summary (the allowance atom), or null. metered: this server has a meter.
 * ownKeys: this server can keep own keys (public.ownKeys, own-keys.mjs); where it cannot (no vault
 *   key), an 'own-key' answer is worked out again without own keys.
 * student: a student account (Slatebox Classes), offered nothing to buy: null whatever the refusal.
 * → { action, wallet, label } | { action: 'again', label } (Pro switched on since) | null (not about money)
 */
export function refusalAction(refusal, { summary = null, metered = true, ownKeys = false, student = false } = {}) {
  const code = refusal?.code ?? refusal?.error
  if (typeof code !== 'string') return null
  // a student account (Slatebox Classes) is never offered anything to buy: the refusal's words stand alone
  if (student) return null
  let pay = known(refusal.pay ?? refusal.details?.pay)
  if (!pay) {
    if (!metered) return null
    pay = payRoute({ code, details: refusal.details || {}, summary })
  }
  if (pay.action === 'own-key' && !ownKeys) {
    pay = payRoute({ code, details: refusal.details || {}, summary: { ...(summary || {}), ownKeysAvailable: false } })
  }
  if (pay.action === 'none') return null
  // Pro came on since this was refused (the sheet, another tab): the surface just tries again
  if (pay.action === 'pro' && summary?.proState?.active) return { action: 'again', wallet: null, label: 'Pro is on. Try again' }
  if (pay.action === 'pro' && proHeld(summary?.proState)) pay = { action: 'manage', wallet: null }
  return { ...pay, label: labelOf(pay) }
}

/** A slate chat row's refusal, for the person it refused only (others on the slate read the text). */
export function refusalForViewer(row, userId) {
  if (!userId || !row?.refusal || row.refusal.userId !== userId || typeof row.refusal.code !== 'string') return null
  return { code: row.refusal.code, reason: row.text || '' }
}

// In a chat message itself (owner, 2026-11-24: the offer belongs right in the chat, with the same pay sheet, so it can be
// done right then, really easily): both ways on as buttons in the refusing message, each opening the same pay sheet on
// its pane, and the request runs again once paid.
// Pro's amount is said from pro/prices.mjs, in the same words as every other offer ("<amount> a month"; growth tick 64:
// it was typed in here, in a shorter form of its own).
export const INLINE_LABELS = Object.freeze({ pro: `Get Slatebox Pro credits — ${proPriceWords('month').label}`, topup: 'Add a balance', again: 'Run it now', ownKey: 'Use your own key' })
// Where a person adds their own key (Credits → Use your own key, billing/Credits.jsx OwnKeys): requests on it spend no
// Slatebox credits (own-keys.mjs). tab=ai chooses a connection per feature; it is not where the meter's own keys live.
export const OWN_KEY_HREF = '/profile?tab=credits'

/**
 * The buttons a refusal carries inside a chat message: [{ action, wallet, choice, label }], Pro first. The server's own
 * answer (details.pay) is the first way on; a second is offered beside it only when it is known to be this person's: the
 * server said so (pay.also), or their meter does (summary, once loaded). A Pro member out of credits is never offered Pro,
 * and a server that sells no top-ups never a balance. Pro switched on since is "Run it now"; anything else (confirm the
 * email, sign in, the card, a team admin) is its one button, as refusalAction says. [] when it is not about money.
 * ownKey: the surface offers "Use your own key" too, after Pro and a balance (a link to the own-key settings, with href), where
 *   this server keeps own keys (ownKeys) and the person's meter does not say they are off.
 */
export function inlinePayActions(refusal, options = {}) {
  const one = refusalAction(refusal, options)
  if (!one) return []
  if (one.action === 'again') return [{ action: 'again', wallet: null, choice: null, label: INLINE_LABELS.again }]
  const { summary = null, ownKey = false, ownKeys = false } = options
  // Use your own key only where this server keeps own keys and this person's meter does not say they are off.
  const own = ownKey === true && ownKeys === true && summary?.ownKeysAvailable !== false
  const ownKeyItem = { action: 'own-key', wallet: null, choice: null, label: INLINE_LABELS.ownKey, href: OWN_KEY_HREF }
  // Confirm the email first (nothing is bought before it); an own key needs no confirmed email, so it is offered beside it.
  if (one.action === 'verify') return [{ ...one, choice: null }, ...(own ? [ownKeyItem] : [])]
  const also = (refusal.pay ?? refusal.details?.pay)?.also
  // a paused Pro: Your Pro says why, with the ways on that still work beside it
  if (one.action === 'manage' && (proPaused(summary?.proState) || also === 'topup')) {
    return [{ ...one, choice: null }, ...((summary ? summary.topUpsAvailable !== false : also === 'topup') ? [{ action: 'topup', wallet: 'me', choice: null, label: INLINE_LABELS.topup }] : []), ...(own ? [ownKeyItem] : [])]
  }
  if ((one.action !== 'pro' && one.action !== 'topup') || one.wallet === 'team') return [{ ...one, choice: null }]
  const proOn = proHeld(summary?.proState)
  // Pro beside a balance: the server or a loaded meter says it is for sale and not theirs yet.
  const pro = one.action === 'pro' || (!proOn && (summary ? summary.proAvailable !== false : also === 'pro'))
  const topup = one.action === 'topup' || (summary ? summary.topUpsAvailable !== false : also === 'topup')
  return [
    ...(pro ? [{ action: 'pro', wallet: null, choice: { interval: 'month' }, label: INLINE_LABELS.pro }] : []),
    ...(topup ? [{ action: 'topup', wallet: 'me', choice: null, label: INLINE_LABELS.topup }] : []),
    ...(own ? [ownKeyItem] : []),
  ]
}

/**
 * What the refusing message says when it carries both buttons: short, the buttons say the rest. keepReason: the surface
 * shows the server's own words as they are (the interview: "You've used today's free talk with Slatebox…").
 */
export function inlineRefusalText(refusal, actions, { keepReason = false } = {}) {
  if (keepReason) return refusal?.reason ?? ''
  const both = actions.some(item => item.action === 'pro') && actions.some(item => item.action === 'topup')
  if (both) return 'This needs Slatebox Pro or a balance. Choose one here and it runs as soon as it’s paid.'
  return refusal?.reason ?? ''
}
