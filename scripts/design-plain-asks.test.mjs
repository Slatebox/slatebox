// What the page's buttons do, said in words, and answers about a headline that fit what is seen: on the real chat, on a real design.
import assert from 'node:assert/strict'
import test from 'node:test'
import { inkOf } from '../web/app/imports/api/common/design/room.mjs'
import { readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { matchDesignAction } from '../web/app/imports/api/common/design/actions.mjs'
import { routeChatIntent } from '../web/app/imports/api/common/chat-intents/route.mjs'
import { world } from './fixtures/design-world.mjs'
import { createDesignActions } from '../web/app/server/exec/design-action.mjs'
import { designOn } from './design-resized.mjs'
import { pageWords } from './design-starters-still.mjs'

await pageWords()
const open = async (host = {}) => {
  const { nodes } = await designOn('flyer', 'unzipped', ''), w = world({ nodes, host: { pageInView: () => readPages(nodes)[0].id, ...host } })
  return { ...w, ask: w.ask, page: () => readPages(w.nodes())[0], part: (name) => readPages(w.nodes())[0].parts.find((o) => o.partName === name) }
}
const middleOf = (w, name) => { const ink = inkOf(w.part(name)), { box } = w.page(); return (ink.x + ink.width / 2 - box.x) / box.width }

test('a headline is centered by its letters, not by its box, and one that is centered already is said to be, with what else to say', async () => {
  const w = await open()
  assert.match((await w.ask('center the headline')).reply, /is in the middle of the page already, side to side\. To move it up or down, say/)
  assert.match((await w.ask('align the headline left')).reply, /on the left of the page\./)
  assert.equal(w.part('What').textXAlign, 'left')
  assert.ok(inkOf(w.part('What')).x - w.page().box.x < w.page().box.width * 0.08)
  assert.match((await w.ask('center the headline')).reply, /in the middle of the page, side to side\./)
  assert.ok(Math.abs(middleOf(w, 'What') - 0.5) < 0.01, String(middleOf(w, 'What')))
})
test('a color is measured against what the words stand on: the yellow of the drawing, not the blue of the paper', async () => {
  const said = async (words) => (await (await open()).ask(words)).reply
  assert.doesNotMatch(await said('make the headline red'), /hard to read/)
  assert.match(await said('make the headline yellow'), /hard to read on the yellow behind it\. “Undo” takes it back\./)
  assert.match(await said('make the date blue'), /hard to read on the blue behind it/)
})
test('the drawing is swapped, and a page gets its name, by saying so', async () => {
  for (const words of ['swap the drawing', 'swap a drawing', 'change the drawing', 'use another drawing', 'give me a different drawing']) {
    const opened = [], w = await open({ swap: (one) => opened.push(one) })
    await w.ask(words)
    assert.deepEqual([opened.length, opened[0]?.noteId], [1, w.part('Zipper').id], words)
  }
  const w = await open(), texts = () => w.page().parts.map(({ text }) => text)
  const before = texts()
  assert.match((await w.ask('call this page “Front window”')).reply, /^The page is called Front window now\.$/)
  assert.equal(w.page().name, 'Front window')
  assert.deepEqual(texts(), before, 'nothing of it is printed')
  assert.match((await w.ask('call this page Front window')).reply, /already/)
  for (const [words, name] of [['rename this page to Flyer 2', 'Flyer 2'], ['name the page Back of the card', 'Back of the card']]) { await w.ask(words); assert.equal(w.page().name, name, words) }
})
test('two things in one sentence are both done; one that is so already is said, and the rest is done', async () => {
  const w = await open()
  assert.match((await w.ask('make it green and center the headline')).reply, /^Green now\..*in the middle of the page already/)
  assert.match((await w.ask('call this page Front window and align the headline left')).reply, /called Front window now\. .*on the left of the page/)
  // (one of the two is nobody's rule: nothing is done by halves, the agent gets the whole sentence)
  const was = JSON.stringify(w.nodes())
  assert.equal(await w.ask('make the headline bigger and write a poem about chairs'), null)
  assert.equal(JSON.stringify(w.nodes()), was)
})
test('presenting, by saying so: the pages as slides, or the slate as it is', async () => {
  const { nodes } = await designOn('flyer', 'unzipped', ''), pages = readPages(nodes)
  const design = (text) => matchDesignAction(text, { pages, page: pages[0].id, selected: null, last: [] })
  for (const text of ['present this page', 'present these pages', 'show the pages as slides']) assert.equal(design(text)?.id, 'present', text)
  for (const text of ['present', 'present this', 'start presenting']) assert.equal(routeChatIntent(text, { design })?.match?.intent, 'present.here', text)
})
test('the agent that gets a whole sentence is told to do every part in one go and to name each', async () => {
  const { nodes } = await designOn('flyer', 'unzipped', '')
  assert.match(createDesignActions({ board: { nodes }, pageId: readPages(nodes)[0].id }).place.how, /two or more things is one piece of code that does all of them, and the answer names each: done, or that it is not and why/)
})
