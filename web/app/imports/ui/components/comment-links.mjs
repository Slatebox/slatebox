// The web addresses in a comment, so the drawer can draw them as links. The words are a person's: the address is shown as it
// is written, only http and https count, and one whose host as written is not the host it opens ("https://slatebox.com@elsewhere")
// stays plain words. Pure.

// up to a space, a quote, an angle bracket, or a mark that turns the direction of the writing round
const ADDRESS = /\bhttps?:\/\/[^\s<>"'`“”‘’\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gi
const AFTER = /[.,;:!?*_)\]}…]$/
const PAIRS = { ')': '(', ']': '[', '}': '{' }
const count = (text, mark) => text.split(mark).length - 1

/** The address without the sentence's own marks after it; a bracket that was opened inside it stays. */
function trimmed(address) {
  let out = address
  while (AFTER.test(out)) {
    const last = out.at(-1)
    if (PAIRS[last] && count(out, last) <= count(out, PAIRS[last])) break
    out = out.slice(0, -1)
  }
  return out
}

// A link only where the host as written is the host that opens, its port written or not. A name before the host, a sign
// that only looks like a slash, an invisible letter or a letter of another alphabet keeps the address in words.
function opens(address) {
  try {
    const url = new URL(address)
    const typed = /^https?:\/\/([^/?#]*)/i.exec(address)?.[1].toLowerCase()
    const port = url.protocol === 'https:' ? ':443' : ':80'
    return Boolean(url.hostname) && (typed === url.host || typed === url.host + port)
  } catch {
    return false
  }
}

/** → [{ text } | { text, href }], the whole text in order. */
export function commentParts(text) {
  const words = String(text ?? '')
  const parts = []
  let from = 0
  for (const found of words.matchAll(ADDRESS)) {
    const address = trimmed(found[0])
    if (!opens(address)) continue
    if (found.index > from) parts.push({ text: words.slice(from, found.index) })
    parts.push({ text: address, href: address })
    from = found.index + address.length
  }
  if (from < words.length) parts.push({ text: words.slice(from) })
  return parts
}
