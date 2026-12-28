// "Show it in 3D", written in the presenter's Refine box, always gets an answer: the presentation is in 3D, or one sentence
// says why it is not. Never a window that closes and nothing after it. The presenter in jsdom.
// Run: node --import ./scripts/one-engine.mjs --test scripts/ask-3d-answers.test.mjs
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { samplePipeline } from 'slateboxjs/workshops/rules'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { act, automatic, button, closeAll, layoutOfNodes, nodes, present, press, pushInDeckRecord, settle, until } from './lib/presenter-page.mjs'

const saved = { _id: 'p1', presentationId: 'p1', version: 1, automatic: false, name: 'The shop', showNarrative: true }
const styled = { ...saved, ...automatic }
const plain = { ...saved, viewpoints: automatic.viewpoints.map(({ nodeIds, narrative, duration }) => ({ nodeIds, narrative, duration })) }
afterEach(async () => { await closeAll() })

async function open(own, options) {
  globalThis.Meteor.callAsync = async (name) => (/update/i.test(name) ? { updated: [], deleted: [] } : /analyze/i.test(name) ? structuredClone(own) : { presentations: [structuredClone(own)] })
  const talk = await present(options); await settle(60); return talk
}
// What the page says of itself: the presenter's own status line, never the words on its buttons.
const says = () => [...document.querySelectorAll('[role="status"]')].map((one) => one.textContent.trim()).filter(Boolean).join(' | ')
/** Writes in the Refine box and sends it → what the status line says after it. */
async function ask(words) {
  if (!button('Refine presentation')) await press(await until(() => button('More presenter options'), 'More'))
  await press(await until(() => button('Refine presentation'), 'Refine'))
  const box = await until(() => [...document.querySelectorAll('textarea')].find((each) => /Custom instructions/.test(each.placeholder)), 'the box')
  await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(box, words); box.dispatchEvent(new window.Event('input', { bubbles: true })) })
  await until(() => !/3D/.test(says()), 'a line with nothing of 3D in it')
  await press([...box.closest('.MuiInputBase-root').querySelectorAll('button')].at(-1))
  await settle(400)
  return says()
}
const inThree = (talk) => talk.now().viewpoints.filter((step) => step.lift && !step.lift.off).length

test('a presentation on a board, which plays in 2D, says so', async () => {
  const talk = await open(plain, { workshop: validateWorkshop(samplePipeline()) })
  assert.ok(!talk.now().deckLook, 'THE SETUP IS WRONG: it has a look')
  assert.equal(await ask('Show it in 3D'), 'This presentation plays on a board, in 2D, so its cards stay easy to read.')
  assert.equal(inThree(talk), 0)
})

test('a slate with no notes says so, and what to do', async () => {
  const talk = await open({ ...plain, viewpoints: [] }, { notes: [] })
  assert.ok(!talk.now().deckLook, 'THE SETUP IS WRONG: it has a look')
  assert.equal(await ask('Show it in 3D'), 'This slate has no notes to show yet. Add some, then refresh the presentation.')
})

test('a slate with one note or two has steps in 3D like any other: it is never told that it plays in 2D', async () => {
  for (const count of [1, 2]) {
    const notes = nodes.slice(0, count).map((one) => ({ ...one, relationships: { associations: [] } }))
    const talk = await open({ ...saved, ...pushInDeckRecord({ layout: layoutOfNodes(notes).layout, name: 'The shop' }) }, { notes })
    const said = await ask('Show it in 3D')
    assert.ok(inThree(talk) > 0, `${count}: a step in 3D (${said})`); assert.match(said, /3D/); assert.doesNotMatch(said, /plays in 2D|no notes/)
    await closeAll()
  }
})

test('asked twice, it answers twice: what is so already is said', async () => {
  const talk = await open(styled)
  assert.ok(talk.now().deckLook, 'THE SETUP IS WRONG: it has no look')
  assert.match(await ask('Show it in 3D'), /3D/)
  const on = inThree(talk)
  await settle(6500) // (the first sentence is gone)
  assert.match(await ask('Show it in 3D'), /3D/)
  assert.equal(inThree(talk), on)
})
