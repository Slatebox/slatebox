// Steps somebody changed by hand are the steps that play, wherever the presentation is opened: closed and opened again, on a
// second page, after another save, by a teammate and a visitor, in a file and for an agent; with an art direction, and in a style
// the slate wears. A presentation nobody changed plays as its direction makes it.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/kept-steps.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import * as plan from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import * as bake from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { composeDeck } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { publishedLook } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'
import { presentationSteps } from '../web/app/imports/ui/components/slate/slatePdf.js'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { deckRecord, pictureChange, wearDeckOnSlate } from '../web/app/server/methods/presentationDeck.mjs'
import { snapshotDeck } from '../web/app/server/library/snapshot.mjs'
import { deckStepTitles } from '../web/app/server/seo/library-crawl.mjs'
import { stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'

const PAGE = readFileSync(new URL('../web/app/imports/ui/components/PresentSlate.jsx', import.meta.url), 'utf8')
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { playedDeckOf, presentationsCoach, qualityOf } = await import('../web/app/server/actions/presentations.mjs')
const { addToStep } = await import('../web/app/server/rooms/steps.mjs')

// The page's own function that opens a kept presentation with its look, as it stands in PresentSlate.jsx.
const source = PAGE.match(/\nfunction styledDeck\(saved, layout\) \{[\s\S]*?\n\}\n/)[0]
const open = new Function('isBakedDeck', 'composeDeck', 'playedSteps', `${source}; return styledDeck`)(bake.isBakedDeck, composeDeck, plan.playedSteps)

const { db } = meteor
const me = { userId: 'own' }
const page = (method, args) => meteor.call(`presentations.${method}`, me, ['update', 'publish'].includes(method) ? { marks: true, ...args } : args)
const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
const NOTES = [note('goal', 'Open the second shop', 0, 0), note('lease', 'Sign the lease', 400, 0), note('team', 'Hire four people', 800, 0),
  note('stock', 'Order the stock', 0, 500), note('press', 'Tell the press', 400, 500), note('day', 'Opening day', 800, 500)]
const SLATE = { options: { name: 'Shop', isPrivate: true }, nodes: NOTES }
const layoutNow = async () => slateLayout(await db.slates.findOne({})).layout
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="lease"><text>Sign the lease</text></g></svg>'

async function ready({ worn = false, direction = null } = {}) {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne({ _id: 'shop', shareId: 'shopShare', userId: 'own', orgId: 'A', revision: 1, ...structuredClone(SLATE) })
  const layout = await layoutNow(), made = deckRecord({ layout, name: 'Shop', style: { id: 'editorial' } })
  made.direction.steps = ['goal', 'lease', 'team', 'stock', 'press', 'day'].map((id) => ({ layout: 'focus', nodeIds: [id], kicker: '', caption: `About ${id}` }))
  if (direction) direction(made.direction)
  let row = { _id: 'deck', slateShareId: 'shopShare', userId: 'own', version: 1, name: 'Shop', automatic: false, planVersion: plan.PLAN_VERSION, presentationData: JSON.stringify(layout),
    style: { id: 'editorial' }, direction: made.direction, viewpoints: composeDeck(layout, made.direction, { style: { id: 'editorial' } }).steps, speakerNotes: [] }
  if (worn) {
    const slate = await db.slates.findOne({}), dressed = wearDeckOnSlate(slate, row, { id: 'neon' })
    await db.slates.updateOne({ _id: 'shop' }, { $set: { nodes: dressed.slate.nodes, options: dressed.slate.options } })
    row = { ...row, ...dressed.change }
  }
  await db.slatePresentations.insertOne(structuredClone(row))
  return row
}
const load = () => page('load', { slate: { shareId: 'shopShare', name: 'Shop' } })
// Present, closed and opened: what a page plays of it
const opened = async () => { const saved = await load(); return { id: saved.presentationId, saved, ...open(saved, await layoutNow()) } }
const visitor = async () => (await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'shopShare', asPublished: true })).presentation
const said = (steps) => steps.map((step) => [stepKey(step), step.narrative || '', step.duration])
const publish = async (now) => page('publish', { slateShareId: 'shopShare', version: 1, svg: SVG, rawSVG: '', presentationData: JSON.stringify(await layoutNow()), viewpoints: now.viewpoints, direction: now.saved.direction, style: now.saved.style,
  manualViewpointChanges: now.saved.viewpointsManuallyChanged ?? undefined })

// What the page sends when a step is edited, moved and deleted (PresentSlate.jsx handleSettingsSave and Delete).
async function changeByHand() {
  let now = await opened()
  const at = (id) => now.viewpoints.findIndex((step) => step.nodeIds.map(String).includes(id) && step.nodeIds.filter((one) => NOTES.some(({ options }) => options.id === String(one))).length === 1)
  const gone = at('team'); assert.ok(gone > 0)
  await page('update', { presentationId: now.id, viewpoints: now.viewpoints.filter((_step, i) => i !== gone), deletedViewpoint: now.viewpoints[gone] })
  now = await opened()
  const from = at('press'), before = now.viewpoints[from], edited = { ...before, narrative: 'The paper comes on Monday', duration: 9000 }
  const rest = now.viewpoints.filter((_step, i) => i !== from); rest.splice(1, 0, edited)
  await page('update', { presentationId: now.id, viewpoints: rest, updatedViewpoint: edited, before })
  return said(rest)
}

for (const worn of [false, true]) {
  const how = worn ? 'in a style the slate wears' : 'with its art direction'
  test(`changed by hand ${how}: closed and opened, on a second page and after another save, it has just those steps`, async () => {
    const made = (await ready({ worn })).viewpoints.length, mine = await changeByHand()
    assert.equal(mine.length, made - 1)
    for (let page_ = 0; page_ < 2; page_ += 1) {
      const now = await opened()
      assert.deepEqual(said(now.viewpoints), mine)
      if (worn) assert.deepEqual(said(now.look.deck.steps), mine, 'and so does what the stage draws')
      assert.ok(now.look.direction && now.look.style, 'in its look')
    }
    // the next save, from what was opened: another word, and nothing else
    const now = await opened(), last = now.viewpoints.length - 2, before = now.viewpoints[last], edited = { ...before, narrative: 'See you there' }
    await page('update', { presentationId: now.id, viewpoints: now.viewpoints.with(last, edited), updatedViewpoint: edited, before })
    const then = mine.with(last, [mine[last][0], 'See you there', mine[last][2]])
    assert.deepEqual(said((await opened()).viewpoints), then)
    assert.deepEqual(said((await db.slatePresentations.findOne({})).viewpoints), then)
  })

  test(`changed by hand ${how}: a teammate, a visitor, a file and an agent get those steps too`, async () => {
    await ready({ worn }); const mine = await changeByHand()
    await publish(await opened())
    const row = await visitor()
    assert.ok(row?.isPublished)
    assert.deepEqual(said(open(row, await layoutNow()).viewpoints), mine, 'presented from the slate')
    const look = publishedLook(row); assert.ok(look, 'the link plays it with its look')
    assert.deepEqual(look.deck.steps.map(({ duration }) => duration), mine.map(([, , ms]) => ms))
    if (worn) assert.deepEqual(said(look.deck.steps), mine)
    const pages = await presentationSteps({ shareId: 'shopShare', slateJSON: JSON.stringify(await db.slates.findOne({})), call: (name, args) => meteor.call(name, me, args) })
    assert.deepEqual(pages.map(({ caption }) => caption), mine.map(([, words]) => words)); assert.ok(pages.every(({ box }) => box))
    const agent = await playedDeckOf(deps, 'shopShare', me, await db.slates.findOne({}))
    assert.deepEqual(said(agent.viewpoints), mine); if (worn) assert.deepEqual(said(agent.deck.steps), mine)
  })
}

for (const worn of [false, true]) test(`a copy of a library presentation ${worn ? 'in a worn style' : 'with an art direction'} plays the steps its author left, and its page names only those`, async () => {
  await ready({ worn }); const mine = await changeByHand()
  const deck = snapshotDeck(await deps.latestPresentation('shopShare', 'own'))
  assert.equal(/The paper comes on Monday/.test(JSON.stringify(deck.viewpointsManuallyChanged ?? null)), false, 'the public copy keeps no list of what was changed')
  assert.deepEqual(said(open({ ...deck, libraryCopy: true }, await layoutNow()).viewpoints), mine)
  const titles = deckStepTitles(deck, NOTES)
  assert.equal(titles.length, mine.length); assert.equal(titles.some((title) => /About team|Hire four/.test(title)), false)
})

test('one stored before in a worn style, its change in one place only, opens with the change, and its scenes are saved on the right step', async () => {
  const row = await ready({ worn: true }), kept = row.deck.steps.filter((_step, i) => i !== 3)
  await db.slatePresentations.updateOne({ _id: 'deck' }, { $set: { viewpoints: kept, viewpointsManuallyChanged: { deleted: [{ nodeIds: row.deck.steps[3].nodeIds }], updated: [] } } })
  const now = await opened()
  assert.deepEqual(said(now.look.deck.steps), said(kept))
  await page('update', { presentationId: 'deck', scenes: [{ step: 3, notes: stepKey(now.viewpoints[3]), set: { turn: 20 } }] })
  const then = await db.slatePresentations.findOne({})
  assert.equal(then.viewpoints[3].lift.turn, 20); assert.equal(then.deck.steps[3].lift.turn, 20); assert.equal(then.deck.steps.length, kept.length)
})

test('another picture, or a suggestion kept, leaves the steps somebody changed as they are', async () => {
  await ready({ direction: (one) => { one.steps[1] = { ...one.steps[1], layout: 'photo', image: { url: 'https://example.com/a.jpg', query: 'shop', why: 'the shop', source: 'search' } } } })
  const mine = await changeByHand(), row = await db.slatePresentations.findOne({})
  const change = await pictureChange(row, { slot: 0, action: 'art' })
  assert.ok(change, 'there is a picture'); assert.deepEqual(said(change.viewpoints), mine)
  await db.slatePresentations.updateOne({ _id: 'deck' }, { $unset: { quality: '' } })
  let kept = 0
  for (const { id } of qualityOf(row, await db.slates.findOne({}))?.coaching ?? []) {
    if (id.startsWith('style')) continue // (a style is chosen: it makes the steps again)
    const done = await presentationsCoach.handler(me, { shareId: 'shopShare', coachId: id }, { deps, now: () => Date.now(), resource: await db.slates.findOne({}) }).then(() => true, () => false)
    if (!done) continue
    kept += 1
    assert.deepEqual((await db.slatePresentations.findOne({})).viewpoints.map((step) => [stepKey(step), step.duration]), mine.map(([key, , ms]) => [key, ms]), id)
  }
  assert.ok(kept, 'a suggestion was kept')
})

test('a note that is gone is left out, one added since is shown, and a step taken out does not come back as new', async () => {
  await ready(); const mine = await changeByHand()
  const without = NOTES.filter(({ options }) => options.id !== 'stock')
  await db.slates.updateOne({ _id: 'shop' }, { $set: { nodes: without } })
  const less = (await opened()).viewpoints
  assert.equal(less.length, mine.length - 1); assert.equal(less.some((step) => step.nodeIds.map(String).includes('stock')), false)
  await db.slates.updateOne({ _id: 'shop' }, { $set: { nodes: [...NOTES, note('cake', 'Order the cake', 1200, 500)] } })
  const more = (await opened()).viewpoints
  assert.equal(more.length, mine.length + 1); assert.ok(more.some((step) => String(step.nodeIds) === 'cake'))
  assert.equal(more.some((step) => String(step.nodeIds) === 'team'), false)
})

test('a note a person or an agent adds to a step of theirs stays on it, and the step keeps a frame', async () => {
  for (const worn of [false, true]) {
    await ready({ worn }); const mine = await changeByHand(), deck = await deps.latestPresentation('shopShare', 'own'), at = 1
    await addToStep(deps, { slate: await db.slates.findOne({}), deck, stepIndex: at, add: ['stock'] })
    const now = await opened()
    assert.equal(now.viewpoints.length, mine.length); assert.ok(now.viewpoints[at].nodeIds.map(String).includes('stock')); assert.equal(now.viewpoints[at].narrative, mine[at][1])
    const stage = bake.playableDeck({ deck: now.look.deck, viewpoints: now.viewpoints, slateJSON: JSON.stringify(await db.slates.findOne({})) })
    assert.ok(stage.steps.every(({ box }) => box))
  }
})

test('one nobody changed plays as its direction makes it, and so does one whose change was taken back', async () => {
  for (const style of ['editorial', 'voyage', 'stage', 'neon', 'sketch', 'blueprint', 'journey', 'calm']) {
    const layout = slateLayout(SLATE).layout, made = deckRecord({ layout, name: 'Shop', style: { id: style } })
    const steps = composeDeck(layout, made.direction, { style: { id: style } }).steps, row = { direction: made.direction, style: { id: style } }
    assert.deepEqual(open({ ...row, viewpoints: [{ nodeIds: ['goal'], narrative: 'old', duration: 1 }] }, layout).viewpoints, steps, `${style}: made now, as ever`)
    const same = { ...row, viewpoints: structuredClone(steps), viewpointsManuallyChanged: { deleted: [], updated: [{ nodeIds: ['goal'] }] } }
    assert.deepEqual(open(same, layout).viewpoints, steps, `${style}: the same steps have the same look`)
    // kept by an older version, without saying what each step is
    const bare = { ...same, viewpoints: steps.map(({ nodeIds, narrative, duration }) => ({ nodeIds, narrative, duration })) }
    assert.deepEqual(open(bare, layout).viewpoints, steps, `${style}: found by their notes and words`)
  }
})
