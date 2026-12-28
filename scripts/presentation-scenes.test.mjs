// Scenes set by hand on a presentation's steps (presentation-lift.mjs, presentationScenes.mjs): one change is written field
// by field in every form a saved deck has, so two windows, or a person and their agent, never undo each other; an undo
// writes nothing over somebody else's change; another scene after a step; and what planning the talk again leaves alone.
import test from 'node:test'
import assert from 'node:assert/strict'
import { heldDirection, heldSteps, keepIn3D, keptScenes, keyed, mayAddScene, patchedLift, sceneWrites, undoOf, withLifts, withSceneAfter, withScenes } from '../web/app/imports/api/common/presentation-lift.mjs'
import { keepNotes, notesForSteps, stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { changeSteps } from '../web/app/imports/api/common/step-changes.mjs'
import { saveScenes } from '../web/app/server/methods/presentationScenes.mjs'
import { unsafeKeyPath } from '../web/app/server/common/document-keys.mjs'
import { applyLift, applyLiftHere } from '../web/app/imports/ui/components/presentations/liftApply.mjs'
import { changedRow, saveLine, undoEntry } from '../web/app/imports/ui/components/presentations/sceneUndo.mjs'
import { LIFT_MS, LIFT_REST_MS, liftTime } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { FIXTURES } from './lift-fixtures.mjs'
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
// what step 3 comes with is kept beside the first change by hand, for Back to automatic
const CAME = { turn: 10, light: { warmth: 0.2 } }
const at = (steps, index) => ({ step: index, notes: stepKey(steps[index]) })
const store = (kept) => { const one = table(kept); return { one, save: (change) => saveScenes({ find: one.find, update: one.update.bind(one) }, change) } }
const lifts = (kept, index) => [kept.viewpoints[index].lift, kept.deck.steps[index].lift, kept.direction.steps[index - 1].lift]

test('one change is written in all three forms, only its own fields, and marks the scene as set', async () => {
  const { one, save } = store(row())
  const before = structuredClone(one.row)
  const { back, ...done } = await save({ scenes: [{ ...at(one.row.viewpoints, 3), set: { turn: 370, light: { high: 30 }, space: { name: 'stars' } }, unset: ['near'] }] })
  assert.deepEqual(done, { problem: null, row: before })
  assert.deepEqual(back.map(({ step }) => step), [3], 'and what takes it back')
  const want = { turn: 10, light: { warmth: 0.2, high: 30 }, space: { name: 'stars' }, set: true, auto: CAME }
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
  for (const lift of lifts(one.row, 3)) assert.deepEqual(lift, { turn: -40, light: { warmth: 0.2, strength: 1.5 }, set: true, auto: CAME })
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
  assert.deepEqual(set, Object.fromEntries(['viewpoints.3', 'deck.steps.3', 'direction.steps.2'].flatMap((path) => [[`${path}.lift.set`, true], [`${path}.lift.auto`, CAME]])))
  assert.deepEqual(unset, ['viewpoints.3.lift.light', 'deck.steps.3.lift.light', 'direction.steps.2.lift.light'], 'its only part takes the light with it')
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

test('two people on one step: what one takes back leaves the other\'s scene marked as set by hand', async () => {
  const { one, save } = store(row())
  const lift = () => one.row.viewpoints[2].lift, step = at(one.row.viewpoints, 2), before = structuredClone(one.row)
  const turned = { ...step, set: { turn: 70 } }, back = undoOf(lift(), turned)
  assert.equal(lift().set, undefined)
  await save({ scenes: [turned] })
  await save({ scenes: [{ ...step, set: { light: { from: 315 } } }] })
  assert.equal((await save({ scenes: [back] })).problem, null)
  assert.deepEqual([lift().turn, lift().light, lift().set], [undefined, { from: 315 }, true], 'a talk planned again keeps the light somebody set')
  const alone = store(row())
  await alone.save({ scenes: [turned] })
  await alone.save({ scenes: [back] })
  assert.deepEqual(alone.one.row, before, 'with nobody else there the step is automatic again')
  // a flat step one of them raised, and the other put stars behind: it does not go flat under them
  const flat = at(one.row.viewpoints, 1), raised = { ...flat, set: { move: 'rise' } }, down = undoOf(undefined, raised)
  await save({ scenes: [raised] })
  await save({ scenes: [{ ...flat, set: { space: { name: 'stars' } } }] })
  assert.equal((await save({ scenes: [down] })).problem, 'scene_changed')
  assert.deepEqual(one.row.viewpoints[1].lift.space, { name: 'stars' })
  assert.equal((await save({ scenes: [{ ...down, only: 'same' }] })).problem, 'scene_changed')
  await alone.save({ scenes: [raised] })
  assert.equal((await alone.save({ scenes: [down] })).problem, null)
  assert.deepEqual(alone.one.row, before)
})

test('an undo has no field name the server refuses, whatever it takes back', () => {
  const lift = { turn: 10, light: { warmth: 0.2 }, space: { gradient: { type: 'linear', colors: ['#000000', '#ffffff'], angle: 90 } } }
  for (const change of [{ set: { light: { from: 20 } } }, { set: { light: { from: 20, high: 40, strength: 1.4, warmth: -1 } } }, { unset: ['light'] }, { unset: ['light.warmth'] }, { set: { space: { name: 'stars' }, glide: { ms: 900 } } }, { lift: null }, { lift: {}, only: 'flat' }]) {
    const back = undoOf(lift, { step: 0, notes: 'a', ...change })
    assert.equal(unsafeKeyPath({ scenes: [back] }), null, JSON.stringify(back))
  }
  assert.deepEqual(undoOf(lift, { step: 0, notes: 'a', set: { light: { from: 20 } } }).was, { light: { from: 20 }, set: true }, 'what has to be there still, nested as a lift is')
})

test('a request the server will never take is said, and what was made after it is saved', async () => {
  for (const code of ['invalid-argument', 'presentation-deck', 'something-new', 400, 413]) {
    const sent = [], told = []
    const line = saveLine(async (change) => { sent.push(change); if (change === 1) throw Object.assign(new Error('no'), { error: code }) }, (state) => told.push(state))
    void line.save(1); await line.save(2)
    assert.deepEqual(sent, [1, 2], String(code))
    assert.equal(told.at(-1).failed, 0); assert.ok(told.some(({ error }) => error?.error === code))
  }
  // a line that broke, a server that fell over, or one that says wait: kept, and sent in order later
  for (const code of [undefined, 500, 429, 401, 'too-many-requests', 'invocation-failed']) {
    const sent = []; let broken = true
    const line = saveLine(async (change) => { sent.push(change); if (broken) throw Object.assign(new Error('no'), { error: code }) })
    void line.save(1); await line.save(2)
    assert.deepEqual(sent, [1], String(code))
    broken = false; await line.again()
    assert.deepEqual(sent, [1, 1, 2])
  }
})

// A page that is behind: what it shows is a deck from before somebody else set scenes.
const flat = (one) => ({ ...one, deck: { ...one.deck, steps: one.deck.steps.map(({ lift: _lift, ...step }) => step) } })
const talk = flat(FIXTURES.system())
const behind = async (elsewhere, ask, { here = null, mine = [] } = {}) => {
  const page = { viewpoints: structuredClone(talk.deck.steps) }
  const { one, save } = store(structuredClone(page))
  for (const scenes of [mine, elsewhere]) if (scenes.length) assert.equal((await save({ scenes: keyed(one.row, scenes) })).problem, null)
  const shown = mine.length ? { viewpoints: withScenes(page, keyed(page, mine)).viewpoints } : page
  const before = structuredClone(one.row)
  const done = applyLiftHere({ ask, here, ...talk, deck: { ...talk.deck, steps: shown.viewpoints } })
  const scenes = keyed(shown, done.scenes), back = undoEntry(shown, scenes)
  assert.equal(unsafeKeyPath({ scenes }), null)
  assert.equal((await save({ scenes })).problem, null)
  const after = structuredClone(one.row)
  const undone = back && await save(back)
  return { before: before.viewpoints.map((s) => s.lift), after: after.viewpoints.map((s) => s.lift), undone: undone && one.row.viewpoints.map((s) => s.lift), problem: undone?.problem, page: changedRow(shown, { scenes }).viewpoints.map((s) => s.lift), planned: done.steps }
}
const SET = { turn: 40, light: { from: 20 }, space: { name: 'stars' } }

test('from a page that is behind: calm, off and another look write their own field, and nobody\'s scene goes', async () => {
  const mine = [{ step: 1, lift: { move: 'follow' } }, { step: 2, lift: {} }], theirs = [{ step: 1, set: SET }]
  for (const [ask, field] of [[{ want: 'calm' }, { calm: true }], [{ want: 'off' }, { off: true }], [{ want: 'look', look: 'night' }, { look: 'night' }]]) {
    const { before, after, undone, problem } = await behind(theirs, ask, { mine })
    assert.deepEqual(after[1], { ...before[1], ...field }, JSON.stringify(ask)); assert.deepEqual(after[2], field)
    assert.equal(problem, null); assert.deepEqual(undone, before, 'and Undo takes back that field alone')
  }
  // on again, and moving again
  const off = [{ step: 1, lift: { move: 'follow', off: true, calm: true } }, { step: 2, lift: { off: true } }]
  assert.deepEqual((await behind(theirs, { want: 'on' }, { mine: off })).after[1], { move: 'follow', calm: true, ...SET, set: true })
  assert.deepEqual((await behind([], { want: 'calm', on: false }, { mine: [{ step: 1, lift: { calm: true, turn: 4 } }] })).after[1], { turn: 4 })
  // a step made flat elsewhere stays flat
  assert.equal((await behind([{ step: 2, lift: null }], { want: 'calm' }, { mine })).after[2], undefined)
})

test('3D asked for the whole talk on a page that is behind plans only steps that have no scene yet', async () => {
  for (const [ask, here] of [[{ want: 'on' }, null], [{ want: 'on', whole: true }, 1], [{ want: 'on', whole: true }, 2], [{ want: 'look', look: 'dusk' }, null], [{ want: 'scene', set: { space: { name: 'paper' } } }, null]]) {
    const { before, after, undone, problem, page, planned } = await behind([{ step: 1, set: SET }, { step: 2, set: { off: true, turn: -20 } }], ask, { here })
    assert.ok(planned.includes(1) && planned.includes(2), 'the page chose both')
    const more = ask.look ? { look: 'dusk' } : ask.set ?? {}
    assert.deepEqual(after[1], { ...before[1], ...more }, `${JSON.stringify(ask)} here ${here}`)
    assert.deepEqual(after[2], { turn: -20, set: true, ...more }, 'one turned off elsewhere is on again, as it was')
    assert.ok(page[1] && !page[1].turn)
    // nothing of it is the page's own to take back there
    assert.equal(problem, 'scene_changed'); assert.deepEqual(undone, after)
  }
  const { after, undone, problem } = await behind([{ step: 1, set: SET }], { want: 'on' })
  assert.ok(after[2]); assert.equal(problem, null); assert.equal(undone[2], undefined, 'its own steps go back'); assert.deepEqual(undone[1], after[1])
})

test('a step planned while another window sets a scene on it keeps that scene', async () => {
  const { one, save } = store(row())
  const seen = structuredClone(one.row)
  let first = true
  const find = async () => { const now = structuredClone(one.row); if (first) { first = false; await save({ scenes: [{ ...at(seen.viewpoints, 1), set: { turn: 33 } }] }) } return now }
  assert.equal((await saveScenes({ find, update: one.update.bind(one) }, { scenes: [{ ...at(seen.viewpoints, 1), lift: { move: 'rise' }, only: 'flat' }] })).problem, null)
  for (const lift of lifts(one.row, 1)) assert.deepEqual(lift, { turn: 33, set: true })
})

test('a talk that plays by itself waits for a step as long as its own glide takes', () => {
  assert.equal(liftTime(null), 0, 'a flat step')
  assert.equal(liftTime({}), LIFT_REST_MS + LIFT_MS)
  assert.equal(liftTime({ glide: { ms: 6000 } }), LIFT_REST_MS + 6000)
  assert.equal(liftTime({ glide: { cut: true } }), LIFT_REST_MS)
  for (const time of [liftTime({ calm: true, glide: { ms: 6000 } }), liftTime({ glide: { ms: 6000 } }, { reduced: true })]) assert.ok(time > LIFT_REST_MS && time < 700, 'only a fade')
  const source = readFileSync(new URL('../web/app/imports/ui/components/presentations/BasePresent.jsx', import.meta.url), 'utf8')
  assert.match(source, /const rises = isLive && liveRef\.current\?\.canLift\?\.\(\) \? liftedStep\(.*\) : null\n.*\.duration \+ liftTime\(rises,/, 'the lift itself, not whether there can be one')
})

test('another scene after a step: the same step once more in every form, with the speaker notes where they were', async () => {
  const { one, save } = store(row())
  await save({ scenes: [{ ...at(one.row.viewpoints, 3), set: { glide: { cut: true } } }] })
  const before = structuredClone(one.row)
  assert.equal((await save({ addScene: at(one.row.viewpoints, 3) })).problem, null)
  assert.equal(one.row.viewpoints.length, 7)
  assert.equal(one.row.deck.steps.length, 7)
  assert.deepEqual(one.row.direction.steps.map((s) => s.nodeIds.join()), ['a', 'b', 'c', 'c', 'd'])
  assert.deepEqual(one.row.viewpoints[4].lift, { turn: 10, light: { warmth: 0.2 }, set: true, auto: CAME }, 'the scene goes along; how the talk gets there does not')
  assert.deepEqual(notesForSteps(one.row.viewpoints, one.row.speakerNotes), ['hello', 'one', 'two', 'three', '', 'four', 'bye'])
  // the second one is a step of its own
  const { back } = await save({ scenes: [{ ...at(one.row.viewpoints, 4), set: { turn: 90 } }] })
  assert.deepEqual([3, 4].map((k) => lifts(one.row, k).map((lift) => lift.turn)), [[10, 10, 10], [90, 90, 90]])
  assert.equal((await save({ addScene: { ...at(one.row.viewpoints, 4), gone: true } })).problem, 'step_worked_on', 'what is on it now goes with nobody else\'s undo')
  await save({ scenes: back })
  assert.equal((await save({ addScene: { ...at(one.row.viewpoints, 4), gone: true } })).problem, null)
  assert.deepEqual(one.row, before, 'and undone')
  assert.equal((await save({ addScene: at(one.row.viewpoints, 0) })).problem, 'no_room', 'not after a title')
  assert.equal((await save({ addScene: { ...at(one.row.viewpoints, 3), gone: true } })).problem, 'no_room', 'only a second scene is taken away')
  // the closing look at the whole slate has notes: one more scene of it may come, and it ends once; an ending of words alone has none
  const whole = { layout: 'finale', nodeIds: ['a', 'b'], sid: 'end', narrative: 'All of it', lit: 'all' }, more = withSceneAfter({ viewpoints: [step(['a']), whole], deck: { steps: [step(['a']), whole] } }, 1, { sid: 'more' })
  for (const list of [more.viewpoints, more.deck.steps]) assert.deepEqual(list.map(({ layout, sid }) => [layout, sid]).slice(1), [['finale', 'end'], ['overview', 'more']])
  assert.equal(withSceneAfter({ viewpoints: more.viewpoints }, 2, { gone: true }).viewpoints.length, 2, 'and it goes again')
  assert.deepEqual([[whole], [{ layout: 'finale', nodeIds: [] }], [{ layout: 'title', nodeIds: ['a'] }]].map((steps) => mayAddScene(steps, 0)), [true, false, false])
  assert.equal(mayAddScene(Array.from({ length: 40 }, (_, k) => step([`${k}`])), 5), false)
  assert.equal(withSceneAfter({ viewpoints: [step(['a'])] }, 0).viewpoints.length, 2, 'a plan without a deck')
})

test('a scene added after one that was moved out of the middle starts in the middle, at the same angle, and its undo is one press', async () => {
  const { one, save } = store(row())
  await save({ scenes: [{ ...at(one.row.viewpoints, 3), set: { x: 0.4, y: -0.3, near: 1.5 } }] })
  const before = structuredClone(one.row)
  assert.equal((await save({ addScene: at(one.row.viewpoints, 3) })).problem, null)
  const [from, added] = [3, 4].map((k) => one.row.viewpoints[k].lift)
  assert.deepEqual([from.x, from.y, added.x, added.y, added.near, added.turn], [0.4, -0.3, undefined, undefined, 1.5, from.turn])
  assert.equal((await save({ addScene: { ...at(one.row.viewpoints, 4), gone: true } })).problem, null, 'nobody has worked on it')
  assert.deepEqual(one.row, before)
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
  // (that the server's plan does this: scenes-joined.test.mjs)
})

test('a page that publishes, or saves its words, puts back no lift it has not heard was changed, and loses no scene added elsewhere', () => {
  const row = { viewpoints: [step(['a']), step(['b'], { turn: 40, set: true }), step(['c'])], direction: { steps: [step(['a']), step(['b'], { turn: 40, set: true }), step(['c'])] } }
  const sent = [step(['a'], { move: 'follow' }), { ...step(['b']), narrative: 'New words' }, step(['c']), step(['d'], { move: 'layers' })]
  const held = heldSteps(row, sent)
  assert.deepEqual(held.map((s) => s.lift), [undefined, { turn: 40, set: true }, undefined, { move: 'layers' }])
  assert.equal(held[1].narrative, 'New words')
  assert.deepEqual(heldDirection(held.slice(0, 3), { style: 'calm', steps: [step(['a'], { move: 'follow' }), step(['b']), step(['c'])] }).steps.map((s) => s.lift), [undefined, { turn: 40, set: true }, undefined])
  assert.equal(heldDirection(held, null), null)
  // one more scene of the step was added elsewhere
  const more = { ...row, viewpoints: [row.viewpoints[0], row.viewpoints[1], step(['b'], { turn: -40, set: true }), row.viewpoints[2]] }
  assert.deepEqual(heldSteps(more, sent.slice(0, 3)), more.viewpoints.map((one, k) => (k === 1 ? { ...one, narrative: 'New words' } : one)), 'the scene is there, and so are the words of the page')
  // both scenes known to the page: each keeps its own
  assert.deepEqual(heldSteps(more, more.viewpoints.map(({ lift: _l, ...one }) => one)).map((s) => s.lift?.turn), [undefined, 40, -40, undefined])
  // (that the server does so, also for a scene set while a publish is on its way: scenes-joined.test.mjs)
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
  // the player asks for it where it plays its own (the server, where it replaces the kept deck: scenes-joined.test.mjs)
  const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
  assert.equal(read('imports/ui/components/PresentSlate.jsx').match(/\bin3D\(\{/g)?.length, 2)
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
  // (that the server does so, also for a scene set while a publish is on its way: scenes-joined.test.mjs)
})

test('Undo of a light leaves no empty light on the step, and takes none that somebody set since', async () => {
  const { one, save } = store(row())
  const before = structuredClone(one.row)
  const light = (index) => lifts(one.row, index).map((lift) => lift.light)
  // a step with a scene and no light, lit by hand, and taken back
  one.row.viewpoints[3].lift = { turn: 10 }; one.row.deck.steps[3].lift = { turn: 10 }; one.row.direction.steps[2].lift = { turn: 10 }
  const { back } = await save({ scenes: [{ ...at(before.viewpoints, 3), set: { light: { from: 90, strength: 0.5 } } }] })
  assert.deepEqual(light(3), [{ from: 90, strength: 0.5 }, { from: 90, strength: 0.5 }, { from: 90, strength: 0.5 }])
  const taken = await save({ scenes: back })
  assert.equal(taken.problem, null)
  for (const lift of lifts(one.row, 3)) assert.equal('light' in lift, false, JSON.stringify(lift))
  // one part of two: the other stays, and is written field by field as ever
  const two = { viewpoints: [step(['c'], { light: { from: 20, warmth: 0.2 } })] }
  assert.deepEqual(sceneWrites(two, [{ ...at(two.viewpoints, 0), unset: ['light.from'] }]).unset, ['viewpoints.0.lift.light.from'])
  assert.equal('viewpoints.0.lift.light' in sceneWrites(two, [{ ...at(two.viewpoints, 0), unset: ['light.from'] }]).where, false)
  // another part set between the reading and the writing: that one stays
  const lit = table({ ...row(), viewpoints: [step(['c'], { light: { from: 20 } })], deck: undefined, direction: undefined })
  let first = true
  const find = async () => { const now = structuredClone(await lit.find()); if (first) { first = false; lit.row.viewpoints[0].lift.light.warmth = 0.7 } return now }
  assert.equal((await saveScenes({ find, update: lit.update.bind(lit) }, { scenes: [{ ...at(lit.row.viewpoints, 0), unset: ['light.from'] }] })).problem, null)
  assert.deepEqual(lit.row.viewpoints[0].lift.light, { warmth: 0.7 })
})

test('a step deleted from a page that is behind makes no other step lose its scene', () => {
  const words = (nodeIds, narrative, lift) => ({ ...step(nodeIds, lift), narrative })
  const FAR = { turn: 40, set: true }, NEAR = { near: 2, set: true }
  // set elsewhere since the page read its steps: a scene on the second and on the last
  const kept = { viewpoints: [words(['a', 'b'], 'All'), words(['a', 'b'], 'All', FAR), words(['c'], 'C', NEAR)] }
  const page = kept.viewpoints.map(({ lift: _l, ...one }) => one)
  const without = (list, at) => list.filter((_one, k) => k !== at)
  const after = (row_, list, at, place = { at }) => heldSteps(row_, without(list, at), { ...list[at], ...place }).map(({ narrative, lift }) => [narrative, lift])
  assert.deepEqual(after(kept, page, 0), [['All', FAR], ['C', NEAR]])
  assert.deepEqual(after(kept, page, 1), [['All', undefined], ['C', NEAR]], 'only the step that went takes its scene along')
  assert.deepEqual(after(kept, page, 2), [['All', undefined], ['All', FAR]])
  // a page of an earlier release does not say which of the two: the scene stays
  for (const at of [0, 1]) assert.deepEqual(after(kept, page, at, {}), [['All', FAR], ['C', NEAR]])
  // but where the page knew the scene, it is told by that
  assert.deepEqual(after(kept, kept.viewpoints, 1, {}), [['All', undefined], ['C', NEAR]])
  assert.deepEqual(after(kept, kept.viewpoints, 0, {}), [['All', FAR], ['C', NEAR]])
  // one more scene of the last step, made elsewhere, stays when another step goes, and goes with its own
  const more = { viewpoints: [...kept.viewpoints, words(['c'], 'C', { turn: 180, set: true })] }
  assert.deepEqual(after(more, page, 1), [['All', undefined], ['C', NEAR], ['C', { turn: 180, set: true }]])
  assert.deepEqual(after({ viewpoints: more.viewpoints.with(3, words(['c'], 'C', NEAR)) }, page, 2), [['All', undefined], ['All', FAR]])
  // (but one somebody has turned since stays: it is somebody's work, and the page is told: scenes-kept.test.mjs)
  assert.deepEqual(after(more, page, 2), [['All', undefined], ['All', FAR], ['C', { turn: 180, set: true }]])
  // the last step of all, and a talk with no 3D: as sent
  assert.deepEqual(heldSteps({ viewpoints: [page[2]] }, [], { ...page[2], at: 0 }), [])
  assert.deepEqual(heldSteps({ viewpoints: page }, without(page, 1), { ...page[1], at: 1 }), without(page, 1))
  // (a page of an earlier release deletes so; one of now names the step, and the server takes it out of its own: step-changes.mjs)
  for (const [at, left] of [[0, [['All', FAR], ['C', NEAR]]], [1, [['All', undefined], ['C', NEAR]]], [2, [['All', undefined], ['All', FAR]]]]) assert.deepEqual(changeSteps(kept, { take: { id: 'g', steps: [{ step: at, notes: stepKey(page[at]) }] } }).set.viewpoints.map(({ narrative, lift }) => [narrative, lift]), left)
})
