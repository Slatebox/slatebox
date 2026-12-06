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
import { EACH_READ_REPO, REPO_SYNC_ERRORS, defaultRepoSync, normalizeRepoSync, permissionWords, repoSyncBlock, repoSyncLine, recipeSlug } from '../../common/recipes/repo-sync.mjs'
import { defaultTriggers } from '../../common/recipes/manifest.mjs'
import { genericFilesFor, slateMapRows } from '../../recipes/github-mermaid-sync/files-generic.mjs'
import { infraFilesFor } from '../../recipes/github-mermaid-sync/files-infra.mjs'
import { sourcePaths } from '../../recipes/github-mermaid-sync/sources.mjs'

export const KEEPER = 'github-mermaid-sync'
const ARCHITECTURE = 'github-architecture'
const RECIPE_UPDATED = Object.freeze({ kind: 'recipe_event', event: 'recipe.updated' })
const FAILURES_TO_PAUSE = 5

const tag = (text) => {
  let h = 0x811c9dc5
  for (const ch of `${text}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0
  return h.toString(36)
}
/** A keeper's id: one per owner, repository and branch (two refreshes at once make one). */
export const keeperId = (ownerId, repo, branch) => `rs-${tag(`${ownerId}|${repo}|${branch}`)}${tag(`${branch}|${repo}|${ownerId}`)}`

/** The scope of a source's grant on its keeper (§5). */
export function grantFor(repoSync, repo, branch) {
  const paths = [`${repoSync.folder}**`]
  if (repoSync.mode === 'pull_request') return { kind: 'github.pull_request', scope: { repos: [repo], branchPrefix: branch, paths } }
  return { kind: 'github.commit', scope: { repos: [repo], branch, paths, ...(repoSync.mode === 'default_branch' && { defaultBranch: true }) } }
}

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
 *         origin(), refreshCompanions(archId, options), mayReachOutside(principal), watchSlatesFor }
 */
export function createRepoSync(deps) {
  const { instances, runs, permissions, recipeFor, projects, queue, clock, record, refuse, purge, syncMapChanged = () => {}, resolveMatch = async (_m, match) => match, matchFor, nextDueFor = () => null, repoCheck = null, connectUrl = async () => null, origin = () => '', refreshCompanions = async () => [], mayReachOutside, watchSlatesFor } = deps
  const manifestOf = (instance) => recipeFor(instance)?.manifest || null
  const usesCompanion = (instance) => instance?.recipeId === ARCHITECTURE

  /** The files one source keeps in one repository. */
  async function filesOf(instance, repo, repoSync, listed) {
    const manifest = manifestOf(instance)
    const block = repoSyncBlock(manifest)
    const shareIdOf = new Map(listed.map((s) => [s._id, s.shareId]))
    const names = new Map(listed.map((s) => [s.shareId, s.name]))
    const visible = new Map(listed.map((s) => [s.shareId, (s.slateVisibility ?? s.visibility) === 'public']))
    if (block.layout === 'infra') return infraFilesFor({ repo, slateMap: instance.slateMap || {}, shareIdOf, folder: repoSync.folder, diagramFormat: repoSync.diagramFormat, pages: repoSync.pages, isPublic: (id) => visible.get(id) === true, names })
    const outputs = new Map((manifest?.outputs || []).map((o) => [o.role, o]))
    const roles = Array.isArray(repoSync.include?.roles) ? repoSync.include.roles : null
    const slates = slateMapRows(instance.slateMap || {})
      .filter((r) => (r.role === 'status' ? repoSync.include?.status !== false : !roles || roles.includes(r.role)))
      .map((r) => ({ role: r.role, key: r.key, shareId: shareIdOf.get(r.slateId), output: outputs.get(r.role) || { role: r.role }, name: names.get(shareIdOf.get(r.slateId)), public: visible.get(shareIdOf.get(r.slateId)) === true }))
      .filter((r) => r.shareId)
    return genericFilesFor({ slates, folder: repoSync.folder, diagramFormat: repoSync.diagramFormat, pages: repoSync.pages })
  }

  /** The keeper a source uses in a repository: its own (by owner, repository and branch), or null. */
  const keeperOf = async (instance, repo, branch) => instances.findOne({ recipeId: KEEPER, ownerId: instance.ownerId, 'config.repo': repo, 'config.branch': branch, state: { $nin: ['deleted'] } })

  /** The branch a source writes to in a repository: its own, unless another person's keeper is there. */
  async function branchIn(instance, repo, repoSync) {
    const branch = repoSync.branch
    if (repoSync.mode !== 'pull_request') return branch
    const others = await instances.find({ recipeId: KEEPER, 'config.repo': repo, 'config.branch': branch, ownerId: { $ne: instance.ownerId } }).toArray()
    return others.length ? `${branch}-${tag(instance.ownerId)}`.slice(0, 89) : branch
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
      for (const repo of repos) {
        const branch = await branchIn(source, repo, sync)
        let keeper = await keeperOf(source, repo, branch)
        const taken = folderTakenIn(keeper, sourceId, sync.folder)
        if (taken) {
          if (!quiet) refuse(409, 'folder_taken', `${taken.name} already keeps ${sync.folder} in ${repo}. Pick another folder.`, { by: taken })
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
            _id: keeperId(source.ownerId, repo, branch), recipeId: KEEPER, recipeVersion: entry.manifest.version, projectId: source.projectId, ownerId: source.ownerId, orgId: source.orgId ?? null,
            name: `Sync to GitHub · ${repo}`.slice(0, 120), config, triggers: [...defaultTriggers(entry.manifest), { ...RECIPE_UPDATED }, { kind: 'manual' }],
            match, state: 'draft', pausedBy: null, pausedReason: null, applyMode: 'auto', firstRunKept: true, sourceIds: [], sourceProjects: [],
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
        const before = (keeper.config?.sources || []).find((s) => s.instanceId === sourceId) || null
        const layout = repoSyncBlock(manifestOf(source)).layout
        const next = { instanceId: sourceId, recipeId: source.recipeId, name: source.name, folder: sync.folder, layout, files }
        const keeps = new Set(sourcePaths(next))
        const retired = [...new Set([...(before?.retired || []), ...(before ? sourcePaths(before) : [])])].filter((f) => !keeps.has(f) && f.startsWith(sync.folder)).slice(-100)
        if (retired.length) next.retired = retired
        const sources = [...(keeper.config?.sources || []).filter((s) => s.instanceId !== sourceId), next]
        const config = { ...keeper.config, sources, mode: sync.mode, ...(sync.mode === 'default_branch' && { defaultBranch: branch }), ...(sync.confirmedPublic?.repo === repo && { confirmedPublic: true }), allowHeld: [...new Set([...(keeper.config?.allowHeld || []), ...(source.repoSync?.allowHeld || [])])].slice(0, 40), ...(origin() && { origin: origin() }) }
        const set = {
          config, sourceIds: [...new Set([...(keeper.sourceIds || []), sourceId])], sourceProjects: [...new Set([...(keeper.sourceProjects || []), source.projectId])].filter((p) => p !== keeper.projectId),
          watchSlates: watchSlatesFor(entry.manifest, config),
          triggers: (keeper.triggers || []).some((t) => t.kind === 'recipe_event' && t.event === RECIPE_UPDATED.event) ? keeper.triggers : [...(keeper.triggers || []), { ...RECIPE_UPDATED }],
        }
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
        await instances.updateOne({ _id: keeper._id }, { $set: { ...set, updated: new Date(clock()) }, $inc: { rev: 1 } })
        syncMapChanged([...(keeper.watchSlates || []), ...set.watchSlates])
        const wasDraft = keeper.state === 'draft'
        keeper = { ...keeper, ...set }
        // the permission its words name, given by the person turning it on (or their agent with recipes:grant)
        if (grant && principal && mayReachOutside(principal) && principal.userId === source.ownerId) {
          const { kind, scope } = grantFor(sync, repo, branch)
          const live = await permissions.liveGrants(keeper._id).catch(() => [])
          const same = live.find((g) => g.grantedFor === sourceId && g.kind === kind && JSON.stringify(g.scope) === JSON.stringify(scope))
          if (!same) await permissions.grant(principal.userId, keeper, kind, scope, null, { grantedFor: sourceId })
        }
        if (keeper.state === 'active' && (wasDraft || run || JSON.stringify(before?.files || []) !== JSON.stringify(files))) {
          await queue.enqueue(keeper, { kind: 'manual', by: source.ownerId, reason: wasDraft ? 'first run' : 'files changed' }).catch(() => null)
          if (wasDraft) await record('recipe.enabled', keeper, { outcome: 'repo_sync' })
        }
        out.push(keeper)
      }
      return out
    } catch (error) {
      if (!quiet) throw error
      return []
    }
  }

  /** The person's check of a repository before turning sync on (recipes.checkRepoSync). */
  async function checkRepoSync(principal, { repo, writeMode = 'pull_request', branch = null, folder = null, instance = null }) {
    const out = { repo, installed: false, canRead: false, canWrite: false, private: true, defaultBranch: null, branchExists: false, branchProtected: false, folderTaken: null, sharesWith: [], publicWarning: null, fix: null }
    if (repo === EACH_READ_REPO) return { ...out, installed: true, canRead: true, canWrite: true }
    const facts = repoCheck ? await repoCheck(principal.userId, repo, { branch: writeMode === 'default_branch' ? null : branch }).catch(() => null) : null
    if (!facts?.installed) {
      const url = await Promise.resolve(connectUrl(principal.userId, 'github')).catch(() => null)
      return { ...out, fix: { code: 'github_not_installed', words: REPO_SYNC_ERRORS.github_not_installed.words, ...(url && { url }) } }
    }
    Object.assign(out, { installed: true, canRead: facts.canRead, canWrite: facts.canWrite, private: facts.private, defaultBranch: facts.defaultBranch, branchExists: facts.branchExists, branchProtected: facts.branchProtected })
    if (!facts.canRead) out.fix = { code: 'repo_access_lost', words: REPO_SYNC_ERRORS.repo_access_lost.words, ...(facts.settingsUrl && { url: facts.settingsUrl }) }
    else if (!facts.canWrite) out.fix = { code: 'app_cannot_write', words: REPO_SYNC_ERRORS.app_cannot_write.words, ...(facts.settingsUrl && { url: facts.settingsUrl }) }
    else if (facts.branchProtected && writeMode !== 'pull_request') out.fix = { code: 'protected_branch', words: REPO_SYNC_ERRORS.protected_branch.words }
    const ownerId = instance?.ownerId || principal.userId
    const name = writeMode === 'default_branch' ? facts.defaultBranch : branch
    const keeper = name ? await instances.findOne({ recipeId: KEEPER, ownerId, 'config.repo': repo, 'config.branch': name }) : null
    if (keeper) {
      out.folderTaken = folder ? folderTakenIn(keeper, instance?._id || null, folder) : null
      const ids = [...new Set([...(keeper.sourceIds || []), ...(keeper.companionOf ? [keeper.companionOf] : [])])].filter((id) => id !== instance?._id)
      for (const id of ids) {
        const other = await instances.findOne({ _id: id })
        if (other) out.sharesWith.push({ instanceId: other._id, name: other.name })
      }
      if (out.folderTaken && !out.fix) out.fix = { code: 'folder_taken', words: REPO_SYNC_ERRORS.folder_taken.words }
    }
    if (!facts.private && instance) {
      const listed = await projects.listSlates(instance.projectId, { folders: true }).catch(() => [])
      const ids = new Set(Object.values(instance.slateMap || {}))
      const privateSlates = listed.filter((s) => ids.has(s._id) && (s.slateVisibility ?? s.visibility) !== 'public').length
      if (privateSlates) out.publicWarning = { privateSlates }
    }
    return out
  }

  /**
   * recipes.setRepoSync: on, changed or off. Refusals: 400 bad_repo_sync {problems}, 409 confirm_public
   * {count}, 409 confirm_default_branch, 409 folder_taken {by}, 409 github_not_installed {connectUrl},
   * 403 app_cannot_write {fixUrl}.
   */
  async function setRepoSync(principal, instance, { repoSync, confirmPublic = false, confirmDefaultBranch = false, allowHeld = null }) {
    const manifest = manifestOf(instance)
    if (!manifest) refuse(404, 'unknown_recipe', 'There is no such recipe.')
    if (!repoSyncBlock(manifest).offered) refuse(400, 'bad_repo_sync', 'This recipe keeps files itself; it has no Sync to GitHub option.', { problems: ['This recipe keeps files itself.'] })
    const current = instance.repoSync || null
    // the slug is fixed when sync is first turned on: a later rename never moves the files or the pull request
    const name = current?.slug || recipeSlug(instance)
    const { value, problems } = normalizeRepoSync(repoSync, manifest, { name, current: current || defaultRepoSync(manifest, { name }) })
    if (problems.length) refuse(400, 'bad_repo_sync', problems[0], { problems })
    const now = new Date(clock())
    const stamp = { updated: now, updatedBy: principal.userId, viaAgent: principal.kind === 'agent' ? principal.tokenId || principal.clientId || 'agent' : null }
    if (!value.on) {
      const next = { ...(current || {}), ...value, on: false, keeperId: null, slug: name, ...stamp }
      await instances.updateOne({ _id: instance._id }, { $set: { repoSync: next, updated: now }, $inc: { rev: 1 } })
      const off = { ...instance, repoSync: next }
      if (usesCompanion(instance)) await refreshCompanions(instance._id)
      else for (const k of await keepersOf(instance._id)) await detach(k, instance._id)
      if (current?.on) await record('recipe.repo_sync_changed', instance, { on: false })
      return off
    }
    // GitHub's facts, for one named repository (each repository the recipe reads is checked when its keeper turns on)
    let confirmedPublic = current?.confirmedPublic && current.confirmedPublic.repo === value.repo ? current.confirmedPublic : null
    let confirmedDefaultBranch = current?.confirmedDefaultBranch && current.confirmedDefaultBranch.repo === value.repo ? current.confirmedDefaultBranch : null
    if (value.repo !== EACH_READ_REPO) {
      const facts = repoCheck ? await repoCheck(principal.userId, value.repo, { branch: value.mode === 'default_branch' ? null : value.branch }).catch(() => null) : { installed: true, canRead: true, canWrite: true, private: true, defaultBranch: 'main' }
      if (!facts?.installed) refuse(409, 'github_not_installed', REPO_SYNC_ERRORS.github_not_installed.words, { connectUrl: await Promise.resolve(connectUrl(principal.userId, 'github')).catch(() => null) })
      if (!facts.canRead) refuse(409, 'repo_access_lost', REPO_SYNC_ERRORS.repo_access_lost.words, { fixUrl: facts.settingsUrl || null })
      if (!facts.canWrite) refuse(403, 'app_cannot_write', REPO_SYNC_ERRORS.app_cannot_write.words, { fixUrl: facts.settingsUrl || null })
      if (value.mode === 'default_branch') {
        value.branch = facts.defaultBranch
        if (facts.branchProtected) refuse(409, 'protected_branch', `${facts.defaultBranch} is protected. Use a pull request instead.`, { fix: 'switchToPr' })
        if (!confirmDefaultBranch && !(confirmedDefaultBranch?.branch === value.branch)) refuse(409, 'confirm_default_branch', `Changes go straight to ${value.branch} in ${value.repo} with no review. Anyone watching ${value.branch} sees each update. Confirm to go on.`, { branch: value.branch })
        if (confirmDefaultBranch) confirmedDefaultBranch = { at: now, by: principal.userId, repo: value.repo, branch: value.branch }
      } else if (value.mode === 'branch' && value.branch === facts.defaultBranch) refuse(400, 'bad_repo_sync', 'To commit to the default branch, choose "Commit to the default branch".', { problems: ['To commit to the default branch, choose "Commit to the default branch".'] })
      else if (value.mode === 'branch' && facts.branchProtected) refuse(409, 'protected_branch', `${value.branch} is protected. Use a pull request instead.`, { fix: 'switchToPr' })
      if (facts.private === false) {
        const listed = await projects.listSlates(instance.projectId, { folders: true }).catch(() => [])
        const ids = new Set(Object.values(instance.slateMap || {}))
        const count = listed.filter((s) => ids.has(s._id) && (s.slateVisibility ?? s.visibility) !== 'public').length
        if (count && !confirmPublic && !confirmedPublic) refuse(409, 'confirm_public', `${value.repo} is public. Anyone on the internet will be able to read these ${count} slate${count === 1 ? '' : 's'}, including ones only your team can see now. Confirm to go on.`, { count })
        if (confirmPublic) confirmedPublic = { at: now, by: principal.userId, repo: value.repo }
      }
    }
    if (value.mode === 'default_branch' && value.repo === EACH_READ_REPO) refuse(400, 'bad_repo_sync', 'Commit to the default branch of one repository at a time.', { problems: ['Commit to the default branch of one repository at a time.'] })
    const held = Array.isArray(allowHeld) ? [...new Set([...(current?.allowHeld || []), ...allowHeld.filter((p) => typeof p === 'string' && p.startsWith(value.folder))])].slice(0, 40) : current?.allowHeld || []
    const next = { ...value, slug: name, confirmedPublic, confirmedDefaultBranch, allowHeld: held, keeperId: current?.keeperId ?? null, ...stamp }
    await instances.updateOne({ _id: instance._id }, { $set: { repoSync: next, updated: now }, $inc: { rev: 1 } })
    const on = { ...instance, repoSync: next }
    // a folder another source keeps in the same keeper is refused before anything changes
    for (const repo of targetRepos(on)) {
      const k = await keeperOf(on, repo, await branchIn(on, repo, next))
      const taken = folderTakenIn(k, instance._id, next.folder)
      if (taken) {
        await instances.updateOne({ _id: instance._id }, { $set: { repoSync: current } })
        refuse(409, 'folder_taken', `${taken.name} already keeps ${next.folder} in ${repo}. Pick another folder.`, { by: taken })
      }
    }
    const keepers = await refreshKeepers(instance._id, { principal, grant: true, quiet: false, run: true })
    const first = keepers[0]?._id ?? null
    if (first !== next.keeperId) await instances.updateOne({ _id: instance._id }, { $set: { 'repoSync.keeperId': first } })
    await record('recipe.repo_sync_changed', instance, { on: true, repo: value.repo, mode: value.mode, viaAgent: stamp.viaAgent })
    if (confirmPublic && confirmedPublic) await record('recipe.repo_sync_confirmed', instance, { kind: 'public', repo: value.repo })
    if (confirmDefaultBranch && confirmedDefaultBranch) await record('recipe.repo_sync_confirmed', instance, { kind: 'default_branch', repo: value.repo })
    if (allowHeld?.length) await record('recipe.repo_sync_confirmed', instance, { kind: 'held', count: allowHeld.length })
    return { ...on, repoSync: { ...next, keeperId: first } }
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
    if (keeper?.lastRun) {
      const run = await runs.findOne({ _id: keeper.lastRun.runId }).catch(() => null)
      const write = (run?.writes || []).find((w) => w.kind === 'github.pull_request' || w.kind === 'github.commit') || null
      const repo = keeper.config?.repo
      const lastSync = keeper.cursor?.lastSync || {}
      const failed = run?.error ? { code: String(run.error.code || 'failed'), words: REPO_SYNC_ERRORS[run.error.code]?.words || String(run.error.message || 'The last sync failed.'), fix: REPO_SYNC_ERRORS[run.error.code]?.fix || null } : null
      last = {
        at: new Date(keeper.lastRun.at).toISOString(),
        pr: write?.kind === 'github.pull_request' && write.ref ? { number: Number(write.ref), url: `https://github.com/${repo}/pull/${Number(write.ref)}`, state: 'open' } : null,
        commit: write?.commit ? { sha: write.commit, url: `https://github.com/${repo}/commit/${write.commit}` } : null,
        written: lastSync.files || 0,
        held: [...(lastSync.held || []), ...((write?.held || []).map((path) => ({ path, why: 'person' })))],
        waiting: write?.waiting || [],
        warnings: lastSync.warnings || [],
        error: failed || (lastSync.publicHold ? { code: 'confirm_public', words: `${repo} is public now. Confirm to keep syncing.`, fix: 'confirm' } : null),
      }
    }
    const { allowHeld, slug, updatedBy, viaAgent, ...shown } = sync
    return { ...shown, updated: sync.updated ? new Date(sync.updated).toISOString() : undefined, keeperId: keeper?._id ?? null, state: syncState(instance, keeper), last, sharesWith, grants, line: repoSyncLine(sync), permission: permissionWords(sync) }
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
    await record('recipe.repo_sync_changed', source, { on: false, outcome: 'revoked' })
    if (!usesCompanion(source)) await detach(keeper, sourceId)
    return true
  }

  /** "Save to repo now" on a source: its keepers' runs (the slate's, or all). */
  async function saveNowFor(source, by, shareId = null) {
    const keepers = (await keepersOf(source._id)).filter((k) => k.state === 'active')
    if (!keepers.length) refuse(409, 'not_synced', source.repoSync?.on ? 'Sync to GitHub starts with the recipe\'s next run.' : 'Turn on Sync to GitHub for this recipe first.')
    const out = []
    for (const k of keepers) {
      const shareIds = shareId ? [shareId] : [...(k.watchSlates || [])]
      out.push(await queue.enqueue(k, { kind: 'manual', by, reason: 'Save to repo now', ...(shareIds.length && { shareIds }) }))
    }
    return out[0]
  }

  /** Five failures in a row: the keeper pauses (only the keeper; its sources keep running). */
  const shouldPause = (keeper) => keeper?.recipeId === KEEPER && (keeper.sourceIds || []).length > 0 && (keeper.failures || 0) >= FAILURES_TO_PAUSE

  return { refreshKeepers, checkRepoSync, setRepoSync, repoSyncStatus, keeperGrantsFor, onKeeperGrantRevoked, saveNowFor, detach, keepersOf, shouldPause }
}
