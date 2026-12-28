import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../../../api/common/constants'
import { isStudentAccount } from '../../../../api/common/classroom.mjs'
import { pageTeam } from '../../../common/page-team'

// Where the sheet takes payments, and the server calls that make a payment session. The server
// computes public.stripe.inApp at startup (pay-settings.mjs): false is today's redirect (the kill
// switch, self-host, the dev mock), and a missing publishable key means the same.
export function payUi() {
  const stripe = Meteor.settings.public.stripe || {}
  const publishableKey = /^pk_/.test(stripe.publishableKey || '') ? stripe.publishableKey : null
  return { inApp: stripe.inApp === true && Boolean(publishableKey), publishableKey }
}

// A student account (Slatebox Classes) is never offered anything to buy: no pay sheet, no upgrade, no
// Slatebox Live or pricing prompt. Its flag comes with the account on every page (account-kind.mjs).
export const studentHere = () => isStudentAccount(Meteor.user())

// Whether this server takes payments at all: only Slatebox Cloud, proved by its signed Cloud key
// (server/cloud-lock.mjs writes public.payments.cloud at startup), and never for a student account.
// Elsewhere no billing UI shows.
export const paymentsHere = () => Meteor.settings.public.payments?.cloud === true && !studentHere()

// A payment attempt (design §7.3): a UUID v4, new when the sheet opens and after a change of amount
// or interval or an expired session. Session creation is idempotent per attempt on the server.
export const newAttempt = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : null)

/** The team the page has now (null: none): what a payment for "the team" is asked for, unless the surface that opened the sheet shows one. */
export const teamHere = pageTeam

// teamId: the team this payment is for, kept from when the sheet opened: the server takes it only while it is still the
// person's current one (server/teams/named-team.mjs).
/** → { ui:'elements', clientSecret, sessionId } | { ui:'hosted', url, sessionId } (the server decides). */
export function makeSession({ action, wallet, teamId, choice, attemptId, ui }) {
  if (action === 'pro') return Meteor.callAsync(CONSTANTS.methods.pro.checkout, { interval: choice?.interval === 'year' ? 'year' : 'month', ui, ...(attemptId && { attemptId }) })
  if (action === 'topup') return Meteor.callAsync(CONSTANTS.methods.wallet.createTopUp, { amountCents: choice?.amountCents, wallet: wallet === 'team' ? 'team' : 'me', ...(wallet === 'team' && { teamId }), ui, ...(attemptId && { attemptId }) })
  // a team's Slatebox Business: teamId is the caller's own team (server/methods/business.js). endPro: the
  // caller's own live Pro ends with it (on unless they untick it; the server ignores it without live Pro)
  if (action === 'business') return Meteor.callAsync(CONSTANTS.methods.business.checkout, { interval: choice?.interval === 'year' ? 'year' : 'month', teamId, ui, endPro: choice?.endPro !== false, ...(attemptId && { attemptId }) })
  if (action === 'card') return Meteor.callAsync(CONSTANTS.methods.pro.cardSession, { ...(attemptId && { attemptId }) })
  return Promise.reject(Object.assign(new Error('nothing to pay'), { error: 'invalid', reason: 'There is nothing to pay for here.' }))
}
