// The Decide library slates (web/app/imports/api/common/library-slates/decide.mjs): a decision
// record with a weighted criteria table, and an RFC review whose comments sit on a must / should /
// could board. Each is drawn by the engine's own applier and seeded by the shared slate pack
// (server/library/slate-pack.mjs). The checks: the copy rules, a compact drawing (nothing far off,
// no note covering another unless it holds it), every icon on its own note and grouped with it,
// the table's totals worked out from its scores, and the board clear of the notes, seeded once,
// under Decide.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { DECIDE_SLATES, DR_CRITERIA, RFC_COMMENTS, decisionTotals } from '../web/app/imports/api/common/library-slates/decide.mjs'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { librarySlateContent, seedLibrarySlates, SLATE_PACK_PREFIX } from '../web/app/server/library/slate-pack.mjs'
import { checkSize } from '../web/app/server/library/snapshot.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = require('slateboxjs/operations')
require('slateboxjs/workshops/behaviour')
const { validateWorkshop, workshopReserve } = require('slateboxjs/workshops/model')

const contentOf = (entry) => librarySlateContent(entry, applyPlanToJSON)
const boxOf = (node) => ({ x: Number(node.options.xPos), y: Number(node.options.yPos), w: Number(node.options.width), h: Number(node.options.height) })
const holds = (outer, inner) => inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.w <= outer.x + outer.w + 1 && inner.y + inner.h <= outer.y + outer.h + 1
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
// Real acronyms the examples name; anything else in capitals reads as a placeholder.
const ACRONYMS = new Set(['RFC', 'API', 'ADR'])

test('the decide slates are in the pack under Decide, with the copy rules kept', () => {
  assert.equal(DECIDE_SLATES.length, 2)
  for (const entry of DECIDE_SLATES) {
    assert.ok(LIBRARY_SLATES.includes(entry), `${entry.slug} is in LIBRARY_SLATES`)
    assert.equal(entry.category, 'decide')
    assert.match(entry.slug, /^[a-z0-9][a-z0-9-]{1,79}$/)
    assert.ok(entry.title.length <= 80 && entry.summary.length <= 160 && entry.description.length <= 2000)
    assert.ok(entry.synonyms.length <= 12)
    const words = [entry.title, entry.summary, entry.description, ...contentOf(entry).slate.nodes.map((n) => n.options.text || '')].join('\n')
    const caps = (words.match(/\b[A-Z]{3,}\b/g) || []).filter((w) => !ACRONYMS.has(w))
    assert.deepEqual(caps, [], `${entry.slug}: no all-caps placeholder words`)
    assert.doesNotMatch(words, /\bAI\b/, `${entry.slug}: "agent", not "AI"`)
    assert.doesNotMatch(words, /\b(organis|prioritis|summaris|colour|behaviour|favour|analys(e|ing))/i, `${entry.slug}: US spelling`)
  }
})

test('each is drawn compact: no note covers another unless it holds it, every icon sits on its own note, in its group', () => {
  for (const entry of DECIDE_SLATES) {
    const { slate } = contentOf(entry)
    const ids = slate.nodes.map((n) => n.options.id)
    assert.equal(new Set(ids).size, ids.length, `${entry.slug}: ids are unique`)
    const boxes = slate.nodes.map((n) => [n, boxOf(n)])
    const x0 = Math.min(...boxes.map(([, b]) => b.x))
    const y0 = Math.min(...boxes.map(([, b]) => b.y))
    const x1 = Math.max(...boxes.map(([, b]) => b.x + b.w))
    const y1 = Math.max(...boxes.map(([, b]) => b.y + b.h))
    assert.ok(x0 >= 0 && y0 >= 0, `${entry.slug}: starts at the origin`)
    assert.ok(x1 - x0 <= 1900 && y1 - y0 <= 1250, `${entry.slug}: compact (${x1 - x0} by ${y1 - y0})`)
    for (const [a, ab] of boxes) {
      for (const [b, bb] of boxes) {
        if (a === b || !overlap(ab, bb)) continue
        assert.ok(holds(ab, bb) || holds(bb, ab), `${entry.slug}: ${a.options.id} and ${b.options.id} overlap`)
      }
    }
    const icons = slate.nodes.filter((n) => n.options.id.endsWith('-icon'))
    assert.ok(icons.length >= 5, `${entry.slug}: icons on its parts`)
    for (const icon of icons) {
      const holder = slate.nodes.find((n) => n.options.id === icon.options.id.replace(/-icon$/, ''))
      assert.ok(holder, icon.options.id)
      assert.ok(holds(boxOf(holder), boxOf(icon)), `${icon.options.id} sits on its note`)
      assert.ok(icon.options.groupId && (icon.options.groupId === holder.options.groupId), `${icon.options.id} moves with its note`)
    }
    const lines = slate.nodes.reduce((n, node) => n + (node.relationships?.associations?.length || 0), 0)
    assert.ok(lines >= 2, `${entry.slug}: its steps are joined`)
  }
})

test('the decision record adds up its own table: the totals on the slate are the weighted scores, the winner is the decision', () => {
  const { totals, max, best } = decisionTotals()
  assert.equal(max, DR_CRITERIA.reduce((n, c) => n + c.weight * 5, 0))
  const { slate } = contentOf(DECIDE_SLATES.find((e) => e.slug === 'decision-record'))
  const text = (id) => slate.nodes.find((n) => n.options.id === id)?.options.text
  for (const [key, total] of Object.entries(totals)) assert.equal(text(`dr-t-total-${key}`), `${total} of ${max}`)
  assert.ok(Object.values(totals).every((t) => t <= totals[best]))
  assert.match(text('dr-decision'), new RegExp(`Option ${best.toUpperCase()}:.*\\(${totals[best]} of ${max}\\)`, 's'))
  assert.equal(slate.creative, undefined)
})

test('the RFC review carries a must / should / could board (its rulebook kept), under its path and clear of its notes', () => {
  const entry = DECIDE_SLATES.find((e) => e.slug === 'rfc-review')
  const { slate } = contentOf(entry)
  assert.equal(slate.nativeCanvasDrawing, true)
  assert.equal(slate.creative.revision, 0)
  const workshop = validateWorkshop(slate.creative.model.workshop)
  assert.deepEqual(workshop.lanes.map((l) => l.id), ['must', 'should', 'could', 'wont'])
  assert.equal(workshop.cards.length, RFC_COMMENTS.length)
  assert.ok(workshop.behaviour.rules.length >= 1, 'the preset rulebook comes along')
  const origin = slate.options.workshopOrigin
  const room = workshopReserve(workshop, {})
  const board = { x: origin.x, y: origin.y, w: room.width, h: room.height }
  for (const n of slate.nodes) assert.ok(!overlap(board, boxOf(n)), `${n.options.id} is clear of the board`)
  // The board's cards take after the slate's first note with words: a sticky note, not the dark title.
  const first = slate.nodes.find((n) => String(n.options.text || '').trim())
  assert.equal(first.options.id, 'rfc-questions')
})

test('seeded as published built-in slates under Decide, once: a second start changes nothing', async () => {
  const items = libraryCollection()
  const versions = libraryCollection()
  const events = libraryCollection()
  let n = 0
  const deps = { items, versions, events, newId: () => `e${++n}`, apply: applyPlanToJSON, now: () => Date.parse('2026-12-02T12:00:00Z'), slates: DECIDE_SLATES }
  const first = await seedLibrarySlates(deps)
  assert.deepEqual(first.created, DECIDE_SLATES.map((e) => SLATE_PACK_PREFIX + e.slug))
  for (const entry of DECIDE_SLATES) {
    const item = await items.findOne({ _id: SLATE_PACK_PREFIX + entry.slug })
    assert.equal(item.kind, 'slate')
    assert.equal(item.origin, 'builtin')
    assert.equal(item.status, 'published')
    assert.equal(item.category, 'decide')
    const version = await versions.findOne({ itemId: item._id, n: 1 })
    assert.equal(version.meta.category, 'decide')
    assert.ok(checkSize(version.content) > 0)
  }
  const again = await seedLibrarySlates(deps)
  assert.deepEqual(again.unchanged, first.created)
  assert.deepEqual([again.created, again.updated, again.unpublished], [[], [], []])
})
