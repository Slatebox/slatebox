// An LTI 1.3 launch: the LMS starts a sign-in at /lti/login (OIDC third-party-initiated login), the
// tool sends the browser to the LMS's auth URL with a state and a nonce, and the LMS posts back an
// id_token to /lti/launch. Pure: no Meteor; the stores and the fetch are passed in.
//
// The state is HMAC-sealed (sso/oidc.mjs sealState: ten minutes) and carries the platform, the
// nonce and the hash of a random value set as a cookie at /lti/login. The launch must bring that
// cookie back (login CSRF). Inside an LMS frame with third-party cookies blocked it cannot: then the
// launch is not signed in, and the page offers to open Slatebox in a new tab, where a fresh login
// with the same start values runs first-party.
//
// The id_token is checked against the platform's published keys (JWKS, RS256 only): issuer,
// audience (and azp when there are several), expiry and issue time, the nonce (once only, stored
// until the token would expire), the deployment, the LTI version and message type.
import { randomBytes } from 'node:crypto'
import native from '../sso/native.cjs'
import { bindingFor, openState, sealState } from '../sso/oidc.mjs'
import { CLAIMS, LTI_VERSION, MESSAGE_TYPES, classRoleOf } from './claims.mjs'
import { LtiError, deploymentAllowed, platformFor, refuse } from './registrations.mjs'

const { jose } = native
export const STATE_COOKIE = 'slatebox_lti'
export const CLOCK_SKEW_S = 60
export const MAX_TOKEN_AGE_S = 10 * 60
const random = () => randomBytes(24).toString('base64url')

// The values a login start carries that a new-tab retry repeats.
const START_FIELDS = ['iss', 'login_hint', 'target_link_uri', 'lti_message_hint', 'client_id', 'lti_deployment_id']

/** Whether target_link_uri is one of this server's addresses (an LMS never sends people elsewhere through us). */
export function ownTarget(target, origin) {
  try {
    const url = new URL(String(target))
    return url.origin === new URL(origin).origin
  } catch {
    return false
  }
}

/**
 * Starts a launch. params: the LMS's login start (query or form). Answers { url, cookie } where url
 * is the LMS's auth URL to send the browser to and cookie the random value to set.
 */
export function beginLogin({ platforms, params, key, origin, now = Date.now() }) {
  const issuer = String(params?.iss || '')
  if (!issuer || !params?.login_hint) refuse(400, 'invalid_request', 'The LMS did not send who is signing in.')
  const platform = platformFor(platforms, { issuer, clientId: params.client_id ? String(params.client_id) : null })
  if (!platform) refuse(404, 'unknown_platform', 'This LMS is not registered with Slatebox. Ask your Slatebox administrator to add it.')
  const target = params.target_link_uri ? String(params.target_link_uri) : `${origin}/lti/launch`
  if (!ownTarget(target, origin)) refuse(400, 'invalid_request', 'The LMS asked to open an address outside Slatebox.')
  if (params.lti_deployment_id && !deploymentAllowed(platform, String(params.lti_deployment_id)))
    refuse(403, 'unknown_deployment', 'This LMS deployment is not registered with Slatebox.')
  const verifier = random()
  const nonce = random()
  const start = Object.fromEntries(START_FIELDS.filter((f) => params[f] !== undefined).map((f) => [f, String(params[f]).slice(0, 2000)]))
  const state = sealState(key, { at: now, p: platform._id, n: nonce, b: bindingFor(verifier), s: start })
  const url = new URL(platform.authLoginUrl)
  const query = {
    scope: 'openid',
    response_type: 'id_token',
    response_mode: 'form_post',
    prompt: 'none',
    client_id: platform.clientId,
    redirect_uri: target,
    login_hint: String(params.login_hint),
    state,
    nonce,
    ...(params.lti_message_hint && { lti_message_hint: String(params.lti_message_hint) }),
  }
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
  return { url: url.href, cookie: verifier, platformId: platform._id }
}

/** Opens a launch's state. Answers { platformId, nonce, binding, start } or null (forged or old). */
export function openLaunchState(key, state, now = Date.now()) {
  const data = openState(key, state, now)
  if (!data || typeof data.p !== 'string' || typeof data.n !== 'string' || typeof data.b !== 'string') return null
  return { platformId: data.p, nonce: data.n, binding: data.b, start: data.s || {} }
}

/** Whether the cookie the browser brought back is the one /lti/login set for this state. */
export const cookieMatches = (opened, cookie) => typeof cookie === 'string' && cookie.length > 0 && bindingFor(cookie) === opened.binding

/** The address of a fresh login with the same start values (the new-tab retry). */
export function retryUrl(origin, start) {
  const url = new URL(`${origin}/lti/login`)
  for (const field of START_FIELDS) if (start?.[field]) url.searchParams.set(field, start[field])
  return url.href
}

// ---- the platform's keys ----

const KEYS_TTL_MS = 10 * 60_000

/** A cache of each platform's JWKS, refetched when a token names a key it does not hold. */
export function createKeysetCache({ fetch, now = Date.now }) {
  const cache = new Map()
  async function load(url) {
    const res = await fetch(url, { headers: { accept: 'application/json' } })
    if (!res.ok) refuse(502, 'keys_unreadable', 'The LMS\'s keys could not be read.')
    const body = await res.json()
    if (!Array.isArray(body?.keys)) refuse(502, 'keys_unreadable', 'The LMS\'s key set is not a JWKS.')
    cache.set(url, { at: now(), keys: body })
    return body
  }
  return {
    async keysFor(url, kid) {
      const held = cache.get(url)
      if (held && now() - held.at < KEYS_TTL_MS && (!kid || held.keys.keys.some((k) => k.kid === kid))) return held.keys
      return load(url)
    },
  }
}

// ---- the id_token ----

const text = (value, max = 1000) => (typeof value === 'string' && value ? value.slice(0, max) : null)

/**
 * Checks a launch's id_token. opened: openLaunchState's answer. nonces: { use(nonce, expiresAt) }
 * → false when the nonce was seen already. Answers the launch (normalizeLaunch).
 */
export async function verifyLaunch({ idToken, opened, platforms, keysets, nonces, now = Date.now() }) {
  if (typeof idToken !== 'string' || idToken.length > 20000) refuse(400, 'invalid_request', 'The LMS sent no launch.')
  let header
  let claims
  try {
    header = jose.decodeProtectedHeader(idToken)
    claims = jose.decodeJwt(idToken)
  } catch {
    refuse(400, 'invalid_token', 'The launch could not be read.')
  }
  if (header.alg !== 'RS256') refuse(401, 'invalid_token', 'The launch is not signed with RS256.')
  const platform = (platforms || []).find((p) => p._id === opened.platformId && p.enabled !== false)
  if (!platform) refuse(404, 'unknown_platform', 'This LMS is no longer registered with Slatebox.')
  // the issuer and client the state was started for, before any key is fetched
  if (platformFor([platform], { issuer: claims.iss, clientId: null }) === null) refuse(401, 'invalid_token', 'The launch came from another issuer.')
  const keys = await keysets.keysFor(platform.keysetUrl, header.kid)
  let payload
  try {
    ;({ payload } = await jose.jwtVerify(idToken, jose.createLocalJWKSet(keys), {
      algorithms: ['RS256'],
      issuer: platform.issuer,
      audience: platform.clientId,
      clockTolerance: CLOCK_SKEW_S,
      maxTokenAge: MAX_TOKEN_AGE_S,
      currentDate: new Date(now),
    }))
  } catch (error) {
    if (error instanceof LtiError) throw error
    refuse(401, 'invalid_token', `The launch did not check out (${error?.code || 'signature'}).`)
  }
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (audiences.length > 1 && payload.azp !== platform.clientId) refuse(401, 'invalid_token', 'The launch names several audiences and Slatebox is not the authorized one.')
  if (payload.azp !== undefined && payload.azp !== platform.clientId) refuse(401, 'invalid_token', 'The launch was made for another tool.')
  if (payload.nonce !== opened.nonce) refuse(401, 'invalid_token', 'The launch does not belong to this sign-in.')
  if (!(await nonces.use(payload.nonce, new Date((payload.exp || now / 1000 + MAX_TOKEN_AGE_S) * 1000))))
    refuse(401, 'replayed', 'This launch was used already. Open it again from your LMS.')
  if (payload[CLAIMS.version] !== LTI_VERSION) refuse(400, 'invalid_token', 'Slatebox supports LTI 1.3 launches only.')
  const messageType = payload[CLAIMS.messageType]
  if (![MESSAGE_TYPES.resourceLink, MESSAGE_TYPES.deepLinking].includes(messageType)) refuse(400, 'unsupported_message', 'Slatebox does not take this kind of LTI message.')
  const deploymentId = payload[CLAIMS.deploymentId]
  if (!deploymentAllowed(platform, deploymentId)) refuse(403, 'unknown_deployment', 'This LMS deployment is not registered with Slatebox.')
  if (!text(payload.sub, 255)) refuse(400, 'anonymous', 'Slatebox needs to know who is launching. Anonymous launches are not supported.')
  if (!Array.isArray(payload[CLAIMS.roles])) refuse(400, 'invalid_token', 'The launch has no roles.')
  if (messageType === MESSAGE_TYPES.resourceLink && !text(payload[CLAIMS.resourceLink]?.id, 255)) refuse(400, 'invalid_token', 'The launch has no resource link.')
  if (messageType === MESSAGE_TYPES.deepLinking && !text(payload[CLAIMS.deepLinkingSettings]?.deep_link_return_url, 2000))
    refuse(400, 'invalid_token', 'The content picker launch has no return address.')
  return normalizeLaunch(payload, platform)
}

/** The launch as Slatebox keeps it: only what it uses. Names and email only when the LMS sent them. */
export function normalizeLaunch(payload, platform) {
  const context = payload[CLAIMS.context] || {}
  const link = payload[CLAIMS.resourceLink] || {}
  const ags = payload[CLAIMS.ags]
  const nrps = payload[CLAIMS.nrps]
  const dl = payload[CLAIMS.deepLinkingSettings]
  const custom = payload[CLAIMS.custom] && typeof payload[CLAIMS.custom] === 'object' ? payload[CLAIMS.custom] : {}
  return {
    platformId: platform._id,
    issuer: platform.issuer,
    clientId: platform.clientId,
    deploymentId: payload[CLAIMS.deploymentId],
    messageType: payload[CLAIMS.messageType],
    user: {
      sub: payload.sub,
      name: text(payload.name, 120),
      givenName: text(payload.given_name, 60),
      familyName: text(payload.family_name, 60),
      email: text(payload.email, 254)?.toLowerCase() || null,
    },
    role: classRoleOf(payload[CLAIMS.roles]),
    context: text(context.id, 255) ? { id: context.id, title: text(context.title, 200), label: text(context.label, 100) } : null,
    resourceLink: text(link.id, 255) ? { id: link.id, title: text(link.title, 200) } : null,
    target: text(custom.slatebox_target, 200),
    targetLinkUri: text(payload[CLAIMS.targetLinkUri], 2000),
    ags: ags && typeof ags === 'object'
      ? { scope: Array.isArray(ags.scope) ? ags.scope.filter((s) => typeof s === 'string') : [], lineItems: text(ags.lineitems, 2000), lineItem: text(ags.lineitem, 2000) }
      : null,
    nrps: text(nrps?.context_memberships_url, 2000) ? { url: nrps.context_memberships_url } : null,
    deepLinking: dl && typeof dl === 'object'
      ? {
        returnUrl: dl.deep_link_return_url,
        acceptTypes: Array.isArray(dl.accept_types) ? dl.accept_types : [],
        acceptMultiple: dl.accept_multiple !== false,
        acceptLineItem: dl.accept_lineitem !== false,
        ...(typeof dl.data === 'string' && { data: dl.data.slice(0, 4000) }),
        title: text(dl.title, 200),
      }
      : null,
    returnUrl: text(payload[CLAIMS.launchPresentation]?.return_url, 2000),
  }
}
