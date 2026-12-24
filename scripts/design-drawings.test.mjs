// Drawings that belong to a design: in its colors and hand, at the shape of the place they go, recolored with it, and kept
// to use again; the same through the chat and the API. No model is asked: a stand-in answers with drawings made by hand
// (scripts/fixtures/design-art), so nothing here says how well a model draws.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { applyPlanToJSON, validatePlan } from 'slateboxjs/operations'
import { ART_KINDS, readArt } from 'slateboxjs/art'
import { designAt, designDrawingOf, holdsArt, pageInView } from '../web/app/imports/api/common/design-art/brief.mjs'
import { artRequest, drawsSomething, kindAsked, keptAsked, ownDrawingAsked, recolorAsked, wordsApart } from '../web/app/imports/api/common/design-art/asks.mjs'
import { artOffer, designArtOn } from '../web/app/imports/api/common/design-art/flag.mjs'
import { knowsPages, placeArt, recolorArt, withArtRecolored } from '../web/app/imports/api/common/design-art/plan.mjs'
import { createShapeService } from '../web/app/server/shapes/shape-service.mjs'
import { LIMITS } from '../web/app/server/shapes/shape-library.mjs'
import { shapesRemoval } from '../web/app/server/shapes/removal.mjs'
import { drawingKey } from '../web/app/server/shapes/drawing-core.mjs'
import { designDrawing } from '../web/app/server/shapes/design-drawing.mjs'
import { drawingOf } from '../web/app/imports/api/common/drawings.mjs'
import { contrast } from '../web/app/imports/api/common/note-style.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { memoryCollection } from './fixtures/design-art/collection.mjs'

const art = (name) => readFile(new URL(`./fixtures/design-art/${name}.svg`, import.meta.url), 'utf8')
const ART = Object.fromEntries(await Promise.all([['scene', 'scene-market'], ['object', 'object-pancakes'], ['sticker', 'sticker-avocado'], ['pattern', 'pattern-lemons'], ['border', 'border-vine'], ['icons', 'icons-bakery'], ['logo', 'logo-fox']].map(async ([kind, file]) => [kind, await art(file)])))
const LOOK = { v: 1, name: 'Fair', tokens: { accent: '#ffc229', ink: '#1c2458', accent2: '#cf2a1b', soft: '#2f9a57', paper: '#fff4da', headFont: 'Fraunces' } }
const COOL = { ...LOOK, name: 'Cool', tokens: { ...LOOK.tokens, accent: '#7fd1ff', ink: '#2b1038' } }
const candidate = (kind, more = {}) => ({ candidateId: kind, ...readArt(ART[kind], { describe: kind, kind, colors: Object.entries(LOOK.tokens).slice(0, 5).map(([name, hex]) => ({ name, hex })), ...more }).art })

const note = (options) => ({ options: { xPos: 0, yPos: 0, width: 100, height: 100, shape: 'rectangle', text: '', ...options }, relationships: { associations: [] } })
const design = (look = LOOK) => [
  note({ id: 'set', text: 'Bake sale', xPos: -400, set: { v: 1 }, look }),
  note({ id: 'page', page: { v: 1, unit: 'px', w: 800, h: 1000 }, pageSet: 'set', width: 800, height: 1000, backgroundColor: '#fff4da' }),
  note({ id: 'head', pageId: 'page', text: 'Bake sale', xPos: 100, yPos: 60, width: 600, height: 120 }),
  note({ id: 'slot', pageId: 'page', slot: 'picture', text: 'Your picture', xPos: 100, yPos: 240, width: 600, height: 400 }),
  note({ id: 'other', page: { v: 1, unit: 'px', w: 800, h: 1000 }, pageSet: 'set', xPos: 900, width: 800, height: 1000 }),
]
const apply = (nodes, plan) => {
  assert.equal(validatePlan(plan).valid, true, JSON.stringify(validatePlan(plan).errors))
  return applyPlanToJSON({ options: { id: 's' }, nodes }, plan).slate.nodes
}
const on = (t, value = '1') => { const was = process.env.SLATEBOX_DESIGN; process.env.SLATEBOX_DESIGN = value; t.after(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was }) }

test('what a drawing is for is read from the slate: the page in view, its look, the slot, the art beside it', () => {
  const nodes = design()
  assert.equal(pageInView(nodes, { x: 850, y: 100, width: 800, height: 600 }), 'other')
  assert.equal(pageInView(nodes, { x: 5000, y: 5000, width: 10, height: 10 }), null)
  const at = designAt(nodes, { noteId: 'slot' })
  assert.deepEqual([at.pageId, at.into.width, at.into.height, at.into.drawing], ['page', 600, 400, null])
  assert.deepEqual(at.colors.map(({ name }) => name), ['accent', 'ink', 'accent2', 'soft', 'paper'])
  // another page of the same set shows the hand too
  const drawn = apply([...nodes], placeArt(nodes, candidate('object'), { pageId: 'other' }).plan)
  drawn.at(-1).options.pageId ??= 'other'
  assert.equal(designAt(drawn, { pageId: 'page' }).pieces.length, 1)
  // an open canvas moves x and leaves the stored xPos behind
  const moved = design(); Object.assign(moved[1].options, { x: 3000, y: 0 })
  assert.equal(pageInView(moved, { x: 3100, y: 100, width: 100, height: 100 }), 'page')
  assert.equal(designAt(moved, { pageId: 'page' }).page.x, 3000)
  assert.equal(designAt([note({ id: 'plain' })], {}), null, 'no design, no slot: an ordinary drawing')
})

test('a design’s drawing can be redrawn, an infographic’s own piece cannot, and a locked slot is left alone', () => {
  const { svg, tokens } = candidate('scene')
  const options = { svgContent: svg, artwork: { fit: 'slice', tokens } }
  assert.equal(drawingOf(options), null)
  assert.deepEqual(designDrawingOf(options).tokens, tokens)
  assert.equal(designDrawingOf({ ...options, sbPart: { section: 'a', slot: 'hero' } }), null)
  assert.equal(holdsArt({ slot: 'picture', isLocked: true }), false)
})

test('the words say the kind, what must be real text, and which drawing of theirs is meant', () => {
  for (const [ask, kind] of [['draw a seamless pattern of lemons', 'pattern'], ['add a border of leaves', 'border'], ['make a sticker of a smiling avocado', 'sticker'], ['create six icons for a bakery', 'icons'], ['design a logo mark of a fox', 'logo'], ['paint a scene of a harbor', 'scene'], ['draw a fox', null],
    ['add a border to this note', null], ['make a list of design patterns', null], ['remove the background', null], ['what is a pattern?', null], ['change the border color', null]])
    assert.equal(kindAsked(ask), kind, ask)
  for (const ask of ['draw a market at dusk', 'please paint a team at work', 'sketch a fox that says "Our plan"']) assert.equal(drawsSomething(ask), true, ask)
  for (const ask of ['draw a timeline', 'draw a flowchart of signup', 'draw a line from a to b', 'make a market', 'add three notes']) assert.equal(drawsSomething(ask), false, ask)
  assert.deepEqual(wordsApart('a market at night that says "Night market"'), { describe: 'a market at night', words: 'Night market' })
  assert.deepEqual(wordsApart('a cake with the words Happy birthday!'), { describe: 'a cake', words: 'Happy birthday' })
  assert.deepEqual(wordsApart('a fox reading a book'), { describe: 'a fox reading a book', words: null })
  assert.deepEqual(wordsApart('a fox reading a book that says "Zzz"'), { describe: 'a fox reading a book', words: 'Zzz' })
  assert.deepEqual(wordsApart('a fox'), { describe: 'a fox', words: null })
  for (const [ask, found] of [['use my fox drawing', 'fox'], ['put my drawing of a sleeping fox here', 'sleeping fox'], ['add the lighthouse I drew', 'lighthouse'], ['add my notes', null], ['draw my dog', null], ['use my brand colors', null]])
    assert.equal(ownDrawingAsked(ask), found, ask)
  assert.deepEqual(artRequest('draw a harbor at dawn that says "Open"'), { describe: 'draw a harbor at dawn', words: 'Open', slateColors: false, kind: null })
})

test('a sentence that changes or places what is on the page never asks for a new picture', () => {
  for (const ask of ['Make the logo bigger', 'make the background blue', 'make this landscape', 'design a landscape flyer', 'create a landscape poster for our sale', 'make the border thicker', 'add a border to the photo', 'make the pattern lighter',
    'give the page a blue background', 'add a dark blue background', 'put my logo in the corner', 'put the title below the logo', 'add text over the background', 'i need a bigger logo', 'make 3 sticker notes', 'add a logo slot', 'add a caption for the scene',
    'draw attention to the logo', 'paint the background navy', 'draw a flow chart on a blue background']) assert.equal(kindAsked(ask), null, ask)
  for (const [ask, kind] of [['create a logo', 'logo'], ['make a logo for a bakery', 'logo'], ['add a pattern', 'pattern'], ['make stickers for the team', 'sticker'], ['create a background with mountains', 'scene'], ['make the background a forest scene', 'scene'],
    ['give me a landscape of hills', 'scene'], ['put a beach scene behind the words', 'scene'], ['draw our cat as a sticker', 'sticker'], ['add a leafy border around the page', 'border']]) assert.equal(kindAsked(ask), kind, ask)
  for (const ask of ['draw attention to the headline', 'paint the background navy', 'draw people to our site with a headline']) assert.equal(drawsSomething(ask), false, ask)
  for (const ask of ['paint the harbor at dawn', 'draw people at a market', 'draw an eye']) assert.equal(drawsSomething(ask), true, ask)
})

test('the server publishes on the settings object Meteor sends to browsers, never on a copy of it', () => {
  // webapp sends PUBLIC_SETTINGS, the object Meteor.settings.public was at start: a new object there is never sent.
  const root = new URL('../web/app/server/', import.meta.url)
  const copies = readdirSync(root, { recursive: true }).filter((name) => /\.m?js$/.test(name))
    .filter((name) => /Meteor\.settings\.public\s*=(?!=)(?!\s*Meteor\.settings\.public\s*\|\|\s*\{\})/.test(readFileSync(new URL(name, root), 'utf8')))
  assert.deepEqual(copies, [])
})

test('what is asked of the drawings someone keeps is told from what is asked of the slate', () => {
  for (const [ask, want] of [['show my drawings', { does: 'list' }], ['rename my fox drawing to “Den”', { does: 'rename', q: 'fox', title: 'Den' }], ['share my fox drawing with my team', { does: 'share', q: 'fox' }],
    ['stop sharing my fox drawing', { does: 'unshare', q: 'fox' }], ['remove my fox drawing from my drawings', { does: 'remove', q: 'fox' }], ['bring back my fox drawing', { does: 'restore', q: 'fox' }],
    ['remove the drawing', null], ['remove my fox drawing', null], ['share this slate with my team', null], ['rename my slate to Fox drawing', null], ['draw a fox', null]])
    assert.deepEqual(keptAsked(ask), want, ask)
  for (const ask of ['recolor the drawings to match the design', 'make the drawings match the look', 'update the art to the design’s new colors', 'match the pictures to our brand colors']) assert.equal(recolorAsked(ask), true, ask)
  for (const ask of ['recolor the drawing red', 'make the picture bigger', 'match the others', 'make a drawing of our brand mascot', 'update the page']) assert.equal(recolorAsked(ask), false, ask)
})

test('into a slot: its place, size and id stay, its waiting words go, and the design’s words come as real text', () => {
  const nodes = design()
  const { plan, noteId } = placeArt(nodes, { ...candidate('scene'), words: 'Night market' }, { noteId: 'slot' })
  const after = apply(nodes, plan)
  const slot = after.find((n) => n.options.id === 'slot').options
  assert.equal(noteId, 'slot')
  assert.deepEqual([slot.xPos, slot.yPos, slot.width, slot.height, slot.text, slot.artwork.fit], [100, 240, 600, 400, '', 'slice'])
  assert.equal(after.at(-1).options.text, 'Night market')
  assert.ok(!slot.svgContent.includes('Night market'))
  assert.equal(after.length, nodes.length + 1)
})

test('onto a page: art that covers it goes under the words and over an older background', () => {
  const nodes = [...design(), note({ id: 'old', pageId: 'page', width: 800, height: 1000 })]
  const { plan, noteId } = placeArt(nodes, candidate('pattern', { aspect: 0.8 }), { pageId: 'page', newId: () => 'fresh' })
  const order = apply(nodes, plan).map((n) => n.options.id)
  assert.equal(noteId, 'fresh')
  assert.ok(order.indexOf('page') < order.indexOf('old') && order.indexOf('old') < order.indexOf('fresh') && order.indexOf('fresh') < order.indexOf('head'), order.join(' '))
  // a border runs round what covers the page and under the words, and a scene added later does not hide it
  const add = (at, kind, id) => { const next = apply(at, placeArt(at, candidate(kind, { aspect: 0.8 }), { pageId: 'page', newId: () => id }).plan); next.find((n) => n.options.id === id).options.pageId = 'page'; return next }
  assert.deepEqual(add(add(nodes, 'border', 'border'), 'scene', 'scene').map((n) => n.options.id).filter((id) => ['old', 'scene', 'border', 'head'].includes(id)), ['old', 'scene', 'border', 'head'])
  const set = placeArt(nodes, candidate('icons'), { pageId: 'page' })
  assert.equal(set.plan.operations.length, 6)
  const replaced = apply(nodes, placeArt(nodes, candidate('icons'), { noteId: 'slot' }).plan)
  assert.equal(replaced.some((n) => n.options.id === 'slot'), false, 'a set of six takes the place of one slot')
  assert.equal(replaced.length, nodes.length + 5)
})

test('the design’s words can be read whatever they stand on, and never cover what was cut out', () => {
  const words = (kind, look = LOOK, at = { pageId: 'page' }) => { const nodes = design(look); nodes[1].options.backgroundColor = look.tokens.paper; const { operations } = placeArt(nodes, { ...candidate(kind), words: 'Bake sale on Friday' }, at).plan; return [operations.findLast((op) => op.text), operations[0]] }
  const dark = { ...LOOK, tokens: { ...LOOK.tokens, paper: '#101820', ink: '#1c2458' } }
  for (const look of [LOOK, dark]) for (const kind of ART_KINDS) for (const at of [{ pageId: 'page' }, { noteId: 'slot' }]) {
    const [note] = words(kind, look, at)
    assert.equal(note.text, 'Bake sale on Friday', kind)
    const under = note.style.backgroundColor === 'transparent' ? look.tokens.paper : note.style.backgroundColor
    assert.ok(contrast(note.style.foregroundColor, under) >= 4.5, `${kind} ${note.style.foregroundColor} on ${under}`)
  }
  for (const kind of ['object', 'sticker', 'logo']) { const [note, art] = words(kind); assert.ok(note.y >= art.y + art.height, kind) }
  assert.notEqual(words('scene')[0].style.backgroundColor, 'transparent', 'over a picture it stands on a panel')
})

test('a thing cut out keeps clear of what its page holds, and stands on a card where a picture covers the page', () => {
  const apart = (a, b) => a.y + a.height <= b.y || b.y + b.height <= a.y
  const added = (nodes, kind, at = { pageId: 'page' }) => placeArt(nodes, { ...candidate(kind), words: 'Bake sale on Friday' }, at).plan.operations.filter((op) => op.kind === 'add_nodes')
  // the headline and the picture fill the top; six icons and their words go in the open stretch below, not over them
  for (const op of added(design(), 'icons')) for (const o of [{ y: 60, height: 120 }, { y: 240, height: 400 }]) assert.ok(apart(op, o), `${op.y} ${op.height}`)
  // under a cut-out thing in a slot the words go below the slot, where the page is open
  const [say] = placeArt(design(), { ...candidate('object'), words: 'Pancakes' }, { noteId: 'slot' }).plan.operations.filter((op) => op.text)
  assert.ok(say.y >= 640 && say.y + say.height <= 1000)
  // on a page a pattern covers: a card of the design's paper under the logo and its words
  const bare = design().filter((one) => !['head', 'slot'].includes(one.options.id))
  const covered = apply(bare, placeArt(bare, candidate('pattern'), { pageId: 'page', newId: () => 'wall' }).plan)
  const [card, logo, words] = added(covered, 'logo')
  assert.equal(card.style.backgroundColor, LOOK.tokens.paper)
  for (const op of [logo, words]) assert.ok(op.x >= card.x && op.y >= card.y && op.x + op.width <= card.x + card.width && op.y + op.height <= card.y + card.height)
  assert.ok(contrast(words.style.foregroundColor, LOOK.tokens.paper) >= 4.5)
  // a sticker has its white edge: no card, and its words have a panel of their own; an open page needs neither
  assert.deepEqual(added(covered, 'sticker').map((op) => op.style.backgroundColor === LOOK.tokens.paper), [false, true])
  assert.equal(added(bare, 'logo').length, 2)
  assert.equal(apply(covered, placeArt(covered, { ...candidate('logo'), words: 'Fox' }, { pageId: 'page' }).plan).length, covered.length + 3)
})

test('where the engine knows pages, new art joins its page and what takes a slot’s place is a slot still', () => {
  const plan = { message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['page'] }, changes: { design: { page: 'page' } } }] }
  assert.equal(knowsPages(), validatePlan(plan).valid)
  if (!knowsPages()) return
  const nodes = design()
  const joined = apply(nodes, placeArt(nodes, { ...candidate('object'), words: 'Pancakes' }, { pageId: 'page' }).plan)
  assert.deepEqual(joined.slice(-2).map((n) => n.options.pageId), ['page', 'page'])
  assert.deepEqual(joined.at(-1).options.styleRefs, { text: 'ink', font: 'headFont' })
  nodes.find((n) => n.options.id === 'slot').options.photo = { url: 'https://example.test/a.jpg' }
  const { plan: swap, noteId } = placeArt(nodes, candidate('scene'), { noteId: 'slot' })
  const next = apply(nodes, swap).find((n) => n.options.id === noteId).options
  assert.deepEqual([next.pageId, next.slot, next.xPos, next.width], ['page', 'picture', 100, 600])
})

test('new colors for the design recolor its drawings, shades too, in one plan; a drawing used in another design takes its colors', () => {
  const nodes = apply(design(), placeArt(design(), candidate('scene'), { noteId: 'slot' }).plan)
  assert.equal(recolorArt(nodes, { pageId: 'page' }), null)
  nodes.find((n) => n.options.id === 'set').options.look = COOL
  const plan = recolorArt(nodes, { pageId: 'page' })
  assert.equal(plan.operations.length, 1)
  const slot = apply(nodes, plan).find((n) => n.options.id === 'slot').options
  assert.equal(slot.artwork.tokens.accent, '#7fd1ff')
  assert.notEqual(slot.artwork.tokens['ink-l30'], candidate('scene').tokens['ink-l30'])
  const elsewhere = design(COOL)
  assert.equal(apply(elsewhere, placeArt(elsewhere, candidate('scene'), { noteId: 'slot' }).plan).find((n) => n.options.id === 'slot').options.artwork.tokens.accent, '#7fd1ff')
})

test('a plan that changes a look recolors the design’s drawings in the same step; a color chosen by hand stays, and other designs are not touched', () => {
  const nodes = apply(design(), placeArt(design(), candidate('scene'), { noteId: 'slot' }).plan)
  const slot = nodes.find((n) => n.options.id === 'slot').options
  const elsewhere = note({ ...slot, id: 'far', pageId: 'nobody' })
  const plan = { message: '', operations: [{ kind: 'update_nodes', target: { ids: ['set'] }, changes: { page: { look: { name: 'Cool', tokens: COOL.tokens } } } }] }
  const whole = withArtRecolored([...nodes, elsewhere], plan)
  assert.deepEqual(whole.operations.map((op) => op.target.ids[0]), ['set', 'slot'])
  const { tokens } = whole.operations[1].changes.artwork
  assert.deepEqual([tokens.accent, tokens.ink], ['#7fd1ff', '#2b1038'])
  slot.artwork = { ...slot.artwork, tokens: { ...slot.artwork.tokens, accent: '#00ff00' } }
  assert.deepEqual((({ accent, ink }) => [accent, ink])(withArtRecolored(nodes, plan).operations[1].changes.artwork.tokens), ['#00ff00', '#2b1038'])
  // a plan that paints the drawing itself is taken at its word, and one with no look in it is left as it is
  const own = { ...plan, operations: [...plan.operations, { kind: 'update_nodes', target: { ids: ['slot'] }, changes: { artwork: slot.artwork } }] }
  assert.equal(withArtRecolored(nodes, own), own)
  const plain = { message: '', operations: [{ kind: 'update_nodes', target: { ids: ['slot'] }, changes: { text: 'x' } }] }
  assert.equal(withArtRecolored(nodes, plain), plain)
})

// ---- the service, the library and the actions ---------------------------------------------------------------------

function world(t) {
  const w = makeExecWorld()
  t.after(() => w.close())
  const asked = []
  let answer = ART.scene
  let id = 0
  const shapes = memoryCollection()
  w.deps.shapes = createShapeService({ shapes, generations: memoryCollection(), newId: () => `id${++id}`, model: 'm', run: (fn) => fn(),
    request: async (options) => { asked.push(options); return { message: { content: answer } } } })
  w.deps.loadUser = async (userId) => ({ _id: userId, orgId: null })
  const demo = w.slates.find((slate) => slate.shareId === 'demo')
  demo.nodes = design()
  return { w, demo, asked, shapes, say: (kind) => { answer = ART[kind] }, service: w.deps.shapes, text: () => asked.at(-1).prompts[0].content[0].text }
}
const as = async (w, scopes = ['slates:read', 'slates:write']) => { const principal = await w.principalFor(scopes); return async (method, input) => (await w.registry.run(principal, method, input)).body }

test('through the API: a drawing for a slot is asked for in the design’s colors, hand and shape, placed there, and kept', async (t) => {
  on(t)
  const { demo, asked, w, text, say } = world(t)
  const run = await as(w)
  const { candidates: [first] } = await run('drawings.create', { describe: 'a market at dusk that says "Open late"', kind: 'scene', shareId: 'demo', intoNoteId: 'slot' })
  assert.match(asked[0].system, /fills a picture frame/)
  assert.match(text(), /#ffc229 is the main color/)
  assert.match(text(), /0 0 400 267/, 'at the slot’s shape')
  assert.doesNotMatch(text(), /Open late/, 'words are never asked for in the art')
  assert.equal(first.words, 'Open late')
  const placed = await run('drawings.place', { shareId: 'demo', candidateId: first.candidateId, noteId: 'slot' })
  assert.equal(placed.noteId, 'slot')
  assert.match(placed.drawingId, /^lib:/)
  const slot = () => demo.nodes.find((n) => n.options.id === 'slot').options
  assert.equal(slot().artwork.tokens.accent, '#ffc229')
  assert.ok(demo.nodes.some((n) => n.options.text === 'Open late'))

  // the next one sees the hand of the first
  say('sticker')
  const { candidates: [sticker] } = await run('drawings.create', { describe: 'an avocado', kind: 'sticker', shareId: 'demo', pageId: 'other' })
  assert.match(text(), /drawn by the same hand/)
  assert.match(text(), /no outlines/)

  // a change to what the slot holds: painted in plain colors for the agent, back in the design's afterward
  say('scene')
  const { candidates: [changed] } = await run('drawings.create', { describe: 'make the sky darker', shareId: 'demo', noteId: 'slot' })
  assert.doesNotMatch(text(), /data-sb-token/)
  assert.equal(changed.tokens.accent, '#ffc229')

  // new colors, one call, no agent asked
  const before = asked.length
  demo.nodes.find((n) => n.options.id === 'set').options.look = COOL
  assert.equal((await run('drawings.recolor', { shareId: 'demo', pageId: 'page' })).changed, 1)
  assert.equal(slot().artwork.tokens.accent, '#7fd1ff')
  assert.equal((await run('drawings.recolor', { shareId: 'demo', pageId: 'page' })).changed, 0)
  assert.equal(asked.length, before)

  // the sticker, placed by x and y with no page named, is on the page it lands on
  const { noteId: stuck } = await run('drawings.place', { shareId: 'demo', candidateId: sticker.candidateId, x: 1200, y: 400, width: 120 })
  assert.equal(demo.nodes.find((n) => n.options.id === stuck).options.pageId, 'other')
})

test('every kind comes back finished through the API, and a set is six', async (t) => {
  on(t)
  const { w, say } = world(t)
  const run = await as(w)
  for (const kind of ART_KINDS) {
    say(kind)
    const { candidates: [drawn] } = await run('drawings.create', { describe: `a ${kind}`, kind })
    assert.equal(drawn.kind, kind)
    if (kind === 'icons') assert.equal(drawn.parts.length, 6)
    if (kind === 'pattern') assert.match(drawn.svg, /<pattern/)
  }
})

test('a change to a pattern goes on from its tile and is finished again', async (t) => {
  on(t)
  const { w, say, text } = world(t)
  const run = await as(w)
  say('pattern')
  const { candidates: [first] } = await run('drawings.create', { describe: 'lemons', kind: 'pattern', shareId: 'demo', pageId: 'page' })
  const { candidates: [next] } = await run('drawings.create', { describe: 'bigger leaves', candidateId: first.candidateId, shareId: 'demo', pageId: 'page' })
  assert.doesNotMatch(text(), /<pattern/)
  assert.match(next.svg, /<pattern/)
  assert.deepEqual(next.viewBox, first.viewBox)
})

test('your drawings: kept when used, found by their words, used on another slate for free, renamed, removed; slates keep them', async (t) => {
  on(t)
  const { w, demo, asked, say, service } = world(t)
  const run = await as(w)
  say('logo')
  const { candidates: [fox] } = await run('drawings.create', { describe: 'two foxes asleep' })
  assert.deepEqual((await run('drawings.list', {})).drawings, [], 'only what is used is kept')
  const { drawingId } = await run('drawings.place', { shareId: 'demo', candidateId: fox.candidateId })
  await run('drawings.place', { shareId: 'demo', candidateId: fox.candidateId })
  const { drawings } = await run('drawings.list', { q: 'the fox' })
  assert.deepEqual(drawings.map((d) => [d.id, d.svg]), [[drawingId, undefined]], 'kept once')
  assert.equal((await run('drawings.list', { q: 'whale' })).drawings.length, 0)
  const paid = asked.length
  const notes = demo.nodes.length
  await run('drawings.place', { shareId: 'demo', candidateId: drawingId })
  assert.deepEqual([asked.length, demo.nodes.length], [paid, notes + 1])
  assert.equal((await run('drawings.update', { id: drawingId, title: 'Den' })).title, 'Den')
  assert.equal((await run('drawings.list', { q: 'den' })).drawings.length, 1)
  // an outline library never shows a drawing, nor puts one on notes as a shape
  assert.deepEqual((await service.library.list({ userId: 'owner' })).shapes, [])
  await assert.rejects(run('shapes.apply', { shareId: 'demo', ids: ['head'], shape: drawingId }), { code: 'not_found' })
  await assert.rejects(service.drawing({ userId: 'eve', teamId: null }, drawingId), { code: 'not_found' })
  await run('drawings.remove', { id: drawingId })
  assert.deepEqual((await run('drawings.list', {})).drawings, [])
  await assert.rejects(run('drawings.place', { shareId: 'demo', candidateId: drawingId }), { code: 'not_found' })
  assert.deepEqual((await run('drawings.list', { removed: true })).drawings.map((d) => d.id), [drawingId])
  await run('drawings.update', { id: drawingId, restore: true })
  assert.equal((await run('drawings.list', {})).drawings.length, 1, 'what was removed can be brought back')
  await run('drawings.remove', { id: drawingId })
  assert.ok(demo.nodes.some((n) => /Curled fox/.test(n.options.svgContent ?? '')))
})

test('a full library never loses the placing: the drawing is on the slate and says it was not kept', async (t) => {
  on(t)
  const { w, demo, shapes } = world(t)
  const run = await as(w)
  for (let i = 0; i < LIMITS.perPerson; i++) shapes.docs.push({ _id: `x${i}`, ownerId: 'owner', d: `M${i}` })
  const { candidates: [first] } = await run('drawings.create', { describe: 'a market' })
  const placed = await run('drawings.place', { shareId: 'demo', candidateId: first.candidateId })
  assert.ok(demo.nodes.some((n) => n.options.id === placed.noteId))
  assert.match(placed.notKept, /remove some/)
})

test('refusals say what is wrong, before anything is asked for', async (t) => {
  on(t)
  const { w, asked, demo } = world(t)
  const run = await as(w)
  demo.nodes.push(note({ id: 'locked', slot: 'picture', isLocked: true }))
  await assert.rejects(run('drawings.create', { describe: 'a fox', shareId: 'demo', intoNoteId: 'head' }), { code: 'not_a_slot' })
  await assert.rejects(run('drawings.create', { describe: 'a fox', shareId: 'demo', intoNoteId: 'locked' }), { code: 'locked' })
  await assert.rejects(run('drawings.create', { describe: 'a fox', shareId: 'demo', pageId: 'nobody' }), { code: 'no_match' })
  await assert.rejects(run('drawings.create', { describe: 'a fox', intoNoteId: 'slot' }), { code: 'invalid_request' })
  assert.equal(asked.length, 0)
})

test('off, as shipped: every drawing and every action is refused, nothing is asked and nothing is kept', async (t) => {
  on(t, '')
  const { w, asked, shapes } = world(t)
  const run = await as(w)
  assert.equal(designArtOn({}, {}), false)
  assert.equal(artOffer({ slot: 'picture' }), null)
  for (const input of [{}, { kind: 'scene' }, { words: 'Open' }, { shareId: 'demo', pageId: 'page' }]) await assert.rejects(run('drawings.create', { describe: 'a fox', ...input }), { code: 'not_available' })
  for (const [method, input] of [['drawings.place', { shareId: 'demo', candidateId: 'c1' }], ['drawings.list', {}], ['drawings.update', { id: 'lib:a' }], ['drawings.remove', { id: 'lib:a' }], ['drawings.recolor', { shareId: 'demo' }]]) await assert.rejects(run(method, input), { code: 'not_available' })
  assert.equal(asked.length, 0)
  assert.equal(shapes.docs.length, 0)
  // the same key as before this existed, so what was drawn yesterday is still free today
  assert.equal(drawingKey({ describe: 'A fox', colors: [], scope: 'user:a' }), drawingKey({ describe: 'a fox', colors: [], scope: 'user:a', art: null }))
  assert.equal(designDrawing([], { from: { svg: ART.logo, tokens: {} } }), null)
})

test('a teammate\'s drawing is theirs until they share it: not listed, read, placed, changed or removed by anyone else on the team', async (t) => {
  on(t)
  const { w, demo, asked, service } = world(t)
  const [mia, ben, eve] = [['mia', 't1'], ['ben', 't1'], ['eve', 't2']].map(([userId, teamId]) => ({ userId, teamId }))
  const { id } = await service.library.saveDrawing(mia, { ...candidate('logo'), describe: 'a fox for my surprise party' })
  // Ben runs his own agent on a slate of his: the drawing's id is all he has of it
  w.deps.loadUser = async (userId) => ({ _id: userId, orgId: 't1' })
  demo.userId = 'ben'
  w.users.docs.push({ _id: 'ben', emails: [{ address: 'ben@example.test' }] })
  const principal = await w.principalFor(['slates:read', 'slates:write'], 'ben')
  const run = async (method, input) => (await w.registry.run(principal, method, input)).body
  const nobody = async (who) => {
    for (const q of [undefined, 'fox', 'party']) assert.deepEqual((await service.library.listDrawings(who, { q })).drawings, [], `${who.userId} ${q}`)
    assert.equal(await service.library.getDrawing(who, id), null)
    await assert.rejects(service.drawing(who, `lib:${id}`), { code: 'not_found' })
    await assert.rejects(service.library.update(who, id, { title: 'Mine' }), { code: 'not_found' })
    await assert.rejects(service.library.remove(who, id), { code: 'not_found' })
  }
  await nobody(ben)
  await nobody(eve)
  assert.deepEqual((await run('drawings.list', {})).drawings, [])
  for (const [method, input] of [['drawings.place', { shareId: 'demo', candidateId: `lib:${id}` }], ['drawings.create', { describe: 'bigger ears', candidateId: `lib:${id}` }], ['drawings.update', { id: `lib:${id}`, title: 'Mine' }], ['drawings.remove', { id: `lib:${id}` }]])
    await assert.rejects(run(method, input), { code: 'not_found' }, method)
  assert.deepEqual([demo.nodes.length, asked.length], [design().length, 0])
  // shared, it is the team's to use, and still hers to change; another team has none of it
  await service.library.update(mia, id, { visibility: 'team' })
  assert.deepEqual((await run('drawings.list', { q: 'fox' })).drawings.map((d) => [d.id, d.mine]), [[`lib:${id}`, false]])
  await run('drawings.place', { shareId: 'demo', candidateId: `lib:${id}` })
  assert.equal(demo.nodes.length, design().length + 1)
  await nobody(eve)
  assert.equal((await service.library.getDrawing(mia, id)).title.length > 0, true)
})

test('a deleted account takes its drawings and the words they were asked for in with it; what a team was given stays the team\'s', async () => {
  const [shapes, generations, places] = [memoryCollection(), memoryCollection(), memoryCollection()]
  const service = createShapeService({ shapes, generations, newId: (() => { let n = 0; return () => `kept${n++}` })() })
  const mia = { userId: 'mia', teamId: 't1' }
  const keep = (who, kind) => service.library.saveDrawing(who, { ...candidate(kind), describe: `${who.userId} asked for this` })
  const shared = await keep(mia, 'scene')
  await keep(mia, 'sticker')
  await service.library.update(mia, shared.id, { visibility: 'team' })
  await keep({ userId: 'ben', teamId: 't1' }, 'border')
  await generations.insertOne({ _id: 'g', kind: 'drawing', userId: 'mia', describe: 'mia asked for this', candidates: [] })
  await places.insertOne({ _id: 'mia', taken: [] })
  const removal = shapesRemoval({ shapes, generations, places })
  await removal.accountRemoved('mia')
  assert.deepEqual([shapes.docs.map((doc) => [doc.ownerId, doc.visibility]), generations.docs.length, places.docs.length], [[[null, 'team'], ['ben', 'private']], 0, 0])
  assert.equal((await service.library.listDrawings({ userId: 'ben', teamId: 't1' })).drawings.length, 2)
  await removal.teamRemoved('t1')
  assert.deepEqual(shapes.docs.map((doc) => [doc.ownerId, doc.visibility]), [['ben', 'private']])
})
