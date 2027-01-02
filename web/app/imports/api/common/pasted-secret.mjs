// The server's own check on a pasted third-party secret (an API token, a model key, a compliance tool's
// key, a client or signing secret), before it is sent anywhere or sealed. 2026-12-06 on PROD, Chrome
// autofilled the owner's Slatebox password into Hetzner's "Read-only API token" box and the owner's
// email into the Repositories box; the form fields now tell browsers not to (ui/common/secretInput.mjs),
// and this refuses what a browser or a slip of the hand still sends: the person's own sign-in email,
// anything shaped like an email address, and, where the provider's token format is known, anything not
// in it. A password sent to a provider's API to be "checked" has already leaked, so this runs first.
// Browser-safe, no imports.

const EMAIL = /^[^\s@]+@[^\s@][^\s@.]*\.[^\s@]+$/

// Token formats as each provider issues them. Only formats that are certain are listed: a key a provider
// may change the shape of is left to the provider's own check.
export const SECRET_FORMATS = Object.freeze({
  // Hetzner Cloud API tokens: 64 letters and digits (Hetzner's own hcloud tool refuses any other length)
  'hetzner.token': { pattern: /^[A-Za-z0-9]{64}$/, hint: 'A Hetzner Cloud API token is 64 letters and digits.' },
  // Linode (Akamai) personal access tokens: letters and digits only, the same rule the provider registry
  // checks (registry-clouds.mjs)
  'linode.token': { pattern: /^[A-Za-z0-9]{40,100}$/, hint: 'A Linode personal access token is letters and digits only, with no spaces or symbols.' },
  // Scaleway: access key SCW + 17 capitals and digits; secret key a UUID
  'scaleway.accessKey': { pattern: /^SCW[A-Z0-9]{17}$/, hint: 'A Scaleway access key starts with SCW and is 20 characters.' },
  'scaleway.secretKey': { pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, hint: 'A Scaleway secret key looks like 1a2b3c4d-1a2b-1a2b-1a2b-1a2b3c4d5e6f.' },
  'scaleway.projectId': { pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, hint: 'A Scaleway Project ID looks like 1a2b3c4d-1a2b-1a2b-1a2b-1a2b3c4d5e6f.' },
  // AWS: the 12-digit account number, also as AWS's console shows it, 1234-5678-9012 (not a secret, but never an email either)
  'aws.accountId': { pattern: /^\d{4}[ -]?\d{4}[ -]?\d{4}$/, hint: 'An AWS account number is 12 digits.' },
})

const norm = (s) => `${s ?? ''}`.trim().toLowerCase()

// "an API key", "a key": what the field asks for, in sentence case, keeping an acronym as it is
function named(label) {
  const what = `${label}`.trim() || 'key'
  const lower = /^[A-Z][A-Z]/.test(what) ? what : what.charAt(0).toLowerCase() + what.slice(1)
  return { lower, a: /^[aeiou]/i.test(lower) ? 'an' : 'a' }
}

/** The person's own Slatebox password in a field that asks for something else (server/metering/key-box.mjs), in words for them. */
export function ownPasswordWords(label = 'key') {
  const { lower, a } = named(label)
  return `That is your Slatebox password, not ${a} ${lower}. Your browser may have filled it in: clear the box and paste the ${lower} itself.`
}

/**
 * The signed-in person's own address in a field that asks for something else, in words for them, or null. For a plain
 * field: a model's name may be shaped like an address (name@version), so only their own is refused.
 */
export function ownAddressProblem(value, { label = 'key', emails = [] } = {}) {
  const text = norm(value)
  const own = (Array.isArray(emails) ? emails : [emails]).map(norm).filter(Boolean)
  if (!text || !own.includes(text)) return null
  const { lower, a } = named(label)
  return `That is your Slatebox email address, not ${a} ${lower}. Your browser may have filled it in: clear the box and paste the ${lower} itself.`
}

/**
 * Why a pasted secret is refused, in words for the person, or null when it may go on.
 *   value   what was pasted
 *   label   what the field asks for ("Read-only API token")
 *   emails  the signed-in person's own addresses (a browser's autofill puts one there)
 *   format  a SECRET_FORMATS key ('hetzner.token') or { pattern, hint }
 */
export function pastedSecretProblem(value, { label = 'key', emails = [], format = null } = {}) {
  const text = `${value ?? ''}`.trim()
  if (!text) return null
  const { lower, a } = named(label)
  const own = ownAddressProblem(text, { label, emails })
  if (own) return own
  if (EMAIL.test(text)) return `That looks like an email address, not ${a} ${lower}. Clear the box and paste the ${lower} itself.`
  const rule = typeof format === 'string' ? SECRET_FORMATS[format] : format
  if (rule?.pattern && !rule.pattern.test(text)) {
    return `That does not look like ${a} ${lower}. ${rule.hint || ''} If your browser filled the box in, clear it and paste the ${lower} itself.`.replace(/\s+/g, ' ').trim()
  }
  return null
}

// The fewest characters a key of each provider has. Set below the length of the keys they give out today, so a
// provider may change its format a little; what a person or a browser makes up as a password is shorter.
// A model of one's own has no such number: its key is whatever its owner chose, a short word included.
export const SHORTEST_KEY = Object.freeze({ deepinfra: 24, daily: 24 })
const KEY_OF = Object.freeze({ deepinfra: 'DeepInfra', daily: 'Daily' })

/** Why a value can be no key of this provider at all, in words for the person, or null (an empty one too). */
export function noKeyProblem(value, provider) {
  const text = `${value ?? ''}`.trim()
  if (!text) return null
  if (/\s/.test(text)) return 'A key has no spaces in it. Clear the box and paste only the key.'
  const shortest = SHORTEST_KEY[provider]
  if (shortest && text.length < shortest) {
    return `That is too short to be a ${KEY_OF[provider]} key. Copy the whole key from ${KEY_OF[provider]}. If your browser filled the box in, clear it first.`
  }
  return null
}

/** The addresses a Meteor user document signs in with (emails[].address, plus services' own emails). */
export function emailsOfUser(user) {
  if (!user) return []
  const out = new Set()
  for (const e of user.emails || []) if (e?.address) out.add(e.address)
  for (const service of Object.values(user.services || {})) if (typeof service?.email === 'string') out.add(service.email)
  return [...out]
}
