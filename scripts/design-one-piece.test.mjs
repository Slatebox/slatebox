// Whoever opens the link of a design gets each piece once, in the size that fits their screen: a story and an A4 of it are no further
// pages (imports/api/common/design/piece.mjs). A page that says or shows something of its own stays a page, whoever made it and
// however: the back of a card, a page somebody added, a program's second page. Nothing is left out by a guess.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/design-one-piece.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { meteor } from './meteor-stubs.mjs'

const answers = []
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, copyS3Object() {}, deleteS3Object() {}, listS3Keys() {}, readS3Object() {}, openS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
meteor.mock('server/ai-control', { snapshotHolder: { current: () => null } })
meteor.mock('server/common/photo-clean', { PHOTO_CLEAN_LIMITS: { maxBytes: 1e6 }, PhotoRefused: class extends Error {}, photoKind: () => 'png', cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
meteor.mock('server/methods/ai/req', { default: async () => answers.shift() ?? { abort: true, abortMessage: 'no provider in this test' } })
meteor.mock('server/methods/ai/ai-settings', { aiSettings: {}, auxCredential: async () => null, resolveRequestConnection: async () => null, surfaceOffFor: async () => null, guardedFetch: () => fetch })
process.env.SLATEBOX_3D = '1'
meteor.Meteor.settings = { public: { env: 'dev', baseUrl: 'https://example.com', solids: { on: true }, design: { on: true } }, aws: { imageBucket: 'pictures', cloudUrl: 'https://files.example' } }
globalThis.Meteor = meteor.Meteor // (the switches of the studio and of 3D are read there)
await import('../web/app/server/methods/presentations.js')
const { designHere } = await import('../web/app/imports/api/common/design/flag.mjs')
const { slateLayout } = await import('../web/app/server/methods/presentationLayout.mjs')
const { pageDeck } = await import('../web/app/imports/ui/components/presentations/designPlay.mjs')
const { publishedLook } = await import('../web/app/imports/ui/components/presentations/libraryPlay.mjs')
const { runDesignAction } = await import('../web/app/imports/api/common/design/actions.mjs')
const { readPages } = await import('../web/app/imports/api/common/design/pages.mjs')
const { sizesRenamed } = await import('../web/app/imports/api/common/design/piece.mjs')
const { loadStarter, pagedPlans, starterNames } = await import('../web/app/imports/api/common/make/starters.mjs')
const { db } = meteor
const quiet = async (fn) => { const { log, error, warn } = console; console.log = console.error = console.warn = () => {}; try { return await fn() } finally { Object.assign(console, { log, error, warn }) } }
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0h10v10z"/></svg>'
const own = { userId: 'ana' }
const rowOf = () => db.slatePresentations.findOne({ slateShareId: 'wed' }, { sort: { version: -1 } })
const layoutOf = (slate) => JSON.stringify(slateLayout(slate).layout)

const EMPTY = { options: { id: 's1', name: 'Wren and Otis', containerStyle: { backgroundColor: '#ffffff' } }, nodes: [], associations: [] }
const run = (slate, operations) => applyPlanToJSON(slate, { message: 'a change', operations }).slate
const PAGE_OF = { flyer: 'letter', poster: 'poster', menu: 'letter', card: 'front', 'business-card': 'us_front' }
/** A finished design as the start page puts it on a slate, with every size it comes in. */
async function finished(kind, name) {
  let starter = await loadStarter(name)
  if (starter.plain) starter = starter.example(kind)
  return pagedPlans(starter, { first: PAGE_OF[kind] ?? kind }).plans.reduce((slate, { operations }) => run(slate, operations), EMPTY)
}
/** The same slate as one made before a size was marked. */
const before = (slate) => { const old = structuredClone(slate); for (const { options } of old.nodes) if (options.page) delete options.partName; return old }
const change = (slate, id, changes) => run(slate, [{ kind: 'update_nodes', target: { ids: [id] }, changes }])
const pagesOn = (slate) => readPages(slate.nodes)
const pageCalled = (slate, name) => pagesOn(slate).find((page) => page.name === name)
/** What a design action of the chat or a button does to the slate, on this page. */
function acted(slate, id, input, page) {
  let count = 0
  const out = runDesignAction(id, input, { slate, target: { ids: [page.id], page: page.id }, newId: () => `new${slate.nodes.length}x${(count += 1)}` })
  assert.ok(out?.ops?.length, `THE SETUP IS WRONG: ${id} did nothing (${out?.say})`)
  return run(slate, out.ops)
}
const added = (slate, page, id, more = {}) => run(slate, [{ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: 'Bring a chair', x: page.box.x + 20, y: page.box.y + 20, width: 200, height: 40, style: { backgroundColor: 'transparent', design: { page: page.id } }, ...more }])

async function published(slate, { again = false, viewpoints } = {}) {
  if (!again) {
    await db.slates.insertOne({ _id: 's1', shareId: 'wed', userId: 'ana', orgId: 'A', revision: 1, ...slate, options: { ...slate.options, isPublic: true, isPrivate: false } })
    const made = await quiet(() => meteor.call('presentations.analyze', own, { slate: { shareId: 'wed', name: slate.options.name }, presentationData: layoutOf(slate) }))
    assert.ok(made?.viewpoints?.length, 'THE SETUP IS WRONG: no plan')
  } else await db.slates.updateOne({ _id: 's1' }, { $set: { nodes: slate.nodes }, $inc: { revision: 1 } }) // (saved, then published again)
  const row = await rowOf()
  assert.ok(await quiet(() => meteor.call('presentations.publish', own, { marks: true, slateShareId: 'wed', version: row.version, svg: SVG, rawSVG: '', background: '#ffffff', name: row.name, presentationData: JSON.parse(layoutOf(slate)),
    viewpoints: viewpoints ?? row.viewpoints, slateJSON: JSON.stringify(slate), direction: row.direction, style: row.style, ...(viewpoints && { manualViewpointChanges: { updated: [0], deleted: [] } }) })), 'published')
  return JSON.parse(JSON.stringify((await quiet(() => meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'wed', asPublished: true }))).presentation))
}
/** The names of the pages a visitor goes through, on a computer or on a phone held upright; null for the presenter's own steps. */
function seen(row, slate, screen) {
  assert.ok(publishedLook(row), 'THE SETUP IS WRONG: nothing plays')
  const deck = pageDeck(row, screen), pages = new Map(pagesOn(slate).map((page) => [page.id, page]))
  return deck && deck.steps.map(({ nodeIds }) => pages.get(nodeIds[0]).name)
}
const PHONE = { upright: true }

async function fresh() {
  meteor.resetDb(); answers.length = 0
  await db.users.insertOne({ _id: 'ana', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
}
/** Another slate altogether, published for the first time: a plan made for one with more notes is no plan for this one. */
const anew = async (slate) => { await fresh(); return published(slate) }
beforeEach(async () => {
  assert.equal(designHere(), true, 'THE SETUP IS WRONG: the design studio is off in this test')
  await fresh()
})

test('a finished design with other sizes is one page to a visitor: the main size, and the story on a phone held upright', async () => {
  for (const [kind, name, main, phone] of [['invitation', 'reef-knot', 'Invitation', 'Story'], ['invitation', 'two-brushes', 'Invitation', 'Story'], ['post', 'did-the-thing', 'Post', 'Story'], ['flyer', 'empty-seat', 'Letter', 'Letter'], ['poster', 'gym-planets', 'Poster', 'Poster'], ['story', 'long-lunch', 'Story', 'Story']]) {
    await fresh()
    const slate = await finished(kind, name), row = await published(slate)
    assert.ok(pagesOn(slate).length > 1, `THE SETUP IS WRONG: ${name} has one size`)
    assert.deepEqual([seen(row, slate), seen(row, slate, PHONE)], [[main], [phone]], `${kind} ${name}`)
  }
})

test('every finished design: no size is a further page, and no side of a card is left out', async () => {
  const wrong = []
  for (const kind of ['invitation', 'flyer', 'poster', 'menu', 'card', 'business-card', 'post', 'story']) for (const name of starterNames(kind)) {
    await fresh()
    const slate = await finished(kind, name), pages = seen(await published(slate), slate)
    const should = kind === 'card' ? ['Front', 'Inside left', 'Inside right', 'Back'] : kind === 'business-card' ? ['Front', 'Back'] : 1
    if (Array.isArray(should) ? pages.join() !== should.join() : pages.length !== 1) wrong.push(`${kind} ${name}: ${pages.join(', ')}`)
  }
  assert.deepEqual(wrong, [])
})

test('the sizes a visitor does not see are out of sight, not beside the page', async () => {
  const slate = await finished('post', 'big-words'), row = await published(slate)
  for (const screen of [undefined, PHONE]) {
    const [step] = pageDeck(row, screen).steps, shown = new Set(step.nodeIds)
    assert.deepEqual(slate.nodes.map(({ options }) => options.id).filter((id) => !shown.has(id) && !step.hide.includes(id)), [])
  }
})

test('"make a story of it" makes another size, not another page', async () => {
  const invitation = await finished('invitation', 'reef-knot')
  const alone = run(invitation, [{ kind: 'delete_nodes', target: { ids: pageCalled(invitation, 'Story').parts.map((o) => o.id).concat(pageCalled(invitation, 'Story').id) } }])
  const slate = acted(alone, 'sizes', { sizes: [{ name: 'Story', page: { unit: 'px', w: 1080, h: 1920 } }, { name: 'Postcard', page: { unit: 'in', w: 6, h: 4 } }] }, pageCalled(alone, 'Invitation'))
  assert.equal(pagesOn(slate).length, 3)
  const row = await published(slate)
  assert.deepEqual([seen(row, slate), seen(row, slate, PHONE)], [['Invitation'], ['Story']])
  // a size made of a size is one more size of the piece; one that got another name keeps its sizes
  const more = acted(slate, 'sizes', { sizes: [{ name: 'Poster', page: { unit: 'in', w: 18, h: 24 } }] }, pageCalled(slate, 'Story'))
  assert.deepEqual(seen(await published(more, { again: true }), more), ['Invitation'])
  const named = acted(more, 'size', { name: 'Card', page: { unit: 'in', w: 4.25, h: 6 } }, pageCalled(more, 'Invitation'))
  assert.deepEqual(seen(await published(named, { again: true }), named), ['Card'])
})

test("the back of a business card stays a page, also when its words are on the front", async () => {
  const slate = await finished('business-card', 'long-leash'), row = await published(slate)
  assert.deepEqual([seen(row, slate), seen(row, slate, PHONE)], [['Front', 'Back'], ['Front', 'Back']])
})

test('a page somebody added stays a page: empty, with words of its own, or a copy of the page beside it', async () => {
  const one = await finished('invitation', 'reef-knot'), first = pageCalled(one, 'Invitation')
  const empty = acted(one, 'addPage', {}, first)
  assert.deepEqual(seen(await published(empty), empty), ['Invitation', 'Page 3'])
  const written = added(empty, pageCalled(empty, 'Page 3'), 'way')
  assert.deepEqual(seen(await published(written, { again: true }), written), ['Invitation', 'Page 3'])
  for (const name of ['Invitation', 'Story']) {
    const twice = acted(one, 'copyPage', {}, pageCalled(one, name))
    assert.equal(seen(await anew(twice), twice).length, 2, `a copy of the ${name}`)
  }
})

test("a program's second page stays a page, in the same size and in another", async () => {
  for (const page of [{ unit: 'in', w: 5.5, h: 8.5 }, { unit: 'in', w: 8.5, h: 11 }]) {
    await fresh()
    const words = (id, on, x, text) => ({ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text, x: x + 40, y: 80, width: 300, height: 60, style: { design: { page: on } } })
    const slate = run(EMPTY, [
      { kind: 'add_nodes', count: 1, ids: ['one'], shape: 'rectangle', text: '', x: 0, y: 0, width: 528, height: 816, style: { page: { unit: 'in', w: 5.5, h: 8.5, name: 'Program', index: 0, set: {} } } },
      { kind: 'add_nodes', count: 1, ids: ['two'], shape: 'rectangle', text: '', x: 1000, y: 0, width: page.w * 96, height: page.h * 96, style: { page: { ...page, name: 'Inside', index: 1, set: 'one' } } },
      words('title', 'one', 0, 'Spring concert'), words('again', 'two', 1000, 'Spring concert'), words('songs', 'two', 1000, 'Four songs by Ruth Hale'),
    ])
    assert.deepEqual(seen(await published(slate), slate), ['Program', 'Inside'])
  }
})

test('a size that is given words, a picture or a link of its own is a page again', async () => {
  const slate = await finished('invitation', 'reef-knot'), story = pageCalled(slate, 'Story'), line = story.parts.find((o) => String(o.text).trim())
  const both = ['Invitation', 'Story']
  await published(slate)
  for (const [what, its] of Object.entries({
    'a new line': added(slate, story, 'chair'),
    'another day on it': change(slate, line.id, { text: 'Sunday instead' }),
    'a shape': added(slate, story, 'dot', { text: '' }),
    'a drawing': added(slate, story, 'star', { text: '', style: { artwork: { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M1 1h8v8z"/></svg>' }, design: { page: story.id } } }),
    'a link': change(slate, line.id, { link: 'https://example.com/rsvp' }),
  })) assert.deepEqual(seen(await anew(its), its), both, what)
  // the same change on both leaves it a size
  const main = pageCalled(slate, 'Invitation').parts.find((o) => o.partName === line.partName)
  const same = change(change(slate, line.id, { text: 'Sunday instead' }), main.id, { text: 'Sunday instead' })
  assert.deepEqual(seen(await anew(same), same), ['Invitation'])
})

test('a phone gets the main size when the story says less, and nothing is lost', async () => {
  const slate = await finished('invitation', 'reef-knot'), line = pageCalled(slate, 'Story').parts.find((o) => String(o.text).trim())
  const short = run(slate, [{ kind: 'delete_nodes', target: { ids: [line.id] } }]), row = await published(short)
  assert.deepEqual([seen(row, short), seen(row, short, PHONE)], [['Invitation'], ['Invitation']])
})

/** A line from one note to another, as the canvas stores it: with the note it starts from. */
const lined = (slate, from, to, label) => { const out = structuredClone(slate), note = out.nodes.find(({ options }) => options.id === from); note.relationships = { ...note.relationships, associations: [...(note.relationships?.associations ?? []), { id: `l${from}`, parentId: from, childId: to, lineColor: '#111111', lineWidth: 3, showChildArrow: true, ...(label && { label }) }] }; return out }
const says = (page) => page.parts.filter((o) => String(o.text).trim())
test('words on a line, or an arrow, are never left out for a visitor', async () => {
  const slate = await finished('invitation', 'reef-knot'), [main, story] = ['Invitation', 'Story'].map((name) => says(pageCalled(slate, name))), both = ['Invitation', 'Story'], words = 'Ring Ruth 555 0100 if lost'
  for (const label of [words, null]) {
    const own = lined(slate, story[0].id, story[1].id, label), row = await anew(own)
    assert.deepEqual([seen(row, own), seen(row, own, PHONE)], [both, both], 'on the story alone')
    const front = lined(slate, main[0].id, main[1].id, label), its = await anew(front)
    assert.deepEqual([seen(its, front), seen(its, front, PHONE)], [['Invitation'], ['Invitation']], 'on the invitation alone: a phone gets the page that has it')
  }
  const across = lined(slate, main[0].id, story[0].id, words)
  assert.deepEqual(seen(await anew(across), across), both, 'from one page to the other')
  // a size made of a page with a line on it takes the line along
  const alone = run(slate, [{ kind: 'delete_nodes', target: { ids: [pageCalled(slate, 'Story').id, ...pageCalled(slate, 'Story').parts.map((o) => o.id)] } }])
  const made = acted(lined(alone, main[0].id, main[1].id, words), 'sizes', { sizes: [{ name: 'Story', page: { unit: 'px', w: 1080, h: 1920 } }] }, pageCalled(alone, 'Invitation')), copied = await anew(made)
  assert.equal(made.nodes.flatMap((node) => node.relationships?.associations ?? []).length, 2, 'THE SETUP IS WRONG: the size has no line')
  assert.deepEqual([seen(copied, made), seen(copied, made, PHONE)], [['Invitation'], ['Story']])
})
test('a page that gets another name keeps its sizes, whoever names it', async () => {
  const slate = await finished('invitation', 'reef-knot'), main = pageCalled(slate, 'Invitation'), rename = { kind: 'update_nodes', target: { ids: [main.id] }, changes: { page: { name: 'Our big day' } } }
  // (the page's own bar names them anew; an agent changes only the name)
  for (const operations of [[rename, ...sizesRenamed(pagesOn(slate), main, 'Our big day')], [rename]]) {
    const named = run(slate, operations), row = await anew(named)
    assert.deepEqual([seen(row, named), seen(row, named, PHONE)], [['Our big day'], ['Story']])
  }
  assert.equal(sizesRenamed(pagesOn(slate), main, 'Our big day').length, 1)
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/design/PageBar.jsx', import.meta.url), 'utf8'), /changes: \{ page: \{ name \} \} \}, \.\.\.sizesRenamed\(pages, page, name\)\]/)
})
test('a link on a picture and a drawing made by hand count too, and a part name that is no text is no mark', async () => {
  const slate = await finished('invitation', 'reef-knot'), both = ['Invitation', 'Story'], story = pageCalled(slate, 'Story'), picture = story.parts.find((o) => o.svgContent && !String(o.text).trim())
  const linked = change(slate, picture.id, { link: 'https://example.com/map' })
  assert.deepEqual(seen(await anew(linked), linked), both, 'a link on its picture')
  const shapes = added(added(slate, pageCalled(slate, 'Invitation'), 'm1', { text: '' }), story, 's2', { text: '' })
  assert.deepEqual(seen(await anew(shapes), shapes), ['Invitation'], 'the same shape on both')
  const drawn = structuredClone(shapes); Object.assign(drawn.nodes.find(({ options }) => options.id === 's2').options, { shape: 'custom', vectorPath: 'M0 0 C 10 80 60 90 100 10 L 40 40 Z' })
  assert.deepEqual(seen(await anew(drawn), drawn), both, 'a drawing in its place')
  for (const partName of [7, {}, null]) { const odd = structuredClone(slate); odd.nodes.find(({ options }) => options.id === story.id).options.partName = partName; assert.deepEqual(seen(await anew(odd), odd), both, String(partName)) }
})
test('a design made before sizes were marked: the same words and pictures in another size are one piece, anything else stays', async () => {
  const drawn = await finished('invitation', 'reef-knot'), story = pageCalled(drawn, 'Story')
  const alone = run(drawn, [{ kind: 'delete_nodes', target: { ids: [story.id, ...story.parts.map((o) => o.id)] } }])
  const same = before(acted(alone, 'sizes', { sizes: [{ name: 'Card', page: { unit: 'in', w: 6, h: 8 } }] }, pageCalled(alone, 'Invitation'))), row = await published(same)
  assert.equal(pagesOn(same).length, 2)
  assert.deepEqual(seen(row, same), ['Invitation'])
  // (a finished design has its picture drawn anew for each size, so of one made before nobody can say it is the same: it stays)
  assert.deepEqual(seen(await anew(before(drawn)), drawn), ['Invitation', 'Story'])
  const other = before(await finished('post', 'did-the-thing')) // (its story has more caps than the post)
  assert.deepEqual(seen(await anew(other), other), ['Post', 'Story', 'Wide'])
  const card = before(await finished('business-card', 'long-leash')), pages = seen(await anew(card), card)
  assert.deepEqual(pages.slice(0, 2), ['Front', 'Back'])
})

test('a design that is published already plays as it did until it is published again', async () => {
  const slate = await finished('invitation', 'reef-knot'), row = await published(slate), copy = JSON.parse(row.slateJSON)
  delete copy.options.pieces
  assert.deepEqual(seen({ ...row, slateJSON: JSON.stringify(copy) }, slate, PHONE), ['Invitation', 'Story'])
})

test('steps somebody changed play as they made them, with every size in them', async () => {
  const slate = await finished('invitation', 'reef-knot'), pages = pagesOn(slate)
  const mine = pages.map((page) => ({ nodeIds: [page.id, ...page.parts.map((o) => o.id)], narrative: 'Mine', duration: 3000 }))
  assert.equal(seen(await published(slate, { viewpoints: mine }), slate), null)
})
