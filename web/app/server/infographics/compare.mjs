// What an infographic says about named products (TEST v2.10.11, 2026-12-05: "Slatebox vs Excalidraw and tldraw" printed
// "Excalidraw and tldraw grant complete self-hosting freedom" and "Choose Slatebox for database diagrams, Excalidraw for
// UI mockups", which no source said; the number check never read sentences). Three parts, all pure:
//   - the products Slatebox compares itself with on slatebox.com/compare/*: a brief that names Slatebox or one of them
//     is grounded in those pages (read as sources beside the person's own), so its facts have somewhere true to come from;
//   - the asks that are comparisons ("compare ...", "X vs Y", "X versus Y"), which take a comparison section;
//   - counts the person asked for ("the 5 stages", "top 7 tips"), which the page keeps.

import { withoutTrailingSlashes } from '../../imports/api/common/trailing-slashes.mjs'

/** slatebox.com's compare pages, each with the names a brief may call the product by. */
export const COMPARE_PRODUCTS = Object.freeze([
  { label: 'Excalidraw', slug: 'excalidraw', names: ['excalidraw', 'excalidraw+'] },
  { label: 'tldraw', slug: 'tldraw', names: ['tldraw'] },
  { label: 'AFFiNE', slug: 'affine', names: ['affine'] },
  { label: 'draw.io', slug: 'drawio', names: ['draw.io', 'drawio', 'diagrams.net'] },
  { label: 'FigJam', slug: 'figjam', names: ['figjam'] },
  { label: 'Lucidspark', slug: 'lucidspark', names: ['lucidspark'] },
  { label: 'Lucidchart', slug: 'lucidchart', names: ['lucidchart'] },
  { label: 'Mural', slug: 'mural', names: ['mural'] },
  { label: 'Whimsical', slug: 'whimsical', names: ['whimsical'] },
  { label: 'Visio', slug: 'visio', names: ['visio', 'microsoft visio'] },
  { label: 'Microsoft Whiteboard', slug: 'microsoft-whiteboard', names: ['microsoft whiteboard'] },
  { label: 'Miro', slug: 'open-source-miro-alternative', names: ['miro'] },
])
export const SLATEBOX = Object.freeze({ label: 'Slatebox', names: ['slatebox'] })
export const COMPARE_BASE = 'https://slatebox.com/compare/'
export const COMPARE_HOSTS = Object.freeze(['slatebox.com'])
/** At most this many compare pages are read for one brief (each is a source of up to FACT_LIMITS.sourceChars). */
export const COMPARE_PAGES_READ = 3

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const nameRe = (name) => new RegExp(`(?<![A-Za-z0-9])${escape(name)}(?![A-Za-z0-9])`, 'i')
const PRODUCT_RES = [SLATEBOX, ...COMPARE_PRODUCTS].map((p) => ({ ...p, res: p.names.map(nameRe) }))

/** The known products the words name, in the order of the list: [{ label, slug? }]. */
export function namedProducts(words) {
  const text = String(words ?? '')
  return PRODUCT_RES.filter((p) => p.res.some((re) => re.test(text))).map(({ label, slug }) => ({ label, ...(slug && { slug }) }))
}

/**
 * The compare pages a brief is grounded in: one per competitor it names (Slatebox's page against that product), when it
 * names Slatebox or a competitor; none otherwise. The person's own addresses come first and are never repeated.
 * → ['https://slatebox.com/compare/tldraw/', ...]
 */
export function compareUrlsFor(words, given = []) {
  const named = namedProducts(words).filter((p) => p.slug)
  const have = new Set((given || []).map((u) => withoutTrailingSlashes(String(u)).toLowerCase()))
  return named.map((p) => `${COMPARE_BASE}${p.slug}/`).filter((u) => !have.has(withoutTrailingSlashes(u).toLowerCase())).slice(0, COMPARE_PAGES_READ)
}

/** An ask to compare things: "compare ...", "a comparison of ...", "X vs Y", "X versus Y", or two or more products named. */
export function comparisonAsk(words) {
  const text = String(words ?? '')
  return /\bcompar(?:e|es|ed|ing|ison|isons)\b|\bversus\b|\bvs\.?(?=\s)/i.test(text) || namedProducts(text).length >= 2
}

// ---------- counts they asked for ----------

const NUMBER_WORDS = Object.freeze({ two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 })
// what a count counts, and the section kinds that show it
const ORDERED = ['process', 'timeline', 'funnel']
const COUNTED = Object.freeze([
  [/^(?:stages?|steps?|phases?)$/, ORDERED],
  [/^(?:milestones?|events?|eras?|moments?|dates?|years?)$/, ['timeline', 'process']],
  [/^(?:tips?|reasons?|ways?|tools?|facts?|stats?|statistics|trends?|items?|points?|lessons?|principles?|rules?|habits?|mistakes?|benefits?|features?|ideas?|pillars?|takeaways?)$/, ['process', 'stat', 'timeline', 'bar']],
])
const COUNT_RE = /\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+(?:(?:key|main|big|core|simple|essential|biggest|most important|launch|major)\s+)?([a-z]+)\b/gi

/** The counts the person asked for ("the 5 stages" → { n: 5, noun: 'stages', kinds }), 2 to 10, each noun once. */
export function requestedCounts(words) {
  const out = []
  for (const match of String(words ?? '').matchAll(COUNT_RE)) {
    const n = NUMBER_WORDS[match[1].toLowerCase()] ?? Number(match[1])
    const noun = match[2].toLowerCase()
    const kinds = COUNTED.find(([re]) => re.test(noun))?.[1]
    if (!kinds || n < 2 || n > 10 || out.some((c) => c.noun === noun)) continue
    out.push({ n, noun, kinds })
  }
  return out
}

const LIST_OF = Object.freeze({ process: 'steps', timeline: 'events', funnel: 'stages', stat: 'items', bar: 'items' })
export const listOf = (section) => section?.data?.[LIST_OF[section?.kind]] || null
const sectionsFor = (sections, count) => (sections || []).filter((s) => count.kinds.includes(s?.kind) && Array.isArray(listOf(s)))
/** The section that holds a count they asked for: the first of its kinds whose list is longest. → section or null */
export const sectionForCount = (sections, count) => sectionsFor(sections, count).sort((a, b) => listOf(b).length - listOf(a).length)[0] || null
/** Every list on the page that may hold a count they asked for. */
export const countedLists = (sections, count) => sectionsFor(sections, count).map(listOf)

// ---------- what they plainly asked for ----------

// words that name a list on the page and hardly anything else ("10 years of bread" and "3 tools" count other things)
const LIST_WORDS = /^(?:steps|stages|phases|tips|reasons|ways|mistakes|lessons|takeaways)$/
// words before an ask that turn it down, or say what happened to some of them ("5 mistakes to avoid" is still an ask)
const NOT_ASKED = /\b(?:not|never|no|none|without|except|avoid|skip(?:s|ped)?|omit|exclude|ignore|instead|rather|leave out|left out|remov(?:e|es|ed|ing)|drop(?:s|ped)?|cut(?:s|ting)?|sav(?:e|es|ed|ing)|lost|missed)\b|n['’]t\b/i
// "compare X" or "a comparison of X": a "price comparison site" or "how the comparison engine works" names something else
const COMPARE_ASK = /\bcompare\s+["'“‘]?\w|(?:^\s*|\ba\s+(?:[\w-]+\s+){0,3})comparison\s+(?:of|between)\b/i
// a number that counts nothing of its own, so it may take an earlier one's place ("the 7 stages, but only show 3"; "2 years
// of planning" counts years)
const BARE_NUMBER = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b(?![-–.,:/%]?\d|%)(?=\s*(?:$|[^\w\s]|(?:of|on|in|at|for|from|to|per|with|and|or|but|so|as|is|are|will|please|here|there|only|instead|max|maximum|ones|now|that|which)\b))/gi
// a number that is part of a range, a limit, a decimal or a change ("3 to 5 steps", "up to 5 steps", "from 7 steps")
const NOT_EXACT = /(?:\d\s*[-–—.,/]|\b(?:to|or|from|than|under|over|about|around|roughly|nearly|almost|least|most|every|another|between|and)|[~<>+])\s*$/i

/**
 * What the words ask for so plainly that the person can be told the page does not have it: a comparison only when they say
 * compare X or a comparison of X, a count only for a list word with an exact number that no later number replaces, and neither
 * in a clause that says not to.
 * The looser reads above (comparisonAsk, requestedCounts) are hints for the agent. → { comparison, counts: [{ n, noun, kinds }] }
 */
export function plainAsks(words) {
  const text = String(words ?? '')
  const clauses = text.split(/[;:!?\n()]|[,.](?!\d)|\s[-–—]\s|\bbut\b/i)
  const counts = []
  const bare = [...text.matchAll(BARE_NUMBER)].map((m) => ({ at: m.index, n: NUMBER_WORDS[m[1].toLowerCase()] ?? Number(m[1]) }))
  const replaced = (match, n) => {
    const at = text.lastIndexOf(match[0])
    return bare.some((later) => later.at > at && later.n !== n)
  }
  for (const clause of clauses) for (const match of clause.matchAll(COUNT_RE)) {
    const [count] = requestedCounts(match[0])
    if (!count || !LIST_WORDS.test(count.noun)) continue
    const before = clause.slice(0, match.index)
    if (NOT_ASKED.test(before)) continue
    const exact = !replaced(match, count.n) && !NOT_EXACT.test(before) && !/^\s+(?:from|away|behind|ahead)\b/i.test(clause.slice(match.index + match[0].length))
    counts.push({ ...count, exact })
  }
  return {
    comparison: clauses.some((c) => COMPARE_ASK.test(c) && !NOT_ASKED.test(c)),
    // two numbers for one word say how it changed, not how many to show
    counts: counts.filter((c) => c.exact && counts.every((o) => o.noun !== c.noun || o.n === c.n)).filter((c, i, all) => all.findIndex((o) => o.noun === c.noun) === i).map(({ exact: _, ...c }) => c),
  }
}

// ---------- what a sentence about a product says ----------

const STOP = new Set(('a an and are as at be been but by can for from has have in into is it its of on or our than that the their them '
  + 'they this to was were will with your you more most less much many very all any each every both only also just than then so such not no '
  + 'use uses using used vs versus compared compare comparison while which who what when where how why does do did').split(' '))
const stem = (w) => w.replace(/(?:ing|ed|es|s)$/, '')
const wordsOf = (text) => (String(text ?? '').toLowerCase().match(/[a-z0-9+.]+/g) || []).map((w) => w.replace(/^[.]+|[.]+$/g, '')).filter(Boolean)

/** The products content may say something about: Slatebox and the products slatebox.com compares it with. */
export const productsIn = () => PRODUCT_RES.map(({ label, slug, res }) => ({ label, ...(slug && { slug }), res }))

/** The products (of productsIn()) the text names. */
export const namesIn = (products, text) => products.filter((p) => p.res.some((r) => r.test(String(text ?? ''))))

/** The words of a sentence that say something, the product names and filler left out, stemmed. */
export function claimWords(products, text) {
  let rest = String(text ?? '')
  for (const p of products) for (const r of p.res) rest = rest.replace(new RegExp(r.source, 'gi'), ' ')
  return [...new Set(wordsOf(rest).filter((w) => !STOP.has(w) && (w.length > 2 || /\d/.test(w))).map(stem))]
}

/** Whether `said` holds at least half of the (stemmed) claim words. */
export function holdsHalf(words, said) {
  const have = new Set(wordsOf(said).map(stem))
  return words.filter((w) => have.has(w)).length * 2 >= words.length
}
