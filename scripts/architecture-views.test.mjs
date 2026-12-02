// Living architecture's views (owner 2026-12-01, redesign S6): linked native slates drawn from the
// spec, top to bottom: System context (at most 9 boxes), Containers (at most 12 in the system's
// frames), each code container's Components (5 to 12 in its frame) and Data. Each has a title, a
// breadcrumb up, a legend; boxes drill in; at most 16 lines; role shapes and icons, never a plain
// rectangle; and through reconcile and the engine's applier, each reads at fit-to-screen with its
// frames holding their boxes and no line spaghetti. Read from a frozen copy of this repository's facts.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-views.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { fileLike, SPEC_LIMITS } from '../web/app/imports/api/common/architecture/spec.mjs'
import { FLOW_LIMITS } from '../web/app/imports/api/common/architecture/flows.mjs'
import { crossings } from '../web/app/imports/api/common/architecture/layout-c4.mjs'
import { specViews, VIEW_ROLES } from '../enterprise/recipes/github-architecture/views.mjs'
import { specFolders } from '../enterprise/recipes/github-architecture/folders.mjs'
import { boundsOf, fitZoom, noteId, READABLE_ZOOM, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'

function snapshot() {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
  const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
  const spec = rulesSpec(model, { context: snap.context })
  return { model, spec, views: specViews(spec, { ref: 'main', folders: specFolders(spec), collections: model.evidence.meteor.collections }) }
}
const roleKey = (v) => `${v.role}/${v.key}`

test('this repository\'s views: every level, within its caps, role shapes and icons, at most 16 labelled lines', () => {
  const { spec, views } = snapshot()
  const by = new Map(views.map((v) => [roleKey(v), v]))
  const repo = spec.repo
  const l1 = by.get(`${VIEW_ROLES.context}/${repo}`)
  const l2 = by.get(`${VIEW_ROLES.containers}/${repo}`)
  assert.ok(l1 && l2 && by.get(`${VIEW_ROLES.data}/${repo}`), 'System context, Containers and Data')
  const l3 = views.filter((v) => v.role === VIEW_ROLES.components)
  assert.deepEqual(l3.map((v) => v.key).sort(), Object.keys(spec.views.components).sort(), 'one Components view per code container with parts')
  // caps: L1 9; L2 at most 12 inside the system's frames; L3 5 to 12 in its container's frame
  assert.ok(l1.graph.nodes.length <= SPEC_LIMITS.context, `${l1.graph.nodes.length} boxes on L1`)
  const l2Inside = l2.graph.frames.reduce((n, f) => n + f.members.length, 0)
  assert.ok(l2Inside <= SPEC_LIMITS.containers, `${l2Inside} containers on L2`)
  // owner 2026-12-01: L2 is up to 12 parts, its people, and ONE "Outside services" box linking to System
  // context, where each outside system is drawn (Slatebox: 10 + 3 + 1 = 14)
  const kindOf = new Map(spec.elements.map((e) => [e.key, e.kind]))
  const outsideBoxes = l2.graph.nodes.filter((n) => n.key.startsWith('outside:') || kindOf.get(n.key) === 'external')
  assert.equal(outsideBoxes.length, SPEC_LIMITS.outsideOnContainers, `outside boxes on L2: ${outsideBoxes.map((n) => n.text).join(', ')}`)
  const outsideBox = outsideBoxes[0]
  assert.equal(outsideBox.key, `outside:${repo}`)
  assert.match(outsideBox.text, /^Outside services\n\d+ on System context ›$/)
  assert.deepEqual(outsideBox.link, { slate: { role: VIEW_ROLES.context, key: repo } })
  const people = l2.graph.nodes.filter((n) => kindOf.get(n.key) === 'person').length
  assert.equal(l2.graph.nodes.length, l2Inside + people + 1, 'L2 is its parts, its people and one outside box')
  assert.equal(l2.graph.nodes.length, 14, 'Slatebox: 10 parts + 3 people + 1 outside box')
  // each outside system is still on L1, and L2's legend names them all
  const l1Outside = l1.graph.nodes.filter((n) => kindOf.get(n.key) === 'external')
  assert.ok(l1Outside.length >= 2)
  const named = l2.notes.find((n) => /^Outside services: /.test(n.text))
  for (const n of l1Outside) assert.ok(named.text.includes(n.text.split('\n')[0]), `${n.text} named in L2's legend`)
  // lines to outside systems: one per box pair, all to the one box
  const pairs = l2.graph.edges.map((e) => `${e.from}->${e.to}`)
  assert.equal(new Set(pairs).size, pairs.length, 'one line per pair')
  assert.ok(l2.graph.edges.some((e) => e.to === outsideBox.key), 'a line reaches Outside services')
  for (const v of l3) {
    const own = v.graph.frames[0].members.length
    assert.ok(own >= SPEC_LIMITS.componentsMin && own <= SPEC_LIMITS.componentsMax, `${v.name}: ${own} components`)
  }
  for (const v of views) {
    assert.ok(v.graph.edges.length <= FLOW_LIMITS.lines, `${v.name}: ${v.graph.edges.length} lines`)
    for (const e of v.graph.edges) assert.match(e.label, /^[a-z]/, `${v.name}: a line says what it is for (${e.label})`)
    for (const n of v.graph.nodes) {
      assert.notEqual(n.shape, 'rectangle', `${v.name}: ${n.text} is a plain rectangle`)
      assert.ok(n.icon, `${v.name}: ${n.text} has an icon`)
      assert.ok(!fileLike(n.text.split('\n')[0]), `${v.name}: ${n.text} is named after a file`)
    }
    assert.equal(v.graph.layout, 'c4')
  }
  // the App server's parts, in plain words, and what each is
  const app = l3.find((v) => v.name.endsWith('› App server'))
  assert.ok(app, 'the App server has its Components view')
  // the system box drills to Containers; a container with parts to its Components; MongoDB to Data
  const sys = l1.graph.nodes.find((n) => n.key === `sys:${repo}`)
  assert.deepEqual(sys.link, { slate: { role: VIEW_ROLES.containers, key: repo } })
  assert.match(sys.text, /\n\d+ containers ›$/)
  const appBox = l2.graph.nodes.find((n) => n.key === app.key)
  assert.deepEqual(appBox.link, { slate: { role: VIEW_ROLES.components, key: app.key } })
  assert.match(appBox.text, /\n12 components ›$/)
  assert.deepEqual(l2.graph.nodes.find((n) => n.text.startsWith('MongoDB')).link, { slate: { role: VIEW_ROLES.data, key: repo } })
  // a part below the components view links to its folder on GitHub
  for (const n of app.graph.nodes.filter((x) => app.graph.frames[0].members.includes(x.key))) assert.match(n.link.url, new RegExp(`^https://github.com/${repo}/tree/main/`), n.text)
})

test('every slate has its title, a breadcrumb up to each level above (the last one "Up"), and a legend; every slate link names a slate of the run', () => {
  const { spec, views } = snapshot()
  const made = new Set(views.map(roleKey))
  const repo = spec.repo
  const trail = { [VIEW_ROLES.context]: [], [VIEW_ROLES.containers]: [`${VIEW_ROLES.context}/${repo}`], [VIEW_ROLES.components]: [`${VIEW_ROLES.context}/${repo}`, `${VIEW_ROLES.containers}/${repo}`], [VIEW_ROLES.data]: [`${VIEW_ROLES.context}/${repo}`, `${VIEW_ROLES.containers}/${repo}`] }
  for (const v of views) {
    assert.ok(v.notes.some((n) => n.key === 'title'), `${v.name}: a title`)
    assert.ok(v.notes.some((n) => n.key === 'synced' && n.link?.url), `${v.name}: the legend names its commit`)
    const crumbs = v.notes.filter((n) => n.key.startsWith('crumb:'))
    assert.deepEqual(crumbs.map((n) => `${n.link.slate.role}/${n.link.slate.key}`), trail[v.role], `${v.name}: its breadcrumb`)
    if (crumbs.length) assert.match(crumbs.at(-1).text, /^Up: /)
    for (const item of [...v.graph.nodes, ...v.notes]) if (item.link?.slate) assert.ok(made.has(`${item.link.slate.role}/${item.link.slate.key}`), `${v.name}: ${item.text} links to a slate the run makes`)
  }
  // children come first: a slate is listed before every slate a level up that links down to it
  const at = new Map(views.map((v, i) => [roleKey(v), i]))
  const depth = { [VIEW_ROLES.context]: 0, [VIEW_ROLES.containers]: 1, [VIEW_ROLES.components]: 2, [VIEW_ROLES.data]: 2 }
  for (const v of views) for (const n of v.graph.nodes) if (n.link?.slate && depth[n.link.slate.role] > depth[v.role]) assert.ok(at.get(`${n.link.slate.role}/${n.link.slate.key}`) < at.get(roleKey(v)), `${n.text} on ${v.name}`)
  // the folders: Architecture › Slatebox, each container's Components in its own folder
  const l3 = views.find((v) => v.role === VIEW_ROLES.components)
  assert.deepEqual(l3.folder.map((f) => f.name), ['Architecture', 'Slatebox', spec.elements.find((e) => e.key === l3.key).name])
  assert.deepEqual(views.find((v) => v.role === VIEW_ROLES.context).folder.map((f) => f.name), ['Architecture', 'Slatebox'])
})

test('through reconcile and the engine: each view reads at fit-to-screen, frames hold their boxes, nothing overlaps, few crossings', () => {
  const { views } = snapshot()
  const box = (o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })
  const inside = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  // (links as the runner hands them over: addresses)
  const asRun = (items) => items.map((n) => ({ ...n, link: n.link?.url || (n.link?.slate ? `https://app.test/canvas/${n.link.slate.role}` : undefined) }))
  for (const v of views) {
    let slate = { nodes: [] }
    const owned = new Map()
    for (let k = 0; k < 20; k++) {
      const out = reconcileSlate({ desired: { ...v, graph: { ...v.graph, nodes: asRun(v.graph.nodes) }, notes: asRun(v.notes) }, current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: new Date('2026-12-01T12:00:00Z') })
      if (!out.plans.length) break
      slate = out.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
      for (const r of out.ownedUpdates) owned.set(r.noteId, r)
    }
    const byId = new Map(slate.nodes.map((n) => [n.options.id, n.options]))
    const places = new Map(v.graph.nodes.map((n) => [n.key, box(byId.get(noteId('ga', `node:${n.key}`)))]))
    const zoom = fitZoom(boundsOf(slate.nodes.map((n) => box(n.options))))
    assert.ok(zoom >= READABLE_ZOOM, `${v.name}: fits only at zoom ${zoom.toFixed(2)}`)
    for (const f of v.graph.frames) {
      const frame = box(byId.get(noteId('ga', `frame:${f.key}`)))
      for (const m of f.members) assert.ok(inside(places.get(m), frame), `${v.name}: ${m} inside ${f.text}`)
    }
    const list = [...places.entries()]
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) assert.ok(!overlap(list[i][1], list[j][1]), `${v.name}: ${list[i][0]} / ${list[j][0]}`)
    const lines = slate.nodes.reduce((s, n) => s + (n.relationships?.associations || []).length, 0)
    assert.equal(lines, v.graph.edges.length, `${v.name}: every line drawn`)
    const crossed = crossings(places, v.graph.edges.filter((e) => places.has(e.from) && places.has(e.to)))
    const most = v.role === VIEW_ROLES.components ? 6 : 2
    assert.ok(crossed <= most, `${v.name}: ${crossed} crossings`)
  }
})
