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
// what the slate's sound is on the server, and whether an agent was asked for anything
let sound = null, asked = []
const sounds = (name, { shareId: _slate, ...change } = {}) => { if (name.endsWith('setSound')) sound = { ...sound, ...change, ...(change.piece && { music: 'own' }) }; if (!sound) throw new Error('no sound here'); return { ...sound, words: sound.on ? (sound.music === 'none' ? 'Wood transitions, no music.' : 'Slatebox music, with Wood transitions.') : 'Sound is off.' } }
const withSound = () => { sound = { on: true, music: 'own', level: 0, effects: { set: 'wood', soft: 0, dark: 0, short: 0 }, made: null } }
afterEach(async () => { await closeAll(); sound = null; asked = [] })

async function open(own, options) {
  globalThis.Meteor.callAsync = async (name, input) => (/etSound$/.test(name) ? sounds(name, input) : /style|refine|generate/i.test(name) ? asked.push(name) : /update/i.test(name) ? { updated: [], deleted: [] } : /analyze/i.test(name) ? structuredClone(own) : { presentations: [structuredClone(own)] })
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

const undo = () => document.querySelector('[data-steps-undo]')
test('"no music", "no 3D" and both in one are switches: done at once, no agent asked, each with an Undo that puts it back', async () => {
  withSound()
  const talk = await open(styled)
  await ask('Show it in 3D')
  const up = inThree(talk)
  assert.ok(up > 0, 'THE SETUP IS WRONG: it is in 3D')
  await settle(6500) // (the first sentence is gone)
  for (const [words, music, flat] of [['no music', true, false], ['music off', true, false], ['no 3D', false, true], ['stop the 3D', false, true], ['no music or 3D', true, true], ['turn off the 3D and the music', true, true]]) {
    const said = await ask(words)
    assert.equal(sound.music, music ? 'none' : 'own', `${words}: ${said}`)
    assert.equal(inThree(talk), flat ? 0 : up, `${words}: ${said}`)
    if (music) assert.match(said, /no music/, words)
    if (flat) assert.match(said, /2D|3D/, words)
    await press(await until(undo, `${words}: Undo`))
    await until(() => sound.music === 'own' && inThree(talk) === up, `${words}: as it was`)
    assert.match(says(), /It is taken back/, words); assert.ok(!undo(), words)
  }
  assert.deepEqual(asked, [], 'no agent was asked')
})

test('music that is turned off leaves the steps alone, and its Undo is gone once the sound was changed again', async () => {
  withSound()
  const talk = await open(styled), was = JSON.stringify(talk.now().viewpoints)
  await ask('no music')
  assert.ok(undo()); assert.equal(JSON.stringify(talk.now().viewpoints), was)
  assert.match(await ask('make the music quieter'), /music/i)
  assert.ok(!undo())
})

test('"undo" in words right after the music was turned off brings the music back, and no older change of the steps', async () => {
  withSound()
  const talk = await open(styled)
  await ask('Show it in 3D')
  const up = inThree(talk)
  await settle(6500)
  await ask('no music'); assert.equal(sound.music, 'none')
  await ask('undo')
  assert.equal(sound.music, 'own'); assert.equal(inThree(talk), up)
})

test('the Undo of the music is over once a step was changed: "undo" takes back that step, and the music stays off', async () => {
  withSound()
  const talk = await open(styled)
  await talk.at(1)
  await ask('no music'); assert.ok(undo())
  const was = inThree(talk)
  await press(await until(() => document.querySelector('[data-present-side="3d"]:not([aria-pressed="true"]), [data-present-side="2d"]:not([aria-pressed="true"])'), 'the other side'))
  await until(() => inThree(talk) !== was, 'the step is changed')
  assert.ok(!undo(), 'no Undo of the music beside a newer change')
  await ask('undo')
  assert.equal(inThree(talk), was); assert.equal(sound.music, 'none')
})

test('"no music or 3D" with the sound off leaves how it is set alone, and where a server has no 3D it is the music alone; no agent either way', async (t) => {
  withSound(); sound.on = false
  const talk = await open(styled)
  await ask('no music or 3D')
  assert.deepEqual([sound.on, sound.music, inThree(talk)], [false, 'own', 0])
  await closeAll()
  t.after(() => { globalThis.Meteor.settings.public.solids = { on: true } })
  globalThis.Meteor.settings.public.solids = { on: false }
  withSound()
  await open(styled)
  assert.match(await ask('no music or 3D'), /no music/); assert.equal(sound.music, 'none')
  await press(await until(undo, 'its Undo')); await until(() => sound.music === 'own', 'as it was')
  assert.deepEqual(asked, [])
})
