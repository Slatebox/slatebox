// Finding a font by how it feels, by what it is for, or by the languages it writes: one search for the picker, the
// chat and agents (fonts.list). The list itself is catalog.mjs. Pure.
import { FAMILIES, FEELINGS, PAIRS } from './catalog.mjs'

export { FEELINGS }

const plain = (text) => String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
// Two words that say one thing: "sans serif" is no serif at all, and a comic sans is a casual hand, not a plain sans.
const said = (q) => plain(q).replace(/\bcomic[\s-]+sans\b/g, 'comic handwritten').replace(/\bsans[\s-]+serif\b/g, 'sans')
const words = (text) => plain(text).split(/[^a-z0-9]+/).filter(Boolean)
// what people add around the word that matters
const FILLER = new Set(['a', 'an', 'and', 'the', 'for', 'of', 'in', 'to', 'with', 'my', 'our', 'me', 'something', 'some', 'font', 'fonts', 'typeface', 'lettering', 'letters', 'style', 'look', 'looks', 'like', 'that', 'feels', 'feel', 'very', 'more', 'please'])
// other words for what the list says
const SAME = Object.freeze({
  handwriting: 'handwritten', cursive: 'flowing script', calligraphy: 'flowing calligraphy', brush: 'brush script', bold: 'loud heavy', big: 'loud', strong: 'loud sturdy', tall: 'narrow tall',
  thin: 'thin light', skinny: 'narrow', condensed: 'narrow condensed', compressed: 'narrow condensed', modern: 'clean modern', minimal: 'clean', simple: 'clean', professional: 'clean corporate',
  fancy: 'elegant', luxury: 'elegant luxury', classy: 'elegant', romantic: 'romantic wedding', fun: 'friendly fun', playful: 'friendly', cute: 'friendly kids', childish: 'kids', children: 'kids', kid: 'kids',
  old: 'vintage', retro: 'retro vintage', antique: 'vintage', serious: 'bookish', book: 'bookish', reading: 'bookish reading', monospace: 'mono', coding: 'code', computer: 'technical computer',
  movie: 'film', theatre: 'theater', birthday: 'party birthday', restaurant: 'menu', russian: 'cyrillic', ukrainian: 'cyrillic', bulgarian: 'cyrillic', serbian: 'cyrillic',
  christmas: 'flowing script', holiday: 'flowing script', halloween: 'blackletter rough western', baby: 'friendly soft', birthdays: 'party', school: 'school classroom',
  football: 'sport sports varsity', soccer: 'sport sports varsity', basketball: 'sport sports varsity', baseball: 'sport sports varsity', sports: 'sport varsity',
  business: 'clean corporate', resume: 'clean corporate', office: 'clean corporate', church: 'elegant classical', funeral: 'elegant classical', memorial: 'elegant classical', estate: 'elegant clean', graffiti: 'rough marker brush', horror: 'blackletter rough',
})

const ROWS = FAMILIES.map((f) => {
  const pairs = PAIRS.filter((p) => p.heading === f.name || p.text === f.name)
  const feeling = FEELINGS.find((one) => one.id === f.feel)
  return {
    font: f, name: plain(f.name), nameWords: words(f.name),
    strong: new Set([...words(f.words), ...words(feeling?.name), ...f.scripts.flatMap(words)]),
    weak: new Set([...words(f.use), ...words(feeling?.hint), ...pairs.filter((p) => p.heading === f.name).flatMap((p) => words(p.good))]),
  }
})
const near = (set, word) => set.has(word) || (word.length > 3 && [...set].some((w) => w.startsWith(word) || (w.length > 3 && word.startsWith(w))))

/** Whether this family can be picked here: the studio's own only where it is on. */
export const offered = (font, studio) => studio || font.set !== 'design'

/**
 * The fonts that answer a few words, best first; all of them, in the list's order, when nothing is asked.
 * { feeling: one of FEELINGS' ids; script: 'Cyrillic', 'Greek' ...; studio: whether the studio's own are offered }
 */
export function findFonts(q = '', { feeling = null, script = null, studio = true } = {}) {
  const asked = words(said(q)).filter((w) => !FILLER.has(w))
  const whole = plain(q).trim()
  const rows = ROWS.filter(({ font }) => offered(font, studio) && (!feeling || font.feel === feeling) && (!script || font.scripts.some((s) => plain(s) === plain(script))))
  if (!asked.length) return rows.map((row) => row.font)
  const scored = []
  for (const [at, row] of rows.entries()) {
    let score = row.name === whole ? 100 : whole.length > 1 && row.name.startsWith(whole) ? 40 : 0
    let met = 0
    for (const word of asked) {
      const also = Object.hasOwn(SAME, word) ? words(SAME[word]) : []
      const best = Math.max(
        row.nameWords.includes(word) ? 12 : row.nameWords.some((w) => w.startsWith(word)) ? 8 : 0,
        near(row.strong, word) ? 5 : 0,
        also.reduce((sum, w) => sum + (row.strong.has(w) ? 3 : 0), 0),
        near(row.weak, word) || also.some((w) => row.weak.has(w)) ? 2 : 0,
      )
      if (best) met += 1
      score += best
    }
    // most of what was asked is met: "tall poster" is not every poster and every tall face alike
    if (score && (score >= 40 || met * 2 >= asked.length)) scored.push({ font: row.font, score: score + met * 2, at })
  }
  return scored.sort((a, b) => b.score - a.score || a.at - b.at).map((s) => s.font)
}

/** The family of this name, any case, or a CSS list by its first name; undefined when it is not one of ours. */
export function fontNamed(name) {
  const wanted = plain(String(name ?? '').split(',')[0].replace(/['"]/g, '')).trim()
  return FAMILIES.find((f) => plain(f.name) === wanted)
}

/** What goes with a font: [{ name, as: 'text' | 'heading', why, good }], `as` being what the other one is for. */
export function goesWith(name, { studio = true } = {}) {
  const font = fontNamed(name)
  if (!font) return []
  return PAIRS.filter((p) => p.heading === font.name || p.text === font.name)
    .map((p) => (p.heading === font.name ? { name: p.text, as: 'text', why: p.why, good: p.good } : { name: p.heading, as: 'heading', why: p.why, good: p.good }))
    .filter((p) => offered(fontNamed(p.name), studio))
}

/** The pairs as they are, headings first; only those whose two fonts are offered. */
export const fontPairs = ({ studio = true } = {}) => PAIRS.filter((p) => offered(fontNamed(p.heading), studio) && offered(fontNamed(p.text), studio))

/** The feelings with their fonts, in order: [{ id, name, hint, fonts }]. */
export const byFeeling = (fonts) => FEELINGS.map((f) => ({ ...f, fonts: fonts.filter((font) => font.feel === f.id) })).filter((f) => f.fonts.length)
