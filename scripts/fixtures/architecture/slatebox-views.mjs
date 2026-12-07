// Every view Living architecture draws of this repository (scripts/fixtures/architecture/slatebox-main.facts.json,
// its frozen facts), as slates: System context, Containers, Data, each container's Components and the
// larger parts' Modules (deeperParts, as github-architecture/run.mjs picks them), through reconcile and
// the engine's applier, with the legend card each one carries (reconcile card:box). Test support.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { buildModel } from '../../../web/app/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '../../../web/app/imports/api/common/architecture/rules.mjs'
import { specViews } from '../../../enterprise/recipes/github-architecture/views.mjs'
import { specFolders } from '../../../enterprise/recipes/github-architecture/folders.mjs'
import { deeperParts, MODULE_LIMITS } from '../../../enterprise/recipes/github-architecture/modules.mjs'
import { noteId, reconcileSlate } from '../../../enterprise/server/recipes/reconcile.mjs'

export const CARD = noteId('ga', 'card:box')

export function slateboxFacts() {
  return JSON.parse(readFileSync(new URL('./slatebox-main.facts.json', import.meta.url)))
}

/** The views, as specViews gives them for the facts (Modules for the parts run.mjs draws deeper on its own). */
export function slateboxViews() {
  const snap = slateboxFacts()
  const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
  const spec = rulesSpec(model, { context: snap.context })
  const files = [...new Set(model.modules.flatMap((x) => x.files))]
  const drills = deeperParts(spec, files, { auto: true, limit: MODULE_LIMITS.autoPerRun })
  const views = specViews(spec, { ref: 'main', folders: specFolders(spec), collections: model.evidence.meteor.collections, drills, files, fileEdges: model.fileEdges || [], facts: snap.facts, vendors: model.evidence.vendors || [] })
  return { snap, model, spec, views, drills }
}

/** A view drawn on a slate as Living architecture draws it (reconcile, then the engine's applier). */
export function viewSlate(view, name) {
  const asRun = (items) => items.map((n) => ({ ...n, link: n.link?.url || (n.link?.slate ? `https://app.test/canvas/${n.link.slate.role}` : undefined) }))
  let slate = { options: { name: name || view.name || view.role }, nodes: [] }
  const owned = new Map()
  for (let k = 0; k < 20; k++) {
    const out = reconcileSlate({ desired: { ...view, graph: { ...view.graph, nodes: asRun(view.graph.nodes) }, notes: asRun(view.notes || []) }, current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: `s-${view.role}-${view.key}`, now: new Date('2026-12-01T12:00:00Z') })
    if (!out.plans.length) break
    slate = out.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
    for (const r of out.ownedUpdates) owned.set(r.noteId, r)
  }
  assert.ok(slate.nodes.some((n) => n.options.id === CARD), `${view.role} ${view.key}: the legend card is on the slate`)
  return slate
}
