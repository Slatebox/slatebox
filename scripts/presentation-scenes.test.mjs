// Scenes set by hand on a presentation's steps (presentation-lift.mjs, presentationScenes.mjs): one change is written field
// by field in every form a saved deck has, so two windows, or a person and their agent, never undo each other; an undo
// writes nothing over somebody else's change; another scene after a step; and what planning the talk again leaves alone.
import test from 'node:test'
import assert from 'node:assert/strict'
import { heldDirection, heldSteps, keepIn3D, keptScenes, mayAddScene, patchedLift, sceneWrites, undoOf, withLifts, withSceneAfter, withScenes } from '../web/app/imports/api/common/presentation-lift.mjs'
import { keepNotes, notesForSteps, stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { saveScenes } from '../web/app/server/methods/presentationScenes.mjs'
import { table } from './lib/scene-table.mjs'
import { readFileSync } from 'node:fs'

const step = (nodeIds, lift, more = {}) => ({ nodeIds, narrative: nodeIds.join(), duration: 3000, layout: 'group', ...more, ...(lift && { lift }) })
const row = () => {
  const steps = [step([], null, { layout: 'title' }), step(['a']), step(['b'], {}), step(['c'], { turn: 10, light: { warmth: 0.2 } }), step(['d'], { off: true }), step([], null, { layout: 'finale' })]
  return {
    _id: 'p', viewpoints: structuredClone(steps), deck: { version: 5, steps: structuredClone(steps) },
    direction: { title: 'T', steps: structuredClone(steps.slice(1, 5)) }, speakerNotes: keepNotes(steps, ['hello', 'one', 'two', 'three', 'four', 'bye']),
  }
}
const at = (steps, index) => ({ step: index, notes: stepKey(steps[index]) })
const store = (kept) => { const one = table(kept); return { one, save: (change) => saveScenes({ find: one.find, update: one.update.bind(one) }, change) } }
const lifts = (kept, index) => [kept.viewpoints[index].lift, kept.deck.steps[index].lift, kept.direction.steps[index - 1].lift]

test('one change is written in all three forms, only its own fields, and marks the scene as set', async () => {
  const { one, save } = store(row())
  const before = structuredClone(one.row)
  assert.deepEqual(await save({ scenes: [{ ...at(one.row.viewpoints, 3), set: { turn: 370, light: { high: 30 }, space: { name: 'stars' } }, unset: ['near'] }] }), { problem: null, row: before })
  const want = { turn: 10, light: { warmth: 0.2, high: 30 }, space: { name: 'stars' }, set: true }
  for (const lift of lifts(one.row, 3)) assert.deepEqual(lift, want)
  const rest = (r) => JSON.stringify(r, (key, value) => (key === 'lift' ? undefined : value))
  assert.equal(rest(one.row), rest(before))
  for (const index of [1, 2, 4]) assert.deepEqual(lifts(one.row, index), lifts(before, index))
  // the page makes the same of it
  assert.deepEqual(withScenes(before, [{ ...at(before.viewpoints, 3), set: { turn: 370, light: { high: 30 }, space: { name: 'stars' } }, unset: ['near'] }]).viewpoints, one.row.viewpoints)
})

test('two windows: other steps, and other fields of one step, are all kept', async () => {
  const { one, save } = store(row())
  const seen = structuredClone(one.row.viewpoints) // what both windows show
  // both read the row before either writes, as two requests at the same moment do
  let wait; const both = new Promise((go) => { wait = go }); let reads = 0
  const find = async () => { const now = structuredClone(one.row); if ((reads += 1) === 2) wait(); await both; return now }
  const window = (scenes) => saveScenes({ find, update: one.update.bind(one) }, { scenes })
  const answers = await Promise.all([
    window([{ ...at(seen, 3), set: { turn: -40 } }]),
    window([{ ...at(seen, 2), set: { light: { from: 180 } } }]),
  ])
  await save({ scenes: [{ ...at(seen, 3), set: { light: { strength: 1.5 } } }] })
  assert.deepEqual(answers.map((a) => a.problem), [null, null])
  for (const lift of lifts(one.row, 3)) assert.deepEqual(lift, { turn: -40, light: { warmth: 0.2, strength: 1.5 }, set: true })
  for (const lift of lifts(one.row, 2)) assert.deepEqual(lift, { light: { from: 180 }, set: true })
})

test('a deck planned again in the meantime is left alone', async () => {
  const { one, save } = store(row())
  const seen = structuredClone(one.row.viewpoints)
  one.row.viewpoints.splice(2, 1); one.row.deck.steps.splice(2, 1); one.row.direction.steps.splice(1, 1)
  const before = structuredClone(one.row)
  assert.equal((await save({ scenes: [{ ...at(seen, 3), set: { turn: 5 } }] })).problem, 'presentation_changed')
  // and when it is planned between reading and writing
  const stale = row()
  assert.equal((await saveScenes({ find: async () => structuredClone(stale), update: one.update.bind(one) }, { scenes: [{ ...at(seen, 3), set: { turn: 5 } }] })).problem, 'presentation_changed')
  assert.deepEqual(one.row, before)
})

test('hostile changes write nothing they should not', () => {
  const kept = row()
  const { set, unset } = sceneWrites(kept, [{ ...at(kept.viewpoints, 3), set: JSON.parse('{"__proto__":{"off":true},"turn":"9","space":{"url":"https://example.com"},"nodeIds":["x"]}'), unset: ['nodeIds', 'light.warmth.x', '$where', '../title', 7, 'light.warmth'] }])
  assert.deepEqual(set, { 'viewpoints.3.lift.set': true, 'deck.steps.3.lift.set': true, 'direction.steps.2.lift.set': true })
  assert.deepEqual(unset, ['viewpoints.3.lift.light.warmth', 'deck.steps.3.lift.light.warmth', 'direction.steps.2.lift.light.warmth'])
})

test('undo puts every field back, and writes nothing over what somebody changed since', async () => {
  for (const [index, change] of [
    [3, { set: { turn: -40, near: 1.5, light: { warmth: 0.9, from: 20 } } }], [3, { unset: ['light', 'turn'] }], [3, { set: { light: { from: 20 } }, unset: ['light'] }],
    [2, { set: { space: { color: '#000000' } } }], [1, { set: { turn: 4 } }], [1, { lift: {} }], [4, { unset: ['off'] }], [2, { lift: null }], [3, { set: { off: true } }],
  ]) {
    const { one, save } = store(row())
    const before = structuredClone(one.row)
    const lift = one.row.viewpoints[index].lift
    const scene = { ...at(one.row.viewpoints, index), ...change }
    const back = undoOf(lift, scene)
    await save({ scenes: [scene] })
    assert.notDeepEqual(one.row, before, JSON.stringify(change))
    assert.deepEqual(one.row.viewpoints[index].lift ?? null, patchedLift(lift, scene))
    assert.equal((await save({ scenes: [back] })).problem, null)
    assert.deepEqual(JSON.parse(JSON.stringify(one.row, (key, v) => (key === 'light' && !Object.keys(v).length ? undefined : v))), before, `undone: ${JSON.stringify(change)}`)
  }
  const { one, save } = store(row())
  const scene = { ...at(one.row.viewpoints, 3), set: { turn: -40 } }
  const back = undoOf(one.row.viewpoints[3].lift, scene)
  await save({ scenes: [scene] })
  await save({ scenes: [{ ...scene, set: { light: { high: 40 } } }] })
  assert.equal((await save({ scenes: [back] })).problem, null, 'another field was changed since: this one goes back')
  assert.deepEqual(one.row.viewpoints[3].lift.light, { warmth: 0.2, high: 40 })
  await save({ scenes: [scene] })
  await save({ scenes: [{ ...scene, set: { turn: 77 } }] })
  const now = structuredClone(one.row)
  assert.equal((await save({ scenes: [back] })).problem, 'scene_changed')
  assert.deepEqual(one.row, now)
})

test('another scene after a step: the same step once more in every form, with the speaker notes where they were', async () => {
  const { one, save } = store(row())
  await save({ scenes: [{ ...at(one.row.viewpoints, 3), set: { glide: { cut: true } } }] })
  const before = structuredClone(one.row)
  assert.equal((await save({ addScene: at(one.row.viewpoints, 3) })).problem, null)
  assert.equal(one.row.viewpoints.length, 7)
  assert.equal(one.row.deck.steps.length, 7)
  assert.deepEqual(one.row.direction.steps.map((s) => s.nodeIds.join()), ['a', 'b', 'c', 'c', 'd'])
  assert.deepEqual(one.row.viewpoints[4].lift, { turn: 10, light: { warmth: 0.2 }, set: true }, 'the scene goes along; how the talk gets there does not')
  assert.deepEqual(notesForSteps(one.row.viewpoints, one.row.speakerNotes), ['hello', 'one', 'two', 'three', '', 'four', 'bye'])
  // the second one is a step of its own
  await save({ scenes: [{ ...at(one.row.viewpoints, 4), set: { turn: 90 } }] })
  assert.deepEqual([3, 4].map((k) => lifts(one.row, k).map((lift) => lift.turn)), [[10, 10, 10], [90, 90, 90]])
  assert.equal((await save({ addScene: { ...at(one.row.viewpoints, 4), gone: true } })).problem, null)
  assert.deepEqual(one.row, before, 'and undone')
  assert.equal((await save({ addScene: at(one.row.viewpoints, 0) })).problem, 'no_room', 'not after a title')
  assert.equal((await save({ addScene: { ...at(one.row.viewpoints, 3), gone: true } })).problem, 'no_room', 'only a second scene is taken away')
  assert.equal(mayAddScene(Array.from({ length: 40 }, (_, k) => step([`${k}`])), 5), false)
  assert.equal(withSceneAfter({ viewpoints: [step(['a'])] }, 0).viewpoints.length, 2, 'a plan without a deck')
})

test('a scene is added while another window sets one: neither is lost', async () => {
  const { one } = store(row())
  let first = true
  const find = async () => {
    const now = structuredClone(one.row)
    if (first) { first = false; await saveScenes({ find: one.find, update: one.update.bind(one) }, { scenes: [{ ...at(now.viewpoints, 2), set: { turn: 33 } }] }) }
    return now
  }
  assert.equal((await saveScenes({ find, update: one.update.bind(one) }, { addScene: at(one.row.viewpoints, 3) })).problem, null)
  assert.equal(one.row.viewpoints.length, 7)
  assert.equal(one.row.viewpoints[2].lift.turn, 33)
})

test('planned again: scenes set by hand stay on the steps with the same notes, automatic ones may change', () => {
  const before = [step(['a'], { turn: 40, set: true }), step(['b'], { turn: 12 }), step(['c', 'd'], { off: true, set: true }), step(['gone'], { set: true })]
  const after = [step(['x']), step(['d', 'c'], { move: 'follow' }), step(['b'], { move: 'rise' }), step(['a'])]
  const now = withLifts({ viewpoints: after }, keptScenes(before, after)).viewpoints
  assert.deepEqual(now.map((s) => s.lift), [undefined, { off: true, set: true }, { move: 'rise' }, { turn: 40, set: true }])
  // the server's plan reads the deck before it and does this last
  const source = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  assert.match(source, /\bviewpoints: 1, 'deck\.steps\.nodeIds': 1, 'deck\.steps\.lift': 1/)
  assert.ok(source.indexOf('keptScenes(latestDeck') > source.indexOf('plannedLifts({'))
})

test('made without the agent, and put in 3D by a person or an agent: in 3D the next time it is presented', () => {
  // neither the 3D button nor presentations.setLift marks a scene as set by hand
  const before = [step(['a', 'b', 'c']), step(['a'], { move: 'follow' }), step(['b'], { off: true }), step(['gone'], {}), step(['a', 'b', 'c'])]
  const viewpoints = [step(['a', 'b', 'c']), step(['a']), step(['c']), step(['b']), step(['a', 'b', 'c'])]
  assert.deepEqual(keptScenes(before, viewpoints), [], 'of a deck the agent planned, these may change')
  const look = { style: { id: 'calm' }, direction: { title: 'T', steps: [{ layout: 'group', nodeIds: ['a'] }, { layout: 'group', nodeIds: ['b'] }] } }
  const now = keepIn3D({ viewpoints, look }, before)
  assert.deepEqual(now.viewpoints.map((s) => s.lift), [undefined, { move: 'follow' }, undefined, { off: true }, undefined])
  assert.deepEqual(now.look.direction.steps.map((s) => s.lift), [{ move: 'follow' }, { off: true }])
  assert.equal(now.look.style, look.style)
  // nothing kept, nothing to play it with, or nothing before: the very same talk, so nothing is drawn again
  for (const [played, was] of [[{ viewpoints, look }, [step(['a'])]], [{ viewpoints, look: null }, before], [{ viewpoints, look }, undefined]]) assert.equal(keepIn3D(played, was).viewpoints, viewpoints)
  // both places that make the sequence anew ask for it: the server where it replaces the kept deck, the player where it plays its own
  const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
  assert.match(read('server/methods/presentations.js'), /keptScenes\(latestDeck[^\n]*all: latestDeck\?\.automatic === true/)
  assert.equal(read('imports/ui/components/PresentSlate.jsx').match(/\bin3D\(\{/g)?.length, 3)
})

test('two steps on the same notes: what was set on the second stays on the second', () => {
  const ALL = ['a', 'b', 'c'], lifts = (before, after, how) => keptScenes(before, after, how).map(({ step: at, lift }) => [at, lift])
  // the talk of a slate nobody planned: the whole slate flat, then in 3D, its parts, and the whole slate again
  const sequence = () => [step(ALL), step(ALL), step(['a']), step(ALL)]
  const before = sequence(); before[1].lift = {}
  assert.deepEqual(lifts(before, sequence(), { all: true }), [[1, {}]], 'the talk still opens flat')
  const byHand = sequence(); byHand[3].lift = { turn: 40, set: true }
  assert.deepEqual(lifts(byHand, sequence()), [[3, { turn: 40, set: true }]])
  // fewer of them now: the last one that is left
  assert.deepEqual(lifts(byHand, [step(ALL), step(['b']), step(ALL)]), [[2, { turn: 40, set: true }]])
})

test('a page that publishes, or saves its words, takes no 3D off a step it has not heard was put in 3D, and puts none back', () => {
  const kept = { viewpoints: [step(['a']), step(['b'], { turn: 40, set: true }), step(['c'])] }
  // from before 3D, or not told yet: no 3D on b, and 3D on a that somebody took off since
  const sent = [step(['a'], { move: 'follow' }), { ...step(['b']), narrative: 'New words' }, step(['c']), step(['d'], { move: 'layers' })]
  const held = heldSteps(kept, sent)
  assert.deepEqual(held.map((s) => s.lift), [undefined, { turn: 40, set: true }, undefined, { move: 'layers' }])
  assert.equal(held[1].narrative, 'New words')
  assert.deepEqual(heldDirection(held.slice(0, 3), { style: 'calm', steps: [step(['a'], { move: 'follow' }), step(['b']), step(['c'])] }).steps.map((s) => s.lift), [undefined, { turn: 40, set: true }, undefined])
  assert.equal(heldDirection(held, null), null)
  // the whole slate twice, flat to open with and in 3D right after: the second stays the second
  const twice = { viewpoints: [step(['a', 'b']), step(['b', 'a'], { move: 'layers' }), step(['c'])] }
  assert.deepEqual(heldSteps(twice, twice.viewpoints.map(({ lift: _l, ...one }) => one)).map((s) => s.lift), [undefined, { move: 'layers' }, undefined])
  // one of the two taken off by the page: what it sent of the other counts; the rest is held as ever
  assert.deepEqual(heldSteps(twice, [step(['b', 'a'], { move: 'layers' }), step(['c'], { move: 'rise' })], { nodeIds: ['a', 'b'] }).map((s) => s.lift), [{ move: 'layers' }, undefined])
  // a talk with no 3D anywhere is kept as it was sent
  assert.deepEqual(heldSteps({ viewpoints: [step(['a']), step(['b'])] }, sent.slice(1, 3)), sent.slice(1, 3))
  const source = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  assert.match(source, /const steps = Array\.isArray\(viewpoints\) \? heldSteps\(latest, viewpoints\)/)
  assert.ok(source.indexOf('const latest = await') > source.indexOf('plainDeckDrawingInTurns(svg)'), 'read again once the slow part is over')
  assert.match(source, /heldSteps\(existingPresentation, viewpoints, deletedViewpoint\)/)
})
