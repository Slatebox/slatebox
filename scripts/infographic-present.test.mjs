// Present for infographic slates (native slates, docs/infographics-contract.md §12): an infographic is an ordinary
// slate, so Present plays what is on it: the cover (the whole page), one camera flight per section group as the groups
// are now, top to bottom and left to right, and the finale with every source. Speaker notes say every number with its
// source (the notes' cite, else the facts the provenance says the note shows). A deck saved with the slate plays as is.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { BASE_SUPPORT, FULL_SUPPORT, compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { composeInfographicDeck, factLine, sectionGroups } from '../web/app/imports/ui/components/presentations/presentationInfographic.mjs'
import { BILL, COMPARE, REMOTE_WORK } from './infographic-compile-fixtures.mjs'
import { themeById } from '../web/app/imports/api/common/infographics/themes.mjs'
import { provenanceRecord } from '../web/app/imports/api/common/infographics/model.mjs'

// What a slate made from the compile keeps: v2 provenance (the compile's own once it emits it; else made from its record).
const provenanceOf = (record) => (record?.provenance ? record : provenanceRecord({ content: record.content, look: { styleId: record.styleId, layout: record.layout, frame: record.frame?.preset } }))

// The slate as saved: its notes and its record or provenance (stored by the engine once it has the key).
function slateOf(content, extra = {}) {
  const c = compile(content, { styleId: 'editorial', layout: 'grid', frame: 'portrait', engine: BASE_SUPPORT, ...extra })
  const slate = c.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, { options: { name: 'x' }, nodes: [] })
  slate.options.infographic = provenanceOf(c.record)
  return { slate, compiled: c }
}
const groupOfSection = (slate, sectionId) => slate.nodes.find((n) => n.options.sbPart?.section === sectionId || String(n.options.groupId || '').endsWith(`-${sectionId}`))?.options.groupId
const played = (content) => (content.sections || []).filter((s) => !['title', 'footer', 'legend'].includes(s.kind))

test('no section groups, no deck', () => {
  assert.equal(composeInfographicDeck(null, { options: {}, nodes: [] }), null)
  assert.equal(composeInfographicDeck(null, { options: { name: 'plain' }, nodes: [{ options: { id: 'a', xPos: 0, yPos: 0, width: 10, height: 10, text: 'hi' } }] }), null)
})

test('the deck opens on the whole page and closes on it, in the theme\'s present style', () => {
  const { slate } = slateOf(REMOTE_WORK)
  const deck = composeInfographicDeck(null, slate)
  assert.equal(deck.version, 5)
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
  assert.equal(composeInfographicDeck(null, slate, { style: 'stage' }).style.id, 'stage')
})

test('one flight per section group, in reading order, each framing that group\'s notes and nothing else', () => {
  for (const content of [REMOTE_WORK, BILL, COMPARE]) {
    const { slate } = slateOf(content)
    const deck = composeInfographicDeck(null, slate)
    const flights = deck.steps.slice(1, -1)
    assert.ok(flights.every((s) => s.layout === 'group'))
    // every played section is in a flight (a hero and its callouts may share one group on the page)
    const lit = new Set(flights.flatMap((s) => s.nodeIds))
    for (const section of played(content)) {
      const groupId = groupOfSection(slate, section.id)
      if (!groupId) continue
      assert.ok(slate.nodes.filter((n) => n.options.groupId === groupId).every((n) => lit.has(String(n.options.id))), `${content.title}: ${section.id}`)
    }
    // top to bottom, then left to right
    for (let i = 1; i < flights.length; i++) {
      const [a, b] = [flights[i - 1].box, flights[i].box]
      assert.ok(a.y < b.y || (a.y === b.y && a.x <= b.x), `${content.title}: flight ${i} in reading order`)
    }
    for (const step of deck.steps) assert.ok(step.box.width > 0 && step.box.x >= 0 && step.box.y + step.box.height <= 1350 + 0.5)
  }
})

test('a group moved, or a note added to it, plays where it is now (nothing is read from the record)', () => {
  const { slate } = slateOf(REMOTE_WORK)
  const before = composeInfographicDeck(null, slate)
  const { groups } = sectionGroups(slate)
  const first = groups.find((g) => !['title', 'footer'].includes(g.section))
  const moved = new Set(first.ids)
  for (const n of slate.nodes) if (moved.has(String(n.options.id))) n.options.yPos += 5000
  slate.nodes.push({ options: { id: 'mine', xPos: first.box.x, yPos: first.box.y + 5000, width: 120, height: 40, text: 'my note', groupId: slate.nodes.find((n) => moved.has(String(n.options.id))).options.groupId } })
  const after = composeInfographicDeck(null, slate)
  const last = after.steps.at(-2)
  assert.ok(last.nodeIds.includes('mine'), 'the moved group plays last, with the added note')
  assert.ok(last.box.y >= first.box.y + 5000)
  assert.equal(after.steps.length, before.steps.length)
  // a record that disagrees changes nothing: the slate is the infographic
  slate.options.infographic = { v: 2, provenance: { contentHash: 'x', look: { styleId: 'editorial' }, content: { ...REMOTE_WORK, sections: [] } } }
  assert.deepEqual(composeInfographicDeck(null, slate).steps.slice(1, -1).map((s) => s.nodeIds), after.steps.slice(1, -1).map((s) => s.nodeIds))
})

test('speaker notes say every number with its source, flag an unsourced one, and list the sources at the end', () => {
  // the engine stores each note's part (FULL_SUPPORT): the facts a note shows are found by it until the note carries cite
  const { slate } = slateOf(COMPARE, { engine: FULL_SUPPORT })
  const deck = composeInfographicDeck(null, slate)
  const said = deck.steps.slice(1, -1).map((s) => s.speakerNotes).join(' ')
  // a slate source is named by its title, never its shareId (model.mjs citeSource: the author's own, often private, slate)
  assert.match(said, /1,200: People who opened the invite\. Source: Workshop sign-ups slate\./)
  assert.doesNotMatch(said, /demo/)
  assert.match(said, /210: People who shared a slate after\. No source yet: needs your OK before you present it\./)
  assert.match(deck.steps.at(-1).speakerNotes, /^Sources\. /)
  assert.match(factLine(COMPARE.facts.find((f) => f.id === 'f-share')), /Worked out: share of f-mid in f-top\./)
  assert.match(factLine({ display: '42%', text: 'x', status: 'changed', source: { kind: 'url', ref: 'https://a.example' } }), /Changed since its source was given/)
  assert.ok(deck.speakerNotes.length >= 3)
  assert.ok(deck.speakerNotes.every((n) => typeof n.text === 'string' && Number.isInteger(n.at)))
})

test('notes carrying their part with other ids play the same groups; a saved deck plays as it is', () => {
  const full = compile(REMOTE_WORK, { styleId: 'editorial', layout: 'grid', frame: 'portrait', engine: FULL_SUPPORT })
  const slate = { options: { infographic: provenanceOf(full.record) }, nodes: full.operations.filter((op) => op.kind === 'add_nodes').map((op, i) => ({ options: { id: `n${i}`, xPos: op.x, yPos: op.y, width: op.width, height: op.height, sbPart: op.style.part, ...(op.style.groupId && { groupId: op.style.groupId }) } })) }
  const deck = composeInfographicDeck(null, slate)
  assert.equal(deck.steps[0].layout, 'cover')
  assert.ok(deck.steps.length >= 3)
  const saved = { version: 5, style: { id: 'stage' }, steps: [{ layout: 'cover', box: { x: 0, y: 0, width: 10, height: 10 } }] }
  assert.equal(composeInfographicDeck(null, slate, { deck: saved }), saved)
})
