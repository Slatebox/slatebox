// A style Slatebox only suggested is never worn on a slate (owner's rule, 2026-12-26: a stored suggestion is never a wish, and
// nothing changes a slate's look unless a person or their agent asked). Present stores the style it suggests on the
// presentation; a slate wears a style only when somebody chooses one. Two plays wore the suggestion all the same:
//   A. a style worn and Revert to original pressed: the presentation kept its suggestion beside the camera deck the revert
//      left, and keeping a caption suggestion (or changing a picture) dressed the slate in it;
//   B. a style worn and Present pressed again without the agent: the new suggestion was written over the row that still had
//      the worn deck, and keeping a caption suggestion dressed the slate in the new suggestion.
// Both keep the suggestion now on the presentation alone: the slate's look, notes and kept original stay byte for byte. A
// slate dressed on purpose, copied, restored or published plays its style as before (the controls).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/style-only-when-chosen.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import * as bake from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { wearDeckOnSlate, wornSlateSet } from '../web/app/server/methods/presentationDeck.mjs'
import { reusableDeck } from '../web/app/server/methods/presentationRequest.mjs'
import { composeDeck } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'

const { playsWornStyle, revertToOriginal, revertedPresentation, takeOffStyle, wornStyle } = bake
// (read so on an older build too, where the plays below show what went wrong)
const deckWornStyle = bake.deckWornStyle ?? ((row) => (bake.isBakedDeck(row?.deck) && typeof row.deck.style?.id === 'string' ? row.deck.style : null))

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { presentationsCoach, qualityOf } = await import('../web/app/server/actions/presentations.mjs')

const { db } = meteor
const me = { userId: 'own' }
const page = (method, args) => meteor.call(`presentations.${method}`, me, ['update', 'publish'].includes(method) ? { marks: true, ...args } : args)
const note = (id, text, x, y, kids = []) => ({ options: { id, text, xPos: x, yPos: y, width: 220, height: 100, backgroundColor: '#cfe3d6', fontFamily: 'Arial', fontSize: 20 },
  relationships: { associations: kids.map((kid) => ({ id: `${id}-${kid}`, parentId: id, childId: kid, lineColor: '#5d6b64', lineWidth: 3 })) } })
const nodes = () => [note('root', 'Q3 plan', 0, 200, ['a', 'b']), note('a', 'Hire two engineers', 400, 0, ['a1']), note('a1', 'Post the roles', 700, 0),
  note('b', 'Ship the app', 400, 400, ['b1']), note('b1', 'Beta in May', 700, 400)]
beforeEach(() => meteor.resetDb())

const slate = () => db.slates.findOne({ _id: 'plan' })
// what the slate looks like: its notes, its look and the original it keeps, as stored
const look = async () => { const { nodes: n, options } = await slate(); return JSON.stringify({ nodes: n, options }) }
const latest = async () => (await db.slatePresentations.find({ slateShareId: 'planShare' }).toArray()).sort((a, b) => b.version - a.version)[0]
const ctx = async () => ({ deps, now: () => Date.now(), resource: await slate() })

// (four steps of one kind in a row in the latest version: the checklist offers another layout for one, a suggestion that
// is not a style)
async function repetitive() {
  const made = await latest()
  const alike = ['a', 'a1', 'b', 'b1'].map((id, at) => ({ layout: 'focus', nodeIds: [id], kicker: '', caption: ['Two engineers', 'Post the roles', 'Ship it', 'Beta in May'][at] }))
  // (a picture found for one of them: Present's "Use drawn art" changes it, and searches nothing)
  alike[0].image = { query: 'engineers at work', why: 'who is hired', url: 'https://example.com/engineers.png', source: 'search', credit: 'Example' }
  const direction = { ...made.direction, steps: [made.direction.steps[0], ...alike, made.direction.steps.at(-1)] }
  // (with the steps it makes, as Present stores them: the checklist is about the steps the presentation plays)
  const { steps: viewpoints } = composeDeck(JSON.parse(made.presentationData), direction, { style: made.style })
  await db.slatePresentations.updateOne({ _id: made._id }, { $set: { direction, viewpoints }, $unset: { quality: '' } })
}
// Present on a plain slate, without the agent: Slatebox plans it and stores the style it suggests on the presentation.
async function presented() {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true, containerStyle: { backgroundColor: '#ffffff' } }, nodes: nodes() })
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  await repetitive()
  const row = await latest()
  assert.equal(typeof row?.style?.id, 'string', 'Present stores a suggested style')
  assert.equal(wornStyle(await slate()), null, 'and the slate wears none')
  return row
}
// "Wear this style" in Present: the page dresses the slate (saved with it) and saves the deck that plays it.
async function wear(id) {
  const row = await latest(), before = await slate()
  const worn = wearDeckOnSlate(before, row, { id })
  await db.slates.updateOne({ _id: 'plan' }, { $set: wornSlateSet(worn.slate), $inc: { revision: 1 } })
  await page('update', { presentationId: row._id, style: { id }, deck: worn.deck, direction: worn.direction, original: worn.original })
  assert.equal(wornStyle(await slate())?.id, id)
}
// "Revert to original" (Present's, and the slate's Style menu's: the same routine)
async function revert() {
  const row = await latest(), { slate: back, presentation } = revertToOriginal(await slate())
  await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: back.nodes, options: back.options }, $inc: { revision: 1 } })
  await page('update', { presentationId: row._id, revert: revertedPresentation(back, presentation, row.viewpoints) })
  assert.equal(wornStyle(await slate()), null)
}
// a suggestion of the presentation's checklist that is not a style (a caption, a layout, words): Keep it
async function keepNonStyle() {
  const open = (qualityOf(await latest(), await slate())?.coaching || []).filter((entry) => entry.change?.kind !== 'style')
  assert.ok(open.length, 'the checklist offers a suggestion that is not a style')
  return presentationsCoach.handler(me, { shareId: 'planShare', coachId: open[0].id }, await ctx())
}

test('A: a style worn, then Revert to original; keeping a suggestion leaves the slate exactly as it is', async () => {
  const suggested = (await presented()).style.id
  await wear(suggested === 'neon' ? 'calm' : 'neon')
  await revert()
  const row = await latest()
  const before = await look(), direction = JSON.stringify(row.direction)
  await keepNonStyle()
  assert.equal(await look(), before, 'the slate\'s notes, look and kept original are as they were')
  assert.equal(playsWornStyle(row, await slate()), false, 'the camera deck plays no worn style')
  assert.notEqual(row.style?.id, suggested, 'no suggested style is kept beside the camera deck')
  const after = await latest()
  assert.notEqual(JSON.stringify(after.direction), direction, 'the suggestion is kept on the presentation')
  assert.equal(deckWornStyle(after), null)
})

test('A, a row stored before this fix (the suggestion beside the camera deck): harmless, with no clean-up', async () => {
  const suggested = (await presented()).style
  await wear(suggested.id === 'neon' ? 'calm' : 'neon')
  await revert()
  await db.slatePresentations.updateMany({}, { $set: { style: suggested } })
  assert.equal(playsWornStyle(await latest(), await slate()), false)
  const before = await look()
  await keepNonStyle()
  assert.equal(await look(), before)
})

test('B: a style worn, then Present again without the agent; keeping a suggestion keeps the worn style and loses nothing', async () => {
  const suggested = (await presented()).style.id
  const chosen = suggested === 'neon' ? 'calm' : 'neon'
  await wear(chosen)
  const dressed = await latest()
  assert.ok(dressed.automatic, 'a worn style keeps the deck automatic')
  await db.slates.updateOne({ _id: 'plan' }, { $push: { nodes: note('c', 'Hire a designer', 400, 800) }, $inc: { revision: 1 } })
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  await repetitive()
  const before = await look()
  await keepNonStyle()
  assert.equal(await look(), before, 'the slate still wears what was chosen, byte for byte')
  assert.equal(wornStyle(await slate()).id, chosen)
  assert.equal(reusableDeck(dressed), null, 'a deck somebody dressed is never planned over in place')
  assert.equal((await latest()).version, dressed.version + 1, 'the new plan is a new version beside it')
  const kept = await db.slatePresentations.findOne({ _id: dressed._id })
  assert.equal(JSON.stringify(kept.deck), JSON.stringify(dressed.deck), 'the dressed version keeps its deck')
  assert.equal(JSON.stringify(kept.style), JSON.stringify(dressed.style))
})

test('B, the new version beside a dressed one keeps the presenter\'s settings of the version before', async () => {
  const suggested = (await presented()).style.id
  await wear(suggested === 'neon' ? 'calm' : 'neon')
  const dressed = await latest()
  await db.slatePresentations.updateOne({ _id: dressed._id }, { $set: { showNarrative: false, hideMenuOnPublish: true, autoplayOnPublish: true } })
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  const now = await latest()
  assert.equal(now.version, dressed.version + 1)
  assert.deepEqual([now.showNarrative, now.hideMenuOnPublish, now.autoplayOnPublish], [false, true, true])
})

test('B, the deck a revert left is planned over in place, and goes', async () => {
  const suggested = (await presented()).style.id
  await wear(suggested === 'neon' ? 'calm' : 'neon')
  await revert()
  const was = await latest()
  assert.ok(reusableDeck(was))
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  const now = await latest()
  assert.equal(now._id, was._id); assert.equal(now.deck, undefined)
})

// "Use drawn art" for a picture, as Present's picture menu sends it; the page wears it only on a slate that wears the deck's
// own style (the last test below), so here the server's save is all there is.
async function drawnArt() {
  const row = await latest()
  await page('update', { presentationId: row._id, picture: { slot: 0, action: 'art' } })
  const now = await latest()
  assert.equal(now.direction.steps.find((step) => step.image)?.image?.art, true, 'the picture is drawn art now')
  return now
}

test('A, a picture changed after Revert to original: on the presentation alone, the slate exactly as it is', async () => {
  const suggested = (await presented()).style.id
  await wear(suggested === 'neon' ? 'calm' : 'neon')
  await revert()
  await repetitive()
  const before = await look()
  const now = await drawnArt()
  assert.equal(await look(), before)
  assert.equal(playsWornStyle(now, await slate()), false)
})

test('B, a picture changed after Present again: the slate keeps the style chosen, byte for byte', async () => {
  const suggested = (await presented()).style.id
  const chosen = suggested === 'neon' ? 'calm' : 'neon'
  await wear(chosen)
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  await repetitive()
  const before = await look()
  await drawnArt()
  assert.equal(await look(), before)
  assert.equal(wornStyle(await slate()).id, chosen)
})

// ---- a slate that wears the style already: what a person changed by hand stays exactly as it stands ----

const OWN = ['root', 'a', 'a1', 'b', 'b1']
const put = async (doc) => db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: doc.nodes, options: doc.options }, $inc: { revision: 1 } })
// what a person can change by hand: the slate's own notes (every field, with their lines) and the slate's look
const handMade = (doc) => JSON.stringify({ own: doc.nodes.filter((node) => OWN.includes(node.options.id)), bg: doc.options.containerStyle, line: doc.options.defaultLineColor, style: doc.options.style })
const byHand = (doc, bg) => {
  const out = bake.setSlateBackground(doc, bg)
  const a = out.nodes.find((node) => node.options.id === 'a')
  Object.assign(a.options, { backgroundColor: '#ff0000', fontColor: '#00ff00', foregroundColor: '#00ff00', fontSize: 33, borderWidth: 4, borderColor: '#0000ff' })
  const root = out.nodes.find((node) => node.options.id === 'root')
  root.relationships.associations = root.relationships.associations.map((line) => (line.childId === 'a' ? { ...line, lineColor: '#ff8800', lineWidth: 9 } : line))
  return out
}
for (const id of ['calm', 'neon', 'editorial', 'journey']) test(`${id} worn, changed by hand, a suggestion kept twice: every hand change stays, never an older one back`, async () => {
  await presented(); await wear(id)
  // (the deck as the wear made it, put back before each Keep: so the checklist offers the same suggestion again)
  const was = await latest()
  for (const bg of ['#113355', '#ffeecc']) {
    await put(byHand(await slate(), bg))
    await db.slatePresentations.updateOne({ _id: was._id }, { $set: { 'deck.steps': was.deck.steps, direction: was.direction }, $unset: { quality: '' } })
    const before = handMade(await slate())
    await keepNonStyle()
    assert.equal(handMade(await slate()), before, `after the Keep with ${bg} set by hand`)
    assert.equal((await slate()).options.containerStyle.backgroundColor, bg)
  }
  assert.equal(wornStyle(await slate()).id, id)
})
test('the page\'s road (a picture changed): the style worn again by its id, keeping what is by hand, keeps every hand change', async () => {
  await presented(); await wear('calm')
  await put(byHand(await slate(), '#113355'))
  const doc = await slate(), before = handMade(doc)
  const again = bake.wearStyle(JSON.stringify(doc), { id: 'calm' }, { direction: (await latest()).direction, keepHand: true })
  assert.equal(handMade(again.slate), before)
  assert.ok(again.deck.steps.length, 'and the deck is made again')
  // (a palette asked anew is a new choice: worn in full)
  assert.notEqual(handMade(bake.wearStyle(JSON.stringify(doc), { id: 'calm', overrides: { bg: '#000000' } }, { keepHand: true }).slate), before)
})

// A note added since the style was worn: choosing the same style again dresses it, as a style chosen always did; keeping a
// suggestion (nobody chose a style) leaves it as it was made.
const ADDED = (doc) => doc.nodes.find((node) => node.options.id === 'c')
for (const id of STYLE_IDS) test(`${id}: a note added since, the same style chosen again, the note is dressed; a suggestion kept, it stays as made`, async () => {
  await presented(); await wear(id)
  const plain = note('c', 'Hire a designer', 400, 800)
  await db.slates.updateOne({ _id: 'plan' }, { $push: { nodes: plain }, $inc: { revision: 1 } })
  const doc = await slate(), made = JSON.stringify(ADDED(doc).options)
  // chosen again: the Style menu (no presentation), Wear this style (with the presentation's direction), an agent's style
  const menu = bake.wearStyle(JSON.stringify(doc), { id }, { ambient: true }).slate
  assert.notEqual(JSON.stringify(ADDED(menu).options), made, 'the Style menu dresses it')
  const present = bake.wearStyle(JSON.stringify(doc), { id }, { direction: (await latest()).direction }).slate
  assert.notEqual(JSON.stringify(ADDED(present).options), made, 'Wear this style dresses it')
  const agent = wearDeckOnSlate(doc, await latest(), { id })
  assert.notEqual(JSON.stringify(ADDED(agent.slate).options), made, 'an agent\'s style dresses it')
  // a suggestion kept: nobody chose a style
  const was = await latest()
  await db.slatePresentations.updateOne({ _id: was._id }, { $set: { 'deck.steps': was.deck.steps, direction: was.direction }, $unset: { quality: '' } })
  await keepNonStyle()
  assert.equal(JSON.stringify(ADDED(await slate()).options), made, 'a suggestion kept leaves it as it was made')
})

// ---- controls: a style somebody chose plays and is kept as before ----

test('control, dressed on purpose: keeping a suggestion keeps it worn', async () => {
  const suggested = (await presented()).style.id
  const chosen = suggested === 'neon' ? 'calm' : 'neon'
  await wear(chosen)
  assert.equal(playsWornStyle(await latest(), await slate()), true)
  await keepNonStyle()
  assert.equal(wornStyle(await slate()).id, chosen)
  const row = await latest()
  assert.equal(deckWornStyle(row).id, chosen); assert.equal(playsWornStyle(row, await slate()), true)
})

test('control, copied: the copy and its presentation play the style', async () => {
  const suggested = (await presented()).style.id
  await wear(suggested === 'neon' ? 'calm' : 'neon')
  const { _id: _s, shareId: _h, ...doc } = await slate()
  await db.slates.insertOne({ ...doc, _id: 'copy', shareId: 'copyShare', options: { ...doc.options, styleOriginal: undefined } })
  await deps.copyPresentation({ ...(await latest()), teamImportId: 'I1', importedVisibility: { isPublic: true } }, { shareId: 'copyShare', sourceShareId: 'planShare', user: { _id: 'own' }, now: Date.now() })
  const copy = await db.slatePresentations.findOne({ slateShareId: 'copyShare' })
  assert.deepEqual([copy.teamImportId, copy.importedVisibility], [undefined, undefined], 'a copy is nobody\'s import')
  assert.equal(playsWornStyle(copy, await db.slates.findOne({ _id: 'copy' })), true)
})

test('control, restored: a version with the style back plays it again', async () => {
  const suggested = (await presented()).style.id
  const chosen = suggested === 'neon' ? 'calm' : 'neon'
  await wear(chosen)
  const dressed = await slate()
  const off = takeOffStyle(dressed)
  await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: off.nodes, options: off.options } })
  assert.equal(playsWornStyle(await latest(), await slate()), false, 'a style taken off is not worn by the deck')
  await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: dressed.nodes, options: dressed.options } })
  assert.equal(playsWornStyle(await latest(), await slate()), true)
  await keepNonStyle()
  assert.equal(wornStyle(await slate()).id, chosen)
})

test('a style taken off: keeping a suggestion does not put it back', async () => {
  const suggested = (await presented()).style.id
  await wear(suggested === 'neon' ? 'calm' : 'neon')
  const off = takeOffStyle(await slate())
  await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: off.nodes, options: off.options } })
  const before = await look()
  await keepNonStyle()
  assert.equal(await look(), before)
})

test('control, published: a visitor plays the worn style', async () => {
  const suggested = (await presented()).style.id
  const chosen = suggested === 'neon' ? 'calm' : 'neon'
  await wear(chosen)
  const row = await latest()
  await page('publish', { slateShareId: 'planShare', version: row.version, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>', rawSVG: '', presentationData: row.presentationData,
    viewpoints: row.viewpoints, direction: row.direction, style: row.style, manualViewpointChanges: undefined, leftOut: [] })
  const seen = (await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation
  assert.equal(deckWornStyle(seen)?.id, chosen)
  assert.equal(playsWornStyle(seen, seen.slateJSON ?? await slate()), true)
})

test('the page wears a picture only on a slate that wears the deck\'s own style, in that style', () => {
  const src = readFileSync(new URL('../web/app/imports/ui/components/PresentSlate.jsx', import.meta.url), 'utf8')
  assert.match(src, /const dressed = playsWornStyle\(\{ deck: look\?\.deck \}, slateCopy\(slate\)\) \? \{ id: look\.deck\.style\.id \} : null/)
  assert.match(src, /if \(result\?\.direction && dressed\) \{\n\s+const worn = await wearOnSlate\(result\.direction, dressed, \{ keepHand: true \}\)/)
  assert.doesNotMatch(src, /wearOnSlate\(result\.direction, look\.style\)/)
  const actions = readFileSync(new URL('../web/app/server/actions/presentations.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(actions, /wearOnSlate\([^\n]*row\.style/, 'no road wears the style a row only names')
  // (and both wear it by its id alone: the palette and background are the slate's own as they stand, never a deck's older ones)
  assert.match(actions, /applyCoaching\(deck\.direction, suggestion\), \{ id: deckWornStyle\(row\)\.id \}/)
})
