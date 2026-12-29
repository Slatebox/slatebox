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
import { carryImages, composeDeck } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { publishedLook } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'
import { layoutIds, styledDeck as open } from '../web/app/imports/ui/components/presentations/pageLook.mjs'
import { presentationSteps } from '../web/app/imports/ui/components/slate/slatePdf.js'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { deckRecord, pictureChange, wearDeckOnSlate } from '../web/app/server/methods/presentationDeck.mjs'
import { contentForReader } from '../web/app/server/library/content-for-reader.mjs'
import { snapshotDeck } from '../web/app/server/library/snapshot.mjs'
import { deckStepTitles } from '../web/app/server/seo/library-crawl.mjs'
import { asKept } from '../web/app/imports/api/common/presentation-lift.mjs'
import { PUBLISHED_AS, SAVE_MARK } from '../web/app/imports/api/common/presentation-private.mjs'
import { stampQuality } from '../web/app/imports/api/common/presentation-quality.mjs'
import { stepKey } from '../web/app/imports/api/common/speaker-notes.mjs'

const METHODS = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { playedDeckOf, presentationsCoach, qualityOf } = await import('../web/app/server/actions/presentations.mjs')
const { addToStep } = await import('../web/app/server/rooms/steps.mjs')

// (the page's own function that opens a kept presentation with its look)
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
  made.direction.local = false // (an agent planned it: lines Slatebox makes up by itself go, lines-before.mjs)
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
  // (moved: behind which step, by its name, as the page says it)
  await page('update', { presentationId: now.id, viewpoints: rest, updatedViewpoint: { ...edited, at: 1, after: rest[0].sid ?? null }, before })
  return said(rest)
}

// The presentation as a version before steps had names stored it: the change in the steps alone, the words still in what they were
// made of. first: the row before anybody changed it
async function asBefore(first) {
  const unnamed = (steps) => steps.map(({ sid: _name, hand: _hand, ...step }) => step), now = await db.slatePresentations.findOne({})
  await db.slatePresentations.updateOne({ _id: 'deck' }, { $set: { viewpoints: unnamed(now.viewpoints), direction: first.direction, ...(first.deck && { deck: first.deck }) }, $unset: { [PUBLISHED_AS]: '' } })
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

for (const worn of [false, true]) test(`a library copy ${worn ? 'in a worn style' : 'with an art direction'} holds no words of a step that was taken out, nor those a step had before`, async () => {
  const SECRET = 'Zebra budget'
  await ready({ worn, direction: (made) => {
    const team = made.steps.find((step) => step.nodeIds[0] === 'team')
    Object.assign(team, { kicker: `${SECRET} one`, caption: `${SECRET} two`, headline: `${SECRET} three`, detail: { label: 'A', fine: `${SECRET} four`, caption: `${SECRET} five` }, image: { url: 'https://example.com/zebra.png', alt: `${SECRET} six` } })
    Object.assign(made.steps.find((step) => step.nodeIds[0] === 'press'), { caption: 'Our old words' })
    made.title = 'Zebra opening'; made.closing = 'Zebra ending'
  } })
  // (as it was made, nothing is left out: nobody changed it)
  const whole = snapshotDeck(await deps.latestPresentation('shopShare', 'own'))
  const unnamed = ({ steps, ...direction }) => ({ ...direction, steps: steps.map(({ sid: _name, ...step }) => step) })
  assert.deepEqual(unnamed(whole.direction), unnamed((await db.slatePresentations.findOne({})).direction))
  await changeByHand()
  // the opening and the ending too
  for (const which of [0, -1]) {
    const now = await opened(), taken = now.viewpoints.at(which)
    assert.ok((which ? ['finale'] : ['title', 'cover']).includes(taken.layout), `THE SETUP IS WRONG: ${JSON.stringify(now.viewpoints.map(({ layout, narrative }) => [layout, narrative]))}`)
    await page('update', { presentationId: now.id, viewpoints: now.viewpoints.filter((step) => step !== taken), deletedViewpoint: taken })
  }
  const mine = said((await opened()).viewpoints), deck = snapshotDeck(await deps.latestPresentation('shopShare', 'own'))
  assert.equal(mine.some(([, words]) => /Zebra/.test(words)), false, 'THE SETUP IS WRONG: a step with those words still plays')
  assert.deepEqual(JSON.stringify(deck).match(/Zebra \w+( \w+)?|zebra\.png|Our old words/g) ?? [], [])
  assert.deepEqual(said(open({ ...deck, libraryCopy: true }, await layoutNow()).viewpoints), mine)
  // (a step taken out takes its words out of the author's own art direction too: no other style brings it back)
  assert.equal(JSON.stringify((await db.slatePresentations.findOne({})).direction.steps).includes(SECRET), false)
})

const DIVE = (more) => ({ layout: 'dive', nodeIds: ['team', 'stock'], kicker: 'Money', caption: 'What it costs', headline: 'Big words', detail: { label: '1', fine: 'Small print', caption: 'Look at rent' }, ...more })
for (const worn of [false, true]) test(`a library copy ${worn ? 'in a worn style' : 'with an art direction'}: a reworded ending, a step taken out beside another on its notes, and a step that plays as two`, async () => {
  const change = async (which, words = null) => {
    const now = await opened(), step = now.viewpoints.find(which); assert.ok(step, `THE SETUP IS WRONG: ${JSON.stringify(now.viewpoints.map(({ layout, kicker, narrative }) => [layout, kicker, narrative]))}`)
    const edited = words && { ...step, narrative: words }
    await page('update', { presentationId: now.id, viewpoints: words ? now.viewpoints.map((one) => (one === step ? edited : one)) : now.viewpoints.filter((one) => one !== step), ...(words ? { updatedViewpoint: edited, before: step } : { deletedViewpoint: step }) })
  }
  const copied = async () => snapshotDeck(await deps.latestPresentation('shopShare', 'own'))
  const same = async (deck) => assert.deepEqual(said(open({ ...deck, libraryCopy: true }, await layoutNow()).viewpoints), said((await opened()).viewpoints))
  const has = (deck, words) => JSON.stringify(deck.direction).includes(words)
  // the ending says something else
  await ready({ worn, direction: (made) => { made.closing = 'Old goodbye' } })
  await change((step) => step.layout === 'finale', 'New goodbye')
  let deck = await copied(); assert.equal(deck.direction.closing, 'New goodbye'); await same(deck)
  if (worn) return // (a style put on writes the steps' words anew: what follows is of the words they were made with)
  // two steps on the same notes: the second is taken out, and is not taken for the first
  await ready({ worn, direction: (made) => { made.steps.splice(1, 0, { layout: 'hero', nodeIds: ['lease'], kicker: 'First', caption: 'One' }, { layout: 'hero', nodeIds: ['lease'], kicker: 'Second', caption: 'Two', headline: 'Hers' }) } })
  await change((step) => step.kicker === 'First', 'Mine'); await change((step) => step.kicker === 'Second')
  deck = await copied(); assert.deepEqual(['First', 'Mine', 'Second', 'Two', 'Hers', 'One'].map((words) => has(deck, words)), [true, true, false, false, false, false]); await same(deck)
  // a close step that is shown on the other note it names (another step came close to the first before): it stays, with the words it has now
  await ready({ direction: (made) => { made.steps.splice(1, 0, { layout: 'focus', nodeIds: ['goal'], kicker: 'Again', caption: '', detailLine: 'Not this', alternates: [{ id: 'day', detailLine: 'But this' }] }); made.steps = made.steps.filter((step, k) => k < 2 || step.nodeIds[0] !== 'day') } })
  const shown = (steps) => steps.find((step) => step.kicker === 'Again')
  assert.deepEqual([shown((await opened()).viewpoints)?.nodeIds, shown((await opened()).viewpoints)?.narrative], [['day'], 'But this'], 'THE SETUP IS WRONG')
  await change((step) => step.kicker === 'Again', 'Now this'); await change((step) => String(step.nodeIds) === 'press')
  deck = await copied(); assert.deepEqual(['But this', 'Now this'].map((words) => has(deck, words)), [false, true]); await same(deck)
  assert.deepEqual(shown(open({ ...deck, libraryCopy: true }, await layoutNow()).viewpoints)?.layout, 'focus')
  // a step with a closer look: each half by itself
  for (const [act, wants] of [
    [() => change((step) => step.deep, 'Rent is fine'), { 'What it costs': true, 'Look at rent': false, 'Rent is fine': true, 'Big words': true }],
    [() => change((step) => step.deep), { 'What it costs': true, 'Look at rent': false, 'Big words': true, 'Small print': true }],
    [() => change((step) => step.kicker === 'Money'), { Money: false, 'What it costs': false, 'Big words': false, 'Look at rent': false, 'Small print': false }],
    [async () => { await change((step) => step.kicker === 'Money'); await change((step) => step.deep) }, { Money: false, 'What it costs': false, 'Look at rent': false, 'Small print': false }],
  ]) {
    await ready({ worn, direction: (made) => { made.steps.splice(2, 0, DIVE()) } }); await act()
    deck = await copied(); assert.deepEqual(Object.fromEntries(Object.keys(wants).map((words) => [words, has(deck, words)])), wants); await same(deck)
    const closer = (steps) => steps.find((step) => step.deep)?.camera?.frame?.length ?? 0
    assert.equal(closer(open({ ...deck, libraryCopy: true }, await layoutNow()).viewpoints), closer((await opened()).viewpoints), 'the closer look still comes close')
  }
})

test('a version stored before the words were left out is read without them, and pictures shown before go to nobody', async () => {
  await ready({ direction: (made) => { made.steps[2] = DIVE({ kicker: 'Zebra', image: { url: 'https://example.com/a.png', query: 'shop', seen: ['https://example.com/turned-down.png'] } }); made.steps[0].image = { url: 'https://example.com/b.png', query: 'door', seen: ['https://example.com/turned-down.png'] } } })
  const row = await db.slatePresentations.findOne({}), slate = { ...SLATE, nodes: NOTES }
  const old = { ...structuredClone(row), viewpointsManuallyChanged: true, viewpoints: row.viewpoints.filter((step) => step.kicker !== 'Zebra') }
  const read = contentForReader({ kind: 'presentation', slate, deck: old }).deck
  assert.equal(/Zebra|turned-down/.test(JSON.stringify(read)), false); assert.deepEqual(read.viewpoints, old.viewpoints)
  await deps.copyPresentation({ ...row, userId: 'ana' }, { shareId: 'copy2', sourceShareId: null, user: { _id: 'eve', orgId: 'B' }, now: 5 })
  for (const given of [snapshotDeck(row), await db.slatePresentations.findOne({ slateShareId: 'copy2' })]) { assert.equal(/turned-down/.test(JSON.stringify(given)), false); assert.match(JSON.stringify(given), /example\.com\/b\.png/) }
  // one nobody changed is the very same
  const { viewpointsManuallyChanged: _none, ...clean } = snapshotDeck(row), content = { kind: 'presentation', slate, deck: clean }
  assert.deepEqual(contentForReader(content), content)
})

for (const old of [false, true]) for (const worn of [false, true]) test(`published ${worn ? 'in a worn style' : 'with an art direction'}${old ? ' before steps had names' : ''}: whoever is not its author gets no words of a step that was taken out, by the link, an agent's read or a copy`, async () => {
  await ready({ worn, direction: (made) => { Object.assign(made.steps.find((step) => step.nodeIds[0] === 'team'), { kicker: 'Zebra one', headline: 'Zebra two' }) } })
  const first = await db.slatePresentations.findOne({}); assert.match(JSON.stringify(first), /Zebra one/, 'THE SETUP IS WRONG: the row does not have them')
  const mine = await changeByHand(); await publish(await opened())
  await db.slates.updateOne({ _id: 'shop' }, { $set: { 'options.isPublic': true, 'options.isPrivate': false } })
  if (old) await asBefore(first)
  await db.users.insertOne({ _id: 'eve', orgId: 'B', teams: [{ orgId: 'B', via: 'invite' }], profile: { firstName: 'Eve' }, emails: [{ address: 'eve@example.com', verified: true }] })
  assert.equal(/Zebra one/.test(JSON.stringify(await db.slatePresentations.findOne({}))), old, 'THE SETUP IS WRONG: only the old row has them still')
  const row = await deps.publishedPresentation('shopShare')
  await deps.copyPresentation(row, { shareId: 'copy1', sourceShareId: 'shopShare', user: { _id: 'eve', orgId: 'B' }, now: 5 })
  const doors = { link: await visitor(), agent: await deps.shownToReaders(row, 'eve'), copy: await db.slatePresentations.findOne({ slateShareId: 'copy1' }) }
  for (const [door, given] of Object.entries(doors)) {
    assert.equal(/Zebra/.test(JSON.stringify(given)), false, door)
    assert.deepEqual(said(open(given, await layoutNow()).viewpoints), mine, `${door}: what plays is the same`)
  }
  // its author opens the same steps
  assert.deepEqual(said((await opened()).viewpoints), mine)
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

for (const old of [false, true]) for (const worn of [false, true]) test(`another style on steps somebody changed${old ? ' before steps had names' : ''} ${worn ? 'in a worn style' : 'with an art direction'}: their words and time stay, and a step they took out stays out`, async () => {
  const first = structuredClone(await ready({ worn })); await changeByHand(); if (old) await asBefore(first)
  const { asStored } = await import('../web/app/server/methods/presentations.js')
  const slate = await db.slates.findOne({}), row = await asStored(await db.slatePresentations.findOne({}))
  const { change } = wearDeckOnSlate(slate, row, { id: 'blueprint' })
  const mine = change.deck.steps.filter((step) => step.nodeIds.map(String).includes('press') && step.narrative === 'The paper comes on Monday')
  assert.deepEqual(mine.map(({ duration }) => duration), [9000], JSON.stringify(said(change.deck.steps)))
  assert.equal(change.deck.steps.some((step) => /About team|Hire four/.test(step.narrative ?? '') || String(step.nodeIds[0]) === 'team'), false)
})

test('another picture leaves the steps somebody changed as they are', async () => {
  await ready({ direction: (one) => { one.steps[1] = { ...one.steps[1], layout: 'photo', image: { url: 'https://example.com/a.jpg', query: 'shop', why: 'the shop', source: 'search' } } } })
  const mine = await changeByHand(), row = await db.slatePresentations.findOne({})
  const change = await pictureChange(row, { slot: 0, action: 'art' })
  assert.ok(change, 'there is a picture'); assert.deepEqual(said(change.viewpoints), mine)
})

for (const worn of [false, true]) test(`a suggestion of Slatebox kept ${worn ? 'in a style the slate wears' : 'with its art direction'} changes the step it is about and leaves the others as somebody made them`, async () => {
  const long = Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ')
  const seen = new Set()
  for (const wordy of [false, true]) {
    await ready({ worn }); await changeByHand()
    if (wordy) {
      const now = await opened(), at = 3, before = now.viewpoints[at], edited = { ...before, narrative: long }
      await page('update', { presentationId: now.id, viewpoints: now.viewpoints.with(at, edited), updatedViewpoint: edited, before })
    }
    await db.slatePresentations.updateOne({ _id: 'deck' }, { $unset: { quality: '' } })
    const start = await db.slatePresentations.findOne({}), look = await db.slates.findOne({})
    const about = async (row) => { const theirs = (await opened()).viewpoints.map(stepKey); for (const { id, change } of qualityOf(row, look)?.coaching ?? []) assert.ok(!change.nodeIds || theirs.includes(stepKey(change)), `${id} is about a step that is not there`) }
    await about(start)
    for (const { id, change } of qualityOf(start, look)?.coaching ?? []) {
      if (['style', 'compose', 'lanes'].includes(change.kind)) continue // (these are chosen to make the steps again)
      await db.slatePresentations.replaceOne({ _id: 'deck' }, structuredClone(start)); await db.slates.replaceOne({ _id: 'shop' }, structuredClone(look))
      const mine = (await opened()).viewpoints, resource = await db.slates.findOne({})
      if (!await presentationsCoach.handler(me, { shareId: 'shopShare', coachId: id }, { deps, now: () => Date.now(), resource }).then(() => true, () => false)) continue
      const now = (await opened()).viewpoints, other = said(now).filter((one, i) => JSON.stringify(one) !== JSON.stringify(said(mine)[i]))
      seen.add(change.kind); await about(await db.slatePresentations.findOne({}))
      assert.equal(now.length, mine.length, id); assert.ok(other.length <= 1, `${id}: ${JSON.stringify(other)}`)
      assert.deepEqual(now.map((step) => step.duration), mine.map((step) => step.duration), id)
      if (change.kind === 'trim' && mine.some((step) => step.narrative === long)) assert.ok(now.every((step) => step.narrative !== long), 'cut as it says')
    }
  }
  assert.ok(seen.size, 'suggestions were kept'); console.log('kept:', [...seen].join(', '))
})

for (const worn of [false, true]) test(`the title and the ending taken out ${worn ? 'in a style the slate wears' : 'of a planned one'}: neither is offered again, as keeping it would make every step anew`, async () => {
  await ready({ worn })
  for (const at of [0, -1]) {
    const now = await opened(), gone = now.viewpoints.at(at)
    await page('update', { presentationId: now.id, viewpoints: now.viewpoints.filter((step) => step !== gone), deletedViewpoint: gone })
  }
  await db.slatePresentations.updateOne({ _id: 'deck' }, { $unset: { quality: '' } })
  const row = await db.slatePresentations.findOne({}), slate = await db.slates.findOne({}), left = row.viewpoints.length
  const { items, coaching } = qualityOf(row, slate)
  assert.ok(items.some(({ id, pass }) => id === 'title-step' && !pass), 'THE SETUP IS WRONG: it still opens on a title')
  assert.equal(coaching.some(({ change }) => change.kind === 'compose'), false)
  await presentationsCoach.handler(me, { shareId: 'shopShare', coachId: 'compose' }, { deps, now: () => Date.now(), resource: slate }).then(() => assert.fail('it was kept'), () => {})
  assert.equal((await db.slatePresentations.findOne({})).viewpoints.length, left)
  // a plain plan is offered a style, which makes the steps again: it says so where they are somebody's own
  const plain = { ...row, direction: null, style: null, deck: null }, asks = (one) => qualityOf(one, null).coaching.map(({ ask }) => ask).join(' ')
  assert.match(asks(plain), /styled.*, with new steps in place of yours\?$/); assert.match(asks({ ...plain, viewpointsManuallyChanged: null }), /styled.*an ending\?$/)
  // so do a board's styled deck and another style, and nothing else of the checklist says it
  const entry = (kind) => ({ id: kind, ask: `Try ${kind}?`, change: { kind } }), kinds = ['style', 'lanes', 'narrow']
  const said = (one) => qualityOf(stampQuality({ ...one, quality: { score: 1, total: 2, items: [], coaching: kinds.map(entry) } }), null).coaching.map(({ ask }) => ask)
  assert.deepEqual(said(row), ['Try style, with new steps in place of yours?', 'Try lanes, with new steps in place of yours?', 'Try narrow?'])
  assert.deepEqual(said({ ...row, viewpointsManuallyChanged: null }), ['Try style?', 'Try lanes?', 'Try narrow?'])
})

// The server's own function that keeps a picture found after the presentation was saved, as it stands in methods/presentations.js: it SAVES.
test('a picture that comes in late is kept in the look, and the steps somebody changed stay as they are in what is saved', async () => {
  const from = METHODS.match(/\nasync function keepLatePicture\(presentationId, hit, paidBy = null\) \{[\s\S]*?\n\}\nasync function pictureKept\([\s\S]*?\n\}\n/)[0]
  const { asStored, saveDeck } = await import('../web/app/server/methods/presentations.js')
  const rows = { findOneAsync: (where, { fields }) => db.slatePresentations.findOne(where, { projection: fields }) }
  const hit = { url: 'https://example.com/late.jpg', query: 'shop', why: 'the shop', source: 'search' }
  const uses = { isBakedDeck: bake.isBakedDeck, asStored, SlatePresentations: rows, carryImages, composeDeck, asKept, layoutIds, saveDeck, today: () => '2026-12-28', SAVE_MARK, SAVE_TRIES: 20, savePause: () => null, paidWith: (_row, paidBy) => ({ paidBy }) }
  const late = new Function(...Object.keys(uses), `${from}; return keepLatePicture`)(...Object.values(uses))
  for (const worn of [false, true]) {
    await ready({ worn, direction: (one) => { one.steps[1] = { ...one.steps[1], layout: 'photo', image: { query: 'shop', why: 'the shop' } } } })
    const mine = await changeByHand()
    await late('deck', hit, 'search-1')
    const row = await db.slatePresentations.findOne({})
    assert.deepEqual(row.paidBy, ['search-1'], 'it carries the name of the search that paid for it')
    assert.ok(JSON.stringify(row.direction).includes('late.jpg'), 'THE SETUP IS WRONG: the picture was not kept')
    assert.deepEqual(said(row.viewpoints), mine); assert.deepEqual(said((await opened()).viewpoints), mine)
  }
})

test('published in a worn style before this was put right: its link, a file and an agent play the steps somebody changed', async () => {
  const row = await ready({ worn: true }), mine = await changeByHand()
  await publish(await opened())
  await db.slatePresentations.updateOne({ _id: 'deck' }, { $set: { deck: row.deck } }) // (as it was stored then: the deck without the change)
  assert.deepEqual(said(publishedLook(await visitor()).deck.steps), mine)
  assert.deepEqual(said((await playedDeckOf(deps, 'shopShare', { userId: 'mate' }, await db.slates.findOne({}))).deck.steps), mine)
})

test('a link anyone can open plays the steps somebody changed, also of a presentation kept in a worn style before this was put right', async () => {
  const { playerRow } = await import('../web/app/server/shared-links/versions.mjs')
  for (const worn of [false, true]) {
    const row = await ready({ worn }), mine = await changeByHand()
    if (worn) await db.slatePresentations.updateOne({ _id: 'deck' }, { $set: { deck: row.deck } }) // (as it was stored then: the deck without the change)
    const slate = await db.slates.findOne({}), { content } = await deps.sharedLinks.plan(me, slate, { forms: ['present', 'pptx'] }), presentation = playerRow(content)
    assert.equal(content.slides.steps.length, mine.length, 'its PowerPoint file has a slide for each of them')
    assert.deepEqual(said(presentation.deck.steps).map(([key, , ms]) => [key, ms]), mine.map(([key, , ms]) => [key, ms]), worn ? 'in a worn style' : 'with an art direction')
  }
})

test('a step taken out whose notes no other step shows does not come back, and one the look has no step for has a frame', async () => {
  await ready(); let now = await opened()
  const few = now.viewpoints.filter((step) => step.nodeIds.length === 1 && ['goal', 'lease'].includes(String(step.nodeIds[0]))), out = now.viewpoints.filter((step) => !few.includes(step))
  assert.equal(few.length, 2)
  for (const gone of out) await page('update', { presentationId: now.id, viewpoints: (await opened()).viewpoints.filter((step) => stepKey(step) !== stepKey(gone) || step.layout !== gone.layout), deletedViewpoint: gone })
  assert.deepEqual(said((await opened()).viewpoints), said(few))
  const row = await ready({ worn: true })
  await db.slatePresentations.updateOne({ _id: 'deck' }, { $set: { viewpoints: [...row.viewpoints, { nodeIds: ['goal', 'day'], narrative: 'Both ends', duration: 4000 }], viewpointsManuallyChanged: { updated: [{ nodeIds: ['goal', 'day'] }], deleted: [] } } })
  now = await opened()
  const { steps } = bake.playableDeck({ deck: now.look.deck, viewpoints: now.viewpoints, slateJSON: JSON.stringify(await db.slates.findOne({})) })
  assert.equal(steps.at(-1).narrative, 'Both ends'); assert.ok(steps.every(({ box }) => box))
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
