// The Meetings library slates (web/app/imports/api/common/library-slates/meetings.mjs): a weekly
// team sync with a Team board for its action items, and a 1:1 check-in. Each is drawn by the
// engine's own applier and seeded by the shared slate pack (server/library/slate-pack.mjs). The
// checks: the copy rules, a compact drawing (nothing far off, no note covering another unless it
// holds it), every icon on its own note and grouped with it, no line across a note, and the board
// beside the notes, seeded once, under Meetings.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { MEETINGS_SLATES, SYNC_BOARD_ROOM, fitLines, oneOnOneDrawing, weeklySyncDrawing } from '../web/app/imports/api/common/library-slates/meetings.mjs'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { librarySlateContent, seedLibrarySlates, SLATE_PACK_PREFIX } from '../web/app/server/library/slate-pack.mjs'
import { checkSize } from '../web/app/server/library/snapshot.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = require('slateboxjs/operations')
const { validateWorkshop } = require('slateboxjs/workshops/model')

const contentOf = (entry) => librarySlateContent(entry, applyPlanToJSON)
const boxOf = (node) => ({ x: Number(node.options.xPos), y: Number(node.options.yPos), w: Number(node.options.width), h: Number(node.options.height) })
const holds = (outer, inner) => inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.w <= outer.x + outer.w + 1 && inner.y + inner.h <= outer.y + outer.h + 1
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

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

test('the meetings slates are in the pack under Meetings, with the copy rules kept', () => {
  assert.equal(MEETINGS_SLATES.length, 2)
  for (const entry of MEETINGS_SLATES) {
    assert.ok(LIBRARY_SLATES.includes(entry), `${entry.slug} is in LIBRARY_SLATES`)
    assert.equal(entry.category, 'meetings')
    assert.match(entry.slug, /^[a-z0-9][a-z0-9-]{1,79}$/)
    assert.ok(entry.title.length <= 80 && entry.summary.length <= 160 && entry.description.length <= 2000)
    assert.ok(entry.synonyms.length <= 12)
    const words = [entry.title, entry.summary, entry.description, ...contentOf(entry).slate.nodes.map((n) => n.options.text || '')].join('\n')
    assert.doesNotMatch(words, /\b[A-Z]{3,}\b/, `${entry.slug}: no all-caps placeholder words`)
    assert.doesNotMatch(words, /\bAI\b/, `${entry.slug}: "agent", not "AI"`)
    assert.doesNotMatch(words, /\b(organis|prioritis|summaris|colour|behaviour|favour)/i, `${entry.slug}: US spelling`)
  }
})

test('each is drawn compact: no note covers another unless it holds it, every icon sits on its own note, in its group', () => {
  for (const entry of MEETINGS_SLATES) {
    const { slate } = contentOf(entry)
    const ids = slate.nodes.map((n) => n.options.id)
    assert.equal(new Set(ids).size, ids.length, `${entry.slug}: ids are unique`)
    const boxes = slate.nodes.map((n) => [n, boxOf(n)])
    const x0 = Math.min(...boxes.map(([, b]) => b.x))
    const y0 = Math.min(...boxes.map(([, b]) => b.y))
    const x1 = Math.max(...boxes.map(([, b]) => b.x + b.w))
    const y1 = Math.max(...boxes.map(([, b]) => b.y + b.h))
    assert.ok(x0 >= 0 && y0 >= 0, `${entry.slug}: starts at the origin`)
    assert.ok(x1 - x0 <= 1800 && y1 - y0 <= 1200, `${entry.slug}: compact (${x1 - x0} by ${y1 - y0})`)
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
      assert.equal(icon.options.groupId, holder.options.id)
      assert.ok(holds(boxOf(holder), boxOf(icon)), `${icon.options.id} sits on its note`)
    }
  }
})

test('no line crosses a note other than its two ends (and what an end holds)', () => {
  for (const entry of MEETINGS_SLATES) {
    const { slate } = contentOf(entry)
    const byId = new Map(slate.nodes.map((n) => [n.options.id, n]))
    const mid = (n) => { const b = boxOf(n); return [b.x + b.w / 2, b.y + b.h / 2] }
    let lines = 0
    for (const node of slate.nodes) for (const link of node.relationships?.associations || []) {
      lines += 1
      const from = byId.get(link.parentId)
      const to = byId.get(link.childId)
      assert.ok(from && to, link.id)
      for (const other of slate.nodes) {
        if (other === from || other === to) continue
        const ob = boxOf(other)
        if (holds(boxOf(from), ob) || holds(boxOf(to), ob)) continue
        assert.ok(!segmentHitsBox(mid(from), mid(to), ob), `${entry.slug}: ${link.id} crosses ${other.options.id}`)
      }
    }
    assert.ok(lines >= 2, `${entry.slug}: its steps are joined`)
  }
})

test('the weekly sync carries a Team board for its action items, under the agenda and clear of every note', () => {
  const entry = MEETINGS_SLATES.find((e) => e.slug === 'weekly-team-sync')
  const { slate } = contentOf(entry)
  assert.equal(slate.nativeCanvasDrawing, true)
  assert.equal(slate.creative.revision, 0)
  assert.equal(slate.creative.model.kind, 'workshop')
  const workshop = validateWorkshop(slate.creative.model.workshop)
  assert.deepEqual(workshop.lanes.map((l) => l.id), ['todo', 'doing', 'done'])
  assert.ok(workshop.cards.length >= 3 && workshop.cards.every((c) => workshop.lanes.some((l) => l.id === c.laneId)))
  const origin = slate.options.workshopOrigin
  // Every note is above the board or beside it, clear of the room a board keeps (up to five lanes wide).
  for (const node of slate.nodes) {
    const b = boxOf(node)
    assert.ok(b.y + b.h < origin.y || b.x >= SYNC_BOARD_ROOM, `${node.options.id} is clear of the board`)
  }
  assert.ok(slate.nodes.some((n) => boxOf(n).x >= SYNC_BOARD_ROOM), 'how to run it sits beside the board')
  assert.equal(origin.x, 0)
  // The board's cards look like the agenda's sticky notes: that note is the slate's first with words.
  assert.equal(slate.nodes.find((n) => String(n.options.text || '').trim()).options.id, 'sync-checkin-note-1')
  // The 1:1 holds no board.
  const one = contentOf(MEETINGS_SLATES.find((e) => e.slug === 'one-on-one-check-in')).slate
  assert.equal(one.creative, undefined)
  assert.deepEqual(weeklySyncDrawing().board, entry.board())
  assert.ok(oneOnOneDrawing().plans.length >= 1)
})

test('fitLines breaks words into lines that fit the note, never cutting a word', () => {
  const text = fitLines('the new terms are still with legal; we need an answer by friday to keep the launch date', 252, 15)
  assert.equal(text.replace(/\n/g, ' '), 'the new terms are still with legal; we need an answer by friday to keep the launch date')
  for (const line of text.split('\n')) assert.ok(line.length <= Math.floor((252 - 32) / (15 * 0.56)), line)
})

test('seeded as published built-in slates under Meetings, once: a second start changes nothing', async () => {
  const items = libraryCollection()
  const versions = libraryCollection()
  const events = libraryCollection()
  let n = 0
  const deps = { items, versions, events, newId: () => `e${++n}`, apply: applyPlanToJSON, now: () => Date.parse('2026-12-02T12:00:00Z'), slates: MEETINGS_SLATES }
  const first = await seedLibrarySlates(deps)
  assert.deepEqual(first.created, MEETINGS_SLATES.map((e) => SLATE_PACK_PREFIX + e.slug))
  for (const entry of MEETINGS_SLATES) {
    const item = await items.findOne({ _id: SLATE_PACK_PREFIX + entry.slug })
    assert.equal(item.kind, 'slate')
    assert.equal(item.origin, 'builtin')
    assert.equal(item.status, 'published')
    assert.equal(item.category, 'meetings')
    const version = await versions.findOne({ itemId: item._id, n: 1 })
    assert.equal(version.meta.category, 'meetings')
    assert.ok(checkSize(version.content) > 0)
  }
  const again = await seedLibrarySlates(deps)
  assert.deepEqual(again.unchanged, first.created)
  assert.deepEqual([again.created, again.updated, again.unpublished], [[], [], []])
})
