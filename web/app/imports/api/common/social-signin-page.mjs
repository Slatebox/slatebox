// "Continue with Google / GitHub / Microsoft": what a page needs of it, in every page's first load: the providers and
// their buttons' words, how a sign-in opens, and what this tab keeps while one is under way. The server's own rules (whose
// account an identity signs in to, what is kept of a provider's answer, how a provider is set up) are in social-signin.mjs,
// which hands on everything here too, so the server and the pages always read the same one. A page names this file, never
// that one (scripts/client-lazy-modules.test.mjs). No Meteor import, and nothing imported at all.

export const SOCIAL_SERVICES = Object.freeze(['google', 'github', 'microsoft'])
export const isSocialService = (service) => SOCIAL_SERVICES.includes(service)

// What signing in asks Google and Microsoft for: who the person is, nothing else (a student's school
// account included). Wider access, such as Google Drive, is asked for only when a person connects that
// integration, on its own consent (imports/api/common/education.mjs, scripts/education.test.mjs).
export const SIGN_IN_SCOPES = Object.freeze(['openid', 'email', 'profile'])

export const PROVIDERS = Object.freeze({
  google: Object.freeze({
    service: 'google', name: 'Google', label: 'Continue with Google',
    scopes: [...SIGN_IN_SCOPES],
    console: { label: 'Google Cloud console > APIs & Services > Credentials', url: 'https://console.cloud.google.com/apis/credentials' },
  }),
  github: Object.freeze({
    service: 'github', name: 'GitHub', label: 'Continue with GitHub',
    scopes: ['user:email'],
    console: { label: 'GitHub > Settings > Developer settings > OAuth Apps', url: 'https://github.com/settings/developers' },
  }),
  microsoft: Object.freeze({
    service: 'microsoft', name: 'Microsoft', label: 'Continue with Microsoft',
    scopes: [...SIGN_IN_SCOPES],
    console: { label: 'Microsoft Entra admin center > App registrations', url: 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade' },
  }),
})

/** How long after the live list is said to be here a provider the page was served with is still waited for. */
export const SERVED_WAIT_MS = 10000

/**
 * The buttons to show, in order. live: the providers this server's configuration has given the browser so far; served:
 * the ones the page came with. A served one whose own configuration is not here yet keeps its place (waiting: shown, not
 * pressable), until settled: from then on the live list is the whole answer.
 */
export const shownProviders = ({ live, served, settled }) => SOCIAL_SERVICES
  .map((service) => live.find((p) => p.service === service)
    || (!settled && served.some((p) => p.service === service) ? { ...PROVIDERS[service], waiting: true } : null))
  .filter(Boolean)

/**
 * Popup or redirect. configured: the provider's setting ('auto', the default, or 'popup' / 'redirect').
 * A phone, an installed app (PWA) and an in-app browser always go by redirect: popups there open a
 * new tab or nothing at all, and the sign-in never comes back.
 */
export function chooseLoginStyle(configured, { phone = false, standalone = false, inAppBrowser = false } = {}) {
  if (configured === 'redirect' || phone || standalone || inAppBrowser) return 'redirect'
  return 'popup'
}

/** Whether a user agent is an app's built-in browser (Facebook, Instagram, LinkedIn, ...): popups fail there. */
export const inAppBrowser = (userAgent) => /FBAN|FBAV|Instagram|LinkedInApp|Line\/|; wv\)|MicroMessenger|Twitter/i.test(String(userAgent || ''))

// ---- The page's side of a sign-in under way (imports/api/client/social-signin.js) ----
// A popup ends in this page; a redirect leaves it and comes back to a new one. Either way the page keeps,
// in this tab's session storage, which provider it started, the guest session to hand over afterwards
// (a guest's slates come with them: users.handOverGuest), and where to go next. Fresh for 15 minutes.

export const SOCIAL_START_KEY = 'slatebox.socialSignIn'
export const SOCIAL_START_MS = 15 * 60 * 1000

export function rememberSocialStart(storage, { service, guestToken = null, guest = false, next = '/', now = Date.now() }) {
  if (!isSocialService(service)) return false
  try {
    storage?.setItem(SOCIAL_START_KEY, JSON.stringify({ service, guestToken: typeof guestToken === 'string' && guestToken ? guestToken : null, ...(guest && { guest: true }), next: safeNext(next), at: now }))
    return true
  } catch {
    return false
  }
}

/** The sign-in this tab started, if it is still fresh (it is removed either way). */
export function takeSocialStart(storage, { now = Date.now() } = {}) {
  let raw = null
  try {
    raw = storage?.getItem(SOCIAL_START_KEY)
    storage?.removeItem(SOCIAL_START_KEY)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const entry = JSON.parse(raw)
    if (!isSocialService(entry?.service) || !Number.isFinite(entry.at) || now - entry.at > SOCIAL_START_MS || entry.at > now + 60000) return null
    return { service: entry.service, guestToken: typeof entry.guestToken === 'string' ? entry.guestToken : null, next: safeNext(entry.next) }
  } catch {
    return null
  }
}

/** The session this tab's last start would bring along, however long the provider took (without taking it), and whether the page
 * knew it for a guest's: { token, guest }. */
export function startedSession(storage) {
  try { const entry = JSON.parse(storage?.getItem(SOCIAL_START_KEY) || 'null'); return { token: entry?.guestToken || null, guest: entry?.guest === true } } catch { return { token: null, guest: false } }
}

/** Whether this tab has a fresh sign-in under way (without taking it). */
export function socialStartPending(storage, { now = Date.now() } = {}) {
  try {
    const entry = JSON.parse(storage?.getItem(SOCIAL_START_KEY) || 'null')
    return Boolean(entry && isSocialService(entry.service) && now - entry.at <= SOCIAL_START_MS)
  } catch {
    return false
  }
}

/** Only a path on this site: never another site's address. */
export function safeNext(next) {
  const value = typeof next === 'string' ? next : ''
  return value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') && value.length <= 2000 ? value : '/'
}

/** The words a failed sign-in shows, or null for one the person called off (closed the popup). */
export function socialErrorText(error, service) {
  const name = PROVIDERS[service]?.name || 'the provider'
  if (!error) return null
  const reason = typeof error.reason === 'string' ? error.reason : ''
  if (error.errorType === 'Accounts.LoginCancelledError' || /No matching login attempt found|cancel/i.test(reason || error.message || '')) return null
  if (error.error === 403 && reason) return reason
  if (/popup/i.test(error.message || '') && /block/i.test(error.message || '')) return `Your browser blocked the ${name} window. Allow pop-ups for this site, or try again.`
  return `Signing in with ${name} did not work. Try again, or sign in another way.`
}
