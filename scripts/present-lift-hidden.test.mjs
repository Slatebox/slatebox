// A board is cleared while a talk is in 3D: the note it hides again is nowhere on the 3D stage. The stage gets its slate
// through one gate (useCleanStage.js, cleanCopy), and the 3D layer stands on what the stage was given (livePresenter.mjs):
// real engine, real 3D view, in Chromium. present-lift-moves.test.mjs has how it moves. It needs a graphics chip.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { browserSkip } from './lib/test-skips.mjs'
import { missing, openHarness, reads, sharesOf } from './lib/lift-harness.mjs'
import { doc, note, plain } from './lift-fixtures.mjs'
import { hideInFiles } from '../web/app/imports/ui/common/hiddenNotes.mjs'
import { cleanCopy } from '../web/app/imports/ui/components/presentations/stageCopy.mjs'

const SECRET = 'Quokkas', RED = '#d1495b', skip = browserSkip(missing)
// a talk whose second step, in 3D, shows the answer. What its step says of it is the plan's own (hidden-lines.mjs): not here.
const slate = doc([note('ask', 'Your turn', 0, 0, 260, 140), note('answer', SECRET, 400, 0, 260, 140, { backgroundColor: RED, foregroundColor: '#ffffff' }, 'ask'), note('clue', 'Clue', 800, 0, 260, 140, { backgroundColor: '#bbf7d0' })])
const steps = [{ nodeIds: ['ask', 'answer', 'clue'], narrative: 'All of it', duration: 3000 }, { nodeIds: ['ask', 'answer'], narrative: 'Your turn', duration: 3000, lift: {} }, { nodeIds: ['clue'], narrative: 'A clue', duration: 3000 }]
const talk = (copy) => ({ ...plain(copy, steps), step: 1 })
/** The copy the presenter's page puts on the stage, once the board hides these notes. */
const onStage = (ids) => {
  const engine = { nodes: { allNodes: slate.nodes, one: (id) => slate.nodes.find((one) => one.options.id === id) }, options: {} }
  const stop = hideInFiles(engine, 'main', () => ids)
  try { return JSON.parse(cleanCopy(JSON.stringify(slate), engine)) } finally { stop() }
}

let harness = null
before(async () => { if (!skip) harness = await openHarness({ talks: { answered: talk(onStage([])), cleared: talk(onStage(['answer'])) } }) }, { timeout: 180000 })
after(async () => { await harness?.close() })

test('board cleared, step in 3D: nobody reads the hidden note, on the picture or behind it', { skip, timeout: 90000 }, async (t) => {
  if (/swiftshader|llvmpipe|software/i.test(harness.renderer) || !harness.renderer) return t.skip(browserSkip(`this browser has no graphics chip (${harness.renderer || 'no WebGL2'})`))
  const tab = await harness.page()
  await reads(tab)
  const up = async (name) => {
    const risen = await tab.evaluate(async (talkName) => { const { step } = await window.play(talkName); await window.player.goTo(step); return window.risen() }, name)
    // every word on the page: text, what a screen reader is told, titles, and what is kept in attributes
    const words = await tab.evaluate(() => { const all = []; for (const el of document.querySelectorAll('body *')) { if (el.localName === 'script') continue; for (const { value } of el.attributes) all.push(value); for (const child of el.childNodes) if (child.nodeType === 3) all.push(child.data) } return all.join('\n') })
    const [red] = await sharesOf(tab, await tab.screenshot(), [RED], 40)
    return { risen, said: words.includes(SECRET), red: red > 0.005, ask: /Your turn/.test(words) }
  }
  // the same talk, answered: its note is there, so the look below does find one
  assert.deepEqual(await up('answered'), { risen: true, said: true, red: true, ask: true })
  // and the page puts the clean copy on the stage while that step is up
  assert.deepEqual(await up('cleared'), { risen: true, said: false, red: false, ask: true })
  const places = await tab.evaluate(() => document.querySelector('.sbp-host').sbpSlate.nodes.allNodes.map(({ options: { id, xPos, x, width, text } }) => [id, xPos ?? x, width, text]))
  assert.deepEqual(places.find(([id]) => id === 'answer'), ['answer', 400, 260, ''], 'its place is kept, so nothing moves')
  assert.deepEqual(harness.errors, [])
  await tab.context().close()
})
