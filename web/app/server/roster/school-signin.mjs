// Signing in with Clever or ClassLink: the routes' logic, pure apart from the injected fetch,
// clock and stores. server/roster/meteor.js mounts it at /oauth/clever and /oauth/classlink (the
// redirect addresses registered with each vendor), with /oauth/clever/start and
// /oauth/classlink/start for the "Log in with ..." buttons.
//
// - The vendor apps (client id and secret) are entered in Admin › AI control › Integration apps
//   (enterprise/server/integration-apps.mjs, rows clever and classlink); until they are, every
//   route answers the "not set up yet" page and no button shows.
// - Started here (a button): a sealed state cookie names the tab's verifier hash and a nonce.
//   Started at the vendor (the Clever Portal, Instant Login, a LaunchPad tile): no state, as both
//   vendors document; the sign-in is still only to the roster identity the code proves.
// - A code is used once. The same code again (a replay from the history of a shared classroom
//   device, a leaked redirect) is refused, never a second ticket: a remembered answer would hand
//   the account to whoever replays the code, and the vendors treat codes as single use anyway.
// - A teacher whose account is not linked to their school yet gets a sealed, short-lived link hand-off: they sign
//   in with their school address and Classes links the school (rosters.linkAccount, which also checks that the
//   account holds the roster's address, confirmed). The hand-off is only for a sign-in this browser started here:
//   it stays in an HttpOnly cookie (meteor.js LINK_COOKIE), never in an address, and a launch the vendor started is
//   sent round once more through start, so the state cookie ties it to the browser.
// - Who signed in is matched to a roster identity by (source, district, roster id), never by an
//   email (Clever's email_verified is false by default). A new launch replaces whatever session
//   the browser had (shared classroom devices): the page signs out first, then in.
import { randomBytes } from 'node:crypto'
import { RosterError } from './model.mjs'
import { cleverSignInOf, CLEVER_API } from './clever.mjs'
import { classlinkAuthorizeUrl, classlinkFinishSignIn, CLASSLINK_ENDPOINTS } from './classlink.mjs'

export const SCHOOL_PROVIDERS = Object.freeze(['clever', 'classlink'])
/** The school sign-ins this server can offer: ClassLink, and Clever only when its switch is on. */
export const schoolProviders = ({ clever = false } = {}) => SCHOOL_PROVIDERS.filter((provider) => provider !== 'clever' || clever === true)
export const CALLBACK_PATHS = Object.freeze({ clever: '/oauth/clever', classlink: '/oauth/classlink' })
// Clever's OIDC endpoints (clever.com/.well-known/openid-configuration); settings.roster.clever may override.
export const CLEVER_ENDPOINTS = Object.freeze({
  authorize: 'https://clever.com/oauth/authorize',
  token: 'https://clever.com/oauth/tokens',
  userinfo: 'https://api.clever.com/userinfo',
  me: `${CLEVER_API}/v3.0/me`,
})
// a used code is remembered past the vendors' code lifetimes (well under ten minutes)
const CODE_MEMORY_MS = 10 * 60_000

export const redirectUriOf = (origin, provider) => `${String(origin).replace(/\/+$/, '')}${CALLBACK_PATHS[provider]}`

/** The vendor's sign-in address for a button press. */
export function authorizeUrl(provider, { clientId, redirectUri, state, endpoints = {} }) {
  if (provider === 'clever') {
    const e = { ...CLEVER_ENDPOINTS, ...endpoints }
    return `${e.authorize}?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, state, scope: 'openid profile email' })}`
  }
  return classlinkAuthorizeUrl({ clientId, redirectUri, state, endpoints: { ...CLASSLINK_ENDPOINTS, ...endpoints } })
}

/** Clever: the code for tokens (HTTP Basic, the exact redirect URI), then /v3.0/me (version pinned) and the id claims. */
export async function cleverFinishSignIn({ code, clientId, clientSecret, redirectUri, fetch, endpoints = {} }) {
  const e = { ...CLEVER_ENDPOINTS, ...endpoints }
  const res = await fetch(e.token, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}` },
    body: JSON.stringify({ code, grant_type: 'authorization_code', redirect_uri: redirectUri }),
  })
  if (!res.ok) throw new RosterError(400, 'clever_signin', 'Clever did not finish the sign-in. Open Slatebox from Clever again.')
  const tokens = await res.json()
  if (typeof tokens?.access_token !== 'string') throw new RosterError(400, 'clever_signin', 'Clever did not finish the sign-in.')
  const auth = { accept: 'application/json', authorization: `Bearer ${tokens.access_token}` }
  const [meRes, infoRes] = await Promise.all([fetch(e.me, { method: 'GET', headers: auth }), fetch(e.userinfo, { method: 'GET', headers: auth })])
  if (!meRes.ok) throw new RosterError(502, 'clever_signin', 'Clever did not say who signed in.')
  const me = await meRes.json()
  const claims = infoRes.ok ? await infoRes.json() : {}
  // the roster id is the v3 user id /me names (the multi-role user id the id_token's sub carries)
  const who = cleverSignInOf({ ...claims, sub: me?.data?.id || claims.sub, district: me?.data?.district || claims.district, user_type: me?.data?.type || claims.user_type }, me)
  if (!who) throw new RosterError(403, 'clever_signin', 'Clever did not say which district you are in.')
  return who
}

/**
 * The routes' work. deps:
 *   apps() → { clever: { clientId, clientSecret } | null, classlink: ... }   Admin › Integration apps
 *   fetch, now(), origin(), endpoints: { clever, classlink }
 *   sealState(data) → cookie text, openState(text) → data | null     (sso/oidc.mjs, the server's key)
 *   rosters                       the roster service (signInRostered)
 *   issueTicket(userId, binding)  a one-time sign-in ticket (sso/tickets.mjs)
 *   clever                        Clever's switch (vendor-apps.mjs cleverEnabled), off by default: while
 *                                 off, Clever is no sign-in at all (not offered, its routes not found)
 */
export function createSchoolSignIn({ apps, fetch, now = () => Date.now(), origin, endpoints = {}, sealState, openState, rosters, issueTicket, clever = false }) {
  const usedCodes = new Map()
  const providers = schoolProviders({ clever })
  const appOf = async (provider) => {
    const app = ((await apps()) || {})[provider]
    return app?.clientId && app?.clientSecret ? app : null
  }

  /** Which providers are set up (the sign-in page shows only their buttons). */
  async function available() {
    const out = []
    for (const provider of providers) if (await appOf(provider)) out.push(provider)
    return out
  }

  /** A button press: → { url, cookie } (the cookie holds the sealed state). */
  async function start(provider, { binding = null, next = '/classes' } = {}) {
    if (!providers.includes(provider)) throw new RosterError(404, 'not_found', 'No such school sign-in.')
    const app = await appOf(provider)
    if (!app) throw new RosterError(422, 'not_set_up', `${provider === 'clever' ? 'Clever' : 'ClassLink'} sign-in is not set up on this server yet.`)
    const state = randomBytes(18).toString('base64url')
    const cookie = sealState({ provider, state, binding, next: typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : '/classes', at: now() })
    return { url: authorizeUrl(provider, { clientId: app.clientId, redirectUri: redirectUriOf(origin(), provider), state, endpoints: endpoints[provider] }), cookie }
  }

  /**
   * The vendor's redirect: → { ticket, verifier?, next, role, roles } for the finishing page,
   * { link, next } when the account is not linked yet (to link once signed in), { restart: true } when that came from a
   * launch the vendor started (send the browser through start), or a refusal.
   *   query   { code, state? }
   *   cookie  the sealed state cookie, when a button started it
   */
  async function callback(provider, { query = {}, cookie = null } = {}) {
    if (!providers.includes(provider)) throw new RosterError(404, 'not_found', 'No such school sign-in.')
    const app = await appOf(provider)
    if (!app) throw new RosterError(422, 'not_set_up', 'This school sign-in is not set up on this server yet.')
    if (typeof query.error === 'string') throw new RosterError(400, 'vendor_refused', 'The sign-in was cancelled. Try again from your school portal.')
    const code = typeof query.code === 'string' && query.code.length <= 512 ? query.code : null
    if (!code) throw new RosterError(400, 'no_code', 'The sign-in did not finish. Open Slatebox from your school portal again.')
    let binding = null
    let next = '/classes'
    if (query.state !== undefined) {
      const opened = cookie ? openState(cookie) : null
      if (!opened || opened.provider !== provider || opened.state !== query.state) throw new RosterError(400, 'bad_state', 'The sign-in was started in another browser or took too long. Try again.')
      binding = opened.binding || null
      next = opened.next || next
    }
    for (const [key, at] of usedCodes) if (at + CODE_MEMORY_MS < now()) usedCodes.delete(key)
    const memoKey = `${provider}:${code}`
    if (usedCodes.has(memoKey)) throw new RosterError(400, 'code_used', 'This sign-in was already used. Open Slatebox from your school portal again.')
    usedCodes.set(memoKey, now())
    const redirectUri = redirectUriOf(origin(), provider)
    const who = provider === 'clever'
      ? await cleverFinishSignIn({ code, clientId: app.clientId, clientSecret: app.clientSecret, redirectUri, fetch, endpoints: endpoints.clever })
      : await classlinkFinishSignIn({ code, clientId: app.clientId, clientSecret: app.clientSecret, redirectUri, fetch, endpoints: { ...CLASSLINK_ENDPOINTS, ...(endpoints.classlink || {}) } })
    let signedIn
    try {
      signedIn = await rosters.signInRostered(who)
    } catch (error) {
      // not linked yet: a sealed hand-off for this browser, which must have started the sign-in here
      if (error?.code === 'link_account') return query.state === undefined ? { restart: true } : { link: sealState({ kind: 'link', who, at: now() }), next: '/classes' }
      throw error
    }
    // a vendor-started launch has no tab to bind: the ticket carries its own verifier in the fragment
    const verifier = binding ? null : randomBytes(32).toString('base64url')
    const ticket = await issueTicket(signedIn.userId, binding, verifier)
    return { ticket, ...(verifier && { verifier }), next: signedIn.roles.length > 1 ? '/classes?choose=1' : next, role: signedIn.role, roles: signedIn.roles }
  }

  /** The roster identity a link hand-off names (sealed by callback; openState refuses an old one), or null. */
  function openLink(sealed) {
    const data = typeof sealed === 'string' && sealed.length <= 4096 ? openState(sealed) : null
    return data?.kind === 'link' && data.who && providers.includes(data.who.source) ? data.who : null
  }

  return { available, start, callback, openLink }
}
