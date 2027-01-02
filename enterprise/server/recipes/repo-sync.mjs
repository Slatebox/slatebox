// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// "Sync to GitHub" on every recipe (owner 2026-12-06; enterprise/common/recipes/repo-sync.mjs): the
// service side. instance.repoSync holds the person's choice; a keeper (a github-mermaid-sync instance,
// one per owner, repository and branch) writes the files of every recipe that syncs there, each its own
// source (config.sources: its folder and its files, by file list, never by folder), with a permission
// per source (grantedFor). Two recipes of one person on one repository and branch share one keeper, one
// branch and one pull request (Living architecture's code and infrastructure share slatebox/architecture);
// another person's gets its own branch (slatebox/<name>-<tag>). Living architecture: code keeps its
// companion (companions.mjs): its files stay the keeper's own (top-level), so its pull requests go on as
// they are, and the other sources join that keeper.
// Free everywhere: no plan check anywhere here, on Cloud or self-hosted.
import { randomBytes } from 'node:crypto'
import { EACH_READ_REPO, REPO_SYNC_ERRORS, WRITE_STOPS, cloudsOf, defaultRepoSync, normalizeRepoSync, permissionWords, publicAlso, publicYesOf, repoSyncBlock, repoSyncLine, recipeSlug, yesCoversClouds } from '../../common/recipes/repo-sync.mjs'
import { defaultTriggers } from '../../common/recipes/manifest.mjs'
import { genericFilesFor, slateMapRows } from '../../recipes/github-mermaid-sync/files-generic.mjs'
import { infraFilesFor } from '../../recipes/github-mermaid-sync/files-infra.mjs'
import { sourcePaths } from '../../recipes/github-mermaid-sync/sources.mjs'
import { shownPullRequest } from '/imports/api/common/pr-ready-words.mjs'
import { saidMark } from './public-gate.mjs'
import { byRoleKey } from './role-keys.mjs'

export const KEEPER = 'github-mermaid-sync'
const ARCHITECTURE = 'github-architecture'
// recipe.updated waits this long for more changes, so a push that runs two recipes makes one sync
export const RECIPE_UPDATED_DEBOUNCE_MS = 2 * 60 * 1000
const RECIPE_UPDATED = Object.freeze({ kind: 'recipe_event', event: 'recipe.updated', debounceMs: RECIPE_UPDATED_DEBOUNCE_MS })
const FAILURES_TO_PAUSE = 5
// "Save to repo now" on a recipe: at most this many keeper runs an hour, per recipe (counted on its keepers)
const SAVES_PER_HOUR = 30
// an agent's yes to a public repository or the default branch: issued with the 409, used once, for 10 minutes
const AGENT_CONFIRM_MS = 10 * 60 * 1000
// the repositories of a recipe that are checked, and shown, before a yes to public ones
const CHECKED = 12

const tag = (text) => {
  let h = 0x811c9dc5
  for (const ch of `${text}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0
  return h.toString(36)
}
/** A keeper's id: one per owner, project, repository and branch (two refreshes at once make one). */
export const keeperId = (ownerId, repo, branch, projectId = '') => {
  const p = projectId ? `|${projectId}` : ''
  return `rs-${tag(`${ownerId}|${repo}|${branch}${p}`)}${tag(`${branch}|${repo}|${ownerId}${p}`)}`
}

/** Living architecture: code's sync is fixed (its companion keeps docs/architecture/ through slatebox/architecture, for each repository it reads). */
export const fixedSync = (manifest) => repoSyncBlock(manifest).layout === 'c4'

/** The scope of a source's grant on its keeper (§5). */
export function grantFor(repoSync, repo, branch) {
  const paths = [`${repoSync.folder}**`]
  if (repoSync.mode === 'pull_request') return { kind: 'github.pull_request', scope: { repos: [repo], branchPrefix: branch, paths } }
  return { kind: 'github.commit', scope: { repos: [repo], branch, paths, ...(repoSync.mode === 'default_branch' && { defaultBranch: true }) } }
}

/** What the activity log keeps of a recipe's Sync to GitHub: where its files go and how, or that it is off. */
export const syncPlace = (sync) => (sync.repo === EACH_READ_REPO ? 'each repository it reads' : sync.repo)
export const syncDetails = (sync) => (sync.on ? { to: syncPlace(sync), mode: sync.mode || 'pull_request' } : { mode: 'off' })

/** The repositories a source syncs to: its one, or each it reads ('@read'). */
export function targetRepos(instance) {
  const sync = instance?.repoSync
  if (!sync?.on || !sync.repo) return []
  if (sync.repo !== EACH_READ_REPO) return [sync.repo]
  return [...new Set([...(instance.config?.repos || []), ...(instance.config?.repo ? [instance.config.repo] : [])])].filter((r) => typeof r === 'string')
}

/** A RepoSyncView's state from its keeper. */
export function syncState(instance, keeper) {
  if (!instance?.repoSync?.on) return 'off'
  if (!keeper) return 'waiting'
  if (keeper.state === 'paused') return keeper.pausedReason === 'repo_sync_failing' ? 'failing' : 'paused'
  if (keeper.lock) return 'syncing'
  const last = keeper.cursor?.lastSync
  if (last?.publicHold || last?.held?.length) return 'held'
  if ((keeper.failures || 0) > 0) return 'failing'
  if (keeper.state !== 'active') return 'waiting'
  return keeper.lastRun ? 'ok' : 'waiting'
}

/**
 * deps: { instances, runs, store, permissions, recipeFor, projects, queue, clock, record, refuse, purge,
 *         syncMapChanged, resolveMatch, matchFor, nextDueFor, repoCheck(userId, repo, { branch }), connectUrl,
 *         gate (public-gate.mjs: cloudsNow, mapsNow, asking, askedOn, giveYes), origin(), refreshCompanions(archId, options), mayReachOutside(principal), watchSlatesFor }
 */
export function createRepoSync(deps) {
  const { instances, runs, permissions, recipeFor, projects, queue, clock, record, refuse, purge, syncMapChanged = () => {}, resolveMatch = async (_m, match) => match, matchFor, nextDueFor = () => null, repoCheck = null, gate = { cloudsNow: async (instance) => cloudsOf(instance), mapsNow: async () => new Map(), asking: async () => [], askedOn: async () => null, giveYes: async () => null }, connectUrl = async () => null, origin = () => '', refreshCompanions = async () => [], mayReachOutside, watchSlatesFor } = deps
  const manifestOf = (instance) => recipeFor(instance)?.manifest || null
  const usesCompanion = (instance) => instance?.recipeId === ARCHITECTURE
  const modeOf = (keeper) => keeper?.config?.mode || 'pull_request'
  /** Another recipe (or Living architecture's own files) on this keeper: it decides how the keeper writes. */
  const sharedBy = (keeper, sourceId) => Boolean(keeper && (keeper.companionOf || (keeper.config?.sources || []).some((s) => s.instanceId !== sourceId)))

  /** The files one source keeps in one repository. */
  async function filesOf(instance, repo, repoSync, listed) {
    const manifest = manifestOf(instance)
    const block = repoSyncBlock(manifest)
    const shareIdOf = new Map(listed.map((s) => [s._id, s.shareId]))
    const names = new Map(listed.map((s) => [s.shareId, s.name]))
    const visible = new Map(listed.map((s) => [s.shareId, (s.slateVisibility ?? s.visibility) === 'public']))
    if (block.layout === 'infra') return infraFilesFor({ repo, slateMap: byRoleKey(instance.slateMap), shareIdOf, folder: repoSync.folder, diagramFormat: repoSync.diagramFormat, pages: repoSync.pages, isPublic: (id) => visible.get(id) === true, names })
    const outputs = new Map((manifest?.outputs || []).map((o) => [o.role, o]))
    const roles = Array.isArray(repoSync.include?.roles) ? repoSync.include.roles : null
    const slates = slateMapRows(byRoleKey(instance.slateMap))
      .filter((r) => (r.role === 'status' ? repoSync.include?.status !== false : !roles || roles.includes(r.role)))
      .map((r) => ({ role: r.role, key: r.key, shareId: shareIdOf.get(r.slateId), output: outputs.get(r.role) || { role: r.role }, name: names.get(shareIdOf.get(r.slateId)), public: visible.get(shareIdOf.get(r.slateId)) === true }))
      .filter((r) => r.shareId)
    return genericFilesFor({ slates, folder: repoSync.folder, diagramFormat: repoSync.diagramFormat, pages: repoSync.pages })
  }

  /**
   * The keeper a source uses in a repository: its own (by owner, project, repository and branch), or
   * null. A keeper never spans projects: it runs with one project's access, switches and readers.
   */
  const keeperOf = async (instance, repo, branch) => instances.findOne({ recipeId: KEEPER, ownerId: instance.ownerId, projectId: instance.projectId, 'config.repo': repo, 'config.branch': branch, state: { $nin: ['deleted'] } })

  /**
   * The branch a source writes to in a repository: its own, unless another person's (or another
   * project's) keeper is there. Once chosen it stays: a source already in a keeper on that branch
   * (or its suffixed one) keeps it, so another keeper going away never moves it to a new branch.
   */
  async function branchIn(instance, repo, repoSync) {
    const branch = repoSync.branch
    if (repoSync.mode !== 'pull_request') return branch
    const mine = await instances.findOne({ recipeId: KEEPER, 'config.repo': repo, $or: [{ sourceIds: instance._id }, { companionOf: instance._id }], state: { $nin: ['deleted'] } })
    if (mine && (mine.config?.branch === branch || `${mine.config?.branch}`.startsWith(`${branch}-`))) return mine.config.branch
    const others = (await instances.find({ recipeId: KEEPER, 'config.repo': repo, 'config.branch': branch }).toArray()).filter((k) => !(k.ownerId === instance.ownerId && k.projectId === instance.projectId))
    if (!others.length) return branch
    const sameOwner = others.some((k) => k.ownerId === instance.ownerId)
    return `${branch}-${tag(sameOwner ? `${instance.ownerId}|${instance.projectId}` : instance.ownerId)}`.slice(0, 89)
  }

  /**
   * A folder another keeper (another person's, another project's, another branch's) already keeps in
   * the same repository: two keepers writing one folder would replace and retire each other's files.
   */
  async function folderTakenElsewhere(instance, repo, branch, folder) {
    const others = await instances.find({ recipeId: KEEPER, 'config.repo': repo, state: { $nin: ['deleted'] } }).toArray()
    for (const k of others) {
      if (k.ownerId === instance.ownerId && k.projectId === instance.projectId && k.config?.branch === branch) continue
      const other = (k.config?.sources || []).find((s) => s.instanceId !== instance._id && s.folder === folder)
      if (other) return { instanceId: k.ownerId === instance.ownerId ? other.instanceId : null, name: k.ownerId === instance.ownerId ? other.name || other.recipeId : 'Another person\'s recipe' }
    }
    return null
  }

  /** How a keeper another recipe shares writes, when this source asks for another way: refused. */
  function modeConflict(keeper, sourceId, mode) {
    if (!sharedBy(keeper, sourceId) || modeOf(keeper) === mode) return null
    const words = { pull_request: 'through a pull request', branch: 'by commits to that branch', default_branch: 'by commits to the default branch' }
    return `Another recipe already syncs to ${keeper.config?.branch} in ${keeper.config?.repo} ${words[modeOf(keeper)]}. Pick the same way, or another branch.`
  }

  /** Every keeper a source writes through (as the source's entry, or Living architecture's companion). */
  const keepersOf = async (sourceId) => instances.find({ recipeId: KEEPER, $or: [{ sourceIds: sourceId }, { companionOf: sourceId }] }).toArray()

  /** A folder another source (or Living architecture's own files) already keeps in that keeper. */
  function folderTakenIn(keeper, sourceId, folder) {
    if (!keeper) return null
    const other = (keeper.config?.sources || []).find((s) => s.instanceId !== sourceId && s.folder === folder)
    if (other) return { instanceId: other.instanceId, name: other.name || other.recipeId }
    if (keeper.companionOf && keeper.companionOf !== sourceId && (keeper.config?.folder || 'docs/architecture/') === folder) return { instanceId: keeper.companionOf, name: 'Living architecture: code' }
    return null
  }

  /** Takes a source out of a keeper (sync off, a repository dropped, the recipe deleted). Its files stay in the repository. */
  async function detach(keeper, sourceId) {
    const sources = (keeper.config?.sources || []).filter((s) => s.instanceId !== sourceId)
    const sourceIds = (keeper.sourceIds || []).filter((id) => id !== sourceId)
    for (const g of await permissions.liveGrants(keeper._id).catch(() => [])) {
      if (g.grantedFor === sourceId) await deps.store.grants.updateOne({ _id: g._id }, { $set: { revokedAt: new Date(clock()), revokedBy: 'repo-sync', replaced: true } })
    }
    if (!sources.length && !keeper.companionOf && !(keeper.config?.maps || []).length && !(keeper.config?.followed || []).length) {
      await purge(keeper._id)
      syncMapChanged(keeper.watchSlates || [])
      await record('recipe.deleted', keeper, { outcome: 'repo_sync_off' })
      return null
    }
    const config = { ...keeper.config, sources }
    const watchSlates = watchSlatesFor(manifestOf(keeper), config)
    await instances.updateOne({ _id: keeper._id }, { $set: { config, sourceIds, watchSlates, updated: new Date(clock()) }, $inc: { rev: 1 } })
    syncMapChanged([...(keeper.watchSlates || []), ...watchSlates])
    return { ...keeper, config, sourceIds, watchSlates }
  }

  /**
   * The keepers a source writes through, made to match its repoSync and slates (spec §7 refreshKeepers):
   * called on setRepoSync, after a source run that changed slates, on pause and resume. Living
   * architecture: code keeps its companion (refreshCompanions). Never throws when quiet is set.
   */
  async function refreshKeepers(sourceId, { principal = null, grant = false, quiet = true, run = false } = {}) {
    try {
      const source = await instances.findOne({ _id: sourceId })
      if (!source) return []
      if (usesCompanion(source)) return await refreshCompanions(sourceId, { principal, grant })
      const entry = recipeFor({ recipeId: KEEPER })
      if (!entry) return []
      const sync = source.repoSync?.on ? source.repoSync : null
      const repos = source.state === 'deleted' ? [] : targetRepos(source)
      const existing = await keepersOf(sourceId)
      const out = []
      // keepers it no longer writes through: detach (its files stay)
      const wanted = new Set()
      for (const repo of repos) wanted.add(`${repo}|${await branchIn(source, repo, sync)}`)
      for (const k of existing) if (!wanted.has(`${k.config?.repo}|${k.config?.branch}`)) await detach(k, sourceId)
      if (!sync || !repos.length) return []
      const listed = await projects.listSlates(source.projectId, { folders: true }).catch(() => [])
      const clouds = await gate.cloudsNow(source)
      for (const repo of repos) {
        const branch = await branchIn(source, repo, sync)
        let keeper = await keeperOf(source, repo, branch)
        const taken = folderTakenIn(keeper, sourceId, sync.folder) || (await folderTakenElsewhere(source, repo, branch, sync.folder))
        if (taken) {
          if (!quiet) refuse(409, 'folder_taken', `${taken.name} already keeps ${sync.folder} in ${repo}. Pick another folder.`, { by: taken })
          continue
        }
        const clash = modeConflict(keeper, sourceId, sync.mode)
        if (clash) {
          if (!quiet) refuse(409, 'mode_conflict', clash, { mode: modeOf(keeper) })
          continue
        }
        const now = new Date(clock())
        if (!keeper) {
          const config = { repo, folder: sync.folder, branch, mode: sync.mode, ...(sync.mode === 'default_branch' && { defaultBranch: branch }), reviewers: sync.reviewers || [], sources: [], ...(origin() && { origin: origin() }) }
          let match = matchFor(entry.manifest, config)
          try {
            match = await resolveMatch(entry.manifest, match, source.ownerId)
          } catch {
            // resolved again when it turns on
          }
          keeper = {
            _id: keeperId(source.ownerId, repo, branch, source.projectId), recipeId: KEEPER, recipeVersion: entry.manifest.version, projectId: source.projectId, ownerId: source.ownerId, orgId: source.orgId ?? null,
            name: `Sync to GitHub · ${repo}`.slice(0, 120), config, triggers: [...defaultTriggers(entry.manifest), { ...RECIPE_UPDATED }, { kind: 'manual' }],
            match, state: 'draft', pausedBy: null, pausedReason: null, applyMode: 'auto', firstRunKept: true, sourceIds: [],
            nextDueAt: null, debounceUntil: null, pendingTrigger: null, watchSlates: [], slateSaves: [], savesDueAt: null, lock: null, cursor: {}, slateMap: {}, failures: 0, lastRun: null,
            colorIndex: source.colorIndex ?? 0, created: now, updated: now, rev: 0,
          }
          try {
            await instances.insertOne(keeper)
            await record('recipe.created', keeper, { outcome: 'repo_sync' })
          } catch (error) {
            if (error?.code !== 11000) throw error
            keeper = await instances.findOne({ _id: keeper._id })
            if (!keeper) continue
          }
        }
        const files = await filesOf(source, repo, sync, listed)
        const layout = repoSyncBlock(manifestOf(source)).layout
        // Two sources refreshed at once (code and infrastructure after one push) each rewrite the
        // keeper's source list: written only over the keeper as read (rev), else read again.
        let before = null
        let set = null
        for (let attempt = 0; attempt < 5; attempt += 1) {
          if (attempt) {
            keeper = await instances.findOne({ _id: keeper._id })
            if (!keeper) break
          }
          before = (keeper.config?.sources || []).find((s) => s.instanceId === sourceId) || null
          // its own yes to a public repository goes with its own files, never the keeper's other sources
          const next = { instanceId: sourceId, recipeId: source.recipeId, name: source.name, folder: sync.folder, layout, files, ...publicYesOf(source, repo, clouds) }
          const keeps = new Set(sourcePaths(next))
          const retired = [...new Set([...(before?.retired || []), ...(before ? sourcePaths(before) : [])])].filter((f) => !keeps.has(f) && f.startsWith(sync.folder)).slice(-100)
          if (retired.length) next.retired = retired
          const sources = [...(keeper.config?.sources || []).filter((s) => s.instanceId !== sourceId), next]
          // how it writes is the keeper's own (set when it was made, or by its only source): one source never switches it for the others
          const alone = !sharedBy(keeper, sourceId)
          const config = { ...keeper.config, sources, ...(alone && { mode: sync.mode, ...(sync.mode === 'default_branch' ? { defaultBranch: branch } : {}) }), allowHeld: [...new Set([...(keeper.config?.allowHeld || []), ...(source.repoSync?.allowHeld || [])])].slice(0, 40), ...(origin() && { origin: origin() }) }
          delete config.confirmedPublic
          if (alone && sync.mode !== 'default_branch') delete config.defaultBranch
          set = {
            config, sourceIds: [...new Set([...(keeper.sourceIds || []), sourceId])],
            watchSlates: watchSlatesFor(entry.manifest, config),
            triggers: (keeper.triggers || []).map((t) => (t.kind === 'recipe_event' && t.event === RECIPE_UPDATED.event ? { ...RECIPE_UPDATED } : t)),
          }
          if (!set.triggers.some((t) => t.kind === 'recipe_event' && t.event === RECIPE_UPDATED.event)) set.triggers.push({ ...RECIPE_UPDATED })
          // on with its source: a source that is on and has slates; paused for its own failures stays paused
          const ready = source.state === 'active' && files.length > 0
          if (keeper.state === 'draft' && ready) {
            try {
              set.match = await resolveMatch(entry.manifest, matchFor(entry.manifest, config), keeper.ownerId)
              set.state = 'active'
              set.nextDueAt = nextDueFor(keeper.triggers, clock())
            } catch {
              // not installed there (yet): it stays waiting
            }
          }
          const done = await instances.updateOne({ _id: keeper._id, rev: keeper.rev ?? 0 }, { $set: { ...set, updated: new Date(clock()) }, $inc: { rev: 1 } })
          if (done?.matchedCount !== 0) break
          set = null
        }
        if (!keeper || !set) continue
        syncMapChanged([...(keeper.watchSlates || []), ...set.watchSlates])
        const wasDraft = keeper.state === 'draft'
        keeper = { ...keeper, ...set, rev: (keeper.rev ?? 0) + 1 }
        // the permission its words name, given by the person turning it on (or their agent with recipes:grant)
        if (grant && principal && mayReachOutside(principal) && principal.userId === source.ownerId) {
          const { kind, scope } = grantFor(sync, repo, branch)
          const live = await permissions.liveGrants(keeper._id).catch(() => [])
          const same = live.find((g) => g.grantedFor === sourceId && g.kind === kind && JSON.stringify(g.scope) === JSON.stringify(scope))
          if (!same) await permissions.grant(principal.userId, keeper, kind, scope, null, { grantedFor: sourceId })
        }
        // a first run at once; changed files wait for the keeper's recipe.updated (debounced), unless asked now
        // (a yes that no longer covers it too: the keeper's next run says what waits)
        const yesChanged = Boolean(before) && Boolean(before.confirmedPublic) !== Boolean(publicYesOf(source, repo, clouds).confirmedPublic)
        if (keeper.state === 'active' && (wasDraft || run)) {
          await queue.enqueue(keeper, { kind: 'manual', by: source.ownerId, reason: wasDraft ? 'first run' : 'files changed' }).catch(() => null)
          if (wasDraft) await record('recipe.enabled', keeper, { outcome: 'repo_sync' })
        } else if (keeper.state === 'active' && (yesChanged || JSON.stringify(before?.files || []) !== JSON.stringify(files))) {
          // folded with the recipe.updated the same source run sends: one sync for both (a full one)
          if (queue.trigger) await queue.trigger(keeper._id, { kind: 'recipe_event', event: RECIPE_UPDATED.event, from: sourceId, full: true }, { debounceMs: RECIPE_UPDATED_DEBOUNCE_MS }).catch(() => null)
          else await queue.enqueue(keeper, { kind: 'manual', by: source.ownerId, reason: 'files changed' }).catch(() => null)
        }
        out.push(keeper)
      }
      return out
    } catch (error) {
      if (!quiet) throw error
      return []
    }
  }

  /**
   * Connect GitHub's fix: GitHub's install screen (back to the wizard when installId is given), or,
   * on a server whose GitHub App is not set up yet, where an admin sets it up (github_app_missing).
   */
  async function connectFix(userId, installId = null) {
    try {
      const url = await Promise.resolve(connectUrl(userId, 'github', installId ? { installId } : null))
      return { code: 'github_not_installed', words: REPO_SYNC_ERRORS.github_not_installed.words, ...(url && { url }) }
    } catch (error) {
      if (error?.code === 'github_app_missing') return { code: 'github_app_missing', words: REPO_SYNC_ERRORS.github_app_missing.words, admin: true }
      return { code: 'github_not_installed', words: REPO_SYNC_ERRORS.github_not_installed.words }
    }
  }

  /** Whether a public repository waits for the person's yes: a slate only the team can see, none made yet, or a cloud it draws. */
  const asksFor = (team) => Boolean(team.fresh || team.privateSlates || team.clouds)

  /** The team-only slates a recipe would put in a public repository: its count, or fresh (no slates yet: whatever it makes); clouds: its slates may name what runs in one. */
  async function teamOnlyIn(instance) {
    const ids = new Set(Object.values(instance?.slateMap || {}))
    if (!instance || !ids.size) return { privateSlates: 0, fresh: true, ...(cloudsOf(instance).length && { clouds: true }) }
    const listed = await projects.listSlates(instance.projectId, { folders: true }).catch(() => [])
    const privateSlates = listed.filter((s) => ids.has(s._id) && (s.slateVisibility ?? s.visibility) !== 'public').length
    return { privateSlates, fresh: false, ...(cloudsOf(instance).length && { clouds: true }) }
  }

  /** The mark of what a page shows before a yes to a public repository, with a cloud: where it writes, which of them are public (of those it checks), its clouds. */
  const shownMark = (repos, open, clouds) => saidMark([[...repos].sort(), open.filter((repo) => repos.slice(0, CHECKED).includes(repo)).sort(), clouds])
  const shown = async (instance, repos, open) => {
    const clouds = instance ? await gate.cloudsNow(instance) : []
    return clouds.length ? { said: shownMark(repos, open, clouds) } : {}
  }

  /** One repository's facts and what to fix (no fix when all is well). */
  async function factsFor(principal, repo, { writeMode, branch, installId }) {
    const facts = repoCheck ? await repoCheck(principal.userId, repo, { branch: writeMode === 'default_branch' ? null : branch }).catch(() => null) : null
    if (!facts?.installed) return { facts: null, fix: await connectFix(principal.userId, installId) }
    let fix = null
    if (!facts.canRead) fix = { code: 'repo_access_lost', words: REPO_SYNC_ERRORS.repo_access_lost.words, ...(facts.settingsUrl && { url: facts.settingsUrl }) }
    else if (facts.writeStop) fix = { code: facts.writeStop, words: REPO_SYNC_ERRORS[facts.writeStop].words }
    else if (!facts.canWrite) fix = { code: 'app_cannot_write', words: REPO_SYNC_ERRORS.app_cannot_write.words, ...(facts.settingsUrl && { url: facts.settingsUrl }) }
    else if (facts.branchProtected && writeMode !== 'pull_request') fix = { code: 'protected_branch', words: REPO_SYNC_ERRORS.protected_branch.words }
    return { facts, fix }
  }

  /** The person's check of a repository before turning sync on (recipes.checkRepoSync). */
  async function checkRepoSync(principal, { repo, writeMode = 'pull_request', branch = null, folder = null, instance = null, installId = null }) {
    const out = { repo, installed: false, canRead: false, canWrite: false, private: true, defaultBranch: null, branchExists: false, branchProtected: false, folderTaken: null, sharesWith: [], publicWarning: null, fix: null, ...(instance && fixedSync(manifestOf(instance)) && { fixed: true }) }
    // each repository a recipe reads: every one of them checked (installed, can write, public)
    if (repo === EACH_READ_REPO) {
      const repos = instance ? targetRepos({ ...instance, repoSync: { on: true, repo: EACH_READ_REPO } }) : []
      const each = []
      for (const one of repos.slice(0, CHECKED)) {
        const { facts, fix } = await factsFor(principal, one, { writeMode, branch, installId })
        each.push({ repo: one, installed: Boolean(facts), private: facts ? facts.private !== false : true, ...(fix && { fix }) })
      }
      const publicRepos = each.filter((r) => r.installed && !r.private).map((r) => r.repo)
      const first = each.find((r) => r.fix)
      Object.assign(out, { installed: each.every((r) => r.installed), canRead: true, canWrite: !each.some((r) => ['app_cannot_write', ...WRITE_STOPS].includes(r.fix?.code)), private: !publicRepos.length, repos: each, ...(first && { fix: first.fix }) })
      if (publicRepos.length) out.publicWarning = { ...(await teamOnlyIn(instance)), repos: publicRepos, ...(await shown(instance, repos, publicRepos)) }
      return out
    }
    const { facts, fix } = await factsFor(principal, repo, { writeMode, branch, installId })
    if (!facts) return { ...out, fix }
    Object.assign(out, { installed: true, canRead: facts.canRead, canWrite: facts.canWrite && !facts.writeStop, private: facts.private, defaultBranch: facts.defaultBranch, branchExists: facts.branchExists, branchProtected: facts.branchProtected, fix })
    const ownerId = instance?.ownerId || principal.userId
    const name = writeMode === 'default_branch' ? facts.defaultBranch : branch
    const keeper = name ? await instances.findOne({ recipeId: KEEPER, ownerId, ...(instance?.projectId && { projectId: instance.projectId }), 'config.repo': repo, 'config.branch': name }) : null
    if (keeper) {
      out.folderTaken = folder ? folderTakenIn(keeper, instance?._id || null, folder) : null
      const ids = [...new Set([...(keeper.sourceIds || []), ...(keeper.companionOf ? [keeper.companionOf] : [])])].filter((id) => id !== instance?._id)
      for (const id of ids) {
        const other = await instances.findOne({ _id: id })
        if (other) out.sharesWith.push({ instanceId: other._id, name: other.name })
      }
      if (out.folderTaken && !out.fix) out.fix = { code: 'folder_taken', words: REPO_SYNC_ERRORS.folder_taken.words }
      const clash = modeConflict(keeper, instance?._id || null, writeMode)
      if (clash && !out.fix) out.fix = { code: 'mode_conflict', words: clash }
    }
    if (!out.folderTaken && folder && name && instance) {
      const elsewhere = await folderTakenElsewhere(instance, repo, name, folder)
      if (elsewhere) {
        out.folderTaken = elsewhere
        if (!out.fix) out.fix = { code: 'folder_taken', words: REPO_SYNC_ERRORS.folder_taken.words }
      }
    }
    // a public repository: the person says yes first, unless every slate the recipe has is public now
    if (facts.private === false) {
      const team = await teamOnlyIn(instance)
      if (asksFor(team)) out.publicWarning = { ...team, ...(await shown(instance, [repo], [repo])) }
    }
    return out
  }

  /**
   * An agent's yes to a public repository or the default branch (spec §5): its first call answers 409
   * with a confirmationId; only a second call carrying that id (its person said yes) counts. Used once.
   */
  async function agentConfirmed(principal, instance, kind, target, confirmationId) {
    if (principal.kind !== 'agent') return true
    const held = instance.repoSyncConfirm || null
    const subject = principal.tokenId || principal.clientId || principal.userId
    const fits = held && typeof confirmationId === 'string' && held.id === confirmationId && held.kind === kind && held.target === target && held.subject === subject && new Date(held.expiresAt).getTime() > clock()
    if (fits) {
      await instances.updateOne({ _id: instance._id, 'repoSyncConfirm.id': held.id }, { $unset: { repoSyncConfirm: '' } })
      return true
    }
    return false
  }
  async function issueConfirmation(principal, instance, kind, target) {
    if (principal.kind !== 'agent') return {}
    const id = `rsc_${randomBytes(15).toString('base64url').replace(/[^A-Za-z0-9]/g, '').padEnd(20, '0').slice(0, 20)}`
    const expiresAt = new Date(clock() + AGENT_CONFIRM_MS)
    await instances.updateOne({ _id: instance._id }, { $set: { repoSyncConfirm: { id, kind, target, subject: principal.tokenId || principal.clientId || principal.userId, expiresAt } } })
    return { confirmationId: id, expiresAt: expiresAt.toISOString() }
  }

  /**
   * The yes to a public repository given on a card that waits for it: slates mapped by hand (Diagrams as code), or the pull
   * request of a recipe built from words. It is for what that card said and nothing else (public-gate.mjs giveYes), so
   * whoever says it sends what they were shown (confirmSaid, the card's why.said); an agent asks its person with the
   * card's own words first. A card that says something else by now is no yes: it is looked at again.
   * → the recipe, or null: no card was named and nothing waits for one.
   */
  async function confirmOnCard(principal, instance, { confirmPublic, confirmCard, confirmSaid, confirmationId }) {
    const isPrivate = async (repo) => (repoCheck ? await repoCheck(principal.userId, repo, { branch: null }).catch(() => null) : null)?.private === true
    const maps = instance.recipeId === KEEPER ? await gate.mapsNow(instance, { copies: true }) : null
    if (confirmCard === null) {
      const repo = instance.config?.repo
      const cards = await gate.asking(instance)
      if (maps ? !repo || !maps.size : !cards.length) return null
      if (maps && (![...maps.values()].some((m) => m.held) || (await isPrivate(repo)))) return instance
      refuse(409, 'confirm_public', `${maps ? `${repo} is public, and a slate here shows` : 'A change here shows'} what runs in your cloud. Say yes on the change that waits for it.`, { cards, onlyClouds: true })
    }
    const asked = await gate.askedOn(instance, confirmCard)
    const changed = () => refuse(409, 'card_changed', 'This change is not the one you saw any more. Look at it again, then approve it.', { cards: [confirmCard] })
    if (!asked || (confirmSaid !== null && confirmSaid !== asked.said)) changed()
    // (its slate was changed since, and holds nothing of a cloud now: the card still has the file as it was)
    if (asked.mapped && !asked.slates.some((s) => maps?.has(s.shareId))) refuse(409, 'slate_changed', 'This slate has changed since, so there is nothing to say yes to. Press Run now for a new change.')
    if (await isPrivate(asked.repo)) return instance
    const agent = principal.kind === 'agent'
    if (!confirmPublic || (agent && !(await agentConfirmed(principal, instance, 'public', asked.said, confirmationId)))) refuse(409, 'confirm_public', `${asked.fact} Anyone on the internet will be able to read it there. Confirm to go on.`, { repo: asked.repo, repos: [asked.repo], cardId: asked.cardId, onlyClouds: true, ...(await issueConfirmation(principal, instance, 'public', asked.said)) })
    if (!agent && confirmSaid === null) changed()
    const after = await gate.giveYes(instance, asked, { by: principal.userId, at: new Date(clock()) })
    if (!after) changed()
    await record('recipe.repo_sync_confirmed', instance, { mode: 'public', to: asked.repo })
    return after
  }

  /**
   * recipes.setRepoSync: on, changed or off. Refusals: 400 bad_repo_sync {problems}, 409 confirm_public
   * {count}, 409 confirm_default_branch, 409 folder_taken {by}, 409 mode_conflict, 409 github_not_installed
   * {connectUrl}, 409 github_app_missing, 403 app_cannot_write {fixUrl}, 409 card_changed. An agent's confirmPublic or
   * confirmDefaultBranch counts only with the confirmationId its first call was given.
   */
  async function setRepoSync(principal, instance, { repoSync, confirmPublic = false, confirmDefaultBranch = false, allowHeld = null, confirmationId = null, confirmCard = null, confirmSaid = null, confirmClouds = null }) {
    const manifest = manifestOf(instance)
    if (!manifest) refuse(404, 'unknown_recipe', 'There is no such recipe.')
    if (confirmCard !== null || (instance.recipeId === KEEPER && repoSync?.on === true) || (instance.spec && confirmPublic && !Object.keys(repoSync || {}).length)) {
      const said = await confirmOnCard(principal, instance, { confirmPublic, confirmCard, confirmSaid, confirmationId })
      if (said) return said
    }
    if (!repoSyncBlock(manifest).offered) refuse(400, 'bad_repo_sync', 'This recipe keeps files itself; it has no Sync to GitHub option.', { problems: ['This recipe keeps files itself.'] })
    const current = instance.repoSync || null
    // the slug is fixed when sync is first turned on: a later rename never moves the files or the pull request
    const name = current?.slug || recipeSlug(instance)
    // Living architecture: code writes where its companion writes: each repository it reads, docs/architecture/, one pull request
    const asked = fixedSync(manifest) && repoSync && typeof repoSync === 'object' ? { ...repoSync, repo: EACH_READ_REPO, folder: repoSyncBlock(manifest).folder, branch: repoSyncBlock(manifest).branch, mode: 'pull_request' } : repoSync
    const { value, problems } = normalizeRepoSync(asked, manifest, { name, current: current || defaultRepoSync(manifest, { name }) })
    if (problems.length) refuse(400, 'bad_repo_sync', problems[0], { problems })
    const now = new Date(clock())
    const stamp = { updated: now, updatedBy: principal.userId, viaAgent: principal.kind === 'agent' ? principal.tokenId || principal.clientId || 'agent' : null }
    if (!value.on) {
      const next = { ...(current || {}), ...value, on: false, keeperId: null, slug: name, ...stamp }
      await instances.updateOne({ _id: instance._id }, { $set: { repoSync: next, updated: now }, $inc: { rev: 1 } })
      const off = { ...instance, repoSync: next }
      if (usesCompanion(instance)) await refreshCompanions(instance._id)
      else for (const k of await keepersOf(instance._id)) await detach(k, instance._id)
      if (current?.on) await record('recipe.repo_sync_changed', instance, syncDetails({ on: false }))
      return off
    }
    if (value.mode === 'default_branch' && value.repo === EACH_READ_REPO) refuse(400, 'bad_repo_sync', 'Commit to the default branch of one repository at a time.', { problems: ['Commit to the default branch of one repository at a time.'] })
    // GitHub's facts for each repository it writes to (one named, or each it reads)
    const repos = value.repo === EACH_READ_REPO ? targetRepos({ ...instance, repoSync: { ...value, on: true } }) : [value.repo]
    // a yes given before a cloud was connected is no yes any more, for any repository: what runs there would go with it
    const clouds = await gate.cloudsNow(instance)
    const keptPublic = current?.confirmedPublic && yesCoversClouds(current.confirmedPublic, clouds) ? [...new Set([...(current.confirmedPublic.repos || []), ...(current.confirmedPublic.repo ? [current.confirmedPublic.repo] : [])])].filter((r) => repos.includes(r)) : []
    let confirmedDefaultBranch = current?.confirmedDefaultBranch && current.confirmedDefaultBranch.repo === value.repo ? current.confirmedDefaultBranch : null
    const publicRepos = []
    for (const repo of repos) {
      const facts = repoCheck ? await repoCheck(principal.userId, repo, { branch: value.mode === 'default_branch' ? null : value.branch }).catch(() => null) : { installed: true, canRead: true, canWrite: true, private: true, defaultBranch: 'main' }
      if (!facts?.installed) {
        const fix = await connectFix(principal.userId)
        if (fix.code === 'github_app_missing') refuse(409, 'github_app_missing', fix.words, { repo })
        refuse(409, 'github_not_installed', REPO_SYNC_ERRORS.github_not_installed.words, { connectUrl: fix.url || null, repo })
      }
      if (!facts.canRead) refuse(409, 'repo_access_lost', REPO_SYNC_ERRORS.repo_access_lost.words, { fixUrl: facts.settingsUrl || null, repo })
      if (facts.writeStop) refuse(403, facts.writeStop, REPO_SYNC_ERRORS[facts.writeStop].words, { repo })
      if (!facts.canWrite) refuse(403, 'app_cannot_write', REPO_SYNC_ERRORS.app_cannot_write.words, { fixUrl: facts.settingsUrl || null, repo })
      if (value.mode === 'default_branch') {
        value.branch = facts.defaultBranch
        if (facts.branchProtected) refuse(409, 'protected_branch', `${facts.defaultBranch} is protected. Use a pull request instead.`, { fix: 'switchToPr' })
        const target = `${value.repo}#${value.branch}`
        const said = confirmDefaultBranch && (await agentConfirmed(principal, instance, 'default_branch', target, confirmationId))
        if (!said && !(confirmedDefaultBranch?.branch === value.branch)) refuse(409, 'confirm_default_branch', `Changes go straight to ${value.branch} in ${value.repo} with no review. Anyone watching ${value.branch} sees each update. Confirm to go on.`, { branch: value.branch, ...(await issueConfirmation(principal, instance, 'default_branch', target)) })
        if (said) confirmedDefaultBranch = { at: now, by: principal.userId, repo: value.repo, branch: value.branch }
      } else if (value.mode === 'branch' && value.branch === facts.defaultBranch) refuse(400, 'bad_repo_sync', 'To commit to the default branch, choose "Commit to the default branch".', { problems: ['To commit to the default branch, choose "Commit to the default branch".'] })
      else if (value.mode === 'branch' && facts.branchProtected) refuse(409, 'protected_branch', `${value.branch} is protected. Use a pull request instead.`, { fix: 'switchToPr' })
      if (facts.private === false) publicRepos.push(repo)
    }
    // a public repository: the person's yes, for this recipe and that repository (a recipe with no slates yet, or one only the team can see, asks)
    let confirmedPublic = keptPublic.length ? { ...(current.confirmedPublic || {}), repos: keptPublic } : null
    const unconfirmed = publicRepos.filter((r) => !keptPublic.includes(r))
    if (unconfirmed.length) {
      const team = await teamOnlyIn(instance)
      if (asksFor(team)) {
        const target = [unconfirmed.slice().sort().join(','), ...clouds].join('|')
        // (with a cloud, the yes is for the clouds the page showed: confirmSaid, its check's mark; confirmClouds, the wizard's)
        const mark = clouds.length ? shownMark(repos, publicRepos, clouds) : null
        const same = !mark || principal.kind === 'agent' || confirmSaid === mark || (Array.isArray(confirmClouds) && yesCoversClouds({ clouds: confirmClouds }, clouds))
        const said = confirmPublic && same && (await agentConfirmed(principal, instance, 'public', target, confirmationId))
        const also = publicAlso(instance.recipeId)
        const onlyClouds = !team.fresh && !team.privateSlates
        const go = `${also && `${also} `}Confirm to go on.`
        const where = unconfirmed.length === 1 ? `${unconfirmed[0]} is public` : `${unconfirmed.join(', ')} are public`
        if (!said) refuse(409, 'confirm_public', onlyClouds ? `${where}. Anyone on the internet will be able to read what this recipe keeps there. ${go}` : team.fresh ? `${where}. Anyone on the internet will be able to read what this recipe keeps there, including slates only your team can see. ${go}` : `${where}. Anyone on the internet will be able to read these ${team.privateSlates} slate${team.privateSlates === 1 ? '' : 's'}, including ones only your team can see now. ${go}`, { count: team.privateSlates, repos: unconfirmed, ...(mark && { said: mark }), ...(also && { also }), ...(onlyClouds && { onlyClouds }), ...(await issueConfirmation(principal, instance, 'public', target)) })
        const all = [...new Set([...keptPublic, ...unconfirmed])]
        confirmedPublic = { at: now, by: principal.userId, repos: all, ...(clouds.length && { clouds }), ...(all.length === 1 && value.repo !== EACH_READ_REPO && { repo: all[0] }) }
      }
    }
    if (confirmedPublic && value.repo !== EACH_READ_REPO && !confirmedPublic.repo) confirmedPublic.repo = value.repo
    const held = Array.isArray(allowHeld) ? [...new Set([...(current?.allowHeld || []), ...allowHeld.filter((p) => typeof p === 'string' && p.startsWith(value.folder))])].slice(0, 40) : current?.allowHeld || []
    const next = { ...value, slug: name, confirmedPublic, confirmedDefaultBranch, allowHeld: held, keeperId: current?.keeperId ?? null, ...stamp }
    const on = { ...instance, repoSync: next }
    // a folder another source keeps (in the same keeper, or another one in that repository), or a keeper
    // that writes another way, is refused before anything changes
    if (!usesCompanion(instance)) {
      for (const repo of targetRepos(on)) {
        const branch = await branchIn(on, repo, next)
        const k = await keeperOf(on, repo, branch)
        const taken = folderTakenIn(k, instance._id, next.folder) || (await folderTakenElsewhere(on, repo, branch, next.folder))
        if (taken) refuse(409, 'folder_taken', `${taken.name} already keeps ${next.folder} in ${repo}. Pick another folder.`, { by: taken })
        const clash = modeConflict(k, instance._id, next.mode)
        if (clash) refuse(409, 'mode_conflict', clash, { mode: modeOf(k) })
      }
    }
    await instances.updateOne({ _id: instance._id }, { $set: { repoSync: next, updated: now }, $inc: { rev: 1 } })
    const keepers = await refreshKeepers(instance._id, { principal, grant: true, quiet: false, run: true })
    // a keeper paused after failing: turning sync on again (or changing it) is how the person resumes it
    for (const k of keepers) if (k.state === 'paused' && k.pausedReason === 'repo_sync_failing') await resumeKeeper(k, principal.userId)
    const first = keepers[0]?._id ?? null
    if (first !== next.keeperId) await instances.updateOne({ _id: instance._id }, { $set: { 'repoSync.keeperId': first } })
    await record('recipe.repo_sync_changed', instance, syncDetails(value))
    if (confirmPublic && confirmedPublic && unconfirmed.length) await record('recipe.repo_sync_confirmed', instance, { mode: 'public', to: syncPlace(value) })
    if (confirmDefaultBranch && confirmedDefaultBranch) await record('recipe.repo_sync_confirmed', instance, { mode: 'default_branch', to: syncPlace(value) })
    if (allowHeld?.length) await record('recipe.repo_sync_confirmed', instance, { mode: 'held', count: allowHeld.length })
    return { ...on, repoSync: { ...next, keeperId: first } }
  }

  /** A keeper paused after five failures in a row, on again (the person fixed it): its failures cleared, a full run now. */
  async function resumeKeeper(keeper, by) {
    const done = await instances.updateOne({ _id: keeper._id, state: 'paused', pausedReason: 'repo_sync_failing' }, { $set: { state: 'active', pausedBy: null, pausedReason: null, failures: 0, nextDueAt: nextDueFor(keeper.triggers, clock()), updated: new Date(clock()) }, $inc: { rev: 1 } })
    if (!done?.matchedCount) return null
    const fresh = { ...keeper, state: 'active', pausedReason: null, failures: 0 }
    await record('recipe.resumed', fresh, { outcome: 'repo_sync' })
    return fresh
  }

  /** recipes.repoSyncStatus: where it writes, how, its state and its last sync. */
  async function repoSyncStatus(instance) {
    const manifest = manifestOf(instance)
    const sync = instance.repoSync?.on ? instance.repoSync : { ...defaultRepoSync(manifest, { name: instance.name }), ...(instance.repoSync || {}), on: false }
    const keepers = sync.on ? await keepersOf(instance._id) : []
    const keeper = keepers[0] || null
    const sharesWith = []
    for (const k of keepers) {
      const ids = [...new Set([...(k.sourceIds || []), ...(k.companionOf ? [k.companionOf] : [])])].filter((id) => id !== instance._id)
      for (const id of ids) {
        if (sharesWith.some((s) => s.instanceId === id)) continue
        const other = await instances.findOne({ _id: id })
        if (other) sharesWith.push({ instanceId: other._id, name: other.name })
      }
    }
    const grants = []
    for (const k of keepers) for (const g of await permissions.liveGrants(k._id).catch(() => [])) if (g.grantedFor === instance._id || k.companionOf === instance._id) grants.push({ grantId: g._id, kind: g.kind, describe: g.describe })
    let last = null
    let stopped = null
    if (keeper?.lastRun) {
      const run = await runs.findOne({ _id: keeper.lastRun.runId }).catch(() => null)
      const wrote = (run?.writes || []).filter((w) => w.kind === 'github.pull_request' || w.kind === 'github.commit')
      const write = wrote[0] || null
      // of every write (a run makes one for each 40 files)
      const said = (key) => [...new Set(wrote.flatMap((w) => w[key] || []))].filter((path) => mine(path))
      const repo = keeper.config?.repo
      stopped = WRITE_STOPS.includes(write?.reason) ? { code: write.reason, ...REPO_SYNC_ERRORS[write.reason] } : null
      const lastSync = keeper.cursor?.lastSync || {}
      // only this recipe's own files (another recipe on the keeper may be in another folder of the team's)
      const own = (keeper.config?.sources || []).find((x) => x.instanceId === instance._id)
      const mine = (path) => !own || `${path}`.startsWith(own.folder)
      const heldPublic = Array.isArray(lastSync.heldPublic) ? lastSync.heldPublic.includes(instance._id) : Boolean(lastSync.publicHold)
      const failed = run?.error ? { code: String(run.error.code || 'failed'), words: REPO_SYNC_ERRORS[run.error.code]?.words || String(run.error.message || 'The last sync failed.'), fix: REPO_SYNC_ERRORS[run.error.code]?.fix || null } : null
      last = {
        at: new Date(keeper.lastRun.at).toISOString(),
        pr: write?.kind === 'github.pull_request' && write.ref ? { number: Number(write.ref), url: `https://github.com/${repo}/pull/${Number(write.ref)}`, state: keeper.pullRequest?.number === Number(write.ref) ? (keeper.pullRequest.state || 'open') : 'open' } : null,
        commit: write?.commit ? { sha: write.commit, url: `https://github.com/${repo}/commit/${write.commit}` } : null,
        written: stopped ? 0 : lastSync.files || 0,
        held: [...(lastSync.held || []).filter((h) => mine(h.path)), ...said('held').map((path) => ({ path, why: 'person' }))],
        // straight to a branch: no pull request names the edits it went over
        ...(write?.kind === 'github.commit' && said('replaced').length && { replaced: said('replaced'), onto: wrote.find((w) => w.onto)?.onto || null }),
        waiting: said('waiting'),
        warnings: (lastSync.warnings || []).filter((w) => mine(`${w}`.split(':')[0])),
        error: failed || stopped || (heldPublic ? { code: 'confirm_public', words: cloudsOf(instance).length ? `${repo} is public, and this recipe draws what runs in your cloud. Confirm to keep syncing.` : `${repo} is public now. Confirm to keep syncing.`, fix: 'confirm' } : null),
      }
    }
    const { allowHeld, slug, updatedBy, viaAgent, ...shown } = sync
    // (which clouds its yes is for, never which account)
    if (shown.confirmedPublic?.clouds) shown.confirmedPublic = { ...shown.confirmedPublic, clouds: [...new Set(shown.confirmedPublic.clouds.map((cloud) => cloud.split(':')[0]))] }
    // its pull request now: waiting for a merge, or merged (pr-waiting.mjs keeps it on the keeper)
    const pullRequest = keepers.map((k) => shownPullRequest(k.pullRequest)).find((p) => p?.state === 'open') || shownPullRequest(keeper?.pullRequest) || null
    return { ...shown, updated: sync.updated ? new Date(sync.updated).toISOString() : undefined, keeperId: keeper?._id ?? null, state: stopped && keeper.state === 'active' && !keeper.lock ? 'failing' : syncState(instance, keeper), last, pullRequest, sharesWith, grants, line: repoSyncLine(sync), permission: permissionWords(sync), ...(fixedSync(manifest) && { fixed: true }), ...(repoSyncBlock(manifest).perRepo && { perRepo: true }) }
  }

  /** "Changes outside Slatebox" on a source: its keepers' grants for it (via repoSync). */
  async function keeperGrantsFor(instance) {
    const rows = []
    for (const k of await keepersOf(instance._id)) {
      for (const g of await permissions.liveGrants(k._id).catch(() => [])) {
        if (g.grantedFor === instance._id || (!g.grantedFor && k.companionOf === instance._id)) rows.push({ ...g, via: 'repoSync' })
      }
    }
    return rows
  }

  /** A keeper's grant taken back: that source's sync turns off (its files stay). */
  async function onKeeperGrantRevoked(keeper, grant) {
    const sourceId = grant?.grantedFor || keeper?.companionOf || null
    if (!sourceId) return false
    const source = await instances.findOne({ _id: sourceId })
    if (!source?.repoSync?.on) return false
    await instances.updateOne({ _id: sourceId }, { $set: { 'repoSync.on': false, 'repoSync.keeperId': null, updated: new Date(clock()) }, $inc: { rev: 1 } })
    await record('recipe.repo_sync_changed', source, { ...syncDetails({ on: false }), outcome: 'revoked' })
    if (!usesCompanion(source)) await detach(keeper, sourceId)
    return true
  }

  /**
   * "Save to repo now" on a source: its keepers' runs (the slate's, or all). At most SAVES_PER_HOUR an
   * hour per recipe, counted on its keepers' runs it asked for. A keeper paused after failing is
   * resumed by it (the person fixed what failed).
   */
  async function saveNowFor(source, by, shareId = null) {
    let keepers = (await keepersOf(source._id)).filter((k) => k.state === 'active' || (k.state === 'paused' && k.pausedReason === 'repo_sync_failing'))
    if (!keepers.length) refuse(409, 'not_synced', source.repoSync?.on ? 'Sync to GitHub starts once the recipe is on and has made its slates.' : 'Turn on Sync to GitHub for this recipe first.')
    const since = new Date(clock() - 60 * 60 * 1000)
    const recent = await runs.countDocuments({ instanceId: { $in: keepers.map((k) => k._id) }, 'trigger.kind': 'manual', 'trigger.from': source._id, created: { $gte: since } }).catch(() => 0)
    if (recent >= SAVES_PER_HOUR) refuse(429, 'rate_limited', `Save to repo now runs at most ${SAVES_PER_HOUR} times an hour for a recipe. Try again later.`)
    const resumed = []
    for (const k of keepers) resumed.push(k.state === 'paused' ? (await resumeKeeper(k, by)) || k : k)
    keepers = resumed.filter((k) => k.state === 'active')
    const out = []
    for (const k of keepers) {
      const shareIds = shareId ? [shareId] : [...(k.watchSlates || [])]
      out.push(await queue.enqueue(k, { kind: 'manual', by, from: source._id, reason: 'Save to repo now', ...(shareIds.length && { shareIds }) }))
    }
    return out[0]
  }

  /** Five failures in a row: the keeper pauses (only the keeper; its sources keep running). */
  const shouldPause = (keeper) => keeper?.recipeId === KEEPER && (keeper.sourceIds || []).length > 0 && (keeper.failures || 0) >= FAILURES_TO_PAUSE

  return { refreshKeepers, checkRepoSync, setRepoSync, repoSyncStatus, keeperGrantsFor, onKeeperGrantRevoked, saveNowFor, detach, keepersOf, shouldPause }
}
