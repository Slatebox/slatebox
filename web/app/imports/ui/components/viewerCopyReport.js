// The viewer card's reports to the growth funnel (growth.viewer, growth.mjs VIEWER_STEPS): shown, pressed, put away, a
// copy made, and a sign-up after. Slatebox Cloud only (public.growth.on); nothing with Do Not Track or Global Privacy
// Control, nothing from a crawler or headless browser (unless it is our own probe), never a student account. Fire and
// forget: a report never holds up the button it rides on. A visitor with no account sends the source their browser
// remembers (sb-growth), like the library's steps.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../api/common/constants'
import { growthOn, privacySignal, readRemembered, uncountedBrowser, viewerStepKind } from '../../api/common/growth.mjs'
import { isStudentAccount } from '../../api/common/classroom.mjs'
import { VIEWER_PENDING_KEY, pendingViewer, readPendingViewer } from '../../api/common/viewer-copy.mjs'

const STEPS = { shown: 'viewer-card-shown', clicked: 'viewer-card-clicked', dismissed: 'viewer-card-dismissed', copy: 'viewer-copy-made', signup: 'viewer-signup', engaged: 'viewer-engaged' }

function counting() {
  if (!growthOn(Meteor.settings) || privacySignal() || isStudentAccount(Meteor.user())) return null
  const remembered = readRemembered()
  if (uncountedBrowser({ location: window.location, remembered })) return null
  return remembered
}

/**
 * One report: step shown | clicked | dismissed | copy | signup | engaged, kind as viewerStepKind keeps it. retryMs: asked once more
 * that much later when it was not counted (a brand-new guest's or account's funnel row may be a moment behind).
 */
export function reportViewer(step, kind, { retryMs = 0 } = {}) {
  try {
    if (!STEPS[step] || !viewerStepKind(STEPS[step], kind)) return Promise.resolve(false)
    const remembered = counting()
    if (remembered === null) return Promise.resolve(false)
    const input = { step, kind, ...(!Meteor.userId() && { source: remembered?.s ?? null, campaign: remembered?.c ?? null, probe: remembered?.p === 1 }) }
    const ask = () => Meteor.callAsync(CONSTANTS.methods.growth.viewer, input)
    return ask().then((counted) => {
      if (counted === true || !retryMs) return counted === true
      return new Promise((resolve) => setTimeout(() => ask().then((again) => resolve(again === true), () => resolve(false)), retryMs))
    }, () => false)
  } catch {
    return Promise.resolve(false)
  }
}

/** A copy made or Start pressed: kept for the sign-up that may follow (VIEWER_SIGNUP_DAYS). */
export function keepPendingViewer(surface, offer) {
  try { localStorage.setItem(VIEWER_PENDING_KEY, pendingViewer(surface, offer, Date.now())) } catch { /* private mode: not counted */ }
}

/** The pending copy or Start, while fresh, else null (a stale one is removed). */
export function takePendingViewer() {
  try {
    const raw = localStorage.getItem(VIEWER_PENDING_KEY)
    if (!raw) return null
    const pending = readPendingViewer(raw, Date.now())
    if (!pending) localStorage.removeItem(VIEWER_PENDING_KEY)
    return pending
  } catch {
    return null
  }
}

export function forgetPendingViewer() {
  try { localStorage.removeItem(VIEWER_PENDING_KEY) } catch { /* nothing kept */ }
}
