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
  relayModels: V1 + '/relay/chat/completions',
  relayBase: V1 + '/relay',
  // Enterprise sockets live under /live/ (server/enterprise-loader.mjs SOCKET_PREFIX).
  relayListen: '/live/connect-listen',
  consent: '/connect/consent',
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
  replay: 'replay',
  rate_limited: 'rate_limited',
  not_found: 'not_found',
  service_off: 'service_off',
  invalid_request: 'invalid_request',
})

export const CONNECT_LIMITS = Object.freeze({
  // assertions
  assertionSeconds: 60,
  clockSkewSeconds: 30,
  jtiTtlMs: 2 * 60_000,
  lockoutMs: 5 * 60_000,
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
export const CONNECT_VENDORS = Object.freeze({
  hubspot: Object.freeze({ id: 'hubspot', name: 'HubSpot', custody: 'install', maxAccessTtlSec: 30 * 60, termsCheckedOn: '2026-11-30', needsPartnerConfirmation: false }),
  dropbox: Object.freeze({ id: 'dropbox', name: 'Dropbox', custody: 'install', maxAccessTtlSec: 4 * 60 * 60, termsCheckedOn: '2026-11-30', needsPartnerConfirmation: true }),
  box: Object.freeze({ id: 'box', name: 'Box', custody: 'install', maxAccessTtlSec: 60 * 60, termsCheckedOn: null, needsPartnerConfirmation: false }),
})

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
export const CONNECT_DATA_FLOWS = Object.freeze([
  Object.freeze({ id: 'pairing', flow: 'Pairing', sees: 'The server name, its address, its public keys, its version and the Slatebox Cloud admin who approves it', stores: 'The server record' }),
  Object.freeze({ id: 'requests', flow: 'Every request', sees: 'The server id, a pseudonymous person id, the route, the status, the size and the duration', stores: 'The time it was last seen and counters. Logs keep the route only, never bodies or headers.' }),
  Object.freeze({ id: 'oauth', flow: 'Connecting a vendor account', sees: 'The vendor, the scopes, the vendor account id, and the tokens while they are exchanged', stores: 'A record that the connection exists, and the refresh token encrypted with a key only your server holds. No access token is kept.' }),
  Object.freeze({ id: 'refresh', flow: 'Renewing and revoking', sees: 'The refresh token while the request runs', stores: 'The renewed refresh token, encrypted the same way' }),
  Object.freeze({ id: 'vendor', flow: 'Vendor API calls (HubSpot, Dropbox, Box)', sees: 'Nothing. They go straight from your server to the vendor.', stores: 'Nothing' }),
  Object.freeze({ id: 'models', flow: 'Agent models (only if you turn them on)', sees: 'Prompts and answers, in memory only', stores: 'Counts and cost' }),
  Object.freeze({ id: 'listen', flow: 'Live listening (only if you turn it on)', sees: 'Call audio and transcripts, in memory only', stores: 'Minutes' }),
])
export const CONNECT_NEVER_SENT = Object.freeze([
  'Email addresses and names',
  'Slate contents (except inside an agent or listening request a person makes)',
  'Your server\'s database',
  'Your server\'s own keys and apps',
])

export const CONNECT_SERVICES = Object.freeze(['models', 'listen', 'broker'])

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
    vendors: Object.freeze(Object.fromEntries(Object.keys(CONNECT_VENDORS).map((v) => [v, enabled && bool(raw?.vendors?.[v]) && vendorEligible(v) && Boolean(CONNECT_VENDORS[v].termsCheckedOn)]))),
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
