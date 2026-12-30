// Profile › Sign-in › Connected sign-ins: a signed-in member connects Google, GitHub or Microsoft to
// their OWN account (whatever address that provider account uses), sees which are connected, and
// removes one. The rules both sides share; no Meteor import (unit-tested in scripts/connect-signin.test.mjs).
// The server is server/social-signin/connect-core.mjs (rules over injected stores) and connect.js (Meteor);
// the page is imports/api/client/connect-signin.js and imports/ui/components/profile/ConnectedSignIns.jsx.
//
// Connecting never goes through Meteor's login (that path switches accounts or makes a new one: the owner's
// "GitHub made a separate empty account" on 2026-12-02). Instead:
//   1. signInMethods.start: the server opens a connection request bound to this account AND this session
//      (its login token), valid 10 minutes, and returns a random token that becomes the OAuth state.
//   2. The provider returns to Meteor's /_oauth/<service>. Meteor's oauth package hands its answer to
//      OAuth._storePendingCredential; for an open connection request we keep who the person is (no token)
//      on the request instead of parking it for a login, so a login with that state finds nothing.
//   3. signInMethods.finish: the same account and session, with the secret only the browser that came
//      back from the provider holds, connects it. Used once.
// A provider account already on ANOTHER Slatebox account is refused, unless that account is an empty one
// made by that provider by mistake (emptyMistakeAccount): then the person may remove it and connect here.
import { PROVIDERS, SOCIAL_SERVICES, isSocialService } from './social-signin-page.mjs'
import { MICROSOFT_AUTHORIZE, MICROSOFT_SCOPE } from './microsoft-signin.mjs'

/** How long a connection request stays open (start → provider → finish, or the merge offer). */
export const CONNECT_MS = 10 * 60 * 1000
/** A session counts as recent this long after its sign-in, or after "Confirm it's you". */
export const RECENT_MS = 15 * 60 * 1000
const SKEW_MS = 60 * 1000

export const CONNECT_METHODS = Object.freeze({
  list: 'signInMethods.list',
  start: 'signInMethods.start',
  finish: 'signInMethods.finish',
  merge: 'signInMethods.merge',
  disconnect: 'signInMethods.disconnect',
  confirm: 'signInMethods.confirm',
})

// [method, calls, per milliseconds], per connection and per account.
export const CONNECT_RATE_LIMITS = Object.freeze([
  [CONNECT_METHODS.list, 30, 60_000],
  [CONNECT_METHODS.start, 10, 60_000],
  [CONNECT_METHODS.finish, 10, 60_000],
  [CONNECT_METHODS.merge, 10, 60_000],
  [CONNECT_METHODS.disconnect, 10, 60_000],
  [CONNECT_METHODS.confirm, 5, 60_000],
])

const nameOf = (service) => PROVIDERS[service]?.name || 'that provider'

// What people read. Plain words, US spelling, "sign-in method".
export const CONNECT_WORDS = Object.freeze({
  title: 'Connected sign-ins',
  lede: 'Sign in with Google, GitHub or Microsoft as well as your other ways in. The account you connect can use any email address.',
  connect: (service) => `Connect ${nameOf(service)}`,
  remove: (service) => `Remove ${nameOf(service)}`,
  notConnected: 'Not connected',
  connectedOn: (date) => `Connected ${date}`,
  connected: (service) => `${nameOf(service)} is connected. You can sign in with it from now on.`,
  already: (service) => `This ${nameOf(service)} account is already connected to your Slatebox account.`,
  removed: (service) => `${nameOf(service)} is removed. You can no longer sign in with it.`,
  removeTitle: (service) => `Remove ${nameOf(service)}?`,
  removeMessage: (service) => `You will no longer be able to sign in to Slatebox with ${nameOf(service)}. You can connect it again later.`,
  lastWayIn: 'This is your only way to sign in. Add a passkey or set a password before you remove it.',
  otherAccount: (service, email) => `This ${nameOf(service)} account already signs in to another Slatebox account${email ? ` (${email})` : ''}. Sign out and continue with ${nameOf(service)} to use that account, or remove ${nameOf(service)} from it there first.`,
  differentIdentity: (service) => `Your Slatebox account is already connected to another ${nameOf(service)} account. Remove that one first.`,
  mergeTitle: 'Remove the empty account?',
  mergeMessage: (service, date) => `This ${nameOf(service)} account made a separate Slatebox account${date ? ` on ${date}` : ''}, and nothing is in it: no slates, projects or presentations. Remove that empty account and connect ${nameOf(service)} here instead?`,
  mergeButton: (service) => `Remove it and connect ${nameOf(service)}`,
  merged: (service) => `The empty account is removed, and ${nameOf(service)} is connected here. You can sign in with it from now on.`,
  confirmTitle: 'Confirm it\'s you',
  confirmLede: 'For your security, confirm it\'s you before you change how you sign in.',
  confirmPassword: 'Confirm with password',
  confirmPasskey: 'Use a passkey',
  confirmEmail: 'Email me a sign-in link',
  confirmEmailSent: (email) => `Check ${email}: open the link within 15 minutes, then come back here.`,
  confirmed: 'Thanks. You can change your sign-in methods for the next 15 minutes.',
  // always shown, so the dialog is never a dead end (no password, no passkey here, no mail on this server)
  confirmSignInAgain: 'Or sign out and sign in again, then come back here within 15 minutes.',
  closed: (service) => `The ${nameOf(service)} window closed before you finished. Nothing changed.`,
  blocked: (service) => `Your browser blocked the ${nameOf(service)} window. Allow pop-ups for this site, or try again.`,
  ssoOnly: 'This Slatebox uses single sign-on, so other sign-in methods are not connected here.',
})

// Why a request is refused: code → words (the server throws these as Meteor.Error(code, words)).
export const CONNECT_REFUSALS = Object.freeze({
  'sign-in': 'Sign in first.',
  guest: 'Save your work first, then connect a sign-in method.',
  disabled: 'This account is turned off. Ask your administrator.',
  session: 'Sign in again from this browser, then try again.',
  'not-configured': 'That sign-in method is not set up on this server.',
  'sso-only': CONNECT_WORDS.ssoOnly,
  'confirm-first': 'Confirm it\'s you first.',
  'already-connected': 'That sign-in method is already connected. Remove it first to connect another account.',
  expired: 'That connection took too long or was already used. Try again.',
  'provider-error': 'The provider did not finish the sign-in. Try again.',
  'not-connected': 'That sign-in method is not connected.',
  'last-way-in': CONNECT_WORDS.lastWayIn,
  'wrong-password': 'That password is not right.',
  'no-password': 'This account has no password. Use a passkey or an emailed sign-in link.',
  'not-empty': 'That account is no longer empty, so it was not removed. Sign in to it to remove the sign-in method there.',
  busy: 'Something changed while connecting. Try again.',
})

// ---- the provider's authorize address (popup or redirect), with prompt=select_account ----

/** Google's, the way Meteor's google-oauth builds it (scopes email profile openid), plus select_account. */
export function googleAuthorizeUrl({ clientId, redirectUri, state }) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: ['email', ...PROVIDERS.google.scopes.filter((scope) => scope !== 'email')].join(' '),
    redirect_uri: redirectUri,
    state,
    prompt: 'select_account',
  })
  return `https://accounts.google.com/o/oauth2/auth?${params.toString()}`
}

/** GitHub's, the way Meteor's github-oauth builds it (scope user:email), plus select_account. */
export function githubAuthorizeUrl({ clientId, redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: clientId,
    scope: PROVIDERS.github.scopes.join(' '),
    redirect_uri: redirectUri,
    state,
    prompt: 'select_account',
  })
  return `https://github.com/login/oauth/authorize?${params.toString()}`
}

/** Microsoft's (the same as Continue with Microsoft, which already asks to select the account). */
export function microsoftConnectUrl({ clientId, redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    response_mode: 'query',
    redirect_uri: redirectUri,
    scope: MICROSOFT_SCOPE,
    state,
    prompt: 'select_account',
  })
  return `${MICROSOFT_AUTHORIZE}?${params.toString()}`
}

export function authorizeUrlFor(service, parts) {
  if (service === 'google') return googleAuthorizeUrl(parts)
  if (service === 'github') return githubAuthorizeUrl(parts)
  if (service === 'microsoft') return microsoftConnectUrl(parts)
  return null
}

/** Meteor's OAuth state, decoded (the tests and the spec check what the provider is sent). */
export function decodeState(state) {
  try {
    const text = typeof atob === 'function' ? atob(String(state)) : Buffer.from(String(state), 'base64').toString('binary')
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

// ---- the ways into an account ----

const hasPassword = (user) => {
  const password = user?.services?.password
  return Boolean(password?.bcrypt || password?.argon2 || password?.srp)
}

/** The providers this account is connected to (an id under services.<provider>). */
export const connectedProviders = (user) =>
  SOCIAL_SERVICES.filter((service) => user?.services?.[service]?.id !== undefined && user?.services?.[service]?.id !== null && user?.services?.[service]?.id !== '')

/**
 * Every way into an account today. emailLink: an emailed sign-in link works for it (a confirmed address,
 * this server can send mail, single sign-on not required): the server decides.
 * → { password, passkeys, sso, providers: [service], emailLink }
 */
export function waysIn(user, { passkeys = 0, emailLink = false } = {}) {
  return {
    password: hasPassword(user),
    passkeys: Number.isInteger(passkeys) && passkeys > 0 ? passkeys : 0,
    sso: Boolean(user?.services?.sso),
    providers: connectedProviders(user),
    emailLink: Boolean(emailLink),
  }
}

export const countWaysIn = (ways) =>
  (ways?.password ? 1 : 0) + (ways?.passkeys || 0) + (ways?.sso ? 1 : 0) + (ways?.providers?.length || 0) + (ways?.emailLink ? 1 : 0)

/** Whether this provider may be removed: it is connected, and another way in stays. */
export function mayDisconnect(service, ways) {
  if (!isSocialService(service) || !ways?.providers?.includes(service)) return false
  return countWaysIn(ways) - 1 >= 1
}

/**
 * Whether this session may change how the account signs in: its sign-in (the login token's `when`) or
 * its last "Confirm it's you" was within RECENT_MS. A time in the future (beyond a minute of clock
 * skew) does not count.
 */
export function isRecent({ tokenWhen = null, confirmedAt = null, now = Date.now(), windowMs = RECENT_MS } = {}) {
  const fresh = (value) => {
    const at = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Number.NaN
    return Number.isFinite(at) && at <= now + SKEW_MS && now - at <= windowMs
  }
  return fresh(tokenWhen) || fresh(confirmedAt)
}

/**
 * Whether another account holding a provider identity is an empty one made by that provider by mistake
 * (the person signed in with it once, instead of connecting it): nothing in it, and no other way in.
 * Only then may the person who just proved they control that provider account remove it.
 *   counts: { slates, projects, presentations, trash, integrations, certificates, classes, apiTokens, passkeys,
 *             walletMicros, admin }
 * → the reasons it is NOT empty ([] when it is).
 */
export function emptyMistakeAccount(other, service, counts = {}) {
  const reasons = []
  if (!other || typeof other !== 'object') return ['missing']
  if (other.isAnonymous) reasons.push('guest')
  if (other.isDisabled) reasons.push('disabled')
  if (other.signedUpWith !== service) reasons.push('not-made-by-provider')
  if (hasPassword(other)) reasons.push('password')
  if (other.services?.sso) reasons.push('sso')
  if (connectedProviders(other).some((name) => name !== service)) reasons.push('other-provider')
  if (other.orgId) reasons.push('team')
  if (counts.admin) reasons.push('admin')
  if (other.pro) reasons.push('pro')
  for (const key of ['slates', 'projects', 'presentations', 'trash', 'integrations', 'certificates', 'classes', 'apiTokens', 'passkeys']) {
    if ((counts[key] || 0) > 0) reasons.push(key)
  }
  if ((counts.walletMicros || 0) > 0) reasons.push('wallet')
  return reasons
}

/** "j•••@example.com": enough to recognize your own address, not to learn someone else's. */
export function maskEmail(email) {
  const value = typeof email === 'string' ? email.trim() : ''
  const at = value.lastIndexOf('@')
  if (at < 1) return ''
  return `${value[0]}•••${value.slice(at)}`
}

const dateText = (value) => {
  const at = value instanceof Date ? value : new Date(value)
  return Number.isNaN(at.getTime()) ? '' : at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
export const connectDate = dateText

// ---- the page's side of a connection under way by redirect (a phone, an installed app) ----
// The page leaves for the provider and comes back to /profile?tab=sign-in. It never uses Meteor's own
// redirect hand-off (OAuth.saveDataForRedirect), which would end in a login: it keeps the token here.

export const CONNECT_KEY = 'slatebox.connectSignIn'
export const CONNECT_RETURN = '/profile?tab=sign-in'

export function rememberConnect(storage, { service, token, now = Date.now() }) {
  if (!isSocialService(service) || typeof token !== 'string' || !token) return false
  try {
    storage?.setItem(CONNECT_KEY, JSON.stringify({ service, token, at: now }))
    return true
  } catch {
    return false
  }
}

/** The connection this tab sent to a provider, if still fresh (removed either way). */
export function takeConnect(storage, { now = Date.now() } = {}) {
  let raw = null
  try {
    raw = storage?.getItem(CONNECT_KEY)
    storage?.removeItem(CONNECT_KEY)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const entry = JSON.parse(raw)
    if (!isSocialService(entry?.service) || typeof entry.token !== 'string' || !entry.token) return null
    if (!Number.isFinite(entry.at) || now - entry.at > CONNECT_MS || entry.at > now + SKEW_MS) return null
    return { service: entry.service, token: entry.token }
  } catch {
    return null
  }
}

/** The words for how a connection ended (finish or merge's answer), with its severity. */
export function connectResultText(result, service) {
  if (result?.status === 'connected') return { text: result.merged ? CONNECT_WORDS.merged(service) : CONNECT_WORDS.connected(service), severity: 'success' }
  if (result?.status === 'already') return { text: CONNECT_WORDS.already(service), severity: 'info' }
  return null
}

/** The words of a refused request (a Meteor.Error from these methods), or a general line. */
export function connectErrorText(error) {
  if (error && typeof error.reason === 'string' && error.reason) return error.reason
  if (error && CONNECT_REFUSALS[error.error]) return CONNECT_REFUSALS[error.error]
  return 'That did not work. Try again.'
}

// ---- the deployed-app check's stand-in provider (never on app.slatebox.com) ----
// A real Google, GitHub or Microsoft round trip cannot be scripted (real accounts, two-factor). On a test
// server only, with SLATEBOX_PROBE_IDP=1, a probe may hand the server a made-up provider answer for a
// .invalid address through the same path a provider's return takes.
export const PROBE_METHOD = 'probe.signInMethods'
export function probeIdpAllowed({ env = {}, rootUrl = '' } = {}) {
  if (env.SLATEBOX_PROBE_IDP !== '1') return false
  let host = ''
  try { host = new URL(String(rootUrl)).hostname.toLowerCase() } catch { return false }
  if (!host || host === 'app.slatebox.com' || host.endsWith('.slatebox.team')) return false
  return true
}
// A made-up .invalid address of a disposable probe account. Never a guest's own address
// (guest-…@anonymous.slatebox.invalid, methods/users.js createGuestAccount): a guest is not a probe account.
export const probeAddress = (email) => typeof email === 'string' && /^[^\s@]+@[^\s@]+\.invalid$/i.test(email.trim()) &&
  !/@anonymous\.slatebox\.invalid$/i.test(email.trim())
// A stand-in identity's id: "probe-" and letters, never what a real provider gives (GitHub numbers,
// Google digits, Microsoft GUIDs), so a stand-in answer can never be a real person's provider account.
export const probeIdentityId = (id) => typeof id === 'string' && /^probe-[A-Za-z0-9_-]{6,64}$/.test(id)
