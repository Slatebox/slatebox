// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Living architecture: infrastructure's run. For each repository the trigger names (a push names one;
// the 6-hourly schedule, Run now or an inbound call names all): its infrastructure files' facts at the
// default branch's head (scan.mjs, as cheap as GitHub allows), the model (model.mjs). Then the clouds the
// live setting names, through ctx.vendor.clouds (read-only: lists only; a cloud that does not answer is
// logged and says nothing, so nothing is called missing because of it), read again at most every 30
// minutes on a push and on every scheduled run. Drift (drift.mjs) against every repository's model, and
// the slates (views.mjs). No agent request, no write outside Slatebox.
//
// Ledger rows: facts:<repo>, model:<repo>, live:<provider> (the last answer). Cursor: shas, the drift
// keys last seen (drift_found/drift_cleared), the clusters drawn (their slates go when they go), deploy stamps.
import { shortSha } from '../_github-code/look.mjs'
import { noneReadable, unreadableRepo, unreadableWords } from '../_github-code/unreadable.mjs'
import { infraFactsAt } from './scan.mjs'
import { buildInfraModel } from './model.mjs'
import { findDrift } from './drift.mjs'
import { clusterSlate, deploysSlate, driftBoard, overviewSlate, runtimeSlate, VIEW_ROLES } from './views.mjs'

export const LIVE_FRESH_MS = 30 * 60 * 1000
export const LIVE_KEPT = 500

function reposOf(trigger, config) {
  const all = config.repos || []
  if (trigger?.kind === 'vendor' && trigger.event === 'github.push') {
    const named = [trigger.repo, ...(trigger.repos || [])].filter(Boolean)
    return all.filter((r) => named.includes(r))
  }
  return all
}

// What changed in a cloud since its last answer, by resource id. A run that read only part of it (a cap, a
// list that failed for a passing reason: the registry's partialProviders; a list not read at all: unread),
// or other regions than last time, names nothing gone; nor anything of a kind either read may not have
// listed whole (partial; Kubernetes marks its kinds partial for drift only, so not there).
// what a cloud was asked for: its regions, and the projects or subscriptions picked
const askedFor = (entry) => [entry.regions, entry.projects, entry.subscriptions].flatMap((x) => (Array.isArray(x) ? x : []))
const asked = (row) => JSON.stringify(row.asked ?? row.regions ?? [])
function liveChanges(before, after) {
  if (!before?.ok || !after?.ok) return null
  const was = new Set((before.resources || []).map((r) => r.id))
  const now = new Set((after.resources || []).map((r) => r.id))
  const added = [...now].filter((id) => !was.has(id)).length
  if (after.partialRun || before.partialRun || after.unread || before.unread || asked(before) !== asked(after)) return { added, gone: 0 }
  const unsure = after.provider === 'kubernetes' ? new Set() : new Set([...(before.partial || []), ...(after.partial || [])])
  return { added, gone: (before.resources || []).filter((r) => !now.has(r.id) && !unsure.has(r.kind)).length }
}

const resourceKeys = (m) => (m?.resources || []).map((r) => r.key).sort().join('\n')

/** What the connected clouds run, each provider's answer kept (live:<provider>) and reused while fresh on a push. */
async function readClouds(ctx, config, { fresh }) {
  const wanted = (config.live || []).filter((l) => l && typeof l.provider === 'string')
  if (!wanted.length) return []
  const clouds = ctx.vendor.clouds
  const out = []
  for (const entry of wanted) {
    const kept = (await ctx.ledger.get(`live:${entry.provider}`)) ?? null
    if (fresh && kept?.ok && ctx.now() - kept.at < LIVE_FRESH_MS && asked(kept) === JSON.stringify(askedFor(entry))) {
      out.push(kept)
      continue
    }
    if (!clouds) {
      out.push({ provider: entry.provider, ok: false, error: 'not_connected' })
      continue
    }
    let answer
    try {
      answer = await clouds.list({ provider: entry.provider, regions: entry.regions || [], ...(entry.projects && { projects: entry.projects }), ...(entry.subscriptions && { subscriptions: entry.subscriptions }) })
    } catch (error) {
      answer = { provider: entry.provider, ok: false, error: error?.code || 'unreachable' }
    }
    if (!answer?.ok) {
      const why = answer?.error === 'sign_in_needed' ? 'connect it again in the recipe\'s settings' : answer?.error === 'not_set_up' ? 'it is not on here yet' : answer?.error === 'nothing_picked' ? 'pick what to draw in the recipe\'s settings' : 'no answer this run'
      ctx.log('warn', 'cloud_unanswered', `${entry.provider}: ${why}; nothing is marked as drift for it`)
      // disconnected: what it answered before is not kept either (a run at work when it was disconnected may have kept it once more)
      if (kept?.ok && answer?.error === 'sign_in_needed') await ctx.ledger.upsert([{ key: `live:${entry.provider}`, kind: 'live', data: { provider: entry.provider, ok: false, at: ctx.now() } }])
      out.push({ provider: entry.provider, ok: false, error: answer?.error || 'unreachable' })
      continue
    }
    // what is kept is capped: a kind cut short here may have more running, so it is never called missing (drift.mjs)
    const all = answer.resources || []
    const keptNow = all.slice(0, LIVE_KEPT)
    const cut = all.slice(LIVE_KEPT).map((r) => r.kind)
    const row = {
      provider: entry.provider, ok: true, at: ctx.now(), regions: answer.regions || entry.regions || [], kinds: answer.kinds || [], partial: [...new Set([...(answer.partial || []), ...cut])], resources: keptNow,
      // asked for: the regions, projects or subscriptions (kept apart from what a cloud read when none is picked), whether it reads only some, whether this run read only part
      asked: askedFor(entry), ...(answer.regionScoped && { regionScoped: true }), ...((answer.partialRun || cut.length) && { partialRun: true }), ...(answer.unread && { unread: true }),
    }
    const changed = liveChanges(kept, row)
    if (changed && (changed.added || changed.gone)) ctx.log('info', 'cloud_changed', `${entry.provider}: ${changed.added} new and ${changed.gone} gone since the last read${row.partialRun || row.unread ? ' (only part of it was read this time, so nothing is called gone)' : ''}`)
    for (const note of (answer.notes || []).slice(0, 3)) ctx.log('info', 'cloud_note', `${entry.provider}: ${`${note}`.slice(0, 200)}`)
    await ctx.ledger.upsert([{ key: `live:${entry.provider}`, kind: 'live', data: row }])
    out.push(row)
  }
  return out
}

export default async function run(ctx) {
  const config = { views: {}, live: [], ...ctx.instance.config }
  const views = { overview: true, clusters: true, deploys: true, runtimeMap: true, ...config.views }
  const trigger = ctx.run.trigger || {}
  const now = ctx.now()
  const cursor = { repos: {}, drift: {}, clusters: [], deploys: {}, ...(ctx.instance.cursor || {}) }
  const github = ctx.vendor.github
  const stats = { repos: 0, full: 0, incremental: 0, same: 0 }

  // one repository the GitHub App cannot read is skipped with a note naming it; the others are drawn
  const touched = reposOf(trigger, config)
  const unreadable = []
  for (const repo of touched) {
    try {
      const head = await github.head(repo)
      // whether GitHub says the repository is private, and when, kept on every run as the code recipe does:
      // "Anyone with the link can view the architecture" opens a public repository's slates and closes
      // them once it is made private or not read again lately (server/recipes/public-view.mjs)
      const visibility = typeof head.private === 'boolean' ? { private: head.private, visibilityAt: now } : {}
      cursor.repos[repo] = { ...(cursor.repos[repo] || {}), ...visibility }
      const stored = (await ctx.ledger.get(`facts:${repo}`)) ?? null
      const scan = await infraFactsAt(github, repo, head.sha, { config, stored })
      stats.repos += 1
      stats[scan.mode] += 1
      if (scan.mode === 'same' && (await ctx.ledger.get(`model:${repo}`))) {
        ctx.log('info', 'unchanged', `${repo} is at ${shortSha(head.sha)} as before`)
        continue
      }
      const before = (await ctx.ledger.get(`model:${repo}`)) ?? null
      const model = { ...buildInfraModel({ repo, sha: head.sha, facts: scan.facts }), branch: head.defaultBranch, at: now }
      await ctx.ledger.upsert([
        { key: `facts:${repo}`, kind: 'facts', data: { sha: scan.sha, configKey: scan.configKey, facts: scan.facts } },
        { key: `model:${repo}`, kind: 'model', data: model },
      ])
      if (scan.skipped?.length) ctx.log('warn', 'files_skipped', `${scan.skipped.length} files over 1 MB in ${repo} were not read`)
      ctx.log('info', `scan_${scan.mode}`, `${repo} @ ${shortSha(head.sha)}: ${model.resources.length} resources, ${model.clusters.length} clusters, ${model.deploys.length} deploy workflows`)
      if (!before || resourceKeys(before) !== resourceKeys(model) || (before.deploys || []).length !== model.deploys.length)
        ctx.emit('infrastructure.updated', { repo, sha: head.sha, resources: model.resources.length, clusters: model.clusters.length, workflows: model.deploys.length })
      cursor.repos[repo] = { ...cursor.repos[repo], sha: head.sha, at: now }
    } catch (error) {
      if (!unreadableRepo(error)) throw error
      ctx.log('warn', 'repo_unreadable', unreadableWords(repo))
      unreadable.push(repo)
    }
  }
  if (unreadable.length && unreadable.length === touched.length && touched.length === (config.repos || []).length) throw noneReadable(unreadable)
  if (trigger.kind === 'inbound' && trigger.input?.env && trigger.input?.version) {
    cursor.deploys[trigger.input.env] = { version: trigger.input.version, service: trigger.input.service ?? null, at: now }
  }

  const models = []
  for (const repo of config.repos || []) {
    const m = await ctx.ledger.get(`model:${repo}`)
    if (m) models.push(m)
  }
  // the clouds: read again on a schedule or by hand; a push reuses an answer younger than 30 minutes
  const live = await readClouds(ctx, config, { fresh: trigger.kind === 'vendor' })
  const drift = live.length ? findDrift(models, live) : null
  if (drift) {
    // the items each cloud gave last time (key → provider); a cloud that did not answer keeps its own
    const before = cursor.drift && !Array.isArray(cursor.drift) ? cursor.drift : {}
    const answered = new Set(drift.checked)
    const carried = Object.fromEntries(Object.entries(before).filter(([, provider]) => !answered.has(provider)))
    const current = Object.fromEntries(drift.items.map((d) => [d.key, d.provider]))
    for (const d of drift.items.filter((x) => !(x.key in before)).slice(0, 20)) ctx.emit('infrastructure.drift_found', { type: d.type, provider: d.provider, kind: d.kind, name: d.name, ...(d.repo && { repo: d.repo }) })
    for (const [k, provider] of Object.entries(before).filter(([x, p]) => answered.has(p) && !(x in current)).slice(0, 20)) ctx.emit('infrastructure.drift_cleared', { provider, key: k.slice(0, 200) })
    cursor.drift = Object.fromEntries(Object.entries({ ...carried, ...current }).slice(0, 200))
    if (drift.items.length) ctx.log('info', 'drift', `${drift.items.filter((d) => d.type === 'missing').length} in a repository and not running, ${drift.items.filter((d) => d.type === 'unmanaged').length} running and in no repository${drift.more ? ` (and ${drift.more} more)` : ''}`)
  } else cursor.drift = {}

  const slates = []
  const drop = []
  const clusters = []
  for (const m of models) {
    if (views.overview) slates.push(overviewSlate(m))
    if (views.clusters) for (const c of m.clusters) {
      slates.push(clusterSlate(m, c))
      clusters.push(c.key)
    }
    if (views.deploys && m.deploys.length) slates.push(deploysSlate(m))
    else drop.push(`${VIEW_ROLES.deploys}/${m.repo}`)
  }
  for (const k of (cursor.clusters || []).filter((x) => !clusters.includes(x))) drop.push(`${VIEW_ROLES.cluster}/${k}`)
  cursor.clusters = clusters.slice(0, 100)
  if (views.runtimeMap && (models.length > 1 || live.length)) slates.push(runtimeSlate(models, { drift, deploys: cursor.deploys }))
  else drop.push(`${VIEW_ROLES.runtime}/runtime`)
  if (live.length) slates.push(driftBoard(drift))
  else drop.push(`${VIEW_ROLES.drift}/drift`)
  ctx.setCursor(cursor)

  const total = models.reduce((n, m) => n + m.resources.length, 0)
  const summary = models.length
    ? `${models.map((m) => `${m.repo} @ ${shortSha(m.sha)}`).join(', ')}: ${total} resources, ${clusters.length} cluster${clusters.length === 1 ? '' : 's'}${drift ? `, ${drift.items.length} drift item${drift.items.length === 1 ? '' : 's'}` : ''}.`
    : 'No repository read yet.'
  return { desired: { slates, drop, ...(unreadable.length && { partial: 'unreadable' }) }, writes: [], summary, stats }
}
