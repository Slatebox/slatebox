// A kept agent drawing never lands on an earlier one, its own notes never overlap each other, and the welcome page's
// own notes are not the model's to change (server/actions/drawing-keep-clear.mjs and beside-boards.mjs, applied to
// the in-app conversation's plans in slates.applyOperations). TEST v2.12.2 c12 chips walk, 2026-12-06: in 4 of 10
// runs a kept drawing overlapped an earlier kept drawing (right of the welcome page, where nothing checked it: run
// k1440-1, the third chip's drawing at 2160,0 over the first's), or its own notes overlapped each other; and the
// model resized or moved the page's chips (update_nodes eco-chip-0 { w: 280 }, eco-chip-2 { x, y, w }).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import 'slateboxjs/workshops/behaviour'
import { welcomeSlateContent } from '../web/app/server/first-slate-board.mjs'
import { besideBoardsOffset, besideBoardsPlan } from '../web/app/server/actions/beside-boards.mjs'
import { deOverlapPlan, protectedIds, protectedPagePlan, spreadNotes } from '../web/app/server/actions/drawing-keep-clear.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { writesFor } from '../web/app/server/design/runs.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = await import(appRequire.resolve('slateboxjs/operations'))

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const boxOf = (node) => ({ x: node.options.xPos, y: node.options.yPos, width: node.options.width, height: node.options.height })
const apply = (slate) => (plan) => applyPlanToJSON(structuredClone({ ...slate, nodes: slate.nodes || [] }), { message: plan.message || 'Preview', operations: plan.operations }, { requireMatches: false })
const welcomeSlate = () => ({ _id: 'slate-welcome', shareId: 'welcome', userId: 'guest', lastSaved: 1000, revision: 0, ...structuredClone(welcomeSlateContent()) })
const plainSlate = () => ({ _id: 'slate-plain', shareId: 'plain', userId: 'guest', lastSaved: 1000, revision: 0, options: { name: 'Plain' }, nodes: [] })
const model = { kind: 'agent', userId: 'guest', tokenId: 'session:c1', tokenName: 'Slatebox conversation', scopes: ['slates:read', 'slates:write'], modelPlans: true }

/** Preview, then Keep (the same input in save mode), as the conversation does. → { preview, kept, added } */
async function previewAndKeep(w, shareId, plan, userMessage = 'Draw it') {
  const stored = w.slates.find((s) => s.shareId === shareId)
  const beforeIds = new Set(stored.nodes.map((n) => n.options.id))
  const input = { shareId, expectedRevision: stored.revision ?? 0, plan: structuredClone(plan), userMessage }
  const preview = await w.registry.run(model, 'slates.applyOperations', { ...input, mode: 'preview' })
  assert.ok(preview.status < 300, JSON.stringify(preview.body).slice(0, 400))
  const kept = await w.registry.run(model, 'slates.applyOperations', { ...input, mode: 'save' })
  assert.ok(kept.status < 300, JSON.stringify(kept.body).slice(0, 400))
  const placeOf = (ops) => ops.map(({ ids, ...op }) => op) // ids a plan leaves out are made fresh each run
  assert.deepEqual(placeOf(kept.body.operations), placeOf(preview.body.operations), 'Keep saves what the preview showed')
  const now = w.slates.find((s) => s.shareId === shareId)
  return { preview, kept, now, added: now.nodes.filter((n) => !beforeIds.has(n.options.id)) }
}

// The c12 plans, as the model wrote them (plans.out): a mind map whose notes are added and then placed at 2160,0 by
// update_nodes; later a drawing at 2160,0.5 (run k1440-1, chip 2) and one at 2000,907 (over an earlier drawing's
// branch-docs at 2160,1189), both clear of the page and so, before, never checked.
const MIND_MAP = {
  message: 'Mind map',
  operations: [
    { kind: 'add_nodes', count: 7, ids: ['mm-center', 'mm-plan', 'mm-flow', 'mm-code', 'mm-review', 'mm-incident', 'mm-onboard'], shape: 'roundedrectangle', text: 'Use {n}', width: 190, height: 90 },
    ...[['mm-center', 2330, 155.5], ['mm-plan', 2160, 0.5], ['mm-flow', 2160, 155.5], ['mm-code', 2160, 310.5], ['mm-review', 2490, 0.5], ['mm-incident', 2490, 155.5], ['mm-onboard', 2490, 310.5]]
      .map(([id, x, y]) => ({ kind: 'update_nodes', target: { ids: [id] }, changes: { x, y } })),
    ...['mm-plan', 'mm-flow', 'mm-code', 'mm-review', 'mm-incident', 'mm-onboard'].map((id) => ({ kind: 'connect_nodes', from: { ids: ['mm-center'] }, to: { ids: [id] } })),
  ],
}
const URL_SHORTENER = {
  message: 'URL shortener',
  operations: [
    { kind: 'add_nodes', count: 1, ids: ['us-client'], shape: 'roundedrectangle', text: 'Client', x: 2160, y: 0.5, width: 220, height: 80 },
    { kind: 'add_nodes', count: 1, ids: ['us-api'], shape: 'roundedrectangle', text: 'API', x: 2440, y: 0.5, width: 220, height: 80 },
    { kind: 'add_nodes', count: 1, ids: ['us-db'], shape: 'roundedrectangle', text: 'Database', x: 2720, y: 0.5, width: 220, height: 80 },
    { kind: 'add_nodes', count: 1, ids: ['us-cache'], shape: 'roundedrectangle', text: 'Cache', x: 2440, y: 140, width: 220, height: 80 },
    { kind: 'connect_nodes', from: { ids: ['us-client'] }, to: { ids: ['us-api'] } },
    { kind: 'connect_nodes', from: { ids: ['us-api'] }, to: { ids: ['us-db', 'us-cache'] } },
  ],
}
const FLOW = {
  message: 'Flowchart',
  operations: [{ kind: 'add_nodes', count: 4, ids: ['f1', 'f2', 'f3', 'f4'], shape: 'roundedrectangle', text: 'Step {n}', x: 2000, y: 100, width: 240, height: 90, placement: { arrangement: 'row', gap: 40 } }],
}

test('two drawings in a row on the welcome page: the second is kept clear of the first, beside where it was drawn', async () => {
  const w = makeExecWorld()
  try {
    w.slates.push(welcomeSlate())
    const first = await previewAndKeep(w, 'welcome', MIND_MAP, 'Mind map: ways a dev team could use a shared canvas with agents')
    assert.equal(first.added.length, 7)
    const second = await previewAndKeep(w, 'welcome', URL_SHORTENER, 'Draw the architecture of a URL shortener')
    assert.ok(second.added.length >= 4, 'the four parts (and the icons the architecture look puts on them)')
    for (const a of second.added) for (const b of first.added) assert.ok(!overlaps(boxOf(a), boxOf(b)), `${a.options.text} is clear of the earlier ${b.options.text}`)
    // Its own layout is kept: every note moved by the same amount.
    const drawn = apply(welcomeSlate())(URL_SHORTENER).slate.nodes.filter((n) => n.options.id.startsWith('us-'))
    const parts = drawn.map((d) => second.added.find((n) => n.options.id === d.options.id))
    const dx = parts[0].options.xPos - drawn[0].options.xPos
    const dy = parts[0].options.yPos - drawn[0].options.yPos
    parts.forEach((node, i) => assert.deepEqual([node.options.xPos, node.options.yPos], [drawn[i].options.xPos + dx, drawn[i].options.yPos + dy], `${node.options.id} moved with the rest`))
    // Near where it was drawn (the camera finds it there): moved right or down past the first drawing, not far off.
    assert.ok(Math.abs(dx) + Math.abs(dy) < 1200, `moved ${dx}, ${dy}`)
    // A third drawing, touching the page and the others: clear of all of them.
    const third = await previewAndKeep(w, 'welcome', FLOW, 'Draw a flowchart')
    const earlier = [...first.added, ...second.added]
    for (const a of third.added) {
      for (const b of earlier) assert.ok(!overlaps(boxOf(a), boxOf(b)), `${a.options.text} is clear of the earlier ${b.options.text}`)
      for (const page of third.now.nodes.filter((n) => n.options.id.startsWith('eco-'))) assert.ok(!overlaps(boxOf(a), boxOf(page)), `${a.options.text} is clear of ${page.options.id}`)
    }
  } finally {
    await w.close()
  }
})

test('on a plain slate too: a drawing written over an earlier kept drawing lands beside it', async () => {
  const w = makeExecWorld()
  try {
    w.slates.push(plainSlate())
    const A = { message: 'A', operations: [{ kind: 'add_nodes', count: 3, shape: 'roundedrectangle', text: 'A {n}', x: 100, y: 100, width: 200, height: 90, placement: { arrangement: 'column', gap: 30 } }] }
    const B = { message: 'B', operations: [{ kind: 'add_nodes', count: 3, shape: 'roundedrectangle', text: 'B {n}', x: 150, y: 150, width: 200, height: 90, placement: { arrangement: 'row', gap: 30 } }] }
    const first = await previewAndKeep(w, 'plain', A)
    const second = await previewAndKeep(w, 'plain', B)
    assert.equal(second.added.length, 3)
    for (const a of second.added) for (const b of first.added) assert.ok(!overlaps(boxOf(a), boxOf(b)), `${a.options.text} is clear of ${b.options.text}`)
  } finally {
    await w.close()
  }
})

test('a note put on a panel already on the slate is placed there on purpose and left there', () => {
  const panel = { x: 0, y: 0, width: 1000, height: 800 }
  assert.equal(besideBoardsOffset([{ x: 100, y: 100, width: 200, height: 90 }], [], [panel]), null)
  const slate = { ...plainSlate(), nodes: apply(plainSlate())({ message: 'p', operations: [{ kind: 'add_nodes', count: 1, ids: ['panel'], shape: 'rectangle', x: 0, y: 0, width: 1000, height: 800 }] }).slate.nodes }
  const onPanel = { message: 'card', operations: [{ kind: 'add_nodes', count: 1, shape: 'roundedrectangle', text: 'Card', x: 100, y: 100, width: 200, height: 90 }] }
  assert.equal(besideBoardsPlan(onPanel, slate, { apply: apply(slate) }).plan, onPanel)
})

// The model's own layout, notes partly over each other: a row written 150 apart for notes 240 wide, a second row
// under it 60 down for notes 90 tall, and an icon lying on the first note (as architecture-look puts it there).
const SELF_OVERLAP = {
  message: 'Crowded',
  operations: [
    ...[0, 1, 2, 3].map((i) => ({ kind: 'add_nodes', count: 1, ids: [`r${i}`], shape: 'roundedrectangle', text: `Top ${i}`, x: 2200 + i * 150, y: 100, width: 240, height: 90 })),
    ...[0, 1, 2].map((i) => ({ kind: 'add_nodes', count: 1, ids: [`s${i}`], shape: 'roundedrectangle', text: `Low ${i}`, x: 2200 + i * 260, y: 160, width: 240, height: 90 })),
    { kind: 'add_nodes', count: 1, ids: ['r0-icon'], shape: 'circle', x: 2290, y: 108, width: 40, height: 40 },
    { kind: 'add_nodes', count: 1, shape: 'ellipse', text: 'Loose 1', x: 2210, y: 120, width: 200, height: 80 },
    { kind: 'add_nodes', count: 1, shape: 'ellipse', text: 'Loose 2', x: 2290, y: 130, width: 200, height: 80 },
    { kind: 'connect_nodes', from: { ids: ['r0'] }, to: { ids: ['r1', 's0'] } },
  ],
}

test("a drawing whose own notes overlap is spread: none over another, the order kept, an icon stays on its note", () => {
  const slate = welcomeSlate()
  const ids = new Set(slate.nodes.map((n) => n.options.id))
  const newOf = (plan) => apply(slate)(plan).slate.nodes.filter((n) => !ids.has(n.options.id))
  const drawn = newOf(SELF_OVERLAP)
  const free = (nodes) => nodes.filter((n) => n.options.id !== 'r0-icon')
  const clashing = (nodes) => free(nodes).flatMap((a, i) => free(nodes).slice(i + 1).filter((b) => overlaps(boxOf(a), boxOf(b))).map((b) => [a.options.text, b.options.text]))
  assert.ok(clashing(drawn).length > 0, 'the failing case: as written, the notes overlap')

  const { plan, changes } = deOverlapPlan(SELF_OVERLAP, slate, { apply: apply(slate) })
  assert.equal(changes.length, 1)
  const after = newOf(plan)
  assert.equal(after.length, drawn.length)
  assert.deepEqual(clashing(after), [], 'no two notes of the drawing overlap')
  // Order kept: whose middle is left of and above whose.
  const byText = (nodes) => new Map(nodes.filter((n) => n.options.text).map((n) => [n.options.text, boxOf(n)]))
  const was = byText(drawn), now = byText(after)
  const mid = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
  for (const [a, ba] of was) for (const [b, bb] of was) {
    if (mid(ba).x < mid(bb).x) assert.ok(mid(now.get(a)).x <= mid(now.get(b)).x, `${a} stays left of ${b}`)
    if (mid(ba).y < mid(bb).y) assert.ok(mid(now.get(a)).y <= mid(now.get(b)).y, `${a} stays above ${b}`)
  }
  // Same notes, same sizes, same lines.
  for (const [text, box] of was) assert.deepEqual([now.get(text).width, now.get(text).height], [box.width, box.height])
  const lines = (nodes) => nodes.reduce((n, node) => n + (node.relationships?.associations?.length || 0), 0)
  assert.equal(lines(after), lines(drawn))
  // The icon moved with its note.
  const at = (nodes, id) => boxOf(nodes.find((n) => n.options.id === id))
  assert.deepEqual([at(after, 'r0-icon').x - at(after, 'r0').x, at(after, 'r0-icon').y - at(after, 'r0').y], [at(drawn, 'r0-icon').x - at(drawn, 'r0').x, at(drawn, 'r0-icon').y - at(drawn, 'r0').y])
  // The same input gives the same plan (Keep replays the preview's input), and a drawing with no overlap is left as it is.
  assert.deepEqual(deOverlapPlan(SELF_OVERLAP, slate, { apply: apply(slate) }).plan, plan)
  assert.equal(deOverlapPlan(URL_SHORTENER, slate, { apply: apply(slate) }).plan, URL_SHORTENER)
  assert.equal(spreadNotes([{ id: 'a', box: { x: 0, y: 0, width: 10, height: 10 } }, { id: 'b', box: { x: 20, y: 0, width: 10, height: 10 } }]).size, 0)
})

test('through slates.applyOperations: a self-overlapping drawing is previewed and kept spread, clear of the page', async () => {
  const w = makeExecWorld()
  try {
    w.slates.push(welcomeSlate())
    const { added, now } = await previewAndKeep(w, 'welcome', SELF_OVERLAP, 'Draw the parts')
    const free = added.filter((n) => n.options.id !== 'r0-icon')
    for (const [i, a] of free.entries()) for (const b of free.slice(i + 1)) assert.ok(!overlaps(boxOf(a), boxOf(b)), `${a.options.text} is clear of ${b.options.text}`)
    for (const a of added) for (const page of now.nodes.filter((n) => n.options.id.startsWith('eco-'))) assert.ok(!overlaps(boxOf(a), boxOf(page)), `${a.options.text} is clear of ${page.options.id}`)
  } finally {
    await w.close()
  }
})

test("the welcome page's notes are protected: the model's changes to them are taken out, the rest of the plan kept", async () => {
  const slate = welcomeSlate()
  const guarded = protectedIds(slate)
  assert.ok(guarded.has('eco-page') && guarded.has('eco-chip-0') && guarded.has('eco-title'))
  assert.equal(protectedIds(plainSlate()).size, 0)
  // c12 plans: the chip resized and moved while drawing beside the page.
  const RESIZES_CHIPS = {
    message: 'URL shortener',
    operations: [
      { kind: 'update_nodes', target: { ids: ['eco-chip-0'] }, changes: { width: 280 } },
      { kind: 'add_nodes', count: 1, ids: ['us-client'], shape: 'roundedrectangle', text: 'Client', x: 2200, y: 100, width: 220, height: 80 },
      { kind: 'update_nodes', target: { ids: ['eco-chip-2', 'us-client'] }, changes: { x: 2200, y: 910 } },
      { kind: 'delete_nodes', target: { ids: ['eco-title'] } },
      { kind: 'arrange_nodes', target: { all: true }, layout: 'grid' },
    ],
  }
  const { plan, changes, refused } = protectedPagePlan(RESIZES_CHIPS, slate, { apply: apply(slate) })
  assert.equal(refused, false)
  assert.ok(changes.length >= 4, changes.join('\n'))
  const after = apply(slate)(plan).slate.nodes
  for (const node of slate.nodes) {
    const kept = after.find((n) => n.options.id === node.options.id)
    assert.ok(kept, `${node.options.id} is not deleted`)
    assert.deepEqual(boxOf(kept), boxOf(node), `${node.options.id} is not moved or resized`)
  }
  assert.ok(after.some((n) => n.options.id === 'us-client'), 'the drawing itself is kept')

  // A plan that asks only to change the page is refused, in words, through slates.applyOperations.
  const w = makeExecWorld()
  try {
    w.slates.push(welcomeSlate())
    const only = { message: 'Tidy', operations: [{ kind: 'update_nodes', target: { text: 'Slatebox fits', match: 'contains', all: true }, changes: { width: 400 } }] }
    assert.ok(apply(welcomeSlate())(only).report.operations[0].matched.includes('eco-title'), 'the selector names the title')
    await assert.rejects(w.registry.run(model, 'slates.applyOperations', { shareId: 'welcome', expectedRevision: 0, plan: only, userMessage: 'make the title smaller', mode: 'preview' }),
      { status: 409, code: 'edit_refused', message: /welcome page stays as it is/ })
    const mixed = await previewAndKeep(w, 'welcome', RESIZES_CHIPS, 'Draw the architecture of a URL shortener')
    for (const node of welcomeSlate().nodes) assert.deepEqual(boxOf(mixed.now.nodes.find((n) => n.options.id === node.options.id)), boxOf(node), `${node.options.id} kept as it was`)
    assert.equal(mixed.added.length, 1)
  } finally {
    await w.close()
  }
})

// TEST v2.12.3 kc3 walk, 2026-12-06 (run k390-3, chip 2): the model wrote an 18-note mind map one note per add_nodes,
// branches and their children interleaved in two columns, plus 18 lines = 36 operations. Spreading it with one
// update_nodes per moved note made 52 operations, past the engine's 50, so it was kept as drawn, 8 pairs overlapping.
const BIG_MIND_MAP = (() => {
  const operations = []
  const branch = (b, x, y) => operations.push({ kind: 'add_nodes', count: 1, ids: [`mm-b${b}`], shape: 'roundedrectangle', text: `Branch ${b}`, x, y, width: 200, height: 64, placement: { arrangement: 'row', gap: 48 } })
  const child = (b, c, x, y) => operations.push({ kind: 'add_nodes', count: 1, ids: [`mm-b${b}c${c}`], shape: 'rectangle', text: `Branch ${b} use ${c}`, x, y, width: 200, height: 56, placement: { arrangement: 'row', gap: 48 } })
  for (const [b, x, y] of [[1, 3986, 0], [2, 3986, 130], [3, 3986, 260], [4, 4774, 0], [5, 4774, 130], [6, 4774, 260]]) branch(b, x, y)
  for (const b of [1, 2, 3, 4, 5, 6]) for (const c of [1, 2]) child(b, c, b <= 3 ? 3986 : 4774, 76 + ((b - 1) % 3) * 130 + (c - 1) * 66)
  for (const b of [1, 2, 3, 4, 5, 6]) operations.push({ kind: 'connect_nodes', from: { ids: ['eco-chip-2'] }, to: { ids: [`mm-b${b}`] }, ids: [`mm-link-b${b}`] })
  for (const b of [1, 2, 3, 4, 5, 6]) for (const c of [1, 2]) operations.push({ kind: 'connect_nodes', from: { ids: [`mm-b${b}`] }, to: { ids: [`mm-b${b}c${c}`] }, ids: [`mm-link-b${b}c${c}`] })
  return { message: 'Mind map', operations }
})()

test('a big drawing written one note per operation is spread within the 50 operations a plan may hold', async () => {
  const slate = welcomeSlate()
  const ids = new Set(slate.nodes.map((n) => n.options.id))
  const newOf = (plan) => apply(slate)(plan).slate.nodes.filter((n) => !ids.has(n.options.id))
  const clashing = (nodes) => nodes.flatMap((a, i) => nodes.slice(i + 1).filter((b) => overlaps(boxOf(a), boxOf(b))).map((b) => [a.options.text, b.options.text]))
  assert.equal(BIG_MIND_MAP.operations.length, 36)
  assert.ok(clashing(newOf(BIG_MIND_MAP)).length >= 8, 'the failing case: as written, the notes overlap')
  const { plan, changes } = deOverlapPlan(BIG_MIND_MAP, slate, { apply: apply(slate) })
  assert.equal(changes.length, 1)
  assert.ok(plan.operations.length <= 50, `${plan.operations.length} operations`)
  const after = newOf(plan)
  assert.equal(after.length, 18)
  assert.deepEqual(clashing(after), [], 'no two notes of the drawing overlap')
  assert.deepEqual(deOverlapPlan(BIG_MIND_MAP, slate, { apply: apply(slate) }).plan, plan, 'the same input gives the same plan')
  // A note the plan places again later is moved after that, by an update_nodes at the end.
  const later = { ...BIG_MIND_MAP, operations: [...BIG_MIND_MAP.operations.slice(0, 18), { kind: 'update_nodes', target: { ids: ['mm-b1c2'] }, changes: { x: 3986, y: 142 } }] }
  const spread = deOverlapPlan(later, slate, { apply: apply(slate) })
  assert.equal(spread.changes.length, 1)
  assert.deepEqual(clashing(newOf(spread.plan)), [])
  assert.ok(spread.plan.operations.some((op, i) => i > 18 && op.kind === 'update_nodes' && op.target.ids[0] === 'mm-b1c2'))

  const w = makeExecWorld()
  try {
    w.slates.push(welcomeSlate())
    const { added, now } = await previewAndKeep(w, 'welcome', BIG_MIND_MAP, 'Draw a mind map of where Slatebox fits')
    assert.equal(added.length, 18)
    assert.deepEqual(clashing(added), [], 'kept with no two notes over each other')
    for (const a of added) for (const page of now.nodes.filter((n) => n.options.id.startsWith('eco-'))) assert.ok(!overlaps(boxOf(a), boxOf(page)), `${a.options.text} is clear of ${page.options.id}`)
  } finally {
    await w.close()
  }
})

test('a drawing made for a page of a design stays on that page, over what stands there', () => {
  const at = (options) => ({ options: { text: '', shape: 'rectangle', ...options }, relationships: { associations: [] } })
  const slate = { options: {}, nodes: [at({ id: 'page', xPos: 0, yPos: 0, width: 480, height: 672, page: { v: 1, unit: 'in', w: 5, h: 7 } }), at({ id: 'names', text: 'Wren', pageId: 'page', xPos: 30, yPos: 200, width: 420, height: 200 })] }
  const plan = { message: 'Drew two chairs.', operations: [{ kind: 'add_nodes', count: 1, ids: ['chairs'], x: 132, y: 255, width: 216, height: 162 }] }
  const lands = (pageId) => (one) => ({ slate: { ...slate, nodes: [...slate.nodes, at({ id: 'chairs', xPos: one.operations[0].x, yPos: one.operations[0].y, width: 216, height: 162, ...(pageId && { pageId }) })] }, materializedPlan: one, report: { operations: [{ changed: ['chairs'] }] } })
  assert.equal(besideBoardsPlan(plan, slate, { apply: lands('page') }).plan, plan)
  assert.equal(deOverlapPlan(plan, slate, { apply: lands('page') }).plan, plan)
  assert.notDeepEqual(besideBoardsPlan(plan, slate, { apply: lands(null) }).plan, plan, 'any other drawing goes beside the notes, as before')
})

test('a design is kept as it was drawn: a headline or a drawing wider than its page does not push the page away', () => {
  const piece = (id, text, x, y, width, height) => ({ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text, x, y, width, height, style: { backgroundColor: 'transparent', borderWidth: 0, groupId: 'design-page-group' } })
  const page = { kind: 'add_nodes', count: 1, ids: ['design-page'], shape: 'rectangle', text: '', x: 0, y: 0, width: 480, height: 672, style: { backgroundColor: '#f5cf2f', borderWidth: 0, role: 'background', groupId: 'design-page-group' } }
  const plan = { message: 'An invitation.', operations: [page, piece('sun', '', -40, 300, 560, 420), piece('names', 'Maximiliana Wolfeschlegelsteinhausen', 4.4, 3.1, 484, 179), piece('day', 'June 19 at 4 pm', 16.6, 523.2, 180, 48)] }
  assert.equal(deOverlapPlan(plan, plainSlate(), { apply: apply(plainSlate()) }).plan, plan)
  // as it is saved where the studio is on (design/runs.mjs): its parts in no group, each on its page by the page's id
  const [{ input: { plan: saved } }] = writesFor({ label: 'invitation', message: 'An invitation' }, plan.operations, { nodes: [], revision: 0 }, 'S', { pages: true })
  assert.ok(saved.operations.slice(1).every(({ style }) => style.design?.page === saved.operations[0].ids[0] && !style.groupId))
  assert.equal(deOverlapPlan(saved, plainSlate(), { apply: apply(plainSlate()) }).plan, saved)
  // another drawing's notes, in no page's group, are spread as before
  const loose = { ...plan, operations: plan.operations.map((op) => ({ ...op, style: { backgroundColor: op.style.backgroundColor } })) }
  assert.notDeepEqual(deOverlapPlan(loose, plainSlate(), { apply: apply(plainSlate()) }).plan, loose)
})
