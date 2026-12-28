// A presentation that put on its style before its steps had names (original-names.mjs): the slate's original of it names none.
// Taking the style off has to give the same presentation as for one whose steps were always named, whatever was done meanwhile;
// opening it changes nothing, and nobody but its owner is told the names.
//   node --import ./scripts/enterprise-resolve.mjs --test scripts/original-names.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { cleanLift, heldDeck, oneTalk } from '../web/app/imports/api/common/presentation-lift.mjs'
import { namesForOriginal, originalNamed } from '../web/app/imports/api/common/original-names.mjs'
import { notesForSteps, stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'
import { cameraDeck, revertedPresentation, revertToOriginal } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { deckFor } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { asStored } = await import('../web/app/server/methods/presentations.js')
const { wearDeckOnSlate } = await import('../web/app/server/methods/presentationDeck.mjs')
const { deps } = await import('../web/app/server/actions/mount.js')
const { presentationsSetNotes } = await import('../web/app/server/actions/presentations.mjs')
const { db } = meteor, me = { userId: 'own' }, person = { kind: 'user', userId: 'own', isAnonymous: false }
const clone = (value) => JSON.parse(JSON.stringify(value))
const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
const stepsOf = (row) => (row?.deck?.steps?.length ? row.deck.steps : row.viewpoints)
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#fff"/></svg>'

const nameless = (value) => JSON.parse(JSON.stringify(value), (key, part) => { if (key !== 'sid') return part })
/**
 * One presentation in a style. named: its steps had their names when it put the style on, as in every one styled since.
 * again: it had a style before and took it off, so its original has a deck too, beside the direction it was planned with.
 */
async function styled(plan, { named, again }) {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  const slate = { _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: Array.from({ length: 10 }, (_no, k) => note(`n${k}`, `Topic number ${k}`, (k % 4) * 300, Math.floor(k / 4) * 260)) }
  const { layout } = slateLayout(slate), steps = plan.map(([caption, ...ids]) => ({ layout: 'group', nodeIds: ids.map((id) => `n${id}`), caption }))
  let row = { _id: 'p', slateShareId: 'planShare', userId: 'own', orgId: 'A', author: 'own', version: 1, updated: 10, timestamp: 10, name: 'Plan', presentationData: layout }
  const made = deckFor(typeof layout === 'string' ? JSON.parse(layout) : clone(layout), { direction: { title: 'Plan', style: { id: 'calm' }, steps }, style: { id: 'calm' }, name: 'Plan' })
  Object.assign(row, clone({ viewpoints: made.deck.steps, direction: made.direction, style: { id: 'calm' }, ...(again && { deck: cameraDeck(slate, made.deck.steps) }) }))
  if (named) row = clone({ ...row, ...oneTalk(row) })
  const worn = wearDeckOnSlate(clone(slate), clone(row), { id: 'voyage' })
  const kept = { ...row, ...worn.change }
  await db.slates.insertOne((named ? clone : nameless)(worn.slate)); await db.slatePresentations.insertOne((named ? clone : nameless)(kept))
  const raw = () => db.slatePresentations.findOne({ _id: 'p' }), stored = async () => asStored(await raw()), list = async () => clone(stepsOf(await stored()))
  const update = (what) => meteor.call('presentations.update', me, clone({ presentationId: 'p', marks: true, ...what }))
  const place = (steps_, words, nth = 0) => steps_.flatMap((step, k) => (step.narrative === words ? [k] : []))[nth]
  const player = async () => clone((await meteor.call('presentations.forPlayer', me, { slateShareId: 'planShare', asPublished: false })).presentations[0])
  const opened = await player()
  return {
    raw, player,
    slate: () => db.slates.findOne({ _id: 'plan' }),
    async write(words, next, { to = null, time = null } = {}) {
      const now = await list(), k = place(now, words), [one] = now.splice(k, 1), before = clone(one)
      if (next) one.narrative = next
      if (time) one.duration = time
      now.splice(to ?? k, 0, one)
      await update({ viewpoints: now, updatedViewpoint: { ...one, at: to ?? k, ...(to != null && to !== k && { after: now[to - 1]?.sid ?? null }) }, before })
    },
    async remove(words) { const now = await list(), k = place(now, words), [gone] = now.splice(k, 1); await update({ viewpoints: now, deletedViewpoint: { ...gone, at: k } }) },
    async turn(words, turn) { const now = await list(), k = place(now, words); await update({ scenes: [{ step: k, sid: now[k].sid, notes: stepKey(now[k]), set: { turn } }] }) },
    async speak(words, text) { await presentationsSetNotes.handler(person, { shareId: 'planShare', notes: [{ step: place(await list(), words), text }] }, { deps, now: () => 20, resource: await db.slates.findOne({ _id: 'plan' }) }) },
    where: async (words) => place(await list(), words),
    publish: async () => meteor.call('presentations.publish', me, clone({ marks: true, slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: layout, viewpoints: await list(), direction: (await stored()).direction, style: (await stored()).style })),
    /** As the page takes the style off, with the names it was opened with. → the steps, each with its notes, time, scene and what is said there */
    async takeOff() {
      const mine = await player(), { slate: back, presentation } = revertToOriginal(clone(await db.slates.findOne({ _id: 'plan' })))
      assert.deepEqual(mine.originalNames, opened.originalNames, 'the names are the same ones before and after the first save')
      const was = revertedPresentation(back, originalNamed(presentation, opened.originalNames), mine.viewpoints, stepsOf(mine), mine.deck?.steps)
      const held = heldDeck({ viewpoints: stepsOf(mine), deck: mine.deck, direction: mine.direction }, was.deck, was.direction || mine.direction || null)
      await update({ revert: { ...was, ...held } })
      const now = await stored(), told = notesForSteps(now.viewpoints, now.speakerNotes)
      return stepsOf(now).map((step, k) => [step.narrative ?? '', [step.nodeIds].flat().join(' '), step.duration ?? 3200, cleanLift(step.lift)?.turn ?? null, told[k] ?? ''].join(' | '))
    },
  }
}

// words, notes: two steps over the same notes, and two with the same words
const PLAN = [['One', 0, 1], ['Two', 2, 3], ['Three', 2, 3], ['Same', 4, 5], ['Same', 6, 7], ['Last', 8, 9]]
const DONE = {
  'like steps have each other’s words, a time and a scene of their own': async (p) => { await p.turn('Three', 30); await p.write('Two', 'x', { time: 9000 }); await p.write('Three', 'Two'); await p.write('x', 'Three'); await p.speak('Two', 'say two') },
  'the first of two like steps is gone': async (p) => { await p.remove('Two'); await p.write('Three', 'Two') },
  'a step is gone and another stands in its place': async (p) => { await p.write('Last', null, { to: await p.where('Two') }); await p.remove('Two') },
  'one of two with the same words is gone': async (p) => { await p.remove('Same') },
  'the first of two like steps has other words and stands after the other': async (p) => { await p.speak('Three', 'say three'); await p.write('Two', 'Second thoughts', { to: await p.where('Last') }) },
  'like steps changed places': async (p) => { await p.speak('Two', 'say two'); await p.write('Three', null, { to: await p.where('Two') }) },
  'nothing was done': async () => {},
}
for (const again of [false, true]) for (const [what, act] of Object.entries(DONE)) {
  test(`${again ? 'styled again' : 'planned'}, styled before steps had names, ${what}: taking the style off gives what it gives with names from the start`, async () => {
    const always = await styled(PLAN, { named: true, again })
    await act(always)
    const want = await always.takeOff()
    const before = await styled(PLAN, { named: false, again })
    await act(before)
    assert.deepEqual(await before.takeOff(), want)
  })
}

for (const [what, act] of Object.entries(DONE)) test(`a look the server kept whole goes back with the names too: ${what}`, async () => {
  // (the names of its direction as the page sends them, had the server kept nothing)
  const names = async (kept) => {
    const p = await styled(PLAN, { named: false, again: true })
    await act(p)
    const { slate: back, presentation } = revertToOriginal(clone(await p.slate())), mine = await p.player()
    assert.ok(presentation.id && presentation.direction.steps.length)
    if (kept) await db.slatePresentations.updateOne({ _id: 'p' }, { $set: { beforeStyle: { id: presentation.id, style: presentation.style, direction: clone(presentation.direction), viewpoints: null, steps: clone(presentation.deck?.steps ?? null) } } })
    const was = revertedPresentation(back, originalNamed(presentation, mine.originalNames), mine.viewpoints, stepsOf(mine), mine.deck?.steps)
    await meteor.call('presentations.update', me, clone({ presentationId: 'p', marks: true, revert: { ...was, original: presentation.id } }))
    const { direction, deck } = await p.raw()
    return { direction: direction.steps.map(({ sid, caption }) => [sid, caption]), deck: deck.steps.map(({ sid, narrative }) => [sid, narrative]) }
  }
  assert.deepEqual(await names(true), await names(false))
})

test('opening it writes nothing; the first save keeps the names, and no save after it changes them', async () => {
  const p = await styled(PLAN, { named: false, again: true }), was = [JSON.stringify(await p.raw()), JSON.stringify(await p.slate())]
  const given = (await p.player()).originalNames
  assert.ok(given?.deck.some(Boolean) && given.direction.some(Boolean), 'whoever opens it gets the names')
  await meteor.call('presentations.load', me, { slate: { shareId: 'planShare', name: 'Plan' } })
  assert.deepEqual([JSON.stringify(await p.raw()), JSON.stringify(await p.slate())], was)
  await p.write('Two', 'Second')
  assert.deepEqual((await p.raw()).originalNames, given)
  await p.remove('Three'); await p.write('Last', null, { to: 1 })
  assert.deepEqual((await p.raw()).originalNames, given)
  assert.equal(JSON.stringify(await p.slate()), was[1], 'the slate is not written')
})

test('publishing is a first save too, and a visitor is told no names; they say nothing of the words', async () => {
  const p = await styled(PLAN, { named: false, again: true }), given = (await p.player()).originalNames
  await p.publish()
  const kept = (await p.raw()).originalNames
  assert.deepEqual(kept, given)
  assert.doesNotMatch(JSON.stringify(kept), /One|Two|Three|Same|Last|Topic/)
  const { presentation } = await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })
  assert.ok(presentation.viewpoints.length)
  assert.equal('originalNames' in presentation, false)
})

test('one styled since needs none, and names go on no other original', async () => {
  const p = await styled(PLAN, { named: true, again: true })
  assert.equal('originalNames' in await p.player(), false)
  await p.write('Two', 'Second')
  assert.equal('originalNames' in await p.raw(), false)
  const steps = [{ nodeIds: ['a'], narrative: 'A' }, { nodeIds: ['b'], narrative: 'B' }], row = { viewpoints: steps.map((step, k) => ({ ...step, sid: `s${k}` })) }
  const original = { id: 'first', deck: { steps } }, names = namesForOriginal(row, original)
  assert.deepEqual(names, { of: 'first', deck: ['s0', 's1'], direction: [] })
  assert.deepEqual(originalNamed(original, names).deck.steps.map(({ sid }) => sid), ['s0', 's1'])
  assert.equal(originalNamed({ ...original, id: 'second' }, names).deck.steps, steps)
  assert.equal(originalNamed({ ...original, deck: { steps: steps.slice(1) } }, names).deck.steps.length, 1)
  assert.equal(originalNamed({ ...original, deck: { steps: steps.slice(1) } }, names).deck.steps[0].sid, undefined)
  // a step deleted before anybody could tell has no name, and gets none of another step's
  assert.deepEqual(namesForOriginal({ viewpoints: [row.viewpoints[1]] }, original).deck, ['', 's1'])
})
