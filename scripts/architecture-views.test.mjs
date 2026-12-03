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
import { labelBoxAt, pathOf, pointAt, portZones, routeOf, runsThrough } from '../web/app/imports/api/common/architecture/routes.mjs'
import { specViews, VIEW_LEVELS, VIEW_ROLES } from '../enterprise/recipes/github-architecture/views.mjs'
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
    // two boxes that use each other: one line, arrows both ways (never two lines over each other)
    const pairs = v.graph.edges.map((e) => [e.from, e.to].sort().join('|'))
    assert.equal(new Set(pairs).size, pairs.length, `${v.name}: one line per pair of boxes`)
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
  // the folders: the repository's (named after it, straight under the project), each container's
  // Components in its own folder there
  const l3 = views.find((v) => v.role === VIEW_ROLES.components)
  const repoName = spec.repo.split('/').pop()
  assert.deepEqual(l3.folder.map((f) => f.name), [repoName, spec.elements.find((e) => e.key === l3.key).name])
  assert.deepEqual(views.find((v) => v.role === VIEW_ROLES.context).folder.map((f) => f.name), [repoName])
})

test('through reconcile and the engine: each view reads at fit-to-screen, frames hold their boxes, nothing overlaps, few crossings', () => {
  const { views } = snapshot()
  const box = (o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })
  const inside = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  // (links as the runner hands them over: addresses)
  const asRun = (items) => items.map((n) => ({ ...n, link: n.link?.url || (n.link?.slate ? `https://app.test/canvas/${n.link.slate.role}` : undefined) }))
  let portTotal = 0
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
    // (2026-12-01: Browser app's Components view had 13; neighbors swapped in their bands since)
    if (/Browser app/.test(v.name)) assert.ok(crossed <= 4, `${v.name}: ${crossed} crossings (at most 4)`)

    // the legend is ONE card beside the diagram, top left: one note (owner 2026-12-02: "why isn't this
    // just one node?"), each legend note a paragraph of it in its own style, none over a box
    const card = byId.get(noteId('ga', 'card:box'))
    assert.ok(card, `${v.name}: a legend card`)
    assert.ok(!slate.nodes.some((n) => /^ga_/.test(n.options.id) && n.options.backgroundColor === '#fff8db'), `${v.name}: no yellow legend notes`)
    assert.ok(!v.notes.some((n) => byId.get(noteId('ga', `card:${n.key}`))), `${v.name}: no row notes`)
    assert.ok(!card.groupId, `${v.name}: the card is in no group`)
    const paragraphs = String(card.text).split('\n')
    for (const n of v.notes.filter((n) => !/^crumb:/.test(n.key) && !(n.key === 'icons' && !v.graph.nodes.some((g) => byId.get(noteId('ga', `icon:${g.key}`)))))) {
      for (const line of String(n.text).split('\n').map((t) => t.trim()).filter(Boolean)) assert.ok(paragraphs.includes(line), `${v.name}: "${line.slice(0, 30)}" on the card`)
    }
    const crumbs = v.notes.filter((n) => /^crumb:/.test(n.key))
    if (crumbs.length) assert.equal(paragraphs[paragraphs.length - 1], crumbs[crumbs.length - 1].text, `${v.name}: Up is the card's last line`)
    assert.equal(paragraphs[0], v.notes.find((n) => n.key === 'title').text, `${v.name}: the title first`)
    assert.equal(card.textLines.length, paragraphs.length, `${v.name}: a style per paragraph`)
    assert.ok(card.textLines[0].fontSize > card.textLines[1].fontSize, `${v.name}: the title larger`)
    assert.ok(card.textLines.every((t) => t.fontSize >= 11), 'readable words')
    assert.equal(card.textXAlign, 'left')
    assert.equal(card.textYAlign, 'top')
    assert.ok(card.link, `${v.name}: one link (Up, else the commit)`)
    const diagram = boundsOf([...places.values()])
    assert.ok(box(card).x + box(card).width <= diagram.x && Math.abs(box(card).y - diagram.y) < 120, `${v.name}: the card at the diagram's top left`)
    for (const [k, b] of places) assert.ok(!overlap(box(card), b), `${v.name}: the card clear of ${k}`)

    // each line's label is clear of every note and every other label, where the engine draws it (its
    // orthogonal lines around the boxes in their way: every note but frames, icons and the card's rows)
    const frameIds = new Set(v.graph.frames.map((f) => noteId('ga', `frame:${f.key}`)))
    const routedAround = slate.nodes.map((n) => n.options).filter((o) => !frameIds.has(o.id) && !v.graph.nodes.some((g) => noteId('ga', `icon:${g.key}`) === o.id) && !(o.groupId && o.groupId === card.groupId && o.id !== card.id))
    const othersOf = (fromId, toId) => routedAround.filter((o) => o.id !== fromId && o.id !== toId).map(box)
    const labels = []
    for (const n of slate.nodes) {
      for (const a of n.relationships?.associations || []) {
        if (!a.label) continue
        const from = byId.get(a.parentId || n.options.id)
        const to = byId.get(a.childId)
        const at = labelBoxAt(a.label, pointAt(pathOf(box(from), box(to), a.lineType, othersOf(from.id, to.id)), a.labelPosition ?? 0.5))
        labels.push({ label: a.label, at, ends: [from.id, to.id] })
      }
    }
    let onNotes = 0
    let onLabels = 0
    const solid = slate.nodes.map((n) => n.options).filter((o) => !/frame/.test(o.text ?? '') && o.id !== card.id && o.borderStyle !== 'dashed')
    for (const l of labels) for (const o of solid) if (overlap(l.at, box(o))) onNotes += 1
    // (two chips that only touch, less than 4 points each way, still read)
    const shrink = (b) => ({ x: b.x + 2, y: b.y + 2, width: b.width - 4, height: b.height - 4 })
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) if (overlap(shrink(labels[i].at), shrink(labels[j].at))) onLabels += 1
    assert.ok(onLabels === 0, `${v.name}: ${onLabels} labels on other labels`)
    // (a line between two boxes of one row that are not side by side has no clear stretch: the engine's
    // router takes no detours; at most 2 such labels a view)
    assert.ok(onNotes <= 2, `${v.name}: ${onNotes} labels on notes`)
    // lines run through other boxes rarely (63c: 27 on Command-line tools, 16 on Browser app)
    let through = 0
    const boxesOnly = v.graph.nodes.map((n) => box(byId.get(noteId('ga', `node:${n.key}`))))
    for (const n of slate.nodes) for (const a of n.relationships?.associations || []) {
      const f = box(byId.get(a.parentId || n.options.id))
      const t = box(byId.get(a.childId))
      const path = pathOf(f, t, a.lineType, othersOf(a.parentId || n.options.id, a.childId))
      through += boxesOnly.filter((b) => !overlap(b, f) && !overlap(b, t) && runsThrough(path, b)).length
    }
    assert.ok(through <= 3, `${v.name}: lines run through ${through} boxes`)

    // boxes keep at least 48 px apart (owner 2026-12-02: "spaced correctly")
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i][1], list[j][1]]
      const gap = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height))
      assert.ok(gap >= 48, `${v.name}: ${list[i][0]} and ${list[j][0]} ${Math.round(gap)} px apart`)
    }
    // labels keep 12 px off the port dots and line ends (owner 2026-12-02: "routes requests to HTTPS" on
    // the dots). Before: 10 labels on ports over these views; a label between two boxes side by side that
    // it is wider than still has nowhere clear: at most 2 a view.
    const paths = []
    const ends = new Set()
    for (const n of slate.nodes) for (const a of n.relationships?.associations || []) {
      const f = byId.get(a.parentId || n.options.id)
      const t = byId.get(a.childId)
      paths.push(pathOf(box(f), box(t), a.lineType))
      ends.add(f.id).add(t.id)
    }
    const zones = portZones(paths, [...ends].map((id) => box(byId.get(id))))
    const onPorts = labels.filter((l) => zones.some((z) => overlap(l.at, z))).length
    portTotal += onPorts
    assert.ok(onPorts <= 2, `${v.name}: ${onPorts} labels on port dots`)
  }
  assert.ok(portTotal <= 4, `${portTotal} labels on port dots over every view (10 before 2026-12-02)`)
})

test('nested-slate navigation: each view names the slate above it (its last breadcrumb) and its level', () => {
  const { spec, views } = snapshot()
  const repo = spec.repo
  for (const v of views) {
    assert.equal(v.level, VIEW_LEVELS[v.role], `${v.name}: its level`)
    const crumbs = v.notes.filter((n) => n.key.startsWith('crumb:'))
    if (v.role === VIEW_ROLES.context) assert.equal(v.up, undefined, 'System context is the top')
    else assert.deepEqual(v.up, crumbs.at(-1).link.slate, `${v.name}: up is its "Up:" breadcrumb`)
  }
  const l2 = views.find((v) => v.role === VIEW_ROLES.containers)
  assert.deepEqual(l2.up, { role: VIEW_ROLES.context, key: repo })
  for (const l3 of views.filter((v) => v.role === VIEW_ROLES.components)) assert.deepEqual(l3.up, { role: VIEW_ROLES.containers, key: repo })
})
