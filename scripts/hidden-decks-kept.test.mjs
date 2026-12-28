// A board is cleared, something else of a kept talk is changed, and the board is answered again: the talk has every word it had.
// What is shown, handed out or published meanwhile leaves the answer out; what is saved never does. Every way to change a deck
// is here: the same change is made to a deck whose board stayed answered, and both must be stored alike.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/hidden-decks-kept.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { goneNotes, keepNotes, stepAgain, stepKey, stepStill } from '../web/app/imports/api/common/speaker-notes.mjs'
import { conversationWithout, deckChange, deckMarker, decksWithoutHidden, forgetHiddenOf, linesBack, linesLeftOut, stillShows } from '../web/app/server/methods/hidden-decks.mjs'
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

// the page's layout of the slate, with a caption a style wrote out of the answer: a note of its own there (presentationCompose.mjs)
const pageLayout = (caption) => {
  const { layout } = slateLayout({ options: {}, nodes: nodes() })
  return JSON.parse(JSON.stringify({ ...layout, nodes: [...layout.nodes, { nodeId: 'sb-stage-9-quote', description: caption, metrics: { rotation: 0, bbox: { x: 0, y: 0, width: 100, height: 50 } }, childrenNodes: [] }] }))
}
// a deck planned while the board was answered, changed by its owner: captions, a step's own look, the presenter's notes
async function ready({ styled = true, asks = true } = {}) {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: nodes(), ...held('yes') })
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  const layout = pageLayout('Quokka sales tripled'), made = deckRecord({ layout, name: 'Plan', style: { id: 'editorial' } })
  const viewpoints = [['intro'], ['two'], ['answer'], ['three']].map((nodeIds, i) => ({ nodeIds, narrative: ['Your turn', 'Before the quokka story', 'Quokka sales tripled', 'Third'][i], duration: 3000 }))
  // (in the order the steps play)
  const { local: _byItself, ...agents } = made.direction, direction = { ...agents, steps: made.direction.steps.concat({ nodeIds: ['three'], layout: 'statement', headline: 'It tripled!', caption: 'And the merger did it' }) }
  await db.slatePresentations.updateMany({}, { $set: { automatic: false, name: ANSWER, description: 'Why it tripled', presentationData: layout, viewpoints, ...(styled ? { style: { id: 'editorial' }, direction } : { style: null, direction: null }),
    speakerNotes: keepNotes(viewpoints, ['', asks ? 'Ask Mia first' : '', 'Pause here, then tell the merger story slowly', 'Thank the class']),
    viewpointsManuallyChanged: { deleted: [], updated: [{ nodeIds: ['answer'], duration: 4000, narrative: 'Quokka sales tripled' }] } } })
  const row = await db.slatePresentations.findOne({})
  assert.ok(tells(row)); return row
}
const stored = async () => {
  const { updated: _a, timestamp: _b, publishedAt: _c, snapshotGeneration: _d, heldWords: _e, saveMark: _h, rewrittenLines: _i, beforeStyle: _j, imagesDay: _f, _id, created: _g, ...row } = await asStored(await db.slatePresentations.findOne({}))
  // (each step's lasting name is its own in every talk)
  return JSON.parse(JSON.stringify(row, (key, value) => (key === 'sid' ? undefined : key === 'checkedAt' || key === 'at' && typeof value === 'number' && value > 1e12 ? 0 : value)))
}
// what the page has of it now, as its presenter holds it
const opened = () => page('load', { slate: { shareId: 'planShare', name: 'Plan' } })
// the publish dialog's yes: every line it asked about, left empty
const leftEmpty = async (send) => { try { return await send(null) } catch (error) { if (error?.error !== 'lines-left-out') throw error; return send(error.details.lines.map(({ line }) => ({ line, text: '' }))) } }
const publish = (deck, more = {}) => (more.leftOut === 'empty' ? leftEmpty((leftOut) => publish(deck, { ...more, leftOut })) : page('publish', { slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: pageLayout(''), viewpoints: deck.viewpoints, direction: deck.direction, style: deck.style, manualViewpointChanges: undefined, ...more }))
const visitor = async () => (await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation
const ctx = async () => ({ deps, now: () => Date.now(), resource: await db.slates.findOne({}) })
const shot = async (id) => deps.latestPresentation('planShare', id ?? 'own')

const CHANGES = {
  'a room\'s note joins a step': async () => addToStep(deps, { slate: await db.slates.findOne({}), deck: await shot(), stepIndex: 0, add: ['three'] }),
  'the presenter\'s note of another step': async () => presentationsSetNotes.handler(me, { shareId: 'planShare', notes: [{ step: 1, text: 'Ask Ana first' }] }, await ctx()),
  'the same, of a version by its id': async () => presentationsSetNotes.handler(me, { shareId: 'planShare', presentationId: (await db.slatePresentations.findOne({}))._id, notes: [{ step: 3, text: 'Thank them all' }] }, await ctx()),
  'a note added as a step': async () => { const read = await shot(), { row } = await deps.storedPresentation(read._id); await deps.savePresentation(read._id, withNoteStep(row, await db.slates.findOne({}), 'three').set ?? { showNarrative: true }) },
  'the caption of another step': async () => { const { presentationId, viewpoints } = await opened(), steps = viewpoints.map((one) => ({ ...one })); steps[0].narrative = 'Now you'; await page('update', { presentationId, viewpoints: steps, updatedViewpoint: steps[0] }) },
  'how long the hidden step stays, not its caption': async () => { const { presentationId, viewpoints } = await opened(), steps = viewpoints.map((one) => ({ ...one })); steps[2].duration = 5000; await page('update', { presentationId, viewpoints: steps, updatedViewpoint: steps[2] }) },
  'the order of the steps': async () => { const { presentationId, viewpoints: [a, b, c, d] } = await opened(); await page('update', { presentationId, viewpoints: [d, c, b, a] }) },
  'a step taken out': async () => { const { presentationId, viewpoints: [a, b, c] } = await opened(); await page('update', { presentationId, viewpoints: [a, b, c], deletedViewpoint: { nodeIds: ['three'] } }) },
  'a setting': async () => page('update', { presentationId: (await opened()).presentationId, showNarrative: false }),
  'another style, by an older page': async () => page('update', { presentationId: (await opened()).presentationId, style: 'neon' }),
}
for (const [change, make] of Object.entries(CHANGES)) test(`cleared, then ${change}, then answered again: everything is back`, async () => {
  await ready(); await make(); const never = await stored()
  await ready(); await turn('tray')
  assert.equal(tells(await opened()), false, 'the page is not told'); assert.equal(tells(await shot()), false, 'nor an agent')
  await make()
  const meanwhile = await opened()
  assert.equal(tells(meanwhile), false, `still not told: ${JSON.stringify(meanwhile).match(/.{60}(?:quokka|tripled|merger).{20}/i)?.[0]}`)
  await turn('yes')
  assert.deepEqual(await stored(), never)
})

test('a suggestion kept while the board is cleared: the deck keeps its words, and the answer goes without them', async () => {
  const kept = []
  // a deck that repeats itself; a plain one, which is offered a style
  for (const styled of [true, false]) {
    const begin = async () => {
      const row = await ready({ styled }); if (!styled) return row
      // (four steps of one kind in a row: one of them is offered another look)
      const alike = ['two', 'three', 'intro', 'two'].map((id, at) => ({ layout: 'focus', nodeIds: [id], kicker: '', caption: ['It tripled!', 'Third', 'Your turn', 'And the merger did it'][at] }))
      const direction = { ...row.direction, steps: [row.direction.steps[0], ...alike, row.direction.steps.at(-2)] }
      // (the steps it plays are those of its direction)
      const viewpoints = direction.steps.map(({ nodeIds, caption }) => ({ nodeIds, narrative: caption ?? '', duration: 3000 }))
      await db.slatePresentations.updateMany({}, { $set: { direction, viewpoints }, $unset: { quality: '' } }); return asStored(await db.slatePresentations.findOne({}))
    }
    const keep = async (coachId) => presentationsCoach.handler(me, { shareId: 'planShare', coachId }, await ctx()).catch((error) => error)
    for (const { id } of qualityOf(await begin(), await db.slates.findOne({}))?.coaching ?? []) {
      await begin(); { const got = await keep(id); if (got instanceof Error) { console.log('NOT KEPT', id, got.message); continue } }
      const never = await stored()
      await begin(); const before = await stored(); await turn('tray')
      const answered = await keep(id); await turn('yes'); const back = await stored()
      if (answered instanceof Error) { assert.deepEqual(back, before, id); continue }
      assert.equal(tells(answered), false, `${id}: ${JSON.stringify(answered).match(/.{60}(?:quokka|tripled|merger).{20}/i)?.[0]}`)
      assert.deepEqual(back, never, id); kept.push(`${styled ? 'styled' : 'plain'} ${id}`)
    }
  }
  assert.ok(kept.some((one) => one.startsWith('styled')) && kept.some((one) => one.startsWith('plain')), `kept: ${kept.join(', ')}`)
  console.log('KEPT', kept.join(', '))
})

test('a style worn, and the original brought back, by a page that has the lines blank', async () => {
  const before = await ready(); await turn('tray')
  const deck = await opened(), slate = await db.slates.findOne({}), worn = wearDeckOnSlate(slate, { ...before, ...deck, _id: undefined }, { id: 'neon' })
  assert.equal(tells(worn.deck), false)
  await page('update', { presentationId: deck.presentationId, style: { id: 'neon' }, deck: worn.deck, direction: worn.direction, original: worn.original })
  let now = await stored()
  assert.equal(now.style.id, 'neon'); assert.ok(tells(now.direction), 'its direction has the words'); assert.equal(tells(await opened()), false)
  assert.deepEqual(now.viewpoints.filter(({ nodeIds }) => String(nodeIds) === 'answer').length, worn.deck.steps.filter(({ nodeIds }) => String(nodeIds) === 'answer').length)
  await page('update', { presentationId: deck.presentationId, revert: { deck: worn.deck, direction: worn.direction, style: { id: 'editorial' } } })
  now = await stored(); assert.equal(now.style.id, 'editorial'); assert.ok(tells(now.direction)); assert.deepEqual(now.speakerNotes.map(({ text }) => text), before.speakerNotes.map(({ text }) => text))
})

for (const from of ['Present', 'the slate\'s style panel']) test(`a style worn and taken off again from ${from} while the board is cleared: as when it stays answered`, async () => {
  const wornAndBack = async (clear) => {
    await ready(); if (clear) await turn('tray')
    const deck = await opened(), slate = await db.slates.findOne({})
    // (the deck it plays is kept with the slate, unmarked)
    const worn = wearDeckOnSlate(slate, { ...deck, deck: null, _id: undefined }, { id: 'neon' })
    await page('update', { presentationId: deck.presentationId, style: { id: 'neon' }, deck: worn.deck, direction: worn.direction, original: worn.original })
    if (clear) assert.equal(tells(await opened()), false)
    const { slate: back, presentation } = revertToOriginal(worn.slate); assert.equal(/hiddenWords/.test(JSON.stringify(back)), false); if (clear) assert.equal(tells(presentation), false)
    const row = from === 'Present' ? deck : (await page('forPlayer', { slateShareId: 'planShare', asPublished: false })).presentations[0]
    await (from === 'Present' ? page : oldPage)('update', { presentationId: deck.presentationId, revert: revertedPresentation(back, presentation, row.viewpoints) })
    if (clear) { assert.equal(tells(await opened()), false); await turn('yes') }
    return stored()
  }
  const never = await wornAndBack(false), now = await wornAndBack(true)
  // (the style's own caption and heading for the hidden note's step, made of its words, are made only while it shows)
  const made = (value) => JSON.parse(JSON.stringify(value).replace(/"Zoom: Quokka[^"]*"/g, '""').replace(/"#02 Quokka[^"]*"/g, '"#02"'))
  assert.ok(tells(never.direction))
  assert.deepEqual(made(now), made(never))
})

for (const styled of [true, false]) test(`published while the board is cleared${styled ? '' : ', a plain deck'}: a visitor gets nothing of the answer, its owner loses nothing`, async () => {
  await ready({ styled }); const first = await stored(); await turn('tray')
  const deck = await opened()
  assert.ok(deck.viewpoints[2].hiddenWords?.narrative && !deck.viewpoints[0].hiddenWords, 'the page can say it is hidden, not empty')
  // told first, line by line, and nothing is published
  const told = await publish(deck).then(() => null, (error) => error)
  assert.equal(told?.error, 'lines-left-out'); assert.match(told.reason, /left out of the published version/); assert.ok(told.details.lines.length >= 2); assert.equal(tells(told.details), false)
  assert.equal((await db.slatePresentations.findOne({})).isPublished, undefined); assert.deepEqual(await stored(), first)
  await publish(deck, { leftOut: 'empty' })
  const out = await visitor(), raw = await db.slatePresentations.findOne({})
  assert.ok(out?.isPublished); assert.equal(tells(out), false, JSON.stringify(out).match(/.{60}(?:quokka|tripled|merger).{20}/i)?.[0])
  const { heldWords: kept, speakerNotes: _own, ...row } = raw
  assert.ok(tells(kept)); assert.equal('heldWords' in out, false); assert.equal(tells(row), false, 'and it is in no other field of the row')
  for (const read of [await opened(), await page('forPlayer', { slateShareId: 'planShare' }), await shot(), await page('forPlayer', { slateShareId: 'planShare', asPublished: true })]) { assert.equal('heldWords' in read, false); assert.equal(/heldWords/.test(JSON.stringify(read)), false) }
  // changed after that: the visitor's stays clean, the owner's whole
  const again = await opened(), steps = again.viewpoints.map((one) => ({ ...one })); steps[0].narrative = 'Now you'
  await page('update', { presentationId: again.presentationId, viewpoints: steps, updatedViewpoint: steps[0] })
  assert.equal(tells(await visitor()), false); assert.equal((await visitor()).viewpoints[0].narrative, 'Your turn', 'visitors have it as it was published')
  await turn('yes')
  assert.equal(tells(await visitor()), false, 'answering the board publishes nothing by itself')
  const back = await stored()
  assert.deepEqual(back.viewpoints.map((one) => one.narrative), ['Now you', ...first.viewpoints.slice(1).map((one) => one.narrative)])
  for (const key of ['name', 'description', 'direction', 'speakerNotes', 'presentationData']) assert.deepEqual(back[key], first[key], key)
  await page('unpublish', { presentationId: again.presentationId })
  await page('update', { presentationId: again.presentationId, showNarrative: false })
  const whole = await db.slatePresentations.findOne({}); assert.equal(whole.heldWords, undefined); assert.equal(whole.viewpoints[2].narrative, 'Quokka sales tripled')
})

test('published while the board is cleared, then a step is turned in 3D: the lines held back are not lost, and the turn is kept', async () => {
  const turned = async (hides) => {
    await ready(); if (hides) await turn('tray')
    await publish(await opened(), { leftOut: 'empty' })
    const { presentationId, viewpoints } = await opened()
    await page('update', { presentationId, scenes: [{ step: 1, notes: stepKey(viewpoints[1]), set: { turn: 20 } }] })
    assert.equal(tells(await visitor()), !hides, 'what a visitor gets')
    await turn('yes'); const now = await stored()
    return [now.viewpoints, now.direction, now.speakerNotes]
  }
  const never = await turned(false); assert.equal(never[0][1].lift?.turn, 20); assert.ok(tells(never))
  assert.deepEqual(await turned(true), never)
})

test('published again once the board is answered: all of it goes out', async () => {
  await ready(); await turn('tray'); await publish(await opened(), { leftOut: 'empty' }); await turn('yes')
  await publish(await opened()); const out = await visitor()
  assert.equal(out.name, ANSWER); assert.equal(out.viewpoints[2].narrative, 'Quokka sales tripled'); assert.equal((await db.slatePresentations.findOne({})).heldWords, undefined)
})

test('other words written for a line left out: that line alone changes, and one that gives the answer again is named', async () => {
  await ready({ styled: false }); const first = await stored(); await turn('tray'); const deck = await opened()
  const { lines } = (await publish(deck).catch((error) => error)).details, line = lines.find((one) => one.step === 2)
  const again = await publish(deck, { leftOut: [{ line: line.line, text: 'The merger!' }] }).catch((error) => error)
  assert.equal(again.error, 'lines-left-out'); assert.deepEqual(again.details.lines.filter((one) => one.again).map((one) => one.text), ['The merger!']); assert.deepEqual(await stored(), first, 'and nothing was saved')
  // several at once: a line keeps its number, whatever became of the others
  const both = await publish(deck, { leftOut: lines.map(({ line: at }, i) => ({ line: at, text: i ? 'The merger!' : 'A good start' })) }).catch((error) => error)
  assert.deepEqual(both.details.lines.map(({ line: at, again: once }) => [at, once]), lines.slice(1).map(({ line: at }) => [at, true]))
  // (an answer that does not name every line it leaves out is asked again)
  assert.equal((await publish(deck, { leftOut: [{ line: line.line, text: 'What happened next?' }] }).catch((error) => error)).error, 'lines-left-out')
  await publish(deck, { leftOut: lines.map(({ line: at }) => ({ line: at, text: at === line.line ? 'What happened next?' : '' })) })
  assert.equal((await visitor()).viewpoints[2].narrative, 'What happened next?')
  // the page still has that line blank, and marked: what was written for it stays
  await page('update', { presentationId: deck.presentationId, viewpoints: deck.viewpoints.map((one, i) => (i ? one : { ...one, duration: 4000 })) }); await turn('yes')
  assert.deepEqual((await stored()).viewpoints.map((one) => one.narrative), ['Your turn', 'Before the quokka story', 'What happened next?', 'Third'])
})

test('a page opened while the board was cleared saves after it is answered: nothing it had blank is lost', async () => {
  await ready(); await turn('tray'); const { presentationId, viewpoints } = await opened(), first = await stored(); await turn('yes')
  const steps = viewpoints.map((one) => ({ ...one })); steps[3].narrative = 'And third'
  await page('update', { presentationId, viewpoints: steps, updatedViewpoint: steps[3] })
  assert.deepEqual((await stored()).viewpoints.map((one) => one.narrative), ['Your turn', 'Before the quokka story', 'Quokka sales tripled', 'And third'])
  await publish({ ...(await opened()), viewpoints: steps }); assert.deepEqual((await stored()).viewpoints[2].narrative, first.viewpoints[2].narrative)
  // a caption in sight that its owner clears is cleared
  const all = (await opened()).viewpoints.map((one) => ({ ...one })); all[0].narrative = ''
  await page('update', { presentationId, viewpoints: all, updatedViewpoint: all[0] }); assert.equal((await stored()).viewpoints[0].narrative, '')
})

test('a stored copy that cannot be read stops neither the list of versions nor what is read of it', async () => {
  await ready(); await db.slatePresentations.updateMany({}, { $set: { slateJSON: '{broken', presentationData: '{broken' } }); await turn('tray')
  assert.equal((await page('forPlayer', { slateShareId: 'planShare' })).presentations.length, 1); assert.equal(tells(await opened()), false)
})

const KEY = Buffer.alloc(32, 7)
test('a hidden line finds its words by its mark, wherever its step stands and whatever notes it has', () => {
  const step = (nodeIds, narrative, more) => ({ nodeIds, narrative, ...more }), all = ['a', 'b'], row = { _id: 'p', slateShareId: 's', viewpoints: [step(all, 'Welcome'), step(['a'], 'The quokka'), step(all, 'Quokka again', { kicker: 'Quokka' })], direction: { steps: [{ nodeIds: ['a'], headlines: ['Quokka one', 'Two'] }] } }
  const forget = forgetHiddenOf({ nodes: [note('answer', 'Quokka', 0, 0), note('a', 'A', 0, 0)], ...held('tray') }, row), mark = deckMarker(KEY, row), shown = forget(row, mark), [, b, c] = shown.viewpoints
  assert.equal(tells(shown), false); assert.match(b.hiddenWords.narrative, /^[\w-]{32}$/); assert.deepEqual(Object.keys(c.hiddenWords).sort(), ['kicker', 'narrative'])
  const back = (value, more) => { const lines = linesBack(row, mark, more); return [lines.back(value), lines.lost(), lines.rewritten()] }
  assert.deepEqual(back(shown.viewpoints), [row.viewpoints, 0, null]); assert.deepEqual(back(shown.direction)[0], row.direction)
  assert.deepEqual(back([c, { ...b, nodeIds: ['z', 'y'] }, b])[0], [row.viewpoints[2], step(['z', 'y'], 'The quokka'), row.viewpoints[1]], 'moved, other notes, copied')
  assert.deepEqual(back([{ nodeIds: ['a'], narrative: '' }])[0], [step(['a'], '')], 'an empty line is an empty line')
  // written over: the new words stay, and whoever still has the old mark gets them
  const [typed, , rewritten] = back([{ ...b, narrative: 'Now you' }]); assert.deepEqual(typed, [step(['a'], 'Now you')])
  const later = { ...row, viewpoints: [step(['a'], 'Now you')] }
  assert.deepEqual(linesBack(later, mark, { rewritten }).back([b]), [step(['a'], 'Now you')]); assert.equal(back([{ ...b, hiddenWords: { narrative: 'x'.repeat(32) } }])[1], 1)
  // another deck, another slate or another server makes another mark, and a page that had the words itself sends them
  for (const other of [deckMarker(KEY, { ...row, _id: 'q' }), deckMarker(KEY, { ...row, slateShareId: 't' }), deckMarker(Buffer.alloc(32, 8), row)]) assert.notEqual(other('The quokka'), b.hiddenWords.narrative)
  assert.deepEqual(back([{ nodeIds: ['a'], narrative: '', hiddenWords: { narrative: { was: 'As it was' } } }]), [[step(['a'], 'As it was')], 0, null])
  assert.deepEqual(linesLeftOut({ name: 'x', viewpoints: [{ narrative: 'x' }, { narrative: 'y' }] }, (deck) => JSON.parse(JSON.stringify(deck).replaceAll('"x"', '""')), (words) => `mark of ${words}`), [{ line: 'mark of x', step: null, what: 'name', text: 'x' }])
})

// (the others: a new plan, one put in an automatic plan's place; the copy for a new slate; publishing; the picture of a published one)
test('every change to a kept deck on the server goes one way (saveDeck)', async () => {
  const root = new URL('../web/app/server/', import.meta.url), found = []
  for (const file of await readdir(root, { recursive: true })) if (/\.m?js$/.test(file) && !file.includes('node_modules')) {
    for (const [, line] of (await readFile(new URL(file, root), 'utf8')).matchAll(/(SlatePresentations\.(?:updateAsync|upsertAsync|insertAsync)\([^\n]*)/g)) found.push(`${file}: ${line}`)
  }
  // (six that make, publish or save a deck, the next version beside another one among them: nextVersion; the seventh writes the speaker notes alone: moveNotes)
  assert.deepEqual(found.map((line) => line.split(':')[0]).sort(), ['actions/mount.js', ...Array(7).fill('methods/presentations.js')].sort(), found.join('\n'))
  assert.equal(typeof saveDeck, 'function')
})

test('the lines left out, as the page shows them: by step, and in their places after a refusal', async () => {
  const { leftOutAfter, leftOutLabels, leftOutTitle } = await import('../web/app/imports/ui/components/presentations/leftOutWords.mjs')
  const lines = [{ line: 0, step: null, what: 'name' }, { line: 1, step: 2, what: 'step' }, { line: 2, step: 2, what: 'step' }, { line: 3, step: 4, what: 'step' }]
  assert.deepEqual(leftOutLabels(lines), ["The presentation's name", 'Step 3, line 1', 'Step 3, line 2', 'Step 5'])
  assert.deepEqual([leftOutTitle(lines), leftOutTitle(lines.slice(3))], ['Publish without 4 lines?', 'Publish without 1 line?'])
  const after = leftOutAfter(lines, [{ line: 2, step: 2, what: 'step', again: true, text: 'x' }])
  assert.deepEqual(after.map(({ line, again }) => [line, again]), [[0, undefined], [1, undefined], [2, true], [3, undefined]])
  assert.deepEqual(leftOutAfter(after, [{ line: 3, step: 4, again: true }]).map(({ again }) => again), [undefined, undefined, undefined, true])
  assert.deepEqual(leftOutAfter(null, lines), lines)
})

test('the conversation about a plan, as the model reads it while a board hides the answer: all of it but the answer', () => {
  const plan = (words) => ({ name: 'Plan', viewpoints: [{ nodeIds: ['intro'], narrative: 'Your turn' }, { nodeIds: ['answer'], narrative: `And here: ${words}` }] })
  for (const words of ['Quokka sales tripled', 'It is Paris', 'Paris', 'We won it', '答案是巴黎', '5%', '42']) {
    const slate = (at) => ({ nodes: [note('intro', 'Your turn', 0, 0), note('answer', words, 0, 200)], ...held(at) }), system = (more) => `Plan the camera. The notes: Your turn${more}`
    const said = (content, role = 'assistant') => ({ prompt: { role, content } })
    const rows = [{ version: 1, systemPrompt: system(`, ${words}`), systemPromptRef: 'r' }, said([{ type: 'text', text: 'Create it.', cache_control: { type: 'ephemeral' } }], 'user'), said(JSON.stringify(plan(words))), said('Viewpoints received.', 'user'),
      said([{ type: 'text', text: `The answer: ${words}` }, { type: 'tool_use', id: 't1', name: 'createPresentation', input: plan(words) }]), said([{ type: 'tool_result', tool_use_id: 't1', content: 'Viewpoints received.' }], 'user'), said([{ type: 'text', text: `Say ${words} in step 1` }], 'user'), said([{ type: 'text', text: 'Shorter captions' }], 'user')]
    const before = structuredClone(rows), read = (at) => { const forget = forgetHiddenOf(slate(at), { presentationData: null }); return forget ? conversationWithout(rows, forget, { systemPrompt: system(''), ours: ['Create it.', 'Viewpoints received.'] }) : rows }
    const now = read('tray')
    assert.equal(JSON.stringify(now).includes(words), false, `${words}: ${JSON.stringify(now)}`)
    assert.equal(now.length, rows.length); assert.deepEqual([now[1], now[3], now[5], now[7]], [rows[1], rows[3], rows[5], rows[7]])
    assert.deepEqual([now[0].systemPrompt, now[0].systemPromptRef], [system(''), 'r'])
    // the plan it made stays, step by step
    const { viewpoints } = JSON.parse(now[2].prompt.content), used = now[4].prompt.content[1]
    for (const steps of [viewpoints, used.input.viewpoints]) assert.deepEqual(steps, [{ nodeIds: ['intro'], narrative: 'Your turn' }, { nodeIds: ['answer'], narrative: '' }], words)
    assert.equal(used.id, 't1'); assert.match(now[6].prompt.content[0].text, /^Left out: a board/)
    assert.deepEqual(rows, before, 'and the stored one keeps it'); assert.deepEqual(read('yes'), rows)
  }
})

test('a refinement asked from a page that still has a hidden line: the model reads everything of it but that line', () => {
  const slate = (at) => ({ nodes: nodes(), ...held(at) }), read = (message, at) => { const forget = forgetHiddenOf(slate(at), { presentationData: null }); return forget ? refinementWithout(message, forget.told) : message }
  const change = (id, narrative, more = {}) => ({ nodeIds: [id], duration: 4000, narrative, ...more }), deleted = [{ nodeIds: ['three'] }]
  const by = (...updated) => `Shorter, please.${keptByHand({ updated, deleted })}`
  // (the page has the words in its own state: the board was cleared after it had them)
  const asked = by(change('intro', 'Your turn'), change('answer', 'Quokka sales "tripled"; who knew. Really'), change('two', 'Second'))
  assert.ok(tells(asked)); assert.equal(read(asked, 'yes'), asked)
  assert.equal(read(asked, 'tray'), by(change('intro', 'Your turn'), change('answer', '', { hiddenWords: { narrative: 'mark' } }), change('two', 'Second')))
  for (const at of ['yes', 'tray']) assert.equal(read(by(change('intro', 'Your turn')), at), by(change('intro', 'Your turn')))
  // what they typed is their own
  assert.equal(read('Say that quokka sales tripled', 'tray'), 'Say that quokka sales tripled'); assert.equal(keptByHand({ updated: [], deleted: [] }), ''); assert.equal(keptByHand(undefined), '')
  // and that is what goes out, from both ends
  assert.match(readFileSync('server/methods/presentations.js', 'utf8'), /text: prompts\.refinement\(\(forget \? refinementWithout\(refinementMessage, forget\.told\) : String\(refinementMessage\)\)\.slice\(/)
  assert.match(readFileSync('imports/ui/components/PresentSlate.jsx', 'utf8'), /refinementMessage \+= keptByHand\(manualViewpointChanges\)/)
})

test('a talk already public goes out without the answers when its board is cleared, and is stored as it was; whoever may edit is told, and can publish it again', async () => {
  const shown = () => page('stillShown', { slateShareId: 'planShare' }), again = (leftOut) => page('publishAgain', { slateShareId: 'planShare', ...(leftOut && { leftOut }) })
  for (const styled of [true, false]) {
    await ready({ styled }); await publish({ ...(await opened()), viewpoints: (await stored()).viewpoints }); const first = await stored(), out = await visitor()
    assert.ok(tells(out)); assert.deepEqual(await shown(), { talk: false, links: 0 }, 'the board is answered')
    await turn('tray')
    assert.equal(tells(await visitor()), false); assert.deepEqual(await stored(), first, 'nothing stored changes by itself'); assert.deepEqual(await shown(), { talk: true, links: 0 })
    for (const who of [{ userId: null }, { userId: 'visitor' }]) {
      assert.equal(await meteor.call('presentations.stillShown', who, { slateShareId: 'planShare' }), null)
      await assert.rejects(meteor.call('presentations.publishAgain', who, { slateShareId: 'planShare', leftOut: [] }))
    }
    const asked = await again().catch((error) => error); assert.equal(asked.error, 'lines-left-out'); assert.equal(tells(asked.details), false); assert.equal(tells(asked.reason), false)
    assert.deepEqual(await stored(), first, 'nor before its owner says so')
    await again(asked.details.lines.map(({ line, step }) => ({ line, text: step === 2 ? 'What happened next?' : '' })))
    const now = await visitor(); assert.equal(tells(now), false, JSON.stringify(now).match(/.{60}(?:quokka|tripled|merger).{20}/i)?.[0]); assert.equal(now.viewpoints[2].narrative, 'What happened next?')
    assert.deepEqual(await shown(), { talk: false, links: 0 })
    await turn('yes'); const back = await stored()
    assert.equal(back.viewpoints[1].narrative, first.viewpoints[1].narrative); assert.equal(back.name, first.name); assert.deepEqual(back.speakerNotes, first.speakerNotes)
  }
  // a talk that says nothing of the note but draws it
  await ready({ styled: false }); await db.slatePresentations.updateMany({}, { $set: { name: 'Plan', description: '', viewpointsManuallyChanged: null, viewpoints: [{ nodeIds: ['intro'], narrative: 'Your turn', duration: 3000 }] } })
  await publish(await opened(), { svg: SVG.replace('</svg>', `<g data-node-id="answer"><text>${ANSWER}</text></g></svg>`) }); await turn('tray')
  assert.deepEqual(await shown(), { talk: true, links: 0 }); await again(); assert.equal(tells(await visitor()), false); assert.deepEqual(await shown(), { talk: false, links: 0 })
})

test('shared links join the same notice', async () => {
  const { stillShownWords } = await import('../web/app/imports/ui/components/presentations/stillShownWords.mjs')
  const LEFT = 'The published presentation leaves these answers out while they are hidden.'
  assert.deepEqual([{}, { talk: true }, { links: 1 }, { links: 2 }, { talk: true, links: 1 }, { talk: true, links: 2 }].map(stillShownWords), ['', LEFT, '1 shared link still shows these answers.',
    '2 shared links still show these answers.', `${LEFT} 1 shared link still shows these answers.`, `${LEFT} 2 shared links still show these answers.`])
  await ready(); let links = 2
  connectSharedLinks({ count: async (slate, user) => (slate.shareId === 'planShare' && user._id === 'own' ? links : 0), update: async () => { links = 0; return 2 } })
  try {
    assert.deepEqual(await page('stillShown', { slateShareId: 'planShare' }), { talk: false, links: 2 })
    await assert.rejects(meteor.call('presentations.updateLinks', { userId: null }, { slateShareId: 'planShare' }))
    assert.equal(await page('updateLinks', { slateShareId: 'planShare' }), 2); assert.deepEqual(await page('stillShown', { slateShareId: 'planShare' }), { talk: false, links: 0 })
  } finally { connectSharedLinks({ count: async () => 0, update: async () => 0 }) }
})

test('a page opened before the marks: nothing is written when a hidden line would be lost, and everything else is', async () => {
  await ready({ styled: false }); const first = await stored(); await turn('tray'); const { hiddenWords: _none, ...bare } = { hiddenWords: null }, deck = await opened()
  const plain = deck.viewpoints.map(({ hiddenWords: _mark, ...one }) => ({ ...bare, ...one }))
  for (const save of [() => oldPage('update', { presentationId: deck.presentationId, viewpoints: plain }), () => oldPage('publish', { slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', viewpoints: plain, leftOut: [] })]) {
    const refused = await save().then(() => null, (error) => error); assert.equal(refused?.error, 'presentation-changed'); assert.match(refused.reason, /Open it again/); assert.deepEqual(await stored(), first)
  }
  await oldPage('update', { presentationId: deck.presentationId, name: 'Mine' }); assert.equal((await stored()).name, 'Mine')
  // answered: that page has every line in sight, and one it empties is empty
  await turn('yes'); const whole = (await opened()).viewpoints; await oldPage('update', { presentationId: deck.presentationId, viewpoints: [{ ...whole[0], narrative: '' }, ...whole.slice(1)] })
  assert.deepEqual((await stored()).viewpoints.map((one) => one.narrative), ['', 'Before the quokka story', 'Quokka sales tripled', 'Third'])
})

test('somebody else changed the hidden words meanwhile: nothing is written, and their words stay', async () => {
  await ready({ styled: false }); await turn('tray'); const old = await opened(); await turn('yes')
  const now = await opened(), steps = now.viewpoints.map((one) => ({ ...one })); steps[2].narrative = 'Quokka sales, in short'; await page('update', { presentationId: now.presentationId, viewpoints: steps, updatedViewpoint: steps[2], before: now.viewpoints[2] }); const after = await stored()
  await turn('tray'); const mine = old.viewpoints.map((one, i) => (i ? one : { ...one, narrative: 'Now you' }))
  assert.equal((await page('update', { presentationId: old.presentationId, viewpoints: mine }).catch((error) => error)).error, 'presentation-changed'); await turn('yes'); assert.deepEqual(await stored(), after)
  // typed over while it was hidden: whoever still has the old page keeps the new words
  await turn('tray'); const [one, two] = [await opened(), await opened()], over = one.viewpoints.map((step, i) => (i === 2 ? { ...step, narrative: 'What came next' } : step)); await page('update', { presentationId: one.presentationId, viewpoints: over })
  await page('update', { presentationId: two.presentationId, viewpoints: two.viewpoints.map((step, i) => (i ? step : { ...step, narrative: 'Now you' })) }); await turn('yes')
  assert.deepEqual((await stored()).viewpoints.map((step) => step.narrative), ['Now you', 'Before the quokka story', 'What came next', 'Third'])
})

test('every hidden line that is stored comes back, or nothing is saved: whatever a page leaves out without saying so', async () => {
  const bare = (steps) => withoutMarks(steps), refused = async (args) => { const before = await stored(); assert.equal((await page('update', args).catch((error) => error)).error, 'presentation-changed'); assert.deepEqual(await stored(), before, 'nothing is written') }
  await ready({ styled: false }); await turn('tray'); const { presentationId, viewpoints: steps } = await opened(), words = (i, narrative) => steps.map((one, k) => (k === i ? { ...one, narrative } : one))
  // a live talk led again after a reload has its blanks without marks; a step that is simply not there; one emptied by a page that only had the mark
  await refused({ presentationId, viewpoints: bare(words(0, 'Now you')), updatedViewpoint: { ...steps[0], narrative: 'Now you' }, before: steps[0] })
  await refused({ presentationId, viewpoints: steps.filter((_, k) => k !== 2) })
  const emptied = { nodeIds: steps[2].nodeIds, narrative: '', duration: 3000 }
  await refused({ presentationId, viewpoints: steps.map((one, k) => (k === 2 ? emptied : one)), updatedViewpoint: emptied, before: steps[2] })
  // said so: the step deleted
  await page('update', { presentationId, viewpoints: steps.filter((_, k) => k !== 2), deletedViewpoint: steps[2] }); await turn('yes')
  assert.deepEqual((await stored()).viewpoints.map((one) => one.narrative), ['Your turn', 'Before the quokka story', 'Third'])
  // emptied by somebody who saw the words: it stays empty, also for whoever comes later
  await ready({ styled: false }); const seen = await opened(), gone = { ...seen.viewpoints[2], narrative: '' }
  await page('update', { presentationId: seen.presentationId, viewpoints: seen.viewpoints.map((one, k) => (k === 2 ? gone : one)), updatedViewpoint: gone, before: seen.viewpoints[2] })
  await turn('tray'); const later = await opened(); assert.equal(later.viewpoints[2].hiddenWords, undefined, 'empty, not hidden')
  await page('update', { presentationId: later.presentationId, viewpoints: later.viewpoints.map((one, k) => (k ? one : { ...one, narrative: 'Now you' })), before: later.viewpoints[0] }); await turn('yes')
  assert.deepEqual((await stored()).viewpoints.map((one) => one.narrative), ['Now you', 'Before the quokka story', '', 'Third'])
})

test('a hidden line on a step this page has not heard of stays, and the page\'s change is saved', async () => {
  await ready({ styled: false }); await turn('tray'); const old = await opened()
  await deps.savePresentation(old.presentationId, { viewpoints: [...(await deps.storedPresentation(old.presentationId)).row.viewpoints, { nodeIds: ['two'], narrative: 'Quokka sales, one more time', duration: 3000 }] })
  const change = (deck) => page('update', { presentationId: deck.presentationId, viewpoints: deck.viewpoints.map((one, k) => (k ? one : { ...one, narrative: 'Now you' })), updatedViewpoint: { ...deck.viewpoints[0], narrative: 'Now you' }, before: deck.viewpoints[0] })
  // (the line this page has not heard of is on a step with a name of its own: it stays, so there is nothing to refuse)
  await change(old); assert.equal((await opened()).viewpoints.length, 5); await change(await opened()); await turn('yes')
  assert.deepEqual((await stored()).viewpoints.map((one) => one.narrative), ['Now you', 'Before the quokka story', 'Quokka sales tripled', 'Third', 'Quokka sales, one more time'])
})

test('a published talk read or exported by somebody else goes without what a board hides by now; the talk stays as it is', async () => {
  await ready({ styled: false }); await publish(await opened()); await db.slates.updateOne({ _id: 'plan' }, { $set: { 'options.isPublic': true, 'options.isPrivate': false } })
  await db.users.insertOne({ _id: 'else', orgId: 'B', profile: { firstName: 'Eve' }, emails: [] })
  const before = await db.slatePresentations.findOne({}), read = async () => presentationsGet.handler({ userId: 'else' }, { shareId: 'planShare' }, await ctx())
  assert.ok(tells((await read()).steps ?? (await read()).body)); await turn('tray')
  const summary = await read(); assert.equal(tells(summary), false); assert.equal(JSON.stringify(summary).includes('"answer"'), false, 'nor its id')
  const row = await playedDeckOf(deps, 'planShare', { userId: 'else' }, await db.slates.findOne({}), { withSteps: true }); assert.equal(tells(row), false, 'what the exports are made of')
  assert.deepEqual(await db.slatePresentations.findOne({}), before); assert.ok(tells(await deps.publishedPresentation('planShare')), 'a copy is made of the whole one')
})

test('a presentation removed meanwhile is not written from what was only read of it', async () => {
  await ready({ styled: false }); await turn('tray'); const none = { ...deps, storedPresentation: async () => null, savePresentation: async () => assert.fail('written') }
  await assert.rejects(presentationsSetNotes.handler(me, { shareId: 'planShare', notes: [{ step: 0, text: 'Hello' }] }, { ...(await ctx()), deps: none }), (error) => error.status === 409)
  assert.equal((await addToStep(none, { slate: await db.slates.findOne({}), deck: await shot(), stepIndex: 0, add: ['two'] })).deck, false)
})

test('Revert without the server\'s own copy is done all the same, and says that lines are missing', async () => {
  await ready(); await turn('tray'); const deck = await opened(), slate = await db.slates.findOne({}), worn = wearDeckOnSlate(slate, { ...deck, deck: null, _id: undefined }, { id: 'neon' })
  assert.match(worn.original, /^[0-9a-f]{24}$/)
  await page('update', { presentationId: deck.presentationId, style: { id: 'neon' }, deck: worn.deck, direction: worn.direction }) // (no id: no copy)
  const { slate: back, presentation } = revertToOriginal(worn.slate), revert = revertedPresentation(back, presentation, deck.viewpoints); assert.equal(revert.original, worn.original); assert.equal(revert.blanks, true)
  // (the camera over the slate back at its original names no style: a style it named before, maybe only Slatebox's
  // suggestion, is not kept beside it as if it were worn: style-only-when-chosen.test.mjs)
  assert.equal((await page('update', { presentationId: deck.presentationId, revert })).linesMissing, true); assert.equal((await stored()).style, null)
  // worn again, a second record: another id
  assert.notEqual(wearDeckOnSlate(slate, { ...deck, deck: null, _id: undefined }, { id: 'neon' }).original, worn.original)
})

test('Revert with the server\'s own copy, which has no steps: a hidden line that is not there any more is not left blank without a word', async () => {
  const reverted = async (meanwhile) => {
    await ready(); await turn('tray'); const deck = await opened(), slate = await db.slates.findOne({}), worn = wearDeckOnSlate(slate, { ...deck, deck: null, _id: undefined }, { id: 'neon' })
    await page('update', { presentationId: deck.presentationId, style: { id: 'neon' }, deck: worn.deck, direction: worn.direction, original: worn.original })
    const say = async (change) => { const { row } = await deps.storedPresentation(deck.presentationId); await deps.savePresentation(deck.presentationId, { viewpoints: change(row.viewpoints) }) }
    await say((steps) => [...steps, { nodeIds: ['answer', 'three'], narrative: 'The merger tripled it, I say', duration: 3000 }])
    const again = await opened(), { slate: back, presentation } = revertToOriginal(worn.slate); await meanwhile?.(say)
    const got = await page('update', { presentationId: deck.presentationId, revert: revertedPresentation(back, presentation, again.viewpoints) })
    return { told: got.linesMissing === true, line: (await stored()).viewpoints.find((one) => String(one.nodeIds) === 'answer,three')?.narrative ?? 'taken off' }
  }
  assert.deepEqual(await reverted(), { told: false, line: 'The merger tripled it, I say' }, 'nothing is missing: no false alarm')
  assert.deepEqual(await reverted((say) => say((steps) => steps.slice(0, -1).concat({ nodeIds: ['answer', 'two'], narrative: 'Quokka, other words of an agent', duration: 3000 }))), { told: true, line: 'taken off' }, 'an agent took that step off meanwhile: it does not come back blank')
})

test('an agent wears a style while the board is cleared: the captions and kickers its person wrote stay, in the steps too', async () => {
  const wear = async (clear) => {
    await ready({ asks: false }); const { row } = await deps.storedPresentation((await db.slatePresentations.findOne({}))._id)
    await deps.savePresentation(row._id, { direction: { ...row.direction, local: false, steps: row.direction.steps.map((one, i) => (String(one.nodeIds) === 'answer' ? { ...one, kicker: `Quokka part ${i}`, caption: `The merger, in my own words ${i}`, headline: `Tripled, I say ${i}` } : one)) } })
    if (clear) await turn('tray'); await presentationsSetStyle.handler(me, { shareId: 'planShare', style: 'neon' }, await ctx()); if (clear) await turn('yes')
    return stored()
  }
  const own = /The merger, in my own words|Quokka part|Tripled, I say|And the merger did it|It tripled!/, lines = (steps) => steps.flatMap((one, i) => ['narrative', 'kicker'].filter((field) => own.test(one[field] ?? '')).map((field) => `${i} ${field}: ${one[field]}`))
  const never = await wear(false), now = await wear(true)
  assert.ok(lines(never.viewpoints).length >= 2, 'the steps say what the person wrote')
  assert.deepEqual(lines(now.viewpoints), lines(never.viewpoints)); assert.deepEqual(lines(now.deck.steps), lines(never.deck.steps))
})

test('an agent is told when a style has no place for a step its person speaks to, and nothing changes', async () => {
  // (that step is in the presentation, not in its art direction, so the style makes none of it)
  await ready(); const before = await stored(), { options } = await db.slates.findOne({})
  await assert.rejects(async () => presentationsSetStyle.handler(me, { shareId: 'planShare', style: 'neon' }, await ctx()), (error) => error.status === 409 && error.details.reason === 'steps_left_out' && /step 1 \("Before the quokka story"\)/.test(error.message))
  assert.deepEqual(await stored(), before); assert.deepEqual((await db.slates.findOne({})).options, options)
})

test('an agent wears a style while its person writes a hidden line anew: the new words are in the deck', async () => {
  const save = deps.saveCore.save, meanwhile = async (change, run) => { let once = true; deps.saveCore.save = async (...args) => { const saved = await save(...args); if (once) { once = false; await change() } return saved }; try { return await run() } finally { deps.saveCore.save = save } }
  const said = async (caption) => { const deck = (await deps.storedPresentation((await db.slatePresentations.findOne({}))._id)).row; await deps.savePresentation(deck._id, { direction: { ...deck.direction, steps: deck.direction.steps.map((one) => (String(one.nodeIds) === 'answer' ? { ...one, headline: caption } : one)) } }) }
  const wear = async () => presentationsSetStyle.handler(me, { shareId: 'planShare', style: 'neon' }, await ctx()), headlines = (row) => row.direction.steps.map((one) => one.headline)
  // the same as when it was written before the agent began, and never blank
  await ready({ asks: false }); await said('Quokka sales, newer'); await turn('tray'); await wear(); await turn('yes'); const first = await stored()
  await ready({ asks: false }); await turn('tray'); await meanwhile(() => said('Quokka sales, newer'), wear); await turn('yes'); const between = await stored()
  assert.ok(headlines(first).includes('Quokka sales, newer')); assert.deepEqual(headlines(between), headlines(first)); assert.deepEqual(between.viewpoints, first.viewpoints)
  // somebody who never stops changing it: said so, and what they wrote stands
  await ready({ asks: false }); await turn('tray'); const busy = deps.savePresentation; let n = 0
  deps.savePresentation = async (id, set, since) => { if (since === undefined) return busy(id, set); n += 1; await busy(id, { name: `Plan ${n}` }); return busy(id, set, since) }
  try { await assert.rejects(wear(), (error) => error.status === 409 && /wears the style/.test(error.message)) } finally { deps.savePresentation = busy }
  assert.equal((await stored()).style.id, 'editorial'); assert.equal((await stored()).name, `Plan ${n}`)
})

test('a page that reads the deck again finds its step, also when it is gone', () => {
  const step = (...nodeIds) => ({ nodeIds, narrative: nodeIds.join(' ') }), was = [step('a', 'b'), step('a', 'b', 'c'), step('d')]
  assert.deepEqual([stepAgain(was, [was[2], was[0], was[1]], 0), stepAgain(was, [was[1], was[2]], 0), stepAgain(was, [was[0]], 2)], [1, 0, 0])
  assert.deepEqual([stepStill(was, [was[2], was[0], was[1]], 0), stepStill(was, [was[1], was[2]], 0), stepStill(was, [], 1)], [1, -1, -1])
})

test('a note joins a step while its presenter writes another caption: both are there', async () => {
  await ready({ styled: false }); const save = deps.savePresentation, deck = await shot(); let once = true, change = ([first, ...rest]) => [...rest.map((one) => (one.narrative === 'Third' ? { ...one, narrative: 'Third, newer' } : one)), first]
  const between = { ...deps, savePresentation: async (id, set, since) => { if (once) { once = false; const { row } = await deps.storedPresentation(id); await save(id, { viewpoints: change(row.viewpoints) }) } return save(id, set, since) } }
  assert.equal((await addToStep(between, { slate: await db.slates.findOne({}), deck, stepIndex: 0, add: ['two'] })).deck, true)
  const { viewpoints } = await stored(); assert.deepEqual(viewpoints.map((one) => [one.nodeIds.join(), one.narrative]), [['two', 'Before the quokka story'], ['answer', 'Quokka sales tripled'], ['three', 'Third, newer'], ['intro,two', 'Your turn']], 'the step it was meant for, which went to the end')
  // taken out meanwhile: no other step gets the note
  once = true; change = (steps) => steps.slice(0, 3); const again = await shot()
  assert.equal((await addToStep(between, { slate: await db.slates.findOne({}), deck: again, stepIndex: 3, add: ['three'] })).deck, false)
  assert.deepEqual((await stored()).viewpoints.map((one) => one.nodeIds.join()), ['two', 'answer', 'three'])
})

test('the marks go to whoever edits the deck, and nowhere else', async () => {
  const marked = (value) => /hiddenWords|saveMark|rewrittenLines|beforeStyle/.test(JSON.stringify(value) ?? '')
  for (const styled of [true, false]) {
    await ready({ styled }); await turn('tray'); const deck = await opened(); assert.ok(marked(deck))
    assert.equal(marked(await shot()), false, 'an agent'); await publish(deck, { leftOut: 'empty' }); const { saveMark: _own, ...row } = await db.slatePresentations.findOne({}); assert.equal(/hiddenWords/.test(JSON.stringify(row)), false, 'nothing of them is stored')
    assert.equal(marked(await visitor()), false, 'a visitor'); assert.equal(marked(await page('forPlayer', { slateShareId: 'planShare', asPublished: true })), false, 'what is played')
  }
})

test('two changes saved at the same moment, a talk published: both are kept, in any order, and no visitor gets the answer', async () => {
  const caption = async () => { const { presentationId, viewpoints } = await opened(), steps = viewpoints.map((one) => ({ ...one })); steps[0].narrative = 'Now you'; await page('update', { presentationId, viewpoints: steps, updatedViewpoint: steps[0] }) }
  const spoken = async () => presentationsSetNotes.handler(me, { shareId: 'planShare', notes: [{ step: 1, text: 'Ask Ana first' }] }, await ctx())
  const named = async () => page('update', { presentationId: (await db.slatePresentations.findOne({}))._id, name: 'The quokka plan' })
  const out = async () => { const row = await db.slatePresentations.findOne({}); assert.equal(tells({ ...row, heldWords: null, speakerNotes: null, quality: null }), false) }
  for (const order of [[caption, spoken, named], [named, caption, spoken], [spoken, named, caption]]) {
    await ready({ styled: false }); await turn('tray'); await publish(await opened(), { leftOut: 'empty' })
    await Promise.all(order.map((save) => save())); await out(); await turn('yes'); const now = await stored()
    assert.deepEqual([now.name, now.viewpoints.map((one) => one.narrative), now.speakerNotes.map((one) => one.text)], ['The quokka plan', ['Now you', 'Before the quokka story', 'Quokka sales tripled', 'Third'], ['Ask Ana first', 'Pause here, then tell the merger story slowly', 'Thank the class']])
  }
  // published at the very moment something else of it is saved
  for (const save of [spoken, named, caption]) for (const wait of [0, 1, 3]) {
    await ready({ styled: false }); await turn('tray'); const deck = await opened()
    await Promise.all([publish(deck, { leftOut: 'empty' }), new Promise((resolve) => { setTimeout(resolve, wait) }).then(save)])
    await out(); await turn('yes'); const now = await stored()
    if (save === named) assert.equal(now.name, 'The quokka plan'); else assert.equal(now.name, ANSWER)
    assert.equal(now.viewpoints[2].narrative, 'Quokka sales tripled'); assert.equal(now.viewpoints[1].narrative, 'Before the quokka story')
    if (save === spoken) assert.equal(now.speakerNotes[0].text, 'Ask Ana first')
  }
})

test('the hidden note reworded, or its board gone, while the page is open: what the page had blank is still kept', async () => {
  for (const change of [{ $set: { 'nodes.3.options.text': 'Wombat rents rose' } }, { $unset: { creative: '' } }]) for (const styled of [false, true]) {
    await ready({ styled }); const first = await stored(); await turn('tray'); const deck = await opened(); await db.slates.updateOne({ _id: 'plan' }, change)
    await publish(deck, { leftOut: 'empty' }); await turn('yes'); const now = await stored()
    assert.deepEqual(now.viewpoints.map((one) => one.narrative), first.viewpoints.map((one) => one.narrative))
    for (const step of first.direction?.steps ?? []) if (step.headline) assert.ok(now.direction.steps.some((one) => one.headline === step.headline), step.headline)
  }
})

test('speaker notes read and sent back by an agent: a hidden one is not cleared by its blank, and says it is hidden', async () => {
  for (const published of [false, true]) {
    await ready({ styled: false }); await turn('tray')
    if (published) await publish(await opened(), { leftOut: 'empty' })
    const said = await presentationsSetNotes.handler(me, { shareId: 'planShare', notes: [{ step: 1, text: 'Ask Ana first' }] }, await ctx()), at = said.steps.findIndex((one) => one.speakerNotesHidden)
    assert.ok(at >= 0); assert.equal(said.steps[at].speakerNotes, ''); assert.equal(said.steps.filter((one) => one.speakerNotesHidden).length, 1)
    await presentationsSetNotes.handler(me, { shareId: 'planShare', notes: said.steps.map(({ step, speakerNotes }) => ({ step, text: speakerNotes })) }, await ctx())
    await turn('yes'); assert.deepEqual((await stored()).speakerNotes.map((one) => one.text), ['Ask Ana first', 'Pause here, then tell the merger story slowly', 'Thank the class'])
    // one in sight is cleared by a blank, and a hidden one written over takes the new words
    await turn('tray'); await presentationsSetNotes.handler(me, { shareId: 'planShare', notes: [{ step: 1, text: '' }, { step: at, text: 'Slower' }] }, await ctx())
    await turn('yes'); assert.deepEqual((await stored()).speakerNotes.map((one) => one.text), ['Slower', 'Thank the class'])
  }
})

// Ways to lose a word. Each is made with the board answered all along (control) and with it cleared meanwhile.
test('every way to lose a word: a deck changed while its board was cleared is stored as one whose board stayed answered', async () => {
  const say = (row) => ({ captions: row.viewpoints.map((one) => one.narrative), notes: (row.speakerNotes || []).map((one) => one.text), manual: (row.viewpointsManuallyChanged?.updated || []).map((one) => one.narrative), name: row.name })
  const both = async (what, begin, make) => {
    const out = {}
    for (const at of ['yes', 'tray']) {
      await begin(); await turn(at)
      let error = ''; try { await make() } catch (e) { error = ` ERROR ${e.error || e.code || ''} ${e.message}` }
      await turn('yes'); const rows = await db.slatePresentations.find({}).sort({ version: 1 }).toArray()
      out[at] = JSON.stringify((await Promise.all(rows.map(asStored))).map(say)) + error
    }
    assert.equal(out.tray, out.yes, what)
    assert.equal(/ERROR/.test(out.yes), false, out.yes)
  }
  const set = (more) => db.slatePresentations.updateMany({}, { $set: more })
  const all = ['intro', 'two', 'three', 'answer']
  const twice = async () => { await ready({ styled: false }); await set({ viewpoints: [{ nodeIds: all, narrative: 'Welcome all', duration: 3000 }, { nodeIds: ['two'], narrative: 'Second', duration: 3000 }, { nodeIds: all, narrative: 'So the quokka story ends', duration: 3000 }] }) }
  const onPage = async (change) => { const { presentationId, viewpoints } = await opened(); const steps = viewpoints.map((one) => ({ ...one })); await page('update', { presentationId, ...change(steps) }) }
  await both('the opening overview taken out, the ending has the same notes', twice, () => onPage(([a, b, c]) => ({ viewpoints: [b, c], deletedViewpoint: { nodeIds: a.nodeIds } })))
  await both('the ending moved to the front', twice, () => onPage(([a, b, c]) => ({ viewpoints: [c, a, b] })))
  await both('the ending moved to the front by the step panel (as the edited step)', twice, () => onPage(([a, b, c]) => ({ viewpoints: [c, a, b], updatedViewpoint: c })))
  await both('the first caption changed, both steps of the same notes', twice, () => onPage(([a, b, c]) => { a.narrative = 'Hello'; return { viewpoints: [a, b, c], updatedViewpoint: a } }))
  await both('the same published: the opening taken out', twice, async () => { await publish(await opened(), { leftOut: 'empty' }); await onPage(([a, b, c]) => ({ viewpoints: [b, c], deletedViewpoint: { nodeIds: a.nodeIds } })) })
  await both('published from a page that took the opening out', twice, async () => { const deck = await opened(); await publish({ ...deck, viewpoints: deck.viewpoints.slice(1) }, { leftOut: 'empty' }) })
  const read = async () => { const { presentationsGet } = await import('../web/app/server/actions/presentations.mjs'); const got = await presentationsGet.handler(me, { shareId: 'planShare' }, await ctx()); return (got.body ?? got) }
  await both('an agent reads the speaker notes and sends all back with one changed', () => ready({ styled: false }), async () => {
    const got = await read(), steps = got.steps ?? got.presentation?.steps ?? []
    if (!steps.length) throw new Error(`no steps in ${Object.keys(got)}`)
    await presentationsSetNotes.handler(me, { shareId: 'planShare', notes: steps.map((one, step) => ({ step, text: step === 1 ? 'Ask Ana first' : one.speakerNotes ?? '' })) }, await ctx())
  })
  for (const turnOf of [0, 1, 2]) await both(`published, then a caption and a speaker note saved at the same moment (${turnOf})`, () => ready({ styled: false }), async () => {
    await publish(await opened(), { leftOut: 'empty' })
    const caption = () => onPage(([a, ...rest]) => { a.narrative = 'Now you'; return { viewpoints: [a, ...rest], updatedViewpoint: a } }), spoken = async () => presentationsSetNotes.handler(me, { shareId: 'planShare', notes: [{ step: 1, text: 'Ask Ana first' }] }, await ctx())
    await Promise.all(turnOf === 1 ? [spoken(), caption()] : turnOf === 2 ? [caption(), new Promise((r) => setTimeout(r, 2)).then(spoken)] : [caption(), spoken()])
  })
  await both('two saves of the same kind through the one door, at the same moment', () => ready({ styled: false }), async () => {
    await publish(await opened(), { leftOut: 'empty' }); const { row } = await deps.storedPresentation((await db.slatePresentations.findOne({}))._id)
    await Promise.all([deps.savePresentation(row._id, { viewpoints: row.viewpoints.map((one, i) => (i ? one : { ...one, narrative: 'Now you' })) }), deps.savePresentation(row._id, { name: 'New name' }), deps.savePresentation(row._id, { speakerNotes: keepNotes(row.viewpoints, ['a', 'b', 'c', 'd']) })])
  })
  const reworded = async () => { await ready({ styled: false }); await db.slates.updateOne({ _id: 'plan', 'nodes.options.id': 'answer' }, { $set: { 'nodes.$.options.text': 'Koala exports halved' } }); await set({ viewpoints: [{ nodeIds: ['intro'], narrative: 'Your turn', duration: 3000 }, { nodeIds: ['answer'], narrative: 'Koala exports halved, sadly', duration: 3000 }] }) }
  const word = (text) => db.slates.updateOne({ _id: 'plan', 'nodes.options.id': 'answer' }, { $set: { 'nodes.$.options.text': text } })
  await both('the hidden note gets other words while the page is open, then a caption is changed', reworded, async () => { const { presentationId, viewpoints: [a, b] } = await opened(); await word('Wombat rents rose'); await page('update', { presentationId, viewpoints: [{ ...a, narrative: 'Now you' }, b], updatedViewpoint: { ...a, narrative: 'Now you' } }) })
  await both('the same, then published', reworded, async () => { const deck = await opened(); await word('Wombat rents rose'); await publish(deck, { leftOut: 'empty' }) })
  await both('the hidden note deleted while the page is open, then published', reworded, async () => { const deck = await opened(); await db.slates.updateOne({ _id: 'plan' }, { $pull: { nodes: { 'options.id': 'answer' } } }); await publish(deck, { leftOut: 'empty' }) })
  await both('no longer published while cleared, then a caption changed', () => ready({ styled: false }), async () => { await publish(await opened(), { leftOut: 'empty' }); await page('unpublish', { presentationId: (await opened()).presentationId }); await onPage(([a, ...rest]) => { a.narrative = 'Now you'; return { viewpoints: [a, ...rest], updatedViewpoint: a } }) })
  await both('published twice while cleared', () => ready({ styled: false }), async () => { await publish(await opened(), { leftOut: 'empty' }); await publish(await opened(), { leftOut: 'empty' }) })
  await both('a caption in sight cleared, two one after the other', () => ready({ styled: false }), async () => { await onPage(([a, ...rest]) => { a.narrative = ''; return { viewpoints: [a, ...rest], updatedViewpoint: a } }); await onPage(([a, b, c, d]) => { d.narrative = ''; return { viewpoints: [a, b, c, d], updatedViewpoint: d } }) })
})

test('planned again while its board is cleared: a new version, from what may be seen, and the one before keeps every word', async () => {
  await ready({ styled: false }); const first = await stored(); await turn('tray'); await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  const rows = await db.slatePresentations.find({}).sort({ version: 1 }).toArray(); assert.equal(rows.length, 2)
  await turn('yes'); const kept = await asStored(rows[0]); assert.deepEqual([kept.name, kept.viewpoints, kept.speakerNotes].map((one) => JSON.stringify(one, (key, value) => (key === 'sid' ? undefined : value))), [first.name, first.viewpoints, first.speakerNotes].map((one) => JSON.stringify(one)))
  assert.equal(tells(rows[1]), false)
})

// (2026-12-24) Notes whose step is gone stay kept and readable in presenter view, for those who may write them: while the
// board hides the answer they give, they don't give it there either, and they come back with every word once it is answered.
test('notes of a step that is gone, while the board is cleared: the notes box gets nothing of the answer, and they come back after', async () => {
  for (const styled of [true, false]) {
    await ready({ styled })
    // (the answer's step, whose notes tell the merger story)
    const row = await db.slatePresentations.findOne({}), at = row.viewpoints.findIndex((one) => one.nodeIds.includes('answer'))
    await db.slatePresentations.updateOne({ _id: row._id }, { $set: { viewpoints: row.viewpoints.filter((_, i) => i !== at) } })
    const box = async () => { const got = (await page('forPlayer', { slateShareId: 'planShare', asPublished: false })).presentations[0]; return goneNotes(got.viewpoints, got.speakerNotes) }
    await turn('tray')
    assert.equal(tells(await box()), false, `styled ${styled}: the box while the board is cleared`)
    await turn('yes')
    assert.ok((await box()).some((text) => /merger/.test(text)), `styled ${styled}: kept, and shown again once answered`)
  }
})

test('published without some lines, and the board answered since: Present offers to publish again, as the dialog said, and only then', async () => {
  const offered = async () => (await page('forPlayer', { slateShareId: 'planShare', asPublished: false })).presentations.map((row) => row.publishAgain ?? false)
  for (const styled of [true, false]) {
    await ready({ styled }); assert.deepEqual(await offered(), [false], 'not published')
    await turn('tray'); await publish(await opened(), { leftOut: 'empty' }); assert.equal(tells(await visitor()), false)
    assert.deepEqual(await offered(), [false], 'the board still hides them')
    await turn('yes'); assert.equal(tells(await visitor()), false, 'nothing changes by itself'); assert.deepEqual(await offered(), [true])
    await publish(await opened()); assert.ok(tells(await visitor())); assert.deepEqual(await offered(), [false], 'and then it is done')
  }
})

const captioned = (...captions) => { const layout = pageLayout(''); return { ...layout, nodes: [...layout.nodes.filter(({ nodeId }) => !nodeId.startsWith('sb-stage-')), ...captions.map(([nodeId, description]) => ({ nodeId, description, metrics: { rotation: 0, bbox: { x: 0, y: 0, width: 100, height: 50 } }, childrenNodes: [] }))] } }
const wordsOf = (layout, id) => (typeof layout === 'string' ? JSON.parse(layout) : layout).nodes.find((node) => node.nodeId === id)?.description
test('a caption goes by what it says in the layout that goes out, and by every answer the note ever held', () => {
  const slate = { nodes: nodes(), ...held('tray') }, old = captioned(['sb-stage-1-title', 'Quokka sales tripled'], ['sb-stage-2-quote', 'Second'])
  const now = captioned(['sb-stage-1-title', 'Chapter one'], ['sb-stage-2-quote', 'It tripled'])
  assert.deepEqual(['sb-stage-1-title', 'sb-stage-2-quote'].map((id) => forgetHiddenOf(slate, { presentationData: old }, now).undrawn.has(id)), [false, true], 'another style\'s caption of the same name')
  for (const sent of [null, '{broken']) assert.ok(forgetHiddenOf(slate, { presentationData: old }, sent).undrawn.has('sb-stage-1-title'), 'a layout that cannot be read: all that are known')
  // the answer corrected, or taken off the slate, after a caption quoted it
  for (const rest of [nodes().map((one) => (one.options.id === 'answer' ? note('answer', 'Nobody knows', 300, 700) : one)), nodes().filter(({ options }) => options.id !== 'answer')]) {
    const later = { ...slate, nodes: rest }, row = { presentationData: { ...now, nodes: now.nodes.map((one) => (one.nodeId === 'answer' ? { ...one, description: ANSWER } : one)) } }
    assert.equal(tells(decksWithoutHidden([row], later)[0].presentationData), false); assert.equal(stillShows(row, later), true, 'and the notice says so')
  }
})
test('a published deck\'s new layout goes to its visitors without such a caption, and its owner keeps it', () => {
  // (the caption is in the new layout alone: neither on the slate nor in the deck as it was)
  const row = { isPublished: true, name: 'Plan', presentationData: captioned() }, sent = captioned(['sb-stage-4-quote', 'Quokka sales tripled'], ['sb-stage-5-title', 'Your turn'])
  const change = deckChange(row, { ids: ['answer'], words: {} }, { presentationData: sent }, { nodes: nodes(), ...held('tray') })
  assert.equal(tells(change.$set.presentationData), false); assert.equal(wordsOf(change.$set.presentationData, 'sb-stage-5-title'), 'Your turn')
  assert.equal(wordsOf(change.$set.heldWords.words.presentationData, 'sb-stage-4-quote'), 'Quokka sales tripled')
})
test('a step of a style\'s own caption is not filled in with a hidden answer when the talk is published', async () => {
  const row = await ready(); await turn('tray')
  const deck = await opened(), direction = { ...row.direction, steps: [{ nodeIds: ['sb-stage-9-quote'], layout: 'statement' }, ...deck.direction.steps] }
  await db.slatePresentations.updateMany({}, { $set: { presentationData: pageLayout('Quokka sales tripled') } })
  // (the style's caption stands on the slate, as a real one does: only then does the published talk get a look of its own)
  await db.slates.updateOne({ _id: 'plan' }, { $push: { nodes: { ...note('sb-stage-9-quote', 'Quokka sales tripled', 0, 900), options: { ...note('sb-stage-9-quote', 'Quokka sales tripled', 0, 900).options, styleRole: 'caption' } } } })
  await publish({ ...deck, direction }, { leftOut: 'empty' })
  const out = await visitor(); assert.ok(out.slateJSON && out.direction?.steps?.some(({ nodeIds }) => nodeIds.includes('sb-stage-9-quote')), 'it has a look of its own, with that step'); assert.equal(tells(out), false, JSON.stringify(out).match(/.{60}(?:quokka|tripled|merger).{20}/i)?.[0])
})
