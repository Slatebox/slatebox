// A slate as every canvas draws it (imports/api/common/readable-slate.mjs), and what a save stores of one.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readableNote, readableSlate, undrawable } from '../web/app/imports/api/common/readable-slate.mjs'
import { plainStoredSet } from '../web/app/server/common/plain-stored.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { memoryMongo } from './memory-mongo.mjs'

const note = (options = {}, lines = []) => ({ options: { id: 'a', text: 'Words', xPos: 1, yPos: 2, backgroundColor: '#ffeeaa', ...options }, relationships: { associations: lines } })
const line = (more = {}) => ({ id: 'l', parentId: 'a', childId: 'b', lineColor: '#112233', ...more })
const stops = [{ offset: 0, color: '#112233' }, { offset: 1, color: '#ffffff' }]
const without = (key, given) => { const made = note(given); delete made.options[key]; return made }

// [a note as given, what is named, the note as every canvas draws it]
const GIVEN = [
  [note({ backgroundColor: null }), ['backgroundColor'], note({ backgroundColor: '#ffffff' })],
  [note({ backgroundColor: 'rgb(1,2,3', fontColor: 'rgb(1 2 3)', borderColor: 'rgb(x)' }), ['backgroundColor', 'fontColor', 'borderColor'], note({ backgroundColor: '#010203', fontColor: '#010203', borderColor: '#333333' })],
  [note({ foregroundColor: 'rgb(1, 2, 3, .5)' }), ['foregroundColor'], note({ foregroundColor: 'rgba(1,2,3,0.5)' })],
  ...[{ type: 'linear', angle: 90 }, { stops: null }, { stops: 'red' }, { stops: { 0: stops[0] } }, { stops: [null, stops[1]] }, 'linear-gradient(90deg, red, blue)', true, 7, []]
    .map((fillGradient) => [note({ fillGradient }), ['fillGradient'], note()]),
  ...[7, true, {}, ['M0 0']].flatMap((outline) => [
    [note({ shape: 'custom', vectorPath: outline }), ['vectorPath'], note({ shape: 'custom' })],
    [note({ shape: outline }), ['shape'], note()],
    [note({ shape: outline, vectorPath: outline }), ['vectorPath'], note()],
  ]),
  [note({}, [null, line()]), ['line'], note({}, [line()])],
  [note({ borderColor: 'rgb(-1, 2, 3)', borderWidth: 0 }), ['borderColor'], note({ borderColor: '#000203', borderWidth: 0 })],
  [note({ backgroundColor: 'rgb(1 2 3)-#ffffff' }), ['backgroundColor'], note({ backgroundColor: '#010203-#ffffff' })],
  ...['rgb(1 2 3)', 'rgb(1,2,3', 'rgb(1 2 3)-#ffffff'].map((color) => [note({ backgroundColor: { color, opacity: 0.5 } }), ['backgroundColor'], note({ backgroundColor: { color: color.replace(/^rgb.[^-]*/, '#010203'), opacity: 0.5 } })]),
  [note({ borderColor: { color: 'rgb(1 2 3)' } }), [], note({ borderColor: { color: '#010203' } })],
  // a note's values written beside its lines, where no canvas looks, go into its options with its words
  [{ id: 'a', text: 'Words' }, ['note'], { options: { id: 'a', text: 'Words' }, relationships: { associations: [] } }],
  [{ options: null, id: 'a', text: 'Words', backgroundColor: 'rgb(1 2 3)', relationships: { associations: [null, line()] } }, ['note'], { options: { id: 'a', text: 'Words', backgroundColor: '#010203' }, relationships: { associations: [line()] } }],
  [{ x: 1, relationships: null }, ['note'], { options: { x: 1 }, relationships: { associations: [] } }],
  // the words are drawn in fontColor, and in foregroundColor only without it
  [note({ fontColor: '#111111', foregroundColor: 'rgb(1 2 3)' }), [], note({ fontColor: '#111111', foregroundColor: '#010203' })],
  // a line, a glow, a shadow, a gradient's stop and a fill's second color stop no canvas, and are written the same
  [note({ lineColor: '#445566' }, [line({ lineColor: 'rgb(1 2 3)' })]), [], note({ lineColor: '#445566' }, [line({ lineColor: '#010203' })])],
  [note({ glow: { color: 'rgb(1.5, 2, 3)' }, shadowColor: 'rgb(1%, 2%, 3%)', fillGradient: { type: 'linear', stops: [{ offset: 0, color: 'rgb(1,2,3' }] } }), [], note({ glow: { color: '#020203' }, shadowColor: '#030508', fillGradient: { type: 'linear', stops: [{ offset: 0, color: '#010203' }] } })],
  [note({ backgroundColor: '#ffffff-rgb(1 2 3)' }), [], note({ backgroundColor: '#ffffff-#010203' })],
  ...[null, 'a', 7, [], {}, { options: null }, { relationships: { associations: [] } }].map((nothing) => [nothing, ['note'], null]),
]
const KEPT = [
  note(), note({ backgroundColor: '' }), without('backgroundColor'), note({ backgroundColor: 'none', fontColor: null, borderColor: null, fillGradient: null, vectorPath: null, shape: '' }),
  note({ fillGradient: { type: 'linear', angle: 90, stops } }), note({ fillGradient: { type: 'radial', stops: [] } }), note({ shape: 'custom', vectorPath: 'M0 0h9v9z' }), note({ backgroundColor: '#fff-rgb(1,2,3)' }),
  note({ backgroundColor: null, svgContent: '<path d="M0 0h9"/>' }), note({}, [line(), line({ lineColor: null })]), note({ shape: 7, vectorPath: 'M0 0h9v9z' }), { options: { id: 'a' } }, { options: 'a' },
]

test('what a canvas can\'t draw of a note is named, and made one it draws', () => {
  for (const [given, named, drawn] of GIVEN) {
    const what = JSON.stringify(given)
    const before = structuredClone(given)
    assert.deepEqual(undrawable({ nodes: [given] }), named.map((value) => ({ id: given?.options?.id ?? null, value })), what)
    assert.deepEqual(readableNote(given), drawn, what)
    assert.deepEqual(undrawable({ nodes: [drawn].filter(Boolean) }), [], what)
    assert.deepEqual(given, before, 'the note it was given is left as it was')
  }
  for (const given of KEPT) {
    assert.deepEqual(undrawable({ nodes: [given] }), [])
    assert.equal(readableNote(given), given)
  }
  for (const nothing of [null, undefined, {}, { nodes: null }, { nodes: 'x' }]) assert.deepEqual(undrawable(nothing), [])
})

test('a slate every canvas draws is the same object, and any other a copy with only that changed', () => {
  const whole = { _id: 's', name: 'Plan', nodes: KEPT, options: { containerStyle: { backgroundColor: 'rgb(1,2,3)' } } }
  assert.equal(readableSlate(whole), whole)
  const given = { ...whole, nodes: [...KEPT, ...GIVEN.map(([one]) => one)], options: { containerStyle: { backgroundColor: 'rgb(1 2 3)' }, defaultLineColor: 'rgb(x)', name: 'rgb(1 2 3)' } }
  const drawn = readableSlate(given)
  assert.deepEqual(drawn.nodes, [...KEPT, ...GIVEN.map(([, , one]) => one).filter(Boolean)])
  assert.deepEqual(drawn.options, { containerStyle: { backgroundColor: '#010203' }, defaultLineColor: '#333333', name: 'rgb(1 2 3)' })
  assert.equal(drawn.nodes[0], KEPT[0])
  assert.equal(readableSlate(drawn), drawn)
  assert.deepEqual(readableSlate({ nodes: [null, KEPT[0]] }).nodes, [KEPT[0]])
  for (const nothing of [null, undefined, 'x']) assert.equal(readableSlate(nothing), nothing)
})

test('a save and a new slate store the same, whatever they are given, and never refuse it', async () => {
  const person = { kind: 'person', userId: 'owner' }
  for (const [given, , drawn] of [...GIVEN, ...KEPT.map((one) => [one, [], one])]) {
    const slates = memoryMongo()
    let at = 1
    const core = createSlateSaveCore({ slates, events: memoryMongo(), now: () => at++ })
    const first = { options: { id: 'first', text: 'First' }, relationships: { associations: [] } }
    const want = [first, drawn].filter(Boolean)
    const made = await core.create({ row: { _id: 's1', shareId: 's1', userId: 'owner', nodes: [first, given], options: {} }, actor: person, source: 'create' })
    assert.deepEqual((await slates.findOne({ _id: 's1' })).nodes, want, JSON.stringify(given))
    await core.create({ row: { _id: 's2', shareId: 's2', userId: 'owner', nodes: [first], options: {} }, actor: person, source: 'create' })
    const saved = await core.save({ slateId: 's2', actor: person, source: 'save', build: () => ({ set: { nodes: [first, given] } }) })
    assert.deepEqual((await slates.findOne({ _id: 's2' })).nodes, want, JSON.stringify(given))
    assert.deepEqual([made.refused, saved.refused].map(Boolean), [false, false], 'nothing is said to be left out')
    const { nodes } = readableSlate({ nodes: [first, given] })
    assert.deepEqual(plainStoredSet({ nodes }).nodes, plainStoredSet({ nodes: [first, given] }).nodes, 'read first or not, the same is stored')
  }
})
