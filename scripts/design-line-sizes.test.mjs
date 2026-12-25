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
import { setWords } from '../web/app/server/design/layout.mjs'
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
