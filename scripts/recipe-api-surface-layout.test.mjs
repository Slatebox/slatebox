// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The API surface slate stays a tidy grid (owner 2026-12-03, prod "API surface — Slatebox/slatebox": the
// "verify" frame dragged over its routes, an empty frame below it, the Groups, Users, Schemas and __vendor
// frames overlapping, GET /ResourceTypes in the Groups row). A grid in frames is laid out whole every run
// (reconcile R2): every route in its own group's frame, frames clear of each other, none empty, the
// same places for the same source, and a frame a person dragged goes back.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-api-surface-layout.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { boundsOf, fitZoom, layoutGraph, noteId, READABLE_ZOOM, reconcileSlate, VIEWPORT } from '../enterprise/server/recipes/reconcile.mjs'
import { apiSurface, OTHER_ROUTES, routeGroups } from '../enterprise/recipes/github-architecture/render.mjs'

const REPO = 'Slatebox/slatebox'
// The owner's groups (a route's group is its first path segment, extract/routes.mjs).
const ROUTES = {
  Groups: ['GET /Groups', 'POST /Groups', 'GET /Groups/:id', 'PATCH /Groups/:id', 'DELETE /Groups/:id'],
  Users: ['GET /Users', 'POST /Users', 'GET /Users/:id', 'PUT /Users/:id', 'DELETE /Users/:id'],
  Schemas: ['GET /Schemas', 'GET /Schemas/:id'],
  __vendor: ['GET /__vendor/:file'],
  attestations: ['GET /attestations/:id', 'POST /attestations'],
  'audit-export': ['GET /audit-export'],
  device: ['POST /device/code', 'POST /device/token'],
  embed: ['GET /embed/:id'],
  livez: ['GET /livez'],
  'openapi.json': ['GET /openapi.json'],
  verify: ['GET /verify/:id', 'GET /verify/:id/pdf', 'POST /verify'],
  'client.json': ['GET /client.json'],
}
const LATER = { ResourceTypes: ['GET /ResourceTypes', 'GET /ResourceTypes/:id'] }

const model = (routes, sha = '') => ({
  repo: REPO, sha, services: [], serviceEdges: [],
  endpoints: Object.entries(routes).flatMap(([group, list]) => list.map((r) => {
    const [method, path] = r.split(' ')
    return { key: `api:${REPO}:${method} ${path}`, method, path, group, line: 1 }
  })),
})
// links resolved to their addresses, as the runner does before reconcile (runner.mjs linkOf)
const resolved = (item) => (item.link?.url ? { ...item, link: item.link.url } : item)
const desired = (routes) => {
  const d = apiSurface(model(routes))
  return { ...d, graph: { ...d.graph, nodes: d.graph.nodes.map(resolved) }, notes: d.notes.map(resolved) }
}
const apply = (slate, plans) => plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
const own = (rows) => new Map(rows.map((r) => [r.noteId, r]))

/** One run on the slate as it stands: the slate after it, the recipe's rows after it, and the run. */
function step(routes, slate, owned) {
  const run = reconcileSlate({ desired: desired(routes), current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1' })
  const next = apply(slate, run.plans)
  const rows = new Map(owned)
  for (const r of run.ownedUpdates) rows.set(r.noteId, r)
  for (const id of run.ownedRemovals) rows.delete(id)
  return { slate: next, owned: rows, run }
}

const boxOf = (n) => ({ id: n.options.id, x: n.options.xPos, y: n.options.yPos, width: n.options.width, height: n.options.height, text: n.options.text })
const frameId = (group) => noteId('ga', `frame:group:${REPO}:${group}`)
const routeId = (r) => { const [m, p] = r.split(' '); return noteId('ga', `node:api:${REPO}:${m} ${p}`) }
const inside = (inner, outer) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** Every frame holds exactly its group's routes, behind them; no two frames touch; no frame is empty. */
function assertTidy(slate, given, label) {
  // the frames the render draws: groups of one route share the "Other routes" frame (routeGroups)
  const routes = Object.fromEntries(routeGroups(model(given).endpoints).map(([group, list]) => [group, list.map((e) => `${e.method} ${e.path}`)]))
  const notes = new Map(slate.nodes.map((n) => [n.options.id, boxOf(n)]))
  const order = slate.nodes.map((n) => n.options.id)
  const frames = Object.keys(routes).map((g) => ({ group: g, box: notes.get(frameId(g)) }))
  for (const { group, box } of frames) assert.ok(box, `${label}: the ${group} frame is on the slate`)
  // the only frames on the slate are the groups' own (no stray, empty frame)
  const frameIds = new Set(Object.keys(routes).map(frameId))
  const strays = slate.nodes.filter((n) => String(n.options.text || '') && !frameIds.has(n.options.id) && n.options.width > 400 && n.options.height > 150)
  assert.deepEqual(strays.map((n) => n.options.text), [], `${label}: no frame but the groups'`)
  for (const { group, box } of frames) {
    const members = routes[group].map(routeId)
    for (const id of members) {
      const note = notes.get(id)
      assert.ok(note, `${label}: ${id} is drawn`)
      assert.ok(inside(note, box), `${label}: ${note.text} sits inside the ${group} frame`)
      assert.ok(order.indexOf(frameId(group)) < order.indexOf(id), `${label}: the ${group} frame is drawn behind ${note.text}`)
      for (const other of frames) if (other.group !== group) assert.ok(!inside(note, other.box) && !overlaps(note, other.box), `${label}: ${note.text} is clear of the ${other.group} frame`)
    }
  }
  for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) {
    assert.ok(!overlaps(frames[i].box, frames[j].box), `${label}: the ${frames[i].group} and ${frames[j].group} frames do not overlap`)
  }
}

test('the first draw: every route in its group\'s frame, frames clear of each other', () => {
  const { slate } = step(ROUTES, { nodes: [] }, new Map())
  assertTidy(slate, ROUTES, 'first run')
})

test('a group that sorts into the middle lands in a row of its own, and every frame moves clear (GET /ResourceTypes)', () => {
  let { slate, owned } = step(ROUTES, { nodes: [] }, new Map())
  const routes = { ...ROUTES, ...LATER }
  ;({ slate, owned } = step(routes, slate, owned))
  assertTidy(slate, routes, 'after ResourceTypes')
  const groups = slate.nodes.find((n) => n.options.id === frameId('Groups'))
  const rt = slate.nodes.find((n) => n.options.id === routeId('GET /ResourceTypes'))
  assert.ok(!overlaps(boxOf(rt), boxOf(groups)), 'GET /ResourceTypes is not in the Groups row')
})

test('frames that grow push the next ones down instead of running into them', () => {
  let { slate, owned } = step(ROUTES, { nodes: [] }, new Map())
  const grown = { ...ROUTES, Groups: [...ROUTES.Groups, 'PUT /Groups/:id', 'GET /Groups/:id/members', 'POST /Groups/:id/members', 'DELETE /Groups/:id/members/:user', 'GET /Groups/search', 'POST /Groups/bulk', 'GET /Groups/export'], Schemas: [...ROUTES.Schemas, 'GET /Schemas/:id/attributes', 'GET /Schemas/:id/extensions', 'POST /Schemas/validate'] }
  ;({ slate, owned } = step(grown, slate, owned))
  assertTidy(slate, grown, 'after growing')
})

test('the same source draws the same places: a run with nothing new moves nothing', () => {
  let { slate, owned } = step(ROUTES, { nodes: [] }, new Map())
  ;({ slate, owned } = step({ ...ROUTES, ...LATER }, slate, owned))
  const again = step({ ...ROUTES, ...LATER }, slate, owned)
  const moves = again.run.plans.flatMap((p) => p.operations).filter((op) => op.kind === 'update_nodes' && ['x', 'y', 'width', 'height'].some((k) => op.changes?.[k] !== undefined))
  assert.deepEqual(moves, [])
  // and two slates drawn from the same source by different histories end the same
  const fresh = step({ ...ROUTES, ...LATER }, { nodes: [] }, new Map())
  const shape = (s) => s.nodes.filter((n) => String(n.options.id).startsWith('ga')).map(boxOf).map(({ id, x, y, width, height }) => [id, x - Math.min(...s.nodes.map((m) => m.options.xPos)), y - Math.min(...s.nodes.map((m) => m.options.yPos)), width, height]).sort()
  assert.deepEqual(shape(again.slate).filter(([id]) => !String(id).includes('legend')), shape(fresh.slate).filter(([id]) => !String(id).includes('legend')))
})

test('a frame dragged over its routes (the owner\'s "verify") goes back round them on the next run', () => {
  let { slate, owned } = step(ROUTES, { nodes: [] }, new Map())
  const verify = slate.nodes.find((n) => n.options.id === frameId('verify')).options
  // dragged down and left, over the routes below it; the recipe's row still has where it put it
  verify.xPos += 40
  verify.yPos += 260
  ;({ slate, owned } = step(ROUTES, slate, owned))
  assertTidy(slate, ROUTES, 'after the drag')
})

test('a frame left holding none of the recipe\'s notes is not left empty', () => {
  let { slate, owned } = step(ROUTES, { nodes: [] }, new Map())
  // a person chose Stop updating on both Schemas routes: the notes are theirs, and the frame holds nothing of the recipe's
  const id = routeId('GET /Schemas')
  for (const r of ROUTES.Schemas) owned.set(routeId(r), { ...owned.get(routeId(r)), owner: 'person' })
  const run = reconcileSlate({ desired: desired(ROUTES), current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1' })
  const after = apply(slate, run.plans)
  assert.ok(!after.nodes.some((n) => n.options.id === frameId('Schemas')), 'the empty Schemas frame goes')
  assert.ok(run.ownedRemovals.includes(frameId('Schemas')))
  assert.ok(after.nodes.some((n) => n.options.id === id), 'the person\'s note stays')
  // and a later run does not draw it again around nothing
  const rows = new Map(owned)
  for (const r of run.ownedUpdates) rows.set(r.noteId, r)
  for (const x of run.ownedRemovals) rows.delete(x)
  const later = reconcileSlate({ desired: desired(ROUTES), current: after, owned: rows, prefix: 'ga', instanceId: 'i1', slateId: 's1' })
  assert.ok(!later.plans.flatMap((p) => p.operations).some((op) => op.kind === 'add_nodes' && op.ids.includes(frameId('Schemas'))))
})

test('groups of one route share one "Other routes" frame, last (prod: frames named c, i, j, x)', () => {
  const groups = routeGroups(model({ ...ROUTES, c: ['GET /c/:id'], i: ['GET /i/:id'], j: ['GET /j/:code'], x: ['GET /x/:id'] }).endpoints)
  const names = groups.map(([g]) => g)
  assert.deepEqual(names, ['Groups', 'Schemas', 'Users', 'attestations', 'device', 'verify', OTHER_ROUTES])
  assert.deepEqual(groups.at(-1)[1].map((e) => e.path), ['/__vendor/:file', '/audit-export', '/c/:id', '/client.json', '/embed/:id', '/i/:id', '/j/:code', '/livez', '/openapi.json', '/x/:id'])
  // one lone route keeps its own frame
  assert.deepEqual(routeGroups(model({ Groups: ROUTES.Groups, livez: ['GET /livez'] }).endpoints).map(([g]) => g), ['Groups', 'livez'])
})

test('the slate is drawn as a diagram: the API as a gateway with its icon, routes colored by method', () => {
  const d = desired(ROUTES)
  const entry = d.graph.nodes.find((n) => n.key === `entry:${REPO}`)
  assert.equal(entry.role, 'gateway')
  assert.ok(entry.icon?.d, 'the API carries its role icon')
  assert.ok(d.notes.some((n) => n.key === 'icons'), 'the icon is credited')
  const color = (r) => d.graph.nodes.find((n) => n.text === r).colors.borderColor
  assert.notEqual(color('GET /Groups'), color('POST /Groups'))
  assert.notEqual(color('POST /Groups'), color('DELETE /Groups/:id'))
})

// prod 2026-12-07: 30 frames one under another, 8,200 points tall; the frames past y 5,000 pinned there
const MANY = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`area${String(i).padStart(2, '0')}`, Array.from({ length: 3 + (i % 4) }, (_, k) => `GET /area${String(i).padStart(2, '0')}/r${k}`)]))

test('thirty frames pack into rows near 16:10, not one tall column', () => {
  const layout = layoutGraph(desired(MANY).graph)
  const box = boundsOf(layout)
  assert.ok(box.width / box.height > VIEWPORT.aspect / 2 && box.width / box.height < VIEWPORT.aspect * 2, `near 16:10 (${box.width} × ${box.height})`)
  const xs = new Set([...layout.values()].map((p) => p.x))
  assert.ok(xs.size > 4, 'more than one column of frames')
  // denser than the one-column stack it replaces (fit-to-screen about 0.1 on prod)
  assert.ok(fitZoom(box) > 0.15, `fit-to-screen zoom ${fitZoom(box)}`)
  assert.ok(READABLE_ZOOM > 0)
})

test('notes moved past y 5,000 go where the layout puts them, and the next run changes nothing', () => {
  const deep = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`deep${String(i).padStart(2, '0')}`, Array.from({ length: 12 }, (_, k) => `POST /deep${String(i).padStart(2, '0')}/r${k}`)]))
  const routes = { ...MANY, ...deep }
  let { slate, owned } = step(routes, { nodes: [] }, new Map())
  // a big area that sorts first: every frame after it moves, many of them past y 5,000 (prod revision 23)
  const grown = { aaa: Array.from({ length: 60 }, (_, k) => `GET /aaa/r${k}`), ...routes }
  ;({ slate, owned } = step(grown, slate, owned))
  const ys = slate.nodes.map((n) => n.options.yPos)
  assert.ok(Math.max(...ys) > 5000, `the layout reaches past y 5,000 (${Math.max(...ys)})`)
  assert.ok(ys.filter((y) => y === 5000).length < 3, 'no notes pinned at y 5,000')
  assertTidy(slate, grown, 'after growing past y 5,000')
  const again = step(grown, slate, owned)
  assert.deepEqual(again.run.plans.flatMap((p) => p.operations), [], 'a run with nothing new sends nothing')
})
