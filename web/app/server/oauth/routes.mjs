// The OAuth endpoints, mounted on the app's express: the MCP SDK's own handlers (authorize,
// token, register, revoke, metadata) over Slatebox's provider (core.mjs). The consent page
// itself is the app's /oauth/consent route; it answers through Meteor methods (meteor.js).
//
// handlers: { authorizationHandler, tokenHandler, clientRegistrationHandler, revocationHandler,
// metadataHandler } from @modelcontextprotocol/sdk/server/auth/handlers/*. The SDK's own limits are
// off: they fit one small office, and a vendor's connector calls for all of its customers from a few
// addresses. OAUTH_LIMITS take their place, counted by the caller's own address (address-limit.mjs).
import { createAddressLimit } from '../address-limit.mjs'
import { requestBucket } from '../metering/client-address.mjs'
import { API_TOKEN_SCOPES, hashApiToken } from '../api-token-core.mjs'
import { DIRECTORY_SCOPES, GOOGLE_SCOPES, OAUTH_PATHS, authorizationServerMetadata, listingQuery, protectedResourceMetadata } from './core.mjs'
import { basicClientAuth } from './basic-auth.mjs'
import { DEVICE_GRANT, DEVICE_PATHS, deviceErrorBody, regionFrom } from './device.mjs'

const QUARTER_HOUR = 15 * 60_000
const HOUR = 60 * 60_000
/**
 * Requests from one address, and from everyone, in one server process. authorize is a person's own browser.
 * token, revoke and register are called by the app, which for Claude, ChatGPT and other hosted agents means the
 * vendor's servers: each of their customers adds a registration, a token and an hourly refresh. Nothing these
 * take can be guessed (a code and a refresh token are 256 random bits, a code needs its PKCE verifier too), so
 * the limits bound the work, and register's the rows: an unused client is removed later (client-housekeeping.mjs).
 * The SDK's were, by address: authorize 100, token 50, revoke 50 in 15 minutes, register 20 an hour.
 */
export const OAUTH_LIMITS = Object.freeze({
  authorize: Object.freeze({ methods: ['GET', 'POST'], windowMs: QUARTER_HOUR, perAddress: 100, busy: 3000, everyone: 9000 }),
  token: Object.freeze({ methods: ['POST'], windowMs: QUARTER_HOUR, perAddress: 600, busy: 6000, everyone: 18000 }),
  revoke: Object.freeze({ methods: ['POST'], windowMs: QUARTER_HOUR, perAddress: 300, busy: 3000, everyone: 9000 }),
  register: Object.freeze({ methods: ['POST'], windowMs: HOUR, perAddress: 60, busy: 600, everyone: 1800 }),
})

// One route's limit, in front of the SDK's handler: the same answer the SDK gives past its own (RFC 6749's shape).
function limited({ methods, ...limit }) {
  const take = createAddressLimit(limit)
  return (req, res, next) => {
    if (!methods.includes(req.method)) return next()
    const taken = take(requestBucket(req))
    if (taken.ok) return next()
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Retry-After', String(taken.retryAfter))
    return res.status(429).json({ error: 'too_many_requests', error_description: 'Too many requests. Wait and try again.' })
  }
}

// Only the hash of a client secret is stored, so the secret a client sends is hashed before the
// SDK compares it with the stored one.
function hashClientSecret(express) {
  const form = express.urlencoded({ extended: false })
  return (req, res, next) =>
    form(req, res, (error) => {
      if (error) return next(error)
      if (req.body && typeof req.body.client_secret === 'string') req.body.client_secret = hashApiToken(req.body.client_secret)
      return next()
    })
}

const notFound = (_req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.status(404).json({ error: 'not_found', error_description: 'Nothing is published at this address.' })
}

// Device-code sign-in (device.mjs): the device authorization endpoint, and the device_code grant
// on the token endpoint, answered here before the SDK's token handler (which knows only
// authorization_code and refresh_token). address(req) is the caller's own address.
export function mountDeviceFlow(app, { express, device, address = requestBucket }) {
  const form = express.urlencoded({ extended: false, limit: '4kb' })
  const answer = (res, error) => {
    const { status, body, retryAfter } = deviceErrorBody(error)
    if (retryAfter !== undefined) res.setHeader('Retry-After', String(retryAfter))
    res.status(status).json(body)
  }
  app.post(DEVICE_PATHS.authorization, form, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    try {
      const body = req.body || {}
      res.json(await device.authorize({ clientId: body.client_id, scope: body.scope, label: body.device_label, ip: address(req), region: regionFrom(req.headers), binding: { signingKey: body.device_signing_key, origin: body.device_origin } }))
    } catch (error) {
      answer(res, error)
    }
  })
  app.use(OAUTH_PATHS.token, form, async (req, res, next) => {
    if (req.method !== 'POST' || req.body?.grant_type !== DEVICE_GRANT) return next()
    res.setHeader('Cache-Control', 'no-store')
    try {
      return res.json(await device.poll({ clientId: req.body.client_id, deviceCode: req.body.device_code }))
    } catch (error) {
      return answer(res, error)
    }
  })
}

export function mountOAuth(app, { express, handlers, core, rateLimit, scopes = undefined, device = undefined, address = undefined }) {
  const { authorizationHandler, tokenHandler, clientRegistrationHandler, revocationHandler, metadataHandler } = handlers
  const { provider, urls, google = false, basicAuth = false } = core
  // rateLimit: false turns the limits off (tests)
  const limit = { rateLimit: false }
  const limitOf = (name) => (rateLimit === false ? (_req, _res, next) => next() : limited({ name: `oauth ${name}`, ...OAUTH_LIMITS[name] }))

  const resourceMetadata = metadataHandler(protectedResourceMetadata(urls, scopes))
  // /mcp?tools=all's own metadata (/.well-known/oauth-protected-resource/mcp?tools=all, RFC 9728 §3.1: the query
  // follows the inserted well-known path) names that exact address as its resource; any other query, /mcp's.
  const listingMetadata = new Map()
  const mcpMetadata = (req, res, next) => {
    const query = listingQuery(new URL(req.originalUrl || req.url, urls.issuer).search)
    if (!query || req.path !== '/') return resourceMetadata(req, res, next)
    if (!listingMetadata.has(query)) listingMetadata.set(query, metadataHandler(protectedResourceMetadata({ ...urls, resource: urls.resource + query }, scopes)))
    return listingMetadata.get(query)(req, res, next)
  }
  // The directory profile's (/mcp/apps) first: the /mcp one is a prefix of its address.
  // It lists only the scopes its tools can need (DIRECTORY_SCOPES), of those this server offers.
  const directoryScopes = DIRECTORY_SCOPES.filter((scope) => (scopes || API_TOKEN_SCOPES).includes(scope))
  app.use(OAUTH_PATHS.directoryResourceMetadata, metadataHandler(protectedResourceMetadata({ ...urls, resource: urls.directoryResource }, directoryScopes)))
  // The address for Google's products (/mcp/google), only while this server serves it: its two scopes and nothing else.
  if (google) {
    const googleScopes = GOOGLE_SCOPES.filter((scope) => (scopes || API_TOKEN_SCOPES).includes(scope))
    app.use(OAUTH_PATHS.googleResourceMetadata, metadataHandler(protectedResourceMetadata({ ...urls, resource: urls.googleResource }, googleScopes)))
  }
  app.use(OAUTH_PATHS.resourceMetadata, mcpMetadata)
  app.use('/.well-known/oauth-protected-resource', (req, res, next) => (req.path === '/' ? resourceMetadata(req, res, next) : notFound(req, res)))
  app.use('/.well-known/oauth-authorization-server', (req, res, next) =>
    req.path === '/' ? next() : notFound(req, res)
  )
  app.use('/.well-known/oauth-authorization-server', metadataHandler(authorizationServerMetadata(urls, scopes, { basic: basicAuth })))
  // Any other OAuth or OpenID discovery address: a JSON 404 a client can read, not the app's page.
  app.use('/.well-known', (req, res, next) => (/^\/(oauth-|openid-)/.test(req.path) ? notFound(req, res) : next()))

  // The consent page is the app's own page; before it renders, forbid every frame (clickjacking),
  // beside the page's own script check (OAuthConsent.jsx).
  app.use(OAUTH_PATHS.consent, (req, res, next) => {
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'")
    next()
  })
  if (device) mountDeviceFlow(app, { express, device, ...(address && { address }) })
  app.use(OAUTH_PATHS.authorize, limitOf('authorize'), authorizationHandler({ provider, ...limit }))
  // Who the client is: the body's client_id and client_secret, or, with basicAuth, an HTTP Basic header (basic-auth.mjs).
  const clientAuth = [hashClientSecret(express), ...(basicAuth ? [basicClientAuth({ clientsStore: provider.clientsStore })] : [])]
  app.use(OAUTH_PATHS.token, limitOf('token'), ...clientAuth, tokenHandler({ provider, ...limit }))
  app.use(OAUTH_PATHS.revoke, limitOf('revoke'), ...clientAuth, revocationHandler({ provider, ...limit }))
  // RFC 7592 §2.3: DELETE registration_client_uri (/oauth/register/<client_id>) with the registration access token
  // removes the client, while it has no live connection (core.mjs removeRegistered): 204, or 401 / 409 as JSON.
  if (core.removeRegistered) {
    app.delete(`${OAUTH_PATHS.register}/:clientId`, async (req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      const header = typeof req.headers.authorization === 'string' ? req.headers.authorization : ''
      const token = /^Bearer\s+(\S+)$/i.exec(header)?.[1] || ''
      try {
        await core.removeRegistered({ clientId: req.params.clientId, token })
        res.status(204).end()
      } catch (error) {
        if (!error?.status || !error?.code) {
          res.status(500).json({ error: 'server_error', error_description: 'The app could not be removed. Try again.' })
          return
        }
        if (error.status === 401) res.setHeader('WWW-Authenticate', 'Bearer error="invalid_token"')
        res.status(error.status).json({ error: error.code, error_description: error.message })
      }
    })
  }
  // A registered client's secret does not lapse (0): clients do not re-register on their own.
  app.use(OAUTH_PATHS.register, limitOf('register'), clientRegistrationHandler({ clientsStore: provider.clientsStore, clientSecretExpirySeconds: 0, ...limit }))
}
