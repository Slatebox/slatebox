// Living architecture's lines (owner 2026-12-02, Containers view of this repository: lines ran straight
// THROUGH the App server box and the Keycloak octagon and were drawn ON TOP of them, "routes requests
// to [HTTPS]" sat on the plug dots, boxes cramped). The engine now routes an orthogonal line around the
// boxes in its way and paints lines under boxes that carry their own icon (slateboxjs orthoRoute.js,
// lineLayer.ts); the app's copy of the router (ortho-route.mjs) places labels on the path it draws.
// Each view of this repository's frozen facts is drawn through reconcile and the engine's applier, then
// every line is checked as the engine draws it: through no box but its ends, square, no label on a box,
// a line's end or another label, and every box with an icon grouped with it (so its lines go under it).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-routing.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { C4_LAYOUT, c4Gaps } from '../web/app/imports/api/common/architecture/layout-c4.mjs'
import { labelBoxAt, pathOf, pointAt, PORT, runsThrough } from '../web/app/imports/api/common/architecture/routes.mjs'
import { orthogonalPoints, runsAlong, titleBandOf } from '../web/app/imports/api/common/architecture/ortho-route.mjs'
import { specViews, VIEW_ROLES } from '../enterprise/recipes/github-architecture/views.mjs'
import { specFolders } from '../enterprise/recipes/github-architecture/folders.mjs'
import { noteId, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'

function snapshot() {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
  const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
  const spec = rulesSpec(model, { context: snap.context })
  return specViews(spec, { ref: 'main', folders: specFolders(spec), collections: model.evidence.meteor.collections })
}

const box = (o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const square = (points) => points.slice(1).every((p, i) => Math.abs(p[0] - points[i][0]) < 1e-6 || Math.abs(p[1] - points[i][1]) < 1e-6)
const asRun = (items) => items.map((n) => ({ ...n, link: n.link?.url || (n.link?.slate ? `https://app.test/canvas/${n.link.slate.role}` : undefined) }))

/** A view drawn as the runner draws it: reconcile's plans applied by the engine until nothing changes. */
function drawn(v) {
  let slate = { nodes: [] }
  const owned = new Map()
  for (let k = 0; k < 20; k++) {
    const out = reconcileSlate({ desired: { ...v, graph: { ...v.graph, nodes: asRun(v.graph.nodes) }, notes: asRun(v.notes) }, current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: new Date('2026-12-02T12:00:00Z') })
    if (!out.plans.length) break
    slate = out.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
    for (const r of out.ownedUpdates) owned.set(r.noteId, r)
  }
  return slate
}

test('every view of this repository: lines around the boxes, square, labels clear of boxes, ends and each other', () => {
  const views = snapshot()
  const containers = views.find((v) => v.role === VIEW_ROLES.containers)
  assert.ok(containers, 'a Containers view')
  for (const v of views) {
    if (v.graph?.layout !== 'c4') continue
    const slate = drawn(v)
    const byId = new Map(slate.nodes.map((n) => [n.options.id, n.options]))
    const frameIds = new Set((v.graph.frames || []).map((f) => noteId('ga', `frame:${f.key}`)))
    const iconIds = new Set(v.graph.nodes.map((n) => noteId('ga', `icon:${n.key}`)))
    const card = byId.get(noteId('ga', 'card:box'))
    // the boxes the engine routes around: every note but frames, icons on their boxes and the card's rows
    const solid = slate.nodes.map((n) => n.options).filter((o) => !frameIds.has(o.id) && !iconIds.has(o.id) && !(card && o.groupId === card.groupId && o.id !== card.id))
    const boxesOnly = v.graph.nodes.map((n) => byId.get(noteId('ga', `node:${n.key}`))).filter(Boolean)
    // the frames, each with its title's band as the engine reads it off the note (owner 2026-12-06: lines
    // crossed "Main app service [Meteor on Node]" and ran down a frame's dashed border)
    const frames = slate.nodes.map((n) => n.options).filter((o) => frameIds.has(o.id)).map((o) => ({ id: o.id, text: o.text, ...box(o), title: titleBandOf({ ...box(o), text: o.text, fontSize: o.fontSize, lineHeight: o.lineHeight, textXAlign: o.textXAlign, textYAlign: o.textYAlign }) }))
    assert.ok(!frames.length || frames.some((f) => f.title), `${v.name}: its frames carry their titles`)

    // a box with an icon is in the icon's group: the engine then paints the lines under the box (a box
    // holding a note of another group would be taken for a frame, with the lines over it)
    for (const n of v.graph.nodes) {
      const icon = byId.get(noteId('ga', `icon:${n.key}`))
      if (!icon) continue
      const own = byId.get(noteId('ga', `node:${n.key}`))
      assert.ok(own.groupId && own.groupId === icon.groupId, `${v.name}: ${n.text} grouped with its icon`)
    }

    const lines = []
    for (const n of slate.nodes) for (const a of n.relationships?.associations || []) {
      const fromId = a.parentId || n.options.id
      const from = byId.get(fromId)
      const to = byId.get(a.childId)
      const others = solid.filter((o) => o.id !== fromId && o.id !== a.childId).map(box)
      const crossed = frames.filter((f) => f.id !== fromId && f.id !== a.childId)
      const path = pathOf(box(from), box(to), a.lineType, [...others, ...crossed])
      lines.push({ a, from, to, path })
      const name = `${v.name}: ${String(from.text).split('\n')[0]} → ${String(to.text).split('\n')[0]}`
      if (a.lineType === 'orthogonal') assert.ok(square(path), `${name} square`)
      // across no frame's title (but the title of a frame the line ends at, or one its end sits on)
      for (const f of crossed) {
        if (!f.title || overlap(f.title, box(from)) || overlap(f.title, box(to))) continue
        assert.ok(!runsThrough(path, f.title), `${name} runs through the title "${String(f.text).split('\n')[0]}"`)
      }
      // and down no frame's border
      if (a.lineType === 'orthogonal') for (const f of crossed) assert.ok(!runsAlong(path, f), `${name} runs along the border of "${String(f.text).split('\n')[0]}"`)
      // through no box but its ends (and not the frames it crosses)
      for (const b of boxesOnly) {
        if (b.id === from.id || b.id === to.id || overlap(box(b), box(from)) || overlap(box(b), box(to))) continue
        assert.ok(!runsThrough(path, box(b)), `${v.name}: ${String(from.text).split('\n')[0]} → ${String(to.text).split('\n')[0]} runs through ${String(b.text).split('\n')[0]}`)
      }
    }

    // labels where the engine draws them: off every box, every line's end and every other label
    const ports = lines.flatMap((l) => [l.path[0], l.path[l.path.length - 1]]).map((p) => ({ x: p[0] - PORT / 2, y: p[1] - PORT / 2, width: PORT, height: PORT }))
    const labels = lines.filter((l) => l.a.label).map((l) => ({ text: l.a.label, at: labelBoxAt(l.a.label, pointAt(l.path, l.a.labelPosition ?? 0.5)) }))
    const shrink = (b) => ({ x: b.x + 2, y: b.y + 2, width: b.width - 4, height: b.height - 4 })
    let onBoxes = 0
    let onPorts = 0
    let onLabels = 0
    for (const l of labels) {
      for (const b of boxesOnly) if (overlap(shrink(l.at), box(b))) onBoxes += 1
      for (const p of ports) if (overlap(shrink(l.at), p)) onPorts += 1
    }
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) if (overlap(shrink(labels[i].at), shrink(labels[j].at))) onLabels += 1
    assert.equal(onLabels, 0, `${v.name}: labels on labels`)
    assert.ok(onBoxes <= 1, `${v.name}: ${onBoxes} labels on boxes`)
    assert.ok(onPorts <= 1, `${v.name}: ${onPorts} labels on a line's end`)
    if (v === containers) {
      assert.equal(onBoxes, 0, 'Containers: no label on a box')
      assert.equal(onPorts, 0, 'Containers: no label on a line\'s end ("routes requests to [HTTPS]")')
    }
  }
})

test('gaps grow with the longest label and the busiest box, within their least and most', () => {
  assert.deepEqual(c4Gaps([], []), { gapX: C4_LAYOUT.gapX, gapY: C4_LAYOUT.gapY })
  const long = c4Gaps([{ from: 'a', to: 'b', label: 'reads and writes [MongoDB]' }], ['a', 'b'])
  assert.ok(long.gapX > C4_LAYOUT.gapX && long.gapX <= C4_LAYOUT.gapXMost, `gapX ${long.gapX}`)
  const busy = c4Gaps(['b', 'c', 'd', 'e', 'f', 'g'].map((to) => ({ from: 'a', to })), ['a', 'b', 'c', 'd', 'e', 'f', 'g'])
  assert.equal(busy.gapY, C4_LAYOUT.gapY + 30)
  const huge = c4Gaps([{ from: 'a', to: 'b', label: 'x'.repeat(400) }, ...Array.from({ length: 40 }, (_, i) => ({ from: 'a', to: `n${i}` }))])
  assert.deepEqual(huge, { gapX: C4_LAYOUT.gapXMost, gapY: C4_LAYOUT.gapYMost })
})

test('the router is the engine\'s: the golden route matches, and the copy is the engine\'s file when it is here', () => {
  // the engine's tests/unit/ortho-route.test.ts pins the same route (Browser app → Database around App server)
  const b = (x, y, width = 160, height = 90) => ({ x, y, width, height })
  const center = (r) => [r.x + r.width / 2, r.y + r.height / 2]
  const edge = (r, toward) => {
    const [cx, cy] = center(r)
    const dx = toward[0] - cx
    const dy = toward[1] - cy
    const t = Math.min(dx ? r.width / 2 / Math.abs(dx) : Infinity, dy ? r.height / 2 / Math.abs(dy) : Infinity)
    return [cx + dx * t, cy + dy * t]
  }
  const boundary = b(0, 0, 900, 620)
  const browser = b(400, 40)
  const mongo = b(400, 480)
  const boxes = [boundary, b(60, 40), b(60, 260), b(400, 260), b(640, 480, 120, 110), b(400, -260), b(1100, 800)]
  const route = orthogonalPoints({ source: browser, target: mongo, start: edge(browser, center(mongo)), end: edge(mongo, center(browser)), c1: center(browser), c2: center(mongo), boxes })
  assert.deepEqual(route.points, [[400, 85], [380, 85], [380, 525], [400, 525]])

  const engine = new URL('../node_modules/slateboxjs/src/vendor/svg-connectable/utils/orthoRoute.js', import.meta.url)
  if (!existsSync(engine)) return // (an engine without the router: the golden route above still holds the copy to it)
  const copy = readFileSync(new URL('../web/app/imports/api/common/architecture/ortho-route.mjs', import.meta.url), 'utf8')
  const body = copy.slice(copy.indexOf('// ---- engine copy below ----\n') + '// ---- engine copy below ----\n'.length)
  // the one difference: the module name of the elbows (ortho-elbows.mjs here, orthoElbows.js in the engine)
  assert.equal(body.replace('from "./ortho-elbows.mjs";', 'from "./orthoElbows.js";'), readFileSync(engine, 'utf8'), 'ortho-route.mjs is the engine\'s orthoRoute.js below its header')
  // the engine keeps the elbows and constants in a file of their own (orthoElbows.js, the canvas entry's first load);
  // the copy keeps it beside ortho-route.mjs as ortho-elbows.mjs (a plain .js here would load as CommonJS)
  const elbows = new URL('../node_modules/slateboxjs/src/vendor/svg-connectable/utils/orthoElbows.js', import.meta.url)
  if (existsSync(elbows)) {
    const elbowsCopy = readFileSync(new URL('../web/app/imports/api/common/architecture/ortho-elbows.mjs', import.meta.url), 'utf8')
    assert.equal(elbowsCopy.slice(elbowsCopy.indexOf('// ---- engine copy below ----\n') + '// ---- engine copy below ----\n'.length), readFileSync(elbows, 'utf8'), 'orthoElbows.js is the engine\'s file below its header')
  }
})
