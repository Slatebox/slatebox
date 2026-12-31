// However long the text is that somebody pastes, their finished pages are there at once: what reads their words reads them in a straight
// line, and of more than a page can be made of none is tried (ready/length.mjs). Everybody else's requests wait as long as one stretch of
// that work lasts, so the longest stretch without a pause counts, not only the whole. In processor time, so that the machine's other work is not counted.
import './fixtures/studio-on.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { MESSAGE_MAX } from '../web/app/imports/api/common/words-limit.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pageOf, putOn } from '../web/app/server/design/ready/gallery.mjs'
import { about } from '../web/app/server/design/ready/gathered.mjs'
import { READ_MOST, WORD_MOST, readable } from '../web/app/server/design/ready/length.mjs'
import { madeByRule, makeReady, pastedIn, servedAgain, servedBy } from '../web/app/server/design/ready/make.mjs'
import { nowhereOn } from '../web/app/server/design/ready/sure.mjs'
import { groundAsked, logoAsked, unwished, wishesTold } from '../web/app/server/design/ready/wishes.mjs'
import { putRight } from '../web/app/server/design/spelling.mjs'
import { checkWords } from '../web/app/server/design/words.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'

await loadContent()
const NOW = new Date(2026, 11, 27, 12)
const upTo = (unit, n) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n), numbered = (line, n) => { let text = ''; for (let i = 0; text.length < n; i += 1) text += line(i); return text.slice(0, n) }
const TEXTS = {
  blanks: (n) => `Make a flyer for our walk with${' '.repeat(n)}our logo`,
  'ends of lines': (n) => `Make a flyer for our walk with${'\n'.repeat(n)}our logo`,
  'blanks and ends of lines': (n) => `Make a flyer for our walk with${upTo(' \n\t', n)}our logo`,
  'one word': (n) => `Make a flyer for ${'a'.repeat(n)} on Friday`,
  'one name': (n) => `Make a flyer for A${'b'.repeat(n)} on Friday`,
  'one number': (n) => `Make a flyer, call ${'1'.repeat(n)}`,
  'short lines': (n) => `Make a flyer:\n${upTo('Ann B\n', n)}`,
  prices: (n) => `Make a flyer:\n${upTo('Cake $4\n', n)}`,
  names: (n) => `Make a flyer for ${upTo('Anna Maria ', n)}`,
  'and the': (n) => `Make a flyer with ${upTo('and the ', n)}`,
  hours: (n) => `Make a flyer: ${upTo('Mon 7 pm, ', n)}`,
  quotes: (n) => `Make a flyer that says ${upTo('"a" ', n)}`,
  periods: (n) => `Make a flyer${upTo('. ', n)}`,
  'numbers and commas': (n) => `Make a flyer, ${upTo('1,', n)}`,
  'large letters': (n) => `Make a flyer: ${upTo('SALE now ', n)}`,
  prose: (n) => `Make a flyer about ${upTo('a long walk over the hill, past the old mill on Friday at 7 pm. Bring $5 and a friend. ', n)}`,
}
const RESUME = (n) => numbered((i) => (i ? `Foreman ${i}, Builder${i} Inc\n${2024 - i} - ${2025 - i}\n- Led crew ${i} through a job of its own in Tucson\n- Kept site ${i} safe and on time\n\n` : 'make me a resume:\nRosa Delgado\nForeman\nTucson, AZ | 520 555 0144 | rosa@example.com\n\nExperience\n'), n)
const design = (text, kind = 'event-flyer') => designContext(designOf(kind), text, { nodes: [] }, NOW)
// (a gap of many blanks is short before anything here reads it, in what they typed, a file and the slate: exec/design-draft.mjs. The rules of
// wishes.mjs make such gaps themselves, where they leave out what was pasted: they take a text as it is)
const bare = (text) => ({ ...design('Make a flyer'), words: text, turns: [text] }), handed = (text) => bare(design(text).words)
const spent = (run) => { const from = process.cpuUsage(); run(); return process.cpuUsage(from).user / 1000 }
/** The processor time a run takes, and the longest stretch of it in which nothing else gets its turn. */
async function stretches(run) {
  const now = () => process.cpuUsage().user / 1000, from = now()
  let last = from, longest = 0, on = true
  const turn = () => { const at = now(); longest = Math.max(longest, at - last); last = at; if (on) setImmediate(turn) }
  setImmediate(turn)
  // (a throw ends the turns too: they went on for ever, and with them the file)
  let given
  try { given = await run() } finally { on = false }
  await pause()
  return { ...given, ms: now() - from, longest }
}
// (a picture is made by another process and a page is shown through the database: both let others have their turn)
const pause = () => new Promise((go) => { setImmediate(go) }), HANDS = { ask: async () => null, picture: async () => { await pause(); return null }, pixels: async () => null }
const inTime = ({ ms, longest }, what) => {
  assert.ok(longest < STRETCH_MS, `${what}: ${Math.round(longest)} ms without a pause`)
  assert.ok(ms < LONGEST_MS, `${what}: ${Math.round(ms)} ms`)
}
const made = (text, kind) => stretches(async () => {
  const asked = design(text, kind), served = servedBy(asked)
  if (!served) return { state: null }
  const given = pastedIn(asked, served), shown = []
  madeByRule(given, served)
  const { state } = await makeReady({ ...HANDS, publish: async (page) => { shown.push(page); await pause() } }, { design: given, anyKind: true, config: designConfig({}, {}), routes: { idea: null }, served, now: NOW })
  return { state, shown: shown.length }
})
// (well over what it takes: a machine with other work is slower at this too)
const STRETCH_MS = 500, LONGEST_MS = 1500, GROWS = 6

test('a text as long as a page takes, whatever stands in it, is laid out at once', async () => {
  for (const [kind, text] of [['event-flyer', TEXTS.prose(400)], ['resume', RESUME(1200)]]) await made(text, kind)
  for (const n of [MESSAGE_MAX, READ_MOST - 60]) {
    for (const [name, text] of Object.entries(TEXTS)) inTime(await made(text(n)), `${name}, ${n} letters`)
    const resume = await made(RESUME(n), 'resume')
    assert.ok(resume.state === 'made' && resume.shown > 0, `a resume of ${n} letters is laid out: ${resume.state}`)
    inTime(resume, `a resume of ${n} letters`)
  }
})

test('a drawing is checked against a request with a number of any length', () => {
  const drawn = ['Yard sale', 'Friday, March 5, 2 pm'].map((text, i) => ({ n: i + 1, text, by: 'them', level: i ? 'small' : 'headline' }))
  for (const n of [150, 7000, 20000]) assert.ok(checkWords(drawn, design(`Make a flyer for our yard sale, Friday March 5, 2 pm. Call ${'12'.repeat(n / 2)}`)), `${n} digits`)
})

test('of more than that no finished page is tried, and that is known at once', async () => {
  for (const n of [READ_MOST + 1, 20000, 100000]) for (const [name, text] of [...Object.entries(TEXTS).filter(([name]) => !/blanks|ends/.test(name)), ['resume', RESUME]]) {
    const none = await made(text(n), name === 'resume' ? 'resume' : undefined)
    assert.equal(none.state, null, `${name}, ${n} letters`)
    inTime(none, `${name}, ${n} letters`)
  }
  assert.ok(servedBy(design(RESUME(READ_MOST), 'resume')) && !servedBy(design(RESUME(READ_MOST + 1), 'resume')), 'the last letter that is read')
  assert.ok(readable('a'.repeat(WORD_MOST)) && !readable(`an ${'a'.repeat(WORD_MOST + 1)}`) && readable(`see https://example.com/${upTo('a1-', 600)}`), 'a word, and an address')
})

test('a page that stands is changed as quickly by a long message, and so is one that was made of many words', async () => {
  const sale = await pageOf({ template: 'event/sale-window', words: 'Flyer for our bake sale on Saturday, June 5 at 10 am at Town Hall.', kind: 'flyer', now: NOW }), { plans, record } = putOn(sale, { x: 0, y: 0, id: 'page' })
  const { nodes } = plans.reduce((slate, plan) => applyPlanToJSON(slate, structuredClone(plan)).slate, { options: {}, nodes: [] })
  const change = (message, was) => stretches(async () => {
    const asked = { ...designContext(designOf('design'), message, { nodes }, NOW, [{ message: was.words }]), page: was.page, again: { record: was, pageId: 'page', parts: [{ part: 'title', text: 'Cake sale' }], nodes } }
    const { state } = await makeReady({ ...HANDS, publish: pause }, { design: asked, config: designConfig({}, {}), routes: { idea: { none: true } }, served: servedAgain(was), now: NOW, count: 1 })
    assert.ok(state, message.slice(0, 40))
  })
  await change('Call it Cake sale', record)
  // (a message with a word of thousands of letters in it is no change of the page: the agent draws what it says)
  for (const [name, text] of [...Object.entries(TEXTS).filter(([name]) => !/^one /.test(name)), ['a resume', RESUME]]) for (const [message, words] of [[text(MESSAGE_MAX), record.words], ['Call it Cake sale', text(MESSAGE_MAX)]]) {
    inTime(await change(message, { ...record, words }), `${name}, ${message.length} letters`)
  }
  assert.match(readFileSync(new URL('../web/app/server/methods/canvas-conversation.js', import.meta.url), 'utf8'), /&& readable\(message\) \? await designPages\.layout\(/)
})

test('what is gathered beside a long request stays within it, and what has no room is known', () => {
  const words = TEXTS.prose(6000), note = upTo('The hall opens at 6 pm. ', 3000), asked = { ...design(words), gave: { files: note, earlier: [], slate: [], site: '' } }, whole = about(asked)
  assert.ok(whole.words.length <= READ_MOST && !whole.words.includes('The hall opens'), 'the file has no room')
  assert.equal(whole.over.length, 1, 'and is known')
  assert.ok(about({ ...asked, ...design(TEXTS.prose(400)), gave: asked.gave }).words.includes('The hall opens'), 'beside a short one it has')
})

test('each rule that reads all of a text takes four times as long for one four times as long, not sixteen times', () => {
  const WISHES = { groundAsked, logoAsked, wishesTold, unwished }, RULES = {
    ...WISHES,
    'what is pasted, under a line of theirs': (one) => unwished({ ...one, words: `${one.words}\n\nmake it blue`, turns: [`make me a resume:\nExperience\nSkills\n${one.words}\n\nmake it blue`] }),
    nowhereOn: (one) => nowhereOn(one.words, ['Walk']),
    putRight: (one) => putRight(one.words, one),
  }
  const slow = []
  for (const [rule, ask] of Object.entries(RULES)) for (const [name, text] of Object.entries(TEXTS)) {
    // (a word like that is read by none of them: length.mjs)
    if (/^one /.test(name)) continue
    // (hundreds of quotations and of numbers are looked through one by one: a page's length of them is soon read, and more never comes here)
    if (rule === 'putRight' && /^(?:quotes|numbers)/.test(name)) continue
    const given = rule in WISHES ? bare : handed, [warm, short, long] = [1000, 5000, 20000].map((n) => given(text(n)))
    ask(warm)
    const few = spent(() => ask(short)), many = spent(() => ask(long))
    // (a few milliseconds say nothing of how it grows)
    if (many > 120 && many > Math.max(few, 20) * GROWS) slow.push(`${rule}, ${name}: ${Math.round(few)} ms, then ${Math.round(many)} ms`)
  }
  assert.deepEqual(slow, [])
})
