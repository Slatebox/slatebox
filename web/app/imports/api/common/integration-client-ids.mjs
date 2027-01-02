// What a vendor's OAuth client id looks like, checked where an administrator pastes one
// (Admin › AI control › Integration apps) and again on the server (enterprise/server/integration-apps.mjs).
// A pasted id is tidied first: spaces around it and trailing punctuation copied from a sentence
// ("…fce2.") are dropped. Then a vendor whose ids have a known shape must match it, and a value that
// looks like a client secret is refused with a hint to paste it in Client secret instead.
// Pure: no Meteor, no I/O.

export const SECRET_IN_ID = 'That looks like a client secret. Paste it in Client secret instead.'

const MICROSOFT_ID = Object.freeze({
  test: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  looks: 'a Microsoft client id looks like 00000000-0000-0000-0000-000000000000 (Application (client) ID on the app\'s Overview page)',
})

// provider → { test, looks }: looks says, in plain words, what the vendor's client id looks like.
export const CLIENT_ID_SHAPES = Object.freeze({
  microsoft: MICROSOFT_ID,
  azure: MICROSOFT_ID,
  linear: Object.freeze({
    test: /^[0-9a-f]{32}$/i,
    looks: 'a Linear client id is 32 letters and digits (0-9, a-f), shown on the OAuth application\'s page',
  }),
  miro: Object.freeze({
    test: /^\d{10,24}$/,
    looks: 'a Miro client id is a long number, such as 3458764500000000000 (Your apps › the app › App Credentials)',
  }),
  vanta: Object.freeze({
    test: /^vci_[A-Za-z0-9_-]{4,200}$/,
    looks: 'a Vanta client id starts with vci_ (the application\'s page in Vanta\'s Developer Console)',
  }),
  canva: Object.freeze({
    test: /^OC-[A-Za-z0-9_-]+$/,
    looks: 'a Canva client id starts with OC- (Developer Portal › Your integrations › the integration › Client ID)',
  }),
  slack: Object.freeze({
    test: /^\d+\.\d+$/,
    looks: 'a Slack client id is two numbers joined by a dot, such as 1234567890.1234567890 (Basic Information › App Credentials)',
  }),
})

/** The id as pasted, tidied: trimmed, with trailing sentence punctuation dropped. */
export function normalizeClientId(value) {
  if (typeof value !== 'string') return value
  return value.trim().replace(/[.,;:]+$/, '').trim()
}

// Secrets that vendors issue and no client id ever has: Microsoft's carry a "~" (e.g. abc8Q~…),
// Vanta's start with vcs_, Canva's with cnvca.
const SECRET_MARKS = [/~/, /^vcs_/, /^cnvca/]

/**
 * Checks a tidied client id for a provider. → null when it is fine, else the plain message to show.
 * Providers with no known shape are left to the generic one-line check.
 */
export function clientIdProblem(provider, id) {
  if (typeof id !== 'string' || !id) return null
  if (SECRET_MARKS.some((mark) => mark.test(id))) return SECRET_IN_ID
  const shape = CLIENT_ID_SHAPES[provider]
  if (shape && !shape.test.test(id)) return `That is not a client id: ${shape.looks}.`
  return null
}

/** True when two pasted client ids are the same app once tidied (a fixed typo, not a new app). */
export const sameClientId = (a, b) => typeof a === 'string' && typeof b === 'string' && normalizeClientId(a) === normalizeClientId(b)
