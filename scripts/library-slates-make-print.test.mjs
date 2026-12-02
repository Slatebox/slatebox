// The "Make & print" library slates (web/app/imports/api/common/library-slates/make-print.mjs): a
// one-page event poster and a printable workshop handout. Each is one Letter page at true size
// (720 × 960 canvas units: 7.5 × 10 in at 96 to the inch, the page inside Export › PDF's margin), drawn
// by the engine's own applier. The checks: the copy rules, everything on the page, a note covering
// another only when it holds it, every icon grouped with the card it marks, no line across a note,
// and the seeder publishing both under Make & print, once.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { codeStandIn, eventPosterPlans, MAKE_PRINT_SLATES, PAGE, workshopHandoutPlans } from '../web/app/imports/api/common/library-slates/make-print.mjs'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { librarySlateContent, seedLibrarySlates, SLATE_PACK_PREFIX } from '../web/app/server/library/slate-pack.mjs'
import { checkSize } from '../web/app/server/library/snapshot.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = require('slateboxjs/operations')
const { prepareShape } = require('slateboxjs/shapes')

const contentOf = (entry) => librarySlateContent(entry, applyPlanToJSON)
const boxOf = (node) => ({ x: Number(node.options.xPos), y: Number(node.options.yPos), w: Number(node.options.width), h: Number(node.options.height) })
const holds = (outer, inner) => inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.w <= outer.x + outer.w + 1 && inner.y + inner.h <= outer.y + outer.h + 1
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const isIcon = (node) => node.options.shape === 'custom'

function segmentHitsBox([x1, y1], [x2, y2], b) {
  let t0 = 0
  let t1 = 1
  const dx = x2 - x1
  const dy = y2 - y1
  for (const [p, q] of [[-dx, x1 - b.x], [dx, b.x + b.w - x1], [-dy, y1 - b.y], [dy, b.y + b.h - y1]]) {
    if (p === 0) { if (q <= 0) return false; continue }
    const t = q / p
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t } else { if (t < t0) return false; if (t < t1) t1 = t }
  }
  return t1 - t0 > 1e-9
}

test('both slates are in the pack under Make & print, with the copy rules kept', () => {
  assert.deepEqual(MAKE_PRINT_SLATES.map((e) => e.slug), ['event-poster-one-page', 'workshop-handout-printable'])
  for (const entry of MAKE_PRINT_SLATES) {
    assert.ok(LIBRARY_SLATES.includes(entry), `${entry.slug} is listed`)
    assert.equal(entry.category, 'make')
    const words = [entry.title, entry.summary, entry.description, ...entry.synonyms, ...contentOf(entry).slate.nodes.map((n) => n.options.text || '')].join('\n')
    assert.doesNotMatch(words, /\bAI\b/, 'agent, not AI')
    assert.doesNotMatch(words.replace(/\bPDF\b/g, ''), /\b[A-Z]{3,}\b/, 'no all-caps placeholder words')
    assert.doesNotMatch(words, /colour|organis|centre|favourite|programme\b/i, 'US spelling')
  }
})

test('each slate is one Letter page: every note on it, the page first and locked', () => {
  for (const entry of MAKE_PRINT_SLATES) {
    const { slate } = contentOf(entry)
    const [pageNote, ...rest] = slate.nodes
    assert.deepEqual(boxOf(pageNote), { x: 0, y: 0, w: PAGE.width, h: PAGE.height }, entry.slug)
    assert.equal(pageNote.options.isLocked, true)
    for (const node of rest) assert.ok(holds(boxOf(pageNote), boxOf(node)), `${entry.slug}: ${node.options.id} is on the page`)
    // Printed at 96 to the inch it fills 7.5 × 10 in: Letter less its half-inch margins.
    assert.deepEqual([PAGE.width / 96, PAGE.height / 96], [7.5, 10])
  }
})

test('a note covers another only when it holds it, and every icon sits on the card it is grouped with', () => {
  for (const entry of MAKE_PRINT_SLATES) {
    const { slate } = contentOf(entry)
    const byId = new Map(slate.nodes.map((n) => [n.options.id, n]))
    const notes = slate.nodes.slice(1)
    for (const [k, a] of notes.entries()) {
      for (const b of notes.slice(k + 1)) {
        const [A, B] = [boxOf(a), boxOf(b)]
        if (!overlap(A, B)) continue
        assert.ok(holds(A, B) || holds(B, A), `${entry.slug}: ${a.options.id} and ${b.options.id} overlap without one holding the other`)
      }
    }
    // A group named after a note is that card and what sits on it; any other group (a heading and its
    // icon) has more than one member, side by side.
    const members = new Map()
    for (const node of slate.nodes) {
      const group = node.options.groupId
      if (!group) continue
      members.set(group, [...(members.get(group) || []), node])
      if (group === node.options.id || !byId.has(group)) continue
      assert.ok(holds(boxOf(byId.get(group)), boxOf(node)), `${entry.slug}: ${node.options.id} sits on ${group}`)
    }
    for (const [group, list] of members) {
      if (byId.has(group)) continue
      assert.ok(list.length >= 2, `${entry.slug}: group ${group} has one note`)
      const [a, b] = list.map(boxOf)
      assert.ok(Math.abs(a.y + a.h / 2 - (b.y + b.h / 2)) < 4 && Math.abs(a.x - b.x) < 80, `${entry.slug}: group ${group} sits together`)
    }
    const icons = slate.nodes.filter(isIcon)
    assert.ok(icons.length >= 4, `${entry.slug} has icons`)
    for (const icon of icons) assert.ok(icon.options.groupId, `${icon.options.id} is grouped`)
  }
})

test('the handout\'s time line joins each slot to the next, and no line crosses a note', () => {
  const { slate } = contentOf(MAKE_PRINT_SLATES[1])
  const byId = new Map(slate.nodes.map((n) => [n.options.id, n]))
  const lines = slate.nodes.flatMap((n) => n.relationships?.associations || [])
  assert.deepEqual(lines.map((l) => `${l.parentId}>${l.childId}`), ['wh_t1>wh_t2', 'wh_t2>wh_t3', 'wh_t3>wh_t4', 'wh_t4>wh_t5', 'wh_t5>wh_t6'])
  const middle = (id) => { const b = boxOf(byId.get(id)); return [b.x + b.w / 2, b.y + b.h / 2] }
  for (const line of lines) {
    for (const node of slate.nodes.slice(1)) {
      if (node.options.id === line.parentId || node.options.id === line.childId) continue
      assert.ok(!segmentHitsBox(middle(line.parentId), middle(line.childId), boxOf(node)), `${line.parentId}>${line.childId} crosses ${node.options.id}`)
    }
  }
})

test('the sign-up code stand-in is one outline the engine takes (at most 24 parts)', () => {
  const shape = codeStandIn()
  assert.ok((shape.d.match(/M/g) || []).length <= 24)
  assert.equal(prepareShape(shape).ok, true)
  assert.match(MAKE_PRINT_SLATES[0].description, /stand-in/)
})

test('the plans are the same every time, so a restart adds no version', () => {
  assert.deepEqual(eventPosterPlans(), eventPosterPlans())
  assert.deepEqual(workshopHandoutPlans(), workshopHandoutPlans())
})

test('the seeder publishes both under Make & print, once, within the size cap', async () => {
  let n = 0
  const deps = { items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), newId: () => `e${(n += 1)}`, apply: applyPlanToJSON, now: () => 1000 }
  const first = await seedLibrarySlates({ ...deps, slates: MAKE_PRINT_SLATES })
  assert.deepEqual(first.created, MAKE_PRINT_SLATES.map((e) => SLATE_PACK_PREFIX + e.slug))
  for (const item of deps.items.docs) assert.deepEqual([item.kind, item.category, item.status, item.origin], ['slate', 'make', 'published', 'builtin'])
  for (const version of deps.versions.docs) assert.ok(checkSize(version.content) < 200_000)
  const again = await seedLibrarySlates({ ...deps, slates: MAKE_PRINT_SLATES })
  assert.deepEqual([again.created.length, again.updated.length, again.unchanged.length], [0, 0, 2])
})
