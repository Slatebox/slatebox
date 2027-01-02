// Every recipe slate reads at fit-to-screen on a laptop (enterprise/server/recipes/reconcile.mjs
// layoutGraph's guard, status-slate.mjs). Owner 2026-11-30: Living architecture's status slate drew
// its hub note and 31 "Keeps ..." notes in one row 11,600 points wide, each with a line to the hub,
// and nothing on it could be read. Here: a 40-run, 30-slate status slate fits a 16:10 screen at a
// readable zoom, through the real engine's applier; the old row is laid out again on the next run
// (only the recipe's own notes move); and every layout kind wraps instead of running on.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-layout-guard.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { layoutGraph, reconcileSlate, noteId, boundsOf, fitZoom, iconSpot, VIEWPORT, READABLE_ZOOM, MIN_NOTE } from '../enterprise/server/recipes/reconcile.mjs'
import { fitLabel, statusDesired, STATUS_LIMITS } from '../enterprise/server/recipes/status-slate.mjs'
import { roleLook } from '../enterprise/recipes/_github-code/look.mjs'
import { iconBox } from '../web/app/imports/api/common/architecture/roles.mjs'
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
  // every note with words is big enough to read them (an icon, a note of its own with none, is not)
  for (const n of all) if (n.text) assert.ok(n.width >= MIN_NOTE.width && n.height >= MIN_NOTE.height, `${label}: "${n.text}" is ${n.width}×${n.height}`)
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
  // a person moving one of its notes afterwards: it stays where they put it, run after run (its frame
  // is drawn around the notes the recipe still places, once)
  const whoId = noteId('ga', 'node:who')
  const moved = slate.nodes.find((n) => n.options.id === whoId)
  moved.options.xPos += 300
  const where = { x: moved.options.xPos, y: moved.options.yPos }
  const after = reconcile(desired, slate, owned)
  const touchedIds = after.plans.flatMap((p) => p.operations).flatMap((op) => op.target?.ids || op.ids || [])
  assert.deepEqual(touchedIds, [noteId('ga', 'frame:about')], 'only its frame is redrawn')
  slate = apply(slate, after.plans)
  owned = own(after.ownedUpdates, owned)
  // a new approval, a failed run and a pause later: still where the person put it
  const later = fixture({ cards: [...cards, { _id: 'c9', kind: 'github.pr_comment', target: { repo: 'acme/api', number: 99 } }], lastRun: { ...runs40[0], state: 'failed', error: { code: 'github_down' } }, instance: { ...instance, state: 'paused', pausedReason: 'failures' } })
  const fourth = reconcile(later, slate, owned)
  slate = apply(slate, fourth.plans)
  const who = slate.nodes.find((n) => n.options.id === whoId).options
  assert.deepEqual({ x: who.xPos, y: who.yPos }, where)
  assert.equal(reconcile(later, slate, own(fourth.ownedUpdates, owned)).ops, 0)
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

// ─── Review 2026-11-30: the module slates, labelled hubs, stuck notes, moves, caps, long names ───

const MODULE_LOOK = roleLook('module')
const PACKAGE_LOOK = roleLook('package')
// A module slate as Living architecture draws it: 46 modules (an icon each), a hub most of them import
// with a count on each line, 6 outside packages in a frame, and its legend.
function moduleSlate(n = 46) {
  const nodes = [{ key: 'mod:common', text: 'Shared helpers\ncommon', ...MODULE_LOOK }]
  const edges = []
  for (let k = 0; k < n - 1; k += 1) {
    nodes.push({ key: `mod:m${k}`, text: `Module ${k} of the server\nweb/app/server/m${k}`, ...MODULE_LOOK })
    edges.push({ from: `mod:m${k}`, to: 'mod:common', ...(k % 2 && { label: `${k + 1}` }) })
  }
  const outside = Array.from({ length: 6 }, (_, k) => ({ key: `pkg:p${k}`, text: `package-${k}\n${k + 2} imports`, ...PACKAGE_LOOK }))
  nodes.push(...outside)
  for (let k = 0; k < 6; k += 1) edges.push({ from: `mod:m${k}`, to: `pkg:p${k}` })
  return { role: 'modules', key: 'acme/api', name: 'Modules — acme/api', graph: { nodes, edges, frames: [{ key: 'outside:acme/api', text: 'Outside packages', members: outside.map((x) => x.key) }], layout: 'layered' }, notes: [{ key: 'hot:in', text: 'Most depended on: common (45)', anchor: 'legend' }] }
}
const rec = (desired, current, owned, extra = {}) => reconcileSlate({ desired, current, owned, prefix: 'ga', instanceId: 'i1', slateId: 'mods1', now: new Date('2026-11-30T21:20:00Z'), ...extra })
const optionsOf = (slate, id) => slate.nodes.find((n) => n.options.id === id)?.options
const boxOfNote = (o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })

// The slate as it stands on app.slatebox.com: drawn before rows wrapped, every layer one row (here,
// laid out again by hand as the old layout did), its rows kept from before (no `at`).
function oldModuleSlate(desired) {
  const built = rec(desired, { nodes: [] }, new Map())
  let slate = apply({ nodes: [] }, built.plans)
  const owned = new Map(built.ownedUpdates.map((r) => { const { at, ...old } = r; return [r.noteId, old] }))
  const id = (key) => noteId('ga', key)
  let x = 40
  const row = (keys, y) => {
    for (const key of keys) {
      const o = optionsOf(slate, id(`node:${key}`))
      o.xPos = x
      o.yPos = y
      const icon = optionsOf(slate, id(`icon:${key}`))
      const node = desired.graph.nodes.find((n) => n.key === key)
      if (icon) Object.assign(icon, (({ x: xPos, y: yPos }) => ({ xPos, yPos }))(iconBox(node.role, boxOfNote(o), node.icon.aspect)))
      x += o.width + 70
    }
  }
  const mods = desired.graph.nodes.filter((n) => n.key.startsWith('mod:m')).map((n) => n.key)
  row(mods, 200)
  x = 40
  row(['mod:common', ...desired.graph.nodes.filter((n) => n.key.startsWith('pkg:')).map((n) => n.key)], 420)
  const frame = optionsOf(slate, id('frame:outside:acme/api'))
  const around = boundsOf(desired.graph.frames[0].members.map((m) => boxOfNote(optionsOf(slate, id(`node:${m}`)))))
  Object.assign(frame, { xPos: around.x - 24, yPos: around.y - 52, width: around.width + 48, height: around.height + 76 })
  slate = { nodes: slate.nodes }
  return { slate, owned }
}
const recipeNotes = (slate, keep) => ({ nodes: slate.nodes.filter((n) => keep(n.options.id)) })

test('a module slate drawn in one long row is laid out again once: it reads at fit-to-screen, icons on their notes, frames around their notes', () => {
  const desired = moduleSlate()
  const { slate: old, owned: rows } = oldModuleSlate(desired)
  const before = fitZoom(boundsOf(boxes(old)))
  assert.ok(before < 0.2, `the old slate is unreadable (${before.toFixed(2)})`)
  // a person's own note beside it, one of the recipe's notes a person rewrote, and a locked one
  const id = (key) => noteId('ga', key)
  let slate = { nodes: [...old.nodes, { options: { id: 'mine1', text: 'Ask Ana', xPos: 40, yPos: 700, width: 200, height: 80 }, relationships: { associations: [] } }] }
  const rewritten = id('node:mod:m44')
  const lockedId = id('node:mod:m43')
  rows.set(rewritten, { ...rows.get(rewritten), owner: 'person', personProps: ['text'] })
  optionsOf(slate, lockedId).locked = true
  const stuck = Object.fromEntries([rewritten, lockedId, 'mine1'].map((k) => [k, { ...boxOfNote(optionsOf(slate, k)) }]))
  const lockedIcon = { ...boxOfNote(optionsOf(slate, id('icon:mod:m43'))) }

  // no room in the run's budget: it waits, nothing moves
  const waits = rec(desired, slate, new Map([...rows].map(([k, v]) => [k, { ...v }])), { allowRelayout: false })
  assert.equal(waits.relayout, false)
  assert.ok(!waits.plans.flatMap((p) => p.operations).some((op) => op.kind === 'update_nodes' && ('x' in op.changes || 'y' in op.changes)))

  const next = rec(desired, slate, rows)
  assert.equal(next.relayout, true)
  slate = apply(slate, next.plans)
  const owned = own(next.ownedUpdates, rows)
  // the recipe's own notes read at fit-to-screen
  // (the icons of the rewritten and the locked note stay on those notes, where they were)
  const stuckIcons = [id('icon:mod:m44'), id('icon:mod:m43')]
  for (const k of stuckIcons) assert.ok(inside(boxOfNote(optionsOf(slate, k)), boxOfNote(optionsOf(slate, k === stuckIcons[0] ? rewritten : lockedId))), 'its icon stays on a stuck note')
  const mine = recipeNotes(slate, (k) => owned.get(k)?.owner === 'recipe' && k !== lockedId && !stuckIcons.includes(k))
  const { zoom } = assertReadable(mine, 'repaired module slate')
  assert.ok(zoom >= before * 2)
  // a person's note, a rewritten one and a locked one stay where they were
  for (const [k, box] of Object.entries(stuck)) assert.deepEqual(boxOfNote(optionsOf(slate, k)), box, k)
  // every icon sits on its note, clear of its words (where a new note's icon goes: its role's place,
  // else smaller above the words)
  for (const n of desired.graph.nodes) {
    if (!n.icon) continue
    const icon = optionsOf(slate, id(`icon:${n.key}`))
    const note = optionsOf(slate, id(`node:${n.key}`))
    if (!icon || id(`node:${n.key}`) === rewritten) continue
    // the locked note's icon stays where it was, with its note
    if (id(`node:${n.key}`) === lockedId) {
      assert.deepEqual(boxOfNote(icon), lockedIcon, `icon of ${n.key} (locked note) not moved`)
      continue
    }
    const box = boxOfNote(note)
    const spot = iconSpot(n.role, box, n.text, n.icon.aspect, Number(note.fontSize) || undefined, { linked: Boolean(n.link), shape: n.shape }) || iconBox(n.role, box, n.icon.aspect)
    assert.deepEqual(boxOfNote(icon), spot, `icon of ${n.key}`)
    assert.ok(inside(boxOfNote(icon), box), `icon of ${n.key} on its note`)
  }
  // the frame holds its notes, no wider than they are
  const frame = boxOfNote(optionsOf(slate, id('frame:outside:acme/api')))
  for (const m of desired.graph.frames[0].members) assert.ok(inside(boxOfNote(optionsOf(slate, id(`node:${m}`))), frame), m)
  assert.ok(frame.width < 2000, `frame ${frame.width} wide`)
  // the legend is not under the notes
  const legend = boxOfNote(optionsOf(slate, id('note:hot:in')))
  for (const n of mine.nodes) if (n.options.id !== id('note:hot:in') && n.options.id !== id('frame:outside:acme/api')) assert.ok(!overlap(legend, boxOfNote(n.options)), `legend over ${n.options.text}`)
  // once: the next run moves nothing
  const again = rec(desired, slate, owned)
  assert.equal(again.relayout, false)
  assert.equal(again.ops, 0, JSON.stringify(again.plans.map((p) => p.operations.map((o) => [o.kind, o.target?.ids, o.changes]))))
})

test('a readable slate is never laid out again, and a note a person moved stays where they put it', () => {
  const desired = moduleSlate(12)
  const built = rec(desired, { nodes: [] }, new Map())
  let slate = apply({ nodes: [] }, built.plans)
  let owned = own(built.ownedUpdates)
  assert.equal(rec(desired, slate, owned).ops, 0)
  // a person drags one note far off to the right: the slate no longer fits, but the recipe never moves it back
  const far = optionsOf(slate, noteId('ga', 'node:mod:m3'))
  far.xPos += 9000
  const run = rec(desired, slate, owned)
  assert.equal(run.relayout, false)
  assert.equal(run.ops, 0)
  slate = apply(slate, run.plans)
  owned = own(run.ownedUpdates, owned)
  assert.equal(optionsOf(slate, noteId('ga', 'node:mod:m3')).xPos, far.xPos)
})

test('a hub whose lines all carry a label wraps like one without: 40 children read at fit-to-screen', () => {
  const labelled = (n) => ({ ...hub(n, 'layered'), edges: Array.from({ length: n }, (_, k) => ({ from: 'hub', to: `n${k}`, label: `${k + 2} imports` })) })
  for (const n of [40, 100, 300]) {
    const plain = boundsOf(layoutGraph(hub(n, 'layered')))
    const box = boundsOf(layoutGraph(labelled(n)))
    assert.ok(box.width <= plain.width * 1.1 && box.height <= plain.height * 1.1, `${n}: ${Math.round(box.width)}×${Math.round(box.height)} (without labels ${Math.round(plain.width)}×${Math.round(plain.height)})`)
    if (n === 40) assert.ok(fitZoom(box) >= READABLE_ZOOM, `${n}: zoom ${fitZoom(box).toFixed(2)}`)
  }
})

test('the old status slate with one of its notes a person\'s: the frames hold only the notes the recipe places', () => {
  const keys = fixture().graph.nodes.map((n) => n.key)
  const old = { role: 'status', key: '', name: 'status', graph: { layout: 'tree', nodes: keys.map((key) => ({ key, text: key === 'who' ? 'GitHub architect · runs for Tim' : `Keeps ${key}` })), edges: keys.filter((k) => k !== 'who').map((to) => ({ from: 'who', to, label: 'keeps' })) } }
  const built = reconcile(old, { nodes: [] }, new Map())
  let slate = apply({ nodes: [] }, built.plans)
  let owned = new Map(built.ownedUpdates.map((r) => { const { at, ...row } = r; return [r.noteId, row] }))
  // the rightmost slate note was rewritten by a person (theirs), and another is locked
  const slateKeys = keys.filter((k) => k.startsWith('slate:'))
  const theirs = noteId('ga', `node:${slateKeys.at(-1)}`)
  const locked = noteId('ga', `node:${slateKeys.at(-2)}`)
  owned.set(theirs, { ...owned.get(theirs), owner: 'person', personProps: ['text'] })
  optionsOf(slate, locked).locked = true
  const desired = fixture()
  const next = reconcile(desired, slate, owned)
  slate = apply(slate, next.plans)
  owned = own(next.ownedUpdates, owned)
  const byId = new Map(boxes(slate).map((b) => [b.id, b]))
  for (const f of desired.graph.frames) {
    const frame = byId.get(noteId('ga', `frame:${f.key}`))
    assert.ok(frame.width < 2000 && frame.height < 2000, `${f.key}: ${frame.width}×${frame.height}`)
    for (const m of f.members) {
      const id = noteId('ga', `node:${m}`)
      if (id === theirs || id === locked) continue
      assert.ok(inside(byId.get(id), frame), `${m} inside ${f.key}`)
    }
  }
  assertReadable(recipeNotes(slate, (k) => k !== theirs && k !== locked), 'repaired around a person\'s note')
  assert.equal(reconcile(desired, slate, owned).ops, 0)
})

test('the status slate\'s left side is fixed slots: an approval, a failure or a pause changes those notes only', () => {
  const base = fixture({ cards: cards.slice(0, 1), cardCount: 1 })
  const built = reconcile(base, { nodes: [] }, new Map())
  const slate = apply({ nodes: [] }, built.plans)
  const owned = own(built.ownedUpdates)
  const changed = (desired) => {
    const plan = reconcile(desired, slate, owned)
    return plan.plans.flatMap((p) => p.operations).filter((op) => op.kind === 'update_nodes' && ['x', 'y', 'width', 'height'].some((k) => k in op.changes)).flatMap((op) => op.target.ids)
  }
  assert.deepEqual(changed(fixture({ cards: cards.slice(0, 2), cardCount: 2 })), [noteId('ga', 'frame:waiting')], 'a second approval grows its frame only')
  assert.deepEqual(changed(fixture({ cards: cards.slice(0, 1), cardCount: 1, lastRun: { ...runs40[0], state: 'skipped', skippedReason: 'kill_switch' } })), [], 'a skipped run')
  assert.deepEqual(changed(fixture({ cards: cards.slice(0, 1), cardCount: 1, instance: { ...instance, state: 'paused', pausedReason: 'permissions_changed' } })), [], 'a pause')
})

test('the counts are true: 50 approvals waiting, 200 slates kept', () => {
  const desired = fixture({ cards: cards.slice(0, STATUS_LIMITS.cards), cardCount: 50, slates: Array.from({ length: STATUS_LIMITS.slates }, (_, k) => ({ name: `Slate ${k}`, shareId: `s${k}` })), slateCount: 200 })
  const text = desired.graph.nodes.map((n) => n.text)
  assert.ok(text.includes('47 more waiting in the project\'s Recipes tab.'), text.filter((t) => /more/.test(t)).join(' | '))
  assert.ok(text.includes('160 more slates it keeps, in this project'))
  assert.equal(desired.graph.nodes.filter((n) => n.key.startsWith('slate:')).length, STATUS_LIMITS.slates)
  const slate = apply({ nodes: [] }, reconcile(desired, { nodes: [] }, new Map()).plans)
  assertReadable(slate, '40 slates and the count')
})

test('a long slate name fits its note: the start and the deepest folders, an ellipsis between', () => {
  const long = 'Modules — acme/api › very/long/path/with/many/levels/of/folders/inside/the/module/dir'
  const desired = fixture({ slates: [{ name: long, shareId: 'long' }] })
  const label = desired.graph.nodes.find((n) => n.key === 'slate:long').text
  assert.ok(label.length <= STATUS_LIMITS.label, label)
  assert.match(label, /^Modules › …/)
  assert.match(label, /inside\/the\/module\/dir$/)
  assert.equal(fitLabel('Modules › web'), 'Modules › web')
})

test('ten repositories of four slates each read at fit-to-screen: their frames side by side', () => {
  const slates = []
  for (let r = 0; r < 10; r += 1) for (let k = 0; k < 4; k += 1) slates.push({ name: `Modules — org/repo${r} › part${k}`, shareId: `r${r}-${k}` })
  const desired = fixture({ slates })
  const slate = apply({ nodes: [] }, reconcile(desired, { nodes: [] }, new Map()).plans)
  const { zoom } = assertReadable(slate, 'ten repositories')
  assert.ok(zoom >= 0.55, `zoom ${zoom.toFixed(2)}`)
  const byId = new Map(boxes(slate).map((b) => [b.id, b]))
  const frames = desired.graph.frames.filter((f) => f.key.startsWith('kept:')).map((f) => byId.get(noteId('ga', `frame:${f.key}`)))
  assert.equal(frames.length, 10)
  for (const a of frames) for (const b of frames) if (a !== b) assert.ok(!overlap(a, b), 'repository frames do not overlap')
})

test('a recipe\'s note on a slate with a board never lies under the board, and one that does is moved out', () => {
  const stamp = { role: 'mapped', key: 'drift', notes: [{ key: 'legend:a.mmd', text: 'Synced with acme/api docs/drift.mmd @ 1a2b3c4', anchor: 'legend' }] }
  const head = { options: { id: 'head', text: 'Drift', xPos: 40, yPos: 40, width: 260, height: 80 }, relationships: { associations: [] } }
  // the board stands right of the slate's notes, where a new note goes
  const boards = [{ x: 420, y: -10, width: 1500, height: 2600 }]
  const clear = (slate) => slate.nodes.every((n) => !boards.some((b) => overlapping(boxOfNote(n.options), b)))
  const overlapping = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
  const first = rec(stamp, { nodes: [head] }, new Map(), { boards })
  assert.equal(first.stats.added, 1)
  assert.ok(clear(apply({ nodes: [head] }, first.plans)))
  // drawn before the board was in the way of it: it moves once, then stays
  const under = rec(stamp, { nodes: [head] }, new Map())
  const slate = apply({ nodes: [head] }, under.plans)
  const owned = new Map(under.ownedUpdates.map((r) => [r.noteId, r]))
  assert.ok(!clear(slate))
  const moved = rec(stamp, slate, owned, { boards })
  const after = apply(slate, moved.plans)
  assert.ok(clear(after))
  for (const r of moved.ownedUpdates) owned.set(r.noteId, r)
  assert.deepEqual(rec(stamp, after, owned, { boards }).plans, [])
  // a recipe with a drawing of its own there, and a board a person put beside it: what it adds later goes clear too
  const graph = (keys) => ({ role: 'map', key: 'm', graph: { nodes: keys.map((key) => ({ key, text: key })), edges: keys.slice(1).map((key) => ({ from: keys[0], to: key })), frames: [], layout: 'layered' } })
  const drawn = rec(graph(['a', 'b']), { nodes: [] }, new Map())
  const own = apply({ nodes: [] }, drawn.plans)
  const right = Math.max(...own.nodes.map((n) => n.options.xPos + n.options.width))
  const beside = [{ x: right + 10, y: -200, width: 1500, height: 2600 }]
  const more = apply(own, rec(graph(['a', 'b', 'c', 'd', 'e']), own, new Map(drawn.ownedUpdates.map((r) => [r.noteId, r])), { boards: beside }).plans)
  assert.equal(more.nodes.length, 5)
  assert.ok(more.nodes.every((n) => !overlapping(boxOfNote(n.options), beside[0])))
  // where a person put it is theirs, under a board too
  const theirs = structuredClone(slate)
  optionsOf(theirs, noteId('ga', 'note:legend:a.mmd')).yPos += 90
  assert.deepEqual(rec(stamp, theirs, new Map(under.ownedUpdates.map((r) => [r.noteId, r])), { boards }).plans, [])
})

test('the slates a recipe reads come with the room of their boards', () => {
  const adapter = readFileSync(new URL('../enterprise/server/recipes/meteor.js', import.meta.url), 'utf8')
  assert.match(adapter, /async read\(slateId\) \{[\s\S]{0,400}?boards: boardRooms\(slate\)/)
})
