// The joiner card's reports to the growth funnel (growth.joiner, growth.mjs JOINER_STEPS): shown, pressed, put away, the
// slate kept, and a sign-up after. The same rules as the viewer card's (viewerCopyReport.js): Slatebox Cloud only, nothing
// with Do Not Track or Global Privacy Control, nothing from a crawler or headless browser (unless it is our own probe),
// never a student account. Fire and forget: a report never holds up the button it rides on.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../api/common/constants'
import { growthOn, joinerStepKind, privacySignal, readRemembered, uncountedBrowser } from '../../api/common/growth.mjs'
import { isStudentAccount } from '../../api/common/classroom.mjs'
import { JOINER_PENDING_KEY, pendingJoiner, readPendingJoiner } from '../../api/common/joiner-keep.mjs'

const STEPS = { shown: 'joiner-card-shown', clicked: 'joiner-card-clicked', dismissed: 'joiner-card-dismissed', kept: 'joiner-kept', signup: 'joiner-signup' }

function counting() {
  if (!growthOn(Meteor.settings) || privacySignal() || isStudentAccount(Meteor.user())) return null
  const remembered = readRemembered()
  if (uncountedBrowser({ location: window.location, remembered })) return null
  return remembered
}

/**
 * One report: step shown | clicked | dismissed | kept | signup, kind as joinerStepKind keeps it. retryMs: asked once more
 * that much later when it was not counted (a brand-new guest's or account's funnel row may be a moment behind).
 */
export function reportJoiner(step, kind, { retryMs = 0 } = {}) {
  try {
    if (!STEPS[step] || !joinerStepKind(STEPS[step], kind)) return Promise.resolve(false)
    const remembered = counting()
    if (remembered === null) return Promise.resolve(false)
    const input = { step, kind, ...(!Meteor.userId() && { source: remembered?.s ?? null, campaign: remembered?.c ?? null, probe: remembered?.p === 1 }) }
    const ask = () => Meteor.callAsync(CONSTANTS.methods.growth.joiner, input)
    return ask().then((counted) => {
      if (counted === true || !retryMs) return counted === true
      return new Promise((resolve) => setTimeout(() => ask().then((again) => resolve(again === true), () => resolve(false)), retryMs))
    }, () => false)
  } catch {
    return Promise.resolve(false)
  }
}

/** A keep or a Start pressed: kept for the sign-up that may follow (JOINER_SIGNUP_DAYS). */
export function keepPendingJoiner(moment, offer) {
  try { localStorage.setItem(JOINER_PENDING_KEY, pendingJoiner(moment, offer, Date.now())) } catch { /* private mode: not counted */ }
}

/** The pending keep or Start, while fresh, else null (a stale one is removed). */
export function takePendingJoiner() {
  try {
    const raw = localStorage.getItem(JOINER_PENDING_KEY)
    if (!raw) return null
    const pending = readPendingJoiner(raw, Date.now())
    if (!pending) localStorage.removeItem(JOINER_PENDING_KEY)
    return pending
  } catch {
    return null
  }
}

export function forgetPendingJoiner() {
  try { localStorage.removeItem(JOINER_PENDING_KEY) } catch { /* nothing kept */ }
}
