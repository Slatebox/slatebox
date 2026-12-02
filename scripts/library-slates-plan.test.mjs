// The Plan library slates (web/app/imports/api/common/library-slates/plan.mjs): a quarterly roadmap
// and a project kickoff one-pager. Each is drawn by the engine's own applier and seeded by the shared
// slate pack (server/library/slate-pack.mjs). The checks: the copy rules, a compact drawing (nothing
// far off, no note covering another unless it holds it, save the arrows of a chain that tuck into
// each other), every icon on its own note and grouped with it, each piece of roadmap work inside its
// theme's lane and across the weeks it says, dependency lines that cross no other card, and the seed
// under Plan, once.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { KICKOFF_MILESTONES, KICKOFF_TEAM, PLAN_SLATES, ROADMAP_THEMES, ROADMAP_WAITS } from '../web/app/imports/api/common/library-slates/plan.mjs'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { librarySlateContent, seedLibrarySlates, SLATE_PACK_PREFIX } from '../web/app/server/library/slate-pack.mjs'
import { checkSize } from '../web/app/server/library/snapshot.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')

const contentOf = (entry) => librarySlateContent(entry, applyPlanToJSON)
const bySlug = (slug) => PLAN_SLATES.find((e) => e.slug === slug)
const boxOf = (node) => ({ x: Number(node.options.xPos), y: Number(node.options.yPos), w: Number(node.options.width), h: Number(node.options.height) })
const holds = (outer, inner) => inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.w <= outer.x + outer.w + 1 && inner.y + inner.h <= outer.y + outer.h + 1
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const node = (slate, id) => slate.nodes.find((n) => n.options.id === id)
// The arrows of a chain (months, milestones) tuck their points into the next arrow.
const chained = (a, b) => a.options.shape === 'rarrow' && b.options.shape === 'rarrow'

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

test('the plan slates are in the pack under Plan, with the copy rules kept', () => {
  assert.equal(PLAN_SLATES.length, 2)
  for (const entry of PLAN_SLATES) {
    assert.ok(LIBRARY_SLATES.includes(entry), `${entry.slug} is in LIBRARY_SLATES`)
    assert.equal(entry.category, 'plan')
    assert.match(entry.slug, /^[a-z0-9][a-z0-9-]{1,79}$/)
    assert.ok(entry.title.length <= 80 && entry.summary.length <= 160 && entry.description.length <= 2000)
    assert.ok(entry.synonyms.length <= 12)
    const { slate } = contentOf(entry)
    const words = [entry.title, entry.summary, entry.description, ...slate.nodes.map((n) => n.options.text || '')].join('\n')
    assert.doesNotMatch(words, /\b[A-Z]{3,}\b/, `${entry.slug}: no all-caps placeholder words`)
    assert.doesNotMatch(words, /\bAI\b/, `${entry.slug}: "agent", not "AI"`)
    assert.doesNotMatch(words, /\b(organis|prioritis|summaris|colour|behaviour|favour|centre|honour|catalogue)/i, `${entry.slug}: US spelling`)
  }
})

test('each is drawn compact: no note covers another unless it holds it, every icon sits on its own note, in its group', () => {
  for (const entry of PLAN_SLATES) {
    const { slate } = contentOf(entry)
    const ids = slate.nodes.map((n) => n.options.id)
    assert.equal(new Set(ids).size, ids.length, `${entry.slug}: ids are unique`)
    const boxes = slate.nodes.map((n) => [n, boxOf(n)])
    const x0 = Math.min(...boxes.map(([, b]) => b.x))
    const y0 = Math.min(...boxes.map(([, b]) => b.y))
    const x1 = Math.max(...boxes.map(([, b]) => b.x + b.w))
    const y1 = Math.max(...boxes.map(([, b]) => b.y + b.h))
    assert.ok(x0 >= 0 && y0 >= 0 && x0 <= 20 && y0 <= 20, `${entry.slug}: starts at the origin`)
    assert.ok(x1 - x0 <= 2000 && y1 - y0 <= 1200, `${entry.slug}: compact (${x1 - x0} by ${y1 - y0})`)
    // A card's shape: about as wide as a gallery card, so its still fills the card.
    assert.ok((x1 - x0) / (y1 - y0) > 1.4 && (x1 - x0) / (y1 - y0) < 2, `${entry.slug}: card-shaped`)
    for (const [a, ab] of boxes) {
      for (const [b, bb] of boxes) {
        if (a === b || !overlap(ab, bb) || chained(a, b)) continue
        assert.ok(holds(ab, bb) || holds(bb, ab), `${entry.slug}: ${a.options.id} and ${b.options.id} overlap`)
      }
    }
    const icons = slate.nodes.filter((n) => n.options.id.endsWith('-icon'))
    assert.ok(icons.length >= 6, `${entry.slug}: icons on its headings`)
    for (const icon of icons) {
      const holder = node(slate, icon.options.id.replace(/-icon$/, ''))
      assert.ok(holder, icon.options.id)
      assert.equal(icon.options.groupId, holder.options.id)
      assert.ok(holds(boxOf(holder), boxOf(icon)), `${icon.options.id} sits on its note`)
    }
    // Every framed note's words sit inside it, in its group.
    for (const words of slate.nodes.filter((n) => n.options.id.endsWith('-words'))) {
      const frame = node(slate, words.options.id.replace(/-words$/, ''))
      assert.ok(frame && holds(boxOf(frame), boxOf(words)), `${words.options.id} sits in its frame`)
      assert.equal(words.options.groupId, frame.options.id)
    }
  }
})

test('the roadmap: each piece of work inside its theme lane, across the weeks it says, and what waits on what joined', () => {
  const { slate } = contentOf(bySlug('quarterly-roadmap'))
  const weekOf = (x) => (x - boxOf(node(slate, 'rm-month1')).x) / 100
  for (const theme of ROADMAP_THEMES) {
    const lane = boxOf(node(slate, `rm-band-${theme.key}`))
    for (const w of theme.work) {
      const card = boxOf(node(slate, `rm-work-${w.key}`))
      assert.ok(holds(lane, card), `${w.key} is in the ${theme.key} lane`)
      assert.equal(Math.round(weekOf(card.x)), w.start, `${w.key} starts in week ${w.start + 1}`)
      assert.equal(Math.round(card.w / 100), w.weeks, `${w.key} lasts ${w.weeks} weeks`)
      assert.match(node(slate, `rm-work-${w.key}-words`).options.text, new RegExp(`${w.weeks} weeks$`))
    }
  }
  const cards = ROADMAP_THEMES.flatMap((t) => t.work.map((w) => `rm-work-${w.key}`))
  const links = slate.nodes.flatMap((n) => (n.relationships?.associations || []).map((a) => [a.parentId, a.childId]))
  assert.deepEqual(links.map(([a, b]) => `${a}>${b}`).sort(), ROADMAP_WAITS.map(([a, b]) => `rm-work-${a}>rm-work-${b}`).sort())
  const mid = (id) => { const b = boxOf(node(slate, id)); return [b.x + b.w / 2, b.y + b.h / 2] }
  for (const [from, to] of links) {
    for (const other of cards) {
      if (other === from || other === to) continue
      assert.ok(!segmentHitsBox(mid(from), mid(to), boxOf(node(slate, other))), `${from} > ${to} crosses ${other}`)
    }
  }
  // Milestone labels clear of each other and of the side column.
  const labels = slate.nodes.filter((n) => /^rm-ms-.*-label$/.test(n.options.id)).map(boxOf)
  assert.equal(labels.length, 3)
  const side = boxOf(node(slate, 'rm-risks-head'))
  for (const l of labels) assert.ok(l.x + l.w < side.x, 'a milestone label stays left of the side column')
})

test('the kickoff: every section with its heading, the whole team, and the milestones in order', () => {
  const { slate } = contentOf(bySlug('project-kickoff'))
  for (const id of ['ko-why', 'ko-goals', 'ko-scope', 'ko-team', 'ko-risks', 'ko-ways', 'ko-dates', 'ko-questions']) {
    assert.ok(node(slate, `${id}-head`) && node(slate, `${id}-head-icon`), `${id} has its heading and icon`)
  }
  for (const p of KICKOFF_TEAM) assert.equal(node(slate, `ko-team-${p.key}`).options.shape, 'ellipse')
  const steps = KICKOFF_MILESTONES.map((m) => boxOf(node(slate, `ko-ms-${m.key}`)))
  for (let k = 1; k < steps.length; k += 1) assert.ok(steps[k].x > steps[k - 1].x, 'milestones run left to right')
  const scope = boxOf(node(slate, 'ko-scope-in'))
  assert.match(node(slate, 'ko-scope-in-words').options.text, /^In\n/)
  assert.match(node(slate, 'ko-scope-out-words').options.text, /^Out for now\n/)
  assert.ok(scope.w > 200)
})

test('seeded as published built-in slates under Plan, once: a second start changes nothing', async () => {
  const items = libraryCollection()
  const versions = libraryCollection()
  const events = libraryCollection()
  let n = 0
  const deps = { items, versions, events, newId: () => `e${++n}`, apply: applyPlanToJSON, now: () => Date.parse('2026-12-02T12:00:00Z'), slates: PLAN_SLATES }
  const first = await seedLibrarySlates(deps)
  assert.deepEqual(first.created, PLAN_SLATES.map((e) => SLATE_PACK_PREFIX + e.slug))
  for (const entry of PLAN_SLATES) {
    const item = await items.findOne({ _id: SLATE_PACK_PREFIX + entry.slug })
    assert.equal(item.kind, 'slate')
    assert.equal(item.origin, 'builtin')
    assert.equal(item.status, 'published')
    assert.equal(item.category, 'plan')
    const version = await versions.findOne({ itemId: item._id, n: 1 })
    assert.equal(version.meta.category, 'plan')
    assert.ok(checkSize(version.content) > 0)
  }
  const again = await seedLibrarySlates(deps)
  assert.deepEqual(again.unchanged, first.created)
  assert.deepEqual([again.created, again.updated, again.unpublished], [[], [], []])
})
