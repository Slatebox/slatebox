// Finding tags and marks in a page's or a file's text in one pass from left to right.
//
// Every place looked for (a ">", a closing tag, an attribute) is found once and remembered until the reading passes it,
// so the time taken follows the text's length and nothing else. Each function says which pattern it reads like: the
// answers are the same, tags written in any case included. No parser: a tag ends at its first ">", quoted or not.
// Pure and dependency-free: the server, its page worker and the browser's shared code use it. It is kept with the Mermaid
// reader because the recipes, the architecture core and the draw-diagram skill may import from this folder.

/** The text in lower case with every character at its own place (two characters change length or become a plain letter). */
export const lowerOf = (text) => (/[\u0130\u212a]/.test(text) ? text.replace(/[A-Z]+/g, (word) => word.toLowerCase()) : text.toLowerCase())

/** Where `mark` is next, at or after a place that only moves forward: (from) → index, or -1. */
export function nextOf(text, mark) {
  let at = -2
  return (from) => {
    if (at !== -1 && at < from) at = text.indexOf(mark, from)
    return at
  }
}
/** The same for a pattern (global, and one whose tries are short): (from) → { index, 0, 1 ... }, or null. */
export function nextMatch(text, pattern) {
  let hit
  return (from) => {
    if (hit === undefined || (hit && hit.index < from)) {
      pattern.lastIndex = from
      hit = pattern.exec(text)
    }
    return hit
  }
}

// (prefix: a name may go on, as <script[^>]*> also reads <scripts>)
const opening = (names, { prefix = false } = {}) => new RegExp(`<(${names})${prefix ? '' : '\\b'}`, 'gi')

/**
 * The elements named `names` ("p|li|h[1-3]"), each from its opening tag to the first closing tag of its name, one after
 * another: <(names)\b([^>]*)>([\s\S]*?)<\/\1>. having: a pattern the opening tag holds. limit: how many at most.
 * → [{ name, attrs, inner, start, end }]
 */
export function elementsOf(text, names, { limit = Infinity, having = null } = {}) {
  const out = []
  const open = opening(names)
  const gt = nextOf(text, '>')
  const held = having && nextMatch(text, having)
  const closes = new Map()
  let low = null
  for (let m = open.exec(text); m && out.length < limit; m = open.exec(text)) {
    const from = open.lastIndex
    const end = gt(from)
    if (end < 0) break
    if (held) {
      const hit = held(from)
      if (!hit) break
      if (hit.index >= end) continue
    }
    const name = m[1].toLowerCase()
    if (!closes.has(name)) closes.set(name, nextOf((low ??= lowerOf(text)), `</${name}>`))
    const close = closes.get(name)(end + 1)
    if (close < 0) continue
    open.lastIndex = close + name.length + 3
    out.push({ name, attrs: text.slice(from, end), inner: text.slice(end + 1, close), start: m.index, end: open.lastIndex })
  }
  return out
}

/** The text without the elements named `names`, each with what it holds: <(names)\b[\s\S]*?<\/\1> as `by`. */
export function withoutElements(text, names, by = ' ', options) {
  const open = opening(names, options)
  const closes = new Map()
  let low = null
  let out = ''
  let kept = 0
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const name = m[1].toLowerCase()
    if (!closes.has(name)) closes.set(name, nextOf((low ??= lowerOf(text)), `</${name}>`))
    const close = closes.get(name)(open.lastIndex)
    if (close < 0) continue
    out += text.slice(kept, m.index) + by
    kept = open.lastIndex = close + name.length + 3
  }
  return kept ? out + text.slice(kept) : text
}

/** The text without what stands from each `open` to the first `close` after it, both marks included: <!--[\s\S]*?--> as `by` (or by(what stood there)). least: characters between them at least. */
export function withoutBetween(text, open, close, by = '', least = 0) {
  const next = nextOf(text, close)
  let out = ''
  let kept = 0
  for (let at = text.indexOf(open); at >= 0; ) {
    const end = next(at + open.length)
    if (end < 0) break
    if (end - at - open.length < least) {
      at = text.indexOf(open, at + 1)
      continue
    }
    out += text.slice(kept, at) + (typeof by === 'function' ? by(text.slice(at, end + close.length)) : by)
    kept = end + close.length
    at = text.indexOf(open, kept)
  }
  return kept ? out + text.slice(kept) : text
}
export const withoutComments = (text, by = ' ') => withoutBetween(text, '<!--', '-->', by)
/** The text up to the end of its last `mark` ('' when it has none): a pattern that has to find the mark is tried only where it can. */
export const upTo = (text, mark) => {
  const at = text.lastIndexOf(mark)
  return at < 0 ? '' : text.slice(0, at + mark.length)
}
/** The text without its tags: <[^>]*> as `by`. */
export const withoutTags = (text, by = ' ') => withoutBetween(text, '<', '>', by)

/** Markdown's links as by(their words): open '![' reads !\[([^\]]*)\]\([^)]*\), '[' the same without the mark. least: characters in the words at least. */
export function withoutLinks(text, open, least, by) {
  const bracket = nextOf(text, ']')
  const close = nextOf(text, ')')
  let out = ''
  let kept = 0
  for (let at = text.indexOf(open); at >= 0; ) {
    const from = at + open.length
    const end = bracket(from)
    if (end < 0) break
    const last = end - from >= least && text[end + 1] === '(' ? close(end + 2) : -1
    if (last < 0) {
      at = text.indexOf(open, at + 1)
      continue
    }
    out += text.slice(kept, at) + by(text.slice(from, end))
    kept = last + 1
    at = text.indexOf(open, kept)
  }
  return kept ? out + text.slice(kept) : text
}

/** The opening tags named `names`, whole: <(?:names)\b[^>]*> */
export const tagsOf = (text, names, { prefix = false } = {}) => upTo(text, '>').match(new RegExp(`<(?:${names})${prefix ? '' : '\\b'}[^>]*>`, 'gi')) || []

/** The text with each tag named `names` as `by`: <(?:names)\b[^>]*>, or <\/?(?:names)\b[^>]*> with closing. */
export function replaceTags(text, names, by, { closing = false } = {}) {
  // up to the last ">" every tag that starts also ends
  const whole = upTo(text, '>')
  return whole.replace(new RegExp(`<${closing ? '\\/?' : ''}(?:${names})\\b[^>]*>`, 'gi'), by.replaceAll('$', '$$$$')) + text.slice(whole.length)
}

/** Whether one tag named `name` (closed or not) holds every one of `patterns` (global): <name\b[^>]*pattern */
export function tagHolds(text, name, ...patterns) {
  const open = opening(name)
  const gt = nextOf(text, '>')
  const finds = patterns.map((pattern) => nextMatch(text, pattern))
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const end = gt(open.lastIndex)
    const hits = finds.map((find) => find(open.lastIndex))
    if (hits.some((hit) => !hit)) return false
    if (hits.every((hit) => end < 0 || hit.index < end)) return true
  }
  return false
}

/** The last match of `pattern` (global) in the first tag named `name` that has one: <name\b[^>]*pattern → the match, or null */
export function matchInTag(text, name, pattern) {
  const open = opening(name)
  const gt = nextOf(text, '>')
  const find = nextMatch(text, pattern)
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const end = gt(open.lastIndex)
    let hit = find(open.lastIndex)
    if (!hit) return null
    if (end >= 0 && hit.index >= end) continue
    for (let more = hit; more && (end < 0 || more.index < end); more = find(more.index + 1)) hit = more
    return hit
  }
  return null
}

const isSpace = (code) => code === 32 || (code >= 9 && code <= 13) || code === 160 || (code > 160 && /\s/.test(String.fromCharCode(code)))
/** The text without its last word and the whitespace before it, when there is some: \s+\S*$ */
export function withoutLastWord(text) {
  let word = text.length
  while (word > 0 && !isSpace(text.charCodeAt(word - 1))) word--
  if (!word) return text
  let end = word
  while (end > 0 && isSpace(text.charCodeAt(end - 1))) end--
  return text.slice(0, end)
}
/** The text without the characters `chars` at its end: [chars]+$ */
export function withoutTrailing(text, chars) {
  let end = text.length
  while (end > 0 && chars.includes(text[end - 1])) end--
  return end === text.length ? text : text.slice(0, end)
}
/** A Markdown heading's words, without its marks, when the line is one of at most `level` marks: ^#{1,level}\s+(.+?)\s*#*\s*$ → string | null */
export function headingOf(line, level = 3) {
  const m = /^(#{1,3})\s+(?=\S)/.exec(line)
  if (!m || m[1].length > level) return null
  const words = line.slice(m[0].length).trimEnd()
  return withoutTrailing(words, '#').trimEnd() || words[0]
}
