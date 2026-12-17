// Whether this server may run the code in the repository's enterprise/ directory (enterprise/LICENSE),
// and as which edition. MIT, and runs without Meteor (scripts/enterprise-license.test.mjs).
//
// - Every self-hosted install runs it, with no key and no trial (owner, 2026-11-26: integrations are
//   free everywhere; enterprise/LICENSE allows it at no charge). A build without the code still runs,
//   without integrations (server/enterprise-loader.mjs).
// - Slatebox Cloud runs it as Cloud. Saying so in settings is not enough: settings.public.edition
//   'cloud' counts only with a Cloud key (kind 'cloud', bound to Cloud's host names) signed by
//   Slatebox LLC, so no settings change alone turns a self-hosted install into Cloud (payments and
//   the meter follow that key: server/cloud-lock.mjs). The key is checked offline: it is signed with
//   Slatebox LLC's private Ed25519 key, and this file holds only the public half, so no one else can
//   make a key that passes. Nothing is sent anywhere to check it.
//
// A license key is one line:
//   sblic1.<key id>.<payload, base64url JSON>.<Ed25519 signature of "sblic1.<key id>.<payload>", base64url>
// payload: { v: 1, product: 'slatebox-enterprise', id, licensee, kind: 'on-prem'|'cloud', issuedAt, expiresAt,
//            hosts?: ['slatebox.example.com'] }   (dates as YYYY-MM-DD, UTC; hosts binds it to installs,
//            and a Cloud key must name them)
//
// Cloud's license issuer (server/licenses) signs on-prem keys. A self-hosted server reads one only
// for its paid upgrade (selfhost-options/upgrade.mjs planOf, owner 2026-12-16): integrations, single
// sign-on, SCIM and the activity log never wait on a key there.
//
// Where Slatebox Cloud puts its key (the first one found wins):
//   settings.enterprise.license        the key itself (private settings, never sent to browsers)
//   SLATEBOX_LICENSE                    the key itself, as an environment variable
//   settings.enterprise.licenseFile     a file holding the key
//   SLATEBOX_LICENSE_FILE               a file holding the key, as an environment variable
import { createPrivateKey, createPublicKey, verify as verifySignature } from 'node:crypto'
import { readFileSync } from 'node:fs'

export const LICENSE_FORMAT = 'sblic1'
export const LICENSE_PRODUCT = 'slatebox-enterprise'
// After its end date a key keeps working this long, so a renewal is never an outage.
export const LICENSE_GRACE_DAYS = 14
const DAY = 86_400_000

// Slatebox LLC's license signing keys: the public halves only. The private halves are kept by
// Slatebox LLC and are never in this repository. A new key is added here, never swapped in, so keys
// already issued keep working until they end.
export const LICENSE_KEYS = Object.freeze({
  'slatebox-2026-11': 'MCowBQYDK2VwAyEATlrvAVQ/GDyVB5uHYwOwp3P8w9TytrSsyHt8u7rnMMU=',
})

// Slatebox Cloud's TEST deployment (test.slatebox.com) signs with its own key, kept only in TEST's
// secrets, so a key TEST hands out (Stripe test cards pay there) never works on a real install. A
// self-hosted install trusts these only when its environment says it is paired with TEST Cloud on
// purpose (TEST_LICENSES_ENV=1); the published image never sets it. LICENSE_KEYS stays production only.
export const TEST_LICENSE_KEYS = Object.freeze({
  'slatebox-test-2026-12': 'MCowBQYDK2VwAyEA3z1ZmJ8qJUiFkdszVek+JzBgUh4nYoiScsvmrE/GSok=',
})
export const TEST_LICENSES_ENV = 'SLATEBOX_ACCEPT_TEST_LICENSES'

// The only root URL that may sign with a production key (licenseSignerProblem).
export const PRODUCTION_CLOUD_ORIGIN = 'https://app.slatebox.com'

// Keys that are signed and in date but must not work: checked offline, here, by license id (a key
// cannot be called back from an install that never asks Cloud). Shipped with the app; add, never remove
// while the key could still be in its term or grace.
//   onprem_sub_0Unijh0kGBdxtSKoFf7lQ3oI  issued by TEST Cloud on 2026-12-17 (Stripe test card) with the
//                                        production key, bound to localhost, ends 2027-01-17
export const REVOKED_LICENSE_IDS = Object.freeze([
  'onprem_sub_0Unijh0kGBdxtSKoFf7lQ3oI',
])
const REVOKED = new Set(REVOKED_LICENSE_IDS)

/**
 * The keys a self-hosted install checks a bought license against: production only, plus TEST Cloud's
 * when the install's environment (never its settings) sets TEST_LICENSES_ENV to 1.
 */
export const installLicenseKeys = ({ env = {} } = {}) =>
  env?.[TEST_LICENSES_ENV] === '1' ? Object.freeze({ ...LICENSE_KEYS, ...TEST_LICENSE_KEYS }) : LICENSE_KEYS

// What an administrator reads for each state (the admin page and the server log).
export const LICENSE_WORDS = Object.freeze({
  self_host: 'Integrations are on: they are free on every self-hosted install.',
  cloud: 'Slatebox Cloud: integrations are on.',
  cloud_no_key: 'These settings say Slatebox Cloud, but there is no Slatebox Cloud key: integrations are off.',
  wrong_kind: 'The license key is not a Slatebox Cloud key.',
  grace: 'The Slatebox Cloud key has ended. Integrations stay on for a few more days: renew the key to keep them.',
  malformed: 'The license key could not be read. Check that it was copied in full.',
  unknown_key: 'The license key was not issued by Slatebox.',
  bad_signature: 'The license key was not issued by Slatebox, or it was changed.',
  wrong_product: 'The license key is not for Slatebox.',
  not_yet: 'The license key is not valid yet.',
  expired: 'The Slatebox Cloud key has ended. Renew it to turn integrations on again.',
  wrong_host: 'The license key is for another server.',
  unreadable_file: 'The license file could not be read.',
  revoked: 'This license key was withdrawn by Slatebox. Write to us for a new one.',
})

const b64url = (text) => Buffer.from(text, 'base64url')
const day = (value) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value + 'T00:00:00Z') : NaN)
const keyObject = (spki) => createPublicKey({ key: Buffer.from(spki, 'base64'), format: 'der', type: 'spki' })

/** The parts of a license key, or null when it is not one. */
export function parseLicense(text) {
  if (typeof text !== 'string') return null
  const parts = text.trim().split('.')
  if (parts.length !== 4 || parts[0] !== LICENSE_FORMAT || !/^[\w-]{1,64}$/.test(parts[1])) return null
  if (!/^[\w-]+$/.test(parts[2]) || !/^[\w-]+$/.test(parts[3])) return null
  let payload
  try {
    payload = JSON.parse(b64url(parts[2]).toString('utf8'))
  } catch {
    return null
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  return { kid: parts[1], payload, signed: parts.slice(0, 3).join('.'), signature: b64url(parts[3]) }
}

/** What a license says, safe to show an administrator (never the key itself). */
export const licenseSummary = (payload) => ({
  // A free trial Slatebox Cloud issued (server/licenses/issuer.mjs); a bought license says nothing.
  ...(payload.trial === true && { trial: true }),
  id: String(payload.id || ''),
  licensee: String(payload.licensee || ''),
  kind: String(payload.kind || 'on-prem'),
  issuedAt: payload.issuedAt || null,
  expiresAt: payload.expiresAt || null,
  hosts: Array.isArray(payload.hosts) ? payload.hosts.map(String) : [],
})

export const hostOf = (url) => {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return ''
  }
}

/**
 * This server's host name, worked out one way wherever a key is checked (enterpriseAccess):
 * settings.public.baseUrl, else ROOT_URL (what Meteor.absoluteUrl() answers from). '' when neither says.
 */
export const installHost = ({ settings, env = {} } = {}) => hostOf(settings?.public?.baseUrl || env?.ROOT_URL || '')

/**
 * Checks a license key offline.
 * @param {string} text  the key
 * @param {{ keys?: Record<string, string>, now?: number, host?: string, revoked?: Iterable<string> }} [options]
 *   keys: key id -> Ed25519 public key (SPKI DER, base64); Slatebox LLC's production keys by default.
 *   host: this install's host name (installHost), checked when the key names hosts.
 *   revoked: license ids refused even when signed (REVOKED_LICENSE_IDS by default; added to, never replaced).
 * @returns {{ valid: boolean, reason: string, license?: ReturnType<typeof licenseSummary>, endsAt?: number }}
 */
export function verifyLicense(text, { keys = LICENSE_KEYS, now = Date.now(), host = '', revoked = [] } = {}) {
  const parsed = parseLicense(text)
  if (!parsed) return { valid: false, reason: 'malformed' }
  const spki = Object.hasOwn(keys, parsed.kid) ? keys[parsed.kid] : null
  if (!spki) return { valid: false, reason: 'unknown_key' }
  let good = false
  try {
    good = verifySignature(null, Buffer.from(parsed.signed, 'utf8'), keyObject(spki), parsed.signature)
  } catch {
    good = false
  }
  if (!good) return { valid: false, reason: 'bad_signature' }
  const { payload } = parsed
  if (payload.v !== 1 || payload.product !== LICENSE_PRODUCT) return { valid: false, reason: 'wrong_product' }
  const license = licenseSummary(payload)
  if (REVOKED.has(license.id) || [...revoked].includes(license.id)) return { valid: false, reason: 'revoked', license }
  const from = day(payload.issuedAt)
  const to = day(payload.expiresAt)
  if (!Number.isFinite(from) || !Number.isFinite(to)) return { valid: false, reason: 'malformed' }
  if (now < from) return { valid: false, reason: 'not_yet', license }
  if (license.kind !== 'on-prem' && license.kind !== 'cloud') return { valid: false, reason: 'wrong_kind', license }
  // A Cloud key works only on Cloud's own host names.
  if (license.kind === 'cloud' && !license.hosts.length) return { valid: false, reason: 'wrong_kind', license }
  if (license.hosts.length && !license.hosts.some((name) => name.toLowerCase() === String(host).toLowerCase()))
    return { valid: false, reason: 'wrong_host', license }
  // The key covers its last day in full, then the grace. A free trial has no grace: it ends on its
  // last day (a renewal is never an outage; a trial ending is not one).
  const endsAt = to + DAY
  if (now < endsAt) return { valid: true, reason: 'license', license, endsAt }
  if (!license.trial && now < endsAt + LICENSE_GRACE_DAYS * DAY) return { valid: true, reason: 'grace', license, endsAt: endsAt + LICENSE_GRACE_DAYS * DAY }
  return { valid: false, reason: 'expired', license }
}

/** The server's license key as written in its settings or environment, or null. */
export function readLicenseText({ settings, env = {}, readFile = (path) => readFileSync(path, 'utf8') }) {
  const inline = settings?.enterprise?.license || env.SLATEBOX_LICENSE
  if (typeof inline === 'string' && inline.trim()) return { text: inline.trim() }
  const file = settings?.enterprise?.licenseFile || env.SLATEBOX_LICENSE_FILE
  if (typeof file === 'string' && file.trim()) {
    try {
      return { text: String(readFile(file.trim())).trim() }
    } catch {
      return { text: null, problem: 'unreadable_file' }
    }
  }
  return { text: null }
}

/**
 * Whether enterprise code may run here, and as which edition.
 * @returns {{ unlocked: boolean, via: 'cloud'|'self-host'|null, reason: string, words: string,
 *             license: object|null, endsAt: number|null }}
 */
export function enterpriseAccess({ settings, env = {}, readFile, keys = LICENSE_KEYS, now = Date.now() }) {
  const out = (unlocked, via, reason, license = null, endsAt = null) => ({ unlocked, via, reason, words: LICENSE_WORDS[reason] || '', license, endsAt })
  // A self-hosted install runs it with no key at all: no key is read, so none can lock it.
  if (settings?.public?.edition !== 'cloud') return out(true, 'self-host', 'self_host')
  // Cloud proves itself with a Cloud key; any other key, or none, keeps these settings from being Cloud.
  const { text, problem } = readLicenseText({ settings, env, readFile })
  if (problem) return out(false, null, problem)
  if (!text) return out(false, null, 'cloud_no_key')
  const checked = verifyLicense(text, { keys, now, host: installHost({ settings, env }) })
  if (!checked.valid) return out(false, null, checked.reason, checked.license || null)
  if (checked.license.kind !== 'cloud') return out(false, null, 'wrong_kind', checked.license)
  return out(true, 'cloud', checked.reason === 'grace' ? 'grace' : 'cloud', checked.license, checked.endsAt)
}

/**
 * Signs a license key (Slatebox LLC's side: scripts/license-sign.mjs, and Cloud's license issuer).
 * @param {object} payload
 * @param {{ kid: string, privateKey: import('node:crypto').KeyObject | string }} signer
 */
export async function signLicense(payload, { kid, privateKey }) {
  const { sign, createPrivateKey } = await import('node:crypto')
  const body = Buffer.from(JSON.stringify({ v: 1, product: LICENSE_PRODUCT, kind: 'on-prem', ...payload }), 'utf8').toString('base64url')
  const signed = `${LICENSE_FORMAT}.${kid}.${body}`
  const key = typeof privateKey === 'string' ? createPrivateKey(privateKey) : privateKey
  return `${signed}.${sign(null, Buffer.from(signed, 'utf8'), key).toString('base64url')}`
}

const originOf = (url) => {
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}
// The issuer's gates ask on every request: the public half of the last signer read is remembered.
let lastSpki = { privateKey: null, spki: null }
const spkiOf = (privateKey) => {
  if (lastSpki.privateKey !== privateKey) lastSpki = { privateKey, spki: createPublicKey(createPrivateKey(privateKey)).export({ type: 'spki', format: 'der' }).toString('base64') }
  return lastSpki.spki
}

/**
 * Why this Cloud must not sign license keys with its settings.licenses.signer, or null when it may (or
 * has no signer). Checked before Cloud issues anything (server/licenses/meteor.js), so a production key
 * copied into TEST's (or any other non-production) settings signs nothing:
 *   production_key_off_production  a production key (by key id or by its public half) on a root URL that
 *                                  is not PRODUCTION_CLOUD_ORIGIN (settings.public.baseUrl and ROOT_URL
 *                                  must both say it, when set)
 *   test_key_on_production         a TEST key on production (no real install would accept its keys)
 *   signer_mismatch                the key id names a known key, but the private key is another one
 *   signer_unreadable              the private key cannot be read
 */
export function licenseSignerProblem({ settings, env = {}, productionKeys = LICENSE_KEYS, testKeys = TEST_LICENSE_KEYS } = {}) {
  const signer = settings?.licenses?.signer
  if (!signer || typeof signer !== 'object' || !signer.kid || !signer.privateKey) return null
  const origins = [settings?.public?.baseUrl, env?.ROOT_URL].filter((value) => typeof value === 'string' && value)
  const production = origins.length > 0 && origins.every((value) => originOf(value) === PRODUCTION_CLOUD_ORIGIN)
  let spki
  try {
    spki = spkiOf(signer.privateKey)
  } catch {
    return 'signer_unreadable'
  }
  const productionKey = Object.hasOwn(productionKeys, signer.kid) || Object.values(productionKeys).includes(spki)
  if (productionKey && !production) return 'production_key_off_production'
  const known = { ...productionKeys, ...testKeys }
  if (Object.hasOwn(known, signer.kid) && known[signer.kid] !== spki) return 'signer_mismatch'
  if (production && !productionKey) return 'test_key_on_production'
  return null
}
