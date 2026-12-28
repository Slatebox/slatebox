// Scenes set by hand (docs/3d.md) on a talk that has lines a board hides by now: whichever way a scene is set, added, taken
// back, carried into a style or out of it, no hidden word is lost, none is shown, and no scene is lost either. Everything goes
// through the server's own methods (presentations.update, publish, load, analyze) and actions (setLift, setStyle), and the
// page's part is made by the page's own functions (presentation-lift.mjs, presentationBake.mjs).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/scenes-joined.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { keepNotes, stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { heldDeck, heldLook, madeAs, withSceneAfter, workedOn } from '../web/app/imports/api/common/presentation-lift.mjs'
import { layoutToWear, lookToFollow } from '../web/app/imports/ui/components/presentations/pageLook.mjs'
import { withoutMarks } from '../web/app/imports/api/common/hidden-lines.mjs'
import { waitingNotes } from '../web/app/imports/api/common/waiting-notes.mjs'
import { revertToOriginal, revertedPresentation, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { directionToWear, remixDirection } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { wearDeckOnSlate } from '../web/app/server/methods/presentationDeck.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { canonicalSlate } from '../web/app/server/attestations/canonical.mjs'
import { MAKERS_WORDS } from '../web/app/imports/api/common/makers-words.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { asStored, createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { presentationsLift, presentationsSetStyle } = await import('../web/app/server/actions/presentations.mjs')

const { db } = meteor
const me = { userId: 'own' }, person = { kind: 'user', userId: 'own', isAnonymous: false }
const clone = (value) => JSON.parse(JSON.stringify(value))
const ANSWER = 'Quokka sales tripled after the merger'
const tells = (value) => /quokka|tripled|merger/i.test(JSON.stringify(value) ?? '')
const board = (at) => ({ creative: { revision: 1, model: { kind: 'workshop', workshop: { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: at }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } } } } })
const note = (id, text, x, y = 0) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
const nodes = () => [note('a', 'Your turn', 0), note('b', 'Second', 300), note('c', 'Third', 600), note('answer', ANSWER, 300, 400)]
// (two of them say what the board hides, one after the other over the same notes: only their marks tell them apart then)
const TALK = [['ab', 'One'], [['answer', 'b'], 'Quokka sales tripled'], [['answer', 'b'], 'And the merger did it'], ['bc', 'Four']].map(([ids, narrative]) => ({ nodeIds: [...ids], narrative, duration: 3000 }))
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#fff"/></svg>'
const heads = (steps) => steps.map(({ narrative, caption }) => narrative ?? caption)
const turns = (steps) => steps.flatMap(({ narrative, caption, lift }) => (lift ? [[narrative ?? caption, lift.turn]] : []))
beforeEach(() => meteor.resetDb())

/** A talk kept while the board was answered, its board cleared since (`hidden`), and what each does to it. */
async function talk({ style = null, hidden = true } = {}) {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  let made = { _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: nodes(), ...board('yes') }
  let row = { _id: 'p', slateShareId: 'planShare', userId: 'own', orgId: 'A', author: 'own', version: 1, updated: 10, timestamp: 10, viewpoints: clone(TALK), presentationData: slateLayout(made).layout,
    direction: { title: 'Plan', steps: TALK.map(({ nodeIds, narrative }) => ({ layout: 'group', nodeIds, caption: narrative })) }, style: { id: 'calm' } }
  if (style) { const worn = wearDeckOnSlate(made, { ...row, name: 'Plan' }, { id: style }); row = { ...row, ...clone(worn.change) }; made = { ...made, ...clone(worn.slate) } }
  await db.slates.insertOne(clone(made)); await db.slatePresentations.insertOne(clone(row))
  const turn = (at) => db.slates.updateOne({ _id: 'plan' }, { $set: board(at) })
  if (hidden) await turn('tray')
  const slate = () => db.slates.findOne({ _id: 'plan' }), raw = () => db.slatePresentations.findOne({ _id: 'p' })
  const stored = async () => asStored(await raw())
  const act = async (handler, input) => handler.handler(person, { shareId: 'planShare', ...input }, { deps, now: () => Date.now(), resource: await slate() })
  const update = (change) => meteor.call('presentations.update', me, { presentationId: 'p', marks: true, ...clone(change) })
  const played = (one) => one.deck?.steps ?? one.viewpoints
  return {
    slate, raw, stored, update, turn,
    /** The talk as the page has it: what a board hides is blank there, and marked. */
    opened: () => meteor.call('presentations.load', me, { slate: { shareId: 'planShare', name: 'Plan' } }),
    /** Where the step with these words is, in what is stored. */
    at: async (words, nth = 0) => played(await stored()).flatMap(({ narrative }, k) => (narrative === words ? [k] : []))[nth] ?? -1,
    scene: async (step, set) => update({ scenes: [{ step, notes: stepKey(played(await stored())[step]), set }] }),
    add: async (step, more = {}) => update({ addScene: { step, notes: stepKey(played(await stored())[step]), ...more } }),
    agent: (input) => act(presentationsLift, input),
    wear: (id) => act(presentationsSetStyle, { style: id }),
    publish: async (deck) => {
      const send = async (leftOut) => meteor.call('presentations.publish', me, clone({ marks: true, slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: slateLayout({ options: {}, nodes: nodes().map((one) => (one.options.id === 'answer' ? note('answer', '', 300, 400) : one)) }).layout, viewpoints: deck.viewpoints, direction: deck.direction, style: deck.style, leftOut }))
      try { return await send(null) } catch (error) { if (error?.error !== 'lines-left-out') throw error; return send(error.details.lines.map(({ line }) => ({ line, text: '' }))) }
    },
    visitor: async () => (await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation,
  }
}
/** What the page sends for a style it wears (PresentSlate.jsx handleStylePick, wearOnSlate), from the deck as it has it. */
function pageWears(slate, deck, id) {
  const hidden = waitingNotes(slate), layout = layoutToWear(slate, hidden)
  const { direction: whole } = directionToWear(deck.direction, layout)
  const made = wearStyle(clone(slate), { id }, { direction: remixDirection(whole, layout, { id }, { name: 'Plan' }), name: 'Plan', hidden, presentation: { style: deck.style ?? null, direction: deck.direction, deck: deck.deck ?? null } })
  return { ...made, ...heldDeck({ viewpoints: deck.deck?.steps ?? deck.viewpoints, deck: deck.deck, direction: deck.direction }, made.deck, made.direction) }
}

// ---- 1: a scene set or added on a published talk (methods/presentations.js keepScenes) -------------------------------

for (const style of [null, 'voyage']) test(`a scene is set and another one added on a published talk with hidden lines${style ? ', in a style' : ''}: the owner keeps every word, a visitor gets none of them, and both scenes with the next Publish`, async () => {
  const one = await talk({ style })
  await one.publish(await one.opened())
  const before = heads((await one.stored()).viewpoints), four = await one.at('Four')
  assert.ok(tells(before)); assert.equal(tells(await one.visitor()), false)
  assert.deepEqual((await one.scene(four, { turn: 40 })).saved, true)
  const { back } = await one.add(four)
  assert.equal(back.length, 1)
  const row = await one.stored(), waiting = await one.visitor()
  assert.equal(tells(waiting), false); assert.deepEqual(turns(waiting.viewpoints), [], 'visitors have it as it was published')
  assert.deepEqual(heads(row.viewpoints), before.flatMap((words) => (words === 'Four' ? ['Four', 'Four'] : [words])))
  assert.deepEqual(turns(row.viewpoints), [['Four', 40], ['Four', 40]])
  if (style) assert.deepEqual(heads(row.deck.steps), heads(row.viewpoints))
  assert.ok(tells(row.direction), 'the next style is made from these words')
  await one.publish(await one.opened())
  const out = await one.visitor()
  assert.equal(tells(out), false); assert.deepEqual(turns(out.viewpoints), [['Four', 40], ['Four', 40]])
})

test('what takes an added scene back says nothing of a hidden line, to a page or to an agent, and still works', async () => {
  for (const by of ['page', 'agent']) {
    const one = await talk(), at = await one.at('Quokka sales tripled')
    const { back } = by === 'page' ? await one.add(at) : await one.agent({ want: 'add', step: at })
    assert.equal(tells(back), false, `${by}: ${JSON.stringify(back)}`); assert.ok(back[0].was.hiddenWords?.narrative, 'hidden, not empty')
    // the step before it is written anew meanwhile: what the scene was made as is all that tells that nobody worked on it
    const deck = await one.opened(), steps = clone(deck.viewpoints); steps[at].narrative = 'Something else'; await one.update({ viewpoints: steps, updatedViewpoint: steps[at], before: deck.viewpoints[at] })
    assert.deepEqual(heads((await one.stored()).viewpoints).slice(at, at + 2), ['Something else', 'Quokka sales tripled'])
    if (by === 'page') await one.update({ addScene: back[0] }); else assert.equal((await one.agent({ want: 'undo', back })).changed, true)
    assert.deepEqual(heads((await one.stored()).viewpoints), ['One', 'Something else', 'And the merger did it', 'Four'])
  }
})

// ---- a window that has not heard of an added scene whose line is hidden ---------------------------------------------

test('a scene with a hidden line is added elsewhere: a caption written in a window that has not heard of it is saved, and the hidden one stays', async () => {
  for (const style of [null, 'voyage']) {
    const one = await talk({ style }), page = await one.opened(), k = page.viewpoints.findIndex(({ narrative }) => narrative === 'Four')
    await one.add(await one.at('Quokka sales tripled'))
    const steps = clone(page.viewpoints); steps[k].narrative = 'Four, and the reason'
    await one.update({ viewpoints: steps, updatedViewpoint: steps[k], before: page.viewpoints[k] })
    const row = await one.stored()
    for (const list of [row.viewpoints, ...(style ? [row.deck.steps] : [])]) {
      assert.deepEqual(heads(list).filter((words) => tells(words) && !/^(Zoom|#)/.test(words) || /^Four/.test(words)), ['Quokka sales tripled', 'Quokka sales tripled', 'And the merger did it', 'Four, and the reason'], String(style))
    }
  }
})

for (const composed of [true, false]) test(`the added scene has a hidden line of its own: a window from before it still saves its caption, and that line stays (${composed ? 'with' : 'without'} a direction)`, async () => {
  const one = await talk({ hidden: false }); if (!composed) await db.slatePresentations.updateOne({ _id: 'p' }, { $unset: { direction: '', style: '' } })
  const page = await one.opened(), k = page.viewpoints.findIndex(({ narrative }) => narrative === 'Four')
  const at = await one.at('Quokka sales tripled'); await one.add(at)
  const there = await one.opened(), own = clone(there.viewpoints); own[at + 1].narrative = 'Quokka sales tripled, and stayed there'
  await one.update({ viewpoints: own, updatedViewpoint: own[at + 1], before: there.viewpoints[at + 1] })
  await one.turn('tray')
  assert.equal(tells((await one.opened()).viewpoints), false)
  const steps = clone(page.viewpoints); steps[k].narrative = 'Four, and the reason'
  await one.update({ viewpoints: steps, updatedViewpoint: steps[k], before: page.viewpoints[k] })
  assert.deepEqual(heads((await one.stored()).viewpoints), ['One', 'Quokka sales tripled', 'Quokka sales tripled, and stayed there', 'And the merger did it', 'Four, and the reason'])
})

test('published from a window that has not heard of it: a visitor gets the scene, and nothing of its hidden line', async () => {
  const one = await talk(), page = await one.opened()
  await one.add(await one.at('Quokka sales tripled'))
  await one.scene((await one.at('Quokka sales tripled')) + 1, { turn: 70 })
  await one.publish(page)
  const out = await one.visitor(), { heldWords: kept, ...raw } = await one.raw()
  assert.equal(tells(out), false, JSON.stringify(out.viewpoints)); assert.equal(tells(raw.viewpoints), false); assert.ok(tells(kept))
  assert.deepEqual(out.viewpoints.map(({ lift }) => lift?.turn ?? null), [null, null, 70, null, null])
  assert.deepEqual(heads((await one.stored()).viewpoints), ['One', 'Quokka sales tripled', 'Quokka sales tripled', 'And the merger did it', 'Four'])
})

test('a scene is set while a publish is on its way, at whatever moment: it is kept, and a visitor gets it with that publish or with the next', async () => {
  for (const ticks of [0, 1, 2, 4, 8, 16, 32, 64]) {
    const one = await talk(), deck = await one.opened()
    const up = one.publish(deck)
    for (let k = 0; k < ticks; k += 1) await new Promise((go) => { setImmediate(go) })
    await Promise.all([up, one.scene(3, { turn: 55 })])
    const turned = (row) => row.viewpoints.map(({ lift }) => lift?.turn ?? null), now = await one.visitor()
    assert.ok([[null, null, null, null], [null, null, null, 55]].some((as) => String(as) === String(turned(now))), `after ${ticks}`); assert.equal(tells(now), false)
    assert.deepEqual(turned(await one.stored()), [null, null, null, 55], `after ${ticks}`)
    await one.publish(await one.opened())
    const out = await one.visitor()
    assert.deepEqual(turned(out), [null, null, null, 55], `after ${ticks}`); assert.equal(tells(out), false)
    assert.deepEqual(heads((await one.stored()).viewpoints), heads(TALK))
  }
})

// ---- 4: planned again (methods/presentations.js analyzePresentation) ---------------------------------------------------

test('a talk made without the agent is planned again after the slate has changed: a scene that has no step any more is kept, in the version before', async () => {
  const one = await talk({ hidden: false })
  await db.slates.updateOne({ _id: 'plan' }, { $unset: { creative: '' } })
  const rows = async () => (await db.slatePresentations.find({ slateShareId: 'planShare' }).toArray()).sort((a, b) => a.version - b.version)
  const plan = () => createPresentationFor({ userId: 'own', shareId: 'planShare' }), scenes = (row) => row.viewpoints.flatMap(({ lift }) => (lift?.set ? [lift.turn] : []))
  await plan()
  const [, made] = await rows(), at = made.viewpoints.findIndex(({ nodeIds }) => nodeIds.length > 1)
  assert.ok(made.automatic && at >= 0)
  // a step somebody asked to be in 3D, which is no scene set by hand, is in 3D the next time too
  const next = made.viewpoints.findIndex(({ nodeIds }, k) => k > at && nodeIds.length), raised = async () => (await rows())[1].viewpoints[next].lift
  await one.agent({ want: 'on', step: next }); const lift = await raised(); assert.ok(lift && !lift.set && !lift.off, JSON.stringify(lift))
  await plan(); assert.deepEqual(await raised(), lift)
  await meteor.call('presentations.update', me, { presentationId: made._id, marks: true, scenes: [{ step: at, notes: stepKey(made.viewpoints[at]), set: { turn: 64 } }] })
  // its step is still there: the same version, with the scene
  await plan(); assert.deepEqual((await rows()).map((row) => [row.version, scenes(row)]), [[1, []], [2, [64]]])
  // a note of that step is taken off the slate
  const off = made.viewpoints[at].nodeIds.at(-1)
  await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: nodes().filter(({ options }) => options.id !== off) } })
  await plan(); assert.deepEqual((await rows()).map((row) => [row.version, scenes(row)]), [[1, []], [2, [64]], [3, []]])
  await plan(); assert.equal((await rows()).length, 3, 'and no version more for each time after that')
})

test('a talk in a style is planned again: a scene stays on the step it was set on, not on another one over the same notes', async () => {
  const kinds = (row) => (row.deck?.steps ?? row.viewpoints).map(({ layout, deep, narrative }) => [layout, Boolean(deep), narrative])
  const one = await talk({ hidden: false })
  await db.slates.updateOne({ _id: 'plan' }, { $unset: { creative: '' } }) // (a slate with a board is planned lane by lane, in no style)
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  await one.wear('stage')
  // (a deck made without the agent is replaced where it is)
  const newest = async () => (await db.slatePresentations.find({ slateShareId: 'planShare' }).toArray()).sort((a, b) => b.version - a.version)[0]
  const before = clone(await newest()), steps = before.deck.steps
  // each step that shows the same notes as another one
  const twins = steps.flatMap((step, k) => (steps.some((other, n) => n !== k && stepKey(other) === stepKey(step)) ? [k] : []))
  assert.ok(twins.length >= 2, JSON.stringify(kinds(before)))
  let there = 0
  // as it is, and with another step over the same notes taken off: planned again, the talk has that one too
  for (const at of twins) for (const gone of [-1, ...twins.filter((n) => n !== at && stepKey(steps[n]) === stepKey(steps[at]))]) {
    const left = (list) => list.filter((_step, k) => k !== gone)
    await db.slatePresentations.deleteMany({}); await db.slatePresentations.insertOne({ ...clone(before), viewpoints: left(clone(before.viewpoints)), deck: { ...clone(before.deck), steps: left(clone(steps)) } })
    await meteor.call('presentations.update', me, { presentationId: before._id, marks: true, scenes: [{ step: at - (gone >= 0 && gone < at ? 1 : 0), notes: stepKey(steps[at]), set: { turn: 64 } }] })
    await createPresentationFor({ userId: 'own', shareId: 'planShare' })
    const { viewpoints } = await newest(), found = viewpoints.flatMap((step, k) => (step.lift?.turn === 64 ? [k] : []))
    const same = viewpoints.flatMap((step, k) => (step.layout === steps[at].layout && Boolean(step.deep) === Boolean(steps[at].deep) && stepKey(step) === stepKey(steps[at]) ? [k] : []))
    if (same.length) { there += 1; assert.ok(found.length === 1 && same.includes(found[0]), `${JSON.stringify(steps[at].layout)} at ${at}, without ${gone}, went to ${found} of ${JSON.stringify(kinds({ viewpoints }))}`) }
  }
  assert.ok(there >= 2, 'more than one kind was looked at')
})

// ---- 2: an agent wears a style (actions/presentations.mjs wearOnSlate) ------------------------------------------------

test('an agent puts a style on while its person sets a scene and writes a caption: the scene, the caption and every hidden word are in it', async () => {
  const one = await talk(), save = deps.saveCore.save
  await one.scene(0, { turn: 10 })
  let once = true
  deps.saveCore.save = async (...args) => {
    const saved = await save(...args)
    if (once) { once = false; await one.scene(3, { turn: 77 }); await one.scene(1, { turn: 20 }); const deck = await one.opened(), steps = clone(deck.viewpoints); steps[3].narrative = 'Four, and why'; await one.update({ viewpoints: steps, updatedViewpoint: steps[3], before: deck.viewpoints[3] }) }
    return saved
  }
  try { assert.equal(tells(await one.wear('neon')), false, 'the answer says nothing of it') } finally { deps.saveCore.save = save }
  const words = [...heads(TALK).slice(0, 3), 'Four, and why'], row = await one.stored(), own = (steps) => steps.filter((step) => words.includes(step.narrative ?? step.caption))
  assert.equal(row.style.id, 'neon')
  for (const steps of [row.viewpoints, row.deck.steps, row.direction.steps]) {
    assert.deepEqual(heads(own(steps)), words, 'every word is there, the hidden ones too')
    assert.deepEqual(turns(own(steps)), [['One', 10], ['Quokka sales tripled', 20], ['Four, and why', 77]])
  }
})

// ---- 3, 5, 7: a style worn by the page, and taken off again (presentations.update) -------------------------------------

test('the page wears a style and takes it off while the board hides lines: nothing hidden is written on the slate, every scene stays on its step, and every word comes back', async () => {
  const one = await talk()
  await one.scene(1, { turn: 20 }); await one.scene(2, { turn: 30 }); await one.scene(3, { turn: 40 })
  const deck = await one.opened(), worn = pageWears(await one.slate(), deck, 'neon')
  assert.equal(tells(worn.slate.nodes.filter(({ options }) => options.styleRole)), false, 'no caption, title or number of the style says it')
  assert.equal(tells([worn.deck, worn.direction]), false)
  await one.update({ style: { id: 'neon' }, deck: worn.deck, direction: worn.direction, original: worn.original })
  await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: clone(worn.slate.nodes), options: clone(worn.slate.options) } })
  let row = await one.stored()
  const own = (steps) => steps.filter((step) => heads(TALK).includes(step.narrative ?? step.caption)), ours = [['Quokka sales tripled', 20], ['And the merger did it', 30], ['Four', 40]]
  for (const steps of [row.viewpoints, row.deck.steps, row.direction.steps]) { assert.deepEqual(heads(own(steps)), heads(TALK)); assert.deepEqual(turns(own(steps)), ours) }
  // a scene set in another window since, and one more after it
  await one.add(await one.at('Four'))
  const now = await one.opened(); await one.scene(await one.at('And the merger did it'), { turn: 33 }) // (the page has not heard of this one)
  const { slate: back, presentation } = revertToOriginal((await one.slate()))
  // (the steps the page opened with, before the style: PresentSlate.jsx handleStyleRevert)
  const reverted = revertedPresentation(back, presentation, deck.viewpoints, now.viewpoints, now.deck?.steps)
  const page = heldDeck({ viewpoints: now.deck.steps, deck: now.deck, direction: now.direction }, reverted.deck, reverted.direction || now.direction)
  assert.equal(tells([page, reverted]), false)
  const answer = await one.update({ revert: { ...reverted, deck: page.deck, direction: page.direction } })
  assert.equal(answer.linesMissing, undefined)
  row = await one.stored()
  for (const steps of [row.viewpoints, row.deck.steps]) {
    assert.deepEqual(heads(steps), [...heads(TALK), 'Four'])
    assert.deepEqual(turns(steps), [['Quokka sales tripled', 20], ['And the merger did it', 33], ['Four', 40], ['Four', 40]])
  }
  assert.ok(tells(row.direction))
  await assert.rejects(one.update({ revert: { deck: { version: 4 } } }), ({ error }) => error === 'presentation-deck')
  assert.deepEqual(clone(await one.stored()).viewpoints, clone(row).viewpoints)
})

test('no style writes the words of a hidden note on the slate, also when it makes the talk itself', () => {
  const made = (hidden) => STYLE_IDS.filter((id) => tells(wearStyle({ options: { name: 'Plan' }, nodes: nodes() }, { id }, { name: 'Plan', hidden }).slate.nodes.filter(({ options }) => options.styleRole)))
  assert.ok(made(new Set()).length > 0, 'they do write what a note says'); assert.deepEqual(made(new Set(['answer'])), [])
})

test('a hidden line written by hand goes through a style and out of it with its mark: the page\'s part', () => {
  const mark = (line) => ({ hiddenWords: { narrative: line } })
  // two steps over the same notes, each with a line of its own that is hidden here
  const viewpoints = [{ nodeIds: ['a'], narrative: 'One' }, { nodeIds: ['b'], narrative: '', ...mark('m1'), hand: ['words'] }, { nodeIds: ['b'], narrative: '', ...mark('m2'), lift: { turn: 9, set: true }, hand: ['words'] }]
  const sent = { version: 5, steps: [{ layout: 'title', nodeIds: ['a', 'b'], narrative: 'Plan' }, { layout: 'group', nodeIds: ['a'], narrative: 'One' }, { layout: 'group', nodeIds: ['b'], narrative: 'The style\'s own words' }] }
  const { deck } = heldDeck({ viewpoints }, sent)
  assert.deepEqual(deck.steps.map(({ narrative, hiddenWords }) => [narrative, hiddenWords?.narrative ?? null]), [['Plan', null], ['One', null], ['', 'm1'], ['', 'm2']])
  assert.equal(deck.steps[3].lift.turn, 9)
  // and in what the page itself keeps of a caption it wrote over one: the mark goes with the line it stood for
  const row = { viewpoints, deck: { steps: clone(viewpoints) }, direction: { steps: viewpoints.map(({ nodeIds, narrative, hiddenWords }) => ({ nodeIds, caption: narrative, ...(hiddenWords && { hiddenWords: { caption: hiddenWords.narrative } }) })) } }
  const steps = clone(viewpoints); steps[1].narrative = 'Written anew'
  const look = heldLook(row, steps)
  assert.deepEqual(look.direction.steps.map(({ caption, hiddenWords }) => [caption, hiddenWords?.caption ?? null]), [['One', null], ['Written anew', null], ['', 'm2']])
  assert.deepEqual(withoutMarks(look.deck.steps[2]).narrative, ''); assert.equal(look.deck.steps[2].hiddenWords.narrative, 'm2')
  // an added scene is still as it was made, also when the step before it says something else by now
  const more = { ...row, ...withSceneAfter(row, 1) }, was = madeAs(more, 2)
  assert.equal(was.hiddenWords.narrative, 'm1')
  for (const list of [more.viewpoints, more.deck.steps]) { list[1] = { ...list[1], narrative: 'Written anew' }; delete list[1].hiddenWords }
  assert.equal(workedOn(more, 2, was), false); assert.equal(workedOn(more, 2, { ...was, hiddenWords: { narrative: 'other' } }), true)
})

// ---- 6, 10: followers, and a signed-off slate -------------------------------------------------------------------------

test('people who follow are sent a look with no mark of a hidden line in it', async () => {
  const one = await talk(), { direction, style } = await one.opened()
  assert.ok(JSON.stringify(direction).includes('hiddenWords'), 'the owner\'s page has them')
  const sent = lookToFollow({ direction, style }, true)
  assert.deepEqual([sent.style, sent.stage, JSON.stringify(sent).includes('hiddenWords'), sent.direction.steps.length], [style, true, false, TALK.length])
  // nor the names of steps, or who chose what of a scene
  const named = lookToFollow({ direction: { ...direction, steps: [{ sid: 's1', hand: { time: true }, nodeIds: ['a'], lift: { turn: 20, set: ['turn'], auto: true, chosen: '3d' } }] }, style }).direction.steps
  assert.deepEqual(named, [{ nodeIds: ['a'], lift: { turn: 20 } }])
  assert.deepEqual([lookToFollow(null, true), 'stage' in lookToFollow({ direction, style })], [{}, false])
})

test('a signed-off slate keeps its fingerprint when the same style is worn again, and a maker\'s own words are in it only where asked for', () => {
  const slate = { shareId: 's', options: { name: 'Plan' }, nodes: nodes() }, worn = () => ({ ...slate, ...clone(wearStyle(clone(slate), { id: 'calm' }, { ambient: true }).slate) })
  const [a, b] = [worn(), worn()]
  assert.ok(a.options.style.mark && a.options.style.mark !== b.options.style.mark, 'each time it is worn leaves a mark of its own')
  assert.equal(canonicalSlate(a).hash, canonicalSlate(b).hash)
  const asked = clone(a); for (const key of MAKERS_WORDS) asked.options[key] = 'Draw the merger'
  assert.deepEqual([canonicalSlate(asked).hash === canonicalSlate(a).hash, /Draw the merger/.test(canonicalSlate(asked, { makersWords: true }).text)], [true, true])
})
