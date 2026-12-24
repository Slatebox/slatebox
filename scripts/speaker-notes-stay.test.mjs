// A presenter's speaker notes stay with their steps, whatever becomes of the notes those steps show: a card moves to another
// lane, a note comes to the slate or leaves it, a step moves. Through the real methods, over a database in memory.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { keepNotes, notesForSteps, notesMoved } from '../web/app/imports/api/common/speaker-notes.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { presentationsSetNotes } = await import('../web/app/server/actions/presentations.mjs')
const { addToStep } = await import('../web/app/server/rooms/steps.mjs')

const { db } = meteor, me = { userId: 'own' }
const page = (method, args) => meteor.call(`presentations.${method}`, me, args)
const all = ['lane-now', 'lane-next', 'card-a', 'card-b', 'plan', 'why']
const step = (nodeIds, narrative) => ({ nodeIds, narrative, duration: 3000 })
const STEPS = [step(all, 'Welcome'), step(['lane-now', 'card-a', 'card-b'], 'Now'), step(['lane-next'], 'Next'), step(['plan'], 'The plan'), step(all, 'Thank you')]
const SAID = ['Smile first', 'Start with Mia\'s card', 'Two weeks', '', 'Ask for questions']
const with_ = (steps, change) => steps.map((one, i) => ({ ...one, nodeIds: change(one.nodeIds, i) }))
const moved = (steps) => with_(steps, (ids) => (ids.length > 5 ? ids : ids.includes('lane-now') ? ['lane-now', 'card-b'] : ids.includes('lane-next') ? ['lane-next', 'card-a'] : ids))
const added = (steps) => with_(steps, (ids) => (ids.length > 5 ? [...ids, 'late'] : ids))
await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
await db.organizations.insertOne({ _id: 'A', name: 'A' })
const later = globalThis.setTimeout
globalThis.setTimeout = (fn, wait, ...more) => (wait === 100 && /renderShareCard/.test(String(fn)) ? later(() => {}, 0) : later(fn, wait, ...more))

const ready = async () => {
  await db.slates.deleteMany({}); await db.slatePresentations.deleteMany({})
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: [...all, 'late'].map((id, i) => ({ options: { id, text: id, xPos: i * 250, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } })) })
  await db.slatePresentations.insertOne({ _id: 'deck', slateShareId: 'planShare', userId: 'own', orgId: 'A', version: 1, automatic: false, name: 'Plan', viewpoints: STEPS, speakerNotes: keepNotes(STEPS, SAID), viewpointsManuallyChanged: { deleted: [], updated: [] } })
}
const said = async () => { const row = await db.slatePresentations.findOne({ _id: 'deck' }); return notesForSteps(row.viewpoints, row.speakerNotes) }
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="plan"><text>Plan</text></g></svg>'
const save = (viewpoints) => page('update', { presentationId: 'deck', viewpoints, updatedViewpoint: viewpoints[3] })
const reworded = (steps) => steps.map((one, i) => (i === 3 ? { ...one, narrative: 'Our plan' } : one))

test('a card moved to another lane, then another step is saved: every step keeps its notes', async () => {
  await ready(); await save(reworded(moved(STEPS))); assert.deepEqual(await said(), SAID)
  // and they are kept for good, not only shown: the next note written drops what fits no step
  await presentationsSetNotes.handler(me, { shareId: 'planShare', presentationId: 'deck', notes: [{ step: 3, text: 'Slowly' }] }, { deps, now: () => 1, resource: await db.slates.findOne({}) })
  assert.deepEqual(await said(), SAID.with(3, 'Slowly'))
})
test('a note added to the slate, which the first and the last step show too: both keep their own', async () => {
  await ready(); await save(reworded(added(STEPS))); assert.deepEqual(await said(), SAID)
  const { viewpoints } = await db.slatePresentations.findOne({}); await save(with_(viewpoints, (ids) => ids.filter((id) => id !== 'why' && id !== 'late'))); assert.deepEqual(await said(), SAID, 'and one taken off it')
})
test('published after a card moved and a note came', async () => {
  await ready(); await page('publish', { slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', viewpoints: added(moved(STEPS)), manualViewpointChanges: { deleted: [], updated: [] } })
  assert.equal((await db.slatePresentations.findOne({})).isPublished, true); assert.deepEqual(await said(), SAID)
})
test('a room\'s note joins a step', async () => {
  await ready(); const deck = await deps.latestPresentation('planShare', 'own'); await addToStep(deps, { slate: await db.slates.findOne({}), deck, stepIndex: 2, add: ['late'] }); assert.deepEqual(await said(), SAID)
})
test('the same steps in another order, or one less: the first and the last never swap', async () => {
  const [a, b, c, d, e] = STEPS
  await ready(); await save([e, b, c, d, a]); assert.deepEqual(await said(), [SAID[4], SAID[1], SAID[2], '', SAID[0]])
  await ready(); await page('update', { presentationId: 'deck', viewpoints: [b, c, d, e], deletedViewpoint: a }); assert.deepEqual(await said(), [SAID[1], SAID[2], '', SAID[4]])
  await ready(); await page('update', { presentationId: 'deck', viewpoints: [a, c, d, e], deletedViewpoint: b }); assert.deepEqual(await said(), [SAID[0], SAID[2], '', SAID[4]], 'a step taken out takes only its own')
})
test('a step taken out: no other step says its words, now or later, and it has them when it comes back', async () => {
  const [a, b, c, d] = STEPS, silent = async (said) => { await db.slatePresentations.updateOne({ _id: 'deck' }, { $set: { speakerNotes: keepNotes(STEPS, said) } }) }, without = (steps, gone) => page('update', { presentationId: 'deck', viewpoints: steps, deletedViewpoint: gone })
  // (the last step shows the same notes as the first, and has no words of its own)
  await ready(); await silent(['Smile first', '', '', '', '']); await without(STEPS.slice(1), a); assert.deepEqual(await said(), ['', '', '', ''])
  await ready(); await without(STEPS.slice(1), a); await without([c, d, STEPS[4]], b); assert.deepEqual(await said(), [SAID[2], '', SAID[4]])
  await ready(); await without([a, c, d, STEPS[4]], b); await save(STEPS); assert.deepEqual(await said(), SAID)
})
test('notes written while the steps are being saved stay', async () => {
  await ready(); const write = (index, text) => presentationsSetNotes.handler(me, { shareId: 'planShare', presentationId: 'deck', notes: [{ step: index, text }] }, { deps, now: () => 1, resource: null })
  await Promise.all([save(reworded(moved(STEPS))), write(3, 'Slowly')]); assert.equal((await said())[3], 'Slowly'); assert.equal((await said())[1], SAID[1])
})
test('random decks and changes: no step ever says another\'s words, and none falls silent', () => {
  let a = 7; const random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  for (let run = 0; run < 2000; run += 1) {
    let id = 0; const lanes = ['lane-1', 'lane-2', 'lane-3'], cards = ['card-1', 'card-2', 'card-3', 'card-4'], notes = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6']
    const build = (at, ids) => [['w', () => ids], ...lanes.map((lane, i) => [lane, () => [lane, ...cards.filter((_, k) => at[k] === i)]]), ...['n1', 'n2'].map((one) => [one, () => [one]]), ['z', () => ids]].map(([who, show]) => ({ ...step(show(), `line of ${who}`), who }))
    let at = cards.map(() => Math.floor(random() * 3)), ids = [...lanes, ...cards, ...notes], steps = build(at, ids), own = Object.fromEntries(steps.map(({ who }) => [who, random() < 0.6 ? `says ${who}` : ''])), kept = keepNotes(steps, steps.map(({ who }) => own[who]))
    for (let n = 0; n < 5; n += 1) {
      if (random() < 0.5) at = at.map((lane) => (random() < 0.5 ? Math.floor(random() * 3) : lane)); else { id += 1; ids = random() < 0.6 ? [...ids, `new${id}`] : ids.filter((one) => one !== `new${id - 1}`) }
      const fresh = new Map(build(at, ids).map((one) => [one.who, one])), next = steps.map(({ who }) => fresh.get(who))
      if (random() < 0.3) { const [one] = next.splice(Math.floor(random() * next.length), 1); next.splice(Math.floor(random() * next.length), 0, one) }
      if (random() < 0.2 && next.length > 3) next.splice(Math.floor(random() * next.length), 1)
      kept = notesMoved(steps, next, kept); steps = next
      assert.deepEqual(notesForSteps(steps, kept), steps.map(({ who }) => own[who]), `run ${run}, change ${n}`)
    }
  }
})
