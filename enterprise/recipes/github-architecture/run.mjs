// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// G1 run: for each repository the trigger names (a push names one; a schedule, Run now or an
// inbound call names all), read its facts at the default branch's head as cheaply as possible
// (scan.mjs), build the model, compare it with the last one, and draw the architecture from its spec
// (rules.mjs rulesSpec: people, the system, outside systems, containers, components and stores, every
// flow with evidence; synthesize is where the agent's spec comes in). The spec is built again only
// when the code changed; a run on the same commit draws from the spec it kept.
//
// Ledger rows (this instance's): facts:<repo> (paths and names), model:<repo>, spec:<repo>,
// flows:<repo> (each view's line state, for calm lines), chg:<repo>:<sha>:<what> (the What changed
// cards). The cursor keeps shas and deploy stamps.
import { buildModel, diffModels } from '/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '/imports/api/common/architecture/rules.mjs'
import { SPEC_VERSION } from '/imports/api/common/architecture/spec.mjs'
import { factsAt } from '/imports/api/common/architecture/scan.mjs'
import { commitUrl, shortSha } from '../_github-code/look.mjs'
import { apiSurface, changeBoards, changeRows, serviceMap } from './render.mjs'
import { specViews } from './views.mjs'
import { specFolders } from './folders.mjs'

const MERGE_LINE = /^Merge pull request #(\d+) from \S+(?:\n+([^\n]+))?/

/** The repositories a trigger is about. */
function reposOf(trigger, config) {
  const all = config.repos || []
  if (trigger?.kind === 'vendor' && trigger.event === 'github.push') {
    const named = [trigger.repo, ...(trigger.repos || [])].filter(Boolean)
    return all.filter((r) => named.includes(r))
  }
  return all
}

/**
 * The spec a repository is drawn from. The seam where the agent writes it (architect step): for now
 * the rules spec, unchanged. ctx: the run's context (ctx.ai, its budget); model: buildModel's, with
 * fileEdges; spec: rulesSpec(model). → { spec, partial: null | 'ai_refused' }
 */
export async function synthesize(ctx, model, spec) {
  return { spec, partial: null }
}

/** The spec of a model: the rules spec, then synthesize. */
async function specOf(ctx, model, context, config) {
  return synthesize(ctx, model, rulesSpec(model, { context, config: { tooling: config.tooling || [] } }))
}

export default async function run(ctx) {
  const config = { views: {}, labels: true, ...ctx.instance.config }
  const views = { serviceMap: true, modules: true, api: true, ...config.views }
  const trigger = ctx.run.trigger || {}
  const now = ctx.now()
  const cursor = { repos: {}, deploys: {}, ...(ctx.instance.cursor || {}) }
  const github = ctx.vendor.github
  const stats = { repos: 0, full: 0, incremental: 0, same: 0 }
  const writes = []
  let partial = null
  const touched = reposOf(trigger, config)

  for (const repo of touched) {
    const head = await github.head(repo)
    const stored = (await ctx.ledger.get(`facts:${repo}`)) ?? null
    const scan = await factsAt(github, repo, head.sha, { config, stored })
    stats.repos += 1
    stats[scan.mode] += 1
    const kept = scan.mode === 'same' ? await ctx.ledger.get(`model:${repo}`) : null
    if (kept) {
      ctx.log('info', 'unchanged', `${repo} is at ${shortSha(head.sha)} as before`)
      // a spec kept from before this version (or none yet): built again from the facts kept (no vendor call)
      const spec = await ctx.ledger.get(`spec:${repo}`)
      if (spec?.version !== SPEC_VERSION || spec.sha !== kept.sha) {
        const full = buildModel({ repo, sha: kept.sha, facts: scan.facts, context: scan.context, config })
        const made = await specOf(ctx, full, scan.context, config)
        if (made.partial) partial = made.partial
        await ctx.ledger.upsert([{ key: `spec:${repo}`, kind: 'spec', data: made.spec, sourceRef: commitUrl(repo, kept.sha) }])
      }
      continue
    }
    const model = { ...buildModel({ repo, sha: head.sha, facts: scan.facts, context: scan.context, config }), branch: head.defaultBranch, at: now }
    const before = (await ctx.ledger.get(`model:${repo}`)) ?? null
    const delta = diffModels(before, model)
    // A module renamed in code (the same files under a new folder): its note takes the person's
    // words and colors from the old one (reconcile reads carryFrom once).
    model.renamed = before ? delta.renamed : []
    await ctx.ledger.upsert([
      { key: `facts:${repo}`, kind: 'facts', data: { sha: scan.sha, configKey: scan.configKey, facts: scan.facts, context: scan.context }, sourceRef: commitUrl(repo, head.sha) },
      // (file-to-file imports are rebuilt from the facts whenever they are needed: not kept twice)
      { key: `model:${repo}`, kind: 'model', data: { ...model, fileEdges: undefined }, sourceRef: commitUrl(repo, head.sha) },
    ])
    const made = await specOf(ctx, model, scan.context, config)
    if (made.partial) partial = made.partial
    await ctx.ledger.upsert([{ key: `spec:${repo}`, kind: 'spec', data: made.spec, sourceRef: commitUrl(repo, head.sha) }])
    if (scan.skipped?.length) ctx.log('warn', 'files_skipped', `${scan.skipped.length} files over 1 MB in ${repo} were not read`)
    ctx.log('info', `scan_${scan.mode}`, `${repo} @ ${shortSha(head.sha)}: ${model.modules.length} modules, ${model.services.length} services, ${model.endpoints.length} endpoints`)

    // What changed, when there was a before to compare with (a first scan is not a change).
    if (before) {
      const merged = []
      for (const c of scan.commits || []) {
        const m = MERGE_LINE.exec(c.message)
        if (m) merged.push({ number: Number(m[1]), title: (m[2] || '').slice(0, 120) })
      }
      const rows = changeRows(repo, head.sha, delta, { at: now, before, after: model, merged })
      if (rows.length) await ctx.ledger.upsert(rows)
      for (const e of delta.added.moduleEdges.slice(0, 20)) ctx.emit('architecture.new_dependency', { repo, from: e.from, to: e.to })
      for (const c of delta.newCycles.slice(0, 10)) ctx.emit('architecture.cycle_detected', { repo, modules: c })
      for (const r of delta.renamed) ctx.emit('architecture.renamed', { repo, from: r.from, to: r.to, overlap: r.overlap })
      if (!delta.empty)
        ctx.emit('architecture.updated', {
          repo,
          sha: head.sha,
          // flat: an event's data is names and numbers (enterprise/common/recipes/events.mjs)
          modulesAdded: delta.added.modules.length, edgesAdded: delta.added.moduleEdges.length, servicesAdded: delta.added.services.length, endpointsAdded: delta.added.endpoints.length,
          modulesRemoved: delta.removed.modules.length, edgesRemoved: delta.removed.moduleEdges.length, servicesRemoved: delta.removed.services.length, endpointsRemoved: delta.removed.endpoints.length,
        })
      if (config.checkRun && trigger.event === 'github.push') {
        const changedModules = delta.added.modules.length + delta.removed.modules.length
        writes.push({
          kind: 'github.check_run',
          target: { repo, headSha: head.sha },
          body: {
            name: 'Slatebox architecture',
            title: delta.empty ? 'No architectural change' : 'Architecture changed',
            summary: `${changedModules} module${changedModules === 1 ? '' : 's'} changed, ${delta.added.moduleEdges.length} new dependenc${delta.added.moduleEdges.length === 1 ? 'y' : 'ies'}, ${model.cycles.length} cycle${model.cycles.length === 1 ? '' : 's'}.`,
            detailsSlate: { role: 'arch-containers', key: repo },
          },
          key: `check:${repo}:${head.sha}`,
        })
      }
    }

    cursor.repos[repo] = { sha: head.sha, at: now }
  }

  // An inbound deploy stamp ({ env, version }) lands on the Containers view's legend (and the service map's).
  if (trigger.kind === 'inbound' && trigger.input?.env && trigger.input?.version) {
    cursor.deploys[trigger.input.env] = { version: trigger.input.version, service: trigger.input.service ?? null, at: now }
  }
  ctx.setCursor(cursor)

  // What the project holds: every repository's views, from the specs kept (no vendor calls), each
  // container's components first, so every slate exists before any links to it.
  const models = []
  const slates = []
  for (const repo of config.repos) {
    const m = await ctx.ledger.get(`model:${repo}`)
    if (!m) continue
    models.push(m)
    const spec = await ctx.ledger.get(`spec:${repo}`)
    if (views.modules && spec) {
      const flowState = (await ctx.ledger.get(`flows:${repo}`)) ?? {}
      const stateOut = {}
      slates.push(...specViews(spec, { ref: m.branch || m.sha, flowState, stateOut, folders: specFolders(spec), collections: m.evidence?.meteor?.collections || {}, deploys: cursor.deploys }))
      if (JSON.stringify(stateOut) !== JSON.stringify(flowState)) await ctx.ledger.upsert([{ key: `flows:${repo}`, kind: 'flows', data: stateOut }])
    }
    if (views.api) slates.push({ ...apiSurface(m, { now }), ...(spec && { folder: specFolders(spec).product }) })
  }
  // the service map across repositories: only with two or more (one repository's is its Containers view)
  if (views.serviceMap && models.length > 1) slates.push(serviceMap(models, { deploys: cursor.deploys, now }))
  slates.push(...changeBoards(await ctx.ledger.since(now - 365 * 86400000, 'change'), { now }))
  const summary = models.length
    ? `${models.map((m) => `${m.repo} @ ${shortSha(m.sha)}`).join(', ')}: ${slates.filter((s) => s.role === 'arch-components').length} container views, ${models.reduce((n, m) => n + m.services.length, 0)} services, ${models.reduce((n, m) => n + m.endpoints.length, 0)} endpoints.`
    : 'No repository read yet.'
  return { desired: { slates, ...(partial && { partial }) }, writes, summary, stats }
}
