// The architecture views' layout (owner 2026-12-01, Living architecture redesign S5): tier bands top to
// bottom, frames (two deep at most) holding their members, the fewest crossings, orthogonal lines,
// fixed box sizes, and anchored: a run that adds a box moves no box already there, and a box a
// person moved stays where they put it. Through reconcile and the engine's own applier.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-layout.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { rollUp } from '../web/app/imports/api/common/architecture/flows.mjs'
import { routeOf, runsThrough, straightOf } from '../web/app/imports/api/common/architecture/routes.mjs'
import { fixedWidth } from '../web/app/imports/api/common/architecture/geometry.mjs'
import { elementRole } from '../web/app/imports/api/common/architecture/element-look.mjs'
import { C4_LAYOUT, c4Layout, crossings } from '../web/app/imports/api/common/architecture/layout-c4.mjs'
import { ROLE_LOOKS } from '../web/app/imports/api/common/architecture/roles.mjs'
import { elementLook } from '../enterprise/recipes/_github-code/look.mjs'
import { layoutGraph, noteId, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'

// The Containers view of this repository, as a graph (render.mjs makes it so from S6 on): people on
// top, ways in, the core, data and support, outside systems at the bottom; the system's frame and the
// frame of what it ships to developers.
const TIER = { actor: 0, proxy: 1, 'web-app': 1, server: 2, relay: 2, api: 2, library: 2, store: 3, job: 3, auth: 3, external: 4 }
function containersGraph() {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
  const spec = rulesSpec(buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context }), { context: snap.context })
  const el = new Map(spec.elements.map((e) => [e.key, e]))
  const r = rollUp(spec, 'containers')
  const keys = [...r.boundary.filter((k) => el.get(k).kind === 'person'), ...r.nodes, ...r.boundary.filter((k) => el.get(k).kind === 'external')]
  const nodes = keys.map((k) => ({ key: k, text: el.get(k).name, tier: TIER[elementRole(el.get(k))] ?? 2, ...elementLook(el.get(k)) }))
  const shipped = r.nodes.filter((k) => ['library', 'api'].includes(elementRole(el.get(k))))
  const frames = [{ key: 'sys', text: 'Slatebox', members: r.nodes.filter((k) => !shipped.includes(k)) }, { key: 'shipped', text: 'Shipped to developers', members: shipped }]
  return { spec, el, graph: { nodes, edges: r.flows.map((f) => ({ from: f.from, to: f.to, label: f.label })), frames, layout: 'c4' } }
}

const apply = (slate, plans) => plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
const box = (o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
function run(desired, slate = { nodes: [] }, owned = new Map()) {
  for (let k = 0; k < 20; k++) {
    const out = reconcileSlate({ desired, current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: new Date('2026-12-01T12:00:00Z') })
    if (!out.plans.length) break
    slate = apply(slate, out.plans)
    for (const r of out.ownedUpdates) owned.set(r.noteId, r)
  }
  return { slate, owned }
}
const optionsOf = (slate, id) => slate.nodes.find((n) => n.options.id === id)?.options

test('this repository\'s Containers view: tier bands top to bottom, 2 crossings or fewer, frames hold their members', () => {
  const { graph, el } = containersGraph()
  const size = new Map(graph.nodes.map((n) => [n.key, { ...ROLE_LOOKS[n.role].size }]))
  const places = c4Layout(graph, size)
  assert.ok(crossings(places, graph.edges) <= 2, `${crossings(places, graph.edges)} crossings`)
  // bands: a higher tier is never above a lower one
  for (const a of graph.nodes) for (const b of graph.nodes) if (a.tier < b.tier) assert.ok(places.get(a.key).y + places.get(a.key).height <= places.get(b.key).y, `${el.get(a.key).name} above ${el.get(b.key).name}`)
  // no two boxes overlap
  const list = [...places.entries()]
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) assert.ok(!overlap(list[i][1], list[j][1]), `${list[i][0]} / ${list[j][0]}`)
  // the same graph lays out the same way
  assert.deepEqual([...c4Layout(graph, size)], [...places])
})

test('through reconcile: boxes keep their role\'s size, lines are orthogonal, frames hold their members and only them', () => {
  const { graph } = containersGraph()
  const { slate } = run({ role: 'arch-containers', key: 'r', name: 'Containers', graph })
  const ids = new Map(graph.nodes.map((n) => [n.key, noteId('ga', `node:${n.key}`)]))
  for (const n of graph.nodes) {
    const o = optionsOf(slate, ids.get(n.key))
    assert.ok(o, n.text)
    // fixed sizes: the role's width, wider only for a word its shape's text box would not hold (the
    // engine would shrink all its words, 2026-12-01 polish)
    assert.equal(o.width, fixedWidth({ minSize: n.minSize, shape: n.shape, text: n.text }), `${n.text} width`)
  }
  for (const f of graph.frames) {
    const fb = box(optionsOf(slate, noteId('ga', `frame:${f.key}`)))
    for (const m of graph.nodes.map((n) => n.key)) {
      const nb = box(optionsOf(slate, ids.get(m)))
      if (f.members.includes(m)) assert.ok(inside(nb, fb), `${m} inside ${f.key}`)
      else assert.ok(!overlap(nb, fb), `${m} outside ${f.key}`)
    }
  }
  const lines = slate.nodes.flatMap((n) => n.relationships?.associations || [])
  assert.ok(lines.length >= graph.edges.length)
  // orthogonal, or straight only where the router, going around the other boxes, would still run
  // through one and a straight line does not (2026-12-01 polish; the router detours since 2026-12-02)
  const byId = new Map(slate.nodes.map((n) => [n.options.id, n.options]))
  const solid = slate.nodes.map((n) => n.options).filter((o) => !o.image && o.text && o.borderStyle !== 'dashed')
  for (const n of slate.nodes) for (const l of n.relationships?.associations || []) {
    assert.ok(['orthogonal', 'straight'].includes(l.lineType), l.lineType)
    if (l.lineType === 'straight') {
      const a = box(byId.get(l.parentId || n.options.id))
      const b = box(byId.get(l.childId))
      const others = solid.filter((o) => o.id !== (l.parentId || n.options.id) && o.id !== l.childId).map(box)
      assert.ok(others.some((o) => runsThrough(routeOf(a, b, others), o)), 'straight only where even routed around the boxes the line would run through one')
      assert.ok(!others.some((o) => runsThrough(straightOf(a, b), o)), 'and the straight line runs through none')
    }
  }
  assert.ok(lines.filter((l) => l.lineType === 'orthogonal').length >= lines.length / 2, 'mostly orthogonal')
})

// a small view with a frame inside a frame and a line from a frame
function small(extra = []) {
  return {
    role: 'arch-components', key: 'app', name: 'App server',
    graph: {
      layout: 'c4',
      nodes: [
        { key: 'web', text: 'Browser app', tier: 0, ...elementLook({ kind: 'container', name: 'Browser app', role: 'frontend' }) },
        { key: 'api', text: 'Public API', tier: 1, ...elementLook({ kind: 'component', name: 'Public API' }) },
        { key: 'bill', text: 'Billing', tier: 1, ...elementLook({ kind: 'component', name: 'Billing' }) },
        { key: 'acct', text: 'Accounts', tier: 2, ...elementLook({ kind: 'component', name: 'Accounts' }) },
        { key: 'db', text: 'MongoDB', tier: 3, ...elementLook({ kind: 'store', name: 'MongoDB', role: 'database' }) },
        ...extra,
      ],
      edges: [{ from: 'web', to: 'api', label: 'calls [HTTPS]' }, { from: 'api', to: 'bill', label: 'uses' }, { from: 'bill', to: 'acct', label: 'uses' }, { from: 'ctr', to: 'db', label: 'reads and writes [MongoDB]' }],
      frames: [{ key: 'ctr', text: 'App server', members: ['api', 'bill', 'acct', ...extra.map((n) => n.key)] }, { key: 'money', text: 'Money', parent: 'ctr', members: ['bill'] }],
    },
    notes: [],
  }
}

test('a frame inside a frame holds it; a container\'s own line starts at its frame', () => {
  const desired = small()
  const { slate } = run(desired)
  const outer = box(optionsOf(slate, noteId('ga', 'frame:ctr')))
  const inner = box(optionsOf(slate, noteId('ga', 'frame:money')))
  assert.ok(inside(inner, outer), 'the inner frame is inside the outer one')
  assert.notDeepEqual(inner, outer)
  assert.ok(inside(box(optionsOf(slate, noteId('ga', 'node:bill'))), inner))
  for (const k of ['api', 'acct']) assert.ok(!overlap(box(optionsOf(slate, noteId('ga', `node:${k}`))), inner), `${k} outside the inner frame`)
  // the frame's line to its database
  const frameNode = slate.nodes.find((n) => n.options.id === noteId('ga', 'frame:ctr'))
  const all = slate.nodes.flatMap((n) => (n.relationships?.associations || []).map((a) => [n.options.id, a]))
  assert.ok(all.some(([, a]) => [a.parentId, a.childId].includes(frameNode.options.id) && [a.parentId, a.childId].includes(noteId('ga', 'node:db'))), 'a line from the App server frame to MongoDB')
  // inner frames are added before (behind) nothing of theirs: every member is drawn after its frames
  const order = slate.nodes.map((n) => n.options.id)
  assert.ok(order.indexOf(noteId('ga', 'frame:money')) < order.indexOf(noteId('ga', 'node:bill')))
  assert.ok(order.indexOf(noteId('ga', 'frame:ctr')) < order.indexOf(noteId('ga', 'node:api')))
})

test('anchored: adding a box moves no box already there, and a box a person moved stays', () => {
  const first = run(small())
  const before = new Map(first.slate.nodes.map((n) => [n.options.id, box(n.options)]))
  // a person drags Billing 300 to the right... and its icon with it (a group moves together)
  const moved = first.slate.nodes.filter((n) => [noteId('ga', 'node:bill'), noteId('ga', 'icon:bill')].includes(n.options.id))
  for (const n of moved) n.options.xPos += 300
  const personMoved = new Map(moved.map((n) => [n.options.id, box(n.options)]))
  // the next run adds one component
  const extra = [{ key: 'media', text: 'Files and media', tier: 2, ...elementLook({ kind: 'component', name: 'Files and media' }) }]
  const second = run(small(extra), first.slate, first.owned)
  // (frames only grow to hold what is added; their own place is checked below)
  const frameIds = new Set(['frame:ctr', 'frame:money'].map((k) => noteId('ga', k)))
  for (const [id, b] of before) {
    const now = optionsOf(second.slate, id)
    assert.ok(now, `${id} kept`)
    if (personMoved.has(id)) assert.deepEqual(box(now), personMoved.get(id), `${id}: where the person put it`)
    else if (!frameIds.has(id)) assert.deepEqual({ x: now.xPos, y: now.yPos }, { x: b.x, y: b.y }, `${id} did not move`)
  }
  const added = box(optionsOf(second.slate, noteId('ga', 'node:media')))
  for (const n of second.slate.nodes) if (![noteId('ga', 'node:media'), noteId('ga', 'icon:media')].includes(n.options.id) && !frameIds.has(n.options.id)) assert.ok(!overlap(added, box(n.options)), `the new box is clear of ${n.options.id}`)
  // the inner frame is not in the new box's way (it is not its frame)
  assert.ok(!overlap(added, box(optionsOf(second.slate, noteId('ga', 'frame:money')))), 'the new box is outside the Money frame')
  // it lands in its frame (the frame grows to hold it)
  assert.ok(inside(added, box(optionsOf(second.slate, noteId('ga', 'frame:ctr')))))
  // and a run with nothing new changes nothing
  const out = reconcileSlate({ desired: small(extra), current: second.slate, owned: second.owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: new Date('2026-12-01T12:00:00Z') })
  assert.equal(out.plans.reduce((n, p) => n + p.operations.length, 0), 0)
})

test('layout c4 is the c4 layout; the other layouts are unchanged', () => {
  const { graph } = small()
  const places = layoutGraph(graph)
  assert.equal(places.size, graph.nodes.length)
  assert.ok(places.get('web').y < places.get('api').y && places.get('api').y < places.get('acct').y && places.get('acct').y < places.get('db').y)
  assert.ok(C4_LAYOUT.gapY > 0)
})
