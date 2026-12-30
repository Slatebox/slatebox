// A published presentation of a quiz, as each door hands it out: the player, its link's page and embed, an agent's read, a
// copy and a link's preview in Slack say the same, whatever was on the board while it was presented. All names here are made up.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/presentation-doors.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import 'slateboxjs/workshops/behaviour'
import { applyWorkshopEdits, workshopNodeIds } from 'slateboxjs/workshops/model'
import { applyResponse } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { STATION_BUILDERS } from '../web/app/imports/api/common/learn/course-stations.mjs'
import { startingBoard } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { askedSlate } from '../web/app/imports/api/common/learn/asked-boards.mjs'
import { presentedSlateLayout } from '../web/app/imports/api/common/slate-layout.mjs'
import { slatePreview } from '../web/app/imports/api/common/slate-preview.mjs'
import { createPublicPreview } from '../enterprise/server/slack/preview.mjs'
import { SHARE_IMAGE_FIELDS, slateShareImage, slateShareText } from '../web/app/server/common/share-image.mjs'
import { asStarted } from '../web/app/server/learn/check-copy.mjs'
import { deckForReader } from '../web/app/server/methods/hidden-decks.mjs'
import { sanitizeLayout } from '../web/app/server/methods/presentationRequest.mjs'

await import('../web/app/server/permissions.js')
const { deckGivenOut, deckUnansweredFor, publishedDeckOf } = await import('../web/app/server/methods/presentations.js')
const { createOembed } = await import('../web/app/server/oembed/core.mjs')
const { db } = meteor, STORE = 'https://files.slatebox.test/files', PICTURE = { imageUrl: `${STORE}/present_pub_1.png`, imageWidth: 800, imageHeight: 600 }

const note = (id, text, xPos, yPos) => ({ options: { id, text, xPos, yPos, width: 200, height: 80 }, relationships: { associations: [] } })
const BESIDE = [note('p', 'The mill', 40, 2000), note('r', 'The river', 400, 2000)]
const step = (kind, over) => STATION_BUILDERS[kind]({ prompt: 'x', title: 'Mill Street', kind, ...over })
const put = (board, ids, laneId) => ids.reduce((now, id) => applyWorkshopEdits(now, [{ kind: 'move_card', card: { id }, lane: { id: laneId } }]).workshop, board)
const line = step('timeline', { range: [1900, 2000], chips: [{ id: 'a', label: 'Radio', at: 1920 }, { id: 'b', label: 'Web', at: 1990 }] }), guess = step('estimate', { range: [0, 100], answer: 40 })
const top = step('rank', { items: ['Sow', 'Reap', 'Mill', 'Bake'], answer: ['Sow', 'Reap', 'Mill', 'Bake'], top: 3 })
const KINDS = {
  'a timeline': [line.model, applyResponse(line.model, { t: 'values', at: { a: 1920, b: 1990 } })],
  'an estimate': [guess.model, applyResponse(guess.model, { t: 'values', at: { guess: 40 } })],
  'a top three': [top.model, put(top.model, top.keys.rank.order, 'ranked')],
}
const slateOf = (workshop) => ({ _id: 's', shareId: 'mill', userId: 'own', orgId: 'A', revision: 1, options: { id: 's', name: 'Mill Street', isPublic: true, workshopOrigin: { x: 40, y: 40 } }, nodes: BESIDE, creative: { revision: 1, model: { version: 1, kind: 'workshop', workshop } } })
const drawing = (slate) => { const { nodes } = slatePreview(slate); return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9000 9000">${(askedSlate(slate, nodes) ?? nodes).map(({ options }) => `<g data-node-id="${options.id}" transform="translate(${options.xPos} ${options.yPos})"><text>${options.text}</text></g>`).join('')}</svg>` }
const placesIn = (svg) => [...(svg ?? '').matchAll(/data-node-id="(\S*?card-[^"]+)" transform="([^"]+)"/g)].map((one) => one.slice(1).join(' ')).sort()
const STEPS = BESIDE.map(({ options }) => ({ nodeIds: [options.id], narrative: options.text, duration: 3000 }))
const seed = async (slate, row) => {
  await db.slates.insertOne(structuredClone(slate))
  await db.slatePresentations.insertOne(structuredClone({ _id: 'pub', slateShareId: 'mill', userId: 'own', orgId: 'A', version: 1, updated: 1, timestamp: 1, name: 'Mill Street', description: '', showNarrative: true, automatic: false, viewpoints: STEPS, presentationData: JSON.stringify(sanitizeLayout(presentedSlateLayout(slate)).layout), ...row }))
}
const play = async (userId) => (await meteor.call('presentations.forPlayer', { userId }, { slateShareId: 'mill', asPublished: true, forPlayback: true })).presentation
const preview = createPublicPreview({
  openSlate: (shareId) => db.slates.findOne({ shareId }), publicSlate: async (shareId) => asStarted(await db.slates.findOne({ shareId })),
  publishedDeckOf, deckGivenOut, slateShareText, slateShareImage, storedFileBase: () => STORE,
})

beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'A' }, { _id: 'B', name: 'B' }])
  await db.users.insertMany([['own', 'A'], ['visitor', 'B']].map(([_id, orgId]) => ({ _id, orgId, isOrgOwner: true, teams: [{ orgId, owner: true, via: 'invite' }], profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }] })))
})

test('a presentation from before, of a quiz that was taken off its slate since: no door says how it was answered', async () => {
  const slate = slateOf(put(top.model, top.keys.rank.order, 'ranked')), laid = sanitizeLayout(presentedSlateLayout(slate)).layout, plays = [{ nodeIds: ['lane-ranked', 'card-sow'], narrative: 'Sow comes first', duration: 3000 }]
  for (const kept of [{ svg: drawing({ ...slate, creative: { ...slate.creative, model: { ...slate.creative.model, workshop: { ...slate.creative.model.workshop, behaviour: undefined } } } }) }, {}]) {
    await db.slates.deleteMany({}); await db.slatePresentations.deleteMany({})
    await seed({ ...slate, creative: null }, { viewpoints: plays, isPublished: true, isPublic: true, publishedFor: 'mill', presentationData: JSON.stringify(laid), ...kept })
    const stored = await db.slatePresentations.findOne({ _id: 'pub' }), doors = { visitor: await play('visitor'), nobody: await play(null), given: await deckGivenOut(await publishedDeckOf(slate)), agent: await deckUnansweredFor(stored, 'visitor') }
    for (const [door, deck] of Object.entries(doors)) assert.doesNotMatch(JSON.stringify([deck.viewpoints, deck.svg, deck.presentationData]), /Sow/, door)
  }
})

test('a slate whose notes an agent named like a board\'s cards: every door hands its presentation out with its own steps, also once one of them is deleted', async () => {
  const cards = [note('card-1', 'Pack the server room', 0, 0), note('card-2', 'Move the desks', 300, 0), note('card-3', 'Hand over the keys', 600, 0)], slate = { ...slateOf(null), nodes: cards, creative: null }
  const own = cards.map(({ options }) => ({ nodeIds: [options.id], narrative: `First: ${options.text}`, duration: 3000 })), narrated = (deck) => deck.viewpoints.map(({ narrative }) => narrative)
  await seed(slate, { viewpoints: own, isPublished: true, isPublic: true, publishedFor: 'mill', svg: drawing(slate), presentationData: JSON.stringify(sanitizeLayout(presentedSlateLayout(slate)).layout) })
  for (const nodes of [cards, cards.slice(1)]) {
    await db.slates.updateOne({ _id: 's' }, { $set: { nodes } })
    const stored = await db.slatePresentations.findOne({ _id: 'pub' }), doors = { visitor: await play('visitor'), nobody: await play(null), given: await deckGivenOut(await publishedDeckOf(slate)), agent: await deckUnansweredFor(stored, 'visitor'), copy: deckForReader(stored, { ...slate, nodes }) }
    for (const [door, deck] of Object.entries(doors)) assert.deepEqual(narrated(deck), narrated({ viewpoints: own }), door)
    assert.deepEqual(await db.slatePresentations.findOne({ _id: 'pub' }), stored, 'nothing is written')
  }
})

for (const [name, [open, now]] of Object.entries(KINDS)) test(`${name}, presented and then published: every door hands out what everybody starts with`, async () => {
  const slate = slateOf(now), sent = drawing(slate), first = drawing(slateOf(startingBoard(open)))
  assert.notDeepEqual(placesIn(sent), placesIn(first))
  await seed(slate, { presentationData: JSON.stringify(sanitizeLayout(presentedSlateLayout(slateOf(open))).layout) })
  const orientData = { left: 0, top: 0, width: 777, height: 888 }
  assert.ok(await meteor.call('presentations.publish', { userId: 'own' }, { marks: true, slateShareId: 'mill', version: 1, svg: sent, rawSVG: '', orientData, presentationData: JSON.stringify(sanitizeLayout(presentedSlateLayout(slateOf(open))).layout), viewpoints: STEPS }))
  await db.slatePresentations.updateOne({ _id: 'pub' }, { $set: PICTURE })
  const stored = await db.slatePresentations.findOne({ _id: 'pub' })
  assert.deepEqual(placesIn(stored.svg), placesIn(sent), 'kept as its author sent it'); assert.deepEqual(stored.quizzes, ['main'], 'and which quizzes stood there')
  const given = await deckGivenOut(await publishedDeckOf(slate)), embed = await createOembed({ origin: () => 'https://app.slatebox.test', openSlate: async () => null, publishedPresentation: async () => given }).resolve({ kind: 'presentation', shareId: 'mill' })
  for (const [door, deck] of Object.entries({ visitor: await play('visitor'), nobody: await play(null), given, agent: await deckUnansweredFor(stored, 'visitor'), copy: deckForReader(stored, asStarted(slate)) })) {
    assert.ok(!deck.svg || JSON.stringify(placesIn(deck.svg)) === JSON.stringify(placesIn(first)), door)
    assert.equal(deck.imageUrl, undefined, door); assert.notEqual(deck.orientData.height, 888, door)
    assert.deepEqual(deck.viewpoints.map(({ narrative }) => narrative), STEPS.map(({ narrative }) => narrative), door)
  }
  assert.equal(embed.embed.thumbnail, null)
  assert.deepEqual(await preview('present', 'mill'), { title: 'Mill Street', description: '', imageUrl: null })
  const own = await play('own')
  assert.deepEqual([own.svg, own.imageUrl, own.orientData], [stored.svg, stored.imageUrl, orientData], 'whoever may edit the slate has it whole')
  assert.deepEqual(await db.slatePresentations.findOne({ _id: 'pub' }), stored)
})

test('a timetable of a presentation beside a quiz tells nothing of its answers at any door, and one that tells nothing plays', async () => {
  const slate = slateOf(KINDS['a top three'][1]), steps = STEPS.map((step, k) => ({ ...step, sid: `step-${k + 1}` }))
  const plays = { v: 1, seconds: 8, steps: [{ step: 'step-1', from: 0, to: 1 }, { step: 'step-2', from: 4, to: 5 }] }, card = workshopNodeIds.of('s').card(top.keys.rank.order[0])
  const said = { ...plays, captions: [{ at: 1, to: 3, text: '1. Sow, then 2. Reap' }] }, put = { ...plays, cues: [{ kind: 'dot', at: 2, note: card }] }, fine = { ...plays, captions: [{ at: 1, to: 3, text: 'Water comes from the hills' }] } // ("mill" would name a chip of the quiz)
  await seed(slate, { isPublished: true, publishedFor: 'mill', viewpoints: steps })
  const words = '1. Sow, then 2. Reap', places = [{ still: words }, { end: { note: 'p', title: 'The end', text: words } }, { end: { note: 'p', title: words } }, { scenes: [{ at: 0, title: words }] }, { scenes: [{ at: 0, title: 'The mill', text: words }] },
    { scenes: [{ at: 0, title: 'The mill', go: { to: 'new', title: words } }] }, { scenes: [{ at: 0, title: 'The mill', go: { to: 'new', title: 'Your own', say: words } }] }, { hands: [{ title: words, color: '#E5452F' }], cues: [{ kind: 'hand', hand: 0, path: [[1, 0, 0], [2, 9, 9]] }] }].map((more) => ({ ...plays, ...more }))
  for (const [timetable, plain] of [[said, false], [put, false], ...places.map((one) => [one, false]), [fine, true]]) {
    await db.slatePresentations.updateOne({ _id: 'pub' }, { $set: { timetable } })
    const stored = await db.slatePresentations.findOne({ _id: 'pub' })
    for (const [door, deck] of Object.entries({ visitor: await play('visitor'), nobody: await play(null), given: await deckGivenOut(await publishedDeckOf(slate)), agent: await deckUnansweredFor(stored, 'visitor'), copy: deckForReader(stored, asStarted(slate)) })) {
      assert.doesNotMatch(JSON.stringify(deck), /1\. Sow/, door); assert.equal(JSON.stringify(deck.timetable ?? '').includes(card), false, door)
      assert.equal(Boolean(deck.timetable), plain, door)
      assert.equal(deck.viewpoints.length, 2, `${door}: it plays by its steps`)
    }
    assert.ok((await play('own')).timetable, 'whoever may edit the slate has it whole')
  }
})

test('a link\'s preview in Slack says what the link\'s page does', async () => {
  const published = { isPublished: true, publishedFor: 'mill', ...PICTURE }
  await seed(slateOf(KINDS['a top three'][1]), { ...published, svg: drawing(slateOf(KINDS['a top three'][1])), description: '1. Sow, then 2. Reap' })
  assert.deepEqual(await preview('present', 'mill'), { title: 'Mill Street', description: '', imageUrl: null })
  // the quiz taken off the slate: a presentation made with it says nothing of it, one made without it goes out as it is
  await db.slates.updateOne({ _id: 's' }, { $unset: { creative: '' } }); await db.slatePresentations.updateOne({ _id: 'pub' }, { $set: { description: 'Two notes' } })
  assert.deepEqual(await preview('present', 'mill'), { title: 'Mill Street', description: '', imageUrl: null })
  for (const played of [await play('visitor'), await play(null)]) assert.deepEqual([played.svg, /Sow|Reap/.test(JSON.stringify(played)), played.viewpoints.length > 0], [undefined, false, true])
  assert.equal((await play('own')).imageUrl, PICTURE.imageUrl)
  await db.slatePresentations.updateOne({ _id: 'pub' }, { $set: { svg: drawing(slateOf(null)), presentationData: JSON.stringify(sanitizeLayout(presentedSlateLayout(slateOf(null))).layout) } })
  assert.deepEqual(await preview('present', 'mill'), { title: 'Mill Street', description: 'Two notes', imageUrl: PICTURE.imageUrl })
  // the one the link plays: not one of somebody who may not publish it there, nor one that is not published, nor a slate that is gone
  await db.slatePresentations.updateOne({ _id: 'pub' }, { $set: { userId: 'stranger' }, $unset: { publishedFor: '' } })
  assert.deepEqual([await preview('present', 'mill'), (await play(null)) ?? null], [null, null])
  await db.slatePresentations.updateOne({ _id: 'pub' }, { $set: { userId: 'own' }, $unset: { isPublished: '' } })
  assert.deepEqual([await preview('present', 'mill'), (await play(null)) ?? null], [null, null])
  assert.equal(await preview('present', 'gone'), null)
})

test('a public slate\'s preview has the picture its own page has', async () => {
  const slate = slateOf(null), reveal = { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: 'tray' }], quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] }, behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['r'] }] } }
  const staticImage = `${STORE}/2026/12/28/s_1766900000000.png`
  await db.slates.insertOne({ ...slate, options: { ...slate.options, staticImage }, creative: { revision: 1, model: { version: 1, kind: 'workshop', workshop: reveal } } })
  assert.equal((await preview('canvas', 'mill')).imageUrl, null)
  await db.slates.updateOne({ _id: 's' }, { $set: { previewHid: ['r'] } })
  assert.equal((await preview('canvas', 'mill')).imageUrl, staticImage)
  // (the server asks for all that is judged by)
  const source = readFileSync(new URL('../enterprise/server/meteor.js', import.meta.url), 'utf8'), wired = source.slice(source.indexOf('const publicPreview = createPublicPreview('), source.indexOf('const storeOf'))
  for (const part of ['...SHARE_IMAGE_FIELDS', 'pictureLook(slate, { wait: true })', 'publishedDeckOf, deckGivenOut', 'deckSlateFields']) assert.ok(wired.includes(part), part)
  assert.ok(Object.keys(SHARE_IMAGE_FIELDS).includes('previewHid'))
})
