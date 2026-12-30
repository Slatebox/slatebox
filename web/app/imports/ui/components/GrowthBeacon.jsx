// The growth funnel's browser side (imports/api/common/growth.mjs, server/growth/): on Slatebox
// Cloud only, one small report per page load, one when someone signs in or a guest account starts
// during it, and one when the tab comes back after a while. It draws nothing, loads no script and
// sets no cookie. An automated browser (navigator.webdriver) reports nothing, unless it is our own probe
// (?probe=1 now or remembered, or the probe user agent: uncountedBrowser). With Do Not Track or
// Global Privacy Control on, it sends nothing, removes its local entry and asks the server to forget
// what it kept for the account. A load with ?probe=1 marks this browser as our own probe for good
// (growth.mjs PROBE_PARAM): its reports say so, and the funnel keeps them out of its counts.
// A crawler or headless browser by its user agent counts as automated too (growth tick 42). And once per page load,
// the first trusted press, key, touch or wheel turn by a signed-in person or guest is reported (human: true, the side
// step 'first-input'), so a read can tell people from pages a program opened.
import { useEffect } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import CONSTANTS from '../../api/common/constants'
import { LANDING } from '../../api/client/landing.mjs'
import { visitCounted } from '../../api/common/draw-hand-off.mjs'
import { deviceClass, firstVisit, forgetRemembered, growthOn, laterVisitInput, planVisit, privacySignal, readRemembered, remember, uncountedBrowser } from '../../api/common/growth.mjs'

// Where this page load started, read before the router can change the address (landing.mjs, in the first load: this
// file loads after the page, client/main.jsx)
const initial = LANDING

const AGAIN_AFTER_MS = 15 * 60_000
let plan = null
let reported = false
let lastAt = 0
let lastUser
let forgotten = false
let pressed = false
// /draw's first page reports the visit itself, before the app is here (draw-page/count.mjs): this load's first report is made
if (visitCounted()) {
  plan = planVisit({ location: initial, remembered: readRemembered() })
  reported = true
  lastAt = Date.now()
  lastUser = null
}
const INPUTS = ['pointerdown', 'keydown', 'touchstart', 'wheel']

const silent = () => uncountedBrowser({ location: initial, remembered: readRemembered() })

function report(userId) {
  if (!plan) {
    plan = planVisit({ location: initial, remembered: readRemembered() })
    remember(plan.keep)
  }
  // the load's first report carries the landing and the first visit; later ones only who is here. Each carries the
  // first visit's details (plan.keep.t: landing path, referring host, ref and utm tags, device), so the account made
  // in this browser keeps where it came from (users.firstTouch)
  const input = reported
    ? laterVisitInput(plan.keep)
    : firstVisit(plan)
  reported = true
  lastAt = Date.now()
  lastUser = userId
  Meteor.callAsync(CONSTANTS.methods.growth.visit, { ...input, device: deviceClass() }).catch(() => {})
}

export default function GrowthBeacon() {
  const { userId, loggingIn } = useTracker(() => ({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn() }))

  useEffect(() => {
    if (loggingIn || !growthOn(Meteor.settings) || silent()) return
    if (privacySignal()) {
      forgetRemembered()
      if (userId && !forgotten) {
        forgotten = true
        Meteor.callAsync(CONSTANTS.methods.growth.forget).catch(() => {})
      }
      return
    }
    if (!reported || userId !== lastUser) report(userId)
  }, [userId, loggingIn])

  // The first trusted input on this page, by someone with an account (a guest included): one more report, once.
  useEffect(() => {
    if (typeof window === 'undefined' || pressed) return undefined
    const done = new AbortController()
    const first = (event) => {
      if (!event.isTrusted || pressed || !reported || !Meteor.userId()) return
      if (!growthOn(Meteor.settings) || silent() || privacySignal() || Meteor.loggingIn()) return
      pressed = true
      done.abort()
      Meteor.callAsync(CONSTANTS.methods.growth.visit, laterVisitInput(plan.keep, { human: true })).catch(() => {})
    }
    INPUTS.forEach(name => window.addEventListener(name, first, { capture: true, passive: true, signal: done.signal }))
    return () => done.abort()
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    const back = () => {
      if (document.visibilityState !== 'visible' || !reported || Date.now() - lastAt < AGAIN_AFTER_MS) return
      if (!growthOn(Meteor.settings) || silent() || privacySignal() || Meteor.loggingIn()) return
      report(Meteor.userId())
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])

  return null
}
