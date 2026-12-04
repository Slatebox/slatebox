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
import { forgetRemembered, growthOn, planVisit, privacySignal, readRemembered, remember, uncountedBrowser } from '../../api/common/growth.mjs'

// Where this page load started, read before the router can change the address.
const initial = typeof window === 'undefined'
  ? { search: '', path: '/', referrer: '' }
  : { search: window.location.search, path: window.location.pathname, referrer: document.referrer }

const AGAIN_AFTER_MS = 15 * 60_000
let plan = null
let reported = false
let lastAt = 0
let lastUser
let forgotten = false
let pressed = false
const INPUTS = ['pointerdown', 'keydown', 'touchstart', 'wheel']

const silent = () => uncountedBrowser({ location: initial, remembered: readRemembered() })

function report(userId) {
  if (!plan) {
    plan = planVisit({ location: initial, remembered: readRemembered() })
    remember(plan.keep)
  }
  // the load's first report carries the landing and the first visit; later ones only who is here
  const input = reported
    ? { source: plan.keep.s, campaign: plan.keep.c, first: false, tagged: false, since: plan.keep.d, ...(plan.keep.p === 1 && { probe: true }) }
    : { ...plan.send, since: plan.keep.d }
  reported = true
  lastAt = Date.now()
  lastUser = userId
  Meteor.callAsync(CONSTANTS.methods.growth.visit, input).catch(() => {})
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
      Meteor.callAsync(CONSTANTS.methods.growth.visit, { source: plan.keep.s, campaign: plan.keep.c, first: false, tagged: false, since: plan.keep.d, human: true, ...(plan.keep.p === 1 && { probe: true }) }).catch(() => {})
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
