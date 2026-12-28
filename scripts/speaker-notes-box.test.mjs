// The notes box (presentations/SpeakerNotes.jsx) in jsdom, against a stand-in server that refuses a step's notes changed
// meanwhile (presentations.notes.set with `was`): what was typed stays with the step it was typed on, also when the presenter
// has gone on to the next step before the refusal comes; the next step saves as usual; Open it again keeps the typed words
// and shows what was saved meanwhile. From reader-three's trial (2026-12-24).
// Run: node --import ./scripts/one-engine.mjs --test --test-force-exit scripts/speaker-notes-box.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
const own = ['window', 'document', 'navigator', 'sessionStorage', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { Meteor } = await import('meteor/meteor')
globalThis.Meteor = Meteor
const { keepNotes, notesForSteps, withNotes } = await import('../web/app/imports/api/common/speaker-notes.mjs')
const { default: SpeakerNotes } = await import('../web/app/imports/ui/components/presentations/SpeakerNotes.jsx')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')
const steps = [['a', 'b', 'c'], ['a'], ['b'], ['c']].map((nodeIds, i) => ({ nodeIds, narrative: `Step ${i}` }))
const wait = (ms) => act(async () => { await new Promise((r) => { setTimeout(r, ms) }) })
const box = () => document.querySelector('[data-speaker-notes-text]')
async function type(text) {
  await act(async () => { box().focus(); Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set.call(box(), text); box().dispatchEvent(new dom.window.Event('input', { bubbles: true })) })
}
async function open() {
  const row = { _id: 'p1', viewpoints: steps, speakerNotes: keepNotes(steps, ['zero', 'one', 'two', 'three']) }, sent = []
  Meteor.callAsync = async (name, input) => {
    if (name !== 'presentations.notes.set') return { presentations: [structuredClone(row)] }
    await new Promise((r) => { setTimeout(r, 60) }) // the way to the server and back
    const { step, text, was } = input.notes[0], now = notesForSteps(steps, row.speakerNotes)
    sent.push([step, text])
    if (typeof was === 'string' && was !== now[step] && text !== now[step]) throw Object.assign(new Error('x'), { error: 'presentation_changed', reason: 'This presentation was changed in the meantime. Open it again to go on.' })
    row.speakerNotes = withNotes(steps, row.speakerNotes, [{ step, text }]); return {}
  }
  const root = createRoot(document.getElementById('host'))
  const show = (currentView, presentationId = 'p1') => act(async () => { root.render(React.createElement(SpeakerNotes, { shareId: 's', presentationId, viewpoints: steps, currentView, onClose() {} })) })
  await show(1); await wait(20)
  return { row, sent, show, close: () => act(async () => root.unmount()), said: () => notesForSteps(steps, row.speakerNotes) }
}
const text = () => document.body.textContent
const openAgain = () => act(async () => { [...document.querySelectorAll('button')].find((b) => /Open it again/.test(b.textContent)).click() })

test('typed, Next, refused: the words stay with their step, and the next step says nothing of it', async () => {
  const t = await open()
  t.row.speakerNotes = withNotes(steps, t.row.speakerNotes, [{ step: 1, text: 'another tab on one' }])
  await type('MY LONG WORDS')
  await act(async () => { box().blur() }); await t.show(2); await wait(150)
  assert.equal(box().value, 'two', 'step 2 shows its own notes')
  assert.doesNotMatch(text(), /changed in the meantime|Your words stay here/, 'step 2 says nothing of step 1')
  await t.show(1); await wait(50)
  assert.equal(box().value, 'MY LONG WORDS', 'back on step 1, the typed words')
  assert.match(text(), /changed in the meantime/); assert.match(text(), /Your words stay here/)
  assert.equal(t.said()[1], 'another tab on one', 'the other tab\'s words were not saved over')
  await t.close()
})

test('after that refusal, words typed on the next step are saved', async () => {
  const t = await open()
  t.row.speakerNotes = withNotes(steps, t.row.speakerNotes, [{ step: 1, text: 'another tab on one' }])
  await type('MY LONG WORDS')
  await act(async () => { box().blur() }); await t.show(2); await wait(150)
  await type('for step two'); await act(async () => { box().blur() }); await wait(150); await t.show(3); await wait(100)
  assert.equal(t.said()[2], 'for step two')
  await t.close()
})

test('staying on the step: refused, more typed, Open it again shows what was saved meanwhile and keeps the words; then saved', async () => {
  const t = await open()
  t.row.speakerNotes = withNotes(steps, t.row.speakerNotes, [{ step: 1, text: 'another tab on one' }])
  await type('MINE'); await act(async () => { box().blur() }); await wait(150)
  assert.equal(box().value, 'MINE'); assert.match(text(), /changed in the meantime/)
  // (typed on while refused, went away and back: nothing typed is lost)
  await type('MINE AND MORE'); await act(async () => { box().blur() }); await t.show(2); await wait(20); await t.show(1); await wait(20)
  assert.equal(box().value, 'MINE AND MORE')
  await openAgain(); await wait(50)
  assert.equal(box().value, 'MINE AND MORE')
  assert.match(text(), /Saved meanwhile:\s*another tab on one/)
  await act(async () => { box().focus() }); await act(async () => { box().blur() }); await wait(150)
  assert.equal(t.said()[1], 'MINE AND MORE'); await t.close()
})

test('nobody else: typed, Next, both kept', async () => {
  const t = await open()
  await type('MINE'); await act(async () => { box().blur() }); await t.show(2); await wait(150)
  assert.equal(t.said()[1], 'MINE'); await t.close()
})

test('typed, Next, the save fails for another reason (the server is busy): the words stay with their step, it says why, and the next click away saves them', async () => {
  const t = await open(), good = Meteor.callAsync
  Meteor.callAsync = async (name, input) => { if (name !== 'presentations.notes.set') return good(name, input); await new Promise((r) => { setTimeout(r, 60) }); throw Object.assign(new Error('x'), { error: 'too-many-requests', reason: 'Too many requests. Try again in a moment.' }) }
  await type('MY LONG WORDS')
  await act(async () => { box().blur() }); await t.show(2); await wait(150)
  assert.equal(box().value, 'two', 'step 2 shows its own notes')
  Meteor.callAsync = good
  await t.show(1); await wait(50)
  assert.equal(box().value, 'MY LONG WORDS', 'back on step 1, the typed words')
  assert.match(text(), /Too many requests/)
  assert.doesNotMatch(text(), /Open it again/, 'nothing to open again: nobody else changed it')
  await act(async () => { box().focus() }); await act(async () => { box().blur() }); await wait(150)
  assert.equal(t.said()[1], 'MY LONG WORDS'); await t.close()
})

test('refused, Open it again, then Next at once (no click in the box): the words stay with their step until a click away saves them', async () => {
  const t = await open()
  t.row.speakerNotes = withNotes(steps, t.row.speakerNotes, [{ step: 1, text: 'another tab on one' }])
  await type('MY LONG WORDS'); await act(async () => { box().blur() }); await wait(150)
  const button = [...document.querySelectorAll('button')].find((b) => /Open it again/.test(b.textContent))
  await act(async () => { button.focus(); button.click() }); await wait(50)
  await t.show(2); await wait(150)
  assert.equal(box().value, 'two')
  await t.show(1); await wait(50)
  assert.equal(box().value, 'MY LONG WORDS', 'back on step 1, the typed words')
  assert.match(text(), /Not saved yet/)
  await act(async () => { box().focus() }); await act(async () => { box().blur() }); await wait(150)
  assert.equal(t.said()[1], 'MY LONG WORDS')
  assert.doesNotMatch(text(), /Not saved yet/); await t.close()
})

test('words held on a step stay with that presentation: another one shows its own notes on the same step', async () => {
  const t = await open()
  t.row.speakerNotes = withNotes(steps, t.row.speakerNotes, [{ step: 1, text: 'another tab on one' }])
  await type('MY LONG WORDS'); await act(async () => { box().blur() }); await wait(150)
  const good = Meteor.callAsync, other = { _id: 'p2', viewpoints: steps, speakerNotes: keepNotes(steps, ['z', 'o', 't', 'h']) }
  Meteor.callAsync = async (name, input) => (name === 'presentations.notes.set' ? good(name, input) : { presentations: [structuredClone(t.row), structuredClone(other)] })
  await t.show(1, 'p2'); await wait(50)
  assert.equal(box().value, 'o')
  assert.doesNotMatch(text(), /changed in the meantime|Your words stay here/); await t.close()
})

test('the presentation becomes another one while words wait: they stay with the first, never on the same step of the other, and come back with it', async () => {
  const t = await open()
  t.row.speakerNotes = withNotes(steps, t.row.speakerNotes, [{ step: 1, text: 'another tab on one' }])
  await type('MY LONG WORDS'); await act(async () => { box().blur() }); await wait(150)
  const good = Meteor.callAsync, other = { _id: 'p2', viewpoints: steps, speakerNotes: keepNotes(steps, ['z', 'o', 't', 'h']) }
  Meteor.callAsync = async (name, input) => (name === 'presentations.notes.set' ? good(name, input) : { presentations: [structuredClone(t.row), structuredClone(other)] })
  await t.show(1, 'p2'); await wait(50)
  assert.equal(box().value, 'o')
  assert.doesNotMatch(text(), /changed in the meantime|Your words stay here|Not saved yet/)
  await t.show(1, 'p1'); await wait(50)
  assert.equal(box().value, 'MY LONG WORDS', 'back on the first presentation, the words')
  assert.match(text(), /changed in the meantime/); await t.close()
})

test('typed, and the presentation becomes another one before a click away: the words are held with the first, not saved into the other', async () => {
  const t = await open(), good = Meteor.callAsync, other = { _id: 'p2', viewpoints: steps, speakerNotes: keepNotes(steps, ['z', 'o', 't', 'h']) }, sentTo = []
  Meteor.callAsync = async (name, input) => { if (name === 'presentations.notes.set') { sentTo.push(input.presentationId); return good(name, input) } return { presentations: [structuredClone(t.row), structuredClone(other)] } }
  await type('TYPED FOR ONE')
  await t.show(1, 'p2'); await wait(50)
  assert.equal(box().value, 'o')
  await act(async () => { box().focus() }); await act(async () => { box().blur() }); await wait(150)
  assert.deepEqual(sentTo, [], 'nothing was saved into the other presentation')
  await t.show(1, 'p1'); await wait(50)
  assert.equal(box().value, 'TYPED FOR ONE'); assert.match(text(), /Not saved yet/)
  await act(async () => { box().focus() }); await act(async () => { box().blur() }); await wait(150)
  assert.deepEqual([sentTo, t.said()[1]], [['p1'], 'TYPED FOR ONE']); await t.close()
})

test('a save on its way when the presentation becomes another one: the words go to the first, the box keeps showing the other', async () => {
  const t = await open(), good = Meteor.callAsync, other = { _id: 'p2', viewpoints: steps, speakerNotes: keepNotes(steps, ['z', 'o', 't', 'h']) }, sentTo = []
  Meteor.callAsync = async (name, input) => { if (name === 'presentations.notes.set') { sentTo.push(input.presentationId); return good(name, input) } return { presentations: [structuredClone(t.row), structuredClone(other)] } }
  await type('ON ITS WAY'); await act(async () => { box().blur() })
  await t.show(1, 'p2'); await wait(150)
  assert.deepEqual([sentTo, t.said()[1]], [['p1'], 'ON ITS WAY'])
  assert.equal(box().value, 'o', 'the other presentation\'s own words'); await t.close()
})

// ── the steps move while words are being written: a scene is added, here or elsewhere (Direct the 3D of a presentation) ──
/** The box over steps that change. at(list, step): shows them; row: the server's, with the same steps unless `kept` says others. */
async function moving(list, texts) {
  const row = { _id: 'p1', viewpoints: list, speakerNotes: keepNotes(list, texts) }, sent = []
  Meteor.callAsync = async (name, input) => {
    if (name !== 'presentations.notes.set') return { presentations: [structuredClone(row)] }
    const { step, text, was } = input.notes[0], now = notesForSteps(row.viewpoints, row.speakerNotes)
    sent.push([step, text])
    if (was !== now[step]) throw Object.assign(new Error('x'), { error: 'presentation_changed', reason: 'This presentation was changed in the meantime. Open it again to go on.' })
    row.speakerNotes = withNotes(row.viewpoints, row.speakerNotes, [{ step, text }]); return {}
  }
  const root = createRoot(document.getElementById('host'))
  const at = (viewpoints, currentView) => act(async () => { root.render(React.createElement(SpeakerNotes, { shareId: 's', presentationId: 'p1', viewpoints, currentView, onClose() {} })) })
  await at(list, 1); await wait(20)
  return { row, sent, at, close: () => act(async () => root.unmount()), said: () => notesForSteps(row.viewpoints, row.speakerNotes) }
}
const LIFT = { move: 'rise', set: true }
const twice = (at) => steps.flatMap((step, k) => (k === at ? [step, { ...step, lift: LIFT }] : [step]))
const blur = async () => { await act(async () => { box().focus() }); await act(async () => { box().blur() }); await wait(60) }

test('a scene added before the step while words are half written: they stay in the box and are saved on their step', async () => {
  const t = await moving(steps, ['zero', 'one', 'two', 'three']), more = twice(0)
  await type('HALF')
  t.row.speakerNotes = keepNotes(more, ['zero', '', 'one', 'two', 'three']); t.row.viewpoints = more
  await t.at(more, 2); await wait(50)
  assert.equal(box().value, 'HALF')
  await blur()
  assert.deepEqual([t.sent, t.said()], [[[2, 'HALF']], ['zero', '', 'HALF', 'two', 'three']])
  assert.equal(box().value, 'HALF')
  await t.close()
})

test('words not saved yet on one step go with it when a scene is added before it, never to the step that stands there now', async () => {
  const t = await moving(steps, ['zero', 'one', 'two', 'three']), more = twice(0)
  t.row.speakerNotes = keepNotes(steps, ['zero', 'elsewhere', 'two', 'three'])
  await type('MINE'); await blur(); await t.at(steps, 3); await wait(20)
  assert.equal(box().value, 'three')
  t.row.speakerNotes = keepNotes(more, ['zero', '', 'elsewhere', 'two', 'three']); t.row.viewpoints = more
  await t.at(more, 1); await wait(50)
  assert.equal(box().value, '', 'the new scene has none')
  assert.doesNotMatch(text(), /changed in the meantime/)
  await t.at(more, 2); await wait(20)
  assert.equal(box().value, 'MINE')
  assert.match(text(), /changed in the meantime/)
  await t.close()
})

test('a scene added elsewhere that this page has not heard of: the words go to the step they were written for', async () => {
  const t = await moving(steps, ['zero', 'one', 'two', 'three']), more = twice(0)
  t.row.speakerNotes = keepNotes(more, ['zero', '', 'one', 'two', 'three']); t.row.viewpoints = more
  await type('MINE'); await blur()
  assert.deepEqual([t.sent, t.said()], [[[2, 'MINE']], ['zero', '', 'MINE', 'two', 'three']])
  await t.close()
})

test('the step\'s notes were saved elsewhere, and the page reads them while words are half written: both are shown, and the next save is no surprise', async () => {
  const t = await moving(steps, ['zero', 'one', 'two', 'three']), more = twice(2)
  await type('HALF')
  t.row.viewpoints = more; t.row.speakerNotes = keepNotes(more, ['zero', 'elsewhere', 'two', '', 'three'])
  await t.at(more, 1); await wait(50)
  assert.equal(box().value, 'HALF')
  assert.match(text(), /Saved meanwhile:\s*elsewhere/)
  await blur()
  assert.equal(t.said()[1], 'HALF')
  assert.doesNotMatch(text(), /Saved meanwhile/)
  await t.close()
})
