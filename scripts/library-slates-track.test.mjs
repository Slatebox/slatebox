// The Track library slates (web/app/imports/api/common/library-slates/track.mjs): an OKR health
// check with a Team board for its moves, and a release readiness tracker with a Triage board for its
// blockers. Each is drawn by the engine's own applier and seeded by the shared slate pack
// (server/library/slate-pack.mjs). The checks: the copy rules, a compact drawing (nothing far off,
// no note covering another unless it holds it), every icon on its own note and grouped with it, no
// line across a note, the numbers on the slate agreeing with its data, and the board under the
// notes, seeded once, under Track.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { OKR_OBJECTIVES, RELEASE_STAGES, TRACK_SLATES, okrDrawing, releaseDrawing } from '../web/app/imports/api/common/library-slates/track.mjs'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { librarySlateContent, seedLibrarySlates, SLATE_PACK_PREFIX } from '../web/app/server/library/slate-pack.mjs'
import { checkSize } from '../web/app/server/library/snapshot.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = require('slateboxjs/operations')
// The Triage board's capacity rule is checked by the rulebook: it loads before the model checks a board.
require('slateboxjs/workshops/behaviour')
const { validateWorkshop } = require('slateboxjs/workshops/model')

const contentOf = (entry) => librarySlateContent(entry, applyPlanToJSON)
const boxOf = (node) => ({ x: Number(node.options.xPos), y: Number(node.options.yPos), w: Number(node.options.width), h: Number(node.options.height) })
const holds = (outer, inner) => inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.w <= outer.x + outer.w + 1 && inner.y + inner.h <= outer.y + outer.h + 1
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const textOf = (slate, id) => slate.nodes.find((n) => n.options.id === id)?.options.text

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

test('the track slates are in the pack under Track, with the copy rules kept', () => {
  assert.equal(TRACK_SLATES.length, 2)
  for (const entry of TRACK_SLATES) {
    assert.ok(LIBRARY_SLATES.includes(entry), `${entry.slug} is in LIBRARY_SLATES`)
    assert.equal(entry.category, 'track')
    assert.match(entry.slug, /^[a-z0-9][a-z0-9-]{1,79}$/)
    assert.ok(entry.title.length <= 80 && entry.summary.length <= 160 && entry.description.length <= 2000)
    assert.ok(entry.synonyms.length <= 12)
    const { slate } = contentOf(entry)
    const words = [entry.title, entry.summary, entry.description, ...slate.nodes.map((n) => n.options.text || ''), ...slate.creative.model.workshop.cards.map((c) => c.label), slate.creative.model.workshop.title].join('\n')
    // Acronyms people write in capitals (OKR, KR, MB) are words, not placeholders.
    assert.doesNotMatch(words.replace(/\b(OKRs?|KR|MB)\b/g, ''), /\b[A-Z]{3,}\b/, `${entry.slug}: no all-caps placeholder words`)
    assert.doesNotMatch(words, /\bAI\b/, `${entry.slug}: "agent", not "AI"`)
    assert.doesNotMatch(words, /\b(organis|prioritis|summaris|colour|behaviour|favour|centre)/i, `${entry.slug}: US spelling`)
  }
})

test('each is drawn compact: no note covers another unless it holds it, every icon sits on its own note, in its group', () => {
  for (const entry of TRACK_SLATES) {
    const { slate } = contentOf(entry)
    const ids = slate.nodes.map((n) => n.options.id)
    assert.equal(new Set(ids).size, ids.length, `${entry.slug}: ids are unique`)
    const boxes = slate.nodes.map((n) => [n, boxOf(n)])
    const x0 = Math.min(...boxes.map(([, b]) => b.x))
    const y0 = Math.min(...boxes.map(([, b]) => b.y))
    const x1 = Math.max(...boxes.map(([, b]) => b.x + b.w))
    const y1 = Math.max(...boxes.map(([, b]) => b.y + b.h))
    assert.ok(x0 >= -20 && y0 >= -20, `${entry.slug}: starts at the origin`)
    assert.ok(x1 - x0 <= 2000 && y1 - y0 <= 1400, `${entry.slug}: compact (${x1 - x0} by ${y1 - y0})`)
    for (const [a, ab] of boxes) {
      for (const [b, bb] of boxes) {
        if (a === b || !overlap(ab, bb)) continue
        assert.ok(holds(ab, bb) || holds(bb, ab), `${entry.slug}: ${a.options.id} and ${b.options.id} overlap`)
      }
    }
    const icons = slate.nodes.filter((n) => n.options.id.endsWith('-icon'))
    assert.ok(icons.length >= 4, `${entry.slug}: icons on its parts`)
    for (const icon of icons) {
      const holder = slate.nodes.find((n) => n.options.id === icon.options.id.replace(/-icon$/, ''))
      assert.ok(holder, icon.options.id)
      assert.equal(icon.options.groupId, holder.options.id)
      assert.ok(holds(boxOf(holder), boxOf(icon)), `${icon.options.id} sits on its note`)
    }
  }
})

test('no line crosses a note other than its two ends (and what an end holds)', () => {
  for (const entry of TRACK_SLATES) {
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
    assert.ok(lines >= 6, `${entry.slug}: its parts are joined`)
  }
})

test('the OKR check: a bar as long as each key result is far along, and tiles that count its colors', () => {
  const { slate } = contentOf(TRACK_SLATES.find((e) => e.slug === 'okr-health-check'))
  const krs = OKR_OBJECTIVES.flatMap((o) => o.krs.map((kr, k) => ({ ...kr, id: `okr-${o.key}-kr${k + 1}` })))
  assert.equal(krs.length, 9)
  for (const kr of krs) {
    const track = boxOf(slate.nodes.find((n) => n.options.id === `${kr.id}-track`))
    const bar = boxOf(slate.nodes.find((n) => n.options.id === `${kr.id}-bar`))
    assert.ok(Math.abs(bar.w - Math.max(track.h, Math.round(track.w * kr.share))) <= 1, `${kr.id}: bar ${bar.w} of ${track.w}`)
    assert.match(textOf(slate, kr.id), new RegExp(`${Math.round(kr.share * 100)}% of the way`))
  }
  const count = (status) => String(krs.filter((kr) => kr.status === status).length)
  assert.equal(textOf(slate, 'okr-score-1-big'), count('on'))
  assert.equal(textOf(slate, 'okr-score-2-big'), count('risk'))
  assert.equal(textOf(slate, 'okr-score-3-big'), count('off'))
})

test('the release tracker: seven steps in order, a go / no-go gate, and tiles that agree with its checks and blockers', () => {
  const entry = TRACK_SLATES.find((e) => e.slug === 'release-readiness-tracker')
  const { slate } = contentOf(entry)
  assert.equal(RELEASE_STAGES.length, 7)
  const gate = slate.nodes.find((n) => n.options.id === 'rel-gate')
  assert.ok(gate, 'the go / no-go gate is drawn')
  // Each step points to the next.
  const links = slate.nodes.flatMap((n) => (n.relationships?.associations || []).map((a) => `${a.parentId}>${a.childId}`))
  for (let k = 1; k < RELEASE_STAGES.length; k += 1) {
    assert.ok(links.includes(`rel-${RELEASE_STAGES[k - 1].key}>rel-${RELEASE_STAGES[k].key}`), `step ${k} joins step ${k + 1}`)
  }
  const open = RELEASE_STAGES.flatMap((s) => s.checks).filter((c) => c.startsWith('○')).length
  assert.equal(textOf(slate, 'rel-score-2-big'), String(open))
  const today = slate.creative.model.workshop.cards.filter((c) => c.laneId === 'today').length
  assert.equal(textOf(slate, 'rel-score-3-big'), String(today))
  assert.ok(today <= 3, 'Today holds no more than its rule allows')
})

test('each carries its smart component under its notes: a Team board for the OKR moves, a Triage board for the blockers', () => {
  const expected = { 'okr-health-check': ['todo', 'doing', 'review', 'done'], 'release-readiness-tracker': ['new', 'today', 'waiting', 'done'] }
  for (const entry of TRACK_SLATES) {
    const { slate } = contentOf(entry)
    assert.equal(slate.nativeCanvasDrawing, true)
    assert.equal(slate.creative.revision, 0)
    assert.equal(slate.creative.model.kind, 'workshop')
    const workshop = validateWorkshop(slate.creative.model.workshop)
    assert.deepEqual(workshop.lanes.map((l) => l.id), expected[entry.slug])
    assert.ok(workshop.cards.length >= 5 && workshop.cards.every((c) => workshop.lanes.some((l) => l.id === c.laneId)))
    const origin = slate.options.workshopOrigin
    const above = slate.nodes.filter((n) => !n.options.id.includes('-score'))
    const bottom = Math.max(...above.map((n) => boxOf(n).y + boxOf(n).h))
    assert.ok(origin.y > bottom, `${entry.slug}: the board starts under the notes`)
    assert.equal(origin.x, 0)
    // The score tiles sit beside the board, clear of the room it keeps.
    for (const tile of slate.nodes.filter((n) => n.options.id.includes('-score'))) assert.ok(boxOf(tile).x >= 1220, `${tile.options.id} clear of the board`)
  }
  assert.deepEqual(okrDrawing().board, TRACK_SLATES[0].board())
  assert.deepEqual(releaseDrawing().board, TRACK_SLATES[1].board())
  const triage = contentOf(TRACK_SLATES[1]).slate.creative.model.workshop
  assert.ok(triage.behaviour.rules.some((r) => r.kind === 'capacity' && r.where === 'today' && r.max === 3))
})

test('seeded as published built-in slates under Track, once: a second start changes nothing', async () => {
  const items = libraryCollection()
  const versions = libraryCollection()
  const events = libraryCollection()
  let n = 0
  const deps = { items, versions, events, newId: () => `e${++n}`, apply: applyPlanToJSON, now: () => Date.parse('2026-12-02T12:00:00Z'), slates: TRACK_SLATES }
  const first = await seedLibrarySlates(deps)
  assert.deepEqual(first.created, TRACK_SLATES.map((e) => SLATE_PACK_PREFIX + e.slug))
  for (const entry of TRACK_SLATES) {
    const item = await items.findOne({ _id: SLATE_PACK_PREFIX + entry.slug })
    assert.equal(item.kind, 'slate')
    assert.equal(item.origin, 'builtin')
    assert.equal(item.status, 'published')
    assert.equal(item.category, 'track')
    const version = await versions.findOne({ itemId: item._id, n: 1 })
    assert.equal(version.meta.category, 'track')
    assert.ok(version.content.slate.creative, 'the board is stored with the slate')
    assert.ok(checkSize(version.content) > 0)
  }
  const again = await seedLibrarySlates(deps)
  assert.deepEqual(again.unchanged, first.created)
  assert.deepEqual([again.created, again.updated, again.unpublished], [[], [], []])
})
