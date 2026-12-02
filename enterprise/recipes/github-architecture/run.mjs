// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// G1 run: for each repository the trigger names (a push names one; a schedule, Run now or an
// inbound call names all), read its facts at the default branch's head as cheaply as possible
// (scan.mjs), build the model, compare it with the last one, and draw the architecture from its spec
// (rules.mjs rulesSpec: people, the system, outside systems, containers, components and stores, every
// flow with evidence), written by the architect agent when it may (architect.mjs). The spec is built
// again only when the code changed, or when a person renamed a box on a slate (their name is kept as
// a fixed fact); a run on the same commit draws from the spec it kept.
//
// Ledger rows (this instance's): facts:<repo> (paths and names), model:<repo>, spec:<repo>,
// architect:<repo> (the agent's last answer and its structure), overrides:<repo> (a person's names),
// flows:<repo> (each view's line state, for calm lines), chg:<repo>:<sha>:<what> (the What changed
// cards). The cursor keeps shas and deploy stamps.
import { buildModel, diffModels } from '/imports/api/common/architecture/model.mjs'
import { SPEC_VERSION } from '/imports/api/common/architecture/spec.mjs'
import { factsAt } from '/imports/api/common/architecture/scan.mjs'
import { commitUrl, shortSha } from '../_github-code/look.mjs'
import { apiSurface, changeBoards, changeRows, serviceMap } from './render.mjs'
import { specViews } from './views.mjs'
import { specFolders } from './folders.mjs'
import { architectSpec, readOverrides } from './architect.mjs'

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

/** The spec of a model: the architect's (architect.mjs), kept in the ledger with its state. */
async function specOf(ctx, repo, model, context, config, sourceRef) {
  const stored = (await ctx.ledger.get(`architect:${repo}`)) ?? null
  const overrides = (await ctx.ledger.get(`overrides:${repo}`)) ?? {}
  const made = await architectSpec(ctx, { model, context, config, stored, overrides })
  if (made.calls) ctx.log('info', 'architect', `${repo}: the agent described the architecture in ${made.calls} request${made.calls === 1 ? '' : 's'}${made.partial ? ' (in part)' : ''}`)
  await ctx.ledger.upsert([
    { key: `architect:${repo}`, kind: 'architect', data: made.state },
    { key: `spec:${repo}`, kind: 'spec', data: made.spec, sourceRef },
  ])
  return made
}

/** The boxes of each view a person may have renamed: [{ role, key, keys }] from the spec drawn. */
const viewsOf = (spec) => [
  { role: 'arch-context', key: spec.repo, keys: spec.views.context },
  { role: 'arch-containers', key: spec.repo, keys: [...spec.views.containers, ...spec.views.context.filter((k) => !k.startsWith('sys:'))] },
  ...Object.entries(spec.views.components || {}).map(([key, keys]) => ({ role: 'arch-components', key, keys })),
]

/** Names a person typed on the slates since the last run, added to overrides:<repo>. → whether any changed. */
async function takeOverrides(ctx, repo) {
  const spec = await ctx.ledger.get(`spec:${repo}`)
  const state = await ctx.ledger.get(`architect:${repo}`)
  if (!spec?.views || !state?.drawn) return false
  const found = await readOverrides(ctx, viewsOf(spec), state.drawn)
  const now = (await ctx.ledger.get(`overrides:${repo}`)) ?? { names: {} }
  const names = { ...(now.names || {}), ...found }
  if (JSON.stringify(names) === JSON.stringify(now.names || {})) return false
  await ctx.ledger.upsert([{ key: `overrides:${repo}`, kind: 'overrides', data: { names } }])
  ctx.log('info', 'overrides', `${repo}: kept ${Object.keys(found).length} name${Object.keys(found).length === 1 ? '' : 's'} a person gave on the slates`)
  return true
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
      // a spec kept from before this version (or none yet), or a box a person renamed: built again from
      // the facts kept (no vendor call; a person's name alone asks no agent)
      const renamed = await takeOverrides(ctx, repo)
      const spec = await ctx.ledger.get(`spec:${repo}`)
      if (renamed || spec?.version !== SPEC_VERSION || spec.sha !== kept.sha) {
        const full = buildModel({ repo, sha: kept.sha, facts: scan.facts, context: scan.context, config })
        const made = await specOf(ctx, repo, full, scan.context, config, commitUrl(repo, kept.sha))
        if (made.partial) partial = made.partial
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
    await takeOverrides(ctx, repo)
    const made = await specOf(ctx, repo, model, scan.context, config, commitUrl(repo, head.sha))
    if (made.partial) partial = made.partial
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
