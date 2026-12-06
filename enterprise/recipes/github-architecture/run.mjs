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
import { buildModel } from '/imports/api/common/architecture/model.mjs'
import { libraryParts } from '/imports/api/common/architecture/element-look.mjs'
import { diffCounts, specDiff } from '/imports/api/common/architecture/spec-diff.mjs'
import { SPEC_VERSION } from '/imports/api/common/architecture/spec.mjs'
import { factsAt } from '/imports/api/common/architecture/scan.mjs'
import { commitUrl, shortSha } from '../_github-code/look.mjs'
import { noneReadable, unreadableRepo, unreadableWords } from '../_github-code/unreadable.mjs'
import { apiSurface, changeBoards, changeRows } from './render.mjs'
import { isPullTrigger, runPullRequests } from './pr.mjs'
import { specViews } from './views.mjs'
import { specFolders } from './folders.mjs'
import { architectSpec, nameConcepts, readOverrides } from './architect.mjs'
import { deeperParts, MODULE_LIMITS } from './modules.mjs'
import { OVERVIEW_KEY, OVERVIEW_ROLE, overviewSlate } from './overview.mjs'

// at most this many parts drawn one level deeper per recipe (the latest asked for are kept)
const MAX_DRILLS = 20
// A preview's note (runner.mjs NOTE_CODES preview_first_pass): no agent while its person waits
export const PREVIEW_FIRST_PASS = Object.freeze({
  agent: 'Preview: first pass, drawn from the code alone. Turn on has the agent name and describe every part.',
  code: 'Preview: first pass, drawn from the code.',
})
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
 * The spec of a model: the architect's (architect.mjs), kept in the ledger with its state, and what
 * changed since the spec kept before (spec-diff.mjs; null on a first spec). The spec remembers the commit
 * its architecture last changed at (drawnSha): a push that only edits code keeps it, so no note changes.
 */
async function specOf(ctx, repo, model, context, config, sourceRef, beforeModel = null) {
  const stored = (await ctx.ledger.get(`architect:${repo}`)) ?? null
  const overrides = (await ctx.ledger.get(`overrides:${repo}`)) ?? {}
  const kept = (await ctx.ledger.get(`spec:${repo}`)) ?? null
  const made = await architectSpec(ctx, { model, context, config, stored, overrides })
  const comparable = kept?.version === SPEC_VERSION ? kept : null
  const filesOf = (m) => [...new Set((m?.modules || []).flatMap((x) => x.files))].sort()
  made.diff = comparable ? specDiff(comparable, made.spec, beforeModel ? { files: { before: filesOf(beforeModel), after: filesOf(model) } } : {}) : null
  made.before = comparable
  made.spec.drawnSha = made.diff?.empty ? comparable.drawnSha ?? comparable.sha : made.spec.sha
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
  // a pull request (Comment on pull requests): its own slate and comment, nothing else redrawn
  if (isPullTrigger(ctx.run.trigger)) return runPullRequests(ctx)
  // A preview is a first pass from the code alone: the agent (slow and metered) is not asked while its person
  // waits; Turn on's first run asks it (DOGFOOD-ARCH-1, 2026-12-06: ~15 agent requests in a row for two real
  // repositories never answered within the preview's minute; the scan and drawing alone take ~2 s)
  const previewing = ctx.run.mode === 'preview'
  const config = { views: {}, labels: true, ...ctx.instance.config, ...(previewing && { preview: true }) }
  if (previewing) ctx.log('info', 'preview_first_pass', config.labels === false ? PREVIEW_FIRST_PASS.code : PREVIEW_FIRST_PASS.agent)
  const views = { modules: true, api: true, code: true, ...config.views }
  const trigger = ctx.run.trigger || {}
  const now = ctx.now()
  const cursor = { repos: {}, deploys: {}, drills: [], ...(ctx.instance.cursor || {}) }
  const github = ctx.vendor.github
  const stats = { repos: 0, full: 0, incremental: 0, same: 0 }
  const writes = []
  let partial = null
  const touched = reposOf(trigger, config)

  // one repository the GitHub App cannot read is skipped with a note naming it; the others are drawn
  const unreadable = []
  for (const repo of touched) {
    try {
      const head = await github.head(repo)
      // whether GitHub says the repository is private, and when it was read, kept on every run (a repository
      // made private closes its architecture to anyone with the link at its next run; one not read again
      // within a day and a half closes too: server/recipes/public-view.mjs)
      const visibility = typeof head.private === 'boolean' ? { private: head.private, visibilityAt: now } : {}
      cursor.repos[repo] = { ...(cursor.repos[repo] || {}), ...visibility }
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
        // (or a spec a preview left unfinished: drawn without the agent, or its agent time ran out: architect.mjs)
        const unfinished = Boolean((await ctx.ledger.get(`architect:${repo}`))?.unfinished)
        if (renamed || unfinished || spec?.version !== SPEC_VERSION || spec.sha !== kept.sha) {
          const full = buildModel({ repo, sha: kept.sha, facts: scan.facts, context: scan.context, config })
          const made = await specOf(ctx, repo, full, scan.context, config, commitUrl(repo, kept.sha))
          if (made.partial) partial = made.partial
        }
        continue
      }
      const model = { ...buildModel({ repo, sha: head.sha, facts: scan.facts, context: scan.context, config }), branch: head.defaultBranch, at: now }
      const beforeModel = (await ctx.ledger.get(`model:${repo}`)) ?? null
      await ctx.ledger.upsert([
        { key: `facts:${repo}`, kind: 'facts', data: { sha: scan.sha, configKey: scan.configKey, facts: scan.facts, context: scan.context }, sourceRef: commitUrl(repo, head.sha) },
        // (file-to-file imports are rebuilt from the facts whenever they are needed: not kept twice)
        { key: `model:${repo}`, kind: 'model', data: { ...model, fileEdges: undefined }, sourceRef: commitUrl(repo, head.sha) },
      ])
      await takeOverrides(ctx, repo)
      const made = await specOf(ctx, repo, model, scan.context, config, commitUrl(repo, head.sha), beforeModel)
      if (made.partial) partial = made.partial
      if (scan.skipped?.length) ctx.log('warn', 'files_skipped', `${scan.skipped.length} files over 1 MB in ${repo} were not read`)
      ctx.log('info', `scan_${scan.mode}`, `${repo} @ ${shortSha(head.sha)}: ${model.modules.length} modules, ${model.services.length} services, ${model.endpoints.length} endpoints`)

      // What changed, when there was a spec before to compare with (a first scan is not a change). An
      // empty diff (a push that only edits code) makes no card, no event and so no pull request.
      const delta = made.diff
      if (delta) {
        const merged = []
        for (const c of scan.commits || []) {
          const m = MERGE_LINE.exec(c.message)
          if (m) merged.push({ number: Number(m[1]), title: (m[2] || '').slice(0, 120) })
        }
        const rows = changeRows(repo, head.sha, delta, { at: now, before: made.before, after: made.spec, merged })
        if (rows.length) await ctx.ledger.upsert(rows)
        const nameOf = (key) => made.spec.elements.find((e) => e.key === key)?.name ?? made.before.elements.find((e) => e.key === key)?.name ?? key
        // flat: an event's data is names and numbers (enterprise/common/recipes/events.mjs)
        for (const f of delta.added.flows.slice(0, 20)) ctx.emit('architecture.new_flow', { repo, from: f.from, to: f.to, fromName: nameOf(f.from), toName: nameOf(f.to), intent: f.intent ?? null, protocol: f.protocol ?? null })
        for (const c of delta.newCycles.slice(0, 10)) ctx.emit('architecture.cycle_detected', { repo, parts: c, names: c.map(nameOf) })
        for (const r of delta.renamed) ctx.emit('architecture.renamed', { repo, key: r.key, from: r.from, to: r.to })
        if (!delta.empty) ctx.emit('architecture.updated', { repo, sha: head.sha, ...diffCounts(delta) })
        if (config.checkRun && trigger.event === 'github.push') {
          const counts = diffCounts(delta)
          const boxes = counts.containersAdded + counts.componentsAdded + counts.outsideAdded + counts.storesAdded + counts.containersRemoved + counts.componentsRemoved + counts.outsideRemoved + counts.storesRemoved
          writes.push({
            kind: 'github.check_run',
            target: { repo, headSha: head.sha },
            body: {
              name: 'Slatebox architecture',
              title: delta.empty ? 'No architectural change' : 'Architecture changed',
              summary: `${boxes} part${boxes === 1 ? '' : 's'} added or removed, ${counts.flowsAdded} new link${counts.flowsAdded === 1 ? '' : 's'}, ${delta.newCycles.length} new import cycle${delta.newCycles.length === 1 ? '' : 's'}.`,
              detailsSlate: { role: 'arch-containers', key: repo },
            },
            key: `check:${repo}:${head.sha}`,
          })
        }
      }

      cursor.repos[repo] = { sha: head.sha, at: now, ...visibility }
    } catch (error) {
      if (!unreadableRepo(error)) throw error
      ctx.log('warn', 'repo_unreadable', unreadableWords(repo))
      unreadable.push(repo)
      partial = partial || 'unreadable'
    }
  }
  if (unreadable.length && unreadable.length === touched.length && touched.length === (config.repos || []).length) throw noneReadable(unreadable)

  // An inbound deploy stamp ({ env, version }) lands on the Containers view's legend.
  if (trigger.kind === 'inbound' && trigger.input?.env && trigger.input?.version) {
    cursor.deploys[trigger.input.env] = { version: trigger.input.version, service: trigger.input.service ?? null, at: now }
  }
  // A part drawn one level deeper on request (architecture.drill): kept, so later runs keep its Modules view.
  if (trigger.kind === 'inbound' && typeof trigger.input?.drill === 'string') {
    const key = trigger.input.drill
    if (!cursor.drills.includes(key)) cursor.drills = [...cursor.drills, key].slice(-MAX_DRILLS)
  }
  ctx.setCursor(cursor)

  // What the project holds: every repository's views, from the specs kept (no vendor calls), each
  // container's components first, so every slate exists before any links to it.
  const models = []
  const slates = []
  const noApi = []
  // the organization overview (two or more repositories read): every view's trail starts there
  const overviewEntries = []
  for (const repo of config.repos) {
    const m = await ctx.ledger.get(`model:${repo}`)
    const spec = m ? await ctx.ledger.get(`spec:${repo}`) : null
    if (m && spec) overviewEntries.push({ repo, spec, model: m })
  }
  const overview = views.modules ? overviewSlate(overviewEntries) : null
  const overviewCrumb = overview && { role: OVERVIEW_ROLE, key: OVERVIEW_KEY, text: overview.notes[0].text }
  // parts drawn one level deeper on their own, shared by the repositories (each at least a few)
  const autoPerRepo = Math.max(MODULE_LIMITS.autoPerRepoMin, Math.floor(MODULE_LIMITS.autoPerRun / Math.max(1, config.repos.length)))
  for (const repo of config.repos) {
    const m = await ctx.ledger.get(`model:${repo}`)
    if (!m) continue
    models.push(m)
    const spec = await ctx.ledger.get(`spec:${repo}`)
    if (views.modules && spec) {
      const flowState = (await ctx.ledger.get(`flows:${repo}`)) ?? {}
      const stateOut = {}
      // the parts drawn one level deeper (their Modules views): each one a person asked for, and the
      // larger parts on their own (views.code), with the files, imports and facts they are drawn from
      // (from the facts kept)
      const asked = cursor.drills.filter((k) => k.startsWith(`cmp:${repo}:`) && spec.elements.some((e) => e.key === k && e.kind === 'component'))
      for (const k of cursor.drills.filter((x) => x.startsWith(`cmp:${repo}:`) && !asked.includes(x))) ctx.log('warn', 'drill_gone', `${k} is no longer a part of ${repo}: its Modules view is not drawn`)
      let code = { files: [], fileEdges: [], facts: {}, vendors: m.evidence?.vendors || [] }
      let drills = asked
      if (asked.length || views.code) {
        const facts = await ctx.ledger.get(`facts:${repo}`)
        const full = facts ? buildModel({ repo, sha: m.sha, facts: facts.facts, context: facts.context, config }) : null
        if (full) code = { ...code, files: [...new Set(full.modules.flatMap((x) => x.files))], fileEdges: full.fileEdges || [], facts: facts.facts || {} }
        drills = deeperParts(spec, code.files, { requested: asked, auto: views.code, limit: autoPerRepo })
      }
      // the agent's names for each deeper part's concepts, asked again only for a part whose concepts changed
      let conceptNames = {}
      if (drills.length) {
        const storedNames = (await ctx.ledger.get(`concepts:${repo}`)) ?? {}
        const parts = drills.map((k) => spec.elements.find((e) => e.key === k)).map((part) => ({ part, ctr: spec.elements.find((e) => e.key === part.parent) }))
        const named = await nameConcepts(ctx, { parts, files: code.files, facts: code.facts, vendors: code.vendors, config, stored: storedNames })
        conceptNames = named.names
        if (named.calls) ctx.log('info', 'architect', `${repo}: the agent named the modules of ${named.calls} part${named.calls === 1 ? '' : 's'}`)
        if (JSON.stringify(named.state) !== JSON.stringify(storedNames)) await ctx.ledger.upsert([{ key: `concepts:${repo}`, kind: 'concepts', data: named.state }])
      }
      // a library's parts drawn as what they do (renderer, data model, layout...), not as servers
      slates.push(...specViews(libraryParts(spec, m), { ref: m.branch || m.sha, flowState, stateOut, folders: specFolders(spec), collections: m.evidence?.meteor?.collections || {}, deploys: cursor.deploys, drills, ...code, conceptNames, overview: overviewCrumb }))
      if (JSON.stringify(stateOut) !== JSON.stringify(flowState)) await ctx.ledger.upsert([{ key: `flows:${repo}`, kind: 'flows', data: stateOut }])
    }
    // the API surface only for a repository with endpoints: a library's would only say it has none
    // (2026-12-02); one drawn before is deleted to the trash (desired.drop)
    if (views.api && m.endpoints?.length) slates.push({ ...apiSurface(m, { now }), ...(spec && { folder: specFolders(spec).product }) })
    else if (views.api) noApi.push(`api/${repo}`)
  }
  // the overview last: it links down to every repository's System context, made above
  if (overview) slates.push(overview)
  slates.push(...changeBoards(await ctx.ledger.since(now - 365 * 86400000, 'change'), { now }))
  const summary = models.length
    ? `${models.map((m) => `${m.repo} @ ${shortSha(m.sha)}`).join(', ')}: ${slates.filter((s) => s.role === 'arch-components').length} container views, ${models.reduce((n, m) => n + m.services.length, 0)} services, ${models.reduce((n, m) => n + m.endpoints.length, 0)} endpoints.`
    : 'No repository read yet.'
  // (the service map is Living architecture: infrastructure's Runtime map now: retiredRoles deletes it)
  // fewer than two repositories: an overview drawn before goes (to the trash, as a person's Delete)
  const drop = [...noApi, ...(overview || !views.modules ? [] : [`${OVERVIEW_ROLE}/${OVERVIEW_KEY}`])]
  return { desired: { slates, drop, ...(partial && { partial }) }, writes, summary, stats }
}
