import React, { Suspense, useCallback, useEffect, useRef } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai'
import { useSearchParams } from '../../../router'
import CONSTANTS from '../../../../api/common/constants'
import { allowance, globalMessage, registrationDetails } from '../../../jotai/atoms'
import { CLOSE_AFTER_MS, COPY, KEEP_ASKING, POLL_DELAYS_MS, initialSheet, sheetReducer, stoppedPay } from './sheet-machine.mjs'
import { PAY_PARAMS, payRequestFromQuery } from './pay-url.mjs'
import { newAttempt, payUi, paymentsHere } from './pay-env'
import { BILLING_CONTACT_URL } from '../../../../api/common/contact.mjs'
import { reportPay, useOfferLinkReport } from '../report-prompt'
import { payTransitions } from './pay-funnel.mjs'
import ProNudge, { proSheetClosed } from './ProNudge'
import { preconnectStripe } from './stripe-hints.mjs'
import { ACCOUNT_FIRST_ACTIONS, abandonedSignIn, dropPendingPay, isGuestAccount, takePendingPay } from './account-first.mjs'
import { wantPayHost } from '../../../common/payHostWanted'
import { lazy } from '../../../common/guarded'
import PartStopped from '../../../common/PartStopped'

// The one pay sheet (design §2): mounted once at the app root (App.jsx), it renders nothing until a
// surface opens it with usePaySheet().open({ action, wallet, reason, retry, from }). The sheet and
// the payment SDK are loaded on the first open, or just before it (warmPayments: the account menu,
// /pro), so pages where nobody pays never fetch them.
// It also reads ?pay= (open a pane) and ?pro= / ?topup= / ?card= (the return from a payment that
// left the page), and confirms a payment with the server, also after the sheet is closed.

// This module is a chunk of its own (App.jsx mounts the host lazily): loaded by any surface that opens the sheet, it
// asks App.jsx to mount the host, so an open() always has a host to draw the sheet.
wantPayHost()

export const paySheetAtom = atom(initialSheet)
const dispatchAtom = atom(null, (get, set, event) => set(paySheetAtom, sheetReducer(get(paySheetAtom), event)))

const PaySheet = lazy(() => import('./PaySheet'))
PaySheet.what = 'The payment window'
let prefetch = null
/** Loads the sheet ahead of a click (a pay button's pointerenter). */
export const prefetchPaySheet = () => { prefetch ||= import('./PaySheet'); return prefetch }

// The payment path, warmed ahead of the card form (the account menu opened, /pro, the sheet opening):
// a preconnect to the processor's origins at once, then the sheet's chunk and Stripe.js itself, so
// the card form follows the payment session instead of waiting for the SDK after it (the session is
// asked for as the sheet mounts, while Stripe.js is already on its way). idle: when the browser has
// a moment (a menu someone may not pick from); else now (a click on a pay button). Only on a server
// that takes payments in the app; a page nobody pays on never fetches any of it.
let stripeWarm = null
const whenIdle = run => (typeof globalThis.requestIdleCallback === 'function' ? globalThis.requestIdleCallback(run, { timeout: 1500 }) : setTimeout(run, 150))
export function warmPayments({ idle = false } = {}) {
  if (!paymentsHere()) return
  const { inApp, publishableKey } = payUi()
  if (inApp) preconnectStripe()
  const go = () => {
    prefetchPaySheet()
    if (!inApp || stripeWarm) return
    stripeWarm = import('./StripeCheckout').then(m => m.stripeFor(publishableKey)).catch(() => { stripeWarm = null })
  }
  if (idle) whenIdle(go)
  else go()
}

// The retry of the surface that opened the sheet: one at a time, dropped when that surface unmounts.
const pending = { retry: null, owner: null }
/**
 * The person ran the request again by hand ("Run it now" once Pro shows as on): the sheet's own retry is dropped, so a
 * confirmation that arrives later does not run it a second time (a second agent turn, a second draft).
 */
export const dropPendingRetry = () => { pending.retry = null; pending.owner = null }

/**
 * The person's meter (meter.summary, the allowance atom), read once when nobody on the page has yet: what a chat's
 * refusal may offer beside the server's own answer is only what this says is theirs (pay-notice.mjs inlinePayActions).
 */
export function useLoadedAllowance() {
  const [summary, setAllowance] = useAtom(allowance)
  useEffect(() => {
    if (summary || !Meteor.userId()) return
    Meteor.callAsync(CONSTANTS.methods.meter.summary).then(next => { if (next) setAllowance(next) }).catch(() => {})
  }, [])
  return summary
}


const tabStorage = () => { try { return window.sessionStorage } catch { return null } }
// a guest (or nobody signed in) opening a pane that pays signs in first (account-first.mjs)
const guestHere = () => isGuestAccount({ userId: Meteor.userId(), user: Meteor.user() })

const defaultChoice = (action, summary) => {
  if (action === 'pro' || action === 'business') return { interval: 'month' }
  if (action === 'topup') return { amountCents: (summary?.topUpAmounts || [1000])[0] }
  return null
}

/** Opens the pay sheet from any surface. Never named after a plan: it opens a pane for an action. */
export function usePaySheet() {
  const dispatch = useSetAtom(dispatchAtom)
  const summary = useAtomValue(allowance)
  const owner = useRef({})
  useEffect(() => () => {
    if (pending.owner === owner.current) { pending.retry = null; pending.owner = null }
  }, [])
  // surface: where it was opened, for the pay funnel (pay-funnel.mjs); from says it when not given
  const open = useCallback(({ action, wallet = null, reason = '', retry = null, from = 'profile', surface = null, choice = null } = {}) => {
    if (!paymentsHere()) return
    pending.retry = typeof retry === 'function' ? retry : null
    pending.owner = pending.retry ? owner.current : null
    warmPayments()
    dispatch({ type: 'open', request: { action, wallet: action === 'topup' ? wallet || 'me' : null, reason, from, ...(surface && { surface }) }, attemptId: newAttempt(), choice: choice || defaultChoice(action, summary), picked: Boolean(choice), inApp: payUi().inApp, guest: guestHere() })
  }, [dispatch, summary])
  return { open, prefetch: prefetchPaySheet }
}

const waitFor = (result) => (result.status === 'uncharged' ? { uncharged: true } : { pending: true })

// One question to the server: is the payment on the account yet? → { done, detail } | { refunded, amountCents } | { uncharged }
// (nothing was charged and nothing can be) | { pending }. close: one that can still be paid is closed first.
async function askServer(paid, close) {
  const args = { sessionId: paid.sessionId, ...(close && { close }) }
  if (paid.kind === 'topup') {
    const result = await Meteor.callAsync(CONSTANTS.methods.wallet.confirmTopUp, args)
    if (result.status === 'paid') return { done: true, detail: { amountCents: result.amountCents, balanceCents: result.balanceCents } }
    if (result.status === 'refunded') return { refunded: true, amountCents: result.amountCents }
    return waitFor(result)
  }
  if (paid.kind === 'business') {
    const result = await Meteor.callAsync(CONSTANTS.methods.business.confirm, args)
    return result.status === 'active' ? { done: true, detail: null } : waitFor(result)
  }
  if (paid.kind === 'card') {
    const result = await Meteor.callAsync(CONSTANTS.methods.pro.cardConfirm, args)
    if (result.status === 'updated') return { done: true, detail: { pastDueCleared: Boolean(result.paidInvoice) } }
    // the card is saved; the past-due payment on it waits for the bank, or was declined
    if (result.status === 'needs-action') return { needsAction: true }
    if (result.status === 'declined') return { cardDeclined: true, message: result.message }
    return waitFor(result)
  }
  const result = await Meteor.callAsync(CONSTANTS.methods.pro.confirm, args)
  // claim: what a guest's email did after paying (server/pro-claim.mjs), for the Welcome's next step
  return result.status === 'active' ? { done: true, detail: result.claim ? { claim: result.claim } : null } : waitFor(result)
}

const DONE_TOAST = { pro: 'Slatebox Pro is on.', topup: 'Your balance is topped up.', card: 'Your card is updated.', business: 'Slatebox Business is on for your team.' }

export default function PaySheetHost({ children = null }) {
  const [state, setState] = useAtom(paySheetAtom)
  const dispatch = useSetAtom(dispatchAtom)
  const setAllowance = useSetAtom(allowance)
  const setMessage = useSetAtom(globalMessage)
  const [query, setQuery] = useSearchParams()
  const paySheet = usePaySheet()
  const userId = useTracker(() => Meteor.userId(), [])
  // who is here, once their account's own fields (isAnonymous) have loaded
  const account = useTracker(() => {
    if (!Meteor.userId() || !Meteor.subscribe(CONSTANTS.publications.users.me).ready()) return null
    return Meteor.user()?.isAnonymous ? 'guest' : 'member'
  }, [])
  // a next-step link an agent handed on (?offer=agent-limit.<offer>): the person's click, counted (report-prompt.js)
  useOfferLinkReport(query, setQuery, userId)
  const opened = useRef(false)
  if (state.stage !== 'closed') opened.current = true
  const closedRef = useRef(true)
  closedRef.current = state.stage === 'closed'

  // ?pay= / ?pro= / ?topup= / ?card=: open once, then take the params out of the address
  useEffect(() => {
    if (!userId || !account) return
    const asked = payRequestFromQuery(query)
    if (!asked) return
    // a server without payments (not Slatebox Cloud) never opens the sheet: the link is dropped
    if (!paymentsHere()) {
      const next = new URLSearchParams(query)
      PAY_PARAMS.forEach(p => next.delete(p))
      setQuery(next, { replace: true })
      return
    }
    // A guest (an exec or MCP &pay= link opened signed out, the site's /pro): Pro, Business and a top-up open on the
    // account step (account-first.mjs); Your Pro and the card wait in the address until they are a member (design §4.1).
    if (account === 'guest' && asked.open && !ACCOUNT_FIRST_ACTIONS.includes(asked.open.action)) return
    const next = new URLSearchParams(query)
    PAY_PARAMS.forEach(p => next.delete(p))
    setQuery(next, { replace: true })
    warmPayments()
    if (asked.back) dispatch({ type: 'return', ...asked.back })
    else dispatch({ type: 'open', request: { action: asked.open.action, wallet: asked.open.wallet, from: asked.open.from, reason: '', surface: asked.open.from === 'site' ? 'site' : 'link' }, attemptId: newAttempt(), choice: asked.open.choice || defaultChoice(asked.open.action, null), inApp: payUi().inApp, guest: account === 'guest' })
  }, [query, userId, account])

  // Account first: the guest is a member now. The sheet still on the account step (a popup, a passkey) goes on to the
  // payment with the choice they made; a sign-in that left the page (a phone's redirect, the account form) opens the
  // sheet again with what they had picked, kept for this tab. Either way the payment session is asked for now, once.
  useEffect(() => {
    if (account !== 'member') return
    if (state.stage === 'account') {
      dropPendingPay(tabStorage())
      warmPayments()
      dispatch({ type: 'signed-in', attemptId: newAttempt() })
      return
    }
    if (state.stage !== 'closed') return
    const kept = takePendingPay(tabStorage())
    if (!kept || !paymentsHere()) return
    warmPayments()
    dispatch({ type: 'open', request: { ...kept.request, reason: '' }, attemptId: newAttempt(), choice: kept.choice || defaultChoice(kept.request.action, null), inApp: payUi().inApp })
  }, [account, state.stage])

  // Use email instead, then the account form closed with the person still a guest (they gave up on it): the kept choice
  // is forgotten, so a later sign-in (the save nudge, the sign-in page) never opens the sheet or makes a payment session.
  // Read from the account itself, not the tracker: a save turns the account member before the form closes.
  const formOpen = useAtomValue(registrationDetails)?.registrationOpen === true
  const formWasOpen = useRef(formOpen)
  useEffect(() => {
    const was = formWasOpen.current
    formWasOpen.current = formOpen
    if (was && !formOpen && isGuestAccount({ userId: Meteor.userId(), user: Meteor.user() })) dropPendingPay(tabStorage())
  }, [formOpen])

  // Back from a sign-in that left the page (a phone's redirect to Google) without finishing it: the browser shows this page
  // again from its back-forward cache, still a guest, and the kept choice is forgotten (account-first.mjs abandonedSignIn).
  useEffect(() => {
    const onPageShow = (event) => { if (abandonedSignIn({ persisted: event.persisted, guest: guestHere(), formOpen: formWasOpen.current })) dropPendingPay(tabStorage()) }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  // The pay funnel: a Pro or Business pane shown, or closed without paying (pay-funnel.mjs). A member whose Pro checkout
  // was cancelled or refused (a card typed, or a payment refused) sees one note about it right after, in this tab
  // (ProNudge.jsx).
  const lastState = useRef(state)
  useEffect(() => {
    const prev = lastState.current
    lastState.current = state
    for (const change of payTransitions(prev, state)) {
      reportPay(change.step, change)
      if (change.step === 'closed' && change.plan === 'pro' && account === 'member') proSheetClosed(change.stage)
    }
  }, [state])

  // the summary the sheet reads (credits, amounts, balances): fetched when it opens if nobody has
  useEffect(() => {
    if (state.stage === 'closed' || !userId) return
    Meteor.callAsync(CONSTANTS.methods.meter.summary).then(s => { if (s) setAllowance(s) }).catch(() => {})
  }, [state.stage === 'closed', userId])

  // Paid: ask the server until it has the payment (1 s, then 2 s, for 15 s; then quietly every 5 s
  // for two minutes), then refresh meter.summary so every open surface updates, and only then confirm. A payment nobody
  // knows about (the window broke, or it is being waited for) is asked about until the answer comes.
  const paidId = state.paid?.sessionId
  const waiting = Boolean(state.paid && !state.confirmed && state.variant !== 'processing' && !state.blocked)
  const now = useRef(state)
  now.current = state
  const unsureSince = useRef({})
  if (state.unsure && unsureSince.current.id !== paidId) unsureSince.current = { id: paidId, at: Date.now() }
  useEffect(() => {
    if (!waiting || !paidId) return undefined
    const began = Date.now()
    let stop = false
    let timer = null
    const { paid } = state
    const delays = [...POLL_DELAYS_MS, ...Array(24).fill(5000)]
    const settle = async answer => {
      if (answer.uncharged) return dispatch({ type: 'uncharged', attemptId: newAttempt() })
      if (answer.refunded) {
        if (closedRef.current) setMessage({ visible: true, severity: 'warning', text: COPY.refunded(answer.amountCents || 0) })
        return dispatch({ type: 'refunded', amountCents: answer.amountCents })
      }
      if (answer.needsAction || answer.cardDeclined) {
        const fresh = await Meteor.callAsync(CONSTANTS.methods.meter.summary).catch(() => null)
        if (fresh) setAllowance(fresh)
        if (stop) return null
        if (answer.needsAction) dispatch({ type: 'needs-action', kind: 'card' })
        else dispatch({ type: 'card-declined', message: answer.message, attemptId: newAttempt() })
        // closed meanwhile: said quietly, and Your Pro has the rest
        if (closedRef.current) setMessage({ visible: true, severity: 'warning', text: answer.needsAction ? 'Your bank wants you to confirm the Pro payment. Open Your Pro to finish.' : `${answer.message || 'Your card was declined.'} Open Your Pro to try another card.` })
        return null
      }
      const summary = await Meteor.callAsync(CONSTANTS.methods.meter.summary).catch(() => null)
      if (summary) setAllowance(summary)
      return stop || dispatch({ type: 'summary', detail: answer.detail })
    }
    const ask = async i => {
      if (stop) return
      const { unsure, stage } = now.current
      const lost = unsure || stage === 'checking'
      if (i >= delays.length && !(lost && Date.now() - began < KEEP_ASKING.forMs)) return
      let answer = { pending: true }
      try {
        answer = await askServer(paid, unsure && Date.now() - unsureSince.current.at >= CLOSE_AFTER_MS)
      } catch (err) {
        // a payment out of sight is never given up for an answer that failed
        if (err?.error !== 'too-many-requests' && !['closed', 'checking'].includes(now.current.stage)) {
          if (!stop) dispatch({ type: 'failed', reason: err?.reason || `We could not confirm this payment. If your card was charged, write to us at ${BILLING_CONTACT_URL}.` })
          return
        }
      }
      if (stop) return
      if (!answer.pending) { settle(answer); return }
      // 15 s and not yet: the pending Welcome; the questions go on quietly
      if (i === POLL_DELAYS_MS.length - 1) dispatch({ type: 'timeout' })
      timer = setTimeout(() => ask(i + 1), delays[i + 1] ?? KEEP_ASKING.everyMs)
    }
    timer = setTimeout(() => ask(0), delays[0])
    return () => { stop = true; clearTimeout(timer) }
  }, [waiting, paidId, state.asks])

  // confirmed after the sheet was closed: say so quietly
  const closedEarly = state.stage === 'closed' && state.paid && state.late
  useEffect(() => {
    if (closedEarly) setMessage({ visible: true, severity: 'success', text: DONE_TOAST[state.paid.kind] || 'Done.' })
  }, [closedEarly])

  // the surface's retry: once, after close, and only when the server has the payment
  useEffect(() => {
    if (state.retry !== 'now') return
    const { retry } = pending
    pending.retry = null
    pending.owner = null
    dispatch({ type: 'retried' })
    if (retry) {
      try { retry() } catch (err) { console.error('pay sheet retry failed', err) } // eslint-disable-line no-console
    }
  }, [state.retry])

  return (
    <>
      {children}
      <ProNudge account={account} sheetOpen={state.stage !== 'closed'} onGetPro={() => paySheet.open({ action: 'pro', from: 'profile', surface: 'recovery' })} />
      {opened.current && (
        <Suspense fallback={null}>
          <PaySheet state={state} dispatch={dispatch} reset={() => setState(initialSheet)}
            again={state.stage !== 'closed'} says={stoppedPay(state, DONE_TOAST[state.paid?.kind])} onBreak={() => dispatch({ type: 'broke' })} onClose={() => dispatch({ type: 'close', broken: true })} />
        </Suspense>
      )}
      {/* The window broke while a payment was under way: said until it is read; the payment
          is kept and asked about all the same (sheet-machine.mjs broke). */}
      {state.stopped && <PartStopped says={stoppedPay(state)} onClose={() => dispatch({ type: 'stopped-read' })} />}
    </>
  )
}
