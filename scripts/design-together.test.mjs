// The words, the pictures and the talk of one design together, from what a person types to the page on their slate and what they say of
// it then: each has tests of its own (design-spelling, -reader, -looks, -typed); here one's answer is the next one's start. The model is
// a stand-in that cuts their words as they were typed, stops at its cap and draws what nobody knows.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { world } from './fixtures/design-world.mjs'
import { DESIGN_FONTS_HERE } from './fixtures/design-page.mjs'
import { answers, standIn } from './design-steps-model.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { writesFor } from '../web/app/server/design/runs.mjs'
import { makeDesign } from '../web/app/server/design/steps.mjs'
import { inkOf as lettersOf } from '../web/app/imports/api/common/design/room.mjs'
import { optionsOf } from '../web/app/imports/api/common/design/pages.mjs'

const NOW = new Date(2026, 11, 25, 12), PRICE = { inPerMillion: 0.07, outPerMillion: 0.35 }
const ROUTES = { idea: { own: false, price: PRICE }, draw: { own: false, price: PRICE, sees: true }, look: { own: false, price: PRICE, sees: true } }
const CUT = { abort: true, cut: true, shape: true, failure: 'shape' }
const tool = (name, args) => ({ toolCall: { name, arguments: args }, usage: { inputTokens: 10, outputTokens: 5 } })
const textOf = (o) => String(o.text ?? '').replace(/\s+/g, ' ')

/** Three designs for what they typed, the model having cut it into `pieces`. */
async function made(ask, pieces, overrides = {}) {
  const design = designContext(kindIn(ask), ask, null, NOW), takes = []
  const model = standIn('bakery', { idea: () => tool('design_ideas', { question: '', words: pieces.map((text, i) => ({ n: i + 1, text, by: 'them', level: i ? 'small' : 'headline' })), ideas: answers.IDEAS.bakery }), ...overrides })
  await makeDesign({ ask: model.ask, picture: pictureOf, pixels: pixelsOf, publish: (version) => { if (version.stage === 'take') takes.push(version); return 1 }, choose: async () => null }, { design, config: designConfig({}, null, () => {}), routes: ROUTES })
  assert.equal(takes.length, 3, ask)
  return { design, takes, model }
}
/** One of them on the slate, and the conversation about it. */
function kept({ design }, take) {
  const [{ input }] = writesFor({ label: design.label, message: 'x', design }, take.notes, { nodes: [] }, 's1', { pages: true })
  const { nodes } = applyPlanToJSON({ options: { id: 's' }, nodes: [] }, input.plan, { fonts: DESIGN_FONTS_HERE }).slate, page = nodes[0].options.id
  const w = world({ nodes, host: { pageInView: () => page, now: () => NOW, made: () => null } })
  return { ...w, page, words: () => optionsOf(w.nodes()).map(textOf).filter(Boolean), say: (words) => w.ask(words, [page]) }
}
/** Said, seen, and taken back whole. */
async function said(w, words, sees) {
  const was = structuredClone(w.nodes()), out = await w.say(words)
  sees(w.words(), out, was)
  await w.talk.undo()
  assert.deepEqual(w.nodes(), was, `one Undo takes "${words}" back`)
}
const MOM = 'invitation to my moms 70th birthday, saturday january 30 at 5pm, our house 418 Larch Street. her name is Gloria. no gifts please she means it'
const MOM_CUT = ['My moms 70th birthday', 'Her name is Gloria', 'saturday january 30 at 5pm', 'our house 418 Larch Street', 'No gifts please she means it']
const CAT = 'lost cat flyer. Biscuit, orange tabby, missing since december 20 near Larch Street, call 555-0142'
const CAT_CUT = ['Lost cat', 'Biscuit', 'orange tabby', 'Missing since december 20 near Larch Street', 'call 555-0142']
const once = (w, words) => assert.equal(w.words().filter((text) => text.includes(words)).length, 1, `${words}: ${w.words()}`)

test('three designs though one drawing is cut off, their slips right on each, and each says what was put right', async () => {
  const g = await made(MOM, MOM_CUT, { draw: (_i, n) => (n === 1 ? CUT : undefined) })
  for (const take of g.takes) {
    const w = kept(g, take)
    assert.match(take.say, /I wrote mom's, Saturday and January\./, take.take.name)
    for (const words of ["My mom's 70th birthday", 'Saturday January 30 at 5pm', '418 Larch Street', 'Gloria', 'No gifts please']) once(w, words)
    // (said to us, and on no line: asides.mjs)
    assert.ok(!w.words().some((text) => /means it/.test(text)), take.take.name)
  }
})
test('a correction finds its line wherever the design has it: a time in one piece with the day, an address broken where it fits', async () => {
  const g = await made(MOM, MOM_CUT)
  for (const take of g.takes) {
    const w = kept(g, take)
    await said(w, 'its at 6 not 5', (words, out) => { assert.ok(words.includes('Saturday January 30 at 6pm'), `${take.take.name}: ${words}`); assert.match(out.reply, /^5pm is 6pm now\./) })
    await said(w, 'a week later', (words) => assert.ok(words.includes('Saturday, February 6 at 5pm'), `${take.take.name}: ${words}`))
    await said(w, 'her name is spelled Glorya', (words) => { assert.ok(words.some((text) => text.includes('Glorya'))); assert.ok(!words.some((text) => text.includes('Gloria'))) })
    await said(w, 'free entry', (words) => assert.ok(words.includes('Free entry'), `${take.take.name}: ${words}`))
    const asked = await w.say('take out the address')
    assert.match(asked.reply, /^“Our house 418 Larch Street”: take that out\?/, take.take.name)
    await said(w, 'keep it', (words) => assert.ok(!words.some((text) => text.includes('Larch')), `${take.take.name}: ${words}`))
  }
})
test('a small line put first stands inside the page, under its margin and clear of the large letters', async () => {
  const g = await made(MOM, MOM_CUT)
  for (const take of g.takes) {
    const w = kept(g, take), page = optionsOf(w.nodes())[0]
    await said(w, 'put the date first', (_, out) => {
      const [first, next] = optionsOf(w.nodes()).filter(textOf).map((o) => ({ o, at: lettersOf(o) })).sort((a, b) => a.at.y - b.at.y), top = page.y ?? page.yPos
      assert.match(out.reply, /is first now\./, take.take.name); assert.match(first.o.text, /^Saturday/, take.take.name)
      assert.ok(first.at.y >= top + page.height * 0.03, `${take.take.name}: ${first.at.y} from ${top}`)
      assert.ok(next.at.y - first.at.y - first.at.height >= first.at.height * 0.5, `${take.take.name}: ${next.at.y} under ${first.at.y}`)
    })
  }
})
test('a day or a time that a narrow line broke in two is changed whole', async () => {
  const g = await made(MOM, MOM_CUT), take = g.takes[1]
  for (const [text, words, says] of [['Saturday January\n30 at 5pm', 'its on february 6', 'Saturday, February 6 at 5pm'], ['Saturday January\n30 at 5pm', 'a week later', 'Saturday, February 6 at 5pm'], ['Saturday January 30 at 5\npm', 'its at 6 not 5', 'Saturday January 30 at 6 pm']]) {
    const w = kept(g, { ...take, notes: take.notes.map((note) => (/^Saturday/.test(note.text ?? '') ? { ...note, text } : note)) })
    await said(w, words, (page) => assert.ok(page.includes(says), `${words}: ${page}`))
  }
})
test('a line to take out waits for a yes, and what is said meanwhile is still read', async () => {
  const c = await made(CAT, CAT_CUT)
  for (const take of c.takes) {
    const w = kept(c, take)
    for (const [words, says] of [['its spelled Biskit', 'Biskit'], ['december 21 not 20', 'Missing since December 21 near Larch Street']]) {
      assert.match((await w.say('take out the phone number')).reply, /take that out\? It waits for your Keep\.$/)
      await said(w, words, (page) => { assert.ok(page.includes(says), `${take.take.name}, ${words}: ${page}`); once(w, '555-0142') })
    }
    await w.say('take out the phone number')
    await said(w, 'leave it out', (page) => assert.ok(!page.some((text) => text.includes('555-0142')), `${take.take.name}: ${page}`))
  }
})
test('a lost cat has a place for its photo, twice, and no drawing of another cat', async () => {
  const c = await made(CAT, CAT_CUT), places = c.takes.filter((take) => take.notes.some((note) => note.text === 'Put your photo here'))
  assert.equal(places.length, 2, c.takes.map(({ take }) => take.name).join())
  // (the page is the one note that says nothing: no picture stands among the words)
  for (const { take, notes } of places) assert.equal(notes.filter(({ text }) => !text).length, 1, take.name)
  for (const take of c.takes) once(kept(c, take), 'December 20')
})
