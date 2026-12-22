// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A pull request's impact, shared by Living architecture: code (its "Comment on pull requests" switch,
// github-architecture/pr.mjs) and Pull request impact (github-pr-impact, kept for the instances made
// before it was folded in, owner 2026-12-03). For each pull request the trigger names (at most 5 a run):
// the base's facts (kept between runs, scan.mjs) and the head's changed files, the two models compared,
// one slate per pull request, and one comment proposed (the runtime posts it only under the permission,
// else it becomes an action card). Skipped: the skip label, drafts (unless asked), and pull requests
// under the size floor with no manifest or infrastructure change. A merged pull request's slate moves to
// Pull requests › Merged; a closed one is deleted after 14 days unless a person edited it.
//
// options:
//   specOf(repo, baseModel, base) → the spec whose parts the slate is drawn in: Pull request impact
//                                   builds one on the fly (rulesSpec); Living architecture: code uses
//                                   the spec it keeps, so the names and keys are its slates' own
//   baseFacts(repo, sha)          → { facts, context, sha } or null: facts already kept for that commit
//                                   (the code recipe's facts:<repo> at the default branch's head)
//   marker                        the hidden mark the comment is found by again (edited in place)
//   baseKey                       the ledger row a base read is kept in for the next one: Pull request
//                                 impact's facts:<repo>; Living architecture: code keeps its own
//                                 pr-base:<repo>, so a pull request never replaces the default branch's facts
import { contextPath } from '/imports/api/common/architecture/context.mjs'
import { buildModel } from '/imports/api/common/architecture/model.mjs'
import { factsAt, headFacts } from '/imports/api/common/architecture/scan.mjs'
import { match as isCompose } from '/imports/api/common/architecture/extract/compose.mjs'
import { match as isHelm } from '/imports/api/common/architecture/extract/helm.mjs'
import { match as isTerraform } from '/imports/api/common/architecture/extract/terraform.mjs'
import { match as isServerless } from '/imports/api/common/architecture/extract/serverless.mjs'
import { match as isOpenapi } from '/imports/api/common/architecture/extract/openapi.mjs'
import { partsImpact } from '/imports/api/common/architecture/spec-impact.mjs'
import { prComment, prSlate } from './pr-render.mjs'

export const PR_PER_RUN = 5
export const PR_DEFAULTS = Object.freeze({ mode: 'both', skipLabel: 'no-slatebox', includeDrafts: false, minFiles: 3, summary: true })
const SUMMARY_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['bullets'],
  properties: { bullets: { type: 'array', maxItems: 3, items: { type: 'string', maxLength: 200 } } },
})
export const isInfraPath = (path) => contextPath(path) || isCompose(path) || isHelm(path) || isTerraform(path) || isServerless(path) || isOpenapi(path) || /(^|\/)(k8s|kubernetes|deploy|manifests)\/.*\.ya?ml$/.test(path)

/** The pull requests a trigger names: [{ repo, number, action }]. */
export function pullsOf(trigger) {
  const list = []
  const take = (t) => t?.repo && Number.isInteger(t.number) && list.push({ repo: t.repo, number: t.number, action: t.action ?? null })
  if (trigger?.kind === 'manual' || trigger?.kind === 'inbound') take(trigger.input || trigger.data || {})
  else {
    take(trigger)
    for (const p of trigger?.prs || []) take(p)
  }
  const seen = new Set()
  return list.filter((p) => !seen.has(`${p.repo}#${p.number}`) && seen.add(`${p.repo}#${p.number}`))
}

/**
 * The pull requests' slates, comments and events. config: { repos, exclude, include } and the pull
 * request settings (PR_DEFAULTS). → { slates, writes, partial, done }
 */
export async function pullRequestImpact(ctx, { config, specOf, baseFacts = async () => null, marker, baseKey = (repo) => `facts:${repo}` }) {
  const settings = { ...PR_DEFAULTS, ...config }
  const github = ctx.vendor.github
  const now = ctx.now()
  const slates = []
  const writes = []
  let partial = null
  const done = []
  const pulls = pullsOf(ctx.run.trigger).filter((p) => (config.repos || []).includes(p.repo))
  if (pulls.length > PR_PER_RUN) ctx.log('warn', 'many_pulls', `${pulls.length - PR_PER_RUN} pull requests wait for the next run`)

  for (const { repo, number } of pulls.slice(0, PR_PER_RUN)) {
    const pr = await github.pull(repo, number)
    const key = `${repo}#${number}`
    const kept = (await ctx.ledger.get(`pr:${key}`)) ?? null
    const labels = (pr.labels || []).map((l) => l.name)
    if (settings.skipLabel && labels.includes(settings.skipLabel)) {
      ctx.log('info', 'skipped_label', `#${number} has the ${settings.skipLabel} label`)
      continue
    }
    if (pr.draft && !settings.includeDrafts) {
      ctx.log('info', 'skipped_draft', `#${number} is a draft`)
      continue
    }
    // Closed: the slate kept from its last push moves (merged) or is set to go (closed), no new reading.
    if (pr.state === 'closed') {
      if (kept?.slate) {
        const slate = prSlate({ ...kept.render, pr: { ...kept.render.pr, head: pr.head }, merged: Boolean(pr.merged), closed: true, now })
        if (settings.mode !== 'comment') slates.push(slate)
        await ctx.ledger.upsert([{ key: `pr:${key}`, kind: 'pr', data: { ...kept, state: pr.merged ? 'merged' : 'closed', slate } }])
      }
      continue
    }
    if (kept?.headSha === pr.head.sha && kept.state === 'open') {
      ctx.log('info', 'unchanged', `#${number} is at the same commit`)
      continue
    }
    const files = await github.pullFiles(repo, number)
    if (files.length < settings.minFiles && !files.some((f) => isInfraPath(f.path))) {
      ctx.log('info', 'skipped_small', `#${number} changes ${files.length} file${files.length === 1 ? '' : 's'}`)
      continue
    }
    // the base's facts: those already kept for that very commit (no call), else read (kept for the next one)
    const known = await baseFacts(repo, pr.base.sha)
    let base = known && known.sha === pr.base.sha ? known : null
    if (!base) {
      const stored = (await ctx.ledger.get(baseKey(repo))) ?? null
      base = await factsAt(github, repo, pr.base.sha, { config, stored })
      await ctx.ledger.upsert([{ key: baseKey(repo), kind: 'facts', data: { sha: base.sha, configKey: base.configKey, facts: base.facts, context: base.context } }])
    }
    const head = await headFacts(github, repo, base, files, pr.head.sha, { config })
    if (head.unread.length) ctx.log('warn', 'files_unread', `${head.unread.length} changed files counted by path only`)
    const baseModel = buildModel({ repo, sha: pr.base.sha, facts: base.facts, context: base.context, config })
    const headModel = buildModel({ repo, sha: pr.head.sha, facts: head.facts, context: head.context, config })
    // the architecture's parts (components, and code containers with none) at the base, as the views draw
    // them (redesign S9): at most 12 boxes, the parts that depend on a change included
    const baseSpec = await specOf(repo, baseModel, base)
    const impact = partsImpact(baseModel, headModel, baseSpec, files.flatMap((f) => [f.path, f.previous].filter(Boolean)))
    const delta = impact.delta
    delete impact.delta
    const names = new Map(impact.modules.map((m) => [m.key, m.name]))
    const nameOf = (k) => names.get(k) ?? String(k).split(':').pop()

    let summary = null
    if (settings.summary !== false && !impact.empty) {
      const answer = await ctx.ai.json({
        purpose: 'pr_summary',
        schema: SUMMARY_SCHEMA,
        maxIn: 4000,
        maxOut: 250,
        prompt: {
          title: `${pr.title ?? ''}`.slice(0, 200),
          body: await ctx.quarantine(`${pr.body ?? ''}`.slice(0, 2000)),
          parts: impact.modules.map((m) => ({ name: m.name, change: m.kind })),
          newDependencies: delta.added.moduleEdges.map((e) => [nameOf(e.from), nameOf(e.to)]),
          droppedDependencies: delta.removed.moduleEdges.map((e) => [nameOf(e.from), nameOf(e.to)]),
          endpoints: { added: impact.endpoints.added.map((e) => `${e.method} ${e.path}`), removed: impact.endpoints.removed.map((e) => `${e.method} ${e.path}`) },
        },
      })
      if (answer?.bullets?.length) summary = answer.bullets.slice(0, 3).map((b) => `- ${`${b}`.replace(/\s+/g, ' ').trim()}`).join('\n')
      else partial = 'ai_refused'
    }
    const render = { repo, pr: { number, title: `${pr.title ?? ''}`.slice(0, 200), head: { sha: pr.head.sha } }, impact, summary }
    const slate = prSlate({ ...render, now })
    if (settings.mode !== 'comment') slates.push(slate)
    if (settings.mode !== 'slate') {
      writes.push({
        kind: 'github.pr_comment',
        target: { repo, number },
        body: { ...prComment({ impact, summary, marker }), slate: { role: 'pr', key } },
        key: `pr-comment:${key}`,
      })
    }
    await ctx.ledger.upsert([{ key: `pr:${key}`, kind: 'pr', data: { headSha: pr.head.sha, state: 'open', render, slate } }])
    ctx.emit('pr_impact.ready', { repo, number, headSha: pr.head.sha, ...impact.counts })
    for (const e of delta.added.moduleEdges.slice(0, 20)) ctx.emit('pr_impact.new_dependency', { repo, number, from: e.from, to: e.to })
    if (impact.counts.servicesChanged || files.some((f) => isInfraPath(f.path) && !contextPath(f.path)))
      ctx.emit('pr_impact.service_changed', { repo, number, added: impact.services.added.map((s) => s.key), removed: impact.services.removed.map((s) => s.key) })
    done.push(`#${number}`)
  }
  return { slates, writes, partial, done }
}
