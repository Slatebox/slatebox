// What people put on the steps of a presentation is there the next time, on the right step (docs/3d.md, docs/speaker-notes.md):
// its scenes, the scenes added after a step, captions, times and speaker notes, when a talk an agent planned is opened again
// or published, when one of two scenes over the same notes is deleted, and when a talk made without the agent is planned
// again at Present. Everything goes through the server's own methods, and opened with the page's own functions.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/scenes-kept.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { notesForSteps, stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { keepIn3D, stepGivenOut } from '../web/app/imports/api/common/presentation-lift.mjs'
import { deckFor } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { pushInDeckRecord } from '../web/app/imports/ui/components/presentations/presentationPushIns.mjs'
import { styledDeck } from '../web/app/imports/ui/components/presentations/pageLook.mjs'
import { cameraDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { pictureChange, sanitizeDirectionShape, styleChange } from '../web/app/server/methods/presentationDeck.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { presentationsLift, presentationsSetNotes } = await import('../web/app/server/actions/presentations.mjs')
const { db } = meteor
const me = { userId: 'own' }, person = { kind: 'user', userId: 'own', isAnonymous: false }
const clone = (value) => JSON.parse(JSON.stringify(value))
const note = (id, text, x, y = 0) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
const slate = () => ({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: Array.from({ length: 12 }, (_n, k) => note(`n${k}`, `Topic number ${k} of the plan`, (k % 4) * 300, Math.floor(k / 4) * 260)) })
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#fff"/></svg>'
const layout = () => slateLayout(slate()).layout
const heads = (steps) => steps.map(({ narrative }) => narrative)
const turns = (steps) => steps.map(({ lift }) => lift?.turn ?? null)
const shown = (steps) => steps.map(({ narrative, duration, lift }) => [narrative, duration, lift ?? null])

async function people() {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne(slate())
}
/** The talk with this id, and what a window does to it. */
function talk(_id) {
  const row = () => db.slatePresentations.findOne({ _id }), steps = async () => (await row()).viewpoints
  const update = (change) => meteor.call('presentations.update', me, { presentationId: _id, marks: true, ...clone(change) })
  const act = async (handler, input) => handler.handler(person, { shareId: 'planShare', ...input }, { deps, now: () => 20, resource: await db.slates.findOne({ _id: 'plan' }) })
  const load = () => meteor.call('presentations.load', me, { slate: { shareId: 'planShare', name: 'Plan' } })
  return {
    row, steps, update, load,
    opened: async () => styledDeck(await load(), layout()).viewpoints,
    scene: async (step, set) => update({ scenes: [{ step, notes: stepKey((await steps())[step]), set }] }),
    add: async (step) => update({ addScene: { step, notes: stepKey((await steps())[step]) } }),
    agent: (input) => act(presentationsLift, input),
    speak: (notes) => act(presentationsSetNotes, { notes }),
    said: async () => { const { viewpoints, speakerNotes } = await row(); return notesForSteps(viewpoints, speakerNotes) },
    caption: async (step, to, from = null) => { const mine = clone(from ?? await steps()); mine[step] = { ...mine[step], ...to }; return update({ viewpoints: mine, updatedViewpoint: { ...mine[step], at: step } }) },
    remove: async (at, from = null) => { const mine = clone(from ?? await steps()), [gone] = mine.splice(at, 1); return update({ viewpoints: mine, deletedViewpoint: { ...gone, at } }) },
    publish: ({ viewpoints, direction, style }) => meteor.call('presentations.publish', me, clone({ marks: true, slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: JSON.stringify(layout()), viewpoints, direction, style })),
    visitor: async () => (await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation,
  }
}
/** An agent's plan, composed from its direction and kept, with no style on the slate. */
async function planned(count = 6) {
  await people()
  const given = { title: 'Plan', style: { id: 'calm' }, steps: Array.from({ length: count }, (_s, k) => ({ layout: k ? 'group' : 'overview', nodeIds: k ? [`n${k * 2 % 12}`, `n${(k * 2 + 1) % 12}`] : slate().nodes.map(({ options }) => options.id), kicker: `K${k}`, caption: `Line ${k}` })) }
  const { direction, deck } = deckFor(layout(), { direction: given, style: { id: 'calm' }, name: 'Plan' })
  await db.slatePresentations.insertOne(clone({ _id: 'p', slateShareId: 'planShare', userId: 'own', orgId: 'A', author: 'own', version: 1, updated: 10, timestamp: 10, viewpoints: deck.steps, direction, style: { id: 'calm' }, presentationData: JSON.stringify(layout()) }))
  const one = talk('p')
  return { ...one, two: (await one.steps()).findIndex(({ narrative }) => narrative === 'Line 2') }
}
/** A talk made without the agent; present() plans it again, as Present does each time. */
async function local() {
  await people()
  const present = () => createPresentationFor({ userId: 'own', shareId: 'planShare' })
  await present()
  const made = await db.slatePresentations.findOne({}), one = talk(made._id)
  assert.equal(made.automatic, true)
  return { ...one, present, at: made.viewpoints.findIndex((step, k) => k && !['title', 'finale', 'overview'].includes(step.layout)), versions: async () => (await db.slatePresentations.find({}).toArray()).sort((a, b) => a.version - b.version) }
}

// ---- two scenes over the same notes, the first is deleted ------------------------------------------------------------

test('of two scenes over the same notes the first is deleted: the speaker notes of the second stay with it, those of the first go', async () => {
  for (const [notes, words] of [[[null, 'What I say there'], null], [['Of the first', 'Of the second'], null], [['Of the first', null], null], [['Of the first', 'Of the second'], 'Its own words']]) {
    const one = await planned(), at = one.two
    await one.add(at)
    if (words) await one.caption(at + 1, { narrative: words })
    await one.speak(notes.flatMap((text, k) => (text ? [{ step: at + k, text }] : [])))
    await one.remove(at)
    const said = await one.said()
    assert.equal(said[at], notes[1] ?? '', JSON.stringify([notes, words]))
    assert.deepEqual(said.filter(Boolean), [notes[1]].filter(Boolean), 'and are said on no other step')
    // (written again on another step, they are still there)
    await one.speak([{ step: 1, text: 'Something else' }])
    assert.equal((await one.said())[at], notes[1] ?? '')
  }
})

test('the second of two scenes over the same notes is deleted: the first keeps its speaker notes', async () => {
  const one = await planned(), at = one.two
  await one.add(at); await one.speak([{ step: at, text: 'Of the first' }, { step: at + 1, text: 'Of the second' }])
  await one.remove(at + 1)
  assert.deepEqual((await one.said()).filter(Boolean), ['Of the first'])
})

// ---- a step deleted in a window that has not heard of the scene made of it --------------------------------------------

const WORK = { caption: (one, at) => one.caption(at, { narrative: 'Seen from the side' }), time: (one, at) => one.caption(at, { duration: 9000 }), angle: (one, at) => one.scene(at, { turn: 77, tilt: 50 }), 'speaker notes': (one, at) => one.speak([{ step: at, text: 'What I say there' }]) }
for (const [what, work] of Object.entries(WORK)) test(`a step is deleted in a window that has not heard of the scene added after it: with its own ${what} that scene stays, and the answer says so`, async () => {
  const one = await planned(), at = one.two, before = await one.steps()
  await one.add(at); await work(one, at + 1)
  const scene = (await one.steps())[at + 1], spoken = (await one.said())[at + 1]
  const answer = await one.remove(at, before)
  const now = await one.steps()
  assert.equal(answer.sceneStays, true)
  assert.deepEqual(shown(now), shown(before.map((step, k) => (k === at ? scene : step))))
  assert.equal((await one.said())[at], spoken)
})

test('a scene nobody has worked on goes with the step it was made of, and nothing is said', async () => {
  const one = await planned(), at = one.two, before = await one.steps()
  await one.add(at)
  assert.equal((await one.remove(at, before)).sceneStays, undefined)
  assert.deepEqual(heads(await one.steps()), heads(before.filter((_step, k) => k !== at)))
})

// ---- a talk an agent planned, opened again by its owner ---------------------------------------------------------------

test('a talk an agent planned is opened again as it was left: a scene on every step, the title and the ending too, one more scene with its own words, a time, a step deleted', async () => {
  const one = await planned(), count = (await one.steps()).length
  for (let k = 0; k < count; k += 1) await one.scene(k, { turn: 10 + k, tilt: 40 })
  await one.add(one.two); await one.caption(one.two + 1, { narrative: 'Seen from the side', duration: 9000 })
  const gone = (await one.steps()).findIndex(({ narrative }) => narrative === 'Line 4'); await one.remove(gone)
  const kept = await one.steps(), again = await one.opened()
  assert.equal(kept.length, count); assert.equal(kept.at(-1).lift.turn, 10 + count - 1)
  assert.deepEqual(shown(again), shown(kept))
  assert.deepEqual(again.map(({ layout: kind }) => kind), kept.map(({ layout: kind }) => kind))
})

// ---- a talk made by hand from one step: opened again, on another page, and after a save (gap 37) ----------------------

const by = ({ sid, nodeIds, narrative, duration, lift }) => ({ sid, nodeIds, narrative, duration, turn: lift?.turn ?? null })
/** "Start with one step", other notes on it, and two steps more on notes of their own, each with its words, time and angle. */
async function byHandFromOne(from = planned) {
  const one = await from(), names = async () => (await one.steps()).map((step, at) => ({ step: at, sid: step.sid, notes: stepKey(step) }))
  const look = (ids) => cameraDeck(slate(), [{ nodeIds: ids }]).steps[0]
  const [first, ...others] = await names()
  await one.update({ steps: { take: { id: 'all', steps: others } } })
  await one.update({ steps: { show: { id: 'its', ...first, notes: (await names())[0].notes, nodeIds: ['n1'], look: look(['n1']) } } })
  await one.update({ steps: { make: { id: 'm1', ...(await names())[0], as: 'mine0000one', nodeIds: ['n2', 'n3'], look: look(['n2', 'n3']), lift: { turn: 12, set: true } } } })
  await one.update({ steps: { make: { id: 'm2', ...(await names())[1], as: 'mine0000two', nodeIds: ['n4'], look: look(['n4']) } } })
  await one.caption(1, { narrative: 'The team drew one rule.', duration: 2200 })
  return one
}
const FILM = [[['n1'], null], [['n2', 'n3'], 'The team drew one rule.'], [['n4'], '']]
const rightFilm = (steps, words = FILM[1][1]) => {
  assert.deepEqual(steps.map(({ nodeIds }) => nodeIds), FILM.map(([ids]) => ids), 'the three steps made by hand, and none that was deleted')
  assert.deepEqual([steps[1].narrative, steps[1].duration, steps[1].lift?.turn], [words, 2200, 12])
}

test('a talk made by hand from one step is opened again with just its steps, on a second page too, and after it is saved there', async () => {
  const one = await byHandFromOne(), stored = (await one.steps()).map(by)
  rightFilm(await one.steps())
  const again = await one.opened()
  rightFilm(again)
  assert.deepEqual(again.map(by), stored, 'opened as it was closed: notes, words, times and angles')
  // another page of the same person opens it and writes on a step it has from there
  const second = await one.opened()
  await one.caption(1, { narrative: 'One rule, drawn by all.' }, second)
  rightFilm(await one.steps(), 'One rule, drawn by all.')
  rightFilm(await one.opened(), 'One rule, drawn by all.')
  // and who only looks has the same steps
  await one.publish({ ...(await one.load()), viewpoints: await one.opened() })
  rightFilm(styledDeck(await one.visitor(), layout()).viewpoints, 'One rule, drawn by all.')
})

test('made by hand from a talk Slatebox made without the agent: the deleted steps stay away when it is opened, and in another style', async () => {
  const one = await byHandFromOne(local)
  rightFilm(await one.opened())
  const row = await one.row(), kept = new Set(row.viewpoints.map(({ sid }) => sid))
  assert.deepEqual(row.direction.steps.filter(({ sid }) => !kept.has(sid)).map(({ nodeIds }) => nodeIds), [], 'its direction has no step that nobody has')
})

test('a talk stored before its steps made by hand said what they are is opened with its own steps, one of an old version too; with all its direction makes where nothing says what was deleted', async () => {
  const one = await byHandFromOne(), { _id, viewpoints, direction } = await one.row()
  const bare = viewpoints.map(({ layout: _layout, ...step }) => step)
  await db.slatePresentations.updateOne({ _id }, { $set: { viewpoints: bare } })
  rightFilm(await one.opened())
  // before steps had names: what was deleted by hand is on the record of the row, and stays away
  const old = (list) => list.map(({ sid: _sid, layout: _layout, ...step }) => step)
  await db.slatePresentations.updateOne({ _id }, { $set: { viewpoints: old(viewpoints), direction: { ...direction, steps: direction.steps.map(({ sid: _sid, ...step }) => step) } } })
  rightFilm(await one.opened())
  // and without that record nothing says these are all of them
  await db.slatePresentations.updateOne({ _id }, { $unset: { viewpointsManuallyChanged: '' } })
  assert.equal((await one.opened()).length, direction.steps.length + 2, 'its title, its steps and its ending')
})

test('a scene added and taken away again is not there the next time', async () => {
  const one = await planned(), before = await one.steps()
  await one.add(one.two); await one.scene(one.two + 1, { turn: 77 }); await one.remove(one.two + 1)
  assert.deepEqual(heads(await one.opened()), heads(before))
})

test('a push-in says what its note says now, but where somebody wrote its line', async () => {
  const one = await planned()
  const { direction } = await one.row(), spot = { layout: 'focus', nodeIds: ['n4'], kicker: '', caption: '' }
  const made = deckFor(layout(), { direction: { ...direction, steps: [...direction.steps.slice(0, 3), spot, ...direction.steps.slice(3)] }, style: { id: 'calm' }, name: 'Plan' })
  await db.slatePresentations.updateOne({ _id: 'p' }, { $set: clone({ direction: made.direction, viewpoints: made.deck.steps }) })
  const at = (await one.steps()).findIndex(({ layout: kind }) => kind === 'focus'), changed = slate(); assert.ok(at > 0)
  changed.nodes[4].options.text = 'The budget has moved'
  const opened = async () => styledDeck(await one.load(), slateLayout(changed).layout).viewpoints
  const now = (await opened())[at].narrative
  assert.notEqual(now, (await one.steps())[at].narrative)
  await one.caption(at, { narrative: 'My own line' })
  assert.equal((await opened())[at].narrative, 'My own line')
})

test('a note that is gone from the slate takes its step along, and a scene stays on every other', async () => {
  const one = await planned(), left = slate(); await one.scene(one.two + 1, { turn: 50 })
  left.nodes = left.nodes.filter(({ options }) => !['n4', 'n5'].includes(options.id)) // Line 2's own
  const again = styledDeck(await one.load(), slateLayout(left).layout).viewpoints
  assert.ok(!heads(again).includes('Line 2'))
  assert.equal(again.find(({ narrative }) => narrative === 'Line 3').lift.turn, 50)
})

test('published from a window that has not heard of a scene: its owner opens the talk with it, as a visitor does', async () => {
  const one = await planned(), page = await one.load()
  await one.add(one.two); await one.scene(one.two + 1, { turn: 77, tilt: 50 }); await one.caption(one.two + 1, { narrative: 'Seen from the side' })
  const kept = shown(await one.steps())
  await one.publish(page)
  // (who chose what of a scene is no visitor's)
  assert.deepEqual(shown((await one.visitor()).viewpoints), shown((await one.steps()).map(stepGivenOut)))
  assert.deepEqual(shown(await one.opened()), kept)
})

test('a talk with more steps than a direction holds is published: its owner has every step after it, and so has the next style', async () => {
  for (const words of [false, true]) {
    const one = await planned(9)
    for (let k = 0; k < 18; k += 1) {
      const at = (await one.steps()).findIndex(({ layout: kind }) => kind === 'group')
      await one.add(at); await one.scene(at + 1, { turn: k + 1 })
      if (words) await one.caption(at + 1, { narrative: `Seen another way ${k}` })
    }
    const kept = await one.steps(), page = await one.load()
    await one.publish({ ...page, viewpoints: await one.opened() })
    assert.deepEqual(shown(await one.opened()), shown(kept), String(words))
    const lines = (await one.row()).direction.steps.map(({ caption }) => caption)
    for (let k = 1; k < 9; k += 1) assert.ok(lines.includes(`Line ${k}`), `Line ${k} is still in what the next style is made from`)
    const sent = sanitizeDirectionShape(page.direction).steps.map(({ caption }) => caption)
    for (let k = 1; k < 9; k += 1) assert.ok(sent.includes(`Line ${k}`), `Line ${k} is in what a page sends`)
  }
})

test('another picture, or another style, leaves every scene, caption and step as it was left', async () => {
  const one = await planned(); await db.slatePresentations.updateOne({ _id: 'p' }, { $set: { 'direction.steps.2.image': { query: 'a bridge', why: 'It says it', url: 'https://example.com/a.png', source: 'search' } } })
  const count = (await one.steps()).length
  await one.scene(0, { turn: 33 }); await one.scene(count - 1, { turn: 44 }); await one.add(one.two); await one.caption(one.two + 1, { narrative: 'Seen from the side', duration: 9000 })
  const row = await one.row(), change = await pictureChange(row, { slot: 0, action: 'art' })
  assert.deepEqual(shown(change.viewpoints), shown(row.viewpoints))
  const styled = styleChange(row, { id: 'editorial' }).viewpoints
  assert.deepEqual([styled[0].lift?.turn, styled.at(-1).lift?.turn], [33, 44])
  assert.equal(styled.find(({ narrative }) => narrative === 'Seen from the side')?.duration, 9000)
})

test('two windows write the captions of two steps: both are kept', async () => {
  const one = await planned(), a = await one.steps(), b = await one.steps(), four = heads(a).indexOf('Line 4')
  await one.caption(one.two, { narrative: 'Written in one' }, a); await one.caption(four, { narrative: 'Written in the other' }, b)
  const now = heads(await one.steps())
  assert.deepEqual([now[one.two], now[four]], ['Written in one', 'Written in the other'])
  assert.deepEqual(heads(await one.opened()), now)
})

// ---- a talk made without the agent, planned again at every Present ----------------------------------------------------

test('a scene is added and its step gets other words elsewhere: a page that writes on another step, or takes one off, puts no old line back', async () => {
  for (const what of ['write', 'remove']) {
    const one = await planned(), at = one.two, page = await one.steps()
    await one.add(at)
    await one.caption(at, { narrative: 'Written elsewhere' })
    const sent = clone(page), other = at + 1
    if (what === 'write') { sent[other].narrative = 'Mine'; await one.update({ viewpoints: sent, updatedViewpoint: { ...sent[other], at: other } }) }
    else { const [gone] = sent.splice(other, 1); await one.update({ viewpoints: sent, deletedViewpoint: { ...gone, at: other } }) }
    const now = (await one.steps()).map(({ narrative }) => narrative)
    assert.deepEqual(now.slice(at, at + 2), ['Written elsewhere', 'Line 2'], what)
    assert.equal(now.includes('Line 3'), false, what); assert.equal(now.includes('Mine'), what === 'write')
  }
})
test('a talk made without the agent has the scenes added to it the next time, each after its step, with its speaker notes', async () => {
  for (const base of [false, true]) {
    const one = await local(), { at } = one
    if (base) await one.scene(at, { turn: 5, tilt: 40 })
    await one.add(at); await one.scene(at + 1, { turn: 77, tilt: 40 }); await one.add(at + 1); await one.scene(at + 2, { turn: 120, tilt: 40 })
    await one.speak([{ step: at, text: 'Of the step' }, { step: at + 1, text: 'What I say there' }])
    const kept = await one.steps(), said = await one.said()
    for (let times = 0; times < 2; times += 1) {
      await one.present()
      assert.equal((await one.versions()).length, 1)
      assert.deepEqual(shown(await one.steps()), shown(kept)); assert.deepEqual(await one.said(), said)
    }
    // the page makes its own of the slate first, and has the same steps in it, also when it is asked twice
    const mine = pushInDeckRecord({ layout: layout(), name: 'Plan', scenes: [] })
    const page = keepIn3D({ viewpoints: mine.viewpoints, look: { direction: mine.direction, style: mine.style } }, kept)
    assert.deepEqual(shown(page.viewpoints), shown(kept)); assert.deepEqual(turns(keepIn3D(page, kept).viewpoints), turns(kept))
  }
})

test('a talk made without the agent whose 3D says neither who chose it nor how (as before the 2D | 3D switch) is in 3D the next time too', async () => {
  const one = await local(), { at } = one
  await db.slatePresentations.updateOne({ _id: (await one.row())._id }, { $set: { [`viewpoints.${at}.lift`]: { move: 'follow' } } })
  await one.present()
  assert.deepEqual((await one.steps()).flatMap(({ lift }, k) => (lift ? [[k, lift]] : [])), [[at, { move: 'follow' }]])
})

test('planned again with one more step before them: the speaker notes of scenes over the same notes stay with their scenes', async () => {
  // (published, it becomes a new version; not published, it is the same one)
  for (const published of [false, true]) {
    const one = await local(), { at } = one, words = ['Of the step', 'Of the second', 'Of the third']
    await one.add(at); await one.scene(at + 1, { turn: 77 }); await one.add(at + 1); await one.scene(at + 2, { turn: 120 })
    await one.speak(words.map((text, k) => ({ step: at + k, text })))
    const { nodes } = slate(), more = Array.from({ length: 4 }, (_n, k) => note(`m${k}`, `Something new number ${k} first`, k * 300, -900))
    await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: [...more, ...nodes] } })
    if (published) await db.slatePresentations.updateOne({ _id: (await one.row())._id }, { $set: { isPublished: true, publishedFor: 'planShare' } })
    await one.present()
    const all = await one.versions(), { viewpoints, speakerNotes } = all.at(-1), now = viewpoints.findIndex(({ lift }) => lift?.turn === 77) - 1
    assert.equal(all.length, published ? 2 : 1)
    assert.ok(now > at, `the steps stand later now (${at} → ${now})`)
    assert.deepEqual(notesForSteps(viewpoints, speakerNotes).slice(now, now + 3), words)
  }
})

test('the notes of the step an added scene was made of have changed: the version before keeps the scene', async () => {
  const one = await local(), { at } = one
  await one.add(at); await one.scene(at + 1, { turn: 77 })
  const [step] = (await one.steps()).slice(at), ids = step.nodeIds, { nodes } = slate()
  await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: nodes.filter(({ options }) => options.id !== ids[0]) } })
  await one.present()
  const all = await one.versions()
  assert.equal(all.length, 2); assert.equal(all[0].viewpoints[at + 1].lift.turn, 77)
})

test('a scene set while a talk is planned again is in it, and a caption written meanwhile is not written over', async () => {
  for (const what of ['scene', 'caption']) {
    const one = await local(), { at } = one
    let during = true
    // (at the very moment the new plan is written)
    const collection = db.slatePresentations, { updateOne } = collection
    collection.updateOne = async function between(...args) {
      if (during && args[1]?.$set?.layoutKey !== undefined) { during = false; if (what === 'scene') await one.scene(at, { turn: 66 }); else await one.caption(at, { narrative: 'Written by hand' }) }
      return updateOne.apply(this, args)
    }
    try { await one.present() } finally { collection.updateOne = updateOne }
    assert.equal(during, false, 'the plan was written')
    const now = await one.steps()
    if (what === 'scene') assert.equal(now[at].lift?.turn, 66); else assert.equal(now[at].narrative, 'Written by hand')
  }
})

test('the first and the last step show the same notes and change places: words, time, scene and speaker notes go along', async () => {
  const one = await planned(), last = (await one.steps()).length - 1, ends = (steps) => [steps[1], steps.at(-1)].map(({ narrative, lift }) => [narrative, lift?.turn ?? null])
  await db.slatePresentations.updateOne({ _id: 'p' }, { $set: { viewpoints: (await one.steps()).with(last, { ...(await one.steps())[1], narrative: 'Thank you' }) } })
  await one.scene(1, { turn: 11 }); await one.scene(last, { turn: 22 }); await one.speak([{ step: 1, text: 'Smile first' }, { step: last, text: 'Ask for questions' }])
  // (as the page puts them, one after the other: the last behind the opening, then the one that was first behind all)
  const steps = await one.steps(), [first, end] = ends(steps), once = steps.slice(0, last).toSpliced(1, 0, steps[last])
  await one.update({ viewpoints: once, updatedViewpoint: { ...once[1], at: 1, after: once[0].sid } })
  const now = await one.steps(), twice = now.toSpliced(2, 1).concat(now[2])
  await one.update({ viewpoints: twice, updatedViewpoint: { ...now[2], at: last, after: now.at(-1).sid } })
  assert.deepEqual(ends(await one.steps()), [end, first])
  const said = await one.said(); assert.deepEqual([said[1], said[last]], ['Ask for questions', 'Smile first'])
})

test('a caption written elsewhere on a lane whose card has moved since: a page that writes on another step puts no old line back', async () => {
  const one = await planned(), late = await one.steps(), six = late.findIndex(({ narrative }) => narrative === 'Line 5')
  // a card of the step is in another one by now, and its line is new
  const mine = clone(await one.steps()); mine[one.two].nodeIds = mine[one.two].nodeIds.slice(1); mine[one.two].narrative = 'Written since'
  await db.slatePresentations.updateOne({ _id: 'p' }, { $set: { viewpoints: mine } })
  await one.caption(six, { narrative: 'The last one' }, late)
  const now = heads(await one.steps())
  assert.deepEqual([now[one.two], now[six], now.length], ['Written since', 'The last one', late.length])
})
