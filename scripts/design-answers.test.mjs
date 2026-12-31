// The words step on whole requests (fixtures/design-answers.json): the twenty open ones and the seven hard ones, with answers cut
// the way the bound model cut them in its first trials (as typed, in capitals of its own, spelled right, months in full).
// No model is called.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { ideaRequest } from '../web/app/server/design/idea.mjs'
import { checkWords, factProblem } from '../web/app/server/design/words.mjs'

const ALL = JSON.parse(readFileSync(new URL('./fixtures/design-answers.json', import.meta.url), 'utf8'))
const design = (words) => designContext(kindIn(words), words, null, new Date('2026-12-25T12:00:00Z'))
const read = ({ ask, answer }) => checkWords(answer.map((text, i) => ({ n: i + 1, text, by: 'them', level: i ? 'small' : 'headline' })), design(ask))
const lower = (text) => text.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ')

test(`no good answer is sent back, and every fact is on the page (${ALL.length} answers to ${new Set(ALL.map(({ id }) => id)).size} requests)`, () => {
  assert.equal(new Set(ALL.map(({ id }) => id)).size, 27)
  for (const each of ALL) {
    const { words, wrong, left } = read(each), on = lower(words.map(({ text }) => text).join('\n'))
    assert.deepEqual([wrong, left], [[], []], `${each.id}: ${each.answer[0]}`)
    assert.equal(factProblem(words, design(each.ask)), null, each.id)
    for (const must of each.must) assert.ok([must].flat().some((way) => on.includes(lower(way))), `${each.id}: ${JSON.stringify(must)} in ${on}`)
    // what comes out of the check goes through it again unchanged (a mended page, a fresh start)
    assert.deepEqual(checkWords(words, design(each.ask)).words.map(({ text }) => text), words.map(({ text }) => text), each.id)
  }
})

test('days, months and slips are right on every one, lines begin with a capital, and names are as they were typed', () => {
  for (const each of ALL) {
    const { words } = read(each)
    if (['o09', 'h05'].includes(each.id)) { assert.deepEqual(words.map(({ text }) => text), each.answer, 'another language is not touched'); continue }
    for (const { text } of words) {
      assert.doesNotMatch(text, /\b(?:january|february|jan|feb|saturday|wednesday|mon|fri|moms)\b|^were\b/, each.id)
      if (!/@|\.example/.test(text)) assert.match(text, /^[^\p{Ll}]/u, `${each.id}: ${text}`)
    }
  }
  const [first, second] = ALL.filter(({ id }) => id === 'o01').map((each) => read(each))
  assert.deepEqual(first.words.map(({ text }) => text), ["My mom's 70th birthday", 'Gloria. No gifts please', 'Saturday January 30', 'At 5pm', 'Our house 418 Larch Street'])
  assert.deepEqual(second.words.map(({ text }) => text), ['Gloria', "My mom's 70th birthday", 'Saturday January 30 at 5pm', 'Our house 418 Larch Street', 'No gifts please'], '"she means it" is said to us (asides.mjs)')
  assert.equal(first.say, "I wrote mom's, Saturday and January.")
})

test('lines that belong together are of one kind', () => {
  const kinds = (id, n = 0) => read(ALL.filter((each) => each.id === id)[n]).words.map(({ kind }) => kind)
  assert.deepEqual(kinds('o02', 1), ['headline', 'about', 'about', 'about', 'fact', 'fact', 'fact'])
  assert.deepEqual(kinds('o04'), ['headline', ...Array(6).fill('item')])
  assert.deepEqual(kinds('o05'), ['headline', 'fact', 'fact', 'from'])
  assert.deepEqual(kinds('o07'), ['headline', 'fact', 'fact', 'from'])
  assert.deepEqual(kinds('o10'), ['headline', 'from'])
  assert.deepEqual(kinds('o15'), ['headline', 'fact', 'heading', 'item', 'item', 'heading', 'item', 'item', 'item', 'heading', 'item', 'fact'])
  assert.deepEqual([...new Set(kinds('h03'))], ['headline', 'heading', 'item'])
})

test('what the agent is told of the spelling is short, and only there when there is some', () => {
  const told = Object.fromEntries(ALL.map(({ id, ask }) => { const { spelling = [], twoReadings = [] } = ideaRequest(design(ask), { count: 3, ownLine: true }); return [id, [...spelling.map(({ write }) => write), ...twoReadings]] }).filter(([, list]) => list.length))
  assert.deepEqual(told, { o01: ["mom's", 'Saturday', 'January'], o05: ["we're", 'Jan', 'Wednesday'], o10: ['my kids teacher'], o12: ["we're"], o14: ['Feb'], o16: ['Mon', 'Fri'], o17: ['business'] })
})
