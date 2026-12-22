// A page's byline as a name. Pure; the course's credit (resource-course.mjs) and its readers (resource-text.mjs) use it.

/**
 * A byline as a name: one space between words and none inside a handle or a domain a page split with markup or a
 * stray space ("swyx .ai" is swyx.ai, "@ jane" is @jane), none before a comma or a colon, and no "By" in front or
 * separator left at either end. → string
 */
export function normalizeByline(value, max = 120) {
  // (a name is short: what a page puts far past that is not read)
  return String(value ?? '').slice(0, 2000)
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2060\ufeff]+/g, ' ') // eslint-disable-line no-control-regex
    .replace(/\s+/g, ' ')
    .replace(/(?<=[\p{L}\p{N}_])\s+(?=\.[\p{L}\p{N}])/gu, '')
    .replace(/(^|\s)@\s+(?=[\p{L}\p{N}_])/gu, '$1@')
    .replace(/\s+(?=[,;:!?])/g, '')
    .replace(/^\s*(?:written\s+)?by\s+/i, '')
    .replace(/^[\s,;:|·•—–-]+|[\s,;:|·•—–-]+$/g, '')
    .trim()
    .slice(0, max)
}
