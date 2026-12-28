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
/** The section that holds a count they asked for: the first of its kinds whose list is longest. → section or null */
export function sectionForCount(sections, count) {
  const fits = (sections || []).filter((s) => count.kinds.includes(s?.kind) && Array.isArray(s.data?.[LIST_OF[s.kind]]))
  return fits.sort((a, b) => b.data[LIST_OF[b.kind]].length - a.data[LIST_OF[a.kind]].length)[0] || null
}
export const listOf = (section) => section?.data?.[LIST_OF[section?.kind]] || null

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
