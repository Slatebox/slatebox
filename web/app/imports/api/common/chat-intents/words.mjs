// Shared reading of a chat message for the intent rows (MIT, pure: no Meteor). Every area's rows
// (connect.mjs, import.mjs, export.mjs, share-present.mjs, facilitation.mjs) read the same cleaned
// words and resolve a vendor the same way, from data only: the gallery's cards (their id, name and
// `say` words) as the app's integrations.connectables read gives them. There is no per-vendor code
// here: a vendor the gallery adds is understood the day it is listed.

// A greeting on its own ("Hey Slatebox, connect PostHog") is an opener too, as is a how-to question
// ("how do I connect PostHog?", "can I connect GitHub"): its answer is the same card.
const GREETING = /^(?:(?:hey|hi|ok|okay)\s+slatebox[,:]?\s+|slatebox[,:]\s+)/i
const POLITE = /^(?:please\s+|pls\s+|can\s+you\s+|could\s+you\s+|would\s+you\s+|will\s+you\s+|i\s+(?:want|need|would\s+like|'d\s+like)\s+(?:you\s+)?to\s+|i'd\s+like\s+(?:you\s+)?to\s+|let's\s+|lets\s+|let\s+us\s+|help\s+me\s+|go\s+ahead\s+and\s+|(?:how\s+(?:do|can|should)\s+(?:i|we)|how\s+to|can\s+(?:i|we)|could\s+(?:i|we))\s+)+/i
// Closing courtesy, with or without a final mark ("connect PostHog please", "…, thanks!").
const CLOSING = /\s*,?\s*(?:please|pls|thanks|thank\s+you|thx)\s*[.!?]*$/i

/** The message as the rows read it: one line, trimmed, polite openers and closing words and punctuation dropped. */
export function cleanRequest(text) {
  let words = String(text ?? '').normalize('NFKC').replace(/[‘’]/g, '\'').replace(/\s+/g, ' ').trim()
  if (!words || words.length > 300) return ''
  for (let i = 0; i < 3; i += 1) {
    const next = words.replace(GREETING, '').replace(POLITE, '').replace(CLOSING, '').replace(/[.!?]+$/, '').trim()
    if (next === words) break
    words = next
  }
  return words
}

/** A name as compared: lower case, letters and digits only, spaces folded ("Post Hog" and "posthog" meet). */
export function foldName(value) {
  return String(value ?? '').toLowerCase().normalize('NFKC').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '')
}

// A domain ending is not part of a name ("monday.com", "Apollo.io").
const DOMAIN = /\.(?:com|io|ai|app|dev|co|so)$/i

/** Every way a card may be named in a message: its id, its name, each part of a joined name, its say words. */
export function vendorNames(card) {
  if (!card || typeof card.id !== 'string') return []
  const name = typeof card.name === 'string' ? card.name : ''
  const parts = name.split(/\s*,\s*|\s+and\s+|\s*\/\s*/).filter(Boolean)
  const say = Array.isArray(card.say) ? card.say.filter((word) => typeof word === 'string') : []
  const names = [card.id, name, name.replace(DOMAIN, ''), ...parts, ...parts.map((part) => part.replace(DOMAIN, '')), ...say]
  return [...new Set(names.map(foldName).filter((folded) => folded.length >= 2))]
}

// Words that may follow a vendor's name without changing which vendor it is ("my GitHub account").
const TRAILING = /\s+(?:account|accounts|integration|integrations|connection|connections|app|workspace|workspaces|agent|tools?|server|mcp(?:\s+server)?|for\s+me|now|here|again)$/i
const LEADING = /^(?:my|our|the|a|an|your|to|with|up|in|from)\s+/i

/**
 * The card a phrase names, or null: the whole phrase must be one card's name (after "my", "the",
 * "account" and the like are set aside), so "the login note" or "our connect flow" never is one.
 * Two cards with the same name: the first in the gallery's order wins (the order the gallery shows).
 */
export function resolveVendor(phrase, vendors = []) {
  let words = String(phrase ?? '').trim()
  if (!words || !Array.isArray(vendors) || !vendors.length) return null
  for (let i = 0; i < 4; i += 1) {
    const next = words.replace(LEADING, '').replace(TRAILING, '').trim()
    if (next === words) break
    words = next
  }
  const folded = foldName(words)
  if (folded.length < 2) return null
  return vendors.find((card) => vendorNames(card).includes(folded)) || null
}
