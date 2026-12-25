// "Change it to pink" is said of a design, not of the one page in view: its other sizes, its back and its inside turn too when they
// are the same color, in one step, and the reply says which did and which keep colors of their own.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { contrast } from '../web/app/imports/api/common/note-style.mjs'
import { colorsOf } from '../web/app/imports/api/common/design/palettes.mjs'
import { readPages, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { loadStarter, pagedPlans, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { pageWords } from './design-starters-still.mjs'
import { world } from './fixtures/design-world.mjs'

const NOW = new Date(2026, 11, 24)
await pageWords()
const PARTY = ['invitation', 'toasted', 'Birthday party for Nora, turning 7, Sunday January 24, 1 pm to 4 pm, 88 Canal Road, RSVP to Dana 555 0188 by January 15']
const CARD = 'Ana Ruiz, dog walker, 555 0142, 12 Mill Lane'
async function made(make, look, text) {
  const { said } = startersFit(make, text, NOW), one = wordStarter(await loadStarter(look), make, said)
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  const page = `${one.page}_page`, w = world({ nodes: slate.nodes, host: { pageInView: () => page, made: () => ({ make, starter: look, text, told: '' }), now: () => NOW } })
  return { ...w, page, pages: () => readPages(w.nodes()), papers: () => Object.fromEntries(readPages(w.nodes()).map((p) => [p.name, colorsOf(p).paper])) }
}
const PINK = '#e98bab', YELLOW = '#f5cf2f'

test('a new color goes to every size of the design, and one undo takes it back', async () => {
  for (const [ask, paper, reply] of [['change it to pink', PINK, 'Pink now. So is the story. Photos keep their own.'], ['make the invitation pink', PINK, /^Pink now\. So is the story\./], ['make everything pink', PINK, /So is the story/], ['make the background yellow', YELLOW, /^On yellow now\. So is the story\./]]) {
    const w = await made(...PARTY), was = w.papers(), { reply: said } = await w.ask(ask)
    if (reply instanceof RegExp) assert.match(said, reply, ask); else assert.equal(said, reply)
    assert.deepEqual(w.papers(), { Invitation: paper, Story: paper }, ask)
    for (const page of w.pages()) for (const o of page.parts.filter((one) => wordsOf(one) && !one.backgroundColor?.startsWith('#'))) assert.ok(contrast(o.foregroundColor, paper) >= 3, `${ask}: ${page.name}, ${wordsOf(o)} is ${o.foregroundColor}`)
    await w.ask('undo that')
    assert.deepEqual(w.papers(), was, ask)
  }
})
test('the colors to choose from change the other sizes with the page', async () => {
  const w = await made(...PARTY), was = w.papers().Story
  assert.match((await w.ask('other colors')).reply, /Yours stays as it is until you choose\. The story changes with it\.$/)
  assert.equal(w.papers().Story, was)
  await w.ask('the second one')
  const { Invitation, Story } = w.papers()
  assert.ok(Invitation === Story && Story !== was, `${Invitation} and ${Story}`)
})
test('a page named by itself is the only one that changes, and one with colors of its own is said to keep them', async () => {
  const w = await made(...PARTY), was = w.papers()
  await w.ask('make this page green')
  assert.ok(w.papers().Invitation !== was.Invitation && w.papers().Story === was.Story)
  const s = await made(...PARTY)
  await s.ask('make the story blue')
  assert.ok(s.papers().Invitation === was.Invitation && s.papers().Story !== was.Story)
  assert.match((await s.ask('change it to pink')).reply, /^Pink now\. The story keeps its own colors\./)
  assert.equal(s.papers().Invitation, PINK)
  const card = await made('business-card', 'house-number', CARD), back = card.papers().Back
  assert.match((await card.ask('change it to pink')).reply, /^Pink now\. So is the front for Europe\. The back and the back for Europe keep their own colors\./)
  assert.deepEqual(card.papers(), { Front: PINK, Back: back, 'Front, Europe': PINK, 'Back, Europe': back })
})
test('a card turns inside and out', async () => {
  for (const look of startersFit('card', 'Happy birthday card for my brother Dan, turning 40, love from Jo', NOW).names) {
    const w = await made('card', look, 'Happy birthday card for my brother Dan, turning 40, love from Jo'), was = new Set(Object.values(w.papers()))
    if (was.size > 1) continue
    assert.match((await w.ask('change it to pink')).reply, /^Pink now\. So are the other pages\./, look)
    assert.deepEqual([...new Set(Object.values(w.papers()))], [PINK], look)
  }
})
