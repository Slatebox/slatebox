// OAuth 2.1 for the hosted MCP endpoint (MCP authorization spec, 2026-07-28): Slatebox is its
// own authorization server. The HTTP endpoints are the MCP SDK's handlers (routes.mjs); this is
// the provider behind them, the consent decision the app's page makes, and the metadata.
//
//   client     registered over RFC 7591 (oauthClients). A confidential client's secret is kept
//              as its SHA-256 only; routes.mjs hashes what the client sends before comparing.
//              Registration also answers a registration access token (RFC 7592, kept as its
//              SHA-256 only): DELETE registration_client_uri with it removes the client while it
//              has no live connection. An unused client is removed after a while anyway
//              (client-housekeeping.mjs, settings.oauth.unusedClientDays, 30 days by default).
//   request    one authorization request waiting for the person (oauthRequests, 10 minutes).
//   code       one authorization code (oauthCodes, by its hash, 2 minutes, used once).
//   token      a connection: one row in slateApiTokens, kind 'oauth', like a personal token
//              but bound to the /mcp resource (or /mcp/apps, the directory profile, when the
//              client asks for it), with a 1-hour access token and a 30-day refresh
//              token, both rotated on refresh. Revoking the row (the client's revoke, or
//              Disconnect in Profile → Developer) ends both.
//   first-party  a pre-registered public client (firstParty: the viewer app, viewer.mjs), never
//              registered over RFC 7591: it may ask for its own scopes only, and its tokens are
//              bound to its own resource (origin + resourcePath), never /mcp.
//   integration  a pre-registered confidential client (integrations: Zapier and Make, integrations.mjs),
//              the same as a first-party client but with a client secret, and a stable refresh
//              token that slides (rotateRefresh: false): a refresh returns the refresh token it was
//              sent and a new access token, and two refreshes racing get the same access token.
//              Off (an unknown client) until an administrator turns it on.
//   google     the address for Google's products (googleResource, /mcp/google, server/mcp/google.mjs), served only
//              while settings.mcp.google.enabled: a registered client may name it as its resource and is given
//              GOOGLE_SCOPES at most: whatever else it asks for is left out of the grant, not an error (RFC 6749 §3.3;
//              the token answer's scope says what was given). So is a request that names no resource and goes back to
//              one of Google's own redirect addresses (returnsToGoogle), whose token is for /mcp. A confidential
//              client's connection made either way keeps one sliding refresh token, as an integration's does (Google
//              asks a server not to rotate it); a public client's rotates like any other. Every other client's sign-in
//              is as it was, the setting on or off.
//   basic      with settings.oauth.basicClientAuth, a confidential client may send its id and secret as HTTP Basic
//              at the token and revocation endpoints (basic-auth.mjs, RFC 6749 §2.3.1), beside client_secret_post.
//
// Scopes are the personal-token scopes, and actions check them the same way. Only a signed-in
// account may authorize; a guest (anonymous) account never can.
/* eslint-disable no-underscore-dangle */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { API_TOKEN_SCOPES, HELD_SCOPES, hashApiToken } from '../api-token-core.mjs'
import { ClientHousekeepingError, UNUSED_CLIENT_DAYS, createClientHousekeeping } from './client-housekeeping.mjs'
import { isStudentAccount, STUDENT_APP_ASKS } from '../../imports/api/common/classroom.mjs'
import { withoutTrailingSlashes } from '../../imports/api/common/trailing-slashes.mjs'
import { namedTeam } from '../teams/named-team.mjs'

export const ACCESS_TOKEN_SECONDS = 60 * 60
export const REFRESH_TOKEN_SECONDS = 30 * 24 * 60 * 60
export const CODE_SECONDS = 2 * 60
export const REQUEST_SECONDS = 10 * 60
export const CONNECTED_APP_LIMIT = 25
// What a connecting agent is offered when it asks for nothing in particular (agent-slate-share-loop 2026-12-14): reading,
// editing, and inviting the person's team (slates:share), each one a box on the consent page the person may untick. PROD,
// 7 days: all 5 new connections held read and write only, so no agent could offer to bring the team in. Each new invite
// link is still held for the person to agree to (exec gate widens_access).
export const DEFAULT_SCOPES = ['slates:read', 'slates:write', 'slates:share']
// What the directory profile's tools (/mcp/apps, server/mcp/directory.mjs) can need: its metadata
// lists these only, and a request for /mcp/apps is given nothing else (givenAt).
export const DIRECTORY_SCOPES = Object.freeze(['slates:read', 'slates:write', 'slates:share', 'slates:delete'])
// What the address for Google's products (/mcp/google, server/mcp/google.mjs) takes: reading and editing, nothing that
// shares, deletes or administers. Its metadata lists these only, and a request for it is given no more than these.
export const GOOGLE_SCOPES = Object.freeze(['slates:read', 'slates:write'])
// Where Google's products take a person back to after a sign-in: the Gemini app (developers.google.com/connected-apps/mcp/oauth)
// and Gemini Enterprise (docs.cloud.google.com/gemini/enterprise/docs/connectors/custom-mcp-server/set-up-custom-mcp-server),
// both read 2026-12-22. Its sign-in guide says the console reads scopes_supported, which lists every permission here, and
// Gemini Enterprise names no resource unless its administrator adds one: so this is how such a request is known.
const GOOGLE_RETURNS = Object.freeze({
  'https://oauth-redirect.googleusercontent.com': /^\/[ra]\/./,
  'https://oauth-redirect-sandbox.googleusercontent.com': /^\/[ra]\/./,
  'https://oauth-redirect-test.googleusercontent.com': /^\/[ra]\/./,
  'https://vertexaisearch.cloud.google.com': /^\/oauth-redirect$/,
})
// Sign-in permissions an OpenID client may name when it registers. Slatebox has none of them: one of Google's that names
// them is registered with the rest, or with GOOGLE_SCOPES when it named nothing else (RFC 7591 §3.2.1: the answer says so).
const IDENTITY_SCOPES = new Set(['openid', 'email', 'profile'])
export function returnsToGoogle(redirectUri) {
  if (!URL.canParse(redirectUri)) return false
  const { origin, pathname } = new URL(redirectUri)
  return Object.hasOwn(GOOGLE_RETURNS, origin) && GOOGLE_RETURNS[origin].test(pathname)
}
// What a connection may be asked to add later, from Slatebox (Profile → Developer, "Update access", or the link a
// refusal hands the agent): the slate permissions only, and each still needs the person's Allow on the consent page.
// PROD 2026-12-16: every outside connection made before slates:share became a default held read and write only, so no
// agent could invite and slates.delete failed 9 of 9. Nothing is ever added without that Allow.
export const UPDATE_SCOPES = Object.freeze(['slates:read', 'slates:write', 'slates:share', 'slates:delete'])
// Where a connection's access is updated (DeveloperAccess.jsx reads update and allow).
export const updateAccessPath = (connectionId) => `/profile?tab=developer&update=${encodeURIComponent(connectionId)}`
export const REQUEST_ID = /^[0-9a-f]{32}$/
// Client ids Slatebox keeps for its own pre-registered clients: no registration takes one.
export const RESERVED_CLIENT_PREFIX = 'slatebox-'
// A stable-refresh connection (an integration) refreshed again this soon after its access token was
// made gets that same access token: two refreshes racing both succeed with one token.
export const REFRESH_RACE_MS = 60 * 1000
// Requests and codes are removed by a TTL index on purgeAt (a Date) a day after they were made.
const PURGE_AFTER_MS = 24 * 60 * 60 * 1000

export const OAUTH_PATHS = {
  authorize: '/oauth/authorize',
  token: '/oauth/token',
  register: '/oauth/register',
  revoke: '/oauth/revoke',
  consent: '/oauth/consent',
  resource: '/mcp',
  resourceMetadata: '/.well-known/oauth-protected-resource/mcp',
  // The directory profile (server/mcp/directory.mjs): the same server and sign-in, its own resource.
  directoryResource: '/mcp/apps',
  directoryResourceMetadata: '/.well-known/oauth-protected-resource/mcp/apps',
  // The address for Google's products (server/mcp/google.mjs), while settings.mcp.google.enabled.
  googleResource: '/mcp/google',
  googleResourceMetadata: '/.well-known/oauth-protected-resource/mcp/google',
}

export function oauthUrls(origin) {
  const at = new URL(origin).origin
  return {
    issuer: at,
    resource: at + OAUTH_PATHS.resource,
    resourceMetadata: at + OAUTH_PATHS.resourceMetadata,
    directoryResource: at + OAUTH_PATHS.directoryResource,
    directoryResourceMetadata: at + OAUTH_PATHS.directoryResourceMetadata,
    googleResource: at + OAUTH_PATHS.googleResource,
    googleResourceMetadata: at + OAUTH_PATHS.googleResourceMetadata,
    authorize: at + OAUTH_PATHS.authorize,
    token: at + OAUTH_PATHS.token,
    register: at + OAUTH_PATHS.register,
    revoke: at + OAUTH_PATHS.revoke,
    consent: OAUTH_PATHS.consent,
  }
}

// What is said in public of the scopes: those that wait are given to whoever asks, and named nowhere yet.
const told = (scopes) => scopes.filter((scope) => !HELD_SCOPES.includes(scope))

// RFC 9728.
// scopes: what the actions need (registry.neededScopes()), so a client can ask for every scope a
// tool uses at once; the token vocabulary when no registry is at hand.
export const protectedResourceMetadata = (urls, scopes = API_TOKEN_SCOPES) => ({
  resource: urls.resource,
  authorization_servers: [urls.issuer],
  scopes_supported: told(scopes),
  bearer_methods_supported: ['header'],
  resource_name: 'Slatebox',
  resource_documentation: 'https://docs.slatebox.com/developers/slateboxapi/terminal-and-agents/',
})

// How a client may authenticate at the token and revocation endpoints.
const clientAuthMethods = (basic) => ['none', 'client_secret_post', ...(basic ? ['client_secret_basic'] : [])]

// RFC 8414. basic: this server also takes a client's id and secret as HTTP Basic (settings.oauth.basicClientAuth).
export const authorizationServerMetadata = (urls, scopes = API_TOKEN_SCOPES, { basic = false } = {}) => ({
  issuer: urls.issuer,
  authorization_endpoint: urls.authorize,
  token_endpoint: urls.token,
  registration_endpoint: urls.register,
  revocation_endpoint: urls.revoke,
  response_types_supported: ['code'],
  response_modes_supported: ['query'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: clientAuthMethods(basic),
  revocation_endpoint_auth_methods_supported: clientAuthMethods(basic),
  scopes_supported: told(scopes),
  authorization_response_iss_parameter_supported: true,
  service_documentation: 'https://docs.slatebox.com/developers/slateboxapi/terminal-and-agents/',
})

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])
// eslint-disable-next-line no-script-url
const REFUSED_SCHEMES = new Set(['http:', 'https:', 'javascript:', 'data:', 'file:', 'vbscript:', 'blob:', 'about:', 'ws:', 'wss:', 'ftp:'])

// Where a client may send the person back: https anywhere, http only to this computer
// (RFC 8252 loopback), or an app's own scheme (cursor://, vscode://). Never a fragment.
export function allowedRedirect(value) {
  if (typeof value !== 'string' || value.length > 2000) return false
  let url
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.hash || value.includes('#')) return false
  if (url.protocol === 'https:') return Boolean(url.hostname)
  if (url.protocol === 'http:') return LOOPBACK.has(url.hostname)
  return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol) && !REFUSED_SCHEMES.has(url.protocol)
}

// /mcp?tools=all (server/mcp/endpoint.mjs) picks which tools /mcp lists, not another resource: a client that names
// the address it was given, with that option, asks for /mcp. Only that option, only alone, is set aside.
const LISTING = /\?tools=(?:core|all|off)$/i
const withoutListing = (value) => `${value}`.replace(LISTING, '')
// The listing option of an address's query ("?tools=all"), as the client wrote it, or '' for any other query. The
// endpoint's 401 and its protected resource metadata name the exact address a client connected to (RFC 9728 §3.3: a
// client that found the metadata through WWW-Authenticate checks that its resource is identical to that address),
// while a token for /mcp, or for any of these, opens all of them (sameResource).
export const listingQuery = (search) => (typeof search === 'string' && new RegExp(`^${LISTING.source}`, 'i').test(search) ? search : '')
// An address of ours is far shorter than 500 letters: a longer one is no resource of this server, and is not read.
const LONGEST_RESOURCE = 500
const sameResource = (a, b) => `${a}`.length <= LONGEST_RESOURCE && withoutTrailingSlashes(withoutListing(a)) === withoutTrailingSlashes(withoutListing(b))

// An error the consent page shows (code, message).
const consentError = (code, message) => Object.assign(new Error(message), { code })

// refreshFamily: one record per rotated refresh token, { _id: its SHA-256, tokenId, clientId,
// purgeAt }; never the token itself. Presenting any of them again ends the whole connection.
// firstParty: the pre-registered public clients, [{ clientId, name, redirects, scopes, defaultScopes?, resourcePath }].
// integrations: the pre-registered confidential clients (integrations.mjs createIntegrationClients):
// { client(clientId) → { clientId, name, consentName, redirects, scopes, defaultScopes, resourcePath,
// secretHash, refreshSeconds, rotateRefresh } or null when it is off }.
// offeredScopes: the scopes a token may hold on this server (the registry's neededScopes: no recipes:* or live:*
// on a server without the enterprise code), read per request; the whole vocabulary when not given.
// teamName(orgId) → what the consent page calls the person's team. teamRefusal({ userId, orgId }) → why an app connected before
// this person joined that team may not be allowed for it (words), or null.
// onEnded(): a connection was just ended here (server/connections forgets what it left).
// unusedClientDays: how long a registered client with no live connection is kept (client-housekeeping.mjs).
// google: whether this server serves /mcp/google (settings.mcp.google.enabled). basicAuth: whether a client may
// authenticate with HTTP Basic (settings.oauth.basicClientAuth). Both off unless given.
export function createOAuthCore({ clients, requests, codes, refreshFamily, apiTokens, users, origin, errors, google = false, basicAuth = false, firstParty = [], integrations = null, offeredScopes = () => API_TOKEN_SCOPES, onConnect = null, onEnded = () => {}, unusedClientDays = UNUSED_CLIENT_DAYS, teamName = async () => null, teamRefusal = async () => null, now = Date.now, randomBytesImpl = randomBytes }) {
  const urls = oauthUrls(origin)
  const random = (bytes) => randomBytesImpl(bytes)
  const seconds = () => Math.floor(now() / 1000)
  const own = new Map(firstParty.filter(Boolean).map((client) => [client.clientId, client]))
  const firstPartyOf = (clientId) => (typeof clientId === 'string' && own.has(clientId) ? own.get(clientId) : null)
  const reserved = (clientId) => typeof clientId === 'string' && clientId.startsWith(RESERVED_CLIENT_PREFIX)
  // An integration that is on, or null (off, or not one).
  const integrationOf = async (clientId) => (integrations && reserved(clientId) && !firstPartyOf(clientId) ? (await integrations.client(clientId)) || null : null)
  // Slatebox's own client for an id: a first-party app or an integration that is on.
  const knownOf = async (clientId) => firstPartyOf(clientId) || integrationOf(clientId)
  // A first-party client an operator can turn off (the phone app: active() is Admin › Phones):
  // checked when a sign-in starts, when its code is exchanged and at every refresh.
  const inactive = async (clientId) => {
    const first = firstPartyOf(clientId)
    return first?.active && !(await first.active()) ? first.inactiveMessage || `${first.name} is turned off on this server.` : null
  }
  const resourceOf = async (clientId) => {
    const client = await knownOf(clientId)
    return client ? urls.issuer + client.resourcePath : urls.resource
  }
  // What a registered client may ask a token for, and the only scopes each takes (none listed: all this server offers).
  const registeredResources = [urls.resource, urls.directoryResource, ...(google ? [urls.googleResource] : [])]
  const narrowScopes = (resource) => (resource === urls.directoryResource ? DIRECTORY_SCOPES : resource === urls.googleResource ? GOOGLE_SCOPES : null)
  // The resource a request is for: a registered client may name /mcp, /mcp/apps or, while it is served,
  // /mcp/google (none means /mcp); Slatebox's own clients their own resource only. null: a resource this server does not serve.
  const requestedResource = async (clientId, asked) => {
    const bound = await resourceOf(clientId)
    if (!asked) return bound
    const served = (await knownOf(clientId)) ? [bound] : registeredResources
    return served.find((resource) => sameResource(asked, resource)) || null
  }
  // The scopes a request is taken for, of those it asks. /mcp/apps gives DIRECTORY_SCOPES only; a client that asks there
  // for more (every scope the server's metadata lists, as Gemini CLI does when nothing names them) gets the ones it
  // gives, the rest left out (RFC 6749 §3.3), and the consent page and the token answer name what is given. A request
  // with none of them stays as it was asked, and is refused.
  const givenAt = (resource, scopes) => {
    const asked = (scopes || []).filter(Boolean)
    const given = resource === urls.directoryResource ? asked.filter((scope) => DIRECTORY_SCOPES.includes(scope)) : asked
    return given.length ? given : asked
  }
  const refreshSecondsOf = (client) => client?.refreshSeconds || REFRESH_TOKEN_SECONDS
  // Who keeps one sliding refresh token ({ secretHash, refreshSeconds? }), or null: an integration, or a registered
  // confidential client whose sign-in was one for Google (forGoogle, on its request, code and connection; 30 days from
  // its last use, as any connected app's). A refresh token that stays needs the client secret beside it (OAuth 2.1
  // §4.3.1), so a public client never gets one.
  const steadyOf = async (clientId, forGoogle) => {
    const integration = await integrationOf(clientId)
    if (integration) return integration.rotateRefresh === false ? integration : null
    if (!google || !forGoogle || reserved(clientId) || firstPartyOf(clientId)) return null
    const doc = await clients.findOneAsync({ _id: clientId }, { fields: { secretHash: 1 } })
    return doc?.secretHash ? { secretHash: doc.secretHash } : null
  }
  // A stable connection's access token, made from its refresh token, the access token's serial and
  // the integration's stored secret hash (server-side only): two refreshes racing make the same one,
  // and a refresh token alone (without the server's record) never yields an access token, so a
  // leaked refresh token still needs the client secret at the token endpoint.
  const stableAccess = (integration, refreshValue, serial) => {
    const mac = (label) => createHmac('sha256', `${integration?.secretHash || ''}:${refreshValue}`).update(`${label}:${serial}`).digest()
    const prefix = mac('prefix').subarray(0, 4).toString('hex')
    return { prefix, value: `sbo_${prefix}_${mac('access').toString('base64url')}` }
  }

  // ---- clients (RFC 7591) -----------------------------------------------------------------
  const clientsStore = {
    async getClient(clientId) {
      if (typeof clientId !== 'string' || clientId.length > 100) return undefined
      // A first-party client is never a registered one: no registration can take its id.
      const first = firstPartyOf(clientId)
      if (first)
        return {
          client_id: first.clientId,
          client_name: first.name,
          redirect_uris: [...first.redirects],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
          scope: first.scopes.join(' '),
        }
      // A reserved id is Slatebox's own: an integration that is on, or nobody (never a registered client).
      if (reserved(clientId)) {
        const integration = await integrationOf(clientId)
        if (!integration) return undefined
        return {
          client_id: integration.clientId,
          client_name: integration.name,
          redirect_uris: [...integration.redirects],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'client_secret_post',
          // The SDK compares the secret the client sends (hashed by routes.mjs) with this.
          client_secret: integration.secretHash,
          client_secret_expires_at: 0,
          scope: integration.scopes.join(' '),
        }
      }
      const doc = await clients.findOneAsync({ _id: clientId })
      if (!doc) return undefined
      const { _id, secretHash, registrationTokenHash, createdAt, ...metadata } = doc
      // The SDK compares the secret the client sends (hashed by routes.mjs) with this.
      return { ...metadata, client_id: _id, ...(secretHash && { client_secret: secretHash, client_secret_expires_at: 0 }) }
    },
    async registerClient(info) {
      const { InvalidClientMetadataError } = errors
      const redirects = info.redirect_uris || []
      if (!redirects.length || redirects.length > 10) throw new InvalidClientMetadataError('Give between 1 and 10 redirect_uris.')
      const refused = redirects.find((uri) => !allowedRedirect(uri))
      if (refused) throw new InvalidClientMetadataError(`redirect_uri ${String(refused).slice(0, 120)} is not allowed: use https, http on localhost, or an app scheme, without a fragment.`)
      const grants = info.grant_types || ['authorization_code', 'refresh_token']
      if (grants.some((grant) => !['authorization_code', 'refresh_token'].includes(grant)))
        throw new InvalidClientMetadataError('grant_types may be authorization_code and refresh_token.')
      const responses = info.response_types || ['code']
      if (responses.some((type) => type !== 'code')) throw new InvalidClientMetadataError('response_types may be code only.')
      const method = info.token_endpoint_auth_method ?? 'client_secret_post'
      if (!clientAuthMethods(basicAuth).includes(method))
        throw new InvalidClientMetadataError(`token_endpoint_auth_method may be ${basicAuth ? 'none, client_secret_post or client_secret_basic' : 'none or client_secret_post'}.`)
      const named = `${info.scope ?? ''}`.split(' ').filter(Boolean)
      const known = google && redirects.every(returnsToGoogle) ? named.filter((scope) => !IDENTITY_SCOPES.has(scope)) : named
      const scope = known.length === named.length ? info.scope : (known.length ? known : GOOGLE_SCOPES).join(' ')
      if (known.some((asked) => !API_TOKEN_SCOPES.includes(asked)))
        throw new InvalidClientMetadataError(`scope may name ${told(API_TOKEN_SCOPES).join(', ')}.`)
      const name = typeof info.client_name === 'string' && info.client_name.trim() ? info.client_name.trim().slice(0, 80) : 'An MCP app'
      const clientId = info.client_id || random(16).toString('hex')
      if (firstPartyOf(clientId) || reserved(clientId)) throw new InvalidClientMetadataError('That client_id is taken.')
      // RFC 7592: the token that lets this client remove its own registration (DELETE registration_client_uri).
      const registrationToken = `sbreg_${random(32).toString('base64url')}`
      const doc = {
        _id: clientId,
        client_name: name,
        redirect_uris: redirects,
        grant_types: grants,
        response_types: responses,
        token_endpoint_auth_method: method,
        ...(info.client_uri && { client_uri: `${info.client_uri}`.slice(0, 2000) }),
        ...(scope && { scope }),
        ...(info.software_id && { software_id: `${info.software_id}`.slice(0, 200) }),
        ...(info.software_version && { software_version: `${info.software_version}`.slice(0, 80) }),
        client_id_issued_at: info.client_id_issued_at ?? seconds(),
        createdAt: now(),
        // A public client (none) has no secret; the SDK made one for the others.
        ...(method !== 'none' && info.client_secret && { secretHash: hashApiToken(info.client_secret) }),
        registrationTokenHash: hashApiToken(registrationToken),
      }
      await clients.insertAsync(doc)
      const { _id, secretHash, registrationTokenHash, createdAt, ...metadata } = doc
      return {
        ...metadata,
        client_id: clientId,
        ...(method !== 'none' && info.client_secret && { client_secret: info.client_secret, client_secret_expires_at: 0 }),
        registration_access_token: registrationToken,
        registration_client_uri: `${urls.register}/${encodeURIComponent(clientId)}`,
      }
    },
  }

  // ---- tokens -------------------------------------------------------------------------------
  const mint = (kind) => {
    const prefix = random(4).toString('hex')
    return { prefix, value: `${kind}_${prefix}_${random(32).toString('base64url')}` }
  }

  function issued(doc, access, refresh, expiresIn = ACCESS_TOKEN_SECONDS) {
    return {
      access_token: access,
      token_type: 'Bearer',
      expires_in: expiresIn,
      refresh_token: refresh,
      scope: doc.scopes.join(' '),
    }
  }

  async function validAccount(userId) {
    const account = await users.findOneAsync({ _id: userId }, { fields: { _id: 1, isAnonymous: 1, isDisabled: 1, 'classroom.student': 1 } })
    return Boolean(account && !account.isAnonymous && !account.isDisabled && !isStudentAccount(account))
  }

  // The team a new access token acts for: the person's current team as they allow the app (decide; kept in the code,
  // so a change of team before the app takes the token changes nothing), null for a person in no team
  // (server/teams memberships.mjs tokenTeamRefusal).
  async function currentTeam(userId) {
    const account = await users.findOneAsync({ _id: userId }, { fields: { orgId: 1 } })
    return typeof account?.orgId === 'string' && account.orgId ? account.orgId : null
  }

  const saysNoTeam = (row) => typeof row.orgId !== 'string' || !row.orgId

  // The person's team for a connection made while they were in none: { id, name, why }, why being the team's rule against
  // it (words), or null when they are in no team.
  async function teamToAllow(userId) {
    const team = await teamShown(userId)
    return team && { ...team, why: (await teamRefusal({ userId, orgId: team.id })) || null }
  }

  // The team the consent page names, and sends back with a yes (decide): { id, name }, or null for a person in no team.
  async function teamShown(userId) {
    const id = await currentTeam(userId)
    return id && { id, name: (await teamName(id)) || null }
  }

  // because: why it ended, for what the app left (connections/why.mjs); nothing for a reuse, which nobody meant
  const revokeWhere = async (selector, because = {}) => {
    const ended = await apiTokens.updateAsync({ ...selector, revokedAt: null }, { $set: { revokedAt: now(), ...because } })
    if (ended) onEnded()
    return ended
  }

  async function activeConnections(userId) {
    const rows = await apiTokens.find({ userId, kind: 'oauth', revokedAt: null }).fetchAsync()
    return rows.filter((row) => row.refreshExpiresAt > now()).length
  }

  // An integration's refresh: the refresh token stays (its expiry slides), the access token is new,
  // unless one was made within REFRESH_RACE_MS for the same scopes: then that one again, so refreshes
  // racing with one refresh token all succeed with the same access token, and none ends the connection.
  async function refreshStable(row, refreshValue, granted, integration) {
    const { InvalidGrantError } = errors
    const sameScopes = (a, b) => a.length === b.length && a.every((scope) => b.includes(scope))
    const answer = (current) => {
      const access = stableAccess(integration, refreshValue, current.accessSerial ?? 0)
      if (hashApiToken(access.value) !== current.tokenHash) return null
      return issued({ scopes: current.scopes }, access.value, refreshValue, Math.max(1, Math.floor((current.expiresAt - now()) / 1000)))
    }
    const recent = (current) => current.accessIssuedAt && now() - current.accessIssuedAt < REFRESH_RACE_MS && current.expiresAt > now() && sameScopes(current.scopes, granted)
    if (recent(row)) {
      const again = answer(row)
      if (again) return again
    }
    const serial = row.accessSerial ?? 0
    const access = stableAccess(integration, refreshValue, serial + 1)
    const updated = await apiTokens.updateAsync(
      { _id: row._id, refreshHash: row.refreshHash, accessSerial: serial, revokedAt: null },
      {
        $set: {
          prefix: access.prefix,
          tokenHash: hashApiToken(access.value),
          accessSerial: serial + 1,
          accessIssuedAt: now(),
          scopes: granted,
          expiresAt: now() + ACCESS_TOKEN_SECONDS * 1000,
          refreshExpiresAt: now() + refreshSecondsOf(integration) * 1000,
        },
      }
    )
    if (updated) return issued({ scopes: granted }, access.value, refreshValue)
    // Another refresh with this token got there first: the access token it made.
    const current = await apiTokens.findOneAsync({ _id: row._id })
    const theirs = current && !current.revokedAt && current.refreshHash === row.refreshHash && sameScopes(current.scopes, granted) ? answer(current) : null
    if (!theirs) throw new InvalidGrantError('The refresh token is not valid.')
    return theirs
  }

  // ---- the provider the SDK's handlers call -----------------------------------------------
  const provider = {
    get clientsStore() {
      return clientsStore
    },

    // After the SDK checked the client, the redirect and PKCE's presence: check the scopes and
    // the resource, keep the request, and send the person to the consent page.
    async authorize(client, params, res) {
      const { InvalidScopeError, InvalidTargetError } = errors
      const first = await knownOf(client.client_id)
      const resource = await requestedResource(client.client_id, params.resource?.href)
      // A request for Google's address, or one of Google's that names no address, is given GOOGLE_SCOPES at most: the
      // rest is left out here, before anything is refused, and the consent page and the token answer say what is left.
      const forGoogle = google && !first && (resource === urls.googleResource || (!params.resource && returnsToGoogle(params.redirectUri)))
      const asked = givenAt(resource, params.scopes).filter((scope) => !forGoogle || GOOGLE_SCOPES.includes(scope))
      const off = await inactive(client.client_id)
      if (off) throw new errors.AccessDeniedError(off)
      if (first) {
        // A first-party app asks for its own scopes only (none means its default ones, defaultScopes).
        const outside = asked.filter((scope) => !first.scopes.includes(scope))
        if (outside.length) throw new InvalidScopeError(`${first.name} may ask for ${first.scopes.join(', ')} only.`)
      }
      const offered = offeredScopes()
      const unknown = asked.filter((scope) => !offered.includes(scope))
      if (unknown.length) throw new InvalidScopeError(`Unknown scope ${unknown[0].slice(0, 40)}. Slatebox offers ${told(offered).join(', ')}.`)
      if (!resource) {
        const served = first ? [await resourceOf(client.client_id)] : registeredResources
        throw new InvalidTargetError(`This server issues tokens for ${served.join(' and ')} only.`)
      }
      const narrow = narrowScopes(resource)
      if (narrow) {
        const outside = asked.filter((scope) => !narrow.includes(scope))
        if (outside.length) throw new InvalidScopeError(`${resource} takes ${narrow.join(', ')} only, not ${outside[0].slice(0, 40)}.`)
      }
      const id = random(16).toString('hex')
      await requests.insertAsync({
        _id: id,
        clientId: client.client_id,
        redirectUri: params.redirectUri,
        codeChallenge: params.codeChallenge,
        scopes: asked.length ? [...new Set(asked)] : [...(first ? first.defaultScopes || first.scopes : forGoogle ? GOOGLE_SCOPES : DEFAULT_SCOPES)],
        state: params.state ?? null,
        resource,
        ...(forGoogle && { forGoogle }),
        createdAt: now(),
        expiresAt: now() + REQUEST_SECONDS * 1000,
        decidedAt: null,
        purgeAt: new Date(now() + PURGE_AFTER_MS),
      })
      res.redirect(302, `${urls.consent}?request=${id}`)
    },

    async challengeForAuthorizationCode(client, code) {
      const row = typeof code === 'string' ? await codes.findOneAsync({ _id: hashApiToken(code) }) : null
      if (!row || row.clientId !== client.client_id) throw new errors.InvalidGrantError('The authorization code is not valid.')
      return row.codeChallenge
    },

    async exchangeAuthorizationCode(client, code, _verifier, redirectUri, resource) {
      const { InvalidGrantError, InvalidTargetError } = errors
      const codeHash = hashApiToken(code)
      const row = await codes.findOneAsync({ _id: codeHash })
      if (!row || row.clientId !== client.client_id) throw new InvalidGrantError('The authorization code is not valid.')
      if (row.usedAt) {
        // A code used twice was copied: end what the first use issued (OAuth 2.1 §4.1.3).
        await revokeWhere({ codeHash })
        throw new InvalidGrantError('The authorization code was already used.')
      }
      if (row.expiresAt <= now()) throw new InvalidGrantError('The authorization code has expired.')
      // allowed on a server from before codes kept the team, minutes ago
      if (row.orgId === undefined) throw new InvalidGrantError('Slatebox was updated while this app was connecting. Connect it again.')
      if (redirectUri !== undefined && redirectUri !== row.redirectUri) throw new InvalidGrantError('redirect_uri does not match the authorization request.')
      if (resource && !sameResource(resource.href, row.resource)) throw new InvalidTargetError(`This code is for ${row.resource}.`)
      if (!(await codes.updateAsync({ _id: codeHash, usedAt: null }, { $set: { usedAt: now() } }))) {
        await revokeWhere({ codeHash })
        throw new InvalidGrantError('The authorization code was already used.')
      }
      if (!(await validAccount(row.userId))) throw new InvalidGrantError('The account that authorized this app is not available.')
      const offAtExchange = await inactive(client.client_id)
      if (offAtExchange) throw new InvalidGrantError(offAtExchange)
      const steady = await steadyOf(client.client_id, row.forGoogle)
      const stable = Boolean(steady)
      const refresh = mint('sbr')
      const access = stable ? stableAccess(steady, refresh.value, 0) : mint('sbo')
      const doc = {
        userId: row.userId,
        orgId: row.orgId,
        kind: 'oauth',
        name: (await clientsStore.getClient(client.client_id))?.client_name || 'An MCP app',
        clientId: client.client_id,
        prefix: access.prefix,
        tokenHash: hashApiToken(access.value),
        refreshHash: hashApiToken(refresh.value),
        refreshHashPrev: null,
        codeHash,
        // scopes are this access token's; grantedScopes what the person agreed to, which a
        // refresh may narrow for one access token but never shrinks (RFC 6749 §6).
        scopes: row.scopes,
        grantedScopes: row.scopes,
        resource: row.resource,
        ...(row.forGoogle && { forGoogle: true }),
        ...(row.leftOut && { leftOut: row.leftOut }),
        createdAt: now(),
        expiresAt: now() + ACCESS_TOKEN_SECONDS * 1000,
        refreshExpiresAt: now() + refreshSecondsOf(steady) * 1000,
        ...(stable && { stableRefresh: true, accessSerial: 0, accessIssuedAt: now() }),
        lastUsedAt: null,
        revokedAt: null,
      }
      await apiTokens.insertAsync(doc)
      // onConnect({ userId, client }): a new connection was made (the growth funnel's agent door, agent-slates-opened
      // 2026-12-13). Never waited on, and nothing it throws reaches the token response. Not for a code the person's browser
      // asked not to be tracked on (quiet: Do Not Track or Global Privacy Control at the consent).
      if (onConnect && row.quiet !== true) Promise.resolve().then(() => onConnect({ userId: doc.userId, client: doc.name })).catch(() => {})
      return issued(doc, access.value, refresh.value)
    },

    async exchangeRefreshToken(client, refreshToken, scopes, resource) {
      const { InvalidGrantError, InvalidScopeError, InvalidTargetError } = errors
      const refreshHash = hashApiToken(`${refreshToken}`)
      // Reuse of any refresh token already rotated away (OAuth 2.1 §4.3.1): someone else holds a
      // copy, so the whole connection ends: its access token and its current refresh token.
      const endConnection = async (tokenId) => {
        await revokeWhere({ _id: tokenId })
        throw new InvalidGrantError('The refresh token is not valid.')
      }
      const row = await apiTokens.findOneAsync({ refreshHash })
      if (!row) {
        const used = await refreshFamily.findOneAsync({ _id: refreshHash })
        if (used && used.clientId === client.client_id) await endConnection(used.tokenId)
        // Rows rotated before the family record existed keep the one previous hash.
        const copied = await apiTokens.findOneAsync({ refreshHashPrev: refreshHash })
        if (copied && copied.clientId === client.client_id) await endConnection(copied._id)
        throw new InvalidGrantError('The refresh token is not valid.')
      }
      if (row.kind !== 'oauth' || row.clientId !== client.client_id || row.revokedAt || row.refreshExpiresAt <= now())
        throw new InvalidGrantError('The refresh token is not valid.')
      if (resource && !sameResource(resource.href, row.resource)) throw new InvalidTargetError(`This token is for ${row.resource}.`)
      const grant = row.grantedScopes || row.scopes
      // One of Google's may repeat the list it first asked for: what was left out then is left out again.
      const named = givenAt(row.resource, scopes).filter((scope) => !row.forGoogle || grant.includes(scope))
      // So may any app: what the person left unticked is left out again. One that names nothing they granted is refused.
      const kept = named.filter((scope) => grant.includes(scope) || !row.leftOut?.includes(scope))
      const asked = kept.length ? kept : named
      if (asked.some((scope) => !grant.includes(scope))) throw new InvalidScopeError('A refresh may not add scopes the person did not grant.')
      if (!(await validAccount(row.userId))) throw new InvalidGrantError('The account that authorized this app is not available.')
      const offAtRefresh = await inactive(client.client_id)
      if (offAtRefresh) throw new InvalidGrantError(offAtRefresh)
      if (row.stableRefresh) {
        const steady = await steadyOf(client.client_id, row.forGoogle)
        // The integration (or /mcp/google) was turned off: its connections stop refreshing until it is on again.
        if (!steady) throw new InvalidGrantError('The refresh token is not valid.')
        return refreshStable(row, `${refreshToken}`, asked.length ? grant.filter((scope) => asked.includes(scope)) : grant, steady)
      }
      // Claim this refresh token once: a second claim (two refreshes racing with one token) is
      // reuse. Mongo refuses a second record with the same _id.
      try {
        await refreshFamily.insertAsync({ _id: refreshHash, tokenId: row._id, clientId: row.clientId, usedAt: now(), purgeAt: new Date(now() + REFRESH_TOKEN_SECONDS * 1000) })
      } catch (error) {
        if (error?.code !== 11000) throw error
        await endConnection(row._id)
      }
      const access = mint('sbo')
      const refresh = mint('sbr')
      const granted = asked.length ? grant.filter((scope) => asked.includes(scope)) : grant
      const rotated = await apiTokens.updateAsync(
        { _id: row._id, refreshHash, revokedAt: null },
        {
          $set: {
            prefix: access.prefix,
            tokenHash: hashApiToken(access.value),
            refreshHash: hashApiToken(refresh.value),
            refreshHashPrev: refreshHash,
            scopes: granted,
            grantedScopes: grant,
            expiresAt: now() + ACCESS_TOKEN_SECONDS * 1000,
            refreshExpiresAt: now() + REFRESH_TOKEN_SECONDS * 1000,
          },
        }
      )
      if (!rotated) await endConnection(row._id)
      // The family lives as long as the connection can: each refresh moves every record's purge.
      await refreshFamily.updateAsync({ tokenId: row._id }, { $set: { purgeAt: new Date(now() + REFRESH_TOKEN_SECONDS * 1000) } }, { multi: true })
      return issued({ scopes: granted }, access.value, refresh.value)
    },

    // The SDK's interface; /mcp itself authenticates through api-token-core (audience-bound).
    async verifyAccessToken(token) {
      const row = await apiTokens.findOneAsync({ tokenHash: hashApiToken(`${token}`), revokedAt: null })
      if (!row || row.kind !== 'oauth' || row.expiresAt <= now()) throw new errors.InvalidTokenError('The access token is not valid.')
      return { token, clientId: row.clientId, scopes: row.scopes, expiresAt: Math.floor(row.expiresAt / 1000), resource: new URL(row.resource) }
    },

    // RFC 7009: either token ends the connection; unknown tokens and other clients' are ignored.
    // (The app's own doing: nothing says why, so what it left waits, connections/why.mjs.)
    async revokeToken(client, request) {
      const hash = hashApiToken(`${request.token}`)
      const row = (await apiTokens.findOneAsync({ tokenHash: hash })) || (await apiTokens.findOneAsync({ refreshHash: hash }))
      if (row && row.kind === 'oauth' && row.clientId === client.client_id) await revokeWhere({ _id: row._id })
    },
  }

  // ---- updating a connection's access (the person's Allow, on the same consent page) ---------------
  // A connection is the person's own oauth token row, still connected. Slatebox's own clients (first-party apps and
  // integrations, reserved ids) ask for their own fixed scopes, so they are never offered more here.
  async function connectionOf(userId, connectionId) {
    if (typeof userId !== 'string' || !userId || typeof connectionId !== 'string' || !connectionId || connectionId.length > 64) return null
    const row = await apiTokens.findOneAsync({ _id: connectionId, userId, kind: 'oauth', revokedAt: null })
    return row && row.refreshExpiresAt > now() && !reserved(row.clientId) ? row : null
  }
  const heldBy = (row) => row.grantedScopes || row.scopes || []
  // What this connection may still be asked for: UPDATE_SCOPES this server offers that it does not hold, and for a
  // /mcp/apps or /mcp/google connection only what that address takes (narrowScopes). A connection made in a sign-in for
  // Google that named no address (forGoogle) is held to GOOGLE_SCOPES here too.
  const addableTo = (row) => {
    const offered = offeredScopes()
    const held = heldBy(row)
    const narrow = row.forGoogle ? GOOGLE_SCOPES : narrowScopes(row.resource)
    return UPDATE_SCOPES.filter((scope) => offered.includes(scope) && !held.includes(scope) && (!narrow || narrow.includes(scope)))
  }

  // The person's connections that lack a default permission they may add, or that were made while the person was in no
  // team: [{ id, name, missing, team }], for the notices in Profile → Developer. team: teamToAllow, only on the latter.
  async function connectionsMissingAccess(userId) {
    if (typeof userId !== 'string' || !userId) return []
    const rows = await apiTokens.find({ userId, kind: 'oauth', revokedAt: null }).fetchAsync()
    const mine = rows.filter((row) => row.refreshExpiresAt > now() && !reserved(row.clientId))
    const team = mine.some(saysNoTeam) ? await teamToAllow(userId) : null
    return mine
      .map((row) => ({ id: row._id, name: row.name, missing: addableTo(row).filter((scope) => DEFAULT_SCOPES.includes(scope)), ...(team && saysNoTeam(row) && { team }) }))
      .filter((row) => row.missing.length || row.team)
  }

  // Starts an update: a request the consent page shows (/oauth/consent?request=<id>), for the scopes asked
  // (none: the default ones it lacks), narrowed to what the connection may add. Nothing changes until the Allow.
  // teamId: instead, for the team the page shows, a connection made while the person was in none.
  async function requestUpdate({ user, connectionId, scopes, teamId }) {
    if (!user?._id) throw consentError('sign_in_required', 'Sign in to Slatebox to update an app.')
    if (user.isAnonymous) throw consentError('guest_account', 'Guest accounts cannot connect apps. Create an account or sign in first.')
    if (isStudentAccount(user)) throw consentError('classroom_blocked', STUDENT_APP_ASKS)
    const row = await connectionOf(user._id, connectionId)
    if (!row) throw consentError('not_connected', 'That app is not connected to your account. Connect it again from the app.')
    if (teamId !== undefined) return askedOf(user, row, { scopes: [], forTeam: await allowedTeam(user._id, row, teamId) })
    const addable = addableTo(row)
    const asked = Array.isArray(scopes) && scopes.length ? addable.filter((scope) => scopes.includes(scope)) : addable.filter((scope) => DEFAULT_SCOPES.includes(scope))
    if (!asked.length) {
      // Asked by name for a permission it lacks that Slatebox does not add here (not a slate permission, or past
      // what /mcp/apps takes): say so, never that it already has it.
      const held = heldBy(row)
      if (Array.isArray(scopes) && scopes.some((scope) => !held.includes(scope)))
        throw consentError('not_offered', `${row.name} can't be given that permission here.`)
      throw consentError('nothing_to_add', `${row.name} already has that access.`)
    }
    return askedOf(user, row, { scopes: asked })
  }

  // The team this connection may be allowed for now, or a refusal: the one the page named, while it is the person's
  // current one, the connection says none yet, and the team's own rule lets it.
  async function allowedTeam(userId, row, teamId) {
    const orgId = namedTeam(await currentTeam(userId), teamId, { refuse: consentError, here: true })
    if (!orgId || !saysNoTeam(row)) throw consentError('nothing_to_add', `There is no team to allow ${row.name} for.`)
    const why = await teamRefusal({ userId, orgId })
    if (why) throw consentError('policy_blocked', why)
    return orgId
  }

  async function askedOf(user, row, more) {
    const id = random(16).toString('hex')
    await requests.insertAsync({
      _id: id,
      kind: 'update',
      ownerId: user._id,
      tokenId: row._id,
      clientId: row.clientId,
      redirectUri: null,
      codeChallenge: null,
      ...more,
      state: null,
      resource: row.resource,
      createdAt: now(),
      expiresAt: now() + REQUEST_SECONDS * 1000,
      decidedAt: null,
      purgeAt: new Date(now() + PURGE_AFTER_MS),
    })
    return { requestId: id, consentPath: `${urls.consent}?request=${id}` }
  }

  // Only the person who started it sees it, and only while the connection is still there.
  async function describeUpdate(request, userId) {
    if (!userId || request.ownerId !== userId) return null
    const row = await connectionOf(userId, request.tokenId)
    if (!row) return null
    const team = request.forTeam ? await teamToAllow(userId) : null
    // (in another team by now: this was asked for the one before)
    if (request.forTeam && team?.id !== request.forTeam) return null
    return { client: { name: row.name }, update: true, ...(team && { forTeam: true, team }), held: heldBy(row), scopes: request.scopes, expiresAt: request.expiresAt }
  }

  // Allow adds the chosen scopes to what the person granted and to the current access token, so the agent's next
  // call works; a refresh keeps them (grantedScopes). Deny changes nothing. Either way back to Profile → Developer.
  async function decideUpdate(request, { user, allow, scopes, teamId }) {
    const notWaiting = () => consentError('not_pending', 'This request is no longer waiting. Start again from Profile → Developer.')
    if (request.ownerId !== user._id) throw notWaiting()
    if (allow && request.forTeam) {
      const row = await connectionOf(user._id, request.tokenId)
      if (!row) throw consentError('not_connected', 'That app is no longer connected. Connect it again from the app.')
      if ((await allowedTeam(user._id, row, teamId)) !== request.forTeam) throw notWaiting()
    }
    const granted = Array.isArray(scopes) ? request.scopes.filter((scope) => scopes.includes(scope)) : request.scopes
    if (allow && !request.forTeam && !granted.length) throw consentError('no_scopes', 'Choose at least one permission, or choose Not now.')
    if (!(await requests.updateAsync({ _id: request._id, decidedAt: null }, { $set: { decidedAt: now(), userId: user._id, allowed: Boolean(allow) } }))) throw notWaiting()
    const back = updateAccessPath(request.tokenId).replace(/&update=/, '&updated=')
    if (!allow) return { redirectTo: '/profile?tab=developer' }
    // from now on it acts for that team only (teams/memberships.mjs tokenTeamRefusal); one that got a team meanwhile keeps it
    if (request.forTeam) {
      await apiTokens.updateAsync({ _id: request.tokenId, userId: user._id, revokedAt: null, orgId: null }, { $set: { orgId: request.forTeam } })
      return { redirectTo: back }
    }
    // A refresh racing this rewrites the row (rotation): read it again and add to what it holds then.
    const add = async (tries) => {
      const row = await connectionOf(user._id, request.tokenId)
      if (!row) throw consentError('not_connected', 'That app is no longer connected. Connect it again from the app.')
      const grant = [...new Set([...heldBy(row), ...granted])]
      const current = [...new Set([...(row.scopes || []), ...granted])]
      if (await apiTokens.updateAsync({ _id: row._id, refreshHash: row.refreshHash, revokedAt: null }, { $set: { grantedScopes: grant, scopes: current } }))
        return { redirectTo: back }
      if (tries <= 1) throw consentError('try_again', 'The app was busy. Try Update access again.')
      return add(tries - 1)
    }
    return add(3)
  }

  // ---- the consent page -----------------------------------------------------------------------
  async function pending(requestId) {
    if (typeof requestId !== 'string' || !REQUEST_ID.test(requestId)) return null
    const request = await requests.findOneAsync({ _id: requestId })
    if (!request || request.decidedAt || request.expiresAt <= now()) return null
    return request
  }

  // What the page shows: the app's own name (unverified), where it sends the person back, the scopes.
  // A first-party client (the viewer app) is Slatebox's own: its consent name, marked verified, so the
  // page lists its read-only scopes instead of warning about an unchecked app.
  async function describeRequest(requestId, { userId = null } = {}) {
    const request = await pending(requestId)
    if (!request) return null
    if (request.kind === 'update') return describeUpdate(request, userId)
    const client = await clientsStore.getClient(request.clientId)
    if (!client) return null
    // Where the person goes back to: the host for a web address, the scheme for an app
    // (com.slatebox.viewer://oauth reads as com.slatebox.viewer, not as "oauth").
    const back = new URL(request.redirectUri)
    const web = back.protocol === 'https:' || back.protocol === 'http:'
    const redirectHost = (web && back.host) || back.protocol.replace(/:$/, '')
    const first = await knownOf(request.clientId)
    return {
      client: first
        ? { name: first.consentName || first.name, redirectHost, verified: true }
        : { name: client.client_name, redirectHost },
      scopes: request.scopes,
      expiresAt: request.expiresAt,
      // (not said to somebody who has not signed in: the page asks again once they have)
      ...(userId && { team: await teamShown(userId) }),
    }
  }

  // The person's answer. user is the signed-in account (null when signed out). scopes, when
  // given, narrows the request; it never adds to it. Returns where to send the browser.
  // teamId: the team the page showed as the person allowed the app (describeRequest): the connection acts for that one
  async function decide({ requestId, user, allow, scopes, teamId, quiet = false }) {
    if (!user?._id) throw consentError('sign_in_required', 'Sign in to Slatebox to connect this app.')
    if (user.isAnonymous) throw consentError('guest_account', 'Guest accounts cannot connect apps. Create an account or sign in first.')
    // (a no is taken from a student account too: it sends the app its refusal)
    if (allow && isStudentAccount(user)) throw consentError('classroom_blocked', STUDENT_APP_ASKS)
    const request = await pending(requestId)
    if (!request) throw consentError('not_pending', 'This request is no longer waiting. Start connecting again from the app.')
    if (request.kind === 'update') return decideUpdate(request, { user, allow, scopes, teamId })
    const granted = Array.isArray(scopes) ? request.scopes.filter((scope) => scopes.includes(scope)) : request.scopes
    if (allow && !granted.length) throw consentError('no_scopes', 'Choose at least one permission, or deny.')
    const orgId = allow ? namedTeam(await currentTeam(user._id), teamId, { refuse: consentError, here: true }) : null
    if (allow && (await activeConnections(user._id)) >= CONNECTED_APP_LIMIT)
      throw consentError('too_many_apps', `You have ${CONNECTED_APP_LIMIT} connected apps. Disconnect one in Profile → Developer first.`)
    if (!(await requests.updateAsync({ _id: request._id, decidedAt: null }, { $set: { decidedAt: now(), userId: user._id, allowed: Boolean(allow) } })))
      throw consentError('not_pending', 'This request is no longer waiting. Start connecting again from the app.')
    const back = new URL(request.redirectUri)
    if (request.state !== null) back.searchParams.set('state', request.state)
    back.searchParams.set('iss', urls.issuer)
    if (!allow) {
      back.searchParams.set('error', 'access_denied')
      back.searchParams.set('error_description', isStudentAccount(user) ? 'School accounts cannot connect apps.' : 'The person did not allow the app.')
      return { redirectTo: back.href }
    }
    const code = random(32).toString('base64url')
    await codes.insertAsync({
      _id: hashApiToken(code),
      clientId: request.clientId,
      userId: user._id,
      orgId,
      redirectUri: request.redirectUri,
      codeChallenge: request.codeChallenge,
      scopes: granted,
      // what the app asked for and the person did not tick: a refresh that repeats the app's own list leaves it out again
      ...(granted.length < request.scopes.length && { leftOut: request.scopes.filter((scope) => !granted.includes(scope)) }),
      resource: request.resource,
      ...(request.forGoogle && { forGoogle: true }),
      createdAt: now(),
      expiresAt: now() + CODE_SECONDS * 1000,
      usedAt: null,
      // the person's browser asked not to be tracked (Do Not Track, Global Privacy Control): no onConnect at the exchange
      ...(quiet === true && { quiet: true }),
      // A used code is kept a day, so a replay still finds it and ends what it issued.
      purgeAt: new Date(now() + PURGE_AFTER_MS),
    })
    back.searchParams.set('code', code)
    return { redirectTo: back.href }
  }

  // ---- registered clients nobody uses (client-housekeeping.mjs) ---------------------------------
  const housekeeping = createClientHousekeeping({ clients, apiTokens, requests, codes, days: unusedClientDays, reserved: (clientId) => reserved(clientId) || Boolean(firstPartyOf(clientId)), now })

  // RFC 7592 §2.3: a client removes its own registration with the registration access token it was given. An unknown
  // client and a wrong token get the same answer. Refused while it has a live connection or a sign-in in progress.
  // Throws ClientHousekeepingError (status, code).
  async function removeRegistered({ clientId, token }) {
    const refused = () => new ClientHousekeepingError(401, 'invalid_token', 'The registration access token is not valid for this client.')
    if (typeof clientId !== 'string' || !clientId || clientId.length > 100 || typeof token !== 'string' || !token || token.length > 200) throw refused()
    if (reserved(clientId) || firstPartyOf(clientId)) throw refused()
    const doc = await clients.findOneAsync({ _id: clientId }, { fields: { registrationTokenHash: 1 } })
    const want = Buffer.from(doc?.registrationTokenHash || '', 'utf8')
    const have = Buffer.from(hashApiToken(token), 'utf8')
    if (!doc?.registrationTokenHash || want.length !== have.length || !timingSafeEqual(want, have)) throw refused()
    return housekeeping.remove(clientId)
  }

  return { urls, google, basicAuth, provider, describeRequest, decide, connectionsMissingAccess, requestUpdate, housekeeping, removeRegistered }
}
