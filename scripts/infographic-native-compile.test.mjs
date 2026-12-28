// Native slates (docs/infographics-contract.md §12): what the compiler lands is an ordinary slate. No locked note,
// a backdrop a person may move or delete, real connectors for process and timeline, every fact-bearing note citing its
// fact, the credit linked, inert v2 provenance, a deck with one framing per section group, and (I1) the note shape
// workstream B reads: { groupId, part: { section, slot, index }, role, cite? }.
import assert from 'node:assert/strict'
import test from 'node:test'
import { BACKDROP_ROLE, RECORD_VERSION } from '../web/app/imports/api/common/infographics/contract.mjs'
import { citesOf, readRecord } from '../web/app/imports/api/common/infographics/model.mjs'
import { compile, plansOf, relayout } from '../web/app/imports/api/common/infographics/compile.mjs'
import { applyPlanToJSON, NODE_KEYS } from 'slateboxjs/operations'
import { slateLineLayout } from 'slateboxjs/lines'
import { BILL, FIXTURES } from './infographic-compile-fixtures.mjs'
import { libraryContent, nativeCompiled, nativeSlate } from './infographic-native-fixtures.mjs'

const adds = (compiled) => compiled.operations.filter((op) => op.kind === 'add_nodes')

test('I1: every note is unlocked, grouped by section and tagged with its part and role; the backdrop is the lowest, unlocked', () => {
  for (const [name, content] of Object.entries(FIXTURES)) {
    const compiled = nativeCompiled(content)
    const notes = adds(compiled)
    assert.ok(notes.every((op) => op.style.locked === undefined), `${name}: no locked note`)
    assert.equal(notes[0].style.role, BACKDROP_ROLE, `${name}: the backdrop comes first`)
    for (const op of notes.slice(1)) {
      assert.match(op.style.groupId, /^ig-1-/, `${name} ${op.ids[0]}: grouped`)
      assert.equal(typeof op.style.part.section, 'string')
      assert.equal(typeof op.style.part.slot, 'string')
      assert.ok(op.style.role)
    }
  }
})

test('I1: process steps and timeline events are joined by real connectors that land in associations', () => {
  const { slate, compiled } = nativeSlate(BILL)
  const connects = compiled.operations.filter((op) => op.kind === 'connect_nodes')
  const steps = BILL.sections.find((s) => s.kind === 'process').data.steps.length
  const events = BILL.sections.find((s) => s.kind === 'timeline').data.events.length
  assert.equal(connects.length, steps - 1 + events - 1)
  assert.equal(slate.nodes.reduce((n, node) => n + (node.relationships?.associations?.length || 0), 0), connects.length)
})

test('I1: every fact-bearing note cites its fact; the slate gives them back with their notes (citesOf)', () => {
  const compiled = nativeCompiled(BILL)
  const shown = adds(compiled).filter((op) => op.text && BILL.facts.some((f) => op.text.includes(f.display)) && op.style.part.section !== 'footer')
  assert.ok(shown.length > 0)
  for (const op of shown) assert.ok(op.style.cite?.facts?.length, `${op.ids[0]} cites`)
  const { slate } = nativeSlate(BILL)
  const facts = citesOf(slate)
  for (const fact of BILL.facts) {
    const drawn = BILL.sections.some((s) => JSON.stringify(s.data).includes(`"fact":"${fact.id}"`))
    if (drawn) assert.ok(facts.some((f) => f.id === fact.id && f.noteIds.length), `${fact.id} is on a note`)
  }
  // the engine keeps cite on the note once it has the key (E1); today citesOf reads the provenance and the parts
  if (Object.hasOwn(NODE_KEYS, 'cite')) assert.ok(slate.nodes.some((n) => n.options.cite))
})

test('I1: inert v2 provenance, the theme background on a new slate, the credit linked, a deck framing each section group', () => {
  const { slate, compiled } = nativeSlate(BILL)
  const record = readRecord(slate)
  assert.equal(record.v, RECORD_VERSION)
  for (const key of ['content', 'contentHash', 'look']) assert.ok(Object.hasOwn(record.provenance, key), key)
  assert.ok(Object.keys(record.provenance).every((key) => ['content', 'contentHash', 'look', 'hero', 'builtAt', 'from', 'prompts'].includes(key)))
  assert.ok(slate.options.containerStyle, 'the theme background is the slate\'s')
  const credit = slate.nodes.find((n) => /--credit-0$/.test(n.options.id))
  assert.equal(credit.options.link?.data, 'https://app.slatebox.test/library/how-a-bill-becomes-law')
  const groups = new Set(adds(compiled).map((op) => op.style.groupId).filter(Boolean))
  assert.equal(compiled.deck.slides[0].id, 'page')
  for (const slide of compiled.deck.slides.slice(1)) assert.ok(groups.has(slide.groupId), slide.id)
})

test('I2: a library version content is { kind: slate, slate, deck, sources }', () => {
  const content = libraryContent(BILL)
  assert.equal(content.kind, 'slate')
  assert.ok(content.deck.framings.length >= 2)
  assert.ok(content.sources.some((s) => s.kind === 'url' && /^https:\/\//.test(s.url)))
})

// The canvas paints lines just over the run of notes at the back (slateboxjs/lines): a page or a card after it covers them.
test('the lines between steps and events are seen over their page and cards: alone, beside another infographic, beside a note, and laid out again', () => {
  const draw = (slate, operations) => plansOf(operations, 'm').reduce((now, plan) => applyPlanToJSON(now, plan, { requireMatches: false }).slate, slate)
  const covered = (slate) => {
    const { under, lines } = slateLineLayout(slate)
    const below = new Set(under)
    const ids = slate.nodes.map(({ options }) => options.id)
    assert.ok(lines.length > 0)
    return lines.flatMap(({ id }) => {
      const page = id.split('-').slice(0, 2).join('-')
      return ids.filter((note) => (note.startsWith(`${page}-frame`) || note === `${id.split('--')[0]}--card-0`) && !below.has(note))
    })
  }
  for (const layout of ['stack', 'bands', 'grid']) {
    const at = (x, prefix) => compile(BILL, { styleId: 'editorial', layout, frame: 'portrait', origin: { x, y: 0 }, seed: 1, prefix }).operations
    const blank = { options: { name: 'x' }, nodes: [] }
    const one = draw(blank, at(0, 'ig-1'))
    const two = draw(one, at(1280, 'ig-2'))
    const note = { options: { id: 'mine', text: 'n', xPos: -500, yPos: 0, width: 200, height: 100 }, relationships: { associations: [] } }
    const beside = draw({ options: { name: 'x' }, nodes: [note] }, at(0, 'ig-1'))
    assert.deepEqual([one, two, beside].map(covered), [[], [], []], layout)
    const steps = BILL.sections.find((s) => s.kind === 'process').id
    for (const sectionIds of [undefined, [steps]]) assert.deepEqual(covered(draw(two, relayout(two, { sectionIds }).operations)), [], `${layout}: laid out again, ${sectionIds ?? 'all of it'}`)
    // a page somebody took off is not looked for
    const bare = { ...two, nodes: two.nodes.filter(({ options }) => options.id !== 'ig-2-frame') }
    draw(bare, relayout(bare, { sectionIds: [steps] }).operations)
  }
})
