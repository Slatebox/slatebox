// Writing to slates without losing people's edits (enterprise/server/recipes/reconcile.mjs and
// ownership.mjs): the catalog's R1–R6, each a test, against the real engine's applier.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { noteId, connectorId, reconcileSlate, reconcileBoard, matchNewItems, layoutGraph, NOTE_ID_PATTERN } from '../enterprise/server/recipes/reconcile.mjs'
import { touchedSince, flipTouched } from '../enterprise/server/recipes/ownership.mjs'

const apply = (slate, plans) => plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
const node = (slate, id) => slate.nodes.find((n) => n.options.id === id)
const graph = (nodes, edges = []) => ({ role: 'map', key: '', name: 'Service map', graph: { nodes, edges, layout: 'layered' } })
const own = (rows) => new Map(rows.map((r) => [r.noteId, r]))
const run = (desired, current, owned = new Map(), extra = {}) => reconcileSlate({ desired, current, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', ...extra })

test('R1: ids come from keys, and fit the note id pattern', () => {
  const id = noteId('ga', 'service:api')
  assert.match(id, /^ga_[a-z2-7]{12}$/)
  assert.match(id, NOTE_ID_PATTERN)
  assert.equal(noteId('ga', 'service:api'), id)
  assert.notEqual(noteId('ga', 'service:web'), id)
  assert.equal(connectorId('a', 'b'), 'a->b')
})

test('a first build adds notes and lines; a second identical run changes nothing', () => {
  const desired = graph([{ key: 'api', text: 'api' }, { key: 'db', text: 'db' }, { key: 'web', text: 'web' }], [{ from: 'web', to: 'api' }, { from: 'api', to: 'db', label: 'reads' }])
  const first = run(desired, { nodes: [] })
  assert.equal(first.stats.added, 3)
  const slate = apply({ nodes: [] }, first.plans)
  assert.equal(slate.nodes.length, 3)
  const api = node(slate, noteId('ga', 'node:api'))
  assert.equal(api.relationships.associations[0].childId, noteId('ga', 'node:db'))
  const second = run(desired, slate, own(first.ownedUpdates))
  assert.equal(second.plans.length, 0)
  assert.equal(second.stats.unchanged, 3)
})

test('R2: notes a person moved stay where they put them; new notes go near the recipe\'s, clear of all notes', () => {
  const d1 = graph([{ key: 'api', text: 'api' }, { key: 'db', text: 'db' }], [{ from: 'api', to: 'db' }])
  const first = run(d1, { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  const apiId = noteId('ga', 'node:api')
  // a person drags the whole map 2000 px right
  slate = apply(slate, [{ message: 'move', operations: slate.nodes.map((n) => ({ kind: 'update_nodes', target: { ids: [n.options.id] }, changes: { x: n.options.xPos + 2000 } })) }])
  const moved = node(slate, apiId).options.xPos
  const d2 = graph([{ key: 'api', text: 'api' }, { key: 'db', text: 'db' }, { key: 'cache', text: 'cache' }], [{ from: 'api', to: 'db' }, { from: 'api', to: 'cache' }])
  const second = run(d2, slate, own(first.ownedUpdates))
  assert.ok(second.plans[0].operations.every((op) => op.kind !== 'update_nodes' || !('x' in op.changes)), 'never moves a placed note')
  slate = apply(slate, second.plans)
  assert.equal(node(slate, apiId).options.xPos, moved)
  const cache = node(slate, noteId('ga', 'node:cache')).options
  assert.ok(cache.xPos > 1500, 'the new note follows the moved map')
  for (const other of slate.nodes.filter((n) => n.options.id !== cache.id)) {
    const o = other.options
    const apart = cache.xPos >= o.xPos + o.width || o.xPos >= cache.xPos + cache.width || cache.yPos >= o.yPos + o.height || o.yPos >= cache.yPos + cache.height
    assert.ok(apart, 'clear of every note')
  }
})

test('R3: a note a person retexted is theirs: never changed or deleted again', () => {
  const d1 = graph([{ key: 'api', text: 'api' }, { key: 'db', text: 'db' }])
  const first = run(d1, { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  const apiId = noteId('ga', 'node:api')
  slate = apply(slate, [{ message: 'person', operations: [{ kind: 'update_nodes', target: { ids: [apiId] }, changes: { text: 'API (owned by payments)' } }] }])
  const touched = touchedSince([{ slateId: 's1', revision: 2, actor: { kind: 'person', userId: 'ana' }, properties: [[apiId, 'text']] }], 's1', 1, 'recipe:i1')
  const owned = own(first.ownedUpdates)
  // the source renames it and later drops it: the person's note is left, with one comment
  const d2 = graph([{ key: 'api', text: 'api-gateway' }, { key: 'db', text: 'db' }])
  const second = run(d2, slate, owned, { touched })
  assert.equal(second.plans.length, 0)
  assert.equal(second.stats.keptByPerson, 1)
  assert.equal(owned.get(apiId).owner, 'person')
  const third = run(graph([{ key: 'db', text: 'db' }]), slate, owned, { source: 'acme/api @ abc1234' })
  assert.equal(third.plans.length, 0)
  assert.deepEqual(third.comments, [{ noteId: apiId, text: 'Removed from acme/api @ abc1234.' }])
})

test('moves and resizes never change whose a note is', () => {
  const touched = touchedSince([{ slateId: 's1', revision: 5, actor: { kind: 'person' }, properties: [['n1', 'x'], ['n1', 'y'], ['n1', 'width']] }], 's1', 4, 'recipe:i1')
  const owned = own([{ noteId: 'n1', key: 'node:a', owner: 'recipe', kind: 'note' }])
  const { changed } = flipTouched(owned, touched, new Set(['n1']))
  assert.equal(changed.length, 0)
  assert.equal(owned.get('n1').owner, 'recipe')
})

test('the recipe\'s own saves are not a person\'s edits', () => {
  const touched = touchedSince([{ slateId: 's1', revision: 5, actor: { kind: 'agent', tokenId: 'recipe:i1' }, properties: [['n1', 'text']] }], 's1', 4, 'recipe:i1')
  assert.equal(touched.size, 0)
})

test('a note a person deleted is not made again', () => {
  const d = graph([{ key: 'api', text: 'api' }, { key: 'db', text: 'db' }])
  const first = run(d, { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  const dbId = noteId('ga', 'node:db')
  slate = apply(slate, [{ message: 'person', operations: [{ kind: 'delete_nodes', target: { ids: [dbId] } }] }])
  const owned = own(first.ownedUpdates)
  const second = run(d, slate, owned)
  assert.equal(second.plans.length, 0)
  assert.equal(owned.get(dbId).owner, 'person')
})

test('R4: a locked note is pinned', () => {
  const d1 = graph([{ key: 'api', text: 'api' }])
  const first = run(d1, { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  const apiId = noteId('ga', 'node:api')
  slate = apply(slate, [{ message: 'lock', operations: [{ kind: 'update_nodes', target: { ids: [apiId] }, changes: { locked: true } }] }])
  const second = run(graph([{ key: 'api', text: 'api v2' }]), slate, own(first.ownedUpdates))
  assert.equal(second.plans.length, 0)
  assert.equal(second.stats.keptByPerson, 1)
  const third = run(graph([]), slate, own(first.ownedUpdates))
  assert.equal(third.plans.length, 0, 'not deleted either')
})

test('R5: what the source dropped goes when it is the recipe\'s; lines go with it', () => {
  const d1 = graph([{ key: 'api', text: 'api' }, { key: 'db', text: 'db' }, { key: 'old', text: 'old' }], [{ from: 'api', to: 'db' }, { from: 'api', to: 'old' }])
  const first = run(d1, { nodes: [] })
  const slate = apply({ nodes: [] }, first.plans)
  const owned = own(first.ownedUpdates)
  const second = run(graph([{ key: 'api', text: 'api' }, { key: 'db', text: 'db' }], [{ from: 'api', to: 'db' }]), slate, owned)
  const after = apply(slate, second.plans)
  assert.equal(after.nodes.length, 2)
  assert.equal(node(after, noteId('ga', 'node:api')).relationships.associations.length, 1)
  assert.ok(second.ownedRemovals.includes(noteId('ga', 'node:old')))
})

test('incremental runs remove only what gone names', () => {
  const d1 = graph([{ key: 'a', text: 'a' }, { key: 'b', text: 'b' }, { key: 'c', text: 'c' }])
  const first = run(d1, { nodes: [] })
  const slate = apply({ nodes: [] }, first.plans)
  const second = run(graph([{ key: 'a', text: 'a!' }]), slate, own(first.ownedUpdates), { gone: ['b'] })
  const after = apply(slate, second.plans)
  assert.deepEqual(after.nodes.map((n) => n.options.text).sort(), ['a!', 'c'])
})

test('R6: notes people added are invisible; selectors are always ids', () => {
  const d = graph([{ key: 'api', text: 'api' }])
  let slate = apply({ nodes: [] }, [{ message: 'person', operations: [{ kind: 'add_nodes', count: 1, ids: ['mine'], shape: 'rectangle', text: 'api', x: 0, y: 0, width: 150, height: 70 }] }])
  const first = run(d, slate)
  slate = apply(slate, first.plans)
  const second = run(graph([]), slate, own(first.ownedUpdates))
  for (const plan of [...first.plans, ...second.plans]) for (const op of plan.operations) {
    for (const sel of [op.target, op.from, op.to].filter(Boolean)) {
      assert.ok(Array.isArray(sel.ids) && !sel.text, 'ids only')
      assert.ok(!sel.ids.includes('mine'))
    }
  }
  assert.equal(apply(slate, second.plans).nodes.map((n) => n.options.id).join(), 'mine')
})

test('frames are drawn around their members; legend notes sit above', () => {
  const desired = { role: 'map', key: '', name: 'Map', graph: { nodes: [{ key: 'a', text: 'a' }, { key: 'b', text: 'b' }], edges: [], frames: [{ key: 'core', text: 'Core', members: ['a', 'b'] }], layout: 'layered' }, notes: [{ key: 'legend', text: 'Synced from acme/api @ abc1234' }] }
  const first = run(desired, { nodes: [] })
  const slate = apply({ nodes: [] }, first.plans)
  const frame = node(slate, noteId('ga', 'frame:core')).options
  for (const key of ['a', 'b']) {
    const n = node(slate, noteId('ga', `node:${key}`)).options
    assert.ok(n.xPos >= frame.xPos && n.yPos >= frame.yPos && n.xPos + n.width <= frame.xPos + frame.width && n.yPos + n.height <= frame.yPos + frame.height)
  }
  const legend = node(slate, noteId('ga', 'note:legend')).options
  assert.ok(legend.yPos < frame.yPos)
})

test('a frame is added before its members, so it is drawn behind them (kept suggestions are never hidden)', () => {
  const desired = { role: 'index', key: 'index', name: 'Project index', graph: { nodes: [{ key: 'a', text: 'Roadmap' }, { key: 'b', text: 'Checkout' }], edges: [], frames: [{ key: 'root', text: 'In this project', members: ['a', 'b'] }], layout: 'grid' } }
  const first = run(desired, { nodes: [] })
  const adds = first.plans.flatMap((p) => p.operations).filter((op) => op.kind === 'add_nodes').map((op) => op.ids[0])
  assert.equal(adds[0], noteId('ga', 'frame:root'), 'the frame comes first')
  const slate = apply({ nodes: [] }, first.plans)
  const order = slate.nodes.map((n) => n.options.id)
  for (const key of ['a', 'b']) assert.ok(order.indexOf(noteId('ga', 'frame:root')) < order.indexOf(noteId('ga', `node:${key}`)), `${key} is drawn above the frame`)
})

test('a new member of a frame already on the slate lands inside it, and the frame grows to hold it; nothing else moves', () => {
  const frame = (members) => ({ role: 'index', key: 'index', name: 'Project index', graph: { nodes: members.map((k) => ({ key: k, text: `Slate ${k}` })), edges: [], frames: [{ key: 'root', text: 'In this project', members }], layout: 'grid' } })
  const first = run(frame(['a', 'b', 'c', 'd']), { nodes: [] })
  let slate = apply({ nodes: [] }, first.plans)
  const before = Object.fromEntries(slate.nodes.map((n) => [n.options.id, [n.options.xPos, n.options.yPos]]))
  // newest first: the new slate is first in the grid, where an old note already is
  const second = run(frame(['e', 'a', 'b', 'c', 'd']), slate, own(first.ownedUpdates))
  slate = apply(slate, second.plans)
  const f = node(slate, noteId('ga', 'frame:root')).options
  const e = node(slate, noteId('ga', 'node:e')).options
  assert.ok(e.xPos >= f.xPos && e.yPos >= f.yPos && e.xPos + e.width <= f.xPos + f.width && e.yPos + e.height <= f.yPos + f.height, `the new note is inside the frame: ${JSON.stringify([e.xPos, e.yPos, e.width, e.height])} in ${JSON.stringify([f.xPos, f.yPos, f.width, f.height])}`)
  for (const key of ['a', 'b', 'c', 'd']) {
    const id = noteId('ga', `node:${key}`)
    const n = node(slate, id).options
    assert.deepEqual([n.xPos, n.yPos], before[id], `${key} did not move`)
    assert.ok(n.xPos >= f.xPos && n.yPos >= f.yPos && n.xPos + n.width <= f.xPos + f.width && n.yPos + n.height <= f.yPos + f.height, `${key} is still inside`)
    const apart = e.xPos >= n.xPos + n.width || n.xPos >= e.xPos + e.width || e.yPos >= n.yPos + n.height || n.yPos >= e.yPos + e.height
    assert.ok(apart, `the new note is clear of ${key}`)
  }
  const order = slate.nodes.map((n) => n.options.id)
  assert.ok(order.indexOf(noteId('ga', 'frame:root')) < order.indexOf(noteId('ga', 'node:e')), 'drawn above the frame')
  // the frame only grows downward (or wider to the right): never up or to the left, over a neighbor
  const f0 = node(apply({ nodes: [] }, first.plans), noteId('ga', 'frame:root')).options
  assert.deepEqual([f.xPos, f.yPos], [f0.xPos, f0.yPos], 'its corner stays where it was')
  // a packed frame: one more member each run keeps landing below, inside its width
  let packed = slate
  let owned = own([...first.ownedUpdates, ...second.ownedUpdates])
  const members = ['e', 'a', 'b', 'c', 'd']
  for (const k of ['f', 'g', 'h', 'i', 'j', 'k']) {
    members.unshift(k)
    const next = run(frame([...members]), packed, owned)
    packed = apply(packed, next.plans)
    owned = own([...owned.values(), ...next.ownedUpdates])
    const fr = node(packed, noteId('ga', 'frame:root')).options
    const added = node(packed, noteId('ga', `node:${k}`)).options
    assert.deepEqual([fr.xPos, fr.yPos], [f0.xPos, f0.yPos], `${k}: the frame never moves up or left`)
    assert.ok(added.xPos >= fr.xPos && added.xPos + added.width <= fr.xPos + fr.width && added.yPos >= fr.yPos && added.yPos + added.height <= fr.yPos + fr.height, `${k} is inside the frame`)
  }
  // a frame a person locked is never grown
  const locked = apply(apply({ nodes: [] }, first.plans), [{ message: 'lock', operations: [{ kind: 'update_nodes', target: { ids: [noteId('ga', 'frame:root')] }, changes: { locked: true } }] }])
  const third = run(frame(['e', 'a', 'b', 'c', 'd']), locked, own(first.ownedUpdates))
  assert.ok(!third.plans.flatMap((p) => p.operations).some((op) => op.kind === 'update_nodes' && op.target.ids.includes(noteId('ga', 'frame:root'))), 'a locked frame stays as it is')
})

test('a waiting suggestion is not proposed twice; a discarded one is proposed again', () => {
  const d = graph([{ key: 'a', text: 'a' }])
  const first = run(d, { nodes: [] })
  const id = noteId('ga', 'node:a')
  const owned = own(first.ownedUpdates.map((r) => ({ ...r, pending: true })))
  const waiting = run(d, { nodes: [] }, owned, { waiting: new Set([id]) })
  assert.equal(waiting.plans.length, 0)
  const discarded = run(d, { nodes: [] }, owned)
  assert.equal(discarded.stats.added, 1)
})

test('plans hold at most 50 operations', () => {
  const nodes = Array.from({ length: 130 }, (_, k) => ({ key: `n${k}`, text: `n${k}` }))
  const result = run(graph(nodes), { nodes: [] })
  assert.equal(result.plans.length, 3)
  assert.ok(result.plans.every((p) => p.operations.length <= 50))
})

test('layouts are deterministic and layered by dependency', () => {
  const g = { nodes: [{ key: 'a', text: 'a' }, { key: 'b', text: 'b' }, { key: 'c', text: 'c' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }], layout: 'layered' }
  const one = layoutGraph(g)
  assert.deepEqual([...layoutGraph(g)], [...one])
  assert.ok(one.get('a').y < one.get('b').y && one.get('b').y < one.get('c').y)
})

test('boards: cards added, renamed, moved and removed; a card a person moved is theirs', () => {
  const desired = { key: 'changes', component: 'team-board', title: 'What changed', lanes: [{ key: 'new', label: 'New' }, { key: 'done', label: 'Done' }], cards: [{ key: 'pr1', label: 'PR 1', lane: 'new' }, { key: 'pr2', label: 'PR 2', lane: 'new' }] }
  const first = reconcileBoard({ desired, current: { lanes: [], cards: [] }, instanceId: 'i1', slateId: 's1' })
  assert.deepEqual(first.edits.map((e) => e.kind), ['add_lane', 'add_lane', 'add_card', 'add_card'])
  const after = { lanes: [{ id: 'l1', label: 'New' }, { id: 'l2', label: 'Done' }], cards: [{ id: 'c1', label: 'PR 1', laneId: 'l1' }, { id: 'c2', label: 'PR 2', laneId: 'l1' }] }
  const made = matchNewItems(first.edits, { lanes: [], cards: [] }, after)
  assert.deepEqual(made.map((m) => m.key), ['lane:new', 'lane:done', 'card:pr1', 'card:pr2'])
  const rows = made.map((m) => ({ noteId: m.id, key: m.key, kind: m.kind, owner: 'recipe', hash: 'x' }))
  const owned = own(rows)
  const touched = new Map([['c2', new Set(['lane'])]])
  const next = reconcileBoard({ desired: { ...desired, cards: [{ key: 'pr1', label: 'PR 1 (merged)', lane: 'done' }, { key: 'pr2', label: 'PR 2', lane: 'done' }] }, current: after, owned, touched, instanceId: 'i1', slateId: 's1' })
  assert.deepEqual(next.edits, [{ kind: 'rename_card', card: 'c1', label: 'PR 1 (merged)' }, { kind: 'move_card', card: 'c1', lane: 'l2' }])
  assert.equal(next.stats.keptByPerson, 1)
  const gone = reconcileBoard({ desired: { ...desired, cards: [] }, current: after, owned, instanceId: 'i1', slateId: 's1' })
  assert.deepEqual(gone.edits, [{ kind: 'remove_card', card: 'c1' }])
})

test('a board the recipe just added: its component\'s empty lanes are renamed to the recipe\'s, the rest removed (a board holds at most five)', () => {
  const current = { lanes: ['To do', 'Doing', 'Review', 'Done', "Won't do"].map((label, k) => ({ id: `l${k}`, label })), cards: [] }
  const desired = { key: 'changes', lanes: [{ key: 'this-week', label: 'This week' }, { key: 'last-week', label: 'Last week' }, { key: 'earlier', label: 'Earlier' }], cards: [{ key: 'c1', label: 'api now uses ledger', lane: 'this-week' }] }
  const out = reconcileBoard({ desired, current, instanceId: 'i1', slateId: 's1' })
  assert.deepEqual(out.edits.map((e) => [e.kind, e.lane ?? null, e.label ?? null]), [
    ['rename_lane', 'l0', 'This week'], ['rename_lane', 'l1', 'Last week'], ['rename_lane', 'l2', 'Earlier'],
    ['remove_lane', 'l3', null], ['remove_lane', 'l4', null],
    ['add_card', 'l0', 'api now uses ledger'],
  ])
  assert.equal(out.edits.filter((e) => e.kind === 'add_lane').length, 0)
  // Once the recipe keeps its lanes, a lane a person adds is theirs: never renamed or removed.
  const kept = new Map(['l0', 'l1', 'l2'].map((id, k) => [id, { noteId: id, key: `lane:${desired.lanes[k].key}`, kind: 'lane', owner: 'recipe' }]))
  const later = { lanes: [{ id: 'l0', label: 'This week' }, { id: 'l1', label: 'Last week' }, { id: 'l2', label: 'Earlier' }, { id: 'p1', label: 'Parked' }], cards: [] }
  const again = reconcileBoard({ desired: { ...desired, cards: [] }, current: later, owned: kept, instanceId: 'i1', slateId: 's1' })
  assert.deepEqual(again.edits, [])
})

test('a line the recipe drew stays its own while it is on the slate: when the source moves an edge, the old line goes', () => {
  const first = run(graph([{ key: 'a', text: 'a' }, { key: 'b', text: 'b' }, { key: 'c', text: 'c' }], [{ from: 'a', to: 'c' }]), { nodes: [] })
  const slate = apply({ nodes: [] }, first.plans)
  const owned = own(first.ownedUpdates)
  const oldLine = connectorId(noteId('ga', 'node:a'), noteId('ga', 'node:c'))
  // the source now hangs c off b
  const second = run(graph([{ key: 'a', text: 'a' }, { key: 'b', text: 'b' }, { key: 'c', text: 'c' }], [{ from: 'b', to: 'c' }]), slate, owned)
  assert.ok(!second.ownedUpdates.some((r) => r.noteId === oldLine && r.owner === 'person'), 'the line was not taken for a person\'s')
  assert.ok(second.ownedRemovals.includes(oldLine))
  const after = apply(slate, second.plans)
  const lines = after.nodes.flatMap((n) => (n.relationships?.associations || []).map((x) => `${x.parentId || n.options.id}->${x.childId}`))
  assert.deepEqual(lines, [connectorId(noteId('ga', 'node:b'), noteId('ga', 'node:c'))])
  // a line a person removed is theirs: not drawn again
  const removed = apply(slate, [{ message: 'x', operations: [{ kind: 'disconnect_nodes', from: { ids: [noteId('ga', 'node:a')] }, to: { ids: [noteId('ga', 'node:c')] } }] }])
  const third = run(graph([{ key: 'a', text: 'a' }, { key: 'b', text: 'b' }, { key: 'c', text: 'c' }], [{ from: 'a', to: 'c' }]), removed, own(first.ownedUpdates))
  assert.equal(third.plans.length, 0)
  assert.ok(third.ownedUpdates.some((r) => r.noteId === oldLine && r.owner === 'person'))
})

// Dogfood 2026-11-30: Living architecture's module graph drew line labels (import counts, protocols)
// over notes: a line that spans rows has its middle, where its label sits, on a note in a middle row.
test('layered layout: no line label sits on a note other than its own line\'s ends', async () => {
  const { layoutGraph, labelBox } = await import('../enterprise/server/recipes/reconcile.mjs')
  const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map((key) => ({ key, text: `module ${key}` }))
  const edges = [
    { from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' },
    { from: 'a', to: 'c', label: '12' }, { from: 'a', to: 'd', label: '7' }, { from: 'b', to: 'd', label: 'http' },
    { from: 'a', to: 'e' }, { from: 'e', to: 'f' }, { from: 'a', to: 'f', label: '3' },
  ]
  const graph = { layout: 'layered', nodes, edges }
  const places = layoutGraph(graph)
  const hit = (box, at) => box.x < at.x + at.width && at.x < box.x + box.width && box.y < at.y + at.height && at.y < box.y + box.height
  for (const e of edges.filter((x) => x.label)) {
    const box = labelBox(places.get(e.from), places.get(e.to), e.label)
    for (const [key, at] of places) if (key !== e.from && key !== e.to) assert.ok(!hit(box, at), `the label of ${e.from}→${e.to} sits on ${key}`)
  }
  // deterministic, and notes in one row never overlap
  assert.deepEqual([...layoutGraph(graph)], [...places])
  const all = [...places.values()]
  for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) assert.ok(!hit(all[i], all[j]), 'notes do not overlap')
})

// Dogfood 2026-11-30: Living architecture's "Synced from" note and its companion's "Synced with" note
// were each placed while the other still waited as a suggestion, and were kept on top of each other.
test('new notes are placed clear of other agents\' suggestions still waiting on the slate', () => {
  const desired = { graph: { nodes: [], edges: [], frames: [], layout: 'layered' }, notes: [{ key: 'legend:acme/platform', text: 'Synced from acme/platform @ abc1234', anchor: 'legend' }] }
  const base = { desired, current: { nodes: [] }, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: new Date('2026-11-30T12:00:00Z') }
  const alone = reconcileSlate(base)
  const at = (result) => result.plans.flatMap((p) => p.operations).find((op) => op.kind === 'add_nodes')
  const ghost = { x: at(alone).x, y: at(alone).y, width: 320, height: 80 }
  const placed = at(reconcileSlate({ ...base, ghosts: [ghost] }))
  const apart = (a, b) => a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height
  assert.ok(apart({ x: placed.x, y: placed.y, width: placed.width, height: placed.height }, ghost), `placed clear of the waiting note: ${JSON.stringify(placed)}`)
  // wired: the runner asks the app for other agents' waiting notes, and the app answers their boxes (never its own agent's)
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  assert.match(read('enterprise/server/recipes/runner.mjs'), /const ghosts = slates\.ghosts \? await slates\.ghosts\(target\.slateId, principal\)/)
  assert.match(read('enterprise/server/recipes/runner.mjs'), /reconcileSlate\(\{ desired, current: target\.slate, owned, touched, waiting, ghosts,/)
  const app = read('enterprise/server/recipes/meteor.js')
  assert.match(app, /async ghosts\(slateId, principal\) \{[\s\S]{0,300}if \(action\.agentId === agentId\) continue/)
})
