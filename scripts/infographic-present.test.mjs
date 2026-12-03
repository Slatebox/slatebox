// Present for infographics (A6): cover, a flight per section with a build per mark, a big number
// per KPI, compare and trace, the finale, and speaker notes with every number's source.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { BASE_SUPPORT, FULL_SUPPORT, compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { composeInfographicDeck, factLine } from '../web/app/imports/ui/components/presentations/presentationInfographic.mjs'
import { BILL, COMPARE, REMOTE_WORK } from './infographic-compile-fixtures.mjs'
import { themeById } from '../web/app/imports/api/common/infographics/themes.mjs'

// The slate as saved: its notes, and its record (stored by the engine once it has the key).
function slateOf(content, extra = {}) {
  const c = compile(content, { styleId: 'editorial', layout: 'grid', frame: 'portrait', engine: BASE_SUPPORT, ...extra })
  const slate = c.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, { options: { name: 'x' }, nodes: [] })
  slate.options.infographic = c.record
  return { slate, compiled: c }
}

test('no infographic, no deck', () => {
  assert.equal(composeInfographicDeck(null, { options: {}, nodes: [] }), null)
})

test('the deck opens on the whole page and closes on it, in the theme\'s present style', () => {
  const { slate, compiled } = slateOf(REMOTE_WORK)
  const deck = composeInfographicDeck(null, slate)
  assert.equal(deck.version, 5)
  // The Editorial style names the Present style it plays in (AppB's themes.mjs: presentStyle).
  assert.equal(deck.style.id, themeById('editorial').presentStyle)
  const [cover] = deck.steps
  const finale = deck.steps.at(-1)
  assert.equal(cover.layout, 'cover')
  assert.equal(finale.layout, 'finale')
  for (const step of [cover, finale]) {
    assert.deepEqual(step.box, { x: 0, y: 0, width: 1080, height: 1350 })
    assert.equal(step.lit, 'all')
  }
  assert.equal(cover.narrative, REMOTE_WORK.keyMessage)
  assert.equal(composeInfographicDeck(compiled.record, slate, { style: 'stage' }).style.id, 'stage')
})

test('each section is a flight with its marks built in order; KPIs are big numbers; callouts come in on the hero', () => {
  const { slate, compiled } = slateOf(REMOTE_WORK)
  const deck = composeInfographicDeck(null, slate)
  const g = (id) => compiled.record.sections[id].groupId
  assert.deepEqual(deck.steps.map((s) => s.layout), ['cover', 'hero', 'group', 'bigNumber', 'group', 'group', 'finale'])
  const hero = deck.steps[1]
  assert.deepEqual(hero.own, ['c1', 'c2', 'c3'].flatMap((id) => slate.nodes.map((n) => n.options.id).filter((n) => n.startsWith(`${g(id)}--`))))
  const bars = deck.steps.find((s) => s.kicker === 'Meetings')
  assert.deepEqual(bars.own, [`${g('meetings')}--bar-0`, `${g('meetings')}--bar-1`])
  assert.equal(bars.reveal, 'stagger')
  const ring = deck.steps.find((s) => s.kicker === 'Work model')
  assert.deepEqual(ring.own, [`${g('model')}--arc-0`])
  const kpi = deck.steps.find((s) => s.layout === 'bigNumber')
  assert.equal(kpi.narrative, '2.4 office days a week')
  assert.deepEqual(kpi.own, [`${g('office')}--value-0`])
  // Every step frames a box on the page.
  for (const step of deck.steps) assert.ok(step.box.width > 0 && step.box.x >= 0 && step.box.y + step.box.height <= 1350 + 0.5)
})

test('process and timeline trace their steps in order; comparison compares; a funnel traces its bands', () => {
  const bill = slateOf(BILL)
  const deck = composeInfographicDeck(null, bill.slate)
  const g = (id) => bill.compiled.record.sections[id].groupId
  assert.deepEqual(deck.steps.map((s) => s.layout), ['cover', 'trace', 'trace', 'bigNumber', 'bigNumber', 'finale'])
  const steps = deck.steps[1].own
  assert.equal(steps[0], `${g('steps')}--badge-0`)
  assert.ok(steps.indexOf(`${g('steps')}--badge-1`) > steps.indexOf(`${g('steps')}--label-0`))
  const compare = slateOf(COMPARE)
  const layouts = composeInfographicDeck(null, compare.slate).steps.map((s) => s.layout)
  assert.deepEqual(layouts, ['cover', 'compare', 'trace', 'group', 'finale'])
})

test('speaker notes say every number with its source, flag an unsourced one, and list the sources at the end', () => {
  const { slate } = slateOf(COMPARE)
  const deck = composeInfographicDeck(null, slate)
  const funnel = deck.steps.find((s) => s.kicker === 'From invite to shared slate')
  assert.match(funnel.speakerNotes, /1,200: People who opened the invite\. Source: Workshop sign-ups slate, demo\./)
  assert.match(funnel.speakerNotes, /210: People who shared a slate after\. No source yet: needs your OK before you present it\./)
  assert.match(deck.steps.at(-1).speakerNotes, /^Sources\. /)
  assert.match(factLine(COMPARE.facts.find((f) => f.id === 'f-share')), /Worked out: share of f-mid in f-top\./)
  assert.ok(deck.speakerNotes.length >= 3)
  assert.ok(deck.speakerNotes.every((n) => typeof n.text === 'string' && Number.isInteger(n.at)))
})

test('notes bound by their stored part play the same deck as notes bound by id', () => {
  const full = compile(REMOTE_WORK, { styleId: 'editorial', layout: 'grid', frame: 'portrait', engine: FULL_SUPPORT })
  // The engine stores parts as options.sbPart; here the notes carry them with other ids.
  const slate = { options: { infographic: full.record }, nodes: full.operations.filter((op) => op.kind === 'add_nodes').map((op, i) => ({ options: { id: `n${i}`, xPos: op.x, yPos: op.y, width: op.width, height: op.height, sbPart: op.style.part } })) }
  const deck = composeInfographicDeck(null, slate)
  assert.deepEqual(deck.steps.map((s) => s.layout), ['cover', 'hero', 'group', 'bigNumber', 'group', 'group', 'finale'])
})
