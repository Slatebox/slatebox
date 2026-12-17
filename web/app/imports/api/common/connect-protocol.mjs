// Slatebox Cloud Connect (owner, 2026-11-30; docs/cloud-connect.md): a self-hosted install paired with
// a Slatebox Cloud team, so its people can connect vendor accounts through Slatebox's registered apps
// and use the agent and Live listening paid by that Cloud team, with no keys of their own. The install
// stays self-hosted; everything it already does with its own keys and apps stays free and unchanged.
//
// The one protocol both sides read: paths, error codes, limits, the agent surfaces the model relay
// takes, the vendors the broker offers, what passes through Cloud, and the flags. MIT and pure: read
// by the browser (admin pages), the install (web/app/server/cloud-connect) and Cloud
// (enterprise/server/connect-hub), and tested without Meteor (scripts/connect-*.test.mjs).
//
// Phase 1 ships dark: every flag is off unless a setting says otherwise, on Cloud and on the install.
import { editionOf } from './edition.mjs'

export const CONNECT_NAME = 'Slatebox Cloud Connect'
// The device sign-in's scope (client 'slatebox-server', purpose 'connect'; server/oauth/device.mjs).
// A route scope: never an action scope, so no personal token, MCP tool or exec call carries it.
export const CONNECT_SCOPE = 'connect:pair'
// The audience every install assertion names: Cloud's own origin.
export const CONNECT_AUDIENCE = 'https://app.slatebox.com'

const V1 = '/connect/v1'
export const CONNECT_PATHS = Object.freeze({
  prefix: V1 + '/',
  installs: V1 + '/installs',
  self: V1 + '/installs/self',
  keys: V1 + '/installs/self/keys',
  status: V1 + '/status',
  usage: V1 + '/usage',
  oauthStart: V1 + '/oauth/start',
  handoff: V1 + '/oauth/handoff',
  grants: V1 + '/grants',
  subjects: V1 + '/subjects',
  // what the install serves so Cloud can confirm a public address is its own (installs.mjs verifyOrigin)
  wellKnown: '/.well-known/slatebox-connect',
  relayModels: V1 + '/relay/chat/completions',
  relayBase: V1 + '/relay',
  // Enterprise sockets live under /live/ (server/enterprise-loader.mjs SOCKET_PREFIX).
  relayListen: '/live/connect-listen',
  consent: '/connect/consent',
  // a self-hosted server's one-click upgrade and paid move (web/app/server/licenses/server-upgrade.mjs)
  upgradePrices: V1 + '/upgrade/prices',
  upgradeCheckout: V1 + '/upgrade/checkout',
  upgradeConfirm: V1 + '/upgrade/confirm',
  upgradeLicense: V1 + '/upgrade/license',
  upgradeSeats: V1 + '/upgrade/seats',
})
export const grantPath = (grantId, verb) => `${CONNECT_PATHS.grants}/${encodeURIComponent(grantId)}/${verb}`
export const subjectPath = (subject) => `${CONNECT_PATHS.subjects}/${encodeURIComponent(subject)}`

// Cloud's refusals ({ error: { code, message } }); the install turns each into words (connect-words.mjs).
export const CONNECT_ERRORS = Object.freeze({
  install_revoked: 'install_revoked',
  install_suspended: 'install_suspended',
  plan_required: 'plan_required',
  connect_cap: 'connect_cap',
  vendor_not_eligible: 'vendor_not_eligible',
  bad_assertion: 'bad_assertion',
  binding_mismatch: 'binding_mismatch',
  replay: 'replay',
  rate_limited: 'rate_limited',
  not_found: 'not_found',
  service_off: 'service_off',
  invalid_request: 'invalid_request',
})

export const CONNECT_LIMITS = Object.freeze({
  // assertions: a bad signature is counted against the address it came from, never the server it
  // names (anyone can name a server); past the limit that address waits, and three times in an hour
  // tells staff. A reused jti is refused (401) and locks nothing out.
  assertionSeconds: 60,
  clockSkewSeconds: 30,
  jtiTtlMs: 2 * 60_000,
  badSignaturesPerMinutePerAddress: 20,
  alertAfterLockouts: 3,
  // pairing
  installsPerTeam: 3,
  deviceStartsPerHourPerAddress: 5,
  pairingSeconds: 15 * 60,
  // the broker
  oauthStartsPerHourPerInstall: 30,
  oauthStartsPerHourPerSubject: 5,
  oauthStateMs: 10 * 60_000,
  handoffMs: 2 * 60_000,
  grantsPerActiveSubject: 2,
  refreshesPerHourPerGrant: 12,
  // the model relay
  modelRequestsPerMinutePerInstall: 60,
  modelRequestsPerMinutePerSubject: 10,
  maxRequestBytes: 2 * 1024 * 1024,
  // the hold for a request: its input estimated from its size (a token is about 4 characters) and
  // the most it may answer (RELAY_OUTPUT_TOKENS)
  bytesPerInputToken: 3,
  // the upstream model: the answer must start within relayConnectMs, and stream with no gap longer
  // than relayIdleMs; nothing caps a long answer that keeps streaming but the output tokens
  relayConnectMs: 30_000,
  relayIdleMs: 60_000,
  // spending: a team with no ceiling of its own gets this one (staff may change it), below Cloud's
  // own day for all of Connect; staff hear when Cloud's day is this full
  teamMicrosPerDayDefault: 10_000_000,
  cloudMicrosPerDayDefault: 50_000_000,
  cloudDayAlertPercent: 80,
  // the listen relay
  streamsPerInstall: 2,
  streamsPerTeam: 4,
  // lifecycle
  expireAfterDays: 90,
  // an access token handed to an install lives at most this long (the eligibility rule)
  maxInstallAccessTtlSec: 12 * 60 * 60,
  // renewing through Cloud when it cannot be reached: from 30 s up to 10 minutes
  renewBackoffMs: Object.freeze([30_000, 60_000, 120_000, 300_000, 600_000]),
  // a Disconnect Cloud did not hear is retried for this long, then given up (the keys are gone anyway)
  pendingDeleteDays: 7,
  // a vendor connection removed here while Cloud could not be reached: its revoke is retried for this
  // long, then Cloud is told to forget it (a signed forget, which needs no grantKey)
  pendingRevokeDays: 7,
})

// The most a relay request may answer, per agent feature (max_tokens and max_completion_tokens are
// clamped to it, and set to it when missing), so its hold covers it.
export const RELAY_OUTPUT_TOKENS = Object.freeze({
  generation: 8000,
  workshop: 4000,
  'lane-chat': 2000,
  'map-chat': 2000,
  shape: 2000,
  welcome: 1000,
  'live.build': 4000,
})

// The agent features the model relay takes (`model: "slatebox:<surface>"`). Cloud's own binding for
// that surface picks the real model; nothing else is a model name the relay knows.
export const CONNECT_SURFACES = Object.freeze(['generation', 'workshop', 'lane-chat', 'map-chat', 'shape', 'welcome', 'live.build'])
export const RELAY_MODEL_PREFIX = 'slatebox:'
export const surfaceOfModel = (model) => {
  if (typeof model !== 'string' || !model.startsWith(RELAY_MODEL_PREFIX)) return null
  const surface = model.slice(RELAY_MODEL_PREFIX.length)
  return CONNECT_SURFACES.includes(surface) ? surface : null
}

// The vendors the broker may offer. custody 'install': the access token is handed to the install
// (sealed to its key) and the refresh token stays on Cloud, split-keyed; 'cloud': the token never
// leaves Cloud and the install calls a narrow relay (later phases: Zoom, Vanta, maybe Slack).
// maxAccessTtlSec: the longest access token the vendor issues (its documentation, read on termsCheckedOn).
// termsCheckedOn null: the vendor's terms are not yet read, and its flag must stay off.
// needsPartnerConfirmation: the vendor must confirm in writing that its app may serve other
// organizations' servers; until partnerConfirmedOn is set, its flag stays off too.
export const CONNECT_VENDORS = Object.freeze({
  hubspot: Object.freeze({ id: 'hubspot', name: 'HubSpot', custody: 'install', maxAccessTtlSec: 30 * 60, termsCheckedOn: '2026-11-30', needsPartnerConfirmation: false, partnerConfirmedOn: null }),
  dropbox: Object.freeze({ id: 'dropbox', name: 'Dropbox', custody: 'install', maxAccessTtlSec: 4 * 60 * 60, termsCheckedOn: '2026-11-30', needsPartnerConfirmation: true, partnerConfirmedOn: null }),
  box: Object.freeze({ id: 'box', name: 'Box', custody: 'install', maxAccessTtlSec: 60 * 60, termsCheckedOn: null, needsPartnerConfirmation: false, partnerConfirmedOn: null }),
})

/** Whether a vendor's terms allow offering it: read, and confirmed by the vendor where it must be. */
export const vendorTermsClear = (id, vendors = CONNECT_VENDORS) => {
  const vendor = Object.hasOwn(vendors, id) ? vendors[id] : null
  return Boolean(vendor?.termsCheckedOn) && (!vendor.needsPartnerConfirmation || Boolean(vendor.partnerConfirmedOn))
}

/**
 * Whether a vendor may be offered through Connect at all: known, and for custody 'install' its access
 * tokens expire within maxInstallAccessTtlSec, so a token handed out stops working soon after Cloud
 * removes the install. (Its flag and its terms check are separate: hubVendorOn.)
 */
export function vendorEligible(id) {
  const vendor = Object.hasOwn(CONNECT_VENDORS, id) ? CONNECT_VENDORS[id] : null
  if (!vendor) return false
  if (vendor.custody === 'install') return Number.isFinite(vendor.maxAccessTtlSec) && vendor.maxAccessTtlSec > 0 && vendor.maxAccessTtlSec <= CONNECT_LIMITS.maxInstallAccessTtlSec
  return vendor.custody === 'cloud'
}

// What passes through Slatebox Cloud (shown on both admin pages, on /device and in docs/cloud-connect.md).
// Exact on purpose: Cloud sees refresh tokens and the key that opens them during a renewal, and every
// renewed access token as it is sealed to the server; a test pins the words that say so.
export const CONNECT_DATA_FLOWS = Object.freeze([
  Object.freeze({ id: 'pairing', flow: 'Pairing', sees: 'The server name, its address, its public keys and their fingerprint, its version, and the Slatebox Cloud admin who approves it', stores: 'The server record. Your server is told the approver\'s name, never their email address.' }),
  Object.freeze({ id: 'requests', flow: 'Every request', sees: 'The server id, a pseudonymous person id, the route, the status, the size and the duration', stores: 'The time it was last seen and counters. Logs keep the route only, never bodies or headers.' }),
  Object.freeze({ id: 'oauth', flow: 'Connecting a vendor account', sees: 'The vendor, the scopes, the vendor account id, and the access and refresh tokens while they are exchanged', stores: 'A record that the connection exists, and the refresh token, encrypted. Opening it takes a key your server keeps; your server sends that key with each renewal or disconnect, and Slatebox Cloud drops it when the request ends. No access token is kept.' }),
  Object.freeze({ id: 'refresh', flow: 'Renewing and revoking', sees: 'The refresh token, the key that opens it and the new access token, while the request runs', stores: 'The renewed refresh token, encrypted the same way' }),
  Object.freeze({ id: 'vendor', flow: 'Vendor API calls (HubSpot, Dropbox, Box)', sees: 'Nothing. They go straight from your server to the vendor.', stores: 'Nothing' }),
  Object.freeze({ id: 'models', flow: 'Agent models (only if you turn them on)', sees: 'Prompts and answers, in memory only, and the pseudonymous person id', stores: 'Billing records (the server, the pseudonymous person id, the agent feature and the cost) and request counts with no person id. Never a prompt or an answer.' }),
  Object.freeze({ id: 'listen', flow: 'Live listening (only if you turn it on)', sees: 'Call audio and transcripts, in memory only', stores: 'Minutes, in the same billing records' }),
])
export const CONNECT_NEVER_SENT = Object.freeze([
  'Email addresses and names',
  'Slate contents (except inside an agent or listening request a person makes)',
  'Your server\'s database',
  'Your server\'s own keys and apps',
])

export const CONNECT_SERVICES = Object.freeze(['models', 'listen', 'broker'])

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])
const PRIVATE_NAME = /\.(local|internal|lan|corp|home\.arpa)$/i
const PRIVATE_IP = /^(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\./

/** Whether an address is on a private network or this computer (not reachable from the internet). */
export function privateHost(hostname) {
  const host = String(hostname || '').toLowerCase()
  return LOOPBACK.has(host) || !host.includes('.') || PRIVATE_NAME.test(host) || PRIVATE_IP.test(host)
}

/**
 * The server's address as Cloud keeps it and /device shows it: an http(s) origin with no user, path
 * or query; plain http only on a private network or this computer. null for anything else.
 */
export function cleanOrigin(raw) {
  let url
  try {
    url = new URL(String(raw))
  } catch {
    return null
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null
  if (url.protocol === 'http:' && !privateHost(url.hostname)) return null
  return url.origin
}

// The public signing key (Ed25519 x, base64url) a pairing is bound to: sent with the device sign-in,
// shown on /device as its fingerprint, and the only key POST /connect/v1/installs then takes.
export const SIGNING_KEY = /^[A-Za-z0-9_-]{43}$/

const bool = (value) => value === true

/**
 * Slatebox Cloud's flags (settings.cloudConnect, server-side only), all off by default:
 *   enabled                 the global kill switch
 *   orgs                    the team ids allowed to pair servers
 *   services.{models,listen,broker}
 *   vendors.{hubspot,dropbox,box}
 * The caller adds the Cloud key check (cloud-lock); settings alone never turn Connect on.
 */
export function connectHubFlags(settings) {
  const raw = settings?.cloudConnect
  const enabled = bool(raw?.enabled)
  const orgs = Array.isArray(raw?.orgs) ? raw.orgs.filter((id) => typeof id === 'string' && id) : []
  return Object.freeze({
    enabled,
    orgs: Object.freeze(orgs),
    services: Object.freeze(Object.fromEntries(CONNECT_SERVICES.map((s) => [s, enabled && bool(raw?.services?.[s])]))),
    vendors: Object.freeze(Object.fromEntries(Object.keys(CONNECT_VENDORS).map((v) => [v, enabled && bool(raw?.vendors?.[v]) && vendorEligible(v) && vendorTermsClear(v)]))),
  })
}
export const hubOrgAllowed = (settings, orgId) => {
  const flags = connectHubFlags(settings)
  return flags.enabled && typeof orgId === 'string' && flags.orgs.includes(orgId)
}
export const hubServiceOn = (settings, service, orgId) => hubOrgAllowed(settings, orgId) && connectHubFlags(settings).services[service] === true
export const hubVendorOn = (settings, vendor, orgId) => hubServiceOn(settings, 'broker', orgId) && connectHubFlags(settings).vendors[vendor] === true

/** The install's flag (settings.public.selfhost.cloudConnect): shows the admin page and the Path 1 card. Never on Cloud. */
export const installConnectOn = (settings) => editionOf(settings) !== 'cloud' && settings?.public?.selfhost?.cloudConnect === true

// Pairing states (install side, one connectState row) and install states (Cloud side).
export const PAIRING_STATES = Object.freeze(['unpaired', 'signing_in', 'paired', 'revoked', 'failed', 'needs_sign_in'])
export const INSTALL_STATES = Object.freeze(['active', 'suspended', 'revoked', 'expired'])
