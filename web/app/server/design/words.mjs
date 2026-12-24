// The words on a design: only what the person gave, cut into numbered pieces, and at most one line written for them.
// The model proposes the pieces; this decides. A fact nobody gave ends the run (given.mjs designProblem), so nothing invented is ever set, drawn or shown. Pure.
import { PAGE_ID } from '../exec/design-draft.mjs'
import { designProblem } from './given.mjs'
import { noticesLeftOut, turnedRound } from './facts.mjs'

export const LEVELS = Object.freeze(['headline', 'second', 'small'])
export const WORD_LIMITS = Object.freeze({ pieces: 30, chars: 220, total: 1400, ours: 90, question: 200 })

const plain = (text) => String(text ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[’‘`´]/g, "'")
export const tokensOf = (text) => plain(text).match(/[\p{L}\p{N}]+/gu) ?? []
// joining words, and ways of writing what they gave: "9am to noon" for "9-12", "May 3rd" for "the third of May"
const JOINS = new Set('a an and at by for from in is of on or the to with de del el la las los en y a da das do dos e em o os au aux le les du et la un une der die das den dem ein eine im am um und von zum zur il lo gli e di am pm a.m p.m st nd rd th o clock no tel'.split(' '))

// how people type, and how it is printed: "til sunday nite", "were hiring!!"
const TYPED = Object.freeze({ til: ['until'], till: ['until'], nite: ['night'], tonite: ['tonight'], thru: ['through'], u: ['you'], ur: ['your'], pls: ['please'], plz: ['please'], thx: ['thanks', 'thank', 'you'], w: ['with'], were: ['we', 're'], im: ['i', 'm'], shes: ['she'], hes: ['he'], its: ['it'] })

/** One letter added, missing, changed or swapped, in a word long enough for that to be a spelling put right. */
function near(a, b) {
  if (a.length < 5 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1
  if (a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)) return true
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)
}

const DAYS = [/^sun(day)?$/, /^mon(day)?$/, /^tue(s|sday)?$/, /^wed(nesday)?$/, /^thu(r|rs|rsday)?$/, /^fri(day)?$/, /^sat(urday)?$/]
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

/** The words in a piece that the request does not have. */
export function strangers(text, design) {
  const theirs = new Set(tokensOf(design.words))
  for (const word of [...theirs]) for (const printed of TYPED[word] ?? []) theirs.add(printed)
  const all = [...theirs]
  const known = (token) => theirs.has(token) || JOINS.has(token) || /^\d/.test(token) // numbers: designProblem checks each
    || all.some((word) => near(token, word)) || all.some((word) => word.length >= 4 && (word === `${token}s` || token === `${word}s`))
    || design.dates.some((date) => DAYS[date.weekday].test(token) || (token.length >= 3 && MONTHS[date.month].startsWith(token)))
    || all.some((word) => word.length >= 3 && MONTHS.some((month) => month.startsWith(word) && month.startsWith(token) && token.length >= 3))
    || all.some((word) => DAYS.some((day) => day.test(word) && day.test(token)))
  return [...new Set(tokensOf(text).filter((token) => !known(token)))]
}

// What only they can say: a price, an offer, who may come, what to do, how good it is.
const PROMISE = /\b(?:free|sales?|discounts?|deals?|offers?|off|save|win|prizes?|gifts?|guaranteed?|refunds?|tickets?|parking|included?|all ages|everyone|anyone|members?|call|text|email|visit|register|sign up|rsvp|reserve|open|closed|until|every|daily|weekly|award\S*|best|cheapest|largest|biggest|certified|licensed|trusted|since|limited|last chance|gratis|gratuit\w*|kostenlos)\b/i
const LINK = /https?:|www\.|[\w-]+\.(?:com|org|net|io|co)\b|@/i
/** The one short question the model may ask instead of a design, or null when it is not one. */
export function questionOf(text) {
  const said = String(text ?? '').replace(/\s+/g, ' ').trim()
  return said && said.length <= WORD_LIMITS.question && said.endsWith('?') && !LINK.test(said) && !/[<>{}]/.test(said) ? said : null
}

// A shape they asked for ("16:9") is about the page, not on it.
const SHAPE = /(?<![\d:])(?:16 ?: ?9|9 ?: ?16|4 ?: ?5|5 ?: ?4|3 ?: ?4|4 ?: ?3|1 ?: ?1)(?![\d:]|\s*(?:am|pm)\b)/gi
// "9-12" is two numbers, as "9 to 12" is; a phone number is one (555-0164), and so is a date (2026-05-03)
const spelledOut = (text) => String(text).replace(/(?<![\d./-])(\d{1,2}(?::\d\d)?) ?[-–—] ?(\d{1,2}(?::\d\d)?)(?![\d/-]|\.\d)/g, '$1 to $2')
// all they wrote: the request, what they said before it and what their slate says
const saidIn = (design) => `${design.words.replace(SHAPE, ' ')}\n${design.known ?? ''}`
const turned = (words, design) => turnedRound(words.map((word) => word.text), saidIn(design))
/** Why the words alone can't be shown, or null: facts left out, never given (the old way's own check), or turned round (facts.mjs). */
export const factProblem = (words, design) => missedOrAdded(words, design) ?? (turned(words, design).join('; ') || null)
const missedOrAdded = (words, design) => designProblem(asNodes(words, design), { ...design, words: spelledOut(design.words.replace(SHAPE, ' ')), colors: [], avoid: [], own: words.filter((word) => word.by === 'ours').map((word) => spelledOut(word.text)) })
const asNodes = (words, { page }) => [
  { options: { id: PAGE_ID, text: '', x: 0, y: 0, xPos: 0, yPos: 0, width: page.width, height: page.height } },
  ...words.map(({ n, text }) => ({ options: { id: `w${n}`, text: spelledOut(text), x: 10, y: 10, xPos: 10, yPos: 10, width: 10, height: 10 } })),
]

/**
 * What the model cut their words into, checked. → { words: [{ n, text, by, level }], wrong: [sentences for the retry], soft, left }
 * Nothing wrong: `words` can be set. `soft` faults are said once and then let be. left: names and notices of theirs that
 * are not on the page, which the person is told.
 */
export function checkWords(answer, design, { ownLine = true } = {}) {
  const wrong = []
  const soft = []
  const list = Array.isArray(answer) ? answer : []
  const words = []
  const seen = new Set()
  for (const item of list.slice(0, WORD_LIMITS.pieces + 1)) {
    const text = typeof item?.text === 'string' ? item.text.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim() : ''
    if (!text) continue
    if (!Number.isInteger(item.n) || seen.has(item.n)) { wrong.push('give every piece of words its own whole number'); continue }
    seen.add(item.n)
    words.push({ n: item.n, text, by: item.by === 'ours' ? 'ours' : 'them', level: LEVELS.includes(item.level) ? item.level : 'small' })
  }
  if (!words.length) return { words, wrong: ['there are no words: cut what they gave into pieces'], soft, left: [] }
  if (words.length > WORD_LIMITS.pieces || words.reduce((sum, w) => sum + w.text.length, 0) > WORD_LIMITS.total || words.some((w) => w.text.length > WORD_LIMITS.chars)) wrong.push('there are too many words for one page: use only what goes on it')
  // a line said to be ours that is only theirs is theirs
  for (const word of words) if (word.by === 'ours' && !strangers(word.text, design).length) word.by = 'them'
  const ours = words.filter((w) => w.by === 'ours')
  if (ours.length > (ownLine && !design.only ? 1 : 0)) wrong.push(ownLine && !design.only ? 'only one line may be ours' : 'use only their words, with no line of ours')
  for (const { text } of ours) {
    if (/\d/.test(text) || text.length > WORD_LIMITS.ours || text.split(/[.!?]\s+\S/).length > 2) wrong.push(`our line is one short sentence with no number in it: "${text.slice(0, 60)}"`)
    const promise = PROMISE.exec(text)?.[0]
    if (promise) wrong.push(`our line promises something ("${promise}"): only they can say that`)
    const names = text.split(/\s+/).slice(1).filter((word, i, all) => /^\p{Lu}\p{Ll}/u.test(word) && !/[.!?:]$/.test(all[i - 1] ?? '') && strangers(word, design).length)
    if (names.length) wrong.push(`our line names something they did not: ${names.slice(0, 3).join(', ')}`)
  }
  for (const word of words) {
    if (word.by !== 'them') continue
    const added = strangers(word.text, design)
    if (added.length) wrong.push(`"${word.text.replace(/\s+/g, ' ').slice(0, 60)}" has words they did not say: ${added.slice(0, 5).join(', ')}`)
  }
  wrong.push(...turned(words, design))
  const problem = missedOrAdded(words, design)
  if (problem) wrong.push(problem.replace(/\. Draw the whole .*$/s, '').replace(/^the .*? is not what they asked for: /, ''))
  const heads = words.filter((w) => w.level === 'headline')
  if (heads.length !== 1) soft.push('choose exactly one headline')
  else if (tokensOf(heads[0].text).length > 8) soft.push('the headline is six words at most: put the rest in a second piece')
  const on = new Set(tokensOf(words.map((w) => w.text).join(' ')))
  // a color they asked for is on the page as a color; "nothing else on it" leaves out the rest on purpose
  const colors = new Set([...design.colors, ...design.avoid].flatMap(({ said }) => tokensOf(said)))
  const names = design.only ? [] : togetherIn(design.words, namesIn(design.words).filter((name) => !tokensOf(name).every((token) => on.has(token) || colors.has(token))))
  if (names.length) soft.push(`these names of theirs may be missing: ${names.slice(0, 5).join(', ')}`)
  const notices = design.only ? [] : noticesLeftOut(words.map((w) => w.text), design.words)
  if (notices.length) soft.push(`this is missing: ${notices.slice(0, 3).join('; ')}`)
  return { words: oneHeadline(words), wrong: [...new Set(wrong)], soft, left: [...names, ...notices].slice(0, 5) }
}

/**
 * Pieces that were wrong twice, put right by code where their own words say how: a price by itself goes back beside its thing
 * (one whose thing is on no piece goes, and comes back with it),
 * a number left out comes back in the words they wrote around it, and a line of ours that may not be there goes. → pieces to
 * check again (checkWords decides, as for any others), or null when there is nothing to mend.
 */
export function mendWords(words, design) {
  const said = String(design.words ?? '').replace(/\s+/g, ' '), PRICE = /^[$€£¥]?\s?\d+(?:[.,]\d{1,2})?\s?[$€£¥]?$/
  const literal = (text) => text.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), inWords = (text) => (text.match(/[\p{L}\p{N}]+/gu) ?? []).join('[^\\p{L}\\p{N}]+')
  const find = (pattern) => new RegExp(pattern, 'iu').exec(said)
  let list = words.filter((word) => word.by !== 'ours').map((word) => ({ ...word }))
  /** The words they wrote around it, from one mark to the next. */
  const around = (at) => {
    const from = Math.max(0, ...[...said.slice(0, at).matchAll(/[.!?;:,]\s/g)].map((mark) => mark.index + mark[0].length)), end = /[.!?;:,](?=\s|$)/.exec(said.slice(at))
    return said.slice(from, end ? at + end.index : undefined).trim().replace(/^(?:and|or|y|et|und)\s+/i, '')
  }
  const add = (text) => {
    if (!text || text.length > 80 || list.length >= WORD_LIMITS.pieces) return false
    list.push({ n: Math.max(0, ...list.map(({ n }) => n)) + 1, text: text[0].toUpperCase() + text.slice(1), by: 'them', level: 'small' })
    return true
  }
  for (const price of list.filter(({ text }) => PRICE.test(text.trim()))) {
    const alone = `(?<![\\d.,$€£¥])${literal(price.text)}(?![.,:]?\\d)`, clause = around(find(alone)?.index ?? 0), gap = PRICE.test(clause) ? '[\\s:,–—-]+' : '[\\s:–—-]+'
    // the longest piece they wrote right beside it, before it first
    const near = (pattern) => list.filter((one) => one !== price && /\p{L}/u.test(one.text) && find(pattern(inWords(one.text)))).sort((a, b) => b.text.length - a.text.length)[0]
    const thing = near((text) => `(?<![\\p{L}\\p{N}])${text}${gap}${alone}`) ?? near((text) => `${alone}\\s+${text}(?![\\p{L}\\p{N}])`)
    if (!find(alone) || (!thing && PRICE.test(clause))) return null
    list = list.filter((one) => one !== price)
    if (thing) thing.text = `${thing.text} ${price.text.trim()}`
    else if (!add(clause)) return null
  }
  for (let turn = 0; turn < WORD_LIMITS.pieces; turn += 1) {
    const left = /it leaves out (\d+)[^;]*?, which they gave/.exec(missedOrAdded(list, design) ?? '')?.[1]
    // (the check names a number without its marks: 5550101 for 555-0101)
    const at = left ? find(`(?<!\\d)${[...left].join('[\\s().,:-]{0,2}')}(?!\\d)`)?.index : undefined
    if (at === undefined) break
    // a year goes back on the date it stands behind
    const date = /^(?:19|20)\d\d$/.test(left) && /(\p{L}{3,}\.?) (\d{1,2})(?:st|nd|rd|th)?,? $/u.exec(said.slice(0, at))
    const day = date && list.find((one) => new RegExp(`${date[1].slice(0, 3)}\\p{L}*\\.? ${date[2]}(?:st|nd|rd|th)?$`, 'iu').test(one.text))
    if (day) day.text = `${day.text}, ${left}`
    else if (!add(around(at))) break
  }
  return list.length && JSON.stringify(list) !== JSON.stringify(words) ? list : null
}

const PLACES = /^(?:Instagram|Insta|Facebook|LinkedIn|Twitter|TikTok|WhatsApp|Pinterest|Threads|Bluesky|Canva|Slatebox|Post|Flyer|Poster|Story|Card|Menu|Invitation|Letter|Please|Thanks|Thank|Use|Make|Add|Put|Include)$/i
/** Names in a request: capitalized words that do not open a sentence or a line. */
export function namesIn(text) {
  const out = []
  const lines = String(text ?? '').split(/\n|[.!?:]\s/)
  for (const [at, line] of lines.entries()) {
    const all = line.trim().split(/\s+/)
    // a few words by themselves at the end, each with a capital, are who it is from: "... Rosie's Bakery"
    if (at && at === lines.length - 1 && all.length <= 4 && all.every((word) => /^(?:\p{Lu}|\d|&|and$|of$|the$)/u.test(word))) { out.push(...all.filter((word) => /^\p{Lu}\p{Ll}{2,}/u.test(word)).map((word) => word.replace(/[^\p{L}\p{N}'-]+$/u, '').replace(/['’]s$/, '')).filter((word) => !PLACES.test(word))); continue }
    if (all.filter((word) => /^\p{Lu}/u.test(word)).length > all.length * 0.7) continue // all capitals, or a title: no telling
    for (const word of all.slice(1)) if (/^\p{Lu}\p{Ll}{2,}/u.test(word)) { const name = word.replace(/[^\p{L}\p{N}'-]+$/u, '').replace(/['’]s$/, ''); if (!PLACES.test(name) && !DAYS.some((day) => day.test(plain(name)))) out.push(name) }
  }
  return [...new Set(out)]
}

/** Names that stand side by side in the request, as one: Dana, Reyes → Dana Reyes. */
function togetherIn(text, names) {
  const out = []
  for (const name of names) {
    const last = out.at(-1)
    if (last && String(text).replace(/\s+/g, ' ').includes(`${last} ${name}`)) out[out.length - 1] = `${last} ${name}`
    else out.push(name)
  }
  return out
}

/** Exactly one headline: the first said to be one, else the shortest second piece. The others are second. */
function oneHeadline(words) {
  const heads = words.filter((w) => w.level === 'headline')
  const chosen = heads[0] ?? [...words].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.text.length - b.text.length)[0]
  return words.map((w) => ({ ...w, level: w === chosen ? 'headline' : w.level === 'headline' ? 'second' : w.level }))
}
