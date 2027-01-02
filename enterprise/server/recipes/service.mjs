// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What people and their agents can do with recipes, with every permission checked here (the
// actions in actions.mjs are thin). Who may do what, by their role in the recipe's project
// (projects.roleFor) and whose the recipe is:
//   read (list, get, runs, deliveries, notes on a slate)   anyone who can see the project
//   run now, preview                                       editors of the project
//   create                                                 editors (the recipe runs for them)
//   change its config, triggers, auto apply; turn it on;
//   grant or revoke permissions; approve outside changes   the person it runs for
// An agent acting for its person (their token, or an app they connected) may do all of the person's part,
// as the person could in the app (owner decision 2026-11-30); what reaches outside Slatebox (a standing
// permission, approving a waiting change, turning on a recipe built from words that posts outside or came
// from the library, auto apply) also needs recipes:grant on its token, which the person chose when they made
// it or allowed the app (mayReachOutside). Never more than the person's own rights, every switch below still
// wins, and the activity log names the agent and the person it acted for.
//   pause, resume, delete, webhooks                        the person it runs for, or a manager
//   take over                                              a manager (the recipe then runs for them)
// The switches, widest first: the server's settings.recipes.off, the install switch (Admin ›
// Recipes; on by default on Slatebox Cloud, off on a self-hosted install until an admin turns it
// on), the team's switch, the owner's "pause all my recipes", the project's pause, the instance's.
import { shownPullRequest } from '/imports/api/common/pr-ready-words.mjs'
import { validate } from '/server/actions/schema.mjs'
import { UNDO_WORDS } from './run-undo.mjs'
import { lacksScopeText } from '/server/actions/registry.mjs'
import { isValidCron, isValidTimeZone, shortestGapAcross, shortestGapMinutes } from '../../common/recipes/cron.mjs'
import { countProblem, defaultTriggers, MIN_SCHEDULE_MINUTES, publicManifest } from '../../common/recipes/manifest.mjs'
import { eventsFor } from '../../common/recipes/events.mjs'
import { RECIPES_OFF, RECIPES_OFF_TEAM, STATE_WORDS, runsFor } from '../../common/recipes/words.mjs'
import { heldToPending, nextDueFor, RECIPE_LIMITS } from './queue.mjs'
import { docOf } from './store.mjs'
import { CREDITS_REASON, CREDITS_WORDS } from './credits-pause.mjs'

// paused for want of agent credits: why, what to do, what happens to its triggers meanwhile and what waits (credits-pause.mjs)
const creditsStateText = (instance) => [CREDITS_WORDS.paused, CREDITS_WORDS.meanwhile, instance.heldEvents > 0 ? CREDITS_WORDS.waiting(instance.heldEvents) : null].filter(Boolean).join(' ')
import { newSecret, ROTATION_OVERLAP_MS } from './webhooks/sign.mjs'
import { hostOf } from './webhooks/outbound.mjs'
import { canGiveBack, giveBack, makeMine } from './ownership.mjs'
import { targetLine } from './permissions.mjs'
import { createSight, slatesNamed, withoutSlates } from './sight.mjs'
import { pointerOf } from './webhooks/inbound.mjs'
import { compileSpec } from './recipe-for.mjs'
import { describeSpec, specBranch, specHash, specIntegrations, stripRecipe } from '/imports/api/common/recipe-spec.mjs'
import { renderSpecMd } from '/imports/api/common/architecture/spec-md.mjs'
import { architectureSlateUrl } from '/imports/api/common/architecture-public.mjs'
import { INFRASTRUCTURE_RECIPE, repoIsPrivate } from './public-view.mjs'
import { createRepoSync, syncDetails } from './repo-sync.mjs'
import { cardSaid } from './public-gate.mjs'
import { byRoleKey } from './role-keys.mjs'
import { filesIn } from '../../common/recipes/install-plan.mjs'
import { cloudsOf, normalFolder, repoSyncBlock, repoSyncLine } from '../../common/recipes/repo-sync.mjs'
import { recipePrincipal } from './principal.mjs'
import { isKeeper, parentIdOf, recipeListName } from '../../common/recipes/sync-naming.mjs'
import { ARCHITECTURE, COMPANION_BRANCH, COMPANION_FOLDER, DIAGRAMS_AS_CODE, MAX_SLATES, companionBranch, companionId, companionReady, companionRepos, companionScope, companionFiles, documentsFor, followedFor, pageHide, pagesFor } from './companions.mjs'
import { pastedSecretProblem, SECRET_FORMATS } from '/imports/api/common/pasted-secret.mjs'
import { ownSignInProblem } from '/server/metering/key-box.mjs'
import { infraProvider } from '../../common/recipes/infra-providers.mjs'
import { boardThatHolds } from './reconcile.mjs'

export const ROLE_RANK = Object.freeze({ none: 0, viewer: 1, commenter: 2, editor: 3, manager: 4, owner: 5 })
export const HOOK_LIMITS = Object.freeze({ perScope: 10, urlChars: 2000 })
const PALETTE = 6
const WAITS_FOR_SOMEBODY = 'A change is waiting for somebody who may open the slates it is about.'
// Living architecture: code's Mermaid files: its Sync to GitHub once it has one, else the keepInRepo switch it had
const keepsInRepo = (arch) => (arch?.repoSync ? arch.repoSync.on === true : arch?.config?.keepInRepo === true)

export class RecipeRefused extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'RecipeRefused'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}
const refuse = (status, code, message, details) => {
  throw new RecipeRefused(status, code, message, details)
}
const NOT_FOUND = 'That recipe is not there any more.'
// The automation service a principal signed in through (a connected app limited to its own actions,
// principal.firstParty: 'zapier'), or null for a person or a personal token.
const appOf = (principal) => (principal?.kind === 'agent' && Array.isArray(principal.onlyActions) && typeof principal.firstParty === 'string' ? principal.firstParty : null)

/** The scope an agent's token needs to reach outside Slatebox through its person's recipes. */
export const OUTSIDE_SCOPE = 'recipes:grant'
// An agent acting for its person: their personal token, or an app they connected (OAuth). Not an automation
// service's sign-in limited to its own actions (appOf), nor a recipe's own run (builtin).
const actsForPerson = (principal) => principal?.kind === 'agent' && Boolean(principal.userId) && !appOf(principal) && !principal.builtin
/** Whether a principal may reach outside Slatebox through recipes as the person would in the app: the person
 * signed in, or an agent acting for them whose token or connection holds recipes:grant. */
export const mayReachOutside = (principal) => principal?.kind === 'person' || (actsForPerson(principal) && Boolean(principal.scopes?.includes(OUTSIDE_SCOPE)))
// Refused in the words that fit the caller: a token without recipes:grant is told which permission it lacks
// (a connected app signs the person in again for it); anyone else signs in.
function needOutside(principal, doing) {
  if (mayReachOutside(principal)) return
  if (actsForPerson(principal)) refuse(403, 'insufficient_scope', lacksScopeText(principal, OUTSIDE_SCOPE, ` to ${doing}`), { requiredScope: OUTSIDE_SCOPE })
  refuse(403, 'session_required', `Only you, signed in to Slatebox, can ${doing}.`)
}

/** A manifest's triggers as an instance keeps them, checked: kinds the recipe takes, a valid cron at most every 15 minutes, a known time zone. */
export function checkTriggers(manifest, triggers) {
  if (!Array.isArray(triggers) || !triggers.length || triggers.length > 8) refuse(400, 'bad_triggers', 'A recipe has 1 to 8 triggers.')
  const checked = triggers.map((t, k) => {
    const offered = manifest.triggers.filter((m) => m.kind === t?.kind)
    if (!offered.length) refuse(400, 'bad_triggers', `This recipe does not run ${t?.kind === 'vendor' ? 'on that event' : `on ${t?.kind}`}.`, { field: `triggers[${k}]` })
    if (t.kind === 'schedule') {
      const tz = t.tz || 'UTC'
      if (!isValidCron(t.cron)) refuse(400, 'bad_cron', 'A schedule is five fields: minute hour day month weekday.', { field: `triggers[${k}].cron` })
      if (!isValidTimeZone(tz)) refuse(400, 'bad_time_zone', 'That time zone is not known.', { field: `triggers[${k}].tz` })
      if (shortestGapMinutes(t.cron, tz) < MIN_SCHEDULE_MINUTES) refuse(400, 'too_often', `A recipe runs at most every ${MIN_SCHEDULE_MINUTES} minutes.`, { field: `triggers[${k}].cron` })
      return { kind: 'schedule', cron: t.cron.trim().split(/\s+/).join(' '), tz }
    }
    if (t.kind === 'vendor') {
      const spec = offered.find((m) => m.event === t.event) || (t.event ? null : offered[0])
      if (!spec) refuse(400, 'bad_triggers', 'This recipe does not run on that event.', { field: `triggers[${k}].event` })
      const debounceMs = Number.isInteger(t.debounceMs) ? Math.max(0, Math.min(6 * 3600e3, t.debounceMs)) : spec.debounceMs ?? 0
      return { kind: 'vendor', event: spec.event, debounceMs }
    }
    if (t.kind === 'slate_saved') {
      const debounceMs = Number.isInteger(t.debounceMs) ? Math.max(0, Math.min(6 * 3600e3, t.debounceMs)) : offered[0].debounceMs ?? 0
      return { kind: 'slate_saved', debounceMs }
    }
    if (t.kind === 'recipe_event') {
      const spec = offered.find((m) => m.event === t.event) || (t.event ? null : offered[0])
      if (!spec) refuse(400, 'bad_triggers', 'This recipe does not run after that.', { field: `triggers[${k}].event` })
      return { kind: 'recipe_event', event: spec.event }
    }
    return { kind: t.kind }
  })
  // its schedules together, too: two every 15 minutes, 7 minutes apart, would run every 7 or 8
  const schedules = checked.filter((t) => t.kind === 'schedule')
  if (schedules.length > 1 && shortestGapAcross(schedules) < MIN_SCHEDULE_MINUTES) refuse(400, 'too_often', `A recipe runs at most every ${MIN_SCHEDULE_MINUTES} minutes, its schedules together.`, { field: 'triggers' })
  return checked
}

/** Schedules in the time zone the recipe's settings pick (config.tz, as the Slack recipes have), when
 * they pick one: that zone sets the schedules and the dates alike. Otherwise as given. */
export function zonedTriggers(triggers, config) {
  const tz = typeof config?.tz === 'string' && isValidTimeZone(config.tz) ? config.tz : null
  return tz ? triggers.map((t) => (t.kind === 'schedule' ? { ...t, tz } : t)) : triggers
}

/** The slates an instance keeps in step (its sync map, config.maps, and the slates it follows by
 * role, config.followed): the shareIds its save and recipe-event triggers watch. Empty for a recipe
 * without such triggers. */
export function watchSlatesFor(manifest, config) {
  if (!(manifest?.triggers || []).some((t) => t.kind === 'slate_saved' || t.kind === 'recipe_event')) return []
  // (a Sync to GitHub keeper also watches the slates of the recipes that sync through it: config.sources)
  const sourced = (Array.isArray(config?.sources) ? config.sources : []).flatMap((src) => src?.files || [])
  return [...new Set([...(config?.maps || []), ...(config?.followed || []), ...sourced].map((m) => m?.shareId).filter((id) => typeof id === 'string'))].slice(0, 100)
}

/**
 * deps: {
 *   store, queue, runner, clock, randomId,
 *   recipeFor({ recipeId, spec? }) → { manifest, run, matchFor?, watchSlates? } | null (recipe-for.mjs), catalog() → manifests,
 *   projects (A.6), switches { serverOff, installEnabled, setInstallEnabled, orgRecipesOff, ownerPaused, isMember },
 *   permissions, outbound, sealer { seal(hookId, plain), open(hookId, sealed) }, checkHookUrl(url) (throws),
 *   slateIdFor(principal, shareId) → { slateId, canRead } | null, runUndo (run-undo.mjs createRunUndo),
 *   ownAccount(userId) → bool: an account of a person's own, not a guest's, a student's or one turned off,
 *   connected(userId, integration) → bool, connectUrl(userId, integration) → where Connect goes (or null),
 *   firstName(userId), orgOf(projectId) → orgId | null,
 *   namesFor(projectId, readerId) → nameOf(userId): firstName for a reader in the project's team and of oneself, null for anyone else,
 *   isServerAdmin(userId), audit(entry), notify(userId, message), via ('cloud'|'self-host'),
 *   connectAgainBy(instance) → by when its person must connect its integration again, or null,
 *   resolveMatch(manifest, match, ownerId) → match (a vendor fills in what config does not say, such
 *     as the GitHub installation holding the picked repositories; refuses when there is none)
 *   drafter(principal, { words, projectId, spec, from }) → a draft (draft.mjs createDrafter)
 * }
 */
export function createRecipeService(deps) {
  const { store, queue, runner, clock = Date.now, recipeFor, catalog, projects, switches, permissions, outbound, sealer, publicGate = null, checkHookUrl = () => {}, slateIdFor, runUndo, ownAccount = async () => true, connected = async () => false, connectUrl = async () => null, firstName = async () => null, namesFor = async () => firstName, isServerAdmin = async () => false, audit = async () => {}, notify = async () => {}, origin = () => '' } = deps
  const newId = deps.randomId || (() => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10))
  const { instances, runs, hooks, deliveries, notes, grants, cards } = store
  const resolveMatch = deps.resolveMatch || (async (_manifest, match) => match)
  const syncMapChanged = deps.syncMapChanged || (() => {})
  const sightOf = createSight({ projects, slateIdFor })
  // Whether a run or a waiting change of a recipe is told to this reader in its own words (sight.mjs tells). A recipe that
  // starts when a slate is saved, or reads slates picked for it, is about slates people made.
  const toldTo = (sight, instance, row) => sight.tells(instance, row, { ofSlates: Boolean(manifestFor(instance)?.triggers?.some((t) => t.kind === 'slate_saved')) || slatesNamed(instance).length > 0 })

  // A recipe built from words says its own watched slates and vendor match (from its slots); a built-in's come from its config.
  const watchOf = (entry, config) => (entry.watchSlates ? entry.watchSlates(config) : watchSlatesFor(entry.manifest, config))
  const matchOf = (entry, config) => (entry.matchFor ? entry.matchFor(config) : matchFor(entry.manifest, config))
  // A sync map names only slates in the recipe's own project that the person it runs for may open (any other is refused by name),
  // and none that the rule for outside apps closes to them (the runner asks again as it reads).
  async function checkWatched(entry, config, projectId, userId) {
    const watch = watchOf(entry, config)
    if (!watch.length) return watch
    const listed = await projects.listSlates(projectId, { folders: true, userId })
    const inProject = new Set(listed.map((s) => s.shareId))
    const at = (shareId) => {
      const listOf = (config.maps || []).some((m) => m?.shareId === shareId) ? 'maps' : 'followed'
      return { pointer: entry.watchSlates ? '/' : `/${listOf}/${(config[listOf] || []).findIndex((m) => m?.shareId === shareId)}/shareId` }
    }
    const outside = watch.find((id) => !inProject.has(id))
    if (outside !== undefined) refuse(400, 'bad_config', 'Pick slates from this project.', at(outside))
    const picked = listed.filter((s) => watch.includes(s.shareId))
    if (await switches.slatesRefused(userId, picked.map((s) => s._id))) {
      for (const slate of picked) {
        const words = await switches.slatesRefused(userId, [slate._id])
        if (words) refuse(403, 'classroom_blocked', `${slate.name || 'A slate'}: ${words}`, at(slate.shareId))
      }
    }
    return watch
  }

  async function requireOn(orgId = null) {
    if ((await switches.serverOff()) || !(await switches.installEnabled())) refuse(409, 'recipes_off', RECIPES_OFF)
    if (orgId && (await switches.orgRecipesOff(orgId))) refuse(409, 'recipes_off', RECIPES_OFF_TEAM)
  }
  const rank = (role) => ROLE_RANK[role || 'none'] || 0
  async function roleIn(principal, projectId) {
    return projects.roleFor(principal.userId, projectId)
  }
  async function needRole(principal, projectId, least, doing) {
    const role = await roleIn(principal, projectId)
    if (!role) refuse(404, 'not_found', 'That project is not there, or it is not shared with you.')
    if (rank(role) < rank(least)) refuse(403, 'forbidden', `Only ${least === 'editor' ? 'editors' : least === 'manager' ? 'managers' : 'the owner'} of this project can ${doing}.`)
    return role
  }
  async function instanceFor(principal, instanceId, least = 'viewer', doing = 'see its recipes') {
    const instance = typeof instanceId === 'string' ? await instances.findOne({ _id: instanceId }) : null
    if (!instance) refuse(404, 'not_found', NOT_FOUND)
    const role = await roleIn(principal, instance.projectId)
    if (!role) refuse(404, 'not_found', NOT_FOUND)
    if (rank(role) < rank(least)) refuse(403, 'forbidden', `Only ${least === 'editor' ? 'editors' : 'managers'} of this project can ${doing}.`)
    return { instance, role }
  }
  const ownerOrManager = (principal, instance, role, doing) => {
    if (instance.ownerId !== principal.userId && rank(role) < rank('manager')) refuse(403, 'forbidden', `Only the person this recipe runs for, or a manager, can ${doing}.`)
  }
  // Who may undo a run: whoever may manage its recipe, with an account of their own (never a guest's or a student's), and an
  // agent acting for such a person that may change slates. What it may do on each slate is asked there (runUndo slateOf).
  async function runToUndo(principal, runId) {
    if (principal.kind !== 'person' && !actsForPerson(principal)) refuse(403, 'people_only', 'Only a person, or an agent acting for them, can undo a recipe’s run. Nothing was changed.')
    if (principal.kind === 'agent' && !principal.scopes?.includes('slates:write')) refuse(403, 'insufficient_scope', lacksScopeText(principal, 'slates:write', ' to undo a run'), { requiredScope: 'slates:write' })
    const run = typeof runId === 'string' ? await runs.findOne({ _id: runId }) : null
    if (!run) refuse(404, 'not_found', 'That run is not there any more.')
    const { instance, role } = await instanceFor(principal, run.instanceId)
    ownerOrManager(principal, instance, role, 'undo its runs')
    if (!(await ownAccount(principal.userId))) refuse(403, 'account_required', 'This account can’t undo a recipe’s run. Nothing was changed.')
    return run
  }
  const ownerOnly = (principal, instance, doing) => {
    if (instance.ownerId !== principal.userId) refuse(403, 'not_owner', `Only the person this recipe runs for can ${doing}.`)
  }
  const manifestFor = (instance) => recipeFor(instance)?.manifest || null
  // A recipe built from words, compiled from its spec, or refused with every problem in plain words.
  const compiled = (spec) => {
    try {
      return compileSpec(spec)
    } catch (error) {
      if (error?.code === 'bad_spec') refuse(400, 'bad_spec', error.message, { problems: (error.problems || []).slice(0, 12) })
      throw error
    }
  }
  const record = (action, instance, details = {}, extra = {}) => audit({ action, instance, details: { instanceId: instance._id, recipeId: instance.recipeId, ...details }, ...extra })

  // Sync to GitHub (the keeper) belongs to the recipe it writes for (sync-naming.mjs): that recipe's id and agent name
  async function parentOf(instance) {
    const parentId = parentIdOf(instance)
    if (!parentId) return null
    const parent = await instances.findOne({ _id: parentId }).catch(() => null)
    if (!parent || parent.state === 'deleted') return null
    return { parentInstanceId: parent._id, parentAgentName: manifestFor(parent)?.agentName || parent.name || null }
  }

  // sight: what this reader is told of slates (sight.mjs), one for the whole answer
  async function publicInstance(instance, viewerId, sight = sightOf(viewerId)) {
    const manifest = manifestFor(instance)
    const nameOf = await namesFor(instance.projectId, viewerId)
    const first = await nameOf(instance.ownerId).catch(() => null)
    const parent = isKeeper(instance) ? await parentOf(instance) : null
    const shut = await sight.shutIn(instance)
    const connectAgainBy = instance.state === 'active' ? await Promise.resolve(deps.connectAgainBy?.(instance)).catch(() => null) : null
    return {
      ...(connectAgainBy && { connectAgainBy }),
      instanceId: instance._id, recipeId: instance.recipeId, projectId: instance.projectId, name: instance.name,
      // the name lists show: "GitHub architect · Sync to GitHub: acme/api" for a keeper under its recipe
      displayName: recipeListName(instance, parent?.parentAgentName),
      ...(parent && parent),
      agentName: manifest?.agentName || instance.recipeId, runsFor: runsFor(manifest?.agentName || instance.recipeId, first),
      // paused for want of agent credits: the words say so and what to do (credits-pause.mjs), for the app and agents alike
      state: instance.state, stateText: instance.state === 'paused' && instance.pausedReason === CREDITS_REASON ? creditsStateText(instance) : STATE_WORDS[instance.state] || instance.state, pausedReason: instance.pausedReason ?? null,
      ...(instance.state === 'paused' && instance.pausedReason === CREDITS_REASON && { waitingEvents: instance.heldEvents || 0 }),
      applyMode: instance.applyMode, firstRunKept: Boolean(instance.firstRunKept), canAuto: Boolean(instance.firstRunKept),
      config: shut.size ? withoutSlates(instance.config, shut) : instance.config, triggers: instance.triggers,
      nextRunAt: instance.nextDueAt ? new Date(instance.nextDueAt).toISOString() : null,
      lastRun: instance.lastRun ? { at: new Date(instance.lastRun.at).toISOString(), runId: instance.lastRun.runId, outcome: instance.lastRun.outcome, changed: instance.lastRun.changed ?? 0 } : null,
      slates: Object.entries(byRoleKey(instance.slateMap)).map(([role, slateId]) => ({ role, slateId })),
      colorIndex: instance.colorIndex ?? 0, mine: instance.ownerId === viewerId, created: new Date(instance.created).toISOString(),
      ...(instance.companionOf && { companionOf: instance.companionOf }),
      ...(instance.spec && { spec: instance.spec, specHash: instance.specHash || specHash(instance.spec), card: describeSpec(instance.spec), ...(manifest && { configSchema: manifest.configSchema }) }),
      ...(instance.libraryItemId && { libraryItemId: instance.libraryItemId, libraryVersion: instance.libraryVersion ?? null }),
      ...(instance.repoSync && { repoSync: syncShown(instance) }),
      // its Sync to GitHub pull request, waiting for a merge or merged (pr-waiting.mjs)
      ...(shownPullRequest(instance.pullRequest || instance.syncPullRequest) && { pullRequest: shownPullRequest(instance.pullRequest || instance.syncPullRequest) }),
    }
  }

  // partial: a recipe added before its picks are made (a library install, a copy) may miss its required
  // picks; it is checked in full before it previews or turns on.
  // a setting a recipe no longer has (manifest.retiredConfig) is dropped from a saved config, never refused
  // ("views.serviceMap": a setting inside an object setting, one level down)
  const liveConfig = (manifest, config) => {
    if (!manifest?.retiredConfig?.length || !config || typeof config !== 'object') return config
    const out = Object.fromEntries(Object.entries(config).filter(([k]) => !manifest.retiredConfig.includes(k)))
    for (const path of manifest.retiredConfig.filter((k) => k.includes('.'))) {
      const [outer, inner] = path.split('.')
      if (out[outer] && typeof out[outer] === 'object' && !Array.isArray(out[outer]) && inner in out[outer]) out[outer] = Object.fromEntries(Object.entries(out[outer]).filter(([k]) => k !== inner))
    }
    return out
  }
  function checkConfig(manifest, given, { partial = false } = {}) {
    const config = liveConfig(manifest, given)
    const schema = partial ? { ...manifest.configSchema, required: [] } : manifest.configSchema
    const invalid = validate(schema, config ?? {})
    if (invalid) refuse(400, 'bad_config', invalid.message, { pointer: pointerOf(invalid.path) })
    const count = partial ? null : countProblem(manifest.configSchema, config ?? {})
    if (count) refuse(400, 'bad_config', count.message, { pointer: `/${count.field}` })
    return config ?? {}
  }

  const withoutKey = (obj, key) => Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key))

  /** One Diagrams as code per repository and branch: two on one branch would mix their files in one pull request. */
  async function branchFree(config, selfId) {
    const branch = config.branch || COMPANION_BRANCH
    const others = await instances.find({ recipeId: DIAGRAMS_AS_CODE, 'config.repo': config.repo }).toArray()
    const other = others.find((c) => c._id !== selfId && (c.config?.branch || COMPANION_BRANCH) === branch)
    if (other) refuse(409, 'branch_taken', `${other.name} already keeps files in ${config.repo} on ${branch}. Pick another branch for this one.`, { pointer: '/branch' })
  }

  // Sync to GitHub on every recipe (repo-sync.mjs): free everywhere, no plan check
  const repoSync = createRepoSync({
    instances, runs, store, permissions, recipeFor, projects, queue, clock, record, refuse, purge, syncMapChanged, resolveMatch, matchFor, nextDueFor,
    repoCheck: deps.repoCheck || null, ...(publicGate && { gate: publicGate }), connectUrl, origin, refreshCompanions, mayReachOutside, watchSlatesFor,
  })
  // the stored choice as a recipe shows it (the full view, with its keeper, is recipes.repoSyncStatus)
  const syncShown = (instance) => (instance.repoSync ? { on: Boolean(instance.repoSync.on), repo: instance.repoSync.repo ?? null, folder: instance.repoSync.folder ?? null, mode: instance.repoSync.mode || 'pull_request', branch: instance.repoSync.branch ?? null, keeperId: instance.repoSync.keeperId ?? null, line: repoSyncLine(instance.repoSync) } : null)

  const api = {
    /** After a run of Living architecture (runner.mjs onRunDone) or a Keep: its Diagrams as code follow its slates. */
    refreshCompanions: (archId, options) => refreshCompanions(archId, options),
    /** After any recipe's run (runner.mjs onRunDone): the keepers it syncs through follow its slates. */
    refreshKeepers: (sourceId, options) => repoSync.refreshKeepers(sourceId, options),
    /** A keeper's permission taken back (permissions.mjs onRevoked): that recipe's sync turns off. */
    onKeeperGrantRevoked: (keeper, grant) => repoSync.onKeeperGrantRevoked(keeper, grant),

    /** recipes.setRepoSync: Sync to GitHub on, changed or off. Turning it on reaches outside Slatebox (recipes:grant for an agent). */
    async setRepoSync(principal, instanceId, { repoSync: given, confirmPublic = false, confirmDefaultBranch = false, allowHeld = null, confirmationId = null, confirmCard = null, confirmSaid = null, confirmClouds = null } = {}) {
      const { instance } = await instanceFor(principal, instanceId, 'editor', 'change where its slates sync')
      // (a yes with no setting beside it: to a public repository, for the pull request of a recipe built from words)
      const onlyYes = confirmPublic === true && !Object.keys(given || {}).length
      const turningOn = given?.on === true || onlyYes || typeof confirmCard === 'string' || (given?.on === undefined && instance.repoSync?.on === true)
      if (turningOn) {
        needOutside(principal, 'let a recipe write to GitHub')
        ownerOnly(principal, instance, 'sync it to GitHub')
        await requireOn(instance.orgId)
      }
      const after = await repoSync.setRepoSync(principal, instance, { repoSync: given || {}, confirmPublic: confirmPublic === true, confirmDefaultBranch: confirmDefaultBranch === true, allowHeld, confirmClouds, ...Object.fromEntries(Object.entries({ confirmationId, confirmCard, confirmSaid }).map(([key, v]) => [key, typeof v === 'string' ? v : null])) })
      return { recipe: await publicInstance(after, principal.userId), repoSync: await repoSync.repoSyncStatus(after) }
    },

    /** The clouds, projects, subscriptions and accounts these settings draw for a person: what a yes to a public repository is for (the install wizard). */
    cloudsIn: (principal, config) => (publicGate ? publicGate.cloudsNow({ ownerId: principal.userId, config }) : cloudsOf({ config })),

    /** recipes.checkRepoSync: whether a repository is ready for Sync to GitHub, and what to fix first. */
    async checkRepoSync(principal, { repo, writeMode = 'pull_request', branch = null, folder = null, instanceId = null, projectId = null, installId = null } = {}) {
      if (projectId) await needRole(principal, projectId, 'viewer', 'see its recipes')
      const instance = instanceId ? (await instanceFor(principal, instanceId)).instance : null
      // installId: the wizard's own setup, so Connect GitHub comes back to it
      return repoSync.checkRepoSync(principal, { repo, writeMode, branch, folder: folder ? normalFolder(folder) : null, instance, installId: typeof installId === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(installId) ? installId : null })
    },

    /** recipes.repoSyncStatus: where a recipe syncs to, how, and its last sync. */
    async repoSyncStatus(principal, instanceId) {
      const { instance } = await instanceFor(principal, instanceId)
      return repoSync.repoSyncStatus(instance)
    },

    async catalog(principal) {
      const out = []
      for (const m of catalog()) {
        const isConnected = m.integration ? Boolean(await connected(principal.userId, m.integration)) : true
        // Connect in one click: where the button goes (GitHub: the App's install screen), when not connected yet.
        const url = m.integration && !isConnected ? await Promise.resolve(connectUrl(principal.userId, m.integration)).catch(() => null) : null
        out.push({ ...publicManifest(m), connected: isConnected, ...(url && { connectUrl: url }) })
      }
      return { recipes: out, on: !(await switches.serverOff()) && Boolean(await switches.installEnabled()) }
    },

    /**
     * A person's words as a recipe's spec and its card (draft.mjs), at most draftsPerDay a day each.
     * Nothing is added: the card's Try it previews it, Turn on adds it (recipes.create).
     */
    async draft(principal, { words, projectId = null, spec = null, from = null } = {}, { blind = false } = {}) {
      await requireOn(projectId ? (await projects.get(projectId))?.orgId ?? null : null)
      if (projectId) await needRole(principal, projectId, 'editor', 'add recipes')
      if (!deps.drafter) refuse(409, 'recipes_off', RECIPES_OFF)
      const day = new Date(clock()).toISOString().slice(0, 10)
      const counted = docOf(await store.inbox.findOneAndUpdate({ _id: `drafts:${principal.userId}:${day}` }, { $inc: { n: 1 }, $setOnInsert: { at: new Date(clock()) } }, { upsert: true, returnDocument: 'after' }))
      if ((counted?.n || 1) > RECIPE_LIMITS.draftsPerDay) refuse(429, 'rate_limited', `You can draft ${RECIPE_LIMITS.draftsPerDay} recipes a day. Turn one of these on, or try again tomorrow.`)
      return deps.drafter(principal, { words, projectId, spec, from, blind: Boolean(blind) })
    },

    async list(principal, projectId) {
      await needRole(principal, projectId, 'viewer', 'see its recipes')
      const rows = await instances.find({ projectId }, { sort: { created: 1 }, limit: 100 }).toArray()
      const sight = sightOf(principal.userId)
      return { recipes: await Promise.all(rows.map((row) => publicInstance(row, principal.userId, sight))) }
    },

    async get(principal, instanceId) {
      const { instance, role } = await instanceFor(principal, instanceId)
      const managing = rank(role) >= rank('manager')
      const [own, hookRows, waiting, viaSync] = await Promise.all([
        permissions.liveGrants(instance._id),
        hooks.find({ 'scope.instanceId': instance._id }).toArray(),
        cards.find({ instanceId: instance._id, state: 'waiting' }, { limit: 20 }).toArray(),
        // Sync to GitHub: the grants its keepers hold for it ("Changes outside Slatebox" lists them, via repoSync)
        repoSync.keeperGrantsFor(instance).catch(() => []),
      ])
      const live = [...own, ...viaSync]
      const sight = sightOf(principal.userId)
      // its Google files by name, for the person it runs for (their own Google answers)
      const files = instance.ownerId === principal.userId && deps.fileNames ? filesIn(manifestFor(instance), instance.config) : []
      return {
        recipe: { ...(await publicInstance(instance, principal.userId, sight)), ...(files.length && { fileNames: await deps.fileNames(principal.userId, files).catch(() => ({})) }), ...(repoSyncBlock(manifestFor(instance)).offered && { repoSync: await repoSync.repoSyncStatus(instance).catch(() => null) }) },
        permissions: live.map((g) => ({ grantId: g._id, kind: g.kind, scope: g.scope, describe: g.describe, grantedAt: new Date(g.grantedAt).toISOString(), expiresAt: g.expiresAt ? new Date(g.expiresAt).toISOString() : null, ...(g.via && { via: g.via }) })),
        hooks: hookRows.map((row) => publicHook(row, { full: managing || row.ownerId === principal.userId })),
        // A waiting pull request carries its files, so they can be downloaded without the permission: for a reader who may
        // open the slates it is about. To anyone else it only waits (no target: the page offers no Approve).
        waiting: await Promise.all(waiting.map(async (c) => (!(await toldTo(sight, instance, c)) ? {
          cardId: c._id, kind: c.kind, target: null, line: WAITS_FOR_SOMEBODY, created: new Date(c.created).toISOString(),
        } : {
          // line: what the change is about ("acme/api #7", "ENG-212", "Checkout v2: target date Mar 31, 2027")
          cardId: c._id, kind: c.kind, target: c.target, line: targetLine(c.target), created: new Date(c.created).toISOString(),
          ...(c.kind === 'github.pull_request' && Array.isArray(c.body?.files) && { files: c.body.files.slice(0, 40).map((f) => ({ path: String(f.path), content: String(f.content ?? '') })), summary: String(c.body.body || '').slice(0, 4000) }),
          // why it still waits (a yes to a public repository): said when it was sent, or approved, and did not go
          ...(c.why?.words && { why: { code: c.why.code, words: c.why.words, ...(c.why.fact && { fact: c.why.fact }), ...(c.why.mapped && { mapped: true }), ...(c.why.own && { own: true }), ...(cardSaid(c) && { said: cardSaid(c) }) } }),
        }))),
      }
    },

    /**
     * Adds a recipe to a project, to run for the caller, as a draft. recipeId custom takes a spec (a
     * recipe built from words: checked, kept as the instance's own copy, so later edits to where it came
     * from never change it). partial: picks may be missing (a library install or a copy waits for them).
     */
    async create(principal, projectId, { recipeId, config, triggers, name, spec = null, libraryItemId = null, libraryVersion = null, partial = false, repoSync: syncInput = null } = {}) {
      const own = recipeId === 'custom' ? stripRecipe(spec) : null
      if (recipeId === 'custom' && !own) refuse(400, 'bad_spec', 'Describe the recipe first (recipes.draft makes its spec).')
      if (recipeId !== 'custom' && spec) refuse(400, 'invalid_request', 'Only a recipe built from words (recipeId custom) takes a spec.')
      const entry = own ? compiled(own) : recipeFor({ recipeId })
      if (!entry) refuse(404, 'unknown_recipe', 'There is no such recipe.')
      await needRole(principal, projectId, 'editor', 'add recipes')
      const project = await projects.get(projectId)
      await requireOn(project?.orgId ?? null)
      if ((await instances.countDocuments({ ownerId: principal.userId })) >= RECIPE_LIMITS.instancesPerOwner) refuse(409, 'too_many', `A person runs at most ${RECIPE_LIMITS.instancesPerOwner} recipes.`)
      const { manifest } = entry
      // Diagrams as code: the slates it follows by role are Slatebox's to keep (refreshCompanions), never a caller's
      const checked = checkConfig(manifest, manifest.id === DIAGRAMS_AS_CODE && config && typeof config === 'object' ? withoutKey(withoutKey(withoutKey(config, 'followed'), 'documents'), 'pages') : config, { partial })
      if (manifest.id === DIAGRAMS_AS_CODE && checked.repo) await branchFree(checked, null)
      const watchSlates = await checkWatched(entry, checked, projectId, principal.userId)
      const now = new Date(clock())
      const complete = !validate(manifest.configSchema, checked)
      const doc = {
        _id: newId(), recipeId: manifest.id, recipeVersion: manifest.version, projectId, ownerId: principal.userId, orgId: project?.orgId ?? null,
        name: String(name || defaultName(manifest, checked)).replace(/\s+/g, ' ').trim().slice(0, 120),
        config: checked, triggers: zonedTriggers(triggers ? checkTriggers(manifest, triggers) : defaultTriggers(manifest), checked),
        match: complete ? await resolveMatch(manifest, matchOf(entry, checked), principal.userId) : matchOf(entry, checked), state: 'draft', pausedBy: null, pausedReason: null, applyMode: 'suggest', firstRunKept: false,
        nextDueAt: null, debounceUntil: null, pendingTrigger: null, watchSlates, slateSaves: [], savesDueAt: null, lock: null, cursor: {}, slateMap: {}, failures: 0, lastRun: null,
        colorIndex: (await instances.countDocuments({ projectId })) % PALETTE, created: now, updated: now, rev: 0,
        ...(own && { spec: own, specHash: specHash(own) }),
        ...(libraryItemId && { libraryItemId: String(libraryItemId).slice(0, 80), libraryVersion: Number.isInteger(libraryVersion) ? libraryVersion : null }),
      }
      await instances.insertOne(doc)
      if (watchSlates.length) syncMapChanged(watchSlates)
      await record('recipe.created', doc)
      if (doc.recipeId === ARCHITECTURE && keepsInRepo(doc)) await refreshCompanions(doc._id, { principal, grant: true })
      if (doc.recipeId === ARCHITECTURE && doc.config?.prComments === true) await grantPrComments(principal, doc)
      // Sync to GitHub, set as recipes.setRepoSync does (off when left out)
      let made = doc
      if (syncInput && typeof syncInput === 'object' && repoSyncBlock(manifest).offered) {
        if (syncInput.on) needOutside(principal, 'let a recipe write to GitHub')
        made = await repoSync.setRepoSync(principal, doc, { repoSync: syncInput })
      }
      return { recipe: await publicInstance(made, principal.userId), ...(await setupNeeds(principal, made, entry)) }
    },

    // grant false (the install wizard's Preview): a switch turned on here gives no permission yet; the
    // wizard's Turn on gives it (turnOnInstalled), once its person saw what it lets Slatebox write
    async update(principal, instanceId, { config, triggers, name, applyMode, spec, libraryVersion, grant = true, repoSync: syncInput = null } = {}) {
      const { instance } = await instanceFor(principal, instanceId)
      ownerOnly(principal, instance, 'change it')
      // Sync to GitHub alone (recipes.update { repoSync }): as recipes.setRepoSync does
      if (syncInput && typeof syncInput === 'object' && config === undefined && triggers === undefined && name === undefined && applyMode === undefined && spec === undefined) {
        return { recipe: (await api.setRepoSync(principal, instanceId, { repoSync: syncInput })).recipe }
      }
      const set = {}
      let cancelGrants = false
      let entry = recipeFor(instance)
      if (spec !== undefined) {
        // A change in words (recipes.draft with the spec), confirmed on its card: the instance's own copy.
        if (instance.recipeId !== 'custom') refuse(400, 'invalid_request', 'Only a recipe built from words takes a spec.')
        const own = stripRecipe(spec)
        entry = compiled(own)
        set.spec = own
        set.specHash = specHash(own)
        // what it reads, makes or where it writes may have changed: its standing permissions were given
        // for the recipe as it was, so they end here and each change waits for a person again
        if (set.specHash !== (instance.specHash || specHash(instance.spec || {}))) cancelGrants = true
        if (JSON.stringify(own.when) !== JSON.stringify(instance.spec?.when) && triggers === undefined) set.triggers = defaultTriggers(entry.manifest)
      }
      const manifest = entry?.manifest
      if (!manifest) refuse(409, 'unknown_recipe', 'This server no longer carries this recipe.')
      if (config !== undefined || set.spec) {
        // config the new spec no longer has is dropped (a slot removed); what it keeps is checked again
        let given = config !== undefined ? config : Object.fromEntries(Object.entries(instance.config || {}).filter(([key]) => manifest.configSchema.properties[key]))
        if (manifest.id === DIAGRAMS_AS_CODE && given && typeof given === 'object') {
          // the slates it follows by role are Slatebox's; a companion's repository, folder and branch too
          // (its permission names that folder and branch; another repository is another companion)
          given = { ...withoutKey(withoutKey(given, 'followed'), 'pages'), ...(instance.config?.followed && { followed: instance.config.followed }), ...(instance.config?.pages && { pages: instance.config.pages }) }
          if (instance.companionOf) for (const key of ['repo', 'folder', 'branch']) if (instance.config?.[key] !== undefined) given[key] = instance.config[key]
        }
        set.config = checkConfig(manifest, given, { partial: instance.state === 'draft' })
        if (manifest.id === DIAGRAMS_AS_CODE && set.config.repo) await branchFree(set.config, instance._id)
        // a cloud it draws, or drew before, may still be named on its slates (Sync to GitHub asks before a public repository holds them)
        // (added to the row, never written over it: a run may be keeping the account it reads at the same moment)
        const drawn = cloudsOf({ config: set.config, cloudsDrawn: cloudsOf(instance) }).filter((cloud) => !(instance.cloudsDrawn || []).includes(cloud))
        if (drawn.length) await instances.updateOne({ _id: instance._id }, { $addToSet: { cloudsDrawn: { $each: drawn } } })
        const complete = !validate(manifest.configSchema, set.config)
        set.match = complete ? await resolveMatch(manifest, matchOf(entry, set.config), instance.ownerId) : matchOf(entry, set.config)
        set.watchSlates = await checkWatched(entry, set.config, instance.projectId, instance.ownerId)
      }
      if (triggers !== undefined) set.triggers = checkTriggers(manifest, triggers)
      if (set.triggers || set.config) {
        const zoned = zonedTriggers(set.triggers || instance.triggers || [], set.config || instance.config)
        if (set.triggers || JSON.stringify(zoned) !== JSON.stringify(instance.triggers || [])) set.triggers = zoned
      }
      if (name !== undefined) set.name = String(name).replace(/\s+/g, ' ').trim().slice(0, 120) || instance.name
      // A library update taken (its card's Update): the version it now follows, only with that version's spec.
      if (libraryVersion !== undefined) {
        if (!instance.libraryItemId || spec === undefined || !Number.isInteger(libraryVersion) || libraryVersion < 1) refuse(400, 'invalid_request', 'A library version comes with the spec of that version, for a recipe from the library.')
        set.libraryVersion = libraryVersion
      }
      if (applyMode !== undefined) {
        // Kept just now (Keep all, then "Apply future updates automatically?"): the next run would
        // record it; the answer needs it now.
        if (!instance.firstRunKept && runner?.keptSuggestions && (await runner.keptSuggestions(instance))) {
          instance.firstRunKept = true
          set.firstRunKept = true
        }
        if (applyMode === 'auto' && !instance.firstRunKept) refuse(409, 'keep_first_run', 'Keep the first run\'s suggestions first; then its updates can apply automatically.')
        // Auto: the person, or their agent with recipes:grant (its updates then save without anyone keeping them).
        if (applyMode === 'auto') needOutside(principal, 'let a recipe apply its updates on its own')
        set.applyMode = applyMode
      }
      if (instance.state === 'active' && set.triggers) set.nextDueAt = nextDueFor(set.triggers, clock())
      if (applyMode !== undefined) set.autoAsked = true
      await instances.updateOne({ _id: instance._id }, { $set: { ...set, updated: new Date(clock()) }, $inc: { rev: 1 } })
      if (set.watchSlates) syncMapChanged([...(instance.watchSlates || []), ...set.watchSlates])
      await record('recipe.updated', instance, { outcome: Object.keys(set).join(',').slice(0, 60) })
      let cancelled = 0
      if (cancelGrants) {
        const live = await permissions.liveGrants(instance._id)
        if (live.length) {
          await grants.updateMany({ instanceId: instance._id, revokedAt: null }, { $set: { revokedAt: new Date(clock()), revokedBy: principal.userId, reason: 'spec_changed' } })
          cancelled = live.length
          await record('recipe.permission_revoked', instance, { kind: [...new Set(live.map((g) => g.kind))].join(', ').slice(0, 60), outcome: 'spec_changed' })
        }
      }
      // Living architecture's "Keep the diagrams in the repo too": its Diagrams as code, one per repository.
      // Turned on just now by the person it runs for: they get the permission the switch names.
      const switchedOn = grant !== false && set.config?.keepInRepo === true && instance.config?.keepInRepo !== true
      // the old switch, still sent by a form that shows it: it is Sync to GitHub's on now (each repository it reads)
      if (instance.recipeId === ARCHITECTURE && instance.repoSync && set.config && typeof set.config.keepInRepo === 'boolean' && set.config.keepInRepo !== instance.config?.keepInRepo) {
        const mirrored = { ...instance.repoSync, on: set.config.keepInRepo, ...(set.config.keepInRepo && !instance.repoSync.repo && { repo: '@read' }), updated: new Date(clock()), updatedBy: principal.userId }
        await instances.updateOne({ _id: instance._id }, { $set: { repoSync: mirrored } })
        await record('recipe.repo_sync_changed', instance, { ...syncDetails(mirrored), outcome: 'keepInRepo' })
      }
      if (instance.recipeId === ARCHITECTURE && (set.config || set.applyMode || set.firstRunKept)) await refreshCompanions(instance._id, { principal, grant: switchedOn })
      // "Comment on pull requests" turned on just now, or its repositories changed while on: the permission follows
      const commentsOn = grant !== false && set.config?.prComments === true && (instance.config?.prComments !== true || JSON.stringify(set.config.repos || []) !== JSON.stringify(instance.config?.repos || []))
      if (instance.recipeId === ARCHITECTURE && commentsOn) await grantPrComments(principal, { ...instance, ...set })
      // turned off: the permission to comment goes with it (Settings no longer lists a permission nothing uses)
      if (instance.recipeId === ARCHITECTURE && set.config && set.config.prComments === false && instance.config?.prComments !== false) {
        const live = (await permissions.liveGrants(instance._id).catch(() => [])).filter((g) => g.kind === 'github.pr_comment')
        if (live.length) {
          await grants.updateMany({ instanceId: instance._id, kind: 'github.pr_comment', revokedAt: null }, { $set: { revokedAt: new Date(clock()), revokedBy: principal.userId, reason: 'switched_off' } })
          cancelled += live.length
          await record('recipe.permission_revoked', instance, { kind: 'github.pr_comment', outcome: 'switched_off' })
        }
      }
      if (syncInput && typeof syncInput === 'object') return { recipe: (await api.setRepoSync(principal, instanceId, { repoSync: syncInput })).recipe, ...(cancelled && { permissionsCancelled: cancelled }) }
      // its name or slates changed: the keepers it syncs through follow
      if (instance.recipeId !== ARCHITECTURE && instance.repoSync?.on) await repoSync.refreshKeepers(instance._id)
      return { recipe: await publicInstance({ ...instance, ...set }, principal.userId), ...(cancelled && { permissionsCancelled: cancelled }) }
    },

    /**
     * A recipe copied into another project the caller edits: what it is (a spec, or a built-in's id)
     * and nothing personal. Its picks, permissions, webhooks and their secrets stay with the original;
     * the copy is a draft that waits for the caller's own picks. → { recipe, slots, missing }
     */
    async copyTo(principal, instanceId, projectId) {
      const { instance, role } = await instanceFor(principal, instanceId)
      ownerOrManager(principal, instance, role, 'copy it')
      if (instance.projectId === projectId) refuse(409, 'same_project', 'It is in this project already. Pick another project.')
      return api.create(principal, projectId, {
        recipeId: instance.recipeId, name: instance.name, partial: true,
        ...(instance.spec && { spec: stripRecipe(instance) }),
        ...(instance.libraryItemId && { libraryItemId: instance.libraryItemId, libraryVersion: instance.libraryVersion }),
      })
    },

    /**
     * The first run, in memory: what each slate would look like, what it would post (wouldWrite, as
     * words), its counts and token use. Nothing is saved, posted or remembered. Either a recipe in a
     * project (instanceId), or a spec not added yet ({ spec, config, projectId }: "Try it" on its card;
     * the reads and the agent call are real and metered, at most previewsPerDay a person a day).
     */
    async preview(principal, target, { waitMs = 60000 } = {}) {
      let instance
      if (target && typeof target === 'object') {
        const { spec, config = {}, projectId } = target
        await needRole(principal, projectId, 'editor', 'preview recipes')
        const project = await projects.get(projectId)
        await requireOn(project?.orgId ?? null)
        const own = stripRecipe(spec)
        if (!own) refuse(400, 'bad_spec', 'Describe the recipe first (recipes.draft makes its spec).')
        const entry = compiled(own)
        const checked = checkConfig(entry.manifest, config)
        // counted before it runs, in one atomic step, so tries sent at once cannot pass the limit together
        const day = new Date(clock()).toISOString().slice(0, 10)
        const tried = docOf(await store.inbox.findOneAndUpdate({ _id: `previews:${principal.userId}:${day}` }, { $inc: { n: 1 }, $setOnInsert: { at: new Date(clock()) } }, { upsert: true, returnDocument: 'after' }))
        if ((tried?.n || 1) > RECIPE_LIMITS.previewsPerDay) refuse(429, 'rate_limited', `You can try ${RECIPE_LIMITS.previewsPerDay} recipes a day. Turn this one on, or try again tomorrow.`)
        instance = {
          _id: `pi_${newId()}`, recipeId: entry.manifest.id, projectId, ownerId: principal.userId, orgId: project?.orgId ?? null, name: own.name, spec: own, specHash: specHash(own),
          config: checked, triggers: defaultTriggers(entry.manifest), match: await resolveMatch(entry.manifest, matchOf(entry, checked), principal.userId),
          watchSlates: await checkWatched(entry, checked, projectId, principal.userId), state: 'draft', cursor: {}, slateMap: {}, applyMode: 'suggest',
        }
      } else {
        instance = (await instanceFor(principal, target, 'editor', 'preview recipes')).instance
        // it reads as the person it runs for: only for someone who may open what it reads
        if (instance.ownerId !== principal.userId && !(await sightOf(principal.userId).tells(instance))) refuse(403, 'forbidden', 'Only somebody who may open its slates can preview this recipe.')
        await requireOn(instance.orgId)
        const entry = recipeFor(instance)
        if (entry) {
          const invalid = validate(entry.manifest.configSchema, liveConfig(entry.manifest, instance.config || {}))
          if (invalid) refuse(400, 'bad_config', `Pick what it needs first: ${invalid.message}`, { pointer: pointerOf(invalid.path) })
        }
      }
      const now = new Date(clock())
      const run = { _id: `pv_${newId()}`, instanceId: instance._id, ownerId: instance.ownerId, recipeId: instance.recipeId, projectId: instance.projectId, trigger: { kind: 'manual', by: principal.userId, preview: true, ...(instance._id.startsWith('pi_') && { spec: true }) }, mode: 'preview', state: 'running', dueAt: now, attempts: 0, leaseUntil: new Date(clock() + RECIPE_LIMITS.leaseMs), worker: 'preview', created: now, startedAt: now, finishedAt: null, log: [], changes: [], writes: [] }
      await runs.insertOne(run)
      let timer
      const result = await Promise.race([
        runner.runOne({ run, instance }),
        new Promise((resolve) => { timer = setTimeout(() => resolve({ state: 'timeout' }), waitMs) }),
      ]).finally(() => clearTimeout(timer))
      // (409, not 504: the action layer keeps a refusal's words for 4xx only, so a 504 reached the wizard as
      // "The request could not be completed.": DOGFOOD-ARCH-1)
      if (result.state === 'timeout') refuse(409, 'preview_timeout', 'The preview took longer than a minute. Try again, or turn the recipe on and watch its first run.')
      const finished = await runs.findOne({ _id: run._id })
      // never "Makes 0 slates": a preview that was stopped says so
      if (result.state === 'cancelled') refuse(409, 'preview_cancelled', 'The preview was stopped before it finished. Try again, or turn the recipe on and watch its first run.')
      // a failure says its real reason when the run knows it (out of agent credits, a repository the GitHub App
      // cannot read: runner.mjs runNote), with the action that helps; else the general words
      if (result.state === 'failed') refuse(422, 'preview_failed', finished?.note?.text || 'The preview failed. Check the recipe\'s settings and its integration.', { code: finished?.error?.code || 'failed', ...(finished?.note?.action && { action: finished.note.action }) })
      if (result.state === 'skipped') refuse(409, finished?.skippedReason === 'blocked_access' ? 'forbidden' : 'recipes_paused', finished?.skippedReason === 'blocked_access' ? 'The recipe\'s owner cannot edit this project.' : 'Recipes are paused here.')
      return {
        runId: run._id, state: result.state, slates: result.preview || [], wouldWrite: result.wouldWrite || [], stats: finished?.stats || null,
        // what its person should know (drawn from the code only, a repository left out) and what helps
        note: finished?.note || null,
        log: (finished?.log || []).map((l) => ({ level: l.level, code: l.code, msg: l.msg })),
        ...(instance.spec && { card: describeSpec(instance.spec) }),
      }
    },

    async activate(principal, instanceId) {
      return activateWith(principal, instanceId)
    },

    /**
     * Turn on, from the install wizard (install.mjs), once its person saw the preview: applyAuto (the
     * wizard's switch, on by default) lets its updates save on their own from the first run (firstRun
     * save: the preview stood in for keeping the first run's suggestions); off, the first run suggests.
     * How it applies is written in the same update that turns it on, so a refused turn-on leaves the
     * draft as it was. Living architecture keeping its diagrams in the repo: its person, who saw that on
     * the wizard's Turn on, gives each Diagrams as code its pull-request permission now.
     * Signed-in people only, the person it runs for. → activate's answer
     */
    async turnOnInstalled(principal, instanceId, { applyAuto = true } = {}) {
      const { instance } = await instanceFor(principal, instanceId)
      ownerOnly(principal, instance, 'turn it on')
      // The wizard is the app's (install.mjs takes people only); its Turn on may apply updates on their own.
      needOutside(principal, 'turn on a recipe from its setup')
      await requireOn(instance.orgId)
      if (instance.state !== 'draft') refuse(409, 'already_on', 'This recipe is already on.')
      const auto = Boolean(applyAuto)
      const how = { applyMode: auto ? 'auto' : 'suggest', firstRun: auto ? 'save' : 'suggest', autoAsked: true, ...(auto && { firstRunKept: true }) }
      const on = await activateWith(principal, instanceId, how)
      await record('recipe.updated', instance, { outcome: `applyMode=${how.applyMode}` })
      if (instance.recipeId === ARCHITECTURE && keepsInRepo(instance)) await grantCompanions(principal, instance._id)
      if (instance.recipeId === ARCHITECTURE && instance.config?.prComments === true) await grantPrComments(principal, instance)
      return on
    },


    async runNow(principal, instanceId, { reason, data } = {}) {
      const { instance } = await instanceFor(principal, instanceId, 'editor', 'run recipes')
      await requireOn(instance.orgId)
      if (instance.state !== 'active') refuse(409, 'recipe_not_on', 'Turn this recipe on first.')
      const manifest = manifestFor(instance)
      if (data !== undefined) {
        if (!manifest.inputSchema) refuse(400, 'bad_payload', 'This recipe takes no data.', { pointer: '/data' })
        const invalid = validate(manifest.inputSchema, data)
        if (invalid) refuse(400, 'bad_payload', invalid.message, { pointer: '/data' + pointerOf(invalid.path) })
      }
      const lastHour = await runs.countDocuments({ instanceId: instance._id, 'trigger.kind': { $in: ['manual', 'inbound'] }, created: { $gt: new Date(clock() - 3600e3) } })
      if (lastHour >= RECIPE_LIMITS.manualPerHourPerInstance) refuse(429, 'rate_limited', `A recipe runs on request at most ${RECIPE_LIMITS.manualPerHourPerInstance} times an hour.`)
      const trigger = data !== undefined ? { kind: 'inbound', by: principal.userId, input: data, ...(reason && { reason: String(reason).slice(0, 200) }) } : { kind: 'manual', by: principal.userId, ...(reason && { reason: String(reason).slice(0, 200) }) }
      const run = await queue.enqueue(instance, trigger)
      return { runId: run._id, state: run.state }
    },

    /**
     * Living architecture, one level deeper on request (owner 2026-12-01: L4 "only on request"): a run
     * that draws one part's modules (an arch-modules slate, at most 12 boxes, each linking to its folder
     * on GitHub) and keeps it on later runs. The same Run now path, rules and limits (30 an hour).
     */
    async drillArchitecture(principal, instanceId, { component, reason } = {}) {
      const { instance } = await instanceFor(principal, instanceId, 'editor', 'draw a part of its architecture')
      if (instance.recipeId !== ARCHITECTURE) refuse(400, 'not_architecture', 'Only Living architecture draws a part\'s modules.', { pointer: '/instanceId' })
      if (typeof component !== 'string' || !/^cmp:/.test(component)) refuse(400, 'bad_payload', 'Name a part of the architecture (its key starts with cmp:).', { pointer: '/component' })
      return api.runNow(principal, instanceId, { data: { drill: component }, reason: reason || 'Draw a part\'s modules' })
    },

    /**
     * "Save to repo now", on a synced slate or on the recipe's card: the export runs at once instead
     * of 10 minutes after the last save. Editors of the project; counted with Run now (30 an hour).
     */
    async saveNow(principal, instanceId, { shareId = null } = {}) {
      const { instance } = await instanceFor(principal, instanceId, 'editor', 'save its slates to the repository')
      await requireOn(instance.orgId)
      if (instance.state !== 'active') refuse(409, 'recipe_not_on', 'Turn this recipe on first.')
      // a recipe that syncs to GitHub (not a keeper itself): its keepers' runs
      if (instance.recipeId !== DIAGRAMS_AS_CODE && (instance.repoSync?.on || (await repoSync.keepersOf(instance._id)).length)) {
        const lastHour = await runs.countDocuments({ instanceId: instance._id, 'trigger.kind': { $in: ['manual', 'inbound'] }, created: { $gt: new Date(clock() - 3600e3) } })
        if (lastHour >= RECIPE_LIMITS.manualPerHourPerInstance) refuse(429, 'rate_limited', `A recipe runs on request at most ${RECIPE_LIMITS.manualPerHourPerInstance} times an hour.`)
        const run = await repoSync.saveNowFor(instance, principal.userId, shareId)
        return { runId: run._id, state: run.state }
      }
      if (!(instance.watchSlates || []).length) refuse(400, 'not_synced', 'This recipe keeps no slates in a repository.')
      if (shareId !== null && !(instance.watchSlates || []).includes(shareId)) refuse(404, 'not_synced', 'This slate is not synced by that recipe.')
      const lastHour = await runs.countDocuments({ instanceId: instance._id, 'trigger.kind': { $in: ['manual', 'inbound'] }, created: { $gt: new Date(clock() - 3600e3) } })
      if (lastHour >= RECIPE_LIMITS.manualPerHourPerInstance) refuse(429, 'rate_limited', `A recipe runs on request at most ${RECIPE_LIMITS.manualPerHourPerInstance} times an hour.`)
      const shareIds = shareId ? [shareId] : [...instance.watchSlates]
      // the saves waiting on these slates are part of this export
      await queue.clearSaves(instance._id, shareIds)
      const run = await queue.enqueue(instance, { kind: 'manual', by: principal.userId, reason: 'Save to repo now', shareIds })
      return { runId: run._id, state: run.state }
    },

    /** The synced recipes on a slate, for its "Synced with acme/api docs/…/x.mmd @ abc1234" line. */
    async syncedOn(principal, shareId) {
      const slate = await slateIdFor(principal, shareId)
      if (!slate?.canRead) refuse(404, 'not_found', 'That slate is not there, or it is not shared with you.')
      const rows = await instances.find({ watchSlates: shareId, state: { $nin: ['deleted'] } }, { limit: 10 }).toArray()
      const out = []
      for (const instance of rows) {
        const role = await roleIn(principal, instance.projectId)
        if (!role) continue
        const files = Object.entries(instance.cursor?.files || {}).filter(([, e]) => e?.shareId === shareId)
        const map = [...(instance.config?.maps || []), ...(instance.config?.followed || [])].find((m) => m.shareId === shareId)
        const [path, entry] = files[0] || [map?.file || null, null]
        out.push({
          instanceId: instance._id, name: instance.name, state: instance.state, repo: instance.config?.repo || null, path,
          commit: entry?.commit || null, pending: Boolean(entry?.proposed?.length), ...(entry?.bare && { bare: true }), canSave: rank(role) >= rank('editor') && instance.state === 'active',
          savesDueAt: (instance.slateSaves || []).find((s) => s.shareId === shareId)?.until ? new Date(instance.slateSaves.find((s) => s.shareId === shareId).until).toISOString() : null,
          pullRequest: shownPullRequest(instance.pullRequest),
        })
      }
      return { synced: out }
    },

    async pause(principal, instanceId) {
      const { instance, role } = await instanceFor(principal, instanceId)
      ownerOrManager(principal, instance, role, 'pause it')
      if (instance.state === 'paused') return { recipe: await publicInstance(instance, principal.userId) }
      const set = { state: 'paused', pausedBy: principal.userId, pausedReason: 'person', nextDueAt: null, debounceUntil: null, pendingTrigger: null, heldTrigger: null, heldEvents: 0, heldSince: null, slateSaves: [], savesDueAt: null }
      await instances.updateOne({ _id: instance._id }, { $set: { ...set, updated: new Date(clock()) }, $inc: { rev: 1 } })
      await runs.updateMany({ instanceId: instance._id, state: 'queued' }, { $set: { state: 'cancelled', finishedAt: new Date(clock()), cancelledBy: principal.userId } })
      await record('recipe.paused', instance, { reason: 'person' })
      await outbound.emit({ type: 'recipe.paused', instance, data: { reason: 'person', by: principal.userId } }).catch(() => {})
      // Living architecture paused: its Diagrams as code pause with it
      if (instance.recipeId === ARCHITECTURE) await refreshCompanions(instance._id)
      return { recipe: await publicInstance({ ...instance, ...set }, principal.userId) }
    },

    async resume(principal, instanceId) {
      const { instance, role } = await instanceFor(principal, instanceId)
      ownerOrManager(principal, instance, role, 'resume it')
      await requireOn(instance.orgId)
      if (instance.state === 'blocked_access') refuse(409, 'blocked_access', 'The person it runs for lost access. A manager can take it over.')
      if (instance.state === 'active') return { recipe: await publicInstance(instance, principal.userId) }
      if (instance.state === 'draft') refuse(409, 'not_on', 'Turn this recipe on first.')
      const nextDueAt = nextDueFor(instance.triggers, clock())
      // what it kept while paused for credits runs once, now (queue.mjs heldToPending)
      const set = { state: 'active', pausedBy: null, pausedReason: null, failures: 0, nextDueAt, ...heldToPending(instance, clock()) }
      await instances.updateOne({ _id: instance._id }, { $set: { ...set, updated: new Date(clock()) }, $inc: { rev: 1 } })
      await record('recipe.resumed', instance)
      await outbound.emit({ type: 'recipe.resumed', instance, data: { by: principal.userId } }).catch(() => {})
      // ... and resume with it
      if (instance.recipeId === ARCHITECTURE) await refreshCompanions(instance._id)
      return { recipe: await publicInstance({ ...instance, ...set }, principal.userId) }
    },

    async remove(principal, instanceId) {
      const { instance, role } = await instanceFor(principal, instanceId)
      ownerOrManager(principal, instance, role, 'delete it')
      await purge(instance._id)
      await record('recipe.deleted', instance)
      // a Diagrams as code Living architecture kept, deleted by a person: not made again for that
      // repository until the switch is turned off and on
      if (instance.companionOf && instance.config?.repo) await instances.updateOne({ _id: instance.companionOf }, { $addToSet: { companionSkip: instance.config.repo } })
      // the keepers it synced through let it go (its files stay in the repository)
      for (const keeper of await repoSync.keepersOf(instance._id)) if (!keeper.companionOf) await repoSync.detach(keeper, instance._id)
      // its Diagrams as code go with it (their pull request stays on GitHub, for a person to merge or close)
      for (const companion of await instances.find({ companionOf: instance._id }).toArray()) {
        await releaseCompanion(companion)
      }
      return { deleted: true }
    },

    async runsOf(principal, instanceId, { limit = 20, before = null } = {}) {
      const { instance } = await instanceFor(principal, instanceId)
      const rows = await runs.find({ instanceId: instance._id, mode: 'run', ...(before && { created: { $lt: new Date(before) } }) }, { sort: { created: -1 }, limit: Math.min(50, Math.max(1, limit)) }).toArray()
      const sight = sightOf(principal.userId)
      return { runs: await Promise.all(rows.map(async (row) => publicRun(row, { told: await toldTo(sight, instance, row) }))), next: rows.length === limit ? new Date(rows.at(-1).created).toISOString() : null }
    },

    /** Whether this person is told what a run of this recipe said. */
    async tellsRun(userId, instanceId, runId) {
      const [instance, run] = await Promise.all([instances.findOne({ _id: instanceId }), runs.findOne({ _id: runId }, { projection: { slates: 1 } })])
      return Boolean(instance) && toldTo(sightOf(userId), instance, run || {})
    },

    /**
     * Whether the last run left a board of this recipe without its data, and the next run mends it: 'new' (the board refused the
     * recipe's columns: it gets another) or 'again' (a full board none of whose cards the recipe knew: it goes on), else null.
     * Read off the run's own log, so it is said of a run from before 2.101.1 too; a run that went well says nothing.
     */
    async boardCall(userId, instanceId, runId) {
      const [instance, run] = await Promise.all([instances.findOne({ _id: instanceId }), runs.findOne({ _id: runId }, { projection: { slates: 1, log: 1 } })])
      const said = new Set((run?.log || []).map((line) => line?.code))
      if (!instance || !(said.has('board_refused') || said.has('board_full')) || !(await toldTo(sightOf(userId), instance, run))) return null
      const rows = await notes.find({ instanceId, slateId: { $in: Object.values(instance.slateMap || {}) }, kind: { $in: ['board', 'card', 'lane'] } }, { projection: { slateId: 1, kind: 1, key: 1, boardKey: 1, hash: 1, cardsKept: 1 } }).toArray()
      const holds = (board, kinds) => rows.some((row) => kinds.includes(row.kind) && row.slateId === board.slateId && row.boardKey === board.key)
      // (cardsKept: a run has gone over that board since 2.101.1, so it is as well as another run can make it)
      const boards = rows.filter((row) => row.kind === 'board')
      const waiting = boards.filter((board) => !board.cardsKept && !holds(board, ['card']))
      if (said.has('board_refused') && !boards.some((board) => board.cardsKept) && waiting.some((board) => board.hash && boardThatHolds(board.hash) !== board.hash && !holds(board, ['lane']))) return 'new'
      return said.has('board_full') && waiting.length ? 'again' : null
    },

    /** Runs of a recipe as its live list gives them to this person now (meteor.js runsFor): stored rows, their words only if told. */
    async shownRuns(userId, instanceId, rows) {
      const instance = await instances.findOne({ _id: instanceId })
      const sight = sightOf(userId)
      return Promise.all(rows.map(async (row) => {
        const { slates, ...run } = instance && (await toldTo(sight, instance, row)) ? row : untoldRun(row)
        return run
      }))
    },

    /** What Undo this run would take back for this person and what stays, before they press. state hidden: no button for them. */
    async undoPlan(principal, runId) {
      const run = await runToUndo(principal, runId).catch((error) => { if (error?.code === 'forbidden' || error?.code === 'account_required') return null; throw error })
      if (!run) return { state: 'hidden', words: '', slates: [], stays: [] }
      const { state, code, words: said = '', slates, stays, until } = await runUndo.look(principal, run)
      // who took it back, as this reader may be told (the names a recipe's page shows)
      let words = said
      if (code === 'already_undone' && run.undoneBy) {
        const { instance } = await instanceFor(principal, run.instanceId)
        const name = run.undoneBy === principal.userId ? 'you' : await (await namesFor(instance.projectId, principal.userId))(run.undoneBy)
        if (run.undoneByAgent || name) words = UNDO_WORDS.undoneBy(run.undoneByAgent, run.undoneByAgent ? name : name === 'you' ? 'You' : name)
      }
      return { state, words, slates, stays, ...(until && { until }) }
    },

    /** The project a recipe is in, by its id or that of its webhook, permission or waiting change; null for who may not open it. */
    async placeOf(principal, { instanceId, hookId, grantId, cardId }) {
      const byId = async (rows, id) => (typeof id === 'string' ? rows.findOne({ _id: id }) : null)
      const hook = await byId(hooks, hookId)
      const named = instanceId || hook?.scope.instanceId || (await byId(grants, grantId))?.instanceId || (await byId(cards, cardId))?.instanceId
      const projectId = (await byId(instances, named))?.projectId || hook?.scope.projectId
      return projectId && (await roleIn(principal, projectId)) ? { projectId } : null
    },

    // mayChange(find): asked with all it changes (the recipe's project, every slate the run saved) before anything goes back
    async undoRun(principal, runId, { mayChange = async () => {} } = {}) {
      const run = await runToUndo(principal, runId)
      await mayChange(async () => {
        const { instance } = await instanceFor(principal, run.instanceId)
        const slates = (await runUndo.look(principal, run)).state === 'hidden' ? [] : (run.changes || []).map((row) => row.slateId)
        return [{ projectId: instance.projectId }, ...[...new Set(slates.filter(Boolean))].map((slateId) => ({ slateId }))]
      })
      return runUndo.undo(principal, run)
    },

    /** What an agent's person agrees to before it undoes a run (the exec gate's confirmation). */
    async peekUndoRun(principal, runId) {
      return runUndo.peek(principal, await runToUndo(principal, runId))
    },

    /** The notes recipes keep on a slate: for its agent panel ("Maintained by …") and its note pane. */
    async notesOn(principal, shareId) {
      const slate = await slateIdFor(principal, shareId)
      if (!slate?.canRead) refuse(404, 'not_found', 'That slate is not there, or it is not shared with you.')
      const nameOf = await slate.names?.()
      const rows = await notes.find({ slateId: slate.slateId, owner: 'recipe', gone: false }, { limit: 5000 }).toArray()
      const byInstance = new Map()
      for (const row of rows) {
        // notes only: the lines between them are kept too, but "12 notes" for 7 notes and 5 lines misleads
        if (row.pending || row.kind === 'connector') continue
        if (!byInstance.has(row.instanceId)) byInstance.set(row.instanceId, [])
        byInstance.get(row.instanceId).push(row.noteId)
      }
      const out = []
      for (const [instanceId, noteIds] of byInstance) {
        const instance = await instances.findOne({ _id: instanceId })
        if (!instance) continue
        const manifest = manifestFor(instance)
        const agentName = manifest?.agentName || instance.recipeId
        const ownerName = await (nameOf || firstName)(instance.ownerId).catch(() => null)
        // what the slate's panel says of it: where it reads from (a repository's name, never its settings),
        // what starts it, its last run, and whether this person can open its project's Recipes tab
        const config = instance.config || {}
        const repos = Array.isArray(config.repos) ? config.repos : config.repo ? [config.repo] : []
        const trigger = (instance.triggers || manifest?.triggers || []).find((t) => t && t.kind !== 'manual' && (t.default !== false)) || null
        const canOpen = rank(await roleIn(principal, instance.projectId).catch(() => null)) >= rank('viewer')
        // Sync to GitHub shows under the recipe it belongs to (maintainedRows): its parent's id and agent name
        const parent = isKeeper(instance) ? await parentOf(instance) : null
        out.push({
          instanceId, name: instance.name, agentName, ownerName, runsFor: runsFor(agentName, ownerName), colorIndex: instance.colorIndex ?? 0, noteIds,
          ...(parent && parent),
          recipeId: instance.recipeId, integration: manifest?.integration ?? null, state: instance.state,
          source: repos.length ? { repo: String(repos[0]), more: repos.length - 1 } : null,
          trigger: trigger ? { kind: trigger.kind, ...(trigger.event && { event: trigger.event }), ...(trigger.cron && { cron: trigger.cron }) } : null,
          lastRunAt: instance.lastRun?.at ? new Date(instance.lastRun.at).toISOString() : null,
          pullRequest: shownPullRequest(instance.pullRequest || instance.syncPullRequest),
          ...(canOpen && { projectId: instance.projectId }),
        })
      }
      return { recipes: out, askAuto: await askAutoOn(principal, slate.slateId) }
    },

    /** Stop updating (recipes.makeMine): a note a recipe keeps becomes the person's (the recipe never changes it again). */
    async makeMine(principal, shareId, noteId) {
      const slate = await slateIdFor(principal, shareId)
      if (!slate?.canEdit) refuse(403, 'forbidden', 'Only people who can edit this slate can take a note over.')
      const rows = await notes.find({ slateId: slate.slateId, noteId, owner: 'recipe' }).toArray()
      if (!rows.length) refuse(404, 'not_found', 'No recipe keeps that note.')
      for (const row of rows) await notes.updateOne({ _id: row._id }, { $set: makeMine(row, new Date(clock())) })
      return { noteId, owner: 'person' }
    },

    /** Keep updating (the Undo of Stop updating): a note taken on purpose, and not changed since, goes back to its recipe. */
    async keepUpdating(principal, shareId, noteId) {
      const slate = await slateIdFor(principal, shareId)
      if (!slate?.canEdit) refuse(403, 'forbidden', 'Only people who can edit this slate can hand a note back to its recipe.')
      const rows = await notes.find({ slateId: slate.slateId, noteId, owner: 'person', gone: { $ne: true } }).toArray()
      if (!rows.length) refuse(404, 'not_found', 'No recipe stopped updating that note.')
      const back = rows.filter(canGiveBack)
      if (!back.length) refuse(409, 'changed_by_person', 'Someone changed that note since, so it stays theirs. The recipe leaves it alone.')
      for (const row of back) await notes.updateOne({ _id: row._id }, { $set: giveBack(row, new Date(clock())) })
      return { noteId, owner: 'recipe' }
    },

    // ---------- webhooks ----------
    async hooksList(principal, { instanceId, projectId }) {
      const scope = await hookScope(principal, { instanceId, projectId }, false)
      const rows = await hooks.find(scope.instanceId ? { 'scope.instanceId': scope.instanceId } : { 'scope.projectId': scope.projectId }).toArray()
      // A hook's address may carry its receiver's own secret (a path token): only the person who
      // added it and the project's managers see it whole; everyone else sees its host.
      const managing = rank(await roleIn(principal, scope.projectId)) >= rank('manager')
      return { hooks: rows.map((row) => publicHook(row, { full: managing || row.ownerId === principal.userId })) }
    },

    async hooksAdd(principal, { instanceId, projectId, direction, url, events, point, failMode = 'open' }) {
      // An automation service's sign-in (Zapier, Make: server/oauth/integrations.mjs) subscribes to one
      // recipe's events and nothing more: never an inbound or intercept hook, never a whole project.
      const viaApp = appOf(principal)
      if (viaApp && (direction !== 'outbound' || !instanceId)) refuse(403, 'not_for_this_app', 'An app that signs in to Slatebox may add only an outbound webhook on one recipe.')
      const scope = await hookScope(principal, { instanceId, projectId }, true)
      if (!['outbound', 'inbound', 'intercept'].includes(direction)) refuse(400, 'bad_hook', 'A hook is outbound, inbound or intercept.')
      if (direction === 'inbound' && !scope.instanceId) refuse(400, 'bad_hook', 'An inbound hook runs one recipe: add it on the recipe.')
      const manifest = scope.instance ? manifestFor(scope.instance) : null
      if (direction === 'inbound' && !manifest?.inputSchema) refuse(400, 'bad_hook', 'This recipe takes no data, so it has no inbound hook.')
      if (direction !== 'inbound') {
        if (typeof url !== 'string' || url.length > HOOK_LIMITS.urlChars) refuse(400, 'bad_url', 'A hook needs an https address.')
        try {
          checkHookUrl(url)
        } catch (error) {
          refuse(400, 'bad_url', error?.message || 'Slatebox sends hooks only to public https addresses.')
        }
      }
      let names = null
      if (direction === 'outbound') {
        const allowed = eventsFor(manifest)
        names = Array.isArray(events) && events.length ? [...new Set(events)] : ['*']
        const unknown = names.find((name) => name !== '*' && !allowed.includes(name) && !(scope.projectId && !scope.instanceId))
        if (unknown) refuse(400, 'bad_events', `This recipe does not send ${unknown}.`)
      }
      if (direction === 'intercept') {
        const points = [...(manifest?.intercepts || []), 'writeback.proposed']
        if (!points.includes(point)) refuse(400, 'bad_point', `This recipe stops for hooks at ${points.join(', ')}.`)
        if (!['open', 'closed'].includes(failMode)) refuse(400, 'bad_hook', 'failMode is open or closed.')
      }
      const filter = scope.instanceId ? { 'scope.instanceId': scope.instanceId } : { 'scope.projectId': scope.projectId }
      if ((await hooks.countDocuments(filter)) >= HOOK_LIMITS.perScope) refuse(409, 'too_many', `At most ${HOOK_LIMITS.perScope} hooks here.`)
      const _id = `rh_${newId()}`
      const plain = newSecret()
      const now = new Date(clock())
      const doc = {
        _id, ownerId: principal.userId, scope: scope.instanceId ? { instanceId: scope.instanceId } : { projectId: scope.projectId },
        direction, url: direction === 'inbound' ? null : url, events: names, point: direction === 'intercept' ? point : null,
        secrets: [{ id: newId(), sealed: sealer.seal(_id, plain), created: now, retiresAt: null }],
        failMode: direction === 'intercept' ? failMode : 'open', state: 'active', failures: 0, lastDelivery: null, created: now,
        ...(viaApp && { app: viaApp }),
      }
      await hooks.insertOne(doc)
      await audit({ action: 'recipe.hook_added', instance: scope.instance, project: scope.projectId, details: { hookId: _id, kind: direction } })
      return { hook: publicHook(doc), secret: plain, ...(direction === 'inbound' && { url: `/hooks/recipes/${_id}` }) }
    },

    async hooksRemove(principal, hookId) {
      const hook = await ownHook(principal, hookId)
      // An automation service removes only the hooks it added (turning a Zap off), never one a person set up.
      const viaApp = appOf(principal)
      if (viaApp && hook.app !== viaApp) refuse(404, 'not_found', 'That webhook is not there any more.')
      await hooks.deleteOne({ _id: hook._id })
      await deliveries.deleteMany({ hookId: hook._id, state: 'pending' })
      await audit({ action: 'recipe.hook_removed', instance: hook.instance, project: hook.scope.projectId, details: { hookId: hook._id } })
      return { removed: true }
    },

    async hooksRotate(principal, hookId) {
      const hook = await ownHook(principal, hookId)
      const now = clock()
      const plain = newSecret()
      const secrets = [{ id: newId(), sealed: sealer.seal(hook._id, plain), created: new Date(now), retiresAt: null }, ...hook.secrets.filter((s) => !s.retiresAt || new Date(s.retiresAt).getTime() > now).map((s) => ({ ...s, retiresAt: s.retiresAt || new Date(now + ROTATION_OVERLAP_MS) }))]
      await hooks.updateOne({ _id: hook._id }, { $set: { secrets, state: hook.state === 'disabled' ? 'active' : hook.state, failures: 0 } })
      await audit({ action: 'recipe.hook_secret_rotated', instance: hook.instance, project: hook.scope.projectId, details: { hookId: hook._id } })
      return { secret: plain, oldSecretRetiresAt: new Date(now + ROTATION_OVERLAP_MS).toISOString() }
    },

    async hooksTest(principal, hookId) {
      const hook = await ownHook(principal, hookId)
      if (hook.direction !== 'outbound') refuse(400, 'bad_hook', 'Only an outbound hook sends test pings.')
      const instance = hook.instance || { _id: null, projectId: hook.scope.projectId, recipeId: null, name: '' }
      const [delivery] = await outbound.emit({ type: 'ping', hookId: hook._id, instance: { ...instance, _id: hook.scope.instanceId || 'project' }, data: { hookId: hook._id } }).catch(() => [])
      if (!delivery) refuse(409, 'not_sent', 'This hook is turned off. Rotate its secret to turn it on again.')
      const result = await outbound.deliver(delivery)
      return { delivered: result.ok, status: result.status }
    },

    async deliveriesOf(principal, hookId, { limit = 50 } = {}) {
      const hook = await ownHook(principal, hookId, false)
      const rows = await deliveries.find({ hookId: hook._id }, { sort: { created: -1 }, limit: Math.min(100, limit) }).toArray()
      return { deliveries: rows.map((d) => ({ deliveryId: d._id, event: d.event, attempt: d.attempt, state: d.state, responseCode: d.responseCode, durationMs: d.durationMs, at: new Date(d.queuedAt || d.created).toISOString() })) }
    },

    // ---------- permissions outside Slatebox ----------
    async grant(principal, instanceId, { kind, scope, expiresAt = null }) {
      needOutside(principal, 'let a recipe change things outside it')
      const { instance } = await instanceFor(principal, instanceId)
      // An agent's grant obeys every switch, as a run does: recipes off here or for the team (a team admin's
      // policy) wins over what the person's agent may do. (A person may still set one up while they are off.)
      if (principal.kind !== 'person') {
        ownerOnly(principal, instance, 'let it change things outside Slatebox')
        await requireOn(instance.orgId)
      }
      // a recipe built from words opens pull requests only from its own branch
      if (instance.spec && kind === 'github.pull_request' && scope?.branchPrefix !== specBranch(instance.spec, instance._id)) refuse(400, 'bad_scope', `This recipe opens pull requests only from ${specBranch(instance.spec, instance._id)}.`)
      const doc = await permissions.grant(principal.userId, instance, kind, scope, expiresAt)
      return { grantId: doc._id, kind: doc.kind, describe: doc.describe }
    },

    async revoke(principal, grantId) {
      // Taking a permission back only narrows: the person, or any agent acting for them (recipes:write).
      if (principal.kind !== 'person' && !actsForPerson(principal)) refuse(403, 'session_required', 'Only you, signed in to Slatebox, can change a recipe\'s permissions.')
      return permissions.revoke(principal.userId, grantId)
    },

    async decideWrite(principal, cardId, decision) {
      needOutside(principal, decision === 'approve' ? 'approve a change outside it' : 'answer a change outside it')
      if (decision === 'approve') {
        // An approval makes the change now, so it obeys what a run obeys: every switch, the
        // recipe still on (or paused by a person), and its owner still an editor of the project.
        const card = typeof cardId === 'string' ? await cards.findOne({ _id: cardId }) : null
        const instance = card ? await instances.findOne({ _id: card.instanceId }) : null
        if (instance && instance.ownerId === principal.userId) {
          await requireOn(instance.orgId)
          if ((await switches.ownerPaused(instance.ownerId)) || (await projects.isRecipesPaused(instance.projectId)))
            refuse(409, 'recipes_paused', 'Recipes are paused here. Resume them to approve this change.')
          if (['blocked_access', 'needs_sign_in'].includes(instance.state))
            refuse(409, 'recipe_stopped', 'This recipe is stopped. Fix what stopped it, then approve the change.')
          if (rank(await roleIn(principal, instance.projectId)) < rank('editor'))
            refuse(403, 'forbidden', 'You no longer edit this project, so its recipe cannot change things outside Slatebox for you.')
          if (!(await toldTo(sightOf(principal.userId), instance, card))) refuse(403, 'forbidden', WAITS_FOR_SOMEBODY)
        }
      }
      return permissions.decide(principal.userId, cardId, decision)
    },

    // ---------- people and switches ----------
    async transfer(principal, instanceId) {
      const { instance, role } = await instanceFor(principal, instanceId)
      if (rank(role) < rank('manager')) refuse(403, 'forbidden', 'Only a manager of this project can take a recipe over.')
      if (instance.ownerId === principal.userId) refuse(409, 'already_yours', 'This recipe already runs for you.')
      // on GitHub it goes on as them, so they pick its repositories as if it were new
      const github = instance.match?.github
      const taken = github ? await resolveMatch(recipeFor(instance)?.manifest, { github: { ...github, installationId: null } }, principal.userId) : null
      const now = new Date(clock())
      await grants.updateMany({ instanceId: instance._id, revokedAt: null }, { $set: { revokedAt: now, revokedBy: principal.userId, reason: 'transferred' } })
      const state = instance.state === 'draft' ? 'draft' : 'paused'
      await instances.updateOne({ _id: instance._id }, { $unset: { publicYes: '' }, $set: { ...(taken && { 'match.github': taken.github }), ownerId: principal.userId, state, pausedReason: state === 'paused' ? 'person' : null, pausedBy: principal.userId, applyMode: 'suggest', nextDueAt: null, updated: now }, $inc: { rev: 1 } })
      await record('recipe.transferred', instance)
      // Living architecture's Diagrams as code ran for the person before, with their permission: they
      // go now (their pull request stays on GitHub). They are made again for the new owner, without a
      // permission, once Living architecture is resumed.
      if (instance.recipeId === ARCHITECTURE) await refreshCompanions(instance._id)
      await notify(instance.ownerId, { code: 'recipe_transferred', instanceId: instance._id, text: `${instance.name} now runs for someone else in the project.` }).catch(() => {})
      return { recipe: await publicInstance({ ...instance, ownerId: principal.userId, state }, principal.userId) }
    },

    async setInstallEnabled(principal, enabled) {
      if (principal.kind !== 'person' || !(await isServerAdmin(principal.userId))) refuse(403, 'forbidden', 'Only an administrator of this server can turn recipes on or off.')
      await switches.setInstallEnabled(Boolean(enabled), principal.userId)
      await audit({ action: 'recipe.install_enabled', server: true, details: { outcome: enabled ? 'on' : 'off' } })
      const counts = { active: await instances.countDocuments({ state: 'active' }), all: await instances.countDocuments({}) }
      return { enabled: Boolean(enabled), counts }
    },

    async adminStatus(principal) {
      if (!(await isServerAdmin(principal.userId))) refuse(403, 'forbidden', 'Only an administrator of this server can see this.')
      return { enabled: Boolean(await switches.installEnabled()), serverOff: Boolean(await switches.serverOff()), counts: { active: await instances.countDocuments({ state: 'active' }), all: await instances.countDocuments({}), running: await runs.countDocuments({ state: 'running' }) }, limits: { ...RECIPE_LIMITS } }
    },

    // ---------- the wider switches (B.10): project, owner, team, server ----------
    /** "Pause recipes in this project" (manager or above): no recipe there runs until it is resumed. */
    async pauseProject(principal, projectId, paused) {
      await needRole(principal, projectId, 'manager', 'pause its recipes')
      await projects.setRecipesPaused(principal.userId, projectId, Boolean(paused))
      const rows = await instances.find({ projectId }, { limit: 200 }).toArray()
      for (const instance of rows) await outbound.emit({ type: paused ? 'recipe.paused' : 'recipe.resumed', instance, data: paused ? { reason: 'project', by: principal.userId } : {} }).catch(() => {})
      return { projectId, paused: Boolean(paused) }
    },

    /** Whether the caller paused every recipe that runs for them (the profile switch). */
    async mine(principal) {
      return { paused: Boolean(await switches.ownerPaused(principal.userId)), count: await instances.countDocuments({ ownerId: principal.userId }) }
    },

    /** "Pause all my recipes": none that runs for the caller runs until they turn it back. */
    async pauseMine(principal, paused) {
      // the person, or their own agent (a token of theirs): never a guest, never someone else's recipes
      if (!['person', 'agent'].includes(principal.kind) || !principal.userId) refuse(403, 'forbidden', 'Only you can pause all your recipes.')
      await switches.setOwnerPaused(principal.userId, Boolean(paused))
      const rows = await instances.find({ ownerId: principal.userId }, { limit: 200 }).toArray()
      for (const instance of rows) {
        await record(paused ? 'recipe.paused' : 'recipe.resumed', instance, paused ? { reason: 'owner' } : {})
        await outbound.emit({ type: paused ? 'recipe.paused' : 'recipe.resumed', instance, data: paused ? { reason: 'owner', by: principal.userId } : {} }).catch(() => {})
      }
      return { paused: Boolean(paused) }
    },

    /** Whether a team allows recipes (Team settings). Any member may read it. */
    async teamGet(principal, orgId) {
      if (!(await switches.isMember(principal.userId, orgId))) refuse(404, 'not_found', 'That team is not yours.')
      return { orgId, allowed: !(await switches.orgRecipesOff(orgId)) }
    },

    /** "Allow recipes for this team" (team admins): off, no recipe in the team's projects runs. */
    async teamSet(principal, orgId, allowed) {
      if (principal.kind !== 'person' || !(await switches.isMember(principal.userId, orgId)) || !(await switches.isTeamAdmin(principal.userId, orgId))) refuse(403, 'forbidden', 'Only an admin of this team can change this.')
      await switches.setOrgRecipesOff(orgId, !allowed)
      await audit({ action: allowed ? 'recipe.resumed' : 'recipe.paused', project: `team:${orgId}`, orgId, details: { reason: 'team', outcome: allowed ? 'allowed' : 'off' } })
      return { orgId, allowed: Boolean(allowed) }
    },

    /** Every active recipe on this server paused at once (Admin › Recipes). */
    async adminPauseAll(principal) {
      if (principal.kind !== 'person' || !(await isServerAdmin(principal.userId))) refuse(403, 'forbidden', 'Only an administrator of this server can pause every recipe.')
      const rows = await instances.find({ state: 'active' }, { limit: 5000 }).toArray()
      for (const instance of rows) await runner.stopInstance(instance, 'paused', 'admin')
      return { paused: rows.length }
    },

    /** The choices a config picker offers the caller: GitHub repositories the App sees, Slack channels. */
    async pickerOptions(principal, recipeId, picker, projectId = null) {
      const manifest = manifestFor({ recipeId })
      if (!manifest) refuse(404, 'unknown_recipe', 'There is no such recipe.')
      if (picker === 'slates') {
        // A sync map's choices: the slates of the project the recipe goes in, for an editor of it.
        if (typeof projectId !== 'string') refuse(400, 'invalid_request', 'Name the project.')
        await needRole(principal, projectId, 'editor', 'add recipes')
        const listed = await projects.listSlates(projectId, { folders: true, userId: principal.userId })
        return { options: listed.slice(0, 500).map((s) => ({ value: s.shareId, label: s.name || 'Untitled slate' })) }
      }
      const options = (deps.pickerOptions ? await deps.pickerOptions(principal.userId, manifest, picker) : []) || []
      // The names in a cloud somebody connected (projects, subscriptions, clusters), and the link of their AWS role: theirs, and their agent's
      // once its token may reach outside Slatebox for them.
      if (picker === 'infra-providers' && options.some((o) => o.places || o.link || o.clusters?.length)) needOutside(principal, 'see what is in a connected cloud')
      return { options: options.slice(0, 500) }
    },

    /**
     * A cloud's read-only key for Living architecture: infrastructure (Hetzner, Linode, Scaleway; AWS's role
     * in two steps), pasted once by the person signed in: checked with one read, sealed in the vault, never
     * shown again.
     */
    async cloudsConnect(principal, { provider, ...given }) {
      if (principal?.kind !== 'person' || !principal.userId) refuse(403, 'session_required', 'Only you, signed in to Slatebox, can connect a cloud.')
      if (!deps.clouds) refuse(409, 'recipes_off', RECIPES_OFF)
      // a browser's autofilled sign-in (2026-12-06: the owner's Slatebox password in Hetzner's token box) is
      // refused here, before it is sent to the cloud to be checked
      const problem = await cloudKeyProblem(principal.userId, provider, given)
      if (problem) refuse(400, 'invalid_key', problem)
      const out = await deps.clouds.connectKey(principal.userId, provider, given).catch((error) => refuse(error?.status || 400, error?.code || 'invalid_request', error?.message || 'That key was not kept.'))
      // AWS's first step only names the stack to create: connected is audited when it is
      if (out?.connected !== false) await audit({ action: 'recipe.cloud_connected', details: { provider } }).catch?.(() => {})
      return out
    },
    async cloudsDisconnect(principal, { provider }) {
      if (principal?.kind !== 'person' || !principal.userId) refuse(403, 'session_required', 'Only you, signed in to Slatebox, can disconnect a cloud.')
      if (!deps.clouds) refuse(409, 'recipes_off', RECIPES_OFF)
      const out = await deps.clouds.disconnect(principal.userId, provider).catch((error) => refuse(error?.status || 400, error?.code || 'invalid_request', error?.message || 'Not disconnected.'))
      const drawn = await forgetCloud(principal.userId, provider)
      await audit({ action: 'recipe.cloud_disconnected', details: { provider } }).catch?.(() => {})
      return { ...out, ...(drawn && { drawn: true }) }
    },

    /** They connected GitHub (again): their recipes that waited for it, or for a repository of it, go on. */
    async githubConnected(userId, installationId) {
      const rows = await instances.find({ ownerId: userId, state: 'paused', pausedReason: { $in: ['connect_github', 'repo_access'] }, 'match.github.installationId': String(installationId) }).toArray()
      // one that cannot go on keeps none of the others waiting
      const done = await Promise.allSettled(rows.map((row) => api.resume({ kind: 'person', userId }, row._id)))
      // and those whose last run waited with its changes for this make them now
      const on = await instances.find({ ownerId: userId, state: 'active', 'lastRun.outcome': 'partial', 'match.github.installationId': String(installationId) }).toArray()
      for (const row of on) {
        const last = await runs.findOne({ _id: row.lastRun.runId })
        if (last?.writes?.some((w) => w.reason === 'connect_to_write')) await queue.enqueue(row, { kind: 'manual', by: userId, reason: 'resumed' }).catch(() => null)
      }
      return { resumed: done.filter((d) => d.status === 'fulfilled').length }
    },

    /** Called when a person loses access to a project (removed from the team, unshared, account deleted). */
    // userId null: a team lost its grant on projectId, so every recipe there is checked. Each owner's
    // role is read again (a person unshared by name may still edit through their team).
    async ownerLostAccess(userId, projectId = null) {
      if (!userId && !projectId) return { stopped: 0 }
      const rows = await instances.find({ ...(userId && { ownerId: userId }), ...(projectId && { projectId }), state: { $nin: ['blocked_access'] } }).toArray()
      let stopped = 0
      for (const instance of rows) {
        // (asked in the project's own team: having another team open is not losing it)
        const still = await (projects.roleInItsTeam || projects.roleFor)(instance.ownerId, instance.projectId)
        if (still && rank(still) >= rank('editor')) continue
        await runner.stopInstance(instance, 'blocked_access', 'access')
        stopped += 1
      }
      return { stopped }
    },

    /** A drive deleted (projects.onDeleted): its recipes, runs, hooks and notes go; its slates follow the drive's rule. */
    async onProjectDeleted(projectId) {
      const rows = await instances.find({ projectId }).toArray()
      for (const instance of rows) await purge(instance._id)
      await publicGate?.forgetGone(projectId)
      await hooks.deleteMany({ 'scope.projectId': projectId })
      return { deleted: rows.length }
    },
  }
  return api

  /** Why the fields pasted to connect a cloud are refused (pasted-secret.mjs), or null. */
  async function cloudKeyProblem(userId, provider, given = {}) {
    const p = infraProvider(provider)
    if (!p) return null
    const emails = deps.emailsOf ? await Promise.resolve(deps.emailsOf(userId)).catch(() => []) : []
    for (const f of p.fields || []) {
      const value = given?.[f.key]
      if (typeof value !== 'string' || !value.trim()) continue
      const format = SECRET_FORMATS[`${p.id}.${f.key}`] ? `${p.id}.${f.key}` : null
      const problem = pastedSecretProblem(value, { label: f.label, emails, format })
      if (problem) return problem
    }
    // last, before the cloud is asked: the person's own password, all fields in one try
    return ownSignInProblem(userId, (p.fields || []).map((f) => ({ value: given?.[f.key], label: f.label })))
  }

  /** What a new draft still needs before it turns on: its slots to pick, the integrations to connect (with where Connect goes). */
  async function setupNeeds(principal, instance, entry) {
    const schema = entry.manifest.configSchema
    const slots = Object.entries(schema.properties || {}).filter(([key]) => (schema.required || []).includes(key) && !(Array.isArray(instance.config?.[key]) ? instance.config[key].length : instance.config?.[key] !== undefined)).map(([key, p]) => ({ slot: key, label: p.title || key, picker: p['x-slatebox-picker'] || null }))
    const vendors = instance.spec ? specIntegrations(instance.spec) : [entry.manifest.integration, ...Object.keys(entry.manifest.needs || {})].filter(Boolean)
    const missing = []
    for (const integration of [...new Set(vendors)]) {
      if (await connected(principal.userId, integration)) continue
      const url = await Promise.resolve(connectUrl(principal.userId, integration)).catch(() => null)
      missing.push({ integration, ...(url && { connectUrl: url }) })
    }
    return { slots, missing }
  }

  // Turns a recipe on (activate, and the wizard's turnOnInstalled with how it applies: written in the
  // same update that turns it on).
  async function activateWith(principal, instanceId, how = {}) {
    const { instance } = await instanceFor(principal, instanceId)
    ownerOnly(principal, instance, 'turn it on')
    // A recipe built from words that posts outside Slatebox, or was taken from the library (someone else's words): the
    // person, or their agent with recipes:grant (owner decision 2026-11-30). One whose parts all stay inside Slatebox
    // (it reads and keeps slates, posts nothing) any agent of its person turns on with recipes:write, as the person would.
    // Either way each post outside still waits for approval unless the recipe holds a permission for it.
    if (instance.recipeId === 'custom' && ((instance.spec?.write || []).length || instance.libraryItemId))
      needOutside(principal, 'turn on a recipe built from words that posts outside Slatebox or came from the library')
    await requireOn(instance.orgId)
    if (!['draft', 'paused', 'needs_sign_in', 'blocked_limit', 'failed'].includes(instance.state)) refuse(409, 'already_on', 'This recipe is already on.')
    const entry = recipeFor(instance)
    if (!entry) refuse(409, 'unknown_recipe', 'This server no longer carries this recipe.')
    const invalid = validate(entry.manifest.configSchema, liveConfig(entry.manifest, instance.config || {}))
    if (invalid) refuse(400, 'bad_config', `Pick what it needs first: ${invalid.message}`, { pointer: pointerOf(invalid.path) })
    // Its vendor match is filled in once its picks are made (a draft from the library waited for them).
    if (instance.state === 'draft') {
      const match = await resolveMatch(entry.manifest, matchOf(entry, instance.config || {}), instance.ownerId)
      await instances.updateOne({ _id: instance._id }, { $set: { match } })
    }
    const nextDueAt = nextDueFor(instance.triggers, clock())
    await instances.updateOne({ _id: instance._id }, { $set: { ...how, state: 'active', pausedBy: null, pausedReason: null, failures: 0, nextDueAt, updated: new Date(clock()) }, $inc: { rev: 1 } })
    const active = { ...instance, ...how, state: 'active', nextDueAt }
    const run = await queue.enqueue(active, { kind: 'manual', by: principal.userId, reason: instance.lastRun ? 'resumed' : 'first run' })
    await record(instance.state === 'draft' ? 'recipe.enabled' : 'recipe.resumed', instance)
    if (instance.recipeId === ARCHITECTURE && keepsInRepo(instance)) await refreshCompanions(instance._id)
    // Sync to GitHub: its keepers turn on with it
    else if (instance.repoSync?.on) await repoSync.refreshKeepers(instance._id, { run: true })
    if (instance.state !== 'draft') await outbound.emit({ type: 'recipe.resumed', instance: active, data: { by: principal.userId } }).catch(() => {})
    return { recipe: await publicInstance(active, principal.userId), runId: run._id }
  }

  // The wizard's Turn on, with Living architecture keeping its diagrams in the repo: each of its Diagrams
  // as code gets the pull-request permission the switch names, from its person (one already given stays).
  /**
   * Living architecture: code's "Comment on pull requests" (on by default since 2026-12-03): the person it
   * runs for gets the permission the switch names, once they saw it (create, the switch turned on, Turn
   * on), scoped to the repositories it reads (a new list replaces the old: one live grant per kind).
   */
  async function grantPrComments(principal, instance, { repos = null } = {}) {
    if (instance?.recipeId !== ARCHITECTURE || instance.config?.prComments === false || !mayReachOutside(principal) || instance.ownerId !== principal.userId) return
    const list = repos || instance.config?.repos || []
    if (!list.length) return
    const live = await permissions.liveGrants(instance._id).catch(() => [])
    const now = live.find((g) => g.kind === 'github.pr_comment')
    if (now && JSON.stringify([...(now.scope?.repos || [])].sort()) === JSON.stringify([...list].sort())) return
    await permissions.grant(principal.userId, instance, 'github.pr_comment', { repos: [...list] }).catch(() => null)
  }

  async function grantCompanions(principal, archId) {
    if (!mayReachOutside(principal)) return
    for (const companion of await instances.find({ companionOf: archId }).toArray()) {
      if (companion.ownerId !== principal.userId || !companion.config?.repo) continue
      const live = await permissions.liveGrants(companion._id).catch(() => [])
      if (live.some((g) => g.kind === 'github.pull_request')) continue
      await permissions.grant(principal.userId, companion, 'github.pull_request', companionScope(companion.config.repo, companion.config)).catch(() => null)
    }
  }

  /**
   * Living architecture's "Keep the diagrams in the repo too" (companions.mjs): one Diagrams as code
   * per repository it reads, in its project, running for the same person, following its slates by
   * role. Made as a draft when the switch is turned on (and, by a person signed in to Slatebox, given
   * the permission the switch names: pull requests from slatebox/ branches, only in
   * docs/architecture/); its list of slates follows each run (a new module's slate is added, a
   * repository dropped or the switch turned off removes its companion); it turns on once people
   * kept the first diagrams. Never throws: a companion is a courtesy beside its run.
   */
  /**
   * Living architecture: code lets its companion go (sync off, a repository it no longer reads, the
   * recipe deleted): purged, unless other recipes sync through it (Living architecture: infrastructure).
   * Then it stays their keeper: code's own files, permission and link leave it; the files stay in the repository.
   */
  async function releaseCompanion(companion) {
    if (!(companion.sourceIds || []).length) {
      await purge(companion._id)
      syncMapChanged(companion.watchSlates || [])
      await record('recipe.deleted', companion, { outcome: 'companion' })
      return null
    }
    const config = { ...companion.config, followed: [], documents: [] }
    delete config.pages
    delete config.retired
    const watchSlates = watchSlatesFor(recipeFor({ recipeId: DIAGRAMS_AS_CODE })?.manifest, config)
    for (const g of await permissions.liveGrants(companion._id).catch(() => [])) if (!g.grantedFor) await grants.updateOne({ _id: g._id }, { $set: { revokedAt: new Date(clock()), revokedBy: 'repo-sync', replaced: true } })
    const resume = companion.state === 'paused' && companion.pausedReason === 'architecture' ? { state: 'active', pausedReason: null, pausedBy: null, failures: 0 } : {}
    await instances.updateOne({ _id: companion._id }, { $set: { 'config.followed': [], 'config.documents': [], watchSlates, ...resume, updated: new Date(clock()) }, $unset: { companionOf: '', 'config.pages': '', 'config.retired': '' }, $inc: { rev: 1 } })
    syncMapChanged([...(companion.watchSlates || []), ...watchSlates])
    await record('recipe.updated', companion, { outcome: 'companion_released' })
    return { ...companion, config, watchSlates, companionOf: undefined, ...resume }
  }

  async function refreshCompanions(archId, { principal = null, grant = false } = {}) {
    try {
      const arch = await instances.findOne({ _id: archId })
      if (!arch || arch.recipeId !== ARCHITECTURE) return []
      const entry = recipeFor({ recipeId: DIAGRAMS_AS_CODE })
      if (!entry) return []
      const skipped = new Set(keepsInRepo(arch) ? arch.companionSkip || [] : [])
      if (!keepsInRepo(arch) && (arch.companionSkip || []).length) await instances.updateOne({ _id: arch._id }, { $set: { companionSkip: [] } })
      const repos = companionRepos(arch).filter((repo) => !skipped.has(repo))
      const existing = await instances.find({ companionOf: arch._id }).toArray()
      // gone: a repository it no longer reads, the switch off, another owner's (taken over), or a second
      // one for the same repository (two refreshes at once): one per repository, running for its owner
      const keep = new Map()
      for (const c of existing) {
        const fits = repos.includes(c.config?.repo) && c.ownerId === arch.ownerId
        if (fits && (!keep.has(c.config.repo) || c._id === companionId(arch, c.config.repo))) keep.set(c.config.repo, c)
      }
      for (const companion of existing.filter((c) => keep.get(c.config?.repo) !== c)) await releaseCompanion(companion)
      if (!repos.length) return []
      const listed = await projects.listSlates(arch.projectId, { folders: true }).catch(() => [])
      const shareIdOf = new Map(listed.map((sl) => [sl._id, sl.shareId]))
      const out = []
      for (const repo of repos) {
        let companion = keep.get(repo) || null
        if (!companion) {
          // a keeper the person already has on slatebox/architecture there (Living architecture: infrastructure
          // turned on first): code joins it, so both stay one branch and one pull request
          const adopt = (await instances.find({ recipeId: DIAGRAMS_AS_CODE, ownerId: arch.ownerId, projectId: arch.projectId, 'config.repo': repo, 'config.branch': COMPANION_BRANCH }).toArray()).find((k) => !k.companionOf && k.state !== 'deleted' && (k.config?.mode || 'pull_request') === 'pull_request')
          if (adopt) {
            const taken = await instances.updateOne({ _id: adopt._id, rev: adopt.rev ?? 0 }, { $set: { companionOf: arch._id, 'config.folder': COMPANION_FOLDER, 'config.followed': [], updated: new Date(clock()) }, $inc: { rev: 1 } })
            if (taken?.matchedCount !== 0) {
              companion = { ...adopt, companionOf: arch._id, config: { ...adopt.config, folder: COMPANION_FOLDER, followed: [] }, rev: (adopt.rev ?? 0) + 1 }
              await record('recipe.updated', companion, { outcome: 'companion' })
              if (grant && mayReachOutside(principal) && principal.userId === arch.ownerId) await permissions.grant(principal.userId, companion, 'github.pull_request', companionScope(repo, companion.config)).catch(() => null)
            }
          }
        }
        if (!companion) {
          // counted with the person's own recipes
          if ((await instances.countDocuments({ ownerId: arch.ownerId })) >= RECIPE_LIMITS.instancesPerOwner) continue
          const now = new Date(clock())
          // its own branch: slatebox/architecture, unless another Diagrams as code already keeps files there
          const taken = (await instances.find({ recipeId: DIAGRAMS_AS_CODE, 'config.repo': repo }).toArray()).map((c) => c.config?.branch || COMPANION_BRANCH)
          const config = { repo, folder: COMPANION_FOLDER, branch: companionBranch(arch, taken), followed: [] }
          let match = matchFor(entry.manifest, config)
          try {
            match = await resolveMatch(entry.manifest, match, arch.ownerId)
          } catch {
            // the installation is resolved again when it turns on
          }
          companion = {
            _id: companionId(arch, repo), recipeId: DIAGRAMS_AS_CODE, recipeVersion: entry.manifest.version, projectId: arch.projectId, ownerId: arch.ownerId, orgId: arch.orgId ?? null,
            name: `${entry.manifest.label} · ${repo}`.slice(0, 120), config, triggers: [...defaultTriggers(entry.manifest), { kind: 'manual' }],
            match, state: 'draft', pausedBy: null, pausedReason: null, applyMode: 'suggest', firstRunKept: false, companionOf: arch._id,
            nextDueAt: null, debounceUntil: null, pendingTrigger: null, watchSlates: [], slateSaves: [], savesDueAt: null, lock: null, cursor: {}, slateMap: {}, failures: 0, lastRun: null,
            colorIndex: arch.colorIndex ?? 0, created: now, updated: now, rev: 0,
          }
          try {
            await instances.insertOne(companion)
          } catch (error) {
            // made at the same moment by another refresh (its id is fixed per Living architecture, owner and repository)
            if (error?.code !== 11000) throw error
            companion = await instances.findOne({ _id: companion._id })
            if (!companion) continue
            out.push(companion)
            continue
          }
          await record('recipe.created', companion, { outcome: 'companion' })
          // The switch's own words name this permission. Only the person it runs for, signed in to
          // Slatebox, gives it, and only by turning the switch on (an agent turning it on, a resume or a
          // take-over leaves each pull request to wait for approval).
          if (grant && mayReachOutside(principal) && principal.userId === arch.ownerId) {
            await permissions.grant(principal.userId, companion, 'github.pull_request', companionScope(repo, config)).catch(() => null)
          }
        }
        const manual = (companion.config?.maps || []).length
        const spec = (await store.ledger.findOne({ _id: `${arch._id}:spec:${repo}` }))?.data ?? null
        const folder = companion.config?.folder || COMPANION_FOLDER
        const archSlates = byRoleKey(arch.slateMap)
        const followed = followedFor({ repo, slateMap: archSlates, shareIdOf, spec, folder, format: companion.config?.format || 'mmd', room: Math.max(0, MAX_SLATES - manual) })
        // SPEC.md: the architecture in words, linking to its System context slate
        // (each element links to the slate that draws it: the system to its System context, a container
        // to its Components; none without the app's address)
        // (the address carries ref=github-arch, and the repository when it is public, for the growth funnel)
        const slateOf = (roleKey) => {
          const shareId = shareIdOf.get(archSlates[roleKey])
          return shareId && origin() ? architectureSlateUrl(origin(), shareId, { repo, isPublic: repoIsPrivate(arch, repo) === false }) : null
        }
        const slateUrl = (key) => (key === `sys:${repo}` ? slateOf(`arch-context/${repo}`) : slateOf(`arch-components/${key}`))
        const documents = followed.length ? documentsFor({ spec, folder, text: spec ? renderSpecMd(spec, { slateUrl }).slice(0, 60000) : null }) : []
        // a Markdown page per view, which GitHub draws and links (README.md first; github-mermaid-sync/pages.mjs)
        const slateOfShare = (shareId) => (shareId && origin() ? `${origin()}/canvas/${shareId}` : null)
        const hide = pageHide(recipeFor({ recipeId: ARCHITECTURE })?.manifest?.idPrefix)
        const pages = (companion.config?.format || 'mmd') === 'mmd' ? pagesFor({ spec, followed, folder, slateUrl: slateOfShare, documents, hide }).filter((p) => p.text.length <= 20000) : []
        const set = {}
        // the files it kept and no longer keeps (an earlier version's module graphs, a part gone, a page
        // renamed): its next pull request takes them out
        const keeps = new Set(companionFiles({ followed, documents, pages }))
        const was = companionFiles(companion.config)
        const retired = [...new Set([...(companion.config?.retired || []), ...was])].filter((file) => !keeps.has(file) && file.startsWith(folder)).slice(-100)
        if (JSON.stringify(followed) !== JSON.stringify(companion.config?.followed || []) || JSON.stringify(documents) !== JSON.stringify(companion.config?.documents || []) || JSON.stringify(pages) !== JSON.stringify(companion.config?.pages || []) || JSON.stringify(retired) !== JSON.stringify(companion.config?.retired || [])) {
          set.config = { ...withoutKey(withoutKey(companion.config || {}, 'retired'), 'pages'), followed, documents, ...(pages.length && { pages }), ...(retired.length && { retired }) }
          set.watchSlates = watchSlatesFor(entry.manifest, set.config)
        }
        // A new file to keep, or one to take out, goes out at once in one full run (not only with the
        // next run that touches one of its slates): an active companion whose files changed is run now.
        const fresh = set.config ? companionFiles(set.config).filter((file) => !was.includes(file)) : []
        const gone = set.config ? (set.config.retired || []).filter((file) => !(companion.config?.retired || []).includes(file)) : []
        const relayout = companion.state === 'active' && (fresh.length > 0 || gone.length > 0)
        if (companion.state === 'draft' && companionReady(arch, followed)) {
          try {
            set.match = await resolveMatch(entry.manifest, matchFor(entry.manifest, set.config || companion.config), companion.ownerId)
            set.state = 'active'
            set.nextDueAt = nextDueFor(companion.triggers, clock())
          } catch {
            // not installed on that repository any more: it stays a draft
          }
        } else if (companion.state === 'active' && arch.state !== 'active') {
          // Living architecture paused (or stopped): so is its Diagrams as code
          Object.assign(set, { state: 'paused', pausedBy: null, pausedReason: 'architecture', nextDueAt: null, debounceUntil: null, pendingTrigger: null, slateSaves: [], savesDueAt: null })
        } else if (companion.state === 'paused' && companion.pausedReason === 'architecture' && arch.state === 'active') {
          Object.assign(set, { state: 'active', pausedBy: null, pausedReason: null, failures: 0, nextDueAt: nextDueFor(companion.triggers, clock()) })
        }
        if (Object.keys(set).length) {
          // Living architecture's own fields only: the sources other recipes keep on this keeper (refreshKeepers) are never written over
          const write = { ...set }
          const unset = {}
          if (set.config) {
            delete write.config
            for (const key of ['followed', 'documents', 'pages', 'retired']) {
              if (set.config[key] !== undefined) write[`config.${key}`] = set.config[key]
              else unset[`config.${key}`] = ''
            }
          }
          await instances.updateOne({ _id: companion._id }, { $set: { ...write, updated: new Date(clock()) }, ...(Object.keys(unset).length && { $unset: unset }), $inc: { rev: 1 } })
          if (set.watchSlates) syncMapChanged([...(companion.watchSlates || []), ...set.watchSlates])
          if (set.state === 'paused') {
            await runs.updateMany({ instanceId: companion._id, state: 'queued' }, { $set: { state: 'cancelled', finishedAt: new Date(clock()) } })
            await record('recipe.paused', companion, { reason: 'architecture' })
          }
          const wasDraft = companion.state === 'draft'
          companion = { ...companion, ...set }
          if (set.state === 'active' && wasDraft) {
            await queue.enqueue(companion, { kind: 'manual', by: arch.ownerId, reason: 'first run' })
            await record('recipe.enabled', companion, { outcome: 'companion' })
          } else if (set.state === 'active') await record('recipe.resumed', companion)
          else if (relayout && companion.state === 'active') await queue.enqueue(companion, { kind: 'manual', by: arch.ownerId, reason: 'files changed' }).catch(() => null)
        }
        out.push(companion)
      }
      return out
    } catch {
      return []
    }
  }

  /**
   * "Apply future updates automatically?", asked once: the caller's own recipes that keep this slate,
   * still suggesting, never asked, whose suggestions a person kept (on this slate or another). Answered
   * with recipes.update applyMode (auto, or suggest for Not now): either answer is the last time it asks.
   */
  async function askAutoOn(principal, slateId) {
    if (principal?.kind !== 'person') return []
    const rows = await instances.find({ ownerId: principal.userId, state: 'active', applyMode: { $ne: 'auto' } }, { limit: 100 }).toArray()
    const out = []
    for (const instance of rows) {
      if (instance.autoAsked || !Object.values(instance.slateMap || {}).includes(slateId)) continue
      if (!instance.firstRunKept && !(runner?.keptSuggestions && (await runner.keptSuggestions(instance)))) continue
      const manifest = manifestFor(instance)
      out.push({ instanceId: instance._id, name: instance.name, agentName: manifest?.agentName || instance.recipeId })
    }
    return out
  }

  /**
   * A Diagrams as code going away (Keep the diagrams in the repo turned off, its repository dropped, the
   * recipe deleted) takes its "Synced with <repo> <file>" lines, conflicts and held notes off the slates
   * with it: they said the slate is kept in step with a file, which is no longer so (review 2026-12-06:
   * "Synced with" notes stayed on public slates after the sync was off). The slates' drawing stays.
   */
  async function clearSyncNotes(instance) {
    const slates = deps.slates
    if (!instance || instance.recipeId !== DIAGRAMS_AS_CODE || !slates?.read || !slates?.apply) return
    const manifest = recipeFor(instance)?.manifest
    if (!manifest) return
    const rows = await notes.find({ instanceId: instance._id, kind: 'note' }).toArray()
    const bySlate = new Map()
    for (const row of rows) {
      // its own lines only: a note a person changed is theirs (ownership.mjs), and stays
      if (row.gone || row.owner === 'person' || !String(row.key || '').startsWith('note:')) continue
      bySlate.set(row.slateId, [...(bySlate.get(row.slateId) || []), row.noteId])
    }
    const principal = recipePrincipal(instance, `clear:${instance._id}:${clock()}`, manifest, { direct: true })
    for (const [slateId, noteIds] of bySlate) {
      try {
        const read = await slates.read(slateId)
        const there = new Set((read?.slate?.nodes || []).map((n) => n?.options?.id).filter(Boolean))
        const ids = noteIds.filter((id) => there.has(id)).slice(0, 50)
        if (!ids.length) continue
        await slates.apply(principal, slateId, { message: 'No longer kept in step with a file in the repository', operations: [{ kind: 'delete_nodes', target: { ids } }] }, read.revision)
      } catch {
        // a slate gone or changed meanwhile keeps its line until a person removes it: the recipe still goes
      }
    }
  }

  // A cloud disconnected: what the person's recipes kept of its last answer goes with it, instead of being drawn again by a push.
  // → whether there was an answer (a slate then shows it until its recipe's next run)
  async function forgetCloud(userId, provider) {
    let drawn = false
    for (const row of await instances.find({ ownerId: userId, recipeId: INFRASTRUCTURE_RECIPE }).toArray()) {
      const kept = await store.ledger.findOne({ _id: `${row._id}:live:${provider}` })
      drawn ||= Boolean(kept?.data?.ok)
      await store.ledger.deleteMany({ _id: `${row._id}:live:${provider}` })
      const drift = Object.entries(row.cursor?.drift || {})
      if (drift.some(([, from]) => from === provider)) await instances.updateOne({ _id: row._id }, { $set: { 'cursor.drift': Object.fromEntries(drift.filter(([, from]) => from !== provider)) } })
    }
    return drawn
  }

  async function purge(instanceId) {
    const going = await instances.findOne({ _id: instanceId })
    await clearSyncNotes(going)
    // its slates stay: what a cloud put on them is kept in mind
    if (going) await publicGate?.markGone(going)
    await runs.updateMany({ instanceId, state: 'queued' }, { $set: { state: 'cancelled', finishedAt: new Date(clock()) } })
    const hookRows = await hooks.find({ 'scope.instanceId': instanceId }).toArray()
    for (const hook of hookRows) await deliveries.deleteMany({ hookId: hook._id })
    await hooks.deleteMany({ 'scope.instanceId': instanceId })
    await grants.deleteMany({ instanceId })
    await notes.deleteMany({ instanceId })
    await cards.deleteMany({ instanceId })
    await store.ledger.deleteMany({ instanceId })
    await instances.deleteOne({ _id: instanceId })
  }

  async function hookScope(principal, { instanceId, projectId }, write) {
    if (instanceId) {
      const { instance, role } = await instanceFor(principal, instanceId)
      if (write) ownerOrManager(principal, instance, role, 'add webhooks')
      return { instanceId: instance._id, projectId: instance.projectId, instance }
    }
    if (!projectId) refuse(400, 'invalid_request', 'Name the recipe or the project.')
    await needRole(principal, projectId, write ? 'manager' : 'viewer', write ? 'add project webhooks' : 'see its webhooks')
    return { instanceId: null, projectId, instance: null }
  }

  async function ownHook(principal, hookId, write = true) {
    const hook = typeof hookId === 'string' ? await hooks.findOne({ _id: hookId }) : null
    if (!hook) refuse(404, 'not_found', 'That webhook is not there any more.')
    if (hook.scope.instanceId) {
      const { instance, role } = await instanceFor(principal, hook.scope.instanceId)
      if (write) ownerOrManager(principal, instance, role, 'change its webhooks')
      return { ...hook, instance }
    }
    await needRole(principal, hook.scope.projectId, write ? 'manager' : 'viewer', 'change its webhooks')
    return { ...hook, instance: null }
  }
}

/** A hook as anyone may read it: never a secret. */
export function publicHook(hook, { full = true } = {}) {
  return {
    hookId: hook._id, direction: hook.direction, host: hook.url ? hostOf(hook.url) : null,
    url: hook.direction === 'inbound' ? `/hooks/recipes/${hook._id}` : full ? hook.url : (hook.url ? `https://${hostOf(hook.url)}/…` : null),
    events: hook.events, point: hook.point, failMode: hook.failMode, state: hook.state, failures: hook.failures || 0,
    ...(hook.state === 'disabled' && { disabledReason: hook.disabledReason || 'failures' }),
    scope: hook.scope, secrets: (hook.secrets || []).map((s) => ({ id: s.id, created: new Date(s.created).toISOString(), retiresAt: s.retiresAt ? new Date(s.retiresAt).toISOString() : null })),
    lastDelivery: hook.lastDelivery ? { at: new Date(hook.lastDelivery.at).toISOString(), status: hook.lastDelivery.status, code: hook.lastDelivery.code ?? null } : null,
    created: new Date(hook.created).toISOString(),
  }
}

const untoldRun = ({ changes, log, note, writes, trigger, error, ...run }) => ({
  ...run, trigger: { kind: trigger?.kind, ...(trigger?.event && { event: trigger.event }), ...(trigger?.count && { count: trigger.count }) },
  changes: [], log: [], writes: (writes || []).map(({ kind, state }) => ({ kind, state, target: null })), error: error ? { code: error.code ?? null } : null,
})

// told: false for a reader who may not open the slates it is about: when it ran and how it ended, none of its words
export function publicRun(run, { told = true } = {}) {
  if (!told) run = untoldRun(run)
  return {
    runId: run._id, trigger: { kind: run.trigger?.kind, ...(run.trigger?.event && { event: run.trigger.event }), ...(run.trigger?.reason && { reason: run.trigger.reason }), ...(run.trigger?.count && { count: run.trigger.count }) },
    state: run.state, created: new Date(run.created).toISOString(), startedAt: run.startedAt ? new Date(run.startedAt).toISOString() : null, finishedAt: run.finishedAt ? new Date(run.finishedAt).toISOString() : null,
    durationMs: run.durationMs ?? null, attempts: run.attempts || 0, stats: run.stats || null,
    changes: (run.changes || []).map((c) => ({ slateId: c.slateId, outcome: c.outcome, undoable: Boolean(c.outcome === 'saved' && c.actionId && !run.undoneAt) })),
    writes: (run.writes || []).map((w) => ({ kind: w.kind, target: w.target, state: w.state, ...(w.cardId && { cardId: w.cardId }), ...(w.ref && { ref: w.ref }) })),
    log: (run.log || []).map((l) => ({ at: new Date(l.at).toISOString(), level: l.level, code: l.code, msg: l.msg })),
    error: run.error || null, skippedReason: run.skippedReason || null,
  }
}

/** A built-in instance's name: its label and what it watches ("Living architecture · acme/api, acme/web"). */
/**
 * A recipe's name until its person gives one: its label and what it follows, at most max characters, never cut
 * mid-word (DOGFOOD-ARCH-8, 2026-12-05: "Living architecture: code · Slatebox/slatebox, Slatebox/slateb" at 120).
 * Repositories the name has no room for are counted ("and 2 more"); a long channel or file name ends at a word.
 */
export function defaultName(manifest, config, max = 120) {
  const label = manifest.label
  const repos = [config.repo, ...(Array.isArray(config.repos) ? config.repos : [])].filter((r) => typeof r === 'string' && r)
  if (repos.length) {
    for (let n = repos.length; n >= 1; n -= 1) {
      const more = repos.length - n
      const name = `${label} · ${repos.slice(0, n).join(', ')}${more ? ` and ${more} more` : ''}`
      if (name.length <= max) return name
    }
    return clipWords(`${label} · ${repos.length} repositories`, max)
  }
  const target = config.channelName || config.fileName || null
  return clipWords(target ? `${label} · ${target}` : label, max)
}

// Text cut to at most max characters at the last word that fits, with an ellipsis.
function clipWords(text, max) {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,·:-]+$/, '')}…`
}

/** How vendor events find this instance (RecipeInstance.match), from its config. */
export function matchFor(manifest, config) {
  if (manifest.integration === 'github') {
    const repos = [...new Set([config.repo, ...(config.repos || [])].filter(Boolean))]
    return { github: { installationId: config.installationId ?? null, repos } }
  }
  if (manifest.integration === 'slack') return { slack: { teamId: config.teamId ?? null, channels: [...new Set([config.channel, ...(config.channels || [])].filter(Boolean))] } }
  if (manifest.integration === 'google') return { google: { fileIds: [...new Set([config.fileId, ...(config.fileIds || [])].filter(Boolean))] } }
  // the links as given: the Microsoft vendor's resolveMatch reads each once as the owner (driveId:itemId, the drive, the tenant)
  if (manifest.integration === 'microsoft') return { microsoft: { files: [...new Set(config.files || [])] } }
  if (manifest.integration === 'linear') {
    // Linear's events name the workspace and the team; a release map also reads GitHub repositories.
    const linear = { linear: { organizationId: null, teams: [...new Set(config.teams || [])] } }
    const repos = [...new Set(config.repos || [])]
    return manifest.needs?.github && repos.length ? { ...linear, github: { installationId: config.installationId ?? null, repos } } : linear
  }
  return {}
}
