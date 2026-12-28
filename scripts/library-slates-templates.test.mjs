// The template library slates (web/app/imports/api/common/library-slates/templates.mjs): the templates teams search
// for by name (start, stop, continue retro, sprint planning, brainstorm with votes, SWOT, lean canvas, user story map,
// mind map, flowchart, customer journey map, meeting agenda and notes, decision log, RACI chart), each drawn by the
// engine's own applier and seeded by the shared slate pack (server/library/slate-pack.mjs). The checks: each has its
// details and copy rules, none repeats an item the library already holds, each is drawn full (never empty) and compact
// (nothing far off, no note covering another unless it holds it, icons on their notes, no line across a note), the two
// boards are real smart components clear of every note, every template seeds once (also with servers seeding side by
// side), and a copy from the library opens as a slate with the template's notes.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import {
  RACI_ROLES, RACI_TASKS, TEMPLATE_BOARD_ROOM, TEMPLATE_SLATES, topIdeas,
} from '../web/app/imports/api/common/library-slates/templates.mjs'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { LIBRARY_CATEGORIES } from '../web/app/imports/api/common/library-model.mjs'
import { librarySlateContent, seedLibrarySlates, slateEntryMeta, SLATE_PACK_PREFIX } from '../web/app/server/library/slate-pack.mjs'
import { checkSize } from '../web/app/server/library/snapshot.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { libraryCollection } from './library-test-stores.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = require('slateboxjs/operations')
const { validateWorkshop } = require('slateboxjs/workshops/model')
const { catalog } = require('slateboxjs/catalog')

const SLUGS = [
  'start-stop-continue-retro', 'sprint-planning', 'brainstorm-with-votes', 'swot-analysis', 'lean-canvas', 'user-story-map',
  'mind-map', 'flowchart', 'customer-journey-map', 'meeting-agenda-and-notes', 'decision-log', 'raci-chart',
]
// Names that are written in capitals everywhere (not placeholder words).
const ACRONYMS = new Set(['SWOT', 'RACI'])

const contents = new Map(TEMPLATE_SLATES.map((entry) => [entry.slug, librarySlateContent(entry, applyPlanToJSON)]))
const slateOf = (entry) => contents.get(entry.slug).slate
const boxOf = (node) => ({ x: Number(node.options.xPos), y: Number(node.options.yPos), w: Number(node.options.width), h: Number(node.options.height) })
const holds = (outer, inner) => inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.w <= outer.x + outer.w + 1 && inner.y + inner.h <= outer.y + outer.h + 1
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const words = (node) => String(node.options.text || '').trim()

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

test('the templates are in the pack with their details, after the slates that were there, each slug its own', () => {
  assert.deepEqual(TEMPLATE_SLATES.map((e) => e.slug), SLUGS)
  assert.deepEqual(LIBRARY_SLATES.slice(-TEMPLATE_SLATES.length), [...TEMPLATE_SLATES], 'appended: the slates before keep their order')
  const others = LIBRARY_SLATES.filter((e) => !TEMPLATE_SLATES.includes(e))
  // An item the library already holds is not repeated: no slug of another slate or a built-in smart component.
  const taken = new Set([...others.map((e) => e.slug), ...catalog.map((e) => e.id)])
  for (const entry of TEMPLATE_SLATES) {
    assert.ok(!taken.has(entry.slug), `${entry.slug} is already in the library`)
    const meta = slateEntryMeta(entry)
    assert.ok(LIBRARY_CATEGORIES.includes(meta.category), entry.slug)
    assert.ok(meta.title && meta.summary && meta.description, `${entry.slug}: title, summary and description`)
    assert.ok(meta.description.length >= 200, `${entry.slug}: a description that says what is on it`)
    assert.ok(meta.synonyms.length >= 8 && meta.synonyms.length <= 12, `${entry.slug}: tags people search for`)
    for (const tag of meta.synonyms) assert.equal(tag, tag.toLowerCase(), `${entry.slug}: tag ${tag}`)
  }
  // The usual names people search with each find a template (or the item that already covers them).
  const tags = new Set(TEMPLATE_SLATES.flatMap((e) => e.synonyms))
  for (const tag of ['retrospective', 'swot', 'lean canvas', 'story map', 'mind map', 'flowchart', 'customer journey', 'agenda', 'decision log', 'raci', 'brainstorm', 'sprint planning']) {
    assert.ok(tags.has(tag), `a template is tagged ${tag}`)
  }
})

test('the copy rules: agent not AI, US spelling, no all-caps placeholder words, plain words on every note', () => {
  for (const entry of TEMPLATE_SLATES) {
    const all = [entry.title, entry.summary, entry.description, ...entry.synonyms, ...slateOf(entry).nodes.map(words)].join('\n')
    for (const caps of all.match(/\b[A-Z]{3,}\b/g) || []) assert.ok(ACRONYMS.has(caps), `${entry.slug}: no all-caps word ${caps}`)
    assert.doesNotMatch(all, /\bAI\b/, `${entry.slug}: "agent", not "AI"`)
    assert.doesNotMatch(all, /\b(organis|prioritis|summaris|categoris|visualis|colour|behaviour|favour|centre|analys(e|ing)\b|licence)/i, `${entry.slug}: US spelling`)
    assert.doesNotMatch(all, /lorem|ipsum|placeholder|your text here|todo:/i, `${entry.slug}: real example words`)
    assert.match(entry.description, /agent/, `${entry.slug}: says what the agent can do with it`)
  }
})

test('every template is drawn full: many notes with words, a title band and icons, and its page a how-to', () => {
  for (const entry of TEMPLATE_SLATES) {
    const slate = slateOf(entry)
    assert.equal(slate.options.name, entry.title)
    const withWords = slate.nodes.filter(words)
    // never empty: a dozen things to read, counting a board's example cards
    const cards = slate.creative?.model?.workshop?.cards?.length ?? 0
    assert.ok(withWords.length >= 6 && withWords.length + cards >= 12, `${entry.slug}: ${withWords.length} notes with words, ${cards} cards`)
    assert.ok(withWords.some((n) => words(n) === entry.title.replace('Start, stop, continue retro', 'Start, stop, continue')), `${entry.slug}: its name on the slate`)
    // (what to ask the agent is said on its page in the library: start-boards.test.mjs keeps it off the slate)
    assert.match(entry.description, /agent/, `${entry.slug}: its page says what to ask the agent`)
    const icons = slate.nodes.filter((n) => n.options.id.endsWith('-icon'))
    assert.ok(icons.length >= 3, `${entry.slug}: icons on its parts (${icons.length})`)
    const ids = slate.nodes.map((n) => n.options.id)
    assert.equal(new Set(ids).size, ids.length, `${entry.slug}: ids are unique`)
    assert.ok(checkSize(contents.get(entry.slug)) > 0)
  }
})

test('each is drawn compact: from the origin, no note covers another unless it holds it, every icon on its own note', () => {
  for (const entry of TEMPLATE_SLATES) {
    const slate = slateOf(entry)
    const boxes = slate.nodes.map((n) => [n, boxOf(n)])
    const x0 = Math.min(...boxes.map(([, b]) => b.x))
    const y0 = Math.min(...boxes.map(([, b]) => b.y))
    const x1 = Math.max(...boxes.map(([, b]) => b.x + b.w))
    const y1 = Math.max(...boxes.map(([, b]) => b.y + b.h))
    assert.ok(x0 >= 0 && y0 >= 0, `${entry.slug}: starts at the origin (${x0}, ${y0})`)
    assert.ok(x1 - x0 <= 1800 && y1 - y0 <= 1200, `${entry.slug}: compact (${x1 - x0} by ${y1 - y0})`)
    for (const [a, ab] of boxes) {
      assert.ok(ab.w > 0 && ab.h > 0, `${entry.slug}: ${a.options.id} has a size`)
      for (const [b, bb] of boxes) {
        if (a === b || !overlap(ab, bb)) continue
        assert.ok(holds(ab, bb) || holds(bb, ab), `${entry.slug}: ${a.options.id} and ${b.options.id} overlap`)
      }
    }
    for (const icon of slate.nodes.filter((n) => n.options.id.endsWith('-icon'))) {
      const holder = slate.nodes.find((n) => n.options.id === icon.options.id.replace(/-icon$/, ''))
      assert.ok(holder, icon.options.id)
      assert.equal(icon.options.groupId, holder.options.id)
      assert.ok(holds(boxOf(holder), boxOf(icon)), `${icon.options.id} sits on its note`)
    }
  }
})

test('no line crosses a note other than its two ends (and what an end holds); the flows that need lines have them', () => {
  const lined = { 'start-stop-continue-retro': 2, 'sprint-planning': 3, 'brainstorm-with-votes': 2, 'user-story-map': 4, 'mind-map': 18, flowchart: 7, 'customer-journey-map': 4, 'meeting-agenda-and-notes': 4 }
  for (const entry of TEMPLATE_SLATES) {
    const slate = slateOf(entry)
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
    assert.equal(lines, lined[entry.slug] || 0, `${entry.slug}: ${lines} lines`)
  }
  // the flowchart's question labels both answers
  const flow = slateOf(TEMPLATE_SLATES.find((e) => e.slug === 'flowchart'))
  const labels = flow.nodes.flatMap((n) => n.relationships?.associations || []).filter((a) => a.parentId === 'flow-check').map((a) => a.label).sort()
  assert.deepEqual(labels, ['no', 'yes'])
})

test('the retro and the sprint carry a real board, under their steps and clear of every note; the others carry none', () => {
  const lanes = { 'start-stop-continue-retro': ['start', 'stop', 'continue'], 'sprint-planning': ['backlog', 'todo', 'doing', 'done'] }
  for (const entry of TEMPLATE_SLATES) {
    const slate = slateOf(entry)
    if (!lanes[entry.slug]) {
      assert.equal(slate.creative, undefined, `${entry.slug}: no board`)
      continue
    }
    assert.equal(slate.nativeCanvasDrawing, true)
    assert.deepEqual([slate.creative.revision, slate.creative.model.kind], [0, 'workshop'])
    const workshop = validateWorkshop(slate.creative.model.workshop)
    assert.deepEqual(workshop.lanes.map((l) => l.id), lanes[entry.slug])
    assert.ok(workshop.cards.length >= 6 && workshop.cards.every((c) => workshop.lanes.some((l) => l.id === c.laneId)), `${entry.slug}: example cards in its lanes`)
    for (const lane of workshop.lanes) assert.ok(workshop.cards.some((c) => c.laneId === lane.id) || lane.id === 'done', `${entry.slug}: ${lane.id} has an example`)
    const origin = slate.options.workshopOrigin
    assert.equal(origin.x, 0)
    for (const node of slate.nodes) {
      const b = boxOf(node)
      assert.ok(b.y + b.h < origin.y || b.x >= TEMPLATE_BOARD_ROOM, `${entry.slug}: ${node.options.id} is clear of the board`)
    }
    // the board's cards look like a step note: the slate's first note with words
    assert.equal(slate.nodes.find(words).options.id, entry.cardsLike)
  }
})

test('the worked examples hold together: one A and at least one R per RACI task, top picks are the most voted', () => {
  for (const row of RACI_TASKS) {
    assert.equal(row.cells.length, RACI_ROLES.length, row.task)
    assert.equal(row.cells.filter((c) => c === 'A').length, 1, `${row.task}: one accountable`)
    assert.ok(row.cells.includes('R'), `${row.task}: someone responsible`)
    assert.ok(row.cells.every((c) => ['', 'R', 'A', 'C', 'I'].includes(c)), row.task)
  }
  const top = topIdeas()
  assert.equal(top.length, 3)
  assert.deepEqual(top.map((i) => i.votes), [5, 4, 3])
  const brainstorm = slateOf(TEMPLATE_SLATES.find((e) => e.slug === 'brainstorm-with-votes'))
  const dots = brainstorm.nodes.filter((n) => /-vote-\d+$/.test(n.options.id))
  assert.equal(dots.length, 16, 'every vote is a dot on its idea')
  for (const dot of dots) {
    const idea = brainstorm.nodes.find((n) => n.options.id === dot.options.groupId)
    assert.ok(idea && holds(boxOf(idea), boxOf(dot)), dot.options.id)
  }
})

test('seeded as published built-in slates, once: a second start changes nothing', async () => {
  const items = libraryCollection()
  const versions = libraryCollection()
  const events = libraryCollection()
  let n = 0
  const deps = { items, versions, events, newId: () => `e${++n}`, apply: applyPlanToJSON, now: () => Date.parse('2026-12-11T12:00:00Z'), slates: TEMPLATE_SLATES }
  const first = await seedLibrarySlates(deps)
  assert.deepEqual(first.created, SLUGS.map((slug) => SLATE_PACK_PREFIX + slug))
  for (const entry of TEMPLATE_SLATES) {
    const item = await items.findOne({ _id: SLATE_PACK_PREFIX + entry.slug })
    assert.deepEqual([item.kind, item.origin, item.status, item.slug, item.title, item.category], ['slate', 'builtin', 'published', entry.slug, entry.title, entry.category])
    assert.deepEqual(item.synonyms, entry.synonyms)
    assert.ok(item.preview.notes >= 10, `${entry.slug}: its card counts its notes`)
    if (entry.board) assert.equal(item.preview.boardKind != null, true, `${entry.slug}: its card says it holds a board`)
    const version = await versions.findOne({ itemId: item._id, n: 1 })
    assert.ok(version.content.slate.nodes.length >= 10)
  }
  const again = await seedLibrarySlates(deps)
  assert.deepEqual(again.unchanged, first.created)
  assert.deepEqual([again.created, again.updated, again.unpublished, again.skipped], [[], [], [], []])
  assert.equal(versions.docs.length, TEMPLATE_SLATES.length)
})

// A collection whose calls yield between steps, so servers seeding at once interleave the way they do on a cluster.
function racing(collection) {
  const tick = () => new Promise((resolve) => setImmediate(resolve))
  const wrapped = { docs: collection.docs }
  for (const name of ['insertOne', 'findOne', 'updateOne']) {
    wrapped[name] = async (...args) => { await tick(); const out = await collection[name](...args); await tick(); return out }
  }
  wrapped.find = (...args) => {
    const cursor = collection.find(...args)
    return { toArray: async () => { await tick(); return cursor.toArray() } }
  }
  return wrapped
}

test('two servers seeding side by side (the lease lapsed): each template made once, one version and one event each', async () => {
  const stores = { items: racing(libraryCollection()), versions: racing(libraryCollection()), events: racing(libraryCollection()) }
  let n = 0
  const run = () => seedLibrarySlates({ ...stores, newId: () => `e${++n}`, apply: applyPlanToJSON, now: () => Date.parse('2026-12-11T12:00:00Z'), slates: TEMPLATE_SLATES })
  const reports = await Promise.all([run(), run()])
  assert.equal(stores.items.docs.length, TEMPLATE_SLATES.length)
  assert.equal(reports.reduce((sum, r) => sum + r.created.length, 0), TEMPLATE_SLATES.length, 'each made by exactly one server')
  assert.equal(stores.versions.docs.length, TEMPLATE_SLATES.length)
  assert.equal(stores.events.docs.filter((row) => row.type === 'created').length, TEMPLATE_SLATES.length)
  // and the next start of both changes nothing
  const later = await Promise.all([run(), run()])
  for (const report of later) assert.deepEqual([report.created.length, report.updated.length, report.unchanged.length], [0, 0, TEMPLATE_SLATES.length])
  assert.equal(stores.versions.docs.length, TEMPLATE_SLATES.length)
})

test('found by the words people search with, and a copy opens as the person\'s own slate with every note', async () => {
  const world = makeExecWorld()
  await world.libraryReady
  const { items, versions, events } = world.library
  let n = 0
  await seedLibrarySlates({ items, versions, events, newId: () => `t${++n}`, apply: applyPlanToJSON, slates: TEMPLATE_SLATES })
  const person = (userId) => principalFromUser(world.users.docs.find((user) => user._id === userId), API_TOKEN_SCOPES)
  const run = (principal, id, input) => world.registry.run(principal, id, input, { confirmed: true }).then((result) => result.body)
  const visitor = { kind: 'visitor', userId: null, scopes: [] }
  for (const [q, slug] of [['swot', 'swot-analysis'], ['retrospective', 'start-stop-continue-retro'], ['lean canvas', 'lean-canvas'], ['raci', 'raci-chart'], ['mind map', 'mind-map']]) {
    const found = await run(visitor, 'library.list', { q, kind: 'slate' })
    assert.ok(found.items.some((item) => item.slug === slug), `"${q}" finds ${slug}: ${found.items.map((i) => i.slug).join(', ')}`)
  }
  for (const entry of TEMPLATE_SLATES) {
    const itemId = SLATE_PACK_PREFIX + entry.slug
    const page = await run(visitor, 'library.get', { itemId })
    assert.equal(page.item?.title ?? page.title, entry.title)
    const made = await run(person('owner'), 'library.fork', { itemId })
    const shareId = made.shareId
    assert.ok(shareId, `${entry.slug}: the copy has its own address`)
    const copy = world.slates.find((s) => s.shareId === shareId)
    assert.ok(copy, `${entry.slug}: the copy is a slate`)
    assert.equal(copy.userId, 'owner')
    assert.equal(copy.nodes.length, slateOf(entry).nodes.length, `${entry.slug}: every note copied`)
    if (entry.board) assert.equal(copy.creative?.model?.kind, 'workshop', `${entry.slug}: the board comes with it`)
  }
})
