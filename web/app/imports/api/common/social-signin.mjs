// "Continue with Google / GitHub / Microsoft": the rules both sides share. No Meteor import: unit-tested
// with node (scripts/social-signin.test.mjs). The server side is server/social-signin/; the buttons are
// imports/ui/social/SocialSignIn.jsx.
//
// Sign-in goes through Meteor's accounts-oauth stack: accounts-google and accounts-github, and
// Microsoft through Meteor's own oauth/oauth2 packages with a small service of ours
// (server/social-signin/microsoft.js). An administrator enters each provider's client id and secret
// in Admin > Sign-in providers (the secret sealed in the database), or a self-hosted server sets them in
// settings.signInProviders or the environment. A provider shows its button only once it is set up.
//
// Which account a provider's identity signs in to (decideSocialAccount):
// 1. The account already linked to it (services.<provider>.id), found by Meteor itself.
// 2. Otherwise the account with the same email address, only when the provider says the address is
//    verified (and, for Google, still vouches for it: a Gmail address or one in the account's own Workspace
//    domain), the account is not a guest, not turned off, not linked to another identity at the
//    same provider, and Slatebox verified the address too unless nobody can use the account yet (an
//    invitation not accepted). Anyone can type any address into a new account, so an address
//    Slatebox never verified is no proof the account is the person's: they sign in once with an
//    emailed link (which verifies the address), and the provider links from then on.
// 3. Otherwise a new member account, with the provider's verified address. An address the provider
//    has not verified never links and never makes an account.
// Single sign-on comes first: under "SSO only" no provider signs in, and a team that requires single
// sign-on for its domain never lets its members (break-glass accounts included: they keep their
// password and passkeys, not a provider) or a new account at that domain in through a provider.

export const SOCIAL_SERVICES = Object.freeze(['google', 'github', 'microsoft'])
export const isSocialService = (service) => SOCIAL_SERVICES.includes(service)

// Microsoft's tenant of personal accounts (outlook.com, hotmail.com, live.com): Microsoft verifies their
// addresses itself.
export const MICROSOFT_CONSUMER_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad'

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

export const LOGIN_STYLES = Object.freeze(['auto', 'popup', 'redirect'])

/** Where the provider sends the person back: Meteor's oauth package answers /_oauth/<service>. */
export const redirectUriFor = (origin, service) => `${String(origin || '').replace(/\/+$/, '')}/_oauth/${service}`

const text = (value, max = 100) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const lower = (value) => text(value, 320).toLowerCase()
const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function splitName(name) {
  const full = text(name)
  if (!full) return { firstName: '', lastName: '' }
  const at = full.indexOf(' ')
  return at < 0 ? { firstName: full, lastName: '' } : { firstName: full.slice(0, at), lastName: full.slice(at + 1).trim() }
}

/**
 * The identity a provider's sign-in stands for, from Meteor's services.<service> data:
 * { service, id, email, emailVerified, firstName, lastName }.
 * - Google: its userinfo `email` and `verified_email`. Google verified a non-Gmail address once, when the
 *   Google account was made, and does not know whether it still belongs to that person (a work address
 *   kept on a personal Google account after leaving the company). Google's own advice: treat the address
 *   as authoritative only for a Gmail address or one in the account's Workspace domain (`hd`). Anything
 *   else can make a new account, never link to an existing one (emailAuthoritative).
 * - GitHub: the primary address of /user/emails when GitHub verified it; never the profile's public
 *   address alone (GitHub does not vouch for it).
 * - Microsoft (server/social-signin/microsoft.js): the ID token's `email`, verified for a personal
 *   account (the consumer tenant) or when Entra says the domain's owner verified it (the xms_edov claim).
 *   A work account's `email` without that is only what an administrator typed (the "nOAuth" lesson).
 */
export function socialIdentity(service, data = {}) {
  const base = { service, id: data?.id === undefined || data?.id === null ? '' : String(data.id), email: '', emailVerified: false, emailAuthoritative: false, firstName: '', lastName: '' }
  if (service === 'google') {
    const names = text(data.given_name) ? { firstName: text(data.given_name), lastName: text(data.family_name) } : splitName(data.name)
    const email = lower(data.email)
    const emailVerified = data.verified_email === true || data.email_verified === true
    const domain = email.slice(email.lastIndexOf('@') + 1)
    const hostedDomain = lower(data.hd)
    const emailAuthoritative = emailVerified && Boolean(domain) && (GOOGLE_MAIL_DOMAINS.includes(domain) || (Boolean(hostedDomain) && hostedDomain === domain))
    return { ...base, ...names, email, emailVerified, emailAuthoritative }
  }
  if (service === 'github') {
    const emails = Array.isArray(data.emails) ? data.emails : []
    const primary = emails.find((entry) => entry?.primary === true && entry?.verified === true && typeof entry.email === 'string')
    return { ...base, ...splitName(data.name || data.username), email: primary ? lower(primary.email) : '', emailVerified: Boolean(primary), emailAuthoritative: Boolean(primary) }
  }
  if (service === 'microsoft') {
    const consumer = data.tid === MICROSOFT_CONSUMER_TENANT
    const names = text(data.given_name) ? { firstName: text(data.given_name), lastName: text(data.family_name) } : splitName(data.name)
    const emailVerified = Boolean(lower(data.email)) && (consumer || data.xms_edov === true || data.xms_edov === 'true' || data.xms_edov === 1)
    return { ...base, ...names, email: lower(data.email), emailVerified, emailAuthoritative: emailVerified }
  }
  return base
}

const providerName = (service) => PROVIDERS[service]?.name || service
// Google's own mail domains: Google owns these addresses for as long as the Google account exists.
const GOOGLE_MAIL_DOMAINS = Object.freeze(['gmail.com', 'googlemail.com'])

export const WORDS = Object.freeze({
  noEmail: (service) => `${providerName(service)} did not share a verified email address with Slatebox. Verify an address with ${providerName(service)}, or sign in another way.`,
  unverifiedExisting: (service) => `An account with this address already exists, and ${providerName(service)} has not verified the address. Sign in with your password or an emailed sign-in link.`,
  notAuthoritative: (service) => `An account with this address already exists, and ${providerName(service)} cannot confirm the address is still yours. Sign in with your password or an emailed sign-in link.`,
  slateboxUnverified: (service) => `An account with this address already exists. Sign in once with an emailed sign-in link to confirm the address, then Continue with ${providerName(service)} works.`,
  otherIdentity: (service) => `This Slatebox account is already connected to another ${providerName(service)} account.`,
  disabled: 'This Slatebox account is turned off. Ask your team admin.',
  guest: 'This address belongs to a guest. Sign in another way.',
})

/** Can anyone get into this account today: a password, a saved session, an API token or a passkey? */
export function hasCredentials(user, { apiTokens = 0, passkeys = 0 } = {}) {
  const password = user?.services?.password
  return Boolean(password?.bcrypt || password?.argon2 || password?.srp) ||
    (user?.services?.resume?.loginTokens?.length || 0) > 0 ||
    apiTokens > 0 ||
    passkeys > 0
}

const ownsAddress = (user, email) =>
  (user?.emails || []).some((entry) => entry?.verified === true && String(entry.address || '').toLowerCase() === email)

/**
 * Which account an identity that no account is linked to yet signs in to.
 *   byEmail        the account with the identity's address (Accounts.findUserByEmail), or null
 *   apiTokens, passkeys  how many of those the byEmail account holds (for hasCredentials)
 * → { action: 'link', userId } | { action: 'create' } | { action: 'refuse', reason }
 * The single sign-on rules are the server's (socialSignInRefusal, newAccountRefusal): they run before
 * this links or makes anything.
 */
export function decideSocialAccount(identity, { byEmail = null, apiTokens = 0, passkeys = 0 } = {}) {
  const service = identity?.service
  if (!isSocialService(service) || !identity.id) return { action: 'refuse', reason: 'This sign-in could not be read. Try again.' }
  if (!identity.email || !ADDRESS.test(identity.email)) return { action: 'refuse', reason: WORDS.noEmail(service) }
  if (!identity.emailVerified) {
    return { action: 'refuse', reason: byEmail ? WORDS.unverifiedExisting(service) : WORDS.noEmail(service) }
  }
  if (!byEmail) return { action: 'create' }
  if (byEmail.isAnonymous) return { action: 'refuse', reason: WORDS.guest }
  if (identity.emailAuthoritative !== true) return { action: 'refuse', reason: WORDS.notAuthoritative(service) }
  if (byEmail.isDisabled) return { action: 'refuse', reason: WORDS.disabled }
  const linked = byEmail.services?.[service]?.id
  if (linked !== undefined && linked !== null && String(linked) !== identity.id) return { action: 'refuse', reason: WORDS.otherIdentity(service) }
  if (!ownsAddress(byEmail, identity.email) && hasCredentials(byEmail, { apiTokens, passkeys })) {
    return { action: 'refuse', reason: WORDS.slateboxUnverified(service) }
  }
  return { action: 'link', userId: byEmail._id }
}

/**
 * For Accounts.onCreateUser: what a new account made by a provider's sign-in starts with (its verified
 * address and name), from the user document Meteor is about to insert. null when it is not one.
 */
export function socialAccountFields(user) {
  const service = SOCIAL_SERVICES.find((name) => user?.services?.[name])
  if (!service) return null
  const identity = socialIdentity(service, user.services[service])
  if (!identity.email || !identity.emailVerified) return null
  return {
    emails: [{ address: identity.email, verified: true }],
    profile: { firstName: identity.firstName, lastName: identity.lastName },
    signedUpWith: service,
  }
}

/** The identity a new account about to be inserted came from, or null (for Accounts.validateNewUser). */
export function socialIdentityOfNewUser(user) {
  const service = SOCIAL_SERVICES.find((name) => user?.services?.[name])
  return service ? socialIdentity(service, user.services[service]) : null
}

// What is kept of a provider's answer on the account: who it is, never a token. Slatebox reads no
// Google, GitHub or Microsoft data after the sign-in, so the access, refresh and ID tokens are dropped.
const KEPT = Object.freeze({
  google: ['id', 'email', 'verified_email', 'hd', 'name', 'given_name', 'family_name', 'picture', 'locale'],
  github: ['id', 'email', 'username', 'name', 'avatar', 'emails'],
  microsoft: ['id', 'tid', 'oid', 'email', 'xms_edov', 'name', 'given_name', 'family_name', 'preferred_username'],
})

/** Drops everything but the kept fields from Meteor's serviceData, in place (Meteor stores that object). */
export function keepIdentityOnly(service, serviceData) {
  if (!serviceData || typeof serviceData !== 'object' || !KEPT[service]) return serviceData
  for (const key of Object.keys(serviceData)) {
    if (!KEPT[service].includes(key)) delete serviceData[key]
  }
  if (service === 'github' && Array.isArray(serviceData.emails)) {
    serviceData.emails = serviceData.emails.slice(0, 20).map((entry) => ({ email: entry?.email, primary: entry?.primary === true, verified: entry?.verified === true }))
  }
  return serviceData
}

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

// ---- Configuration: Admin > Sign-in providers, then settings, then the environment ----

const ENV_NAMES = Object.freeze({
  google: ['SLATEBOX_GOOGLE_CLIENT_ID', 'SLATEBOX_GOOGLE_CLIENT_SECRET'],
  github: ['SLATEBOX_GITHUB_CLIENT_ID', 'SLATEBOX_GITHUB_CLIENT_SECRET'],
  microsoft: ['SLATEBOX_MICROSOFT_CLIENT_ID', 'SLATEBOX_MICROSOFT_CLIENT_SECRET'],
})
export const envNamesFor = (service) => ENV_NAMES[service]

const style = (value) => (LOGIN_STYLES.includes(value) ? value : 'auto')

/**
 * A provider's client from the server's settings (settings.signInProviders.<service>: { clientId,
 * secret, loginStyle }) or, failing that, the environment (SLATEBOX_<SERVICE>_CLIENT_ID / _SECRET).
 * → { clientId, secret, loginStyle, source: 'settings' | 'env' } or null.
 */
export function configuredOutsideAdmin(service, settings = {}, env = {}) {
  const entry = settings?.signInProviders?.[service]
  if (entry && text(entry.clientId, 300) && text(entry.secret, 500)) {
    return { clientId: text(entry.clientId, 300), secret: text(entry.secret, 500), loginStyle: style(entry.loginStyle), source: 'settings' }
  }
  const [idName, secretName] = ENV_NAMES[service] || []
  if (idName && text(env?.[idName], 300) && text(env?.[secretName], 500)) {
    return { clientId: text(env[idName], 300), secret: text(env[secretName], 500), loginStyle: style(env[`SLATEBOX_${service.toUpperCase()}_LOGIN_STYLE`]), source: 'env' }
  }
  return null
}

/** A client id as pasted: refused when it is empty, too long, or has spaces in it. */
export function clientIdProblem(service, clientId) {
  const value = typeof clientId === 'string' ? clientId.trim() : ''
  if (!value) return 'Enter the client id.'
  if (value.length > 300 || /\s/.test(value)) return 'That does not look like a client id.'
  if (service === 'google' && !/\.apps\.googleusercontent\.com$/.test(value)) return 'A Google client id ends in .apps.googleusercontent.com.'
  if (service === 'microsoft' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return 'A Microsoft client id is the Application (client) ID, for example 1b2c3d4e-....'
  return null
}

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
