// How large each line of a design is set (web/app/server/design/{kinds,layout,photo-place}.mjs). How to reach somebody, where, when and
// for how much is never the smallest text; on a page that asks for an answer (lost, for sale, sign up) the way to answer is the largest
// line but the headline; on Letter paper what somebody walking past must read is 14 points. Where it does not fit, the headline gives
// way. Whole requests (fixtures/design-answers.json, fixtures/design-right.mjs), no model.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { CHECKED, OWN } from './fixtures/design-right.mjs'
import { REQUESTS, answers } from './design-steps-model.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { paint, setWords } from '../web/app/server/design/layout.mjs'
import { PAIRS } from '../web/app/server/design/pairs.mjs'
import { aboutOne, photoIdeas } from '../web/app/server/design/photo-place.mjs'
import { takeName } from '../web/app/imports/api/common/design/take-names.mjs'
import { checkWords } from '../web/app/server/design/words.mjs'

const ALL = JSON.parse(readFileSync(new URL('./fixtures/design-answers.json', import.meta.url), 'utf8'))
const LETTER = { width: 816, height: 1056, said: '8.5 x 11 in' }, POST = { width: 1080, height: 1350, said: '1080 x 1350 px' }
const POINTS_14 = (14 / 72) * 96
const design = (words, page) => { const at = designContext(kindIn(words), words, null, new Date('2026-12-25T12:00:00Z')); return page ? { ...at, page: { ...at.page, ...page } } : at }
const COLORS = { page: '#1f5d61', words: '#fdf0d5', main: '#e0a030', second: '#48898c', loud: '#ffd34d' }
const type = (pair = 'poster') => ({ move: 'type', idea: 'x', picture: '', touch: '', empty: '', pair, colors: COLORS, art: { left: 0, top: 0, width: 100, height: 100, off: [] }, places: new Map() })

// The levels a model may give: every line small, and the worst one, where what says who or what is large and every fact is small.
const FACT = /\d|@|\b(?:street|noon|call|rsvp)\b/i
const LEVELS = { small: () => 'small', worst: (text) => (FACT.test(text) ? 'small' : 'second') }
const REQUEST_LINES = [...ALL.map(({ ask, answer }) => [ask, answer]), ...CHECKED, ...OWN, ...Object.entries(REQUESTS).map(([which, ask]) => [ask, answers.WORDS[which].map(({ text }) => text)])]
const read = (ask, lines, level, at) => checkWords(lines.map((text, i) => ({ n: i + 1, text, by: 'them', level: i ? level(text) : 'headline' })), at).words
const plainOf = (text) => text.replace(/\s+/g, '')

// What a person acts on, read here without the code under test.
const TOLD = [/(?<!\d)\d{3}[ .-]\d{4}(?!\d)/, /@/, /\.example\b/, /\b\d{1,5} (?:[NSEW] )?(?:\p{Lu}\p{L}+ )+(?:Street|St|Road|Rd|Lane|Ave|Mews|Court)\b/u, /\b\d{1,2}(?::\d\d)? ?(?:am|pm)\b/i, /[$€£]\d/, /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\p{L}* \d/u, /\b(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?\b/]
const told = (item) => TOLD.some((one) => one.test(item.text))
/** What is wrong with the sizes on one page, in words. */
function wrongOf(set, words, at) {
  if (!set) return ['nothing was set']
  const out = [], [head] = set.items.filter(({ level }) => level === 'headline'), rest = set.items.filter((item) => item !== head)
  const [on, given] = [set.items.map(({ lines }) => plainOf(lines.join(''))), words.map(({ text }) => plainOf(text))].map((all) => all.sort().join('|'))
  if (on !== given) out.push('a word is lost')
  const plain = rest.filter((item) => !told(item) && ['about', 'from', 'ours'].includes(item.kind)), most = Math.max(0, ...plain.map(({ size }) => size))
  for (const item of rest.filter(told)) if (item.size < most - 0.15) out.push(`“${item.text}” is ${item.size}, and an ordinary line ${most}`)
  for (const item of rest) if (item.size > head.size) out.push(`“${item.text}” is larger than the headline`)
  if (at.page.width === LETTER.width && words.length <= 11) for (const item of set.items) if (item.size < POINTS_14 - 0.1) out.push(`“${item.text}” is ${Math.round(item.size * 7.5) / 10} points`)
  for (const { text, ink } of set.items) if (ink.x < -1 || ink.y < -1 || ink.x + ink.w > at.page.width + 1 || ink.y + ink.h > at.page.height + 1) out.push(`“${text}” is off the page`)
  set.items.forEach((a, i) => set.items.slice(0, i).forEach((b) => { if (a.ink.x < b.ink.x + b.ink.w && b.ink.x < a.ink.x + a.ink.w && a.ink.y < b.ink.y + b.ink.h && b.ink.y < a.ink.y + a.ink.h) out.push(`“${a.text}” and “${b.text}” meet`) }))
  return out
}

for (const [how, level] of Object.entries(LEVELS)) {
  test(`no phone number, address, date, time or price is smaller than an ordinary line, and no word is lost (${REQUEST_LINES.length} pages, levels: ${how})`, () => {
    assert.ok(ALL.length === 38 && REQUEST_LINES.length > 150)
    const bad = []
    for (const [ask, lines] of REQUEST_LINES) for (const page of [null, LETTER, POST]) {
      const at = design(ask, page), words = read(ask, lines, level, at)
      for (const wrong of wrongOf(setWords(type(), words, at), words, at)) bad.push(`${lines[0]} (${at.page.width} x ${at.page.height}): ${wrong}`)
    }
    assert.deepEqual(bad, [])
  })
}

test('the same beside a place for a photo, wherever it stands, in every pair of fonts', () => {
  const bad = []
  let pages = 0
  for (const [ask, lines] of REQUEST_LINES) {
    if (!aboutOne(design(ask)) && !ALL.some((one) => one.ask === ask)) continue
    for (const page of [LETTER, POST]) for (const pair of aboutOne(design(ask)) ? PAIRS.map(({ id }) => id) : ['poster']) {
      const at = design(ask, page), words = read(ask, lines, LEVELS.worst, at)
      if (words.length > 8 || words.reduce((sum, { text }) => sum + text.length, 0) > 200) continue
      for (const idea of photoIdeas([type(pair), type(pair), type(pair)], at, words, { asked: true })) { pages += 1; for (const wrong of wrongOf(setWords(idea, words, at), words, at)) bad.push(`${lines[0]} (${at.page.width}, ${pair}, ${idea.photo.name}): ${wrong}`) }
    }
  }
  assert.ok(pages > 200, String(pages))
  assert.deepEqual(bad, [])
})

const CAT = ['lost cat flyer. Biscuit, orange tabby, missing since december 20 near Larch Street, call 555-0142', ['Lost cat', 'Biscuit', 'Orange tabby', 'Missing since December 20 near Larch Street', 'Call 555-0142']]
const ASKING = [
  [...CAT, 'Call 555-0142'],
  ['our golden retriever is missing, answers to Moose, last seen near dock street on tuesday, call 555-0100', ['Missing golden retriever', 'Answers to Moose', 'Last seen near Dock Street on Tuesday', 'Call 555-0100'], 'Call 555-0100'],
  ['flyer: house for sale, 14 Elm Road, 3 bedrooms, $240,000, ana 555-0188', ['House for sale', '14 Elm Road', '3 bedrooms', '$240,000', 'Ana 555-0188'], 'Ana 555-0188'],
  ['something for linkedin saying were hiring a line cook and two servers at Pomelo. send a note to jobs@pomelo.example', ["We're hiring", 'Line cook', 'Two servers', 'At Pomelo', 'jobs@pomelo.example'], 'jobs@pomelo.example'],
  ['poster: sign up for the spring choir, tuesdays at 7, choir@alder.example', ['Sign up for the spring choir', 'Tuesdays at 7', 'choir@alder.example'], 'choir@alder.example'],
]
test('on a page that asks for an answer, the way to answer is the largest line but the headline', () => {
  for (const [ask, lines, way] of ASKING) for (const page of [LETTER, POST]) for (const level of Object.values(LEVELS)) {
    const at = design(ask, page), words = read(ask, lines, level, at)
    for (const idea of [type(), ...(aboutOne(at) ? photoIdeas([type(), type(), type()], at, words, { asked: true }) : [])]) {
      const { items } = setWords(idea, words, at), its = items.find(({ text }) => text === way), said = `${way} (${page.width}, ${idea.photo?.name ?? 'type'}): ${items.map(({ text, size }) => `${text} ${size}`).join(', ')}`
      for (const item of items) if (item !== its && item.level !== 'headline') assert.ok(its.size > item.size * 1.05, said)
      assert.ok(items[0].size > its.size * 1.2, `the headline is the headline: ${said}`)
    }
  }
})

// Pages of type alone or with a place for a photo: the room below the headline is used, and shared out evenly.
const LONG = [
  ["flyer: sofa for sale, saturday january 16 from 9 am, 1418 North Kingfisher Boulevard, Apartment 12B, Saint Anthony Village. call Rosalind 555-0119", ['Sofa for sale', 'Saturday, January 16, from 9 am', '1418 North Kingfisher Boulevard, Apartment 12B, Saint Anthony Village', 'Call Rosalind 555-0119'], 'Call Rosalind 555-0119'],
  ['flyer: apartment for rent, 2 bedrooms, 1 bath, no pets, from March 1, 88 Dock Street, $1,450 a month, call 555-0170', ['Apartment for rent', '2 bedrooms', '1 bath', 'No pets', 'From March 1', '88 Dock Street', '$1,450 a month', 'Call 555-0170'], 'Call 555-0170'],
  ['our cat is missing. Katze vermisst, Donaudampfschifffahrtsgesellschaft, seit 20. Dezember, Tel. 555-0142', ['Katze vermisst', 'Donaudampfschifffahrtsgesellschaft', 'Seit 20. Dezember', 'Tel. 555-0142'], 'Tel. 555-0142'],
]
const INVITED = ['baby shower invite for Priya, feb 20 2pm at Nadia\'s, 9 Orchard Mews apt 3. rsvp to Nadia 555-0177 by feb 10', ['Baby shower for Priya', 'Feb 20, 2pm', "At Nadia's, 9 Orchard Mews apt 3", 'RSVP to Nadia 555-0177 by Feb 10'], null]
/** Every page these are set on, with what is true of it: the lines under the headline from the top, its column and the height they have. */
function* pagesOf(cases) {
  for (const [ask, lines, way] of cases) for (const page of [LETTER, POST]) for (const level of Object.values(LEVELS)) {
    const at = design(ask, page), words = read(ask, lines, level, at)
    for (const idea of [type(), ...(aboutOne(at) ? photoIdeas([type(), type(), type()], at, words, { asked: true }) : [])]) {
      const set = setWords(idea, words, at), [head] = set.items, rows = set.items.slice(1).sort((a, b) => a.ink.y - b.ink.y), foot = rows.at(-1).ink.y + rows.at(-1).ink.h
      yield { set, words, at, head, rows, its: rows.find(({ text }) => text === way), room: set.safe.r - set.safe.x, high: set.safe.b - head.ink.y - head.ink.h, foot: set.safe.b - foot, wide: Math.max(...rows.map(({ ink }) => ink.w)), said: `${page.width}, ${idea.photo?.name ?? 'type'}: ${set.items.map((item) => `${item.text} ${item.size}`).join(', ')}` }
    }
  }
}
const inkHigh = (rows) => rows.reduce((sum, { ink }) => sum + ink.h, 0), spaces = (rows) => rows.slice(1).map(({ ink }, i) => ink.y - rows[i].ink.y - rows[i].ink.h)

test('the line that says how to reach somebody fills its column, is nearly half the headline, or takes the last of the page', () => {
  for (const { head, its, rows, room, high, said } of pagesOf([...ASKING, ...LONG])) assert.ok(its.size >= head.size * 0.42 || its.ink.w >= room * 0.92 || inkHigh(rows) >= high * 0.55, said)
  // across a street: a lost cat's number on Letter paper is 55 points or more
  for (const { at, its, said } of pagesOf([ASKING[0]])) if (at.page.width === LETTER.width) assert.ok(its.size >= 73, said)
})

test('a short way to answer is at least half as wide as its column, where the page has the room', () => {
  for (const { head, its, rows, room, high, said } of pagesOf([...ASKING, ...LONG])) assert.ok(its.ink.w >= room * 0.48 || its.size >= head.size / 1.4 || inkHigh(rows) >= high * 0.6, `${Math.round((its.ink.w / room) * 100)} hundredths of the column. ${said}`)
})

test('the loud color goes to a name, a date, a price or a place, never to "2 bedrooms"', () => {
  const colored = ([ask, lines], level = LEVELS.small) => { const at = design(ask, LETTER), words = read(ask, lines, level, at), idea = { ...type(), colors: { ...COLORS, page: '#17264a', loud: '#ff7a59' } }; return paint(setWords(idea, words, at), idea).items.filter(({ color }) => color === '#ff7a59').map(({ text }) => text) }
  assert.deepEqual(colored(CAT), ['Biscuit'])
  assert.deepEqual(colored(ASKING[2]), ['14 Elm Road'])
  assert.deepEqual(colored(['flyer: lost cat. Reward. Orange tabby, missing since december 20, call 555-0142', ['Lost cat', 'Reward', 'Orange tabby', 'Missing since December 20', 'Call 555-0142']]), ['Missing since December 20'])
  assert.deepEqual(colored(LONG[0]), ['Saturday, January 16, from 9 am'])
  assert.deepEqual(colored(LONG[1], () => 'second'), ['$1,450 a month'])
  assert.deepEqual(colored(['flyer: apartment for rent, 2 bedrooms, no pets, from March 1, call 555-0170', ['Apartment for rent', '2 bedrooms', 'No pets', 'From March 1', 'Call 555-0170']]), ['From March 1'])
  assert.deepEqual(colored(['flyer: apartment for rent, 2 bedrooms, no pets, call 555-0170', ['Apartment for rent', '2 bedrooms', 'No pets', 'Call 555-0170']]), [])
})

test('no third of the page under the headline stays empty while its lines could still grow', () => {
  for (const { head, rows, its, room, high, said } of pagesOf([...ASKING, ...LONG, INVITED])) {
    const others = rows.filter((item) => item !== its), most = Math.max(...others.map(({ size }) => size)), used = (inkHigh(rows) + spaces(rows).reduce((a, b) => a + b, 0)) / high
    assert.ok(used >= 0.6 || Math.max(...others.map(({ ink }) => ink.w)) >= room * 0.78 || most >= head.size * 0.33 || its && most * 1.3 >= its.size, `${Math.round(used * 100)} hundredths used. ${said}`)
  }
  // a price stands out after the number to call, and both are larger than the rooms
  for (const { rows, its, said } of pagesOf([ASKING[2], LONG[1]])) { const price = rows.find(({ text }) => text.startsWith('$')); assert.ok(its.size > price.size && rows.every((item) => item === its || item === price || item.size <= price.size), said) }
})

test('lines that belong together stand evenly, and closer than the groups do', () => {
  for (const { rows, said } of pagesOf([...ASKING, ...LONG, INVITED])) {
    // (one line of another kind in the middle of a group, "no pets" between the rooms and the street, is part of it)
    const own = ({ kind, answer }) => (answer ? 'answer' : kind), group = rows.map((row, i) => (i && rows[i + 1] && !row.answer && own(rows[i - 1]) === own(rows[i + 1]) ? own(rows[i - 1]) : own(row)))
    const all = spaces(rows), within = all.filter((_, i) => group[i] === group[i + 1]), apart = all.filter((_, i) => group[i] !== group[i + 1])
    for (const some of [within, apart]) assert.ok(!some.length || Math.max(...some) - Math.min(...some) < 2, `${all.map(Math.round)} px. ${said}`)
    assert.ok(!within.length || !apart.length || Math.min(...apart) > Math.max(...within), `${all.map(Math.round)} px. ${said}`)
  }
})

test('growing pushes nothing out: a two-line address, six facts, a word as long as the page', () => {
  for (const { set, words, at, said } of pagesOf(LONG)) assert.deepEqual(wrongOf(set, words, at), [], said)
})

test('an invitation to reply to keeps its date as large as the reply, and a page that asks nothing has no line of its own size', () => {
  const at = design('baby shower invite for Priya, feb 20 2pm at Nadia\'s, 9 Orchard Mews apt 3. rsvp to Nadia 555-0177 by feb 10'), lines = ['Baby shower for Priya', 'Feb 20, 2pm', "At Nadia's, 9 Orchard Mews apt 3", 'RSVP to Nadia 555-0177 by Feb 10']
  const sizes = setWords(type(), read('', lines, LEVELS.small, at), at).items.filter(({ level }) => level !== 'headline').map(({ size }) => size)
  assert.equal(new Set(sizes).size, 1, sizes.join())
  assert.ok(read('', lines, LEVELS.small, at).every(({ answer }) => !answer))
})

test('a design is called by what is different about it, never by a color its page does not have', () => {
  const at = design(CAT[0], LETTER), words = read(CAT[0], CAT[1], LEVELS.small, at), lilac = { ...type(), colors: { ...COLORS, page: '#f1e3f1' } }
  const names = (ideas) => ideas.reduce((all, { move, photo, colors }) => [...all, takeName({ move: photo ? 'photo' : move, photo: photo?.name, page: colors.page }, all).name], [])
  assert.deepEqual(names(photoIdeas([type(), type(), lilac], at, words)), ['Photo on top', 'Big letters', 'Photo below'])
  assert.deepEqual(names(photoIdeas([type(), type(), lilac], { ...at, page: { ...at.page, width: 1920, height: 1080 } }, words)), ['Photo on the right', 'Big letters', 'Photo on the left'])
  const all = names(photoIdeas([type(), type(), lilac], at, words, { asked: true }))
  assert.equal(new Set(all).size, 3, all.join())
  // what people called it before still finds it
  assert.ok(takeName({ move: 'type', page: '#c8372d' }).also.includes('letters'))
  assert.ok(takeName({ move: 'photo', photo: 'Photo below', page: '#c8372d' }).also.includes('photo at the bottom'))
})
