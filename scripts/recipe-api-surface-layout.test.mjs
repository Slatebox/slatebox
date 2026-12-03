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
import { noteId, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'
import { apiSurface } from '../enterprise/recipes/github-architecture/render.mjs'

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
const desired = (routes) => apiSurface(model(routes))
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
function assertTidy(slate, routes, label) {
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
  // a person chose Stop updating on GET /livez: the note is theirs, and its frame holds nothing of the recipe's
  const id = routeId('GET /livez')
  owned.set(id, { ...owned.get(id), owner: 'person' })
  const run = reconcileSlate({ desired: desired(ROUTES), current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1' })
  const after = apply(slate, run.plans)
  assert.ok(!after.nodes.some((n) => n.options.id === frameId('livez')), 'the empty livez frame goes')
  assert.ok(run.ownedRemovals.includes(frameId('livez')))
  assert.ok(after.nodes.some((n) => n.options.id === id), 'the person\'s note stays')
  // and a later run does not draw it again around nothing
  const rows = new Map(owned)
  for (const r of run.ownedUpdates) rows.set(r.noteId, r)
  for (const x of run.ownedRemovals) rows.delete(x)
  const later = reconcileSlate({ desired: desired(ROUTES), current: after, owned: rows, prefix: 'ga', instanceId: 'i1', slateId: 's1' })
  assert.ok(!later.plans.flatMap((p) => p.operations).some((op) => op.kind === 'add_nodes' && op.ids.includes(frameId('livez'))))
})
