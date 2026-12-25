// "Publish again" after a board hid its answers again: the talk keeps the look it was published with (its style, its steps in 3D).
// The board's own lanes and cards are in the layout and not among the stored notes; a talk planned before the board came was
// published without them.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/publish-again-look.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { slatePreview } from '../web/app/imports/api/common/slate-preview.mjs'
import { deckRecord } from '../web/app/server/methods/presentationDeck.mjs'
import { slateLayout } from '../web/app/server/methods/presentationLayout.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')

const { db } = meteor
const page = (method, args) => meteor.call(`presentations.${method}`, { userId: 'own' }, args)
const tells = (value) => /quokka|tripled/i.test(JSON.stringify(value) ?? '')
const board = (at) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: at }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
const held = (at) => ({ creative: { revision: 1, model: { kind: 'workshop', workshop: board(at) } } })
const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
const stored = () => [note('intro', 'Your turn', 0, 0), note('two', 'Second', 300, 0), note('answer', 'Quokka sales tripled', 300, 700)]
// what the page's canvas has besides: the board's lanes and cards
const drawn = () => slatePreview({ options: {}, nodes: stored(), ...held('yes') }).nodes
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="two"><text>Second</text></g><g data-node-id="answer"><text>Quokka sales tripled</text></g></svg>'
const visitor = async () => (await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation
const again = async () => { const args = { slateShareId: 'planShare' }; try { return await page('publishAgain', args) } catch (error) { if (error?.error !== 'lines-left-out') throw error; return page('publishAgain', { ...args, leftOut: error.details.lines.map(({ line }) => ({ line, text: '' })) }) } }

for (const [planned, first] of [['before the board came onto the slate', stored], ['on the server, for an agent', null], ['in a browser', drawn]]) test(`a talk planned ${planned}: Publish again keeps its style and its 3D`, async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: stored(), ...held('yes') })
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  const layoutOf = (nodes) => JSON.parse(JSON.stringify(slateLayout({ options: {}, nodes }).layout)), made = deckRecord({ layout: layoutOf(stored()), name: 'Plan', style: { id: 'editorial' } })
  const viewpoints = [['intro'], ['two'], ['answer']].map((nodeIds, i) => ({ nodeIds, narrative: ['Your turn', 'Second', 'See how it tripled'][i], duration: 3000, ...(i === 1 && { lift: { turn: -32, tilt: 42 } }) }))
  await db.slatePresentations.updateMany({}, { $set: { automatic: false, name: 'Plan', description: '', ...(first && { presentationData: layoutOf(first()) }), viewpoints, style: { id: 'editorial' }, direction: { ...made.direction, steps: [{ nodeIds: ['intro'], layout: 'statement', headline: 'Your turn' }, { nodeIds: ['two'], layout: 'focus', caption: 'Second' }] } } })
  const deck = await page('load', { slate: { shareId: 'planShare', name: 'Plan' } })
  await page('publish', { slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: layoutOf(drawn()), viewpoints: deck.viewpoints, direction: deck.direction, style: deck.style, slateJSON: JSON.stringify({ options: {}, nodes: drawn() }), marks: true })
  const before = await visitor(); assert.ok(before.slateJSON, 'published with its look'); assert.ok(tells(before))
  await db.slates.updateOne({ _id: 'plan' }, { $set: held('tray') })
  await again(); const now = await visitor()
  assert.equal(tells(now), false, 'nothing of the answer')
  assert.ok(now.slateJSON, 'and it still has the slate it plays its style and its 3D on')
  assert.deepEqual(now.style, before.style); assert.deepEqual(now.viewpoints.map((one) => one.lift), before.viewpoints.map((one) => one.lift))
  // and once more
  await again(); assert.ok((await visitor()).slateJSON)
  if (first !== stored) return // (the others never lost it: their own copy has the board, and a step shows it)
  // one that lost its copy of the slate before this was repaired: the talk itself has its style and its 3D still, and so gets them back
  const lose = () => db.slatePresentations.updateMany({}, { $unset: { slateJSON: '' } })
  await lose(); const mine = await page('load', { slate: { shareId: 'planShare', name: 'Plan' } })
  assert.deepEqual(mine.style, before.style); assert.ok(mine.direction?.steps?.length); assert.deepEqual(mine.viewpoints.map((one) => one.lift), before.viewpoints.map((one) => one.lift))
  await again(); const back = await visitor(); assert.ok(back.slateJSON, 'it has its look back'); assert.equal(tells(back), false); assert.deepEqual(back.style, before.style); assert.deepEqual(back.viewpoints.map((one) => one.lift), before.viewpoints.map((one) => one.lift))
  // but not one whose steps are of a note that is gone from the slate
  await lose(); const old = layoutOf([...stored(), note('gone', 'No longer here', 900, 0)]) // (the row's own, and the one it keeps with the answer's words)
  await db.slatePresentations.updateMany({}, { $set: { presentationData: old, 'heldWords.words.presentationData': old } })
  await again(); assert.equal((await visitor()).slateJSON, undefined)
})

test('a talk published over the slate\'s drawing, with a step that shows the board: Publish again leaves it so, for a copy of the slate has no board to show', async () => {
  for (const [shows, look] of [['lane-tray', false], ['card-chip', false], ['two', true]]) {
    meteor.resetDb()
    await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
    await db.organizations.insertOne({ _id: 'A', name: 'A' })
    await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: stored(), ...held('tray') })
    await createPresentationFor({ userId: 'own', shareId: 'planShare' })
    const layout = JSON.parse(JSON.stringify(slateLayout({ options: {}, nodes: drawn() }).layout)), viewpoints = [['intro'], [shows]].map((nodeIds, i) => ({ nodeIds, narrative: ['Your turn', 'Look here'][i], duration: 3000 }))
    await db.slatePresentations.updateMany({}, { $set: { automatic: false, name: 'Plan', description: '', presentationData: layout, viewpoints, style: { id: 'editorial' }, isPublished: true, publishedFor: 'planShare', svg: SVG, direction: { title: 'Plan', style: { id: 'editorial' }, steps: [{ nodeIds: ['intro'], layout: 'statement', headline: 'Your turn' }] } }, $unset: { slateJSON: '', deck: '' } })
    await again(); const now = await visitor()
    assert.equal(Boolean(now.slateJSON), look, shows); assert.equal(tells(now), false); assert.ok(now.svg)
  }
})

test('a page that asks is told what visitors get only the beginning of, when it is published and when it is published again; any other gets the address as before', async () => {
  for (const [length, said] of [[10_000, ''], [10_001, 'Visitors see only the beginning of the words on 1 note: they are too long for a published presentation.']]) {
    meteor.resetDb()
    await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
    await db.organizations.insertOne({ _id: 'A', name: 'A' })
    const nodes = [note('intro', 'w'.repeat(length), 0, 0), note('two', 'Second', 300, 0)]
    nodes[0].relationships.associations = [{ parentId: 'intro', childId: 'two', label: 'cold' }]
    await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes })
    await createPresentationFor({ userId: 'own', shareId: 'planShare' })
    const layout = JSON.parse(JSON.stringify(slateLayout({ options: {}, nodes }).layout)), viewpoints = [{ nodeIds: ['intro'], narrative: 'Start', duration: 3000 }], direction = { title: 'Plan', style: { id: 'editorial' }, steps: [{ nodeIds: ['intro'], layout: 'focus', caption: 'Start' }] }
    const publish = (more) => page('publish', { slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: layout, viewpoints, direction, style: { id: 'editorial' }, marks: true, ...more })
    const url = await publish(); assert.match(url, /\/present\/planShare$/)
    assert.deepEqual(await publish({ tellShortened: true }), { url, shortened: said })
    assert.equal(await page('publishAgain', { slateShareId: 'planShare' }), url)
    assert.deepEqual(await page('publishAgain', { slateShareId: 'planShare', tellShortened: true }), { url, shortened: said })
    const { nodes: [first] } = JSON.parse((await visitor()).slateJSON)
    assert.deepEqual([first.options.text.length, first.relationships.associations[0].label], [10_000, 'cold'])
  }
})

test('a talk published with its look before the board came, a step that shows the board added, published from the presenter: visitors see the drawing just made, not the old copy without the board', async () => {
  const plain = { creative: { revision: 1, model: { kind: 'workshop', workshop: { ...board('yes'), quiz: undefined, behaviour: { version: 1, rev: 1, rules: [] } } } } }
  for (const [name, now, baked] of [['a board that can hide a note', held('yes'), false], ['a plain board', plain, false], ['a style worn on the slate', plain, true]]) {
    meteor.resetDb()
    await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
    await db.organizations.insertOne({ _id: 'A', name: 'A' })
    const nodes = [note('intro', 'Your turn', 0, 0), note('two', 'Second', 300, 0)], layoutOf = (all) => JSON.parse(JSON.stringify(slateLayout({ options: {}, nodes: all }).layout))
    await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes })
    await createPresentationFor({ userId: 'own', shareId: 'planShare' })
    const steps = [['intro'], ['two']].map((nodeIds, i) => ({ nodeIds, narrative: ['Your turn', 'Second'][i], duration: 3000 })), direction = deckRecord({ layout: layoutOf(nodes), name: 'Plan', style: { id: 'editorial' } }).direction
    const publish = (more) => page('publish', { slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: layoutOf(nodes), viewpoints: steps, marks: true, ...more })
    await publish({ direction, style: { id: 'editorial' } })
    assert.ok((await visitor()).slateJSON, 'published with its look')
    // the board comes, its answer in sight; the presenter plays such a slate over its drawing and sends no direction and no copy (PresentSlate)
    await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: stored(), ...now } })
    if (baked) await db.slatePresentations.updateMany({}, { $set: { deck: { version: 5, steps: steps.map((step) => ({ ...step, beats: [], camera: {} })) } } })
    const fresh = SVG.replace('</svg>', '<g data-node-id="lane-tray"><text>tray</text></g></svg>')
    await publish({ svg: fresh, presentationData: layoutOf(drawn()), viewpoints: [...steps, { nodeIds: ['lane-tray', 'card-chip'], narrative: 'The board', duration: 3000 }], slateJSON: null, boardStyle: 'editorial' })
    const seen = await visitor()
    assert.match(seen.svg, /lane-tray/, name)
    // (a style worn on the slate plays over the copy it was worn with)
    assert.equal(Boolean(seen.slateJSON), baked, name)
  }
})

test('a page that asks hears when a talk with a look goes out as the slate\'s drawing, and only then', async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  const nodes = [note('intro', 'Your turn', 0, 0), note('two', 'Second', 300, 0)]
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes })
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  const layout = JSON.parse(JSON.stringify(slateLayout({ options: {}, nodes }).layout)), viewpoints = [{ nodeIds: ['intro'], narrative: 'Start', duration: 3000 }], direction = { title: 'Plan', style: { id: 'editorial' }, steps: [{ nodeIds: ['intro'], layout: 'focus', caption: 'Start' }] }
  const publish = (more) => page('publish', { slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: layout, viewpoints, direction, style: { id: 'editorial' }, marks: true, tellShortened: true, ...more })
  const told = await publish(); assert.equal('asDrawn' in told, false); assert.ok((await visitor()).direction)
  // a note the talk was planned with is gone from the saved slate: no copy has it
  await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: [nodes[0]] } })
  assert.equal((await publish()).asDrawn, true)
  assert.equal(typeof await publish({ tellShortened: false }), 'string')
  assert.equal('asDrawn' in await publish({ direction: undefined, style: undefined }), false, 'a talk without a look always plays the drawing')
})
