// Two tabs, or two people, on the same presentation (2026-12-24): the same line changed in both places is refused for the
// second ("This presentation was changed in the meantime. Open it again to go on.") and never saved over the first; two
// different lines both stand. The caption box, the publish window and speaker notes, on hidden and ordinary lines.
// Built on draw-reviewer's trial (notes/zz-two-tabs.test.mjs), which showed the last save winning without a word.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/two-tabs.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { keepNotes, stepAgain, stepStill } from '../web/app/imports/api/common/speaker-notes.mjs'
import { conversationWithout, forgetHiddenOf, deckMarker, linesBack, linesLeftOut } from '../web/app/server/methods/hidden-decks.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { withoutMarks } from '../web/app/imports/api/common/hidden-lines.mjs'
import { keptByHand, refinementWithout } from '../web/app/imports/api/common/refinement-words.mjs'
import { revertToOriginal, revertedPresentation } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { deckRecord, wearDeckOnSlate } from '../web/app/server/methods/presentationDeck.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { asStored, connectSharedLinks, createPresentationFor, saveDeck } = await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { playedDeckOf, presentationsCoach, presentationsGet, presentationsSetNotes, presentationsSetStyle, qualityOf } = await import('../web/app/server/actions/presentations.mjs')
const { addToStep } = await import('../web/app/server/rooms/steps.mjs')
const { withNoteStep } = await import('../enterprise/server/place-step.mjs').catch(() => ({}))

const ANSWER = 'Quokka sales tripled after the merger'
const tells = (value) => /quokka|tripled|merger/i.test(JSON.stringify(value) ?? '')
const board = (at) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: at }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
const held = (at) => ({ creative: { revision: 1, model: { kind: 'workshop', workshop: board(at) } } })
const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
const nodes = () => [note('intro', 'Your turn', 0, 0), note('two', 'Second', 300, 0), note('three', 'Third', 600, 0), note('answer', ANSWER, 300, 700)]
const { db } = meteor
const turn = (at) => db.slates.updateOne({ _id: 'plan' }, { $set: held(at) })
const me = { userId: 'own' }
// (a page says that it knows the marks of hidden lines; one opened before they were does not)
const oldPage = (method, args) => meteor.call(`presentations.${method}`, me, args)
const page = (method, args) => oldPage(method, ['update', 'publish'].includes(method) ? { marks: true, ...args } : args)
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="two"><text>Second</text></g></svg>'
beforeEach(() => meteor.resetDb())

// a deck planned while the board was answered, changed by its owner: captions, a step's own look, the presenter's notes
async function ready({ styled = true } = {}) {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: nodes(), ...held('yes') })
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  const layout = JSON.parse(JSON.stringify(slateLayout({ options: {}, nodes: nodes() }).layout)), made = deckRecord({ layout, name: 'Plan', style: { id: 'editorial' } })
  const viewpoints = [['intro'], ['two'], ['answer'], ['three']].map((nodeIds, i) => ({ nodeIds, narrative: ['Your turn', 'Before the quokka story', 'Quokka sales tripled', 'Third'][i], duration: 3000 }))
  const direction = { ...made.direction, steps: made.direction.steps.concat({ nodeIds: ['two'], layout: 'statement', headline: 'It tripled!', caption: 'And the merger did it' }) }
  await db.slatePresentations.updateMany({}, { $set: { automatic: false, name: ANSWER, description: 'Why it tripled', presentationData: layout, viewpoints, ...(styled ? { style: { id: 'editorial' }, direction } : { style: null, direction: null }),
    speakerNotes: keepNotes(viewpoints, ['', 'Ask Mia first', 'Pause here, then tell the merger story slowly', 'Thank the class']),
    viewpointsManuallyChanged: { deleted: [], updated: [{ nodeIds: ['answer'], duration: 4000, narrative: 'Quokka sales tripled' }] } } })
  const row = await db.slatePresentations.findOne({})
  assert.ok(tells(row)); return row
}
const stored = async () => {
  const { updated: _a, timestamp: _b, publishedAt: _c, snapshotGeneration: _d, heldWords: _e, saveMark: _h, rewrittenLines: _i, beforeStyle: _j, imagesDay: _f, _id, created: _g, ...row } = await asStored(await db.slatePresentations.findOne({}))
  return JSON.parse(JSON.stringify(row, (key, value) => (key === 'checkedAt' || key === 'at' && typeof value === 'number' && value > 1e12 ? 0 : value)))
}
// what the page has of it now, as its presenter holds it
const opened = () => page('load', { slate: { shareId: 'planShare', name: 'Plan' } })
// the publish dialog's yes: every line it asked about, left empty
const leftEmpty = async (send) => { try { return await send(null) } catch (error) { if (error?.error !== 'lines-left-out') throw error; return send(error.details.lines.map(({ line }) => ({ line, text: '' }))) } }
const publish = (deck, more = {}) => (more.leftOut === 'empty' ? leftEmpty((leftOut) => publish(deck, { ...more, leftOut })) : page('publish', { slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: slateLayout({ options: {}, nodes: nodes() }).layout, viewpoints: deck.viewpoints, direction: deck.direction, style: deck.style, manualViewpointChanges: undefined, ...more }))
const visitor = async () => (await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation
const ctx = async () => ({ deps, now: () => Date.now(), resource: await db.slates.findOne({}) })
const shot = async (id) => deps.latestPresentation('planShare', id ?? 'own')


const caps = (row) => row.viewpoints.map((one) => one.narrative)
const write = (deck, step, text) => { const viewpoints = deck.viewpoints.map((one, i) => (i === step ? { ...one, narrative: text } : one)); return page('update', { presentationId: deck.presentationId, viewpoints, updatedViewpoint: viewpoints[step], before: deck.viewpoints[step] }) }
const refused = (promise) => promise.then(() => 'saved', (e) => (e?.error === 'presentation-changed' || e?.code === 'presentation_changed' ? 'refused' : `failed ${e?.error ?? e?.code} ${e?.reason ?? e?.message}`))
const notes = async (deck, changes) => presentationsSetNotes.handler(me, { shareId: 'planShare', presentationId: deck.presentationId, notes: changes }, await ctx())
const said = async () => { const row = await db.slatePresentations.findOne({}); return (await import('../web/app/imports/api/common/speaker-notes.mjs')).notesForSteps(row.viewpoints, row.speakerNotes) }

for (const styled of [false, true]) test(`the caption box: one line typed over in two tabs is refused for the second; two lines both stand (styled ${styled})`, async () => {
  for (const [step, how] of [[0, 'ordinary'], [2, 'hidden']]) {
    await ready({ styled }); await turn('tray'); const mine = await opened(), theirs = await opened()
    assert.equal(await refused(write(theirs, step, 'First')), 'saved')
    assert.equal(await refused(write(mine, step, 'Second')), 'refused', `${how} line`)
    assert.equal(caps(await stored())[step], 'First', `${how} line: the first stays`)
    // typed what is there already: nothing to refuse
    assert.equal(await refused(write(mine, step, 'First')), 'saved')
  }
  await ready({ styled }); const mine = await opened(), theirs = await opened()
  assert.equal(await refused(write(theirs, 0, 'Theirs on the first')), 'saved')
  assert.equal(await refused(write(mine, 3, 'Mine on the last')), 'saved')
  const now = caps(await stored())
  assert.equal(now[0], 'Theirs on the first'); assert.equal(now[3], 'Mine on the last')
})

for (const styled of [false, true]) test(`the publish window: a hidden line written over in another tab meanwhile is refused, and nothing is published (styled ${styled})`, async () => {
  await ready({ styled }); await turn('tray'); const mine = await opened(), theirs = await opened()
  const asked = await publish(mine, { leftOut: null }).catch((e) => e)
  assert.equal(asked.error, 'lines-left-out')
  await write(theirs, 2, 'Said by the other tab')
  const step = asked.details.lines.find((one) => one.step === 2) ?? asked.details.lines[0]
  assert.equal(await refused(publish(mine, { leftOut: asked.details.lines.map(({ line }) => ({ line, text: line === step.line ? 'We keep this for later' : '' })) })), 'refused')
  assert.equal(caps(await stored())[2], 'Said by the other tab')
  assert.equal(await visitor(), null, 'not published')
})

test('publishing takes the captions as stored: one another tab saved meanwhile is what is published', async () => {
  await ready({ styled: false }); const mine = await opened(), theirs = await opened()
  await write(theirs, 3, 'Changed in the other tab')
  await publish(mine, { leftOut: 'empty' })
  assert.equal(caps(await visitor())[3], 'Changed in the other tab')
  assert.equal(caps(await stored())[3], 'Changed in the other tab')
})

test('speaker notes: the same step changed in two tabs is refused for the second; two steps both stand; without what was read, saved as before', async () => {
  for (const hidden of [false, true]) {
    await ready({ styled: false }); if (hidden) await turn('tray')
    const deck = await opened(), was = await said()
    // (a step whose notes a board hides reads as empty to the page)
    const read = hidden ? (await notes(deck, [{ step: 0, text: '' }])).steps.map((one) => one.speakerNotes) : was
    await notes(deck, [{ step: 1, text: 'Theirs', was: read[1] }])
    await assert.rejects(notes(deck, [{ step: 1, text: 'Mine', was: read[1] }]), (e) => e.code === 'presentation_changed' && /changed in the meantime/.test(e.message))
    assert.equal((await said())[1], 'Theirs')
    await notes(deck, [{ step: 3, text: 'Mine on the last', was: read[3] }])
    const now = await said()
    assert.equal(now[1], 'Theirs'); assert.equal(now[3], 'Mine on the last')
    if (hidden) assert.equal(now[2], was[2], 'a hidden step keeps its words')
    // an agent that sends no `was` sets the notes as it always did
    await notes(deck, [{ step: 1, text: 'An agent\'s' }])
    assert.equal((await said())[1], 'An agent\'s')
  }
})
