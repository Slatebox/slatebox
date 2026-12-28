// A talk is planned from the person's own notes. A style worn on the slate adds notes of its own (title cards, captions,
// art) and sizes or tilts the person's: that is not a changed slate, so the deck stays. And an export writes a
// presentation's captions itself unless its pictures already show them.
import assert from 'node:assert/strict'
import test from 'node:test'
import { deckSummary, makeDeckFile } from '../web/app/server/actions/presentations.mjs'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'
import { presentationSteps } from '../web/app/imports/ui/components/slate/slatePdf.js'
import { ownLayout, playableDeck, revertToOriginal, revertedPresentation, takeOffStyle, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { deckBehindSlate, needsPlan, planKey, PLAN_VERSION } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'

const LONG = 'Put two hives by the pond, close to the old stone wall and the path that leads down to the orchard, before the first warm week of spring'
const note = (id, xPos, yPos, text, extra = {}, to = null) => ({
  options: { id, xPos, yPos, width: 180, height: 90, text, fontSize: 18, shape: 'rectangle', backgroundColor: '#eeeeee', fontColor: '#222222', ...extra },
  relationships: { associations: to ? [{ parentId: id, childId: to }] : [] },
})
const bees = () => ({
  _id: 's1', shareId: 'abc', options: { name: 'Bees', containerStyle: { backgroundColor: '#ffffff' } },
  nodes: [note('a', 100, 100, 'Why bees matter', {}, 'b'), note('b', 400, 120, LONG, {}, 'c'), note('c', 700, 100, 'Plant wildflowers', { shape: 'ellipse' }),
    note('d', 400, 400, 'Count visits', { rotate: { rotationAngle: 10 } })],
})
/** The engine's layout (Presentation.extractPresentationLayout): every note that can be selected, from the drawing's corner. */
const cents = (value) => Number(value.toFixed(2))
const measured = (slate) => {
  const stops = slate.nodes.filter(({ options }) => !options.isLocked)
  const left = Math.min(...slate.nodes.map(({ options }) => options.xPos)) - 20
  const top = Math.min(...slate.nodes.map(({ options }) => options.yPos)) - 20
  const byId = new Map(stops.map((one) => [one.options.id, one]))
  const under = (one) => one.relationships.associations.filter((a) => a.parentId === one.options.id && byId.has(a.childId)).map((a) => a.childId)
  const children = new Set(stops.flatMap(under))
  const read = (one) => ({
    nodeId: one.options.id, description: one.options.text || '',
    metrics: { rotation: Math.ceil(one.options.rotate?.rotationAngle || 0), bbox: { x: cents(one.options.xPos - left), y: cents(one.options.yPos - top), width: cents(one.options.width), height: cents(one.options.height) } },
    childrenNodes: under(one).map((id) => read(byId.get(id))),
  })
  return { nodes: stops.filter(({ options }) => !children.has(options.id)).map(read) }
}
const planned = (slate) => {
  const drawn = measured(slate)
  const own = ownLayout(drawn, (id) => slate.nodes.find(({ options }) => options.id === id)?.options, { worn: Boolean(slate.options.style?.id) })
  return { own, drawn: own === drawn ? null : drawn }
}
const idsOf = (nodes) => nodes.flatMap((one) => [one.nodeId, ...idsOf(one.childrenNodes)]).sort()
const deckOf = (layout, extra = {}) => ({ planVersion: PLAN_VERSION, viewpoints: [{ nodeIds: ['a', 'b', 'c', 'd'] }], presentationData: JSON.stringify(layout), layoutKey: planKey(layout), ...extra })

test('a slate that wears nothing is measured as before', () => {
  assert.deepEqual(planned(bees()), { own: measured(bees()), drawn: null })
})

for (const id of STYLE_IDS) {
  test(`a deck stays when its slate wears ${id}`, () => {
    const before = planned(bees())
    const { slate, deck } = wearStyle(bees(), { id }, { name: 'Bees' })
    const { own, drawn } = planned(slate)
    assert.ok(drawn && idsOf(drawn.nodes).length > 4, 'the style has notes of its own that can be selected')
    assert.deepEqual(idsOf(own.nodes), ['a', 'b', 'c', 'd'])
    const kept = { ...deckOf(before.own), deck, style: { id }, viewpoints: deck.steps }
    assert.equal(needsPlan(kept, own, { drawn }), false, 'planned by Present before the style was worn')
    assert.equal(needsPlan({ ...kept, layoutKey: null }, own, { drawn }), false, 'made by an agent, without a key')
    assert.equal(deckBehindSlate({ ...kept, isPublished: true }, own, { drawn }), false)
  })
}

test('a deck stays wherever its notes are: turning a note back leaves fractions of a unit', () => {
  for (let at = 0; at < 40; at += 1) {
    const slate = () => ({ ...bees(), nodes: bees().nodes.map((one, i) => ({ ...one, options: { ...one.options, xPos: 100 + i * 305 + at * 2.5, yPos: 95 + (i % 2) * 115 + at * 1.25, width: 175 } })) })
    const { slate: dressed, deck } = wearStyle(slate(), { id: 'neon' })
    const { own, drawn } = planned(dressed)
    assert.equal(needsPlan({ ...deckOf(planned(slate()).own), deck, style: { id: 'neon' } }, own, { drawn }), false, `place ${at}`)
  }
})

test('a deck kept by the older key, which counted the style\'s notes, still counts', () => {
  const { own, drawn } = planned(wearStyle(bees(), { id: 'neon' }).slate)
  const older = { ...deckOf(drawn), presentationData: null }
  assert.equal(needsPlan(older, own, { drawn }), false)
  assert.equal(needsPlan(deckOf(measured(bees())), measured(bees())), false, 'and on a slate without a style nothing changes')
})

test('a slate that did change is planned again, with a style or without', () => {
  const { slate, deck } = wearStyle(bees(), { id: 'neon' })
  const kept = { ...deckOf(planned(bees()).own), deck, style: { id: 'neon' }, viewpoints: deck.steps }
  const changed = (change) => {
    const now = structuredClone(slate)
    change(now.nodes, now.nodes.find(({ options }) => options.id === 'c').options)
    const { own, drawn } = planned(now)
    return [needsPlan(kept, own, { drawn }), needsPlan({ ...kept, layoutKey: null }, own, { drawn })]
  }
  assert.deepEqual(changed((nodes) => nodes.push(note('e', 900, 400, 'Harvest in fall'))), [true, true], 'a new note')
  assert.equal(changed((_, c) => { c.text = 'Plant clover' })[0], true, 'other words')
  assert.equal(changed((_, c) => { c.xPos += 300 })[0], true, 'a note moved')
})

test('a note connected under one of the style\'s notes is still planned', () => {
  const { slate } = wearStyle(bees(), { id: 'neon' })
  const card = slate.nodes.find(({ options }) => options.styleRole && !options.isLocked)
  card.relationships.associations.push({ parentId: card.options.id, childId: 'a' })
  assert.deepEqual(idsOf(planned(slate).own.nodes), ['a', 'b', 'c', 'd'])
})

const SAID = ['Bees feed the orchard', 'Two hives by the pond']
const plain = (style) => ({ _id: 'p', userId: 'u', name: 'Bees', style, viewpoints: SAID.map((narrative, i) => ({ nodeIds: ['ab'[i]], narrative, duration: 4000 })) })
const worn = () => {
  // (as an agent wrote it: a style adds no captions of its own)
  const direction = { style: 'neon', steps: [{ layout: 'group', nodeIds: ['a', 'b'], caption: 'What the bees do for us' }, { layout: 'group', nodeIds: ['c', 'd'], caption: 'What we do for them' }] }
  const { slate, deck } = wearStyle(bees(), { id: 'neon' }, { name: 'Bees', direction })
  return [{ _id: 'p', userId: 'u', name: 'Bees', style: { id: 'neon' }, deck, viewpoints: deck.steps }, { ...slate, _id: 's1', shareId: 'abc' }]
}

const wordsOf = async (row, slate) => {
  const file = await makeDeckFile({ userId: 'u' }, {}, slate, row, 'pptx', Date.now() + 90000)
  return [...readZip(Buffer.from(file.bytes))].filter(([name]) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).map(([, open]) => [...Buffer.from(open()).toString().matchAll(/<a:t>([^<]*)/g)].map((m) => m[1]).join(' '))
}
/** Which steps write their caption as text: the server's file, and the browser's own export, which must agree. */
const asText = async (row, slate) => {
  const words = await wordsOf(row, slate)
  const steps = await presentationSteps({ shareId: 'abc', slateJSON: slate, call: async () => ({ presentations: [row] }) })
  assert.deepEqual(steps.map((step) => step.captionAsText && Boolean(step.kicker || step.caption)), words.map(Boolean), 'the server and the browser agree')
  row.viewpoints.forEach(({ narrative }, i) => { if (words[i]) assert.ok(words[i].replaceAll('&amp;', '&').includes(narrative), `step ${i}`) })
  return words.map(Boolean)
}
/** The steps that have words to write (a title step has none). */
const spoken = (row) => row.viewpoints.map(({ narrative, kicker }) => Boolean(narrative || kicker))
const captionOf = (slate, step) => slate.nodes.find(({ options }) => step.own.includes(options.id) && options.styleRole === 'caption')

test('a caption is in the file once: as text unless the picture of its step shows it', async () => {
  assert.deepEqual(await wordsOf(plain(null), bees()), SAID)
  assert.deepEqual(await wordsOf(plain({ id: 'neon' }), bees()), SAID, 'a style that is only named')
  assert.deepEqual(await asText(plain({ id: 'neon' }), bees()), [true, true])
  assert.ok((await asText(...worn())).every((one) => !one), 'a worn style shows them itself')
})

test('a style reverted: the captions are text again, also for a deck that named one before', async () => {
  const before = { style: { id: 'sketch' }, direction: null, deck: null }
  const { slate, deck } = wearStyle(bees(), { id: 'neon' }, { name: 'Bees', presentation: before })
  const { slate: back, presentation } = revertToOriginal(slate)
  const now = revertedPresentation(back, presentation, deck.steps)
  // (the camera over the slate back at its original names no style: the one named before is not kept beside it as if worn)
  assert.deepEqual([now.style, now.deck.version], [null, 5])
  // a row stored before that, a deck of today's kind that names a style it does not wear
  const row = { ...plain(presentation.style), deck: now.deck, viewpoints: deck.steps }
  assert.equal(row.style.id, 'sketch')
  assert.deepEqual(await asText(row, { ...back, _id: 's1', shareId: 'abc' }), spoken(row))
})

test('a style removed, or another worn from the slate\'s settings: the captions are text', async () => {
  const [row, slate] = worn()
  assert.deepEqual(await asText(row, { ...takeOffStyle(slate), _id: 's1', shareId: 'abc' }), spoken(row))
  const other = wearStyle(slate, { id: 'calm' }, { ambient: true }).slate
  assert.deepEqual(await asText(row, { ...other, _id: 's1', shareId: 'abc' }), row.deck.steps.map((step, i) => spoken(row)[i] && !captionOf(other, step)))
})

test('one caption note deleted: only that step writes it; reworded or made one\'s own, it still shows', async () => {
  const [row, slate] = worn()
  const step = row.deck.steps.findIndex((one) => captionOf(slate, one))
  const caption = captionOf(slate, row.deck.steps[step])
  const only = row.deck.steps.map((_, i) => i === step)
  assert.deepEqual(await asText(row, { ...slate, nodes: slate.nodes.filter((one) => one !== caption) }), only)
  const other = (options) => ({ ...slate, nodes: slate.nodes.map((one) => (one === caption ? { ...one, options } : one)) })
  assert.ok((await asText(row, other({ ...caption.options, text: 'Our own words' }))).every((one) => !one))
  const { styleRole, ...own } = caption.options
  assert.ok(styleRole && (await asText(row, other(own))).every((one) => !one))
})

test('a style worn from the slate\'s settings does not look like a changed slate, not even one of locked art alone', () => {
  const short = () => ({ ...bees(), nodes: [note('a', 100, 100, 'One'), note('b', 400, 100, 'Two'), note('c', 700, 100, 'Three')] })
  let artAlone = 0
  for (const id of STYLE_IDS) for (const make of [bees, short]) {
    const { slate } = wearStyle(make(), { id }, { ambient: true })
    const { own, drawn } = planned(slate)
    artAlone += slate.nodes.some(({ options }) => options.styleRole) && !slate.nodes.some(({ options }) => options.styleBase || (options.styleRole && !options.isLocked))
    assert.ok(drawn, id)
    assert.equal(needsPlan(deckOf(planned(make()).own), own, { drawn }), false, id)
  }
  assert.ok(artAlone > 0, 'some of them add locked art and nothing else')
})

test('an older deck without a key, whose steps also show the style\'s notes, stays', () => {
  const { slate } = wearStyle(bees(), { id: 'editorial' })
  const { own, drawn } = planned(slate)
  const older = { planVersion: PLAN_VERSION, viewpoints: [{ nodeIds: idsOf(drawn.nodes) }] }
  assert.equal(needsPlan(older, own, { drawn }), false)
  assert.equal(needsPlan(older, own), true, 'without the style\'s notes to look at, most of it seems gone')
})

/** The person's notes of which a step shows at least a corner's worth, lit. */
const seen = (step, slate) => slate.nodes.filter(({ options: o }) => {
  const across = Math.min(step.box.x + step.box.width, o.xPos + o.width) - Math.max(step.box.x, o.xPos)
  const down = Math.min(step.box.y + step.box.height, o.yPos + o.height) - Math.max(step.box.y, o.yPos)
  return across > 0 && down > 0 && across * down >= Math.min(o.width * o.height, step.box.width * step.box.height) / 4 && (step.lit === 'all' || step.lit.includes(o.id))
}).map(({ options }) => options.id)

for (const id of STYLE_IDS) {
  test(`${id} removed: no step of the kept deck is empty, in the player and in both files`, async () => {
    const { slate, deck: made } = wearStyle(bees(), { id }, { name: 'Bees' })
    const deck = { ...made, steps: made.steps.map((step, i) => ({ ...step, narrative: `Our words ${i}`, duration: 4000 + i })) }
    const off = { ...takeOffStyle(slate), _id: 's1', shareId: 'abc' }
    assert.ok(deck.steps.some((step) => !seen(step, off).length), 'as saved, some steps show nothing')
    for (const slateJSON of [off, JSON.stringify(off)]) {
      const played = playableDeck({ deck, slateJSON })
      assert.deepEqual(played.steps.map((step) => [step.narrative, step.duration]), deck.steps.map((step) => [step.narrative, step.duration]), 'every step in its place, with the person\'s words and time')
      played.steps.forEach((step, i) => {
        assert.ok(seen(step, off).length, `step ${i} (${step.layout})`)
        if (seen(deck.steps[i], off).length) assert.equal(step, deck.steps[i], `step ${i} still shows notes: as saved`)
      })
    }
    // no new plan for it
    const { own, drawn } = planned(off)
    assert.equal(needsPlan({ ...deckOf(planned(bees()).own), deck, style: { id }, viewpoints: deck.steps }, own, { drawn }), false)
    // both files frame what the player does, and write the words
    const row = { _id: 'p', userId: 'ana', name: 'Bees', style: { id }, deck, viewpoints: deck.steps }
    const frames = playableDeck({ deck, slateJSON: off }).steps.map((step) => step.box)
    const call = async () => ({ presentations: [row] })
    const browser = await presentationSteps({ shareId: 'abc', slateJSON: JSON.stringify(off), call })
    assert.deepEqual(browser.map((step) => step.box), frames)
    assert.ok(browser.every((step) => step.captionAsText))
    assert.deepEqual(deckSummary(row, off).steps.map((step) => step.box), frames.map(({ x, y, width, height }) => ({ x, y, width, height })))
  })
}

test('a worn style plays as saved: the very same deck, also when its title card or a caption was reworded', () => {
  for (const id of STYLE_IDS) {
    const { slate, deck } = wearStyle(bees(), { id }, { name: 'Bees' })
    assert.equal(playableDeck({ deck, slateJSON: slate }), deck, id)
    const reworded = { ...slate, nodes: slate.nodes.map((one) => (one.options.styleRole && one.options.text ? { ...one, options: { ...one.options, text: 'Ours' } } : one)) }
    assert.equal(playableDeck({ deck, slateJSON: reworded }), deck, id)
  }
})

test('a step on another slate, and a deck whose notes are all there, are left alone', () => {
  const there = { version: 5, style: null, steps: [{ box: { x: 5000, y: 5000, width: 10, height: 10 }, lit: ['a'], own: [], nodeIds: ['a'] }] }
  assert.equal(playableDeck({ deck: there, slateJSON: bees() }), there, 'a frame somebody chose, beside its note')
  const other = { version: 5, style: null, steps: [{ slate: 'other', box: { x: 0, y: 0, width: 9, height: 9 }, lit: ['z'], own: [], nodeIds: ['z'] }] }
  assert.equal(playableDeck({ deck: other, slateJSON: bees() }), other)
})

test('all of a presentation\'s notes gone: it is planned again', () => {
  const { slate, deck } = wearStyle(bees(), { id: 'neon' }, { name: 'Bees' })
  const off = { ...takeOffStyle(slate), nodes: [note('new', 0, 0, 'Something else')] }
  const { own, drawn } = planned(off)
  assert.equal(needsPlan({ ...deckOf(planned(bees()).own), deck, style: { id: 'neon' }, viewpoints: deck.steps }, own, { drawn }), true)
})
