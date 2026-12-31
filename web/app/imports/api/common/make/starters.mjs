// The finished designs a pick shows at once, in a person's own words: which ones a kind has, each fetched only when it is
// asked for (their drawings are 430 KB of source), filled by rule (said.mjs) and laid out as real pages of a design, so the page's
// bar, exact sizes, Duplicate and every download work on them from the first moment. The page draws them as they type, and the
// server and an open slate make them from the same call, so what was picked is what opens. No agent, nothing counted.
import { partsAsStored, sizeMark } from '../design/piece.mjs'
import { fillStarter, onPage, pagePlaces, r1 } from '../library-designs/kit.mjs'
import { makeOf } from './list.mjs'
import { dayDoubt, eventful } from './read.mjs'
import { FACT, TYPE } from './facts.mjs'
import { saidOf } from './said.mjs'
import { NO_ONE, nameSaid } from './resume-card.mjs'
import { LOOK_NAMES, looksFor, looksOf, yourWords } from './your-words.mjs'
import { WORDS_SAID } from '../words-limit.mjs'

// (its own words are in the picture: "Space night" is no headline for a telescope evening, "Open day" none for a house on sale)
// occasion: the one it is drawn for; who: the part it says largest, without which it says nothing; when: anything else it needs
const file = (load, occasion = null, who = null, when = null) => Object.freeze({ load, occasion, who, when })
const KIDS = new Set(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'])
const isKid = ({ parts: { age } }) => !age || KIDS.has(String(age).toLowerCase()) || Number(age) <= 12
// ("Ada and Max" cannot stand over "is five.")
const isOne = ({ many, parts }) => !many || !parts.age
// (a post says one thing: its title. A finished one is shown for what its picture shows, and for words it has room for)
const word = (words) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, 'iu')
const shows = (words, most, more, but = null) => { const its = word(words), other = but && word(but); return ({ text, parts: { title = '', about = '' } }) => its.test(text) && !other?.test(text) && title.length <= most && about.length <= more }
// (a few words that can grow line by line, and nothing sad: a saying, no news with a day or a number in it)
const NEWS = /\d|[:"“”]|(?<!\p{L})(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|january|february|march|april|june|july|august|september|october|november|december|tonight|today|tomorrow)(?!\p{L})/iu
const saying = ({ occasion, parts: { title = '', about = '' } }) => { const words = title.trim().split(/\s+/); return occasion !== 'memorial' && words.length > 1 && words.length <= 8 && title.length <= 40 && words.at(-1).length <= 9 && !about && !NEWS.test(title) }
const FILES = Object.freeze({
  'reef-knot': file(() => import('../library-designs/reef-knot.mjs'), 'wedding', 'names'),
  'full-bloom': file(() => import('../library-designs/full-bloom.mjs'), 'wedding', 'names'),
  'two-brushes': file(() => import('../library-designs/two-brushes.mjs'), 'wedding', 'names'),
  toasted: file(() => import('../library-designs/toasted.mjs'), 'birthday', 'name', isOne),
  'hat-dinosaur': file(() => import('../library-designs/hat-dinosaur.mjs'), 'birthday', 'name', (said) => isKid(said) && isOne(said)),
  'one-more-peg': file(() => import('../library-designs/one-more-peg.mjs'), 'shower', 'name', ({ text }) => /(?<!\p{L})baby shower(?!\p{L})/iu.test(text)),
  'ruin-the-cloth': file(() => import('../library-designs/ruin-the-cloth.mjs'), 'dinner', 'host', ({ text }) => /(?<!\p{L})dinner at (?!\p{Ll})/iu.test(text)),
  unzipped: file(() => import('../library-designs/unzipped.mjs'), 'open', null, ({ text }) => /(?<!\p{L})open day(?!\p{L})/iu.test(text)),
  'empty-seat': file(() => import('../library-designs/empty-seat.mjs'), 'hiring', 'team'),
  'gym-planets': file(() => import('../library-designs/gym-planets.mjs'), 'school', 'school', ({ text }) => /(?<!\p{L})space night(?!\p{L})/iu.test(text)),
  'one-skewer': file(() => import('../library-designs/one-skewer.mjs'), null, 'dishes', ({ parts }) => (parts.dishes?.length ?? 0) <= 6),
  'wont-forget': file(() => import('../library-designs/wont-forget.mjs'), null, 'to', ({ parts }) => Boolean(parts.why || /thank/i.test(parts.title ?? ''))),
  'long-leash': file(() => import('../library-designs/long-leash.mjs'), null, 'name', ({ text }) => /(?<!\p{L})(?:dogs?|pupp(?:y|ies)|pets?|walks?)(?!\p{L})/iu.test(text)),
  'house-number': file(() => import('../library-designs/house-number.mjs'), null, 'number'),
  'first-bowls': file(() => import('../library-designs/first-bowls.mjs'), null, 'title', shows('noodles?|ramen|udon|soba|pho|laksa', 60, 70)),
  'did-the-thing': file(() => import('../library-designs/did-the-thing.mjs'), null, 'title', shows('graduat\\p{L}*|grads?|class of (?:20)?\\d\\d|diploma|degree|commencement', 56, 130)),
  'pistachio-bar': file(() => import('../library-designs/pistachio-bar.mjs'), null, 'title', shows('ice[ -]creams?|gelato|sorbet|popsicles?|ice pops?|pistachio', 56, 90, 'strawberr\\p{L}*|vanilla|chocolate|mango|lemon|cones?|sundaes?|cherry|raspberr\\p{L}*|coffee|coconut')),
  'long-lunch': file(() => import('../library-designs/long-lunch.mjs'), null, 'title', shows('birthday|lunch|dinner|brunch|supper|potluck|anniversary|feast|turns [4-9]\\d', 56, 70, '\\p{L}*school|kids?|child\\p{L}*|class|office|menu')),
  'a-lot': file(() => import('../library-designs/a-lot.mjs'), null, 'title', saying),
  bunday: file(() => import('../library-designs/bunday.mjs'), null, 'title', shows('buns?|baker(?:y|ies|s)?|bak(?:e|ed|ing)|pastr(?:y|ies)|sweet rolls?|cinnamon rolls?', 56, 130)),
})
const SOCIAL = ['first-bowls', 'did-the-thing', 'pistachio-bar', 'long-lunch', 'bunday', 'a-lot']
// each kind's designs, and the page of each that is the thing asked for
const HAS = Object.freeze({
  invitation: ['invitation', ['reef-knot', 'full-bloom', 'two-brushes', 'toasted', 'hat-dinosaur', 'one-more-peg', 'ruin-the-cloth']],
  flyer: ['letter', ['unzipped', 'empty-seat', 'gym-planets']],
  poster: ['poster', ['gym-planets', 'unzipped']],
  menu: ['letter', ['one-skewer']],
  card: ['front', ['wont-forget']],
  'business-card': ['us_front', ['long-leash', 'house-number']],
  post: ['post', SOCIAL],
  story: ['story', SOCIAL],
})
const drawnFor = (kind) => HAS[kind]?.[1] ?? []
/** Every design a kind has: the drawn ones, then the looks made of nothing but their own words (your-words.mjs). */
export const starterNames = (kind) => (HAS[kind] ? [...HAS[kind][1], ...looksOf(kind)] : [])
/** Whether a name is one this kind has: what the server lets a page ask for. */
export const isStarter = (kind, name) => starterNames(kind).includes(name)
const kept = new Map()
export async function loadStarter(name) {
  if (LOOK_NAMES.includes(name)) { if (!kept.has(name)) kept.set(name, yourWords(name)); return kept.get(name) }
  if (!FILES[name]) return null
  if (!kept.has(name)) kept.set(name, (await FILES[name].load()).default)
  return kept.get(name)
}

const THREE = 3 // and a fourth card for one drawn from their words, so a row is full
/**
 * A kind's designs in the order they fit what was said. One drawn for an occasion comes first when that is the occasion, and is
 * never shown for another: the rest are looks made of their own words. Nothing said yet: every drawn one, with its example words.
 */
export function startersFit(kind, text, now = new Date()) {
  const said = saidOf(text, now, kind), drawn = drawnFor(kind)
  const looks = looksFor(kind, said.occasion, said.parts)
  const fill = (names, least = THREE) => ({ said, names: [...names, ...looks.slice(0, Math.max(0, least - names.length))] })
  if (!says(said, kind)) {
    const fits = said.occasion ? drawn.filter((name) => FILES[name].occasion === said.occasion) : drawn
    return fill(fits.length || said.occasion ? fits : drawn, !said.occasion && drawn.length > THREE ? 7 : THREE)
  }
  // (another language: only a design none of whose words are ours in English once ours are left off)
  // (nor one that has no room for much of what they said, or for a line as long as theirs)
  const { place = '', reply = '', day = '', time = '', about = '' } = said.parts, long = place.length > 90 || place.split('\n').some((line) => line.length > 48) || reply.length > 84 || day.length > 36 || time.length > 40 || about.length > 150 || said.lines > 3
  const fits = long ? [] : drawn.filter((name) => { const { occasion, who, when } = FILES[name]; return (!occasion || occasion === said.occasion) && (!who || said.parts[who]) && (!when || when(said)) && (!said.tongue || occasion === 'wedding' || SOCIAL.includes(name)) })
  // when each of the three drawn ones would lose something they said, the third is one that has room for all of it
  const { names = [], title = '' } = said.parts, others = names.reduce((left, name) => left.replace(name, ''), title)
  return fill(fits.length >= THREE && (said.lines > 0 || (names.length > 0 && /\p{Lu}\p{L}+/u.test(others.slice(1)) && title.length > 0)) ? fits.slice(0, THREE - 1) : fits)
}
/** Whether they said anything a page can hold. */
const says = ({ parts }, kind) => Object.keys(parts).some((id) => !['what', 'team', 'host', 'hours', 'sign'].includes(id)) && Boolean(parts.title || parts.names || parts.name || kind !== 'post' && kind !== 'story')

/** What a slate made from these words is named, "Wren and Otis, invitation": who it is for and what it is. Null when they do not say. */
export function calledFrom(kind, said) {
  if (said.parts.name === NO_ONE) return null
  const { names, name, title } = said.parts, speaks = kind === 'post' || kind === 'story'
  const who = (speaks ? null : names ? names.slice(0, 2).join(` ${said.tongue?.and ?? 'and'} `) : name) ?? title?.replace(/[.!?]+$/, '')
  return who ? `${who.length > 60 ? `${who.slice(0, 60).replace(/\s+\S*$/, '')}…` : who}, ${makeOf(kind).label.toLowerCase()}`.slice(0, 80) : null
}

// ---- what of their words is not on it ---------------------------------------------------------------------------------------
// words that say nothing by themselves: a page without one of these has lost nothing. Every other word is accounted for.
const SMALL = new Set('a an the and or & of for to at in on by with from is are am be been was were it its this that these those there they we our ours us my me i you your so then also but as please his her their when where what who time date place starts starting start begins beginning open opens happening will'.split(' '))
// what a drawn design says by its picture and its own words, so it is not missing from it
const JOINS = new Set('para por de del la el los las y e i en a al con le les et du des à au aux pour avec il lo gli per di da em no na um und der die das den dem am um im in zu zur zum für von mit bei op om voor van het een'.split(' '))
const PICTURED = Object.freeze({
  wedding: /weds|marries|(?:you['’]re |you are )?invited(?: to)?|(?:(?:are|we['’]re|is|will be) )?(?:getting married|getting hitched|to be married|tying the knot|tie the knot|marry(?:ing)?)|(?:joyfully |warmly )?invites? you (?:to|to join us)|requests? the pleasure of your company|(?:the )?(?:wedding|marriage)(?: day| ceremony| celebration)?|save the dates?|hochzeit|heiraten|boda|mariage|matrimonio|casamento|bruiloft|casamos|join us|(?:in )?celebrat(?:e|ing)(?: the (?:wedding|marriage))?/giu,
  birthday: /(?:you['’]re |you are )?invited(?: to)?|(?:birthday|bday)(?: part(?:y|ies))?|party|turning|turns|years? old|celebrat(?:e|ing)|join us/giu,
  shower: /baby shower|honou?ring|(?:you['’]re |you are )?invited|join us/giu, dinner: /dinner/giu, open: /open day|join us/giu, school: /space night|join us/giu, hiring: /hiring/giu,
})
const folded = (words) => String(words ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/[“”„]/g, '"').replace(/\s+/g, ' ').trim()
const plainWord = (word) => folded(word).replace(/'s?$/u, '').replace(/'/g, '').replace(/[.\-_]+$/, '')
const wordsOf = (text) => [...String(text ?? '').matchAll(/[\p{L}\p{N}&](?:[\p{L}\p{N}@_+’'./-]*[\p{L}\p{N}])?/gu)]
const TH = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth', twenty: 'twentieth', thirty: 'thirtieth', forty: 'fortieth', fifty: 'fiftieth', sixty: 'sixtieth', seventy: 'seventieth', eighty: 'eightieth', ninety: 'ninetieth' }
const PARTED = new RegExp(`[\\p{L}\\p{N}&](?:[\\p{L}\\p{N}@_+’'./-]*[\\p{L}\\p{N}])?|${FACT}`, 'gu')
// words that go with what follows them when it is named: "hosted by Ana and Ben", "their daughter"
const LEADS = /(?:(?:^|(?<=\s))(?:hosted|sponsored|made|led|held)?\s?(?:by|with|from|for|near|the|their|our|my|his|her|no|every|a|an|until|of|at|to|on|in)\s+){1,3}$/iu
/**
 * What they said that a page does not say, in their own words: ["Black tie", "Parking at the church", "3 pm"]. A time, a day, a
 * price or a number is on it only as they wrote it; `small` is set when all that is missing is what the design says in its own way.
 */
export function leftOff(said, shown, { occasion = null } = {}) {
  const page = ` ${folded(shown.join(' '))} `, on = new Set(shown.flatMap((text) => wordsOf(text).map(([word]) => plainWord(word))))
  for (const word of [...on]) for (const part of word.split('/')) on.add(part)
  const has = (fact) => {
    const plain = folded(fact)
    // ("March 1" is not on a page that says "March 12", nor "6" on one that says "6:30")
    for (let at = page.indexOf(plain); plain && at >= 0; at = page.indexOf(plain, at + 1)) if (!/[\p{L}\p{N}]|\d[.:,]$/u.test(page.slice(Math.max(0, at - 2), at).slice(/\d[.:,]$/.test(page.slice(at - 2, at)) && /^\d/.test(plain) ? 0 : -1)) && !/^(?:[\p{L}\p{N}]|[.:,]\d)/u.test(page.slice(at + plain.length))) return true
    return false
  }
  if (said.parts.age && on.has(plainWord(said.parts.age))) for (const word of [TH[said.parts.age.toLowerCase()] ?? `${said.parts.age}th`, `${said.parts.age}st`, `${said.parts.age}nd`, `${said.parts.age}rd`, 'years', 'old']) on.add(word)
  const { t, full, of } = said.content, words = t.replace(/\uf8ff/g, '.')
  const pictured = occasion ? [...words.matchAll(PICTURED[occasion])].map(({ index, 0: found }) => [index, index + found.length]) : []
  let small = false
  const missing = [...words.matchAll(PARTED)].filter((match) => {
    const [fact] = new RegExp(`^${FACT}$`, 'u').test(match[0]) ? of(match[0]) : []
    if (!fact) { const word = plainWord(match[0]); if (SMALL.has(word) || on.has(word) || (said.greeted && (on.has(`${word}s`) || on.has(word.replace(/s$/, '')) || /^(?:sympathy|condolences?|xmas)$/.test(word))) || (said.tongue && JOINS.has(word))) return false; if (pictured.some(([from, to]) => match.index >= from && match.index < to)) { small = true; return false } return true }
    if (has(fact.said) || (fact.kind === 'time' && has(fact.said.replace(/^(?:from|at|between) /i, '')))) return false
    if (fact.kind === 'short') return !on.has(plainWord(fact.said))
    if (fact.kind === 'quote') return !has(fact.said.slice(1, -1))
    // (a day that was given with the wrong weekday stands without it, and that is said; a holiday stands as its date)
    if (fact.kind === 'day') return !has(fact.day.print) && !(fact.day.line && has(fact.day.line))
    return true
  })
  const runs = []
  for (const match of missing) {
    const last = runs.at(-1), end = match.index + match[0].length, between = last && words.slice(last.end, match.index)
    // two words with only small ones between them are one thing they said
    if (last && !/[,;:.!?\n()]/.test(between) && wordsOf(between).every(([word]) => SMALL.has(plainWord(word)))) last.end = end
    else runs.push({ start: match.index, end })
  }
  // "gluten free base +3" and "oat milk +0.75" are named whole, though "free delivery" and "oat latte" stand on the page: a word they wrote
  // more often than it is there is not there for both
  const times = (text, word) => wordsOf(text).filter(([one]) => plainWord(one) === word).length, sheet = shown.join(' ')
  const near = (text) => { const own = wordsOf(text).map(([word]) => plainWord(word)).filter((word) => !SMALL.has(word)); return own.length > 0 && own.length <= 2 && !/[,;:.!?\n()]/.test(text) && !new RegExp(FACT, 'u').test(text) && own.every((word) => times(words, word) > times(sheet, word)) }
  for (let i = runs.length - 1; i > 0; i -= 1) if (near(words.slice(runs[i - 1].end, runs[i].start))) { runs[i - 1].end = runs[i].end; runs.splice(i, 1) }
  for (const run of runs) {
    const before = words.slice(0, run.start).split(/[,;:.!?\n()]/).at(-1), after = words.slice(run.end).split(/[,;:.!?\n()]/)[0], apart = (from, to) => !has(full(words.slice(from, to)).trim())
    if (near(before) && apart(run.start - before.trimStart().length, run.end)) run.start -= before.trimStart().length
    if (near(after) && apart(run.start, run.end + after.trimEnd().length)) run.end += after.trimEnd().length
  }
  // "dress code garden party" is one thing they said, though a party is what the picture shows
  for (const run of runs) for (const [from, to] of pictured) if (from > run.end - 1 && /^ *$/.test(words.slice(run.end, from))) run.end = to
  const left = [...new Set(runs.map(({ start, end }) => { const lead = LEADS.exec(words.slice(Math.max(0, start - 30), start).split(/[,;:.!?\n()]/).at(-1)); return full(words.slice(start - (lead?.[0].length ?? 0), end)).trim() }))]
    // ("v2.0" is a letter and a number here, and one word on the page)
    .filter((words) => !has(words))
  return Object.assign(left, { small })
}
/** The parts a page of their own words goes without, and what somebody who made one would miss. */
function wants(kind, { occasion, parts, text }) {
  if (kind === 'business-card') return ['work', 'phone']
  if (kind === 'menu') return ['dishes']
  if (['card', 'post', 'story'].includes(kind)) return []
  if (occasion === 'hiring' || /(?<!\p{L})(?:lost|missing|found|for (?:rent|sale)|tutoring|lessons)(?!\p{L})/iu.test(text)) return ['reply']
  // (class rules, "Wash your hands", a poster about recycling: nobody comes to it, so nothing is missing)
  if (kind !== 'invitation' && !eventful(text) && !parts.day && !parts.time) return []
  return parts.place || kind !== 'poster' ? ['day', 'time', 'place'] : ['day', 'place']
}

/**
 * One design in these words. → { starter, page, called, filled, missing: [what it was not told, in words], added: [ours that stayed],
 * left: [theirs that it has no room for], doubt: what does not add up, or null }
 * page: the shape to show and open on. called: what its slate is named, "Wren and Otis, invitation", or the design's own name. Told nothing it can use, it keeps its own example words (filled: false).
 */
export function wordStarter(starter, kind, said) {
  const page = HAS[kind]?.[0], none = { missing: [], added: [], left: [], doubt: null }
  const parts = starter.plain ? starter.partsOf(kind) : starter.parts ?? [], own = new Set(said.own ?? [])
  if (!says(said, kind) || !parts.some(({ id }) => said.parts[id])) return { starter: starter.plain ? starter.example(kind) : starter, page, called: starter.title, filled: false, ...none }
  const called = calledFrom(kind, said) ?? starter.title, doubt = said.parts.day ? dayDoubt(said.day) : null
  // (a card says it over four sides, a business card over two)
  const shownOn = ({ pages }) => pages.filter(({ shape }) => kind === 'card' || shape.id === page || (kind === 'business-card' && shape.id === 'us_back')).flatMap(({ notes }) => notes.map(({ text }) => text).filter(Boolean))
  const told = (left, missing) => ({
    left: [...left], missing: missing.map(({ is }) => is), unsure: missing.filter(({ id }) => left.length > 0 || said.resume || maySay(said, id)).map(({ is }) => is), nearly: left.small, looks: said.looks ?? [], cut: Boolean(said.cut), resume: said.resume ?? null, keep: said.resume ? { text: said.text, ...(said.resume.asks && { unnamed: true }) } : null,
  })
  if (starter.plain) {
    // (a day that stands in a line of theirs is not said a second time)
    const made = starter.draw(kind, Object.fromEntries(Object.entries(said.parts).filter(([id]) => !own.has(id))), said.occasion)
    const crowded = ['card', 'business-card'].includes(kind) ? [] : made.pages.filter(({ shape, short }) => short && shape.id !== page).map(({ shape }) => shape.name)
    return { starter: made, page, called, filled: true, added: [], doubt, crowded, ...told(leftOff(said, shownOn(made)), parts.filter(({ id }) => wants(kind, said).includes(id) && !said.parts[id] && !isThere(said, id))) }
  }
  // "Open day at Alder & Finch": who it is and where it is are one, so the page says it once
  const { place, ...rest } = said.parts
  // (nor the jobs a second time under what the work is like)
  if (rest.jobs && rest.about && parts.some(({ id }) => id === 'jobs')) rest.about = rest.about.startsWith(rest.jobs) ? rest.about.slice(rest.jobs.length).replace(/^[.,\s]+/, '') || undefined : rest.about
  // (its one line for what guests should know: how old somebody turns is said above it, and more than a line is named as left off)
  if (rest.about && nameOf(starter) === 'toasted') { if (rest.age) rest.about = rest.about.replace(/(?:(?:^|(?<=[.!?] ))(?:(?:he|she|they)(?:['’]s| is|['’]re| are) )?(?:turning|turns) [\p{L}\d-]+(?:[.!?] ?|$))/iu, ''); if (rest.about.length > 64) delete rest.about }
  // ("Birthday dinner for Lou": how old Lou is was not said, and what it is stands in that place)
  if (rest.name && !rest.age && nameOf(starter) === 'toasted') { const called = calledIn(rest); if (called) rest.age = { called } }
  const once = place && parts.some(({ id }) => rest[id] === place)
  // what is printed is what they said: a line of ours stays only where they said it too ("Space night" on the space night poster, "Thank you" for "thanks")
  const plain = (words) => ` ${String(words).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `, typed = plain(said.text ?? '')
  const theirs = (words) => plain(words).split(' ').filter((word) => /\p{L}{4}/u.test(word)).every((word) => typed.includes(` ${word.slice(0, 5)}`))
  const { starter: filled, missing, added } = fillStarter(starter, once || !place ? rest : { ...rest, place }, { ours: theirs })
  const { occasion } = FILES[nameOf(starter)] ?? {}
  return { starter: filled, page, called, filled: true, added: added.filter((words) => !typed.includes(plain(words))), doubt, ...told(leftOff(said, shownOn(filled), { occasion }), missing.filter(({ id }) => !(once && id === 'place') && !isThere(said, id))) }
}
/** What a day for somebody is called, without the name: "Birthday dinner for Lou", "Lou's birthday dinner" → "Birthday dinner", or null. */
function calledIn({ name, title = '', what }) {
  const at = title.indexOf(name), before = title.slice(0, Math.max(0, at)).trim(), after = title.slice(at + name.length).trim()
  const said = at < 0 || title === name ? what : !after ? /^(.+?) (?:for|of)$/iu.exec(before)?.[1] : !before ? /^['’]s? (.+)$/u.exec(after)?.[1] : null
  return said && said.length <= 26 && !/\d/.test(said) ? said.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()) : null
}
// (a weekday in another language that stayed in the line it was said in)
const A_DAY = /(?<!\p{L})(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|wochenende|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)s?(?!\p{L})/iu
/** A time or a day that stands in a line of theirs ("Doors 7 pm for members"): the page says it, so nobody is asked for it. */
const isThere = ({ timed, dated, reached, own, parts }, id) => (id === 'place' && Boolean(own?.includes('place'))) || (['phone', 'reply'].includes(id) && reached) || (id === 'time' && timed) || (id === 'day' && (dated || A_DAY.test(`${parts.title ?? ''} ${parts.about ?? ''}`)))
/** Whether a line of theirs may say what no place was found for: then it is never said that they did not say it. */
function maySay({ loose, parts }, id) {
  // (an age, a price and "30th" are no time)
  const lines = `${parts.title ?? ''} ${parts.about ?? ''}`.replace(/(?:turning|turns|is) (?:\d+|\p{L}+)(?!\p{L})|\d+(?:st|nd|rd|th)(?!\p{L})|[$€£₹]\s?\d[\d.,]*|\d[\d.,]*\s?[€%]/giu, ' ')
  // ("11 Rosie's Cafe" may be the hour and where; "11 Mill Lane" is not)
  if (id === 'time' && /^\d{1,2}(?:[-–]\d{1,2})? /.test(parts.place ?? '') && !new RegExp(`(?<!\\p{L})${TYPE}(?!\\p{L})`, 'u').test(parts.place)) return true
  if (id === 'time') return /\d|(?<!\p{L})(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midnight|morning|afternoon|evening|night|sunset|sunrise|dusk|dawn|after|before|all day)s?(?!\p{L})/iu.test(lines)
  if (id === 'day') return /\d|(?<!\p{L})(?:week(?:end)?s?|month|day|january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|fall|autumn|winter|soon|christmas|thanksgiving|easter|halloween|hanukkah|diwali|passover|eid|nowruz)(?!\p{L})/iu.test(lines)
  // ("Garage sale Sat & Sun 8am rain or shine 42 W 3rd Ave", "Karaoke @ The Anchor": one line of theirs may hold the place)
  return Boolean(loose) || (id === 'place' && /\d|@|\S \p{Lu}/u.test(lines))
}
const nameOf = ({ slug }) => String(slug).replace(/^design-/, '')

/**
 * What was said after a design was opened, put where its designer has room for it: the design in the words before and in both,
 * compared. made: { make, starter, text, more? }; more: a sentence ("photographer, from noon"), or the facts a page was without
 * ({ time: "3 pm", place: "The orchard" }: design/facts.mjs reads them), which are never read again; pages: readPages'.
 * → { plans, words, pages, moved, smaller, made } or null when it says nothing the design was still without, or has no place for it. A note
 * somebody has changed since keeps its words.
 */
export async function moreSaid(made, more, pages, now = new Date()) {
  const starter = made && HAS[made.make] && await loadStarter(made.starter)
  return !starter ? null : typeof more === 'string' ? toldText(starter, made, more, pages, now) : toldParts(starter, made, more, pages, now)
}
function toldText(starter, made, more, pages, now) {
  // (a card made of a resume nobody's name was sure in: the name they say now takes the place held for it)
  const named = made.unnamed ? nameSaid(more) : null
  if (named) {
    const { unnamed: _, ...rest } = made, text = made.text.replace(`\n${NO_ONE}`, `\n${named}`), [was, next] = [made.text, text].map((words) => wordStarter(starter, made.make, withMore(startersFit(made.make, words, now).said, made.more)))
    const out = relaid(was, next, pages)
    return out && { ...out, words: [named], made: { ...rest, text } }
  }
  const said = more.trim().replace(/^(?:(?:and|also|please|oh)[, ]+)*(?:(?:can|could) you )?(?:(?:add|put(?: on)?|write|say) (?:that )?(?!["“]))?(?:(?:it['’]?s|it is) (?=(?:on|at|in|from) ))?(?:(?:the |our )?(?:date|day|time|place|address|location|venue|reply(?: line)?|rsvp|phone(?: number)?|number|email) is )?/iu, '')
  // ("he's turning 8 not 7" changes what is there: it is never one more line)
  if (!said || said.length > 300 || /\?\s*$/.test(said) || /(?<!\p{L})(?:not|instead)(?!\p{L})/iu.test(said) || /^(?:make|change|turn|set|move|delete|remove|draw|try|give|show|find|create|build|start|open|send|share|undo|use|replace|swap|what|who|how|why|can|could|do|does|is|are|i|let['’]?s|plan|schedule|vote|invite|remind)(?![\p{L}])/iu.test(said)) return null
  const text = [made.text?.trim().replace(/[.\s]+$/, ''), said].filter(Boolean).join('. ')
  const [was, next] = [made.text ?? '', text].map((words) => { const { said: read } = startersFit(made.make, words, now), full = withMore(read, made.more); return { read: full, one: wordStarter(starter, made.make, full) } })
  if (!next.one.filled) return null
  const fills = Object.keys(next.read.parts).filter((id) => !was.read.parts[id] && ASKED.has(id))
  // only when it adds: what was read before is read the same, and all of what they say now is on it
  if (!fills.length || Object.entries(was.read.parts).some(([id, value]) => !['about', 'hours'].includes(id) && JSON.stringify(next.read.parts[id]) !== JSON.stringify(value)) || next.one.left.length > was.one.left.length) return null
  const out = relaid(was.one, next.one, pages)
  return out && { ...out, made: { ...made, text } }
}
/** What was read, with the facts given since in their places. */
const withMore = (read, more) => { if (!more || !Object.keys(more).length) return read; const parts = { ...read.parts, ...more }; return { ...read, parts: { ...parts, hours: [parts.day, parts.time].filter(Boolean).join(', ') } } }
function toldParts(starter, made, facts, pages, now) {
  const { said } = startersFit(made.make, made.text ?? '', now)
  const parts = starter.plain ? starter.partsOf(made.make) : starter.parts ?? [], has = new Set(parts.map(({ id }) => id))
  if (!wordStarter(starter, made.make, said).filled || !Object.keys(facts).every((id) => has.has(id) || (id === 'day' || id === 'time') && has.has('hours'))) return null
  // what the page has by now and its first words did not say was given in between, whoever keeps that
  const given = { ...made.more }
  for (const id of ['day', 'time', 'place', 'reply']) if (!said.parts[id] && !given[id] && !facts[id]) { const own = pages[0]?.parts.find(({ partName: name }) => String(name ?? '').toLowerCase() === id)?.text; if (own) given[id] = String(own) }
  const more = { ...given, ...facts }, [was, next] = [given, more].map((one) => wordStarter(starter, made.make, withMore(said, one)))
  const out = relaid(was, next, pages), flat = (words) => String(words).replace(/\s+/g, ' ').toLowerCase()
  // every fact is on it word for word, or this is not the place for it
  return out && Object.values(facts).every((fact) => out.lines.some((words) => flat(words).includes(flat(fact)))) ? { ...out, made: { ...made, more } } : null
}
const plainly = (words) => String(words).toLowerCase().replace(/[^\p{L}\p{N}$€£%]+/gu, ' ').trim()
/** From a design as it was laid out to the same one with more to say, on pages somebody may have changed: each note's own change. */
function relaid(was, next, pages) {
  const page = pages.find(({ id }) => next.starter.pages.some(({ shape }) => id.endsWith(`${shape.id}_page`)))
  if (!page) return null
  const prefix = page.id.slice(0, page.id.length - next.starter.pages.map(({ shape }) => `${shape.id}_page`).find((end) => page.id.endsWith(end)).length)
  const drawn = [was, next].map((one) => new Map(pagedPlans(one.starter, { first: one.page, prefix }).plans.flatMap(({ operations }) => operations).map((op) => [op.ids[0], op])))
  const operations = [], words = [], on = []
  let moved = false, smaller = false
  for (const here of pages) {
    const at = drawn[1].get(here.id)
    if (!at || Math.abs(at.width - here.box.width) > 1 || Math.abs(at.height - here.box.height) > 1) continue
    const parts = new Map(here.parts.map((o) => [o.id, o])), dx = here.box.x - at.x, dy = here.box.y - at.y, before = operations.length
    const mine = ([, op]) => op.style.design?.page === here.id && Boolean(String(op.text ?? '').trim())
    // (a design that would draw something behind its words another way, a band of facts with its awning higher: nobody's picture moves for a
    // line, so it is not laid out again and the line finds its place in what is there: design/room.mjs)
    if ([...drawn[1]].some(([id, op]) => { const old = drawn[0].get(id); return op.style.design?.page === here.id && !String(op.text ?? '').trim() && old && parts.has(id) && ['x', 'y', 'width', 'height'].some((key) => Math.abs(op[key] - old[key]) >= 0.2) })) return null
    for (const [id, op] of [...drawn[1]].filter(mine)) {
      const old = drawn[0].get(id), now_ = parts.get(id)
      if (!now_ && old) continue // they took it out
      if (!now_) { operations.push({ ...op, x: r1(op.x + dx), y: r1(op.y + dy) }); words.push(op.text); continue }
      if (!old || now_.isLocked) continue
      // (words somebody has changed, or a line somebody has moved, stay as they have them; what makes room still makes it)
      const own = String(now_.text) !== String(old.text), stands = ['x', 'y'].every((key) => Math.abs(Number(now_[key] ?? now_[`${key}Pos`]) - old[key] - (key === 'x' ? dx : dy)) < 2)
      if (own && op.text !== old.text) continue
      const changes = { ...(op.text !== old.text && { text: op.text }), ...(stands && Object.fromEntries(['x', 'y', 'width', 'height'].filter((key) => op[key] !== old[key]).map((key) => [key, r1(op[key] + (key === 'x' ? dx : key === 'y' ? dy : 0))]))), ...(op.style.fontSize !== old.style.fontSize && !own && { fontSize: op.style.fontSize }) }
      if (Object.keys(changes).length) operations.push({ kind: 'update_nodes', target: { ids: [id] }, changes })
      if (changes.text) words.push(op.text)
      else if (Object.keys(changes).length) { moved = true; smaller ||= changes.fontSize < old.style.fontSize }
    }
    const gone = [...drawn[0]].filter(mine).filter(([id, op]) => !drawn[1].has(id) && parts.has(id) && String(parts.get(id).text) === String(op.text) && !parts.get(id).isLocked).map(([id]) => id)
    if (gone.length) operations.push({ kind: 'delete_nodes', target: { ids: gone } })
    if (operations.length > before) on.push(here)
  }
  if (!words.length) return null
  const plans = []
  for (let k = 0; k < operations.length; k += OPS) plans.push(operations.slice(k, k + OPS))
  // what is new of a line that was there with less: "2nd prize, $500", and never what the page said before
  const said = (text) => String(text ?? '').split(/\n|(?<=[.!?]) (?!(?<=(?<!\d)\d{1,2}\. )(?:jan|feb|m[aä]r|apr|ma[iy]|jun|jul|aug|sep|o[ck]t|nov|de[cz]))/iu), had = new Set(pages.flatMap(({ parts }) => parts.flatMap((o) => said(o.text).map(plainly)))), there = new Set(pages.flatMap(({ parts }) => parts.map((o) => plainly(o.text ?? '')))), fresh = words.filter((text) => !there.has(plainly(text))).map((text) => said(text).filter((one) => !had.has(plainly(one))).join(' ').replace(/\.$/, '')).filter(Boolean)
  return { plans, words: [...new Set(fresh.length ? fresh : words)], lines: words, pages: on, moved, smaller }
}
const ASKED = new Set(['names', 'name', 'day', 'time', 'place', 'reply', 'phone', 'work', 'from', 'dishes', 'hours', 'jobs', 'age', 'school', 'team', 'to', 'why'])

const OPS = 50
/**
 * The plans that put a design on a slate as pages. at: where its first page goes; prefix: keeps ids apart on a slate that has
 * notes; first: the shape to put first (what was asked for), the others in their own order after it.
 * → { plans, pages: [page ids], open: the id of the page to show }
 */
export function pagedPlans(starter, { at = { x: 0, y: 0 }, prefix = '', first = null, title = starter.title } = {}) {
  const order = [...starter.pages].sort((a, b) => (b.shape.id === first) - (a.shape.id === first))
  const places = pagePlaces(order)
  const operations = [], pages = []
  order.forEach(({ shape, notes }, i) => {
    const place = places[i], pageId = `${prefix}${shape.id}_page`
    pages.push(pageId)
    const size = shape.print ? { unit: shape.print.unit, w: shape.print.w, h: shape.print.h, bleed: shape.print.bleed, margin: shape.print.margin } : { unit: 'px', w: shape.width, h: shape.height, ...(shape.id === 'story' && { safe: 'story' }) }
    for (const { one: _one, beside: _beside, bare: _bare, ...note } of notes) {
      const { locked: _locked, groupId: _group, ...style } = note.style
      const [id] = note.ids
      const isPage = id === 'page', words = Boolean(String(note.text || '').trim())
      // a sticker keeps its round outline and the room it has for its words; plain words are plain notes, fitted on the page
      const plain = words && style.role !== 'badge'
      const box = plain ? onPage(note) : note
      operations.push({
        ...note, ...(plain && { shape: 'rectangle' }), ids: [`${prefix}${shape.id}_${id}`], x: r1(box.x + place.x + at.x), y: r1(box.y + place.y + at.y), width: r1(box.width), height: r1(box.height),
        style: { ...style, ...(isPage ? { page: { ...size, name: shape.name, index: i, ...(order.length > 1 && { set: i ? pages[0] : {} }) } } : { design: { page: pageId, part: partName(id), ...(words && { fit: 'shrink' }) } }) },
      })
    }
  })
  markSizes(operations, order.map(({ shape }, i) => ({ id: shape.id, name: shape.name, pageId: pages[i], box: { width: shape.width, height: shape.height } })))
  const plans = []
  for (let k = 0; k < operations.length; k += OPS) plans.push({ message: `Opened ${title}`, operations: operations.slice(k, k + OPS) })
  return { plans, pages, open: pages[0] }
}
// Which pages of a finished design are another size of one of its pages (design/piece.mjs): paper and screens, and a card as Europe
// cuts it. The sides of a card are pages, and so is any shape that is not named here.
const PIECES = ['invitation', 'letter', 'a4', 'poster', 'post', 'story', 'wide'], CUT = { eu_front: 'us_front', eu_back: 'us_back' }
function markSizes(operations, shapes) {
  const read = ({ id, name, pageId, box }) => ({ id: pageId, name, box, options: {}, parts: partsAsStored(operations.filter(({ style }) => style.design?.page === pageId)) })
  for (const shape of shapes) {
    const main = PIECES.includes(shape.id) ? shapes.find(({ id }) => PIECES.includes(id)) : shapes.find(({ id }) => id === CUT[shape.id])
    const mark = main && main !== shape && sizeMark(read(shape), read(main))
    if (mark) { const note = operations.find(({ ids }) => ids[0] === shape.pageId); note.style = { ...note.style, design: { part: mark } } }
  }
}
const partName = (id) => id.replace(/_/g, ' ').replace(/^./, (letter) => letter.toUpperCase()).slice(0, 40)

const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0])
export const ALL_THERE = 'Every word you gave me is on it.'
/**
 * What Slatebox says beside a design it filled: a day that does not add up, which of their words are not on it, what they did not
 * say, and which words are its own. Plain sentences, and never that all of it is there when it is not.
 */
export function toldOf({ filled, missing, added, left = [], doubt = null, unsure = left.length ? missing : [], looks = [], cut = false, nearly = false, crowded = [], resume = null }) {
  if (!filled) return 'These are example words. Double-click any of them, or tell me what it should say.'
  const quoted = (words) => { const line = words.replace(/\s+/g, ' '); return `“${line.length > 90 ? `${line.slice(0, 80).replace(/\s+\S*$/, '')}…` : line}”` }
  const out = doubt ? [doubt] : [], sure = missing.filter((is) => !unsure.includes(is))
  if (resume) out.push(resume.says)
  // each thing that is not on it is named, so nobody finds out at the printer's
  if (left.length) out.push(`I left off ${list(left.slice(0, 12).map(quoted))}${left.length > 12 ? ', and more after that' : ''}: say add ${quoted(left[0])} and I will.`)
  if (looks.length) out.push(`${list(looks.map(quoted))} ${looks.length > 1 ? 'are' : 'is'} about how it looks, so say it again once it is open.`)
  if (cut) out.push(`I read the first ${WORDS_SAID} characters. What comes after them is not on it.`)
  if (crowded.length) out.push(`On the page${crowded.length > 1 ? 's' : ''} ${list(crowded)} there is no room for all of it.`)
  if (sure.length) out.push(`You did not say ${list(sure)}, so ${sure.length > 1 ? 'they are' : 'it is'} not on there. Tell me and I will add ${sure.length > 1 ? 'them' : 'it'}.`)
  if (unsure.length) out.push(`I did not find ${list(unsure)} in your words.${left.length || sure.length ? '' : ` Tell me and I will add ${unsure.length > 1 ? 'them' : 'it'}.`}`)
  if (!resume && !left.length && !missing.length && !cut && !looks.length) out.push(nearly ? 'All the details you gave me are on it.' : doubt ? 'Every other word you gave me is on it.' : ALL_THERE)
  const ours = added.filter((words) => /\p{L}{3}/u.test(words)).slice(0, 2)
  if (ours.length) out.push(`I kept ${list(ours.map(quoted))}. The rest is yours.`)
  // (the one question comes last)
  if (resume?.asks) out.push(resume.asks)
  return out.join(' ')
}
