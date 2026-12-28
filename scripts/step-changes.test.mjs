// Which steps a presentation has, changed by hand (step-changes.mjs): several taken off with one way back, one more on the
// notes a person chose, other notes on a step. In every form of the row, on the page and as the server keeps it, where what
// went stays for the server alone.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/step-changes.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { GONE_STEPS } from '../web/app/imports/api/common/presentation-private.mjs'
import { STEPS_MOST } from '../web/app/imports/api/common/presentation-lift.mjs'
import { changeSteps, keptBack, keptGone } from '../web/app/imports/api/common/step-changes.mjs'
import { keepNotes, notesForSteps, stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { stepId } from '../web/app/imports/api/common/step-ids.mjs'
import { cameraDeck, isBakedDeck, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { needsPlan } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { asStored, createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { db } = meteor, me = { userId: 'own' }

const note = (id, text, xPos, yPos) => ({ options: { id, text, xPos, yPos, width: 200, height: 80 }, relationships: { associations: [] } })
const NOTES = [note('a', 'Sow', 5000, 5000), note('b', 'Water', 5300, 5000), note('c', 'Reap', 5600, 5000), note('d', 'Bake', 5900, 5000)]
const slate = () => ({ options: { name: 'Bread' }, nodes: structuredClone(NOTES) })
const step = (sid, nodeIds, narrative, more = {}) => ({ sid, nodeIds, narrative, duration: 3000, ...more })
const plain = () => ({ viewpoints: [step('one', ['a', 'b', 'c', 'd'], 'All of it'), step('two', ['a'], 'First', { lift: { turn: 20, set: true } }), step('three', ['b'], 'Then'), step('four', ['c'], 'At last'), step('five', ['d'], 'Bread')] })
const about = (row, ...at) => at.map((k) => ({ step: k, sid: row.viewpoints[k].sid, notes: stepKey(row.viewpoints[k]) }))
const look = (ids) => cameraDeck(slate(), [{ nodeIds: ids }]).steps[0]
const names = (list) => list.map(stepId)
const does = (row, change, kept) => { const was = structuredClone(row), got = changeSteps(row, change, kept); assert.deepEqual(row, was, 'the row given stays as it is'); return { ...got, row: { ...row, ...got.set } } }

test('several steps go with one change, and one Undo brings them back where they were, with what they said and how they were seen', () => {
  const row = { ...plain(), speakerNotes: null }
  row.speakerNotes = keepNotes(row.viewpoints, ['', 'Ask Mia', '', 'Slowly', ''])
  const off = does(row, { take: { id: 'g', steps: about(row, 1, 3) } })
  assert.deepEqual([names(off.row.viewpoints), off.step], [['one', 'three', 'five'], 1])
  assert.deepEqual(notesForSteps(off.row.viewpoints, off.row.speakerNotes), ['', '', ''])
  // somebody wrote on another step, moved one and added one since: that stays
  const since = { ...off.row, viewpoints: [off.row.viewpoints[0], { ...off.row.viewpoints[2], narrative: 'Fresh bread' }, step('new', ['c'], 'New'), off.row.viewpoints[1]] }
  const back = does(since, { put: 'g' }, off.gone)
  assert.deepEqual([...names(back.row.viewpoints)].sort(), ['five', 'four', 'new', 'one', 'three', 'two'])
  assert.deepEqual([back.row.viewpoints.find(({ sid }) => sid === 'five').narrative, back.row.viewpoints[1]], ['Fresh bread', row.viewpoints[1]])
  // with nothing done since, the row is the one it was
  assert.deepEqual(does(off.row, { put: 'g' }, off.gone).row, row)
})

test('at least one step stays, and a step another window has taken off is not taken for its neighbor', () => {
  const row = plain()
  assert.equal(changeSteps(row, { take: { id: 'g', steps: about(row, 0, 1, 2, 3, 4) } }).problem, 'last_step')
  const one = does(row, { take: { id: 'g', steps: about(row, 0, 1, 3, 4) } })
  assert.deepEqual(names(one.row.viewpoints), ['three'], 'start with one step')
  assert.deepEqual(names(does(one.row, { put: 'g' }, one.gone).row.viewpoints), names(row.viewpoints))
  assert.equal(changeSteps(one.row, { take: { id: 'h', steps: about(row, 3) } }).problem, 'presentation_changed')
  assert.equal(changeSteps(row, { put: 'x' }).problem, 'nothing_kept')
})

test('one more step on just the notes a person chose, and its Undo, which leaves it once somebody has written on it', () => {
  const row = plain(), made = does(row, { make: { id: 'm', ...about(row, 2)[0], as: 'fresh', nodeIds: ['a', 'd'], look: look(['a', 'd']), lift: { turn: -30 } } })
  assert.deepEqual([names(made.row.viewpoints), made.step], [['one', 'two', 'three', 'fresh', 'four', 'five'], 3])
  const { nodeIds, narrative, lift } = made.row.viewpoints[3]
  assert.deepEqual([nodeIds, narrative, lift], [['a', 'd'], '', { turn: -30 }])
  assert.deepEqual(does(made.row, { put: 'm' }, made.gone).row.viewpoints, row.viewpoints)
  const written = { ...made.row, viewpoints: made.row.viewpoints.map((one) => (one.sid === 'fresh' ? { ...one, narrative: 'From field to table' } : one)) }
  assert.equal(changeSteps(written, { put: 'm' }, made.gone).problem, 'step_worked_on')
  assert.equal(changeSteps(row, { make: { id: 'm', ...about(row, 2)[0], as: 'x', nodeIds: [], look: null } }).problem, 'no_notes')
  const full = { viewpoints: Array.from({ length: STEPS_MOST }, (_one, k) => step(`s${k}`, ['a'], '')) }
  assert.equal(changeSteps(full, { make: { id: 'm', ...about(full, 0)[0], as: 'x', nodeIds: ['b'] } }).problem, 'too_many_steps')
})

test('a step shows other notes: its words, its time and its angle stay, and Undo shows the ones before', () => {
  const row = plain(), shown = does(row, { show: { id: 's', ...about(row, 1)[0], nodeIds: ['c', 'd'], look: look(['c', 'd']) } })
  assert.deepEqual(shown.row.viewpoints[1], { ...row.viewpoints[1], nodeIds: ['c', 'd'] })
  assert.deepEqual(does(shown.row, { put: 's' }, shown.gone).row, row)
  const other = does(shown.row, { show: { id: 't', ...about(shown.row, 1)[0], nodeIds: ['b'], look: look(['b']) } })
  assert.equal(changeSteps(other.row, { put: 's' }, shown.gone).problem, 'presentation_changed', 'somebody showed others there since')
})

test('in a style, every form of the presentation has the same steps: its deck, its direction and what plays', () => {
  const worn = wearStyle(slate(), 'editorial', { name: 'Bread' }), { deck, direction } = worn
  assert.ok(isBakedDeck(deck))
  const own = deck.steps.map((one, k) => ({ ...one, sid: `k${k}` })), row = { deck: { ...deck, steps: own }, direction: { ...direction, steps: direction.steps.map((one, k) => ({ ...one, sid: own.find((each) => JSON.stringify(each.nodeIds) === JSON.stringify(one.nodeIds))?.sid ?? `d${k}` })) }, viewpoints: own.map(({ sid, nodeIds, narrative, duration }) => ({ sid, nodeIds, narrative, duration })) }
  const ids = ['a', 'c'], made = does(row, { make: { id: 'm', ...about(row, 1)[0], as: 'fresh', nodeIds: ids, look: look(ids) } })
  assert.deepEqual(names(made.row.deck.steps), names(made.row.viewpoints)); assert.ok(names(made.row.direction.steps).includes('fresh'))
  const fresh = made.row.deck.steps.find(({ sid }) => sid === 'fresh')
  assert.deepEqual([fresh.box, fresh.lit, fresh.nodeIds, fresh.own], [look(ids).box, ids, ids, []], 'framed as the slate stands')
  assert.deepEqual(does(made.row, { put: 'm' }, made.gone).row, row)
  const off = does(row, { take: { id: 'g', steps: about(row, 1, 2) } })
  assert.deepEqual(names(off.row.deck.steps), names(off.row.viewpoints)); assert.deepEqual(does(off.row, { put: 'g' }, off.gone).row, row)
  // the slate wears another style since: a frame made for the one before is not put into it
  assert.equal(changeSteps({ ...off.row, deck: { ...off.row.deck, style: { id: 'calm' } } }, { put: 'g' }, off.gone).problem, 'other_style')
})

test('what was taken off is kept for the last fifty changes, and never more than so much of it', () => {
  let list = []
  for (let k = 0; k < 60; k += 1) list = keptGone(list, { id: `g${k}`, kind: 'take' })
  assert.deepEqual([list.length, list[0].id, list.at(-1).id], [50, 'g10', 'g59'])
  assert.deepEqual(keptGone([{ id: 'big', before: 'x'.repeat(390_000) }], { id: 'next', before: 'y'.repeat(30_000) }).map(({ id }) => id), ['next'])
})

beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.users.insertMany(['own', 'other'].map((_id) => ({ _id, orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }] })))
  await db.slates.insertOne({ _id: 'bread', shareId: 'breadShare', userId: 'own', orgId: 'A', revision: 1, ...slate(), options: { name: 'Bread', isPrivate: true } })
  await createPresentationFor({ userId: 'own', shareId: 'breadShare' })
  await db.slatePresentations.updateMany({}, { $set: { ...plain(), automatic: true, style: null, direction: null, presentationData: JSON.parse(JSON.stringify(slateLayout(slate()).layout)) }, $unset: { deck: '' } })
})
const stored = async () => asStored(await db.slatePresentations.findOne({}))
const update = async (steps, who = me) => meteor.call('presentations.update', who, { presentationId: (await db.slatePresentations.findOne({}))._id, steps })

test('the server keeps it: steps off and back again whole, the plan is its owner\'s from then on, and what went is told to nobody', async () => {
  const before = (await stored()).viewpoints
  assert.deepEqual(await update({ take: { id: 'g', steps: about(await stored(), 1, 3) } }), { saved: true })
  const row = await db.slatePresentations.findOne({})
  assert.deepEqual([names(row.viewpoints), row.automatic, row.viewpointsManuallyChanged.deleted.map(({ nodeIds }) => nodeIds), row[GONE_STEPS].map(({ id }) => id)], [['one', 'three', 'five'], false, [['a'], ['c']], ['g']])
  assert.equal(needsPlan(row, slateLayout(slate()).layout), false, 'no new plan is made over it')
  const opened = await meteor.call('presentations.load', me, { slate: { shareId: 'breadShare', name: 'Bread' } }), listed = await meteor.call('presentations.forPlayer', me, { slateShareId: 'breadShare', asPublished: false })
  for (const one of [opened, listed]) assert.doesNotMatch(JSON.stringify(one), /goneSteps|At last/)
  assert.deepEqual(await update({ put: 'g' }), { saved: true })
  const now = await db.slatePresentations.findOne({})
  assert.deepEqual([now.viewpoints, now[GONE_STEPS]], [before, [{ id: 'g', back: true }]], 'of what is back only the name of its change stays')
  await assert.rejects(update({ put: 'never' }), (error) => error.error === 'nothing_kept')
})

// The connection broke after the server wrote and before its answer came: Meteor sends the call once more by itself.
test('a change that arrives twice is made once, is answered as made both times, and is still taken back whole', async () => {
  const first = await stored(), [, two, three] = about(first, 0, 1, 2)
  const twice = async (steps) => {
    assert.deepEqual(await update(steps), { saved: true })
    const once = await db.slatePresentations.findOne({})
    assert.deepEqual(await update(steps), { saved: true }, JSON.stringify(steps))
    assert.deepEqual(await db.slatePresentations.findOne({}), once, 'the second one writes nothing')
    return once
  }
  for (const [change, made] of [
    [{ take: { id: 'g', steps: about(first, 1, 3) } }, (row) => assert.deepEqual(names(row.viewpoints), ['one', 'three', 'five'])],
    [{ make: { id: 'm', ...three, as: 'fresh', nodeIds: ['a', 'd'], look: look(['a', 'd']) } }, (row) => assert.deepEqual(names(row.viewpoints), ['one', 'two', 'three', 'fresh', 'four', 'five'])],
    [{ show: { id: 's', ...two, nodeIds: ['d'], look: look(['d']) } }, (row) => assert.deepEqual(row.viewpoints[1].nodeIds, ['d'])],
  ]) {
    made(await twice(change))
    assert.deepEqual((await twice({ put: Object.values(change)[0].id })).viewpoints, first.viewpoints)
  }
  // one that arrives late, once its Undo was made, brings nothing back
  assert.deepEqual(await update({ take: { id: 'g', steps: about(first, 1, 3) } }), { saved: true })
  assert.deepEqual((await stored()).viewpoints, first.viewpoints)
})

test('the names of what was taken back are few, take nothing from what can be taken back, and are told to nobody', async () => {
  let list = [{ id: 'kept', kind: 'take' }]
  for (let k = 0; k < 60; k += 1) list = keptBack(keptGone(list, { id: `g${k}`, kind: 'take' }), `g${k}`)
  assert.deepEqual([list.length, list.at(-1).id, list.at(-2)], [21, 'kept', { id: 'g59', back: true }])
  for (let k = 0; k < 60; k += 1) list = keptGone(list, { id: `h${k}`, kind: 'take' })
  assert.deepEqual([list.filter(({ back }) => !back).length, list.length], [50, 70])
})

test('the server takes one more step and other notes, makes a frame safe, and takes nothing else', async () => {
  const [, , three] = about(await stored(), 0, 1, 2)
  await update({ make: { id: 'm', ...three, as: 'fresh', nodeIds: ['a', 'd'], look: { ...look(['a', 'd']), secret: 'x' }, lift: { turn: 9999, tilt: 30 } } })
  let row = await db.slatePresentations.findOne({})
  assert.deepEqual([names(row.viewpoints), row.viewpoints[3].nodeIds], [['one', 'two', 'three', 'fresh', 'four', 'five'], ['a', 'd']]); assert.doesNotMatch(JSON.stringify(row), /secret|9999/)
  await update({ show: { id: 's', ...about(row, 1)[0], nodeIds: ['d'], look: look(['d']) } })
  row = await db.slatePresentations.findOne({})
  assert.deepEqual([row.viewpoints[1].nodeIds, row.viewpoints[1].narrative, row.viewpoints[1].lift], [['d'], 'First', { turn: 20, set: true }])
  for (const bad of [{}, { take: { id: 'x', steps: [{ step: 'one', notes: '' }] } }, { make: { id: 'x', ...three, nodeIds: [{ $gt: '' }] } }, { take: { steps: [three] } }, { put: { $ne: 'g' } }]) await assert.rejects(update(bad), JSON.stringify(bad))
  await assert.rejects(update({ take: { id: 'g', steps: [three] } }, { userId: 'other' }), (error) => error.error === 'presentation-not-found')
  assert.deepEqual((await db.slatePresentations.findOne({})).viewpoints, row.viewpoints)
})
