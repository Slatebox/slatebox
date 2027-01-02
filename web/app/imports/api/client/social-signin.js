// Continue with Google / GitHub / Microsoft, in the browser (the rules: imports/api/common/social-signin.mjs;
// the buttons: imports/ui/social/SocialSignIn.jsx; the server: server/social-signin).
//
// startSocialSignIn keeps, in this tab, the guest session to hand over and where to go next, then opens
// the provider in a popup (a computer) or goes there and back (a phone, an installed app, an app's
// built-in browser, or a provider set to redirect). Either way the sign-in ends in Meteor's login,
// which these hooks see, registered when this module loads (before any login can end, the redirect's
// included): once it is a member's, the guest's slates come over (users.handOverGuest), and what
// happened is kept for the page (onSocialSignIn) to show and go on with.
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { ServiceConfiguration } from 'meteor/service-configuration'
import { Tracker } from 'meteor/tracker'
import './microsoft-signin'
import { bringOwed, guestHere, handOverGuest, owedTokens, sessionToHandOver } from './guest-handover'
import { comingOver } from './coming-over.mjs'
import { isMember } from '../common/account-kind.mjs'
import { PROVIDERS, SOCIAL_SERVICES, chooseLoginStyle, inAppBrowser, SERVED_WAIT_MS, isSocialService, rememberSocialStart, shownProviders, socialErrorText, socialStartPending, takeSocialStart } from '../common/social-signin-page.mjs'
import { placeForProvider } from '../common/signin-place.mjs'
import { readSignInHint } from '../common/sign-in-hint.mjs'
import { rememberSignedIn } from '../../ui/common/signed-in-before.mjs'

const storage = () => { try { return window.sessionStorage } catch { return null } }
const LOGIN = { google: 'loginWithGoogle', github: 'loginWithGithub', microsoft: 'loginWithMicrosoft' }

// The providers the sign-in page was served with: their names only, nothing to start a sign-in with.
const served = readSignInHint(globalThis.document).social.map((service) => PROVIDERS[service])
let settled = false
const settledDep = new Tracker.Dependency()
let giveUp = null
const settle = () => { clearTimeout(giveUp); settled = true; settledDep.changed() }

/** The providers set up on this server (ServiceConfiguration, published without secrets), in order. Reactive. */
export function configuredProviders() {
  if (!Accounts.loginServicesConfigured()) return []
  return SOCIAL_SERVICES
    .map((service) => ({ service, config: ServiceConfiguration.configurations.findOne({ service }) }))
    .filter(({ config }) => config?.clientId && typeof Meteor[LOGIN[config.service]] === 'function')
    .map(({ service, config }) => ({ ...PROVIDERS[service], loginStyle: config.slateboxLoginStyle || config.loginStyle || 'auto' }))
}

// Meteor can say the configuration is here before its documents are (a server just started, 2026-12-20: the buttons went
// and came back). So the live list is the answer once it holds every provider served, or SERVED_WAIT_MS after "here" (one
// was turned off since the page was served).
Tracker.autorun((computation) => {
  if (!Accounts.loginServicesConfigured()) return
  const live = configuredProviders()
  if (served.every(({ service }) => live.some((p) => p.service === service))) { computation.stop(); settle() }
  else giveUp ??= setTimeout(() => { computation.stop(); settle() }, SERVED_WAIT_MS)
})

/** Whether this server's providers have arrived, every one the page was served with included. Reactive. */
export const providersKnown = () => { settledDep.depend(); return settled }

/** The buttons to show: this server's providers, and until they are known the served ones, marked waiting. Reactive. */
export const signInButtons = () => shownProviders({ live: configuredProviders(), served, settled: providersKnown() })

const standalone = () => { try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true } catch { return false } }
const touchPhone = () => { try { return window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 820 } catch { return false } }

let listener = null
let unseen = null
function report(result) {
  if (listener) listener(result)
  else unseen = result
}

/** The page listens here for how a sign-in ended: { ok, service, next, text, severity }. One listener. */
export function onSocialSignIn(fn) {
  listener = fn
  if (unseen) {
    const result = unseen
    unseen = null
    fn(result)
  }
  return () => { if (listener === fn) listener = null }
}

/**
 * Start a sign-in. next: where to go once signed in (a path on this site). phone: the page's phone view.
 * The popup's end is reported through the same hooks as a redirect's. onError: told when the popup ends without a
 * sign-in (closed, refused).
 */
export function startSocialSignIn(provider, { next = '/', phone = false, onError = null } = {}) {
  const service = provider?.service
  if (!isSocialService(service) || typeof Meteor[LOGIN[service]] !== 'function') return
  rememberSocialStart(storage(), { service, guestToken: sessionToHandOver(), guest: Boolean(guestHere()), next })
  const loginStyle = chooseLoginStyle(provider.loginStyle, { phone: phone || touchPhone(), standalone: standalone(), inAppBrowser: inAppBrowser(navigator.userAgent) })
  const ended = (error) => {
    if (error && typeof onError === 'function') { try { onError(error) } catch { /* the caller's own */ } }
    // a popup that could not open at all reaches no login hook
    if (error && socialStartPending(storage())) {
      takeSocialStart(storage())
      const text = socialErrorText(error, service)
      if (text) report({ ok: false, service, text, severity: 'error' })
    }
  }
  try {
    Meteor[LOGIN[service]]({
      loginStyle,
      requestPermissions: provider.scopes,
      // back to this same page: it goes on to `next` once the sign-in is done. The provider reads this address, so a project
      // link's key stays in the tab and is put back when the page returns (signin-return.js)
      ...(loginStyle === 'redirect' && { redirectUrl: window.location.origin + placeForProvider(`${window.location.pathname}${window.location.search}${window.location.hash}`, storage()) }),
    }, ended)
  } catch (error) {
    // a popup the browser blocked is thrown here, never given to the callback (Meteor's OAuth.showPopup: "The login
    // popup was blocked by the browser"): it ends the same way, so the person is told and the save card counts it
    ended(error)
  }
}

// A provider's login that worked: once the account is here as a member, bring the guest's slates. A session taken up again
// brings what an earlier page of theirs did not finish (guest-owed.mjs).
Accounts.onLogin(({ type } = {}) => {
  const social = isSocialService(type), owed = owedTokens().length > 0
  if (!social && !(type === 'resume' && owed)) return
  const started = social ? takeSocialStart(storage()) : null
  // (a page that asks for their slate before this is over asks again after it: coming-over.mjs)
  const over = started?.guestToken || owed ? comingOver() : () => {}
  // a synchronous tracker (a tracker reads nothing after an await); the hand-over runs once it has stopped
  Tracker.autorun((computation) => {
    const user = Meteor.user()
    if (!Meteor.userId() || user?.isAnonymous) over() // signed out meanwhile, or a guest still: nothing comes
    // wait for the account and its guest flag: it can arrive after the rest of the account (account-kind.mjs),
    // and an account whose flag is not here yet is not a guest either
    if (!user || typeof user.isAnonymous !== 'boolean') return
    computation.stop()
    if (!isMember(user)) return
    rememberSignedIn(globalThis.localStorage)
    const now = started?.guestToken ? handOverGuest(started.guestToken) : null
    Promise.all([now, bringOwed()]).then((said) => said.find(Boolean) ?? null).finally(over).then((text) => {
      if (social || text) report({ ok: true, service: social ? type : null, next: started?.next || null, text, severity: 'success' })
    })
  })
})

// A provider's login that was refused (no matching account rule, single sign-on required, ...).
Accounts.onLoginFailure(({ error } = {}) => {
  if (!socialStartPending(storage())) return
  const started = takeSocialStart(storage())
  const text = socialErrorText(error, started?.service)
  if (text) report({ ok: false, service: started?.service, text, severity: 'error' })
})
