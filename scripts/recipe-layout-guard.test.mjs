// Every recipe slate reads at fit-to-screen on a laptop (enterprise/server/recipes/reconcile.mjs
// layoutGraph's guard, status-slate.mjs). Owner 2026-11-30: Living architecture's status slate drew
// its hub note and 31 "Keeps ..." notes in one row 11,600 points wide, each with a line to the hub,
// and nothing on it could be read. Here: a 40-run, 30-slate status slate fits a 16:10 screen at a
// readable zoom, through the real engine's applier; the old row is laid out again on the next run
// (only the recipe's own notes move); and every layout kind wraps instead of running on.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-layout-guard.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { layoutGraph, reconcileSlate, noteId, boundsOf, fitZoom, VIEWPORT, READABLE_ZOOM, MIN_NOTE } from '../enterprise/server/recipes/reconcile.mjs'
import { statusDesired, STATUS_LIMITS } from '../enterprise/server/recipes/status-slate.mjs'
import X2 from '../enterprise/recipes/project-index/index.mjs'
import { recipeContext } from './fakes/recipe-lite-context.mjs'

const apply = (slate, plans) => plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
const boxes = (slate) => slate.nodes.map((n) => ({ id: n.options.id, text: n.options.text, x: n.options.xPos, y: n.options.yPos, width: n.options.width, height: n.options.height }))
const lines = (slate) => slate.nodes.reduce((sum, n) => sum + (n.relationships?.associations || []).length, 0)
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const inside = (inner, outer) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height
const own = (rows, prev = new Map()) => {
  const out = new Map(prev)
  for (const r of rows) out.set(r.noteId, r)
  return out
}
const reconcile = (desired, current, owned) => reconcileSlate({ desired, current, owned, prefix: 'ga', instanceId: 'i1', slateId: 'status1', now: new Date('2026-11-30T21:20:00Z') })

// Living architecture over two repositories, as on app.slatebox.com: 30 slates, 40 runs
const REPOS = { 'Slatebox/slatebox': ['enterprise/client', 'common', 'live', 'recipes', 'enterprise/server', 'team-addresses', 'zapier', 'slatebox', 'slatebox-mcp', 'scripts', 'evals', 'fakes', 'rootfs', 'imports', 'web/app/scripts', 'web/app/server', 'web/app/client', 'packages/ui', 'docs'], 'Slatebox/slateboxjs': ['scripts', 'src/boards', 'core', 'src/operations', 'src/workshops'] }
function slates30() {
  const out = [{ name: 'Service map', shareId: 'svc' }]
  for (const [repo, mods] of Object.entries(REPOS)) {
    out.push({ name: `Modules — ${repo}`, shareId: `m-${repo}` })
    for (const m of mods) out.push({ name: `Modules — ${repo} › ${m}`, shareId: `d-${repo}-${m}`.replace(/[^\w-]/g, '-') })
    out.push({ name: `API surface — ${repo}`, shareId: `a-${repo}`.replace(/[^\w-]/g, '-') })
  }
  out.push({ name: 'What changed', shareId: 'chg' })
  return out.slice(0, 30)
}
const runs40 = Array.from({ length: 40 }, (_, k) => ({ _id: `r${k}`, state: k === 3 ? 'failed' : 'done', created: new Date(Date.parse('2026-11-30T21:18:00Z') - k * 3600e3), finishedAt: new Date(Date.parse('2026-11-30T21:18:30Z') - k * 3600e3), stats: { added: 0, updated: 4, removed: 0 }, trigger: { kind: 'vendor', event: 'github.push', repo: 'Slatebox/slatebox' } }))
const instance = { _id: 'i1', name: 'Architecture diagram from code', state: 'active', applyMode: 'auto', nextDueAt: new Date('2026-12-01T03:00:00Z'), triggers: [{ kind: 'vendor', event: 'github.push' }, { kind: 'schedule', cron: '0 3 * * *', tz: 'UTC' }, { kind: 'manual' }] }
const manifest = { agentName: 'GitHub architect', label: 'Living architecture' }
const cards = Array.from({ length: 8 }, (_, k) => ({ _id: `c${k}`, kind: 'github.pr_comment', target: { repo: 'acme/api', number: k + 1 } }))
const fixture = (extra = {}) => statusDesired({ instance, manifest, ownerFirstName: 'Tim', lastRun: { ...runs40[0], error: { code: 'rate_limited' } }, runs: runs40.slice(0, STATUS_LIMITS.runs), runCount: 40, slates: slates30(), cards, origin: 'https://app.slatebox.com', ...extra })

function assertReadable(slate, label) {
  const all = boxes(slate)
  const box = boundsOf(all)
  const zoom = fitZoom(box)
  assert.ok(zoom >= READABLE_ZOOM, `${label}: ${Math.round(box.width)}×${Math.round(box.height)} fits ${VIEWPORT.width}×${VIEWPORT.height} only at zoom ${zoom.toFixed(2)}`)
  for (const n of all) assert.ok(n.width >= MIN_NOTE.width && n.height >= MIN_NOTE.height, `${label}: "${n.text}" is ${n.width}×${n.height}`)
  return { box, zoom }
}

test('a 40-run, 30-slate status slate fits a 16:10 laptop screen at a readable zoom, grouped by repository, with no lines', () => {
  const desired = fixture()
  const first = reconcile(desired, { nodes: [] }, new Map())
  const slate = apply({ nodes: [] }, first.plans)
  const { zoom } = assertReadable(slate, 'status slate')
  assert.ok(zoom >= 0.6, `fit-to-screen zoom ${zoom.toFixed(2)}`)
  assert.equal(lines(slate), 0, 'frames group it, no line to a hub per item')
  const text = boxes(slate).map((n) => n.text)
  // a frame per repository (and one for the slates with none), each slate once, by its short name
  for (const title of ['About this recipe', 'Runs', 'Waiting for your approval', 'Slates it keeps', 'Slates it keeps · Slatebox/slatebox', 'Slates it keeps · Slatebox/slateboxjs']) assert.ok(text.includes(title), title)
  assert.ok(text.includes('Modules › enterprise/client'))
  assert.ok(text.includes('Service map'))
  assert.equal(desired.graph.nodes.filter((n) => n.key.startsWith('slate:')).length, 30)
  // the latest five runs, the rest counted
  const history = text.find((t) => t.startsWith('Recent runs'))
  assert.equal(history.split('\n').length, 1 + 5 + 1)
  assert.match(history, /and 35 earlier runs/)
  assert.match(history, /Nov 30, 9:18 PM · Done · 4 notes changed · push to Slatebox\/slatebox/)
  // the first three approvals, the rest counted
  assert.equal(text.filter((t) => t.startsWith('Waiting for your approval:')).length, 3)
  assert.ok(text.includes('5 more waiting in the project\'s Recipes tab.'))
  // notes never overlap; each sits inside its frame
  const byId = new Map(boxes(slate).map((b) => [b.id, b]))
  const frameIds = new Set(desired.graph.frames.map((f) => noteId('ga', `frame:${f.key}`)))
  const plain = boxes(slate).filter((b) => !frameIds.has(b.id))
  for (const a of plain) for (const b of plain) if (a !== b) assert.ok(!overlap(a, b), `"${a.text}" overlaps "${b.text}"`)
  for (const f of desired.graph.frames) for (const m of f.members) assert.ok(inside(byId.get(noteId('ga', `node:${m}`)), byId.get(noteId('ga', `frame:${f.key}`))), `${m} in ${f.key}`)
  // the same status again: nothing to do
  const again = reconcile(desired, slate, own(first.ownedUpdates))
  assert.equal(again.ops, 0)
})

test('a status slate with a few slates is still compact (no empty columns)', () => {
  const desired = statusDesired({ instance, manifest, lastRun: runs40[0], runs: runs40.slice(0, 1), runCount: 1, slates: [{ name: 'Project index', shareId: 'idx' }], cards: [] })
  const slate = apply({ nodes: [] }, reconcile(desired, { nodes: [] }, new Map()).plans)
  const { zoom } = assertReadable(slate, 'small status slate')
  assert.ok(zoom >= 0.9)
  assert.ok(!boxes(slate).some((b) => /^Recent runs/.test(b.text)), 'one run: no history note')
})

test('the old one-row status slate is laid out again on the next run: only the recipe\'s own notes move, once', () => {
  // as the runtime drew it before: a hub and a row of "Keeps ..." notes, each with a line to the hub
  const keys = fixture().graph.nodes.map((n) => n.key).filter((k) => k !== 'runs' && k !== 'cards-more')
  const old = { role: 'status', key: '', name: 'Architecture diagram from code status', graph: { layout: 'tree', nodes: keys.map((key) => ({ key, text: key === 'who' ? 'GitHub architect · runs for Tim' : `Keeps ${key}` })), edges: keys.filter((k) => k !== 'who').map((to) => ({ from: 'who', to, label: 'keeps' })) } }
  const built = reconcile(old, { nodes: [] }, new Map())
  let slate = apply({ nodes: [] }, built.plans)
  let owned = own(built.ownedUpdates)
  assert.ok(lines(slate) > 20)
  // a person's own note under it, and one of the recipe's notes a person rewrote (theirs now)
  slate = { nodes: [...slate.nodes, { options: { id: 'mine1', text: 'Ask Ana about the drill slates', xPos: 40, yPos: 2400, width: 260, height: 80 }, relationships: { associations: [] } }] }
  const rewritten = noteId('ga', 'node:next')
  const theirs = slate.nodes.find((n) => n.options.id === rewritten).options
  owned.set(rewritten, { ...owned.get(rewritten), owner: 'person', personProps: ['text'] })
  const before = { x: theirs.xPos, y: theirs.yPos }

  const desired = fixture()
  const next = reconcile(desired, slate, owned)
  slate = apply(slate, next.plans)
  owned = own(next.ownedUpdates, owned)
  for (const id of next.ownedRemovals) owned.delete(id)
  assert.equal(lines(slate), 0, 'the hub lines are gone')
  const person = slate.nodes.find((n) => n.options.id === 'mine1').options
  assert.deepEqual([person.xPos, person.yPos, person.text], [40, 2400, 'Ask Ana about the drill slates'])
  const kept = slate.nodes.find((n) => n.options.id === rewritten).options
  assert.deepEqual({ x: kept.xPos, y: kept.yPos }, before, 'a note that became a person\'s stays where it was')
  // the recipe's own notes, laid out again, read at fit-to-screen (the person's two notes aside)
  const recipes = { nodes: slate.nodes.filter((n) => n.options.id !== 'mine1' && n.options.id !== rewritten) }
  assertReadable(recipes, 'repaired status slate')
  // laid out once: the next run with the same status moves nothing
  const third = reconcile(desired, slate, owned)
  assert.equal(third.ops, 0, JSON.stringify(third.plans.map((p) => p.operations.map((o) => o.kind))))
  // a person moving one of its notes afterwards: it stays where they put it
  const moved = slate.nodes.find((n) => n.options.id === noteId('ga', 'node:who'))
  moved.options.xPos += 300
  assert.equal(reconcile(desired, slate, owned).ops, 0)
})

// The guard for every layout kind: rows wrap, grids keep near 16:10
const aspectOf = (places) => {
  const b = boundsOf(places)
  return b.width / b.height
}
const hub = (n, layout) => ({ layout, nodes: [{ key: 'hub', text: 'Hub' }, ...Array.from({ length: n }, (_, k) => ({ key: `n${k}`, text: `Module number ${k} of the graph` }))], edges: Array.from({ length: n }, (_, k) => ({ from: 'hub', to: `n${k}` })), frames: [] })

test('every layout kind wraps: a hub with 30 children, a 40-branch mind map, a 30-note grid', () => {
  for (const [label, g] of [['tree', hub(30, 'tree')], ['layered', hub(30, 'layered')], ['mindmap', hub(40, 'mindmap')], ['grid', { ...hub(30, 'grid'), edges: [] }]]) {
    const places = layoutGraph(g)
    const aspect = aspectOf(places)
    assert.ok(aspect <= VIEWPORT.aspect * 1.75 && aspect >= 1 / (VIEWPORT.aspect * 1.75), `${label}: aspect ${aspect.toFixed(2)}`)
    assert.ok(fitZoom(boundsOf(places)) >= 0.45, `${label}: zoom ${fitZoom(boundsOf(places)).toFixed(2)}`)
    for (const [k, p] of places) assert.ok(p.width >= MIN_NOTE.width && p.height >= MIN_NOTE.height, `${label}: ${k}`)
    const list = [...places.values()]
    for (const a of list) for (const b of list) if (a !== b) assert.ok(!overlap(a, b), `${label}: notes overlap`)
  }
  // a small graph keeps its one row
  const small = layoutGraph(hub(5, 'tree'))
  assert.equal(new Set([...small].filter(([k]) => k !== 'hub').map(([, p]) => p.y)).size, 1)
})

test('the project index: 30 slates in two folders read at fit-to-screen, a folder\'s slates together', async () => {
  const NOW = Date.parse('2026-11-27T18:00:00Z')
  const slates = Array.from({ length: 30 }, (_, k) => ({ _id: `s${k}`, shareId: `sh${k}`, name: `Slate ${k}`, projectId: k % 3 ? 'proj1' : 'f1', lastSaved: new Date(NOW - k * 3600e3), url: `https://app.slatebox.com/canvas/sh${k}` }))
  const project = { listSlates: async () => slates, recipes: async () => [], folders: async () => [{ _id: 'f1', name: 'Pull requests' }] }
  const out = await X2.run(recipeContext({ instance: { _id: 'x2', config: {}, projectId: 'proj1' }, project, now: NOW }).ctx)
  const desired = { ...out.desired.slates[0], role: 'index' }
  const slate = apply({ nodes: [] }, reconcile(desired, { nodes: [] }, new Map()).plans)
  assertReadable(slate, 'project index')
  const frameIds = new Set(desired.graph.frames.map((f) => noteId('ga', `frame:${f.key}`)))
  const frames = boxes(slate).filter((b) => frameIds.has(b.id))
  assert.equal(frames.length, 2)
  assert.ok(!overlap(frames[0], frames[1]), 'folder frames do not overlap')
})
