// A talk with scenes set by hand wears a style, another one, and takes it off again: every scene stays on the step it was
// set on. A style puts a title, an opening shot, closer looks and an ending around the talk, all of them over notes the
// talk's own steps show, so a step is told by what it is, its words and its place, never by its notes alone.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cameFrom, heldDeck, keptScenes, withLifts, withSceneAfter, withScenes } from '../web/app/imports/api/common/presentation-lift.mjs'
import { stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { cameraDeck, ownNotesOf, revertToOriginal, revertedPresentation, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { directionToWear, localDirection, remixDirection } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { layoutOfNodes } from '../web/app/imports/api/common/slate-layout-core.mjs'
import { leftOut, sayLeftOut } from '../web/app/imports/ui/components/presentations/styleRoom.mjs'
import { sanitizeBakedDeck, sanitizeDirectionShape, wearDeckOnSlate, wornChange, revertChange } from '../web/app/server/methods/presentationDeck.mjs'
import { systemMap } from './lift-fixtures.mjs'

const ALL = ['web', 'api', 'db', 'queue', 'mail']
const TALK = [[ALL, 'How an order gets through'], [ALL, 'Every part has one job'], [['api', 'db', 'queue'], 'The middle keeps the order'], [['queue', 'mail'], 'Mail goes out last'], [ALL, 'That is all of it']]
const SCENE = { turn: -32, tilt: 42, space: { name: 'stars' }, set: true }, OTHER = { turn: 180, tilt: 46, light: { warmth: 0.4 }, set: true }, AUTO = { move: 'follow' }
const clone = (value) => JSON.parse(JSON.stringify(value))
/** A saved talk of five steps, three of them over the same notes, with these lifts on it. */
const talk = (lifts = []) => {
  const viewpoints = TALK.map(([nodeIds, narrative], k) => ({ nodeIds, narrative, duration: 3000, ...(lifts[k] && { lift: lifts[k] }) }))
  return { slate: systemMap(), row: { viewpoints, deck: cameraDeck(systemMap(), viewpoints), direction: { style: { id: 'calm' }, steps: viewpoints.map(({ nodeIds, narrative, lift }) => ({ layout: 'group', nodeIds, caption: narrative, ...(lift && { lift }) })) } } }
}
/** What the page sends for a style, from the talk as it has it (`page`), and what is then kept of it over the row. */
const wear = ({ slate, row }, page, id) => {
  const { layout } = layoutOfNodes(ownNotesOf(slate))
  const worn = wearStyle(JSON.stringify(slate), { id }, { direction: remixDirection(page.direction, layout, { id }, { name: 'System' }), name: 'System', presentation: { style: null, direction: page.direction, deck: page.deck } })
  const sent = sanitizeBakedDeck(clone(worn.deck))
  const { deck, direction } = heldDeck(row, sent, sanitizeDirectionShape(clone(worn.direction)))
  return { slate: worn.slate, sent, row: { viewpoints: deck.steps.map(({ nodeIds, narrative, duration, lift }) => ({ nodeIds, narrative, duration, ...(lift && { lift }) })), deck, direction } }
}
/** The words of each step that has a lift, with it. */
const scenes = (steps) => Object.fromEntries(steps.flatMap(({ narrative, caption, lift }) => (lift ? [[narrative ?? caption, lift]] : [])))
const wanted = (lifts) => Object.fromEntries(lifts.flatMap((lift, k) => (lift ? [[TALK[k][1], lift]] : [])))

const SETS = { 'one scene, on the second of three steps that share their notes': [null, SCENE, AUTO], 'several scenes': [SCENE, null, OTHER, null, OTHER], 'one on the last': [null, null, null, null, SCENE], none: [] }
for (const [what, lifts] of Object.entries(SETS)) test(`in every style, and in the next one: ${what}`, () => {
  assert.equal(STYLE_IDS.length, 8)
  for (const id of STYLE_IDS) for (const behind of [false, true]) {
    const saved = talk(lifts), page = behind ? talk([null, null, null, AUTO]).row : saved.row
    const first = wear(saved, page, id), at = `${id}, ${behind ? 'a page that is behind' : 'a page that is up to date'}`
    assert.ok(first.row.deck.steps.length > TALK.length + 1, `${at}: the style adds steps`)
    for (const form of ['viewpoints', 'deck', 'direction']) {
      const steps = form === 'viewpoints' ? first.row.viewpoints : first.row[form].steps
      assert.deepEqual(scenes(steps), wanted(lifts), `${at}: ${form}`)
    }
    const next = STYLE_IDS[(STYLE_IDS.indexOf(id) + 3) % 8]
    const second = wear(first, behind ? wear(talk([]), talk([]).row, id).row : first.row, next)
    assert.deepEqual(scenes(second.row.deck.steps), wanted(lifts), `${at}, then ${next}`)
  }
})

test('the steps a style adds stay as they were sent, and all else of the steps too', () => {
  const saved = talk(SETS['several scenes']), { sent, row } = wear(saved, talk([]).row, 'voyage')
  const bare = (steps) => steps.map(({ lift: _lift, ...step }) => step)
  assert.deepEqual(bare(row.deck.steps), bare(sent.steps))
  const words = new Set(TALK.map(([, one]) => one))
  for (const [k, step] of row.deck.steps.entries()) if (!words.has(step.narrative)) assert.deepEqual(step, sent.steps[k])
  assert.deepEqual(heldDeck({ viewpoints: [] }, sent), { deck: sent, direction: null })
})

test('a talk in Slatebox\'s own words, said anew by each style, keeps its scenes by its order; a title and an ending keep theirs', () => {
  const slate = systemMap(), { layout } = layoutOfNodes(slate.nodes)
  const start = wearStyle(JSON.stringify(slate), { id: 'stage' }, { direction: localDirection(layout, { name: 'System', style: 'stage' }), name: 'System' })
  const own = start.deck.steps.flatMap((step, k) => (step.deep || ['title', 'cover', 'finale', 'overview'].includes(step.layout) ? [] : [k]))
  assert.ok(own.length >= 2)
  const last = start.deck.steps.length - 1
  const row = { ...start, viewpoints: start.deck.steps }
  const set = [{ step: 0, lift: OTHER }, { step: own[1], lift: SCENE }, { step: last, lift: { turn: 12, set: true } }]
  const saved = { slate: start.slate, row: { ...row, ...withLifts(row, set) } }
  for (const id of STYLE_IDS) {
    const { deck: { steps } } = wear(saved, start, id).row
    const mine = steps.flatMap((step, k) => (step.deep || ['title', 'cover', 'finale', 'overview'].includes(step.layout) ? [] : [k]))
    assert.deepEqual(steps.flatMap((step, k) => (step.lift ? [[k, step.lift]] : [])), [[0, OTHER], [mine[1], SCENE], [steps.length - 1, { turn: 12, set: true }]], id)
  }
})

test('one more scene of a step, made where the page has not heard of it, comes along after its step', () => {
  const saved = talk([null, SCENE]), more = withSceneAfter(saved.row, 1)
  const row = { ...saved.row, ...more, ...withLifts({ ...saved.row, ...more }, [{ step: 2, lift: OTHER }]) }
  for (const id of STYLE_IDS) {
    const { deck: { steps }, direction } = wear({ slate: saved.slate, row }, saved.row, id).row
    const at = steps.findIndex(({ lift }) => lift)
    assert.deepEqual([steps[at], steps[at + 1]].map(({ narrative, lift }) => [narrative, lift]), [[TALK[1][1], SCENE], [TALK[1][1], OTHER]], id)
    assert.equal(steps.filter(({ lift }) => lift).length, 2, id)
    assert.deepEqual(direction.steps.flatMap(({ lift }) => (lift ? [lift] : [])), [SCENE, OTHER], id)
  }
})

test('planned anew with a title and an opening shot over the same notes, a scene stays on its step', () => {
  const before = talk([null, SCENE]).row.viewpoints
  const { deck: { steps } } = wear(talk([]), talk([]).row, 'stage').row
  const kept = keptScenes(before, steps)
  assert.deepEqual(kept.map(({ step, lift }) => [steps[step].narrative, lift]), [[TALK[1][1], SCENE]])
  // and one whose notes only the opening shot shows is not lost
  const opening = [{ layout: 'title', nodeIds: ALL }, { layout: 'overview', nodeIds: ALL, narrative: 'All' }, { layout: 'group', nodeIds: ['db'], narrative: 'Data' }]
  assert.deepEqual(keptScenes(before, opening), [{ step: 1, lift: SCENE }])
})

test('a step is told by what it is, its words and its order', () => {
  const s = (layout, nodeIds, narrative = '', more = {}) => ({ layout, nodeIds, narrative, ...more })
  const before = [s('group', ['a'], 'One'), s('group', ['a'], 'Two'), s('group', ['b'], 'Three')]
  assert.deepEqual(cameFrom(before, [s('title', ['a', 'b']), s('hero', ['a'], 'Two'), s('dive', ['a'], 'Closer', { deep: true }), s('split', ['b'], 'Three'), s('finale', ['a', 'b'])]), [-1, 1, -1, 2, -1])
  assert.deepEqual(cameFrom(before, [s('overview', ['a'], 'x'), s('hero', ['a'], 'y'), s('hero', ['a'], 'z'), s('hero', ['b'], 'w')]), [-1, 0, 1, 2], 'other words: by order')
  assert.deepEqual(cameFrom(before, [s('group', ['b'], 'Three'), s('group', ['a'], 'One')]), [-1, 0])
  assert.deepEqual(cameFrom(before, [s('group', ['b'], 'Three'), s('group', ['a'], 'One')], { moved: true }), [2, 0])
  // a step that lost its words (a style without captions, or a style taken off) is still that step, whatever title and
  // ending stand around it, also on a slate with a note more
  const talk = [s('title', ['a', 'b']), s('hero', ['a']), s('hero', ['a'], 'One'), s('split', ['b'], 'Two'), s('finale', ['a', 'b'])], all = ['a', 'b', 'c']
  assert.deepEqual(cameFrom(talk, [s('title', all), s('hero', ['a']), s('hero', ['a']), s('split', ['b']), s('finale', all)]), [0, 1, 2, 3, 4])
  const plain = (nodeIds, narrative = '') => ({ nodeIds, narrative })
  assert.deepEqual(cameFrom([s('title', ['a', 'b']), s('hero', ['a'], 'One'), s('finale', ['a', 'b'])], [plain(all, 'Plan'), plain(['a']), plain(all)]).at(1), 1)
  assert.deepEqual(cameFrom(null, before), [-1, -1, -1]); assert.deepEqual(cameFrom(before, null), [])
})

test('an agent\'s style keeps them too', () => {
  const saved = talk([null, SCENE, AUTO])
  const worn = wearDeckOnSlate(saved.slate, { ...saved.row, name: 'System' }, { id: 'neon' })
  for (const steps of [worn.change.deck.steps, worn.change.viewpoints, worn.change.direction.steps]) assert.deepEqual(scenes(steps), wanted([null, SCENE, AUTO]))
  // a change to a step of the worn talk is written to that step in every form
  const row = worn.change, at = row.deck.steps.findIndex(({ narrative }) => narrative === TALK[4][1])
  const next = withScenes(row, [{ step: at, notes: stepKey(row.deck.steps[at]), set: { turn: 20 } }])
  for (const steps of [next.viewpoints, next.deck.steps, next.direction.steps]) assert.deepEqual(scenes(steps)[TALK[4][1]], { turn: 20, set: true })
})

test('a scene set on the ending or the title a style added goes with it when the style is taken off, on the page and on the server', () => {
  for (const id of STYLE_IDS) for (const lifts of [[], [null, SCENE]]) {
    const saved = talk(lifts), worn = wear(saved, saved.row, id), all = worn.row.deck.steps
    const own = all.flatMap(({ layout, deep }, step) => (deep || ['title', 'cover', 'finale'].includes(layout) ? [step] : []))
    assert.ok(own.includes(all.length - 1), `${id} has an ending`)
    const row = { ...worn.row, ...withLifts(worn.row, own.map((step) => ({ step, lift: OTHER }))) }
    const { slate, presentation } = revertToOriginal(worn.slate)
    const back = revertedPresentation(slate, presentation, row.viewpoints, row.viewpoints)
    const page = heldDeck(row, back.deck, back.direction || row.direction)
    const kept = revertChange(row, clone({ deck: page.deck, direction: page.direction, style: back.style }))
    for (const steps of [page.deck.steps, kept.deck.steps, kept.viewpoints]) {
      assert.deepEqual(steps.map(({ narrative }) => narrative), TALK.map(([, words]) => words), id)
      assert.deepEqual(scenes(steps), wanted(lifts), id)
    }
  }
})

test('Revert to original: the style\'s own steps go, and every scene somebody set stays, also one the page has not heard of', () => {
  for (const id of STYLE_IDS) for (const keptDeck of [true, false]) {
    const saved = talk([null, SCENE]), page = wear(saved, saved.row, id)
    // set elsewhere meanwhile: another scene on the last step, the first one turned further, and one more scene after it
    const at = (narrative) => page.row.deck.steps.findIndex((step) => step.narrative === narrative)
    const set = (row, narrative, fields) => { const step = row.deck.steps.findIndex((one) => one.narrative === narrative); return { ...row, ...withScenes(row, [{ step, notes: stepKey(row.deck.steps[step]), set: fields }]) } }
    assert.ok(at(TALK[4][1]) > 0)
    let row = set(set(page.row, TALK[4][1], { turn: 12 }), TALK[1][1], { turn: -60 })
    row = { ...row, ...withSceneAfter(row, at(TALK[1][1])) }
    row = { ...row, ...withLifts(row, [{ step: at(TALK[1][1]) + 1, lift: OTHER }]) }
    const { slate, presentation } = revertToOriginal(page.slate)
    const back = revertedPresentation(slate, keptDeck ? presentation : null, page.row.viewpoints, page.row.viewpoints)
    const change = revertChange(row, clone({ ...back, direction: back.direction || page.row.direction }))
    for (const steps of [change.deck.steps, change.viewpoints]) {
      assert.deepEqual(steps.flatMap(({ narrative, lift }) => (lift ? [[narrative, lift]] : [])), [[TALK[1][1], { ...SCENE, turn: -60 }], [TALK[1][1], OTHER], [TALK[4][1], { turn: 12, set: true }]], `${id}, ${keptDeck}`)
      if (keptDeck) assert.equal(steps.length, TALK.length + 1, id)
    }
    if (keptDeck) assert.deepEqual(change.direction.steps.map(({ lift }) => lift ?? null), [null, { ...SCENE, turn: -60 }, OTHER, null, null, { turn: 12, set: true }])
  }
  // one that was made flat, or automatic, since the style stays so
  const saved = talk([null, SCENE, SCENE]), page = wear(saved, saved.row, 'stage')
  const k = page.row.deck.steps.findIndex(({ narrative }) => narrative === TALK[1][1])
  const row = { ...page.row, ...withLifts(page.row, [{ step: k, lift: null }, { step: k + 1, lift: null }, { step: k + 2, lift: null }]) }
  const { slate, presentation } = revertToOriginal(page.slate)
  assert.deepEqual(scenes(revertChange(row, clone(revertedPresentation(slate, presentation))).deck.steps), scenes(row.deck.steps))
  const present = readFileSync(new URL('../web/app/imports/ui/components/PresentSlate.jsx', import.meta.url), 'utf8')
  assert.match(present, /heldDeck\(\{ viewpoints: curPresentation\.viewpoints, deck: look\?\.deck, direction: look\?\.direction \}, reverted\.deck/)
  assert.match(present, /heldDeck\(\{ viewpoints: curPresentation\.viewpoints, deck: look\?\.deck, direction: look\?\.direction \}, made\.deck, made\.direction\)/)
})

/** What an agent's restyle does (presentations.setStyle), with the talk changed by somebody else while the slate is saved: as on the server (actions/mount.js) nothing is saved over a change made since the talk was read. */
const restyle = async ({ slate, row }, style, meanwhile = (kept) => kept) => {
  const { presentationsSetStyle } = await import('../web/app/server/actions/presentations.mjs')
  const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
  const { memoryMongo } = await import('./memory-mongo.mjs')
  const slates = memoryMongo(), saveCore = createSlateSaveCore({ slates, events: memoryMongo(), now: () => 1000 })
  await saveCore.create({ row: { _id: 's1', shareId: 'abc', userId: 'u1', ...clone(slate) }, actor: { kind: 'person', userId: 'u1' }, source: 'create' })
  let now = { _id: 'p1', userId: 'u1', name: 'System', version: 1, ...clone(row) }, since = 0
  const saved = [], before = await slates.findOne({ _id: 's1' })
  const deps = {
    saveCore: { save: async (one) => { const done = await saveCore.save(one); now = clone(meanwhile(now)); since += 1; return done } },
    latestPresentation: async () => clone(now),
    storedPresentation: async () => { const row = clone(now); return { row, marked: row, hides: () => false, shown: (part) => part, back: (value) => ({ value, lost: 0 }), since } },
    savePresentation: async (_id, set, read) => { if (read !== since) return null; saved.push(set); return 1 },
  }
  let error = null
  try { await presentationsSetStyle.handler({ kind: 'agent', userId: 'u1' }, { shareId: 'abc', style }, { deps, resource: clone(before) }) } catch (one) { error = one }
  return { error, saved, before, slate: await slates.findOne({ _id: 's1' }) }
}
const forms = (change) => [change.viewpoints, change.deck.steps, change.direction.steps]
const set = (row, words, lift) => { const step = row.deck.steps.findIndex(({ narrative }) => narrative === words); return { ...row, ...withLifts(row, [{ step, lift }]) } }

test('a scene changed between reading the talk and saving its style is the one that is kept', async () => {
  const saved = talk([null, SCENE, null, OTHER])
  const since = (row) => set(set(set(row, TALK[1][1], { ...SCENE, turn: 77 }), TALK[2][1], AUTO), TALK[3][1], null)
  const now = [null, { ...SCENE, turn: 77 }, AUTO]
  const worn = wearDeckOnSlate(saved.slate, { ...saved.row, name: 'System' }, { id: 'neon' })
  for (const steps of forms(wornChange(since(saved.row), worn, { id: 'neon' }))) assert.deepEqual(scenes(steps), wanted(now))
  // and by the road an agent takes
  const done = await restyle(saved, 'neon', since)
  assert.equal(done.error, null); assert.equal(done.saved.length, 1)
  for (const steps of forms(done.saved[0])) assert.deepEqual(scenes(steps), wanted(now))
})

/** A talk of so many steps of its own, the first the opening shot, each with words of its own. */
const long = (count, more = []) => {
  const parts = [ALL, ['web', 'api'], ['api', 'db'], ['queue'], ['mail', 'queue'], ['db'], ['web'], ['api', 'queue'], ['mail'], ['web', 'db'], ['api'], ['db', 'queue'], ['web', 'mail'], ['api', 'mail'], ['web', 'queue']]
  const viewpoints = parts.slice(0, count).map((nodeIds, k) => ({ nodeIds, narrative: `What part ${k + 1} does for you`, duration: 3000 }))
  const row = { viewpoints, deck: cameraDeck(systemMap(), viewpoints), direction: { style: { id: 'calm' }, steps: viewpoints.map(({ nodeIds, narrative }, k) => ({ layout: k ? 'group' : 'overview', nodeIds, caption: narrative })) } }
  return { slate: systemMap(), row: more.reduce((now, at) => { const next = { ...now, ...withSceneAfter(now, at) }; return { ...next, ...withLifts(next, [{ step: at + 1, lift: { ...OTHER, turn: at } }]) } }, row) }
}
const told = (steps) => steps.flatMap(({ narrative, caption }) => (/^What part/.test(narrative ?? caption) ? [Number((narrative ?? caption).match(/\d+/)[0])] : []))

test('more scenes of a step take no room from the talk\'s other steps when it wears a style', async () => {
  const saved = long(12, [1, 5, 11]) // 15 steps, and a style has room for 12
  assert.equal(saved.row.deck.steps.length, 15)
  const all = [1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 9, 10, 10, 11, 12]
  assert.deepEqual(told(saved.row.deck.steps), all)
  for (const id of STYLE_IDS) {
    const worn = wearDeckOnSlate(saved.slate, { ...saved.row, name: 'System' }, { id })
    assert.deepEqual(worn.leftOut, [])
    for (const steps of forms(worn.change)) {
      assert.deepEqual(told(steps), all, id)
      assert.deepEqual(steps.flatMap(({ lift }) => (lift ? [lift.turn] : [])), [1, 5, 11], id)
    }
    // and into the next style, from what is kept of this one
    const next = STYLE_IDS[(STYLE_IDS.indexOf(id) + 3) % 8]
    assert.deepEqual(told(wearDeckOnSlate(worn.slate, { ...worn.change, name: 'System' }, { id: next }).change.deck.steps), all, `${id}, then ${next}`)
  }
  assert.equal((await restyle(saved, 'stage')).error, null)
})

test('a style with no room for every step of the talk says which before it is worn, and nothing is changed', async () => {
  const saved = long(14), was = process.env.SLATEBOX_3D
  try {
    process.env.SLATEBOX_3D = 'true'
    const worn = wearDeckOnSlate(saved.slate, { ...saved.row, name: 'System' }, { id: 'neon' })
    const lost = [{ step: 12, words: 'What part 13 does for you' }, { step: 13, words: 'What part 14 does for you' }]
    assert.deepEqual(worn.leftOut, lost)
    assert.deepEqual(told(worn.change.deck.steps), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'the steps it names are the ones that go')
    assert.equal(sayLeftOut(lost), 'A style has no room for every step of this presentation: step 12 ("What part 13 does for you") and step 13 ("What part 14 does for you") would be left out.')
    const done = await restyle(saved, 'neon')
    assert.equal(done.error?.status, 409); assert.match(done.error.message, /step 12 .* and step 13 .* would be left out\. Nothing was changed\./)
    assert.deepEqual(done.error.details, { reason: 'steps_left_out', steps: [12, 13] })
    assert.deepEqual(done.saved, []); assert.deepEqual(done.slate, done.before)
    // 12 steps with no opening shot: the one the style adds takes a place
    const bare = long(12); bare.row.direction.steps[0].layout = 'group'
    assert.deepEqual(wearDeckOnSlate(bare.slate, { ...bare.row, name: 'System' }, { id: 'neon' }).leftOut.map(({ step }) => step), [11])
    assert.deepEqual(wearDeckOnSlate(long(12).slate, { ...long(12).row, name: 'System' }, { id: 'neon' }).leftOut, [])
    // where 3D is off a style is worn as it always was
    process.env.SLATEBOX_3D = 'false'
    assert.deepEqual(wearDeckOnSlate(saved.slate, { ...saved.row, name: 'System' }, { id: 'neon' }).leftOut, [])
  } finally { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was }
  // the page asks the same before it wears one, and wears it when it is chosen again
  const present = readFileSync(new URL('../web/app/imports/ui/components/PresentSlate.jsx', import.meta.url), 'utf8')
  assert.match(present, /solidsHere\(\) && roomNote\?\.id !== id \? \(left\) => leftOut\(/)
  assert.ok(present.indexOf('if (lost.length) return { leftOut: lost }') < present.indexOf("replaceInOwnStep(engine, worn.slate, 'style')"))
  assert.deepEqual(leftOut(saved.row, []), [])
  // a scene there is no room for (40 steps) is named too
  const { layout } = layoutOfNodes(saved.slate.nodes)
  assert.deepEqual(directionToWear(saved.row.direction, layout).cut, [12, 13])
  assert.deepEqual(leftOut(saved.row, [], [3]), [{ step: 3, words: 'What part 4 does for you' }])
})
