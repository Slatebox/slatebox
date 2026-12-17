// Living architecture's line labels at a readable size (owner 2026-12-17, PROD /canvas/4a3f28d306: the
// engine drew them at 13 px beside 20 px notes). reconcile writes labelFontSize ARCH_LABEL_SIZE (15 px) on
// every labelled line of a c4 view, the size routes.mjs measures each label's chip at when it places it
// clear of the boxes; a slate drawn before gets the size once on each line the recipe owns (a person's own
// line is left as they keep it), and a second run changes nothing.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-label-size.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { slateLineLayout } from 'slateboxjs/lines'
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { ARCH_LABEL_SIZE, LABEL } from '../web/app/imports/api/common/architecture/routes.mjs'
import { DEFAULT_FONT } from '../web/app/imports/api/common/architecture/geometry.mjs'
import { specViews, VIEW_ROLES } from '../enterprise/recipes/github-architecture/views.mjs'
import { specFolders } from '../enterprise/recipes/github-architecture/folders.mjs'
import { reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'

const NOW = new Date('2026-12-17T12:00:00Z')
const asRun = (items) => items.map((n) => ({ ...n, link: n.link?.url || (n.link?.slate ? `https://app.test/canvas/${n.link.slate.role}` : undefined) }))
const desiredOf = (v) => ({ ...v, graph: { ...v.graph, nodes: asRun(v.graph.nodes) }, notes: asRun(v.notes) })

function containers() {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
  const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
  const spec = rulesSpec(model, { context: snap.context })
  return specViews(spec, { ref: 'main', folders: specFolders(spec), collections: model.evidence.meteor.collections }).find((v) => v.role === VIEW_ROLES.containers)
}

/** Runs reconcile and applies its plans until nothing changes. → { slate, owned, runs } */
function settle(v, slate = { nodes: [] }, owned = new Map()) {
  let runs = 0
  for (let k = 0; k < 20; k++) {
    const out = reconcileSlate({ desired: desiredOf(v), current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: NOW })
    if (!out.plans.length) break
    runs += 1
    slate = out.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
    for (const r of out.ownedUpdates) owned.set(r.noteId, r)
  }
  return { slate, owned, runs }
}
const labelled = (slate) => slate.nodes.flatMap((n) => (n.relationships?.associations || []).filter((a) => a.label))

test('the views\' label size: readable beside the notes, under their 20 px words, what the placer measures', () => {
  assert.equal(ARCH_LABEL_SIZE, 15)
  assert.ok(ARCH_LABEL_SIZE > 13 && ARCH_LABEL_SIZE < DEFAULT_FONT)
  assert.equal(LABEL.fontSize, ARCH_LABEL_SIZE)
  assert.equal(LABEL.height, 21, '15 px Arial on a chip 4 taller (13 px: 19)')
})

test('every labelled line of a c4 view is drawn at ARCH_LABEL_SIZE, and slateboxjs/lines reads that size', () => {
  const { slate } = settle(containers())
  const lines = labelled(slate)
  assert.ok(lines.length >= 8, `${lines.length} labelled lines`)
  for (const a of lines) assert.equal(a.labelFontSize, ARCH_LABEL_SIZE, a.label)
  // an unlabelled line names no size
  for (const n of slate.nodes) for (const a of n.relationships?.associations || []) if (!a.label) assert.equal(a.labelFontSize, undefined)
  const layout = slateLineLayout(slate)
  for (const l of layout.lines) if (l.label) assert.equal(l.labelSize, ARCH_LABEL_SIZE, l.label)
})

test('a slate drawn before the size: one resize per recipe line, none for a person\'s line, then nothing', () => {
  const v = containers()
  const first = settle(v)
  // as PROD's slates are today: the same lines with no size
  const before = structuredClone(first.slate)
  for (const a of labelled(before)) delete a.labelFontSize
  const personLine = labelled(before)[0].id
  const owned = new Map(first.owned)
  owned.set(personLine, { ...owned.get(personLine), owner: 'person' })
  const out = reconcileSlate({ desired: desiredOf(v), current: before, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: NOW })
  const changes = out.plans.flatMap((p) => p.operations).filter((o) => o.kind === 'update_connections')
  const resized = changes.filter((o) => o.changes.labelFontSize === ARCH_LABEL_SIZE).flatMap((o) => o.connectionIds)
  assert.deepEqual(new Set(resized), new Set(labelled(before).map((a) => a.id).filter((id) => id !== personLine)))
  // nothing else is moved or relabelled by it
  for (const o of changes) assert.deepEqual(Object.keys(o.changes), ['labelFontSize'], JSON.stringify(o))
  assert.equal(out.plans.flatMap((p) => p.operations).filter((o) => o.kind !== 'update_connections').length, 0)
  const after = out.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, before)
  const again = reconcileSlate({ desired: desiredOf(v), current: after, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: NOW })
  assert.equal(again.plans.length, 0, 'a second run changes nothing')
  assert.equal(labelled(after).find((a) => a.id === personLine).labelFontSize, undefined, "the person's line keeps its own")
})

test('a size set on a recipe line after it was drawn (a person or an agent through edit_slate) is kept, run after run', () => {
  const v = containers()
  const first = settle(v)
  const slate = structuredClone(first.slate)
  const line = labelled(slate)[0]
  // labelFontSize is not an ownership prop: the line is still the recipe's
  line.labelFontSize = 22
  assert.equal(first.owned.get(line.id)?.owner, 'recipe')
  const out = reconcileSlate({ desired: desiredOf(v), current: slate, owned: new Map(first.owned), prefix: 'ga', instanceId: 'i1', slateId: 's1', now: NOW })
  const resized = out.plans.flatMap((p) => p.operations).filter((o) => o.kind === 'update_connections' && 'labelFontSize' in o.changes)
  assert.deepEqual(resized, [], 'the recipe resizes only lines that name no size')
})
