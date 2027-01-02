/**
 * A headline that counts what the page shows ("A warmer planet, in seven numbers") and counts wrong: the count goes, the rest stays.
 * The agent writes it before code leaves out what has no room. No Meteor here.
 */
import { factRefs } from './content.mjs'
import { listOf } from './compare.mjs'

const ONES = Object.entries({
  en: 'one two three four five six seven eight nine ten eleven twelve', es: 'uno dos tres cuatro cinco seis siete ocho nueve diez once doce',
  de: 'eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf', fr: 'un deux trois quatre cinq six sept huit neuf dix onze douze', pt: 'um dois três quatro cinco seis sete oito nove dez onze doze',
}).flatMap(([, words]) => words.split(' ').map((word, i) => [word, i + 1]))
const COUNT = new Map([...ONES, ['duas', 2]])
const THINGS = 'numbers|facts|figures|stats|statistics|measures|measurements|indicators|números|cifras|datos|hechos|medidas|indicadores|zahlen|fakten|daten|kennzahlen|chiffres|faits|données|indicateurs|dados|fatos'
// Only where it surely counts: at the beginning, or behind a word a count stands behind. "Route 66 in numbers", "World War 2 facts" and "The Big Five in
// numbers" are names, and a count left standing harms less than a name cut short.
const LEADS = 'in|these|those|the|top|key|our|en|estos|estas|los|las|diese|die|ces|les|em|estes|os|as'
const CLAIM = new RegExp(`(?<=^\\s*|[:–—,.]\\s+|\\(|(?<!\\p{L})(?:${LEADS})\\s)(\\d{1,2}|${[...COUNT.keys()].join('|')})(\\s+(?:(?!(?:in|en|em|by)\\s)\\p{L}+\\s+)?(?:${THINGS}))(?!\\p{L})`, 'giu')

export function trueCounts(content) {
  const body = content.sections.filter(({ kind }) => !['title', 'hero', 'footer'].includes(kind))
  const shown = new Set([new Set(factRefs(body).map(({ fact }) => fact)).size, ...body.map((section) => (listOf(section) ?? []).length)])
  const read = (text) => (typeof text !== 'string' ? text : text.replace(CLAIM, (all, said, rest, at) => {
    const n = COUNT.get(said.toLowerCase()) ?? Number(said)
    if (n < 2 || shown.has(n)) return all
    const left = rest.trimStart()
    return at === 0 ? left[0].toUpperCase() + left.slice(1) : left
  }))
  const heads = (from) => Object.fromEntries(['title', 'subtitle', 'kicker', 'keyMessage'].filter((key) => typeof from?.[key] === 'string').map((key) => [key, read(from[key])]))
  return { ...content, ...heads(content), sections: content.sections.map((one) => (one.kind === 'title' && one.data ? { ...one, data: { ...one.data, ...heads(one.data) } } : one)) }
}
