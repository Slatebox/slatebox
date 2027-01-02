// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One run, start to finish:
//   1 switches   server off, install off, the team's switch, the owner's "pause all my recipes",
//                the project's pause, the instance's state (a preview runs in draft too)
//   2 access     the owner still edits the project (and is still in its team), else blocked_access
//   3 sign-in    the vendor session, as the owner (SignInNeeded: needs_sign_in)
//   4 context    what the recipe sees (context.mjs), as recipePrincipal
//   5 the run    recipe.run(ctx) under the run's AbortSignal (10 minutes) → a DesiredSet
//   6 hooks      graph.ready and output.ready intercepts
//   7 slates     each desired slate made if missing (in the project, its folder), reconciled
//                (reconcile.mjs) and saved through slates.applyOperations as the recipe: saved
//                directly on its own slates once the owner chose auto, else suggestions; the
//                named cursor walks where it works (presence). A mapped slate (desired.slateId: one
//                a person put in the recipe's sync map, watchSlates) takes the recipe's own plans
//                as they are, saved directly on the revision the recipe read (a person mapping a
//                slate to a file is their say that the file's merged edits land on it), then its
//                notes (legend, conflicts) reconciled as on any slate
//   8 outside    proposed writes: a standing permission makes them, else an action card waits
//   9 finish     the status slate, webhooks (run.finished, slate.updated, diagram.changed, the
//                recipe's own), the activity log, queue.finish; then the project's recipes that run
//                after this one's events (recipe_event) on a slate it saved are queued
// Preview (mode preview) does 1–6 and reconciles in memory: nothing is saved anywhere.
import { MAX_RECIPE_HOPS, optionalInUse } from '../../common/recipes/manifest.mjs'
import { REPO_SYNC_ERRORS, WRITE_STOPS, cloudsOf } from '../../common/recipes/repo-sync.mjs'
import { budgetLimits, createBudget, BudgetExceeded } from './budgets.mjs'
import { createRecipeContext } from './context.mjs'
import { createRecipeAI, meterRefusal, recipeFeature } from './metering.mjs'
import { recipePrincipal, recipeTokenId, savesDirectly } from './principal.mjs'
import { isRetryable, logLine, RECIPE_LIMITS } from './queue.mjs'
import { CREDITS_NOTICE_MS, CREDITS_REASON, CREDITS_WORDS, isOutOfCredits } from './credits-pause.mjs'

// A slate or board that refused what the recipe asked (409 edit_refused and the like, never a slate
// that changed while it worked): trying again gives the same answer, so the run skips that slate,
// goes on with the rest and ends partial.
export const isRefusal = (error) => error?.status === 409 && error?.code !== 'slate_changed' && !isRetryable(error)
const refusalText = (error) => String(error?.message || error?.code || 'refused').replace(/\s+/g, ' ').slice(0, 120)
// the changes a slate saved before it failed, on the error (the run's record keeps them)
const withSaved = (error, changes) => {
  if (error && typeof error === 'object' && changes.length) error.savedChanges = [...changes]
  return error
}
import { cardHash, changedByPeople, reconcileBoard, reconcileSlate, matchNewItems, contentHash, slateCounts, boardThatHolds, fitLanes, BOARD_CARD_LIMIT } from './reconcile.mjs'
import { boardItemRowId, cardsByLog, takesOwnership, touchedSince } from './ownership.mjs'
import { boardText } from '../../common/recipes/board-text.mjs'
import { MAIN_BOARD } from '/imports/api/common/slate-boards.mjs'
import { targetLine } from './permissions.mjs'
import { statusDesired, STATUS_LIMITS, STATUS_ROLE } from './status-slate.mjs'
import { linkSharingPlan } from './public-view.mjs'
import { asStored, byRoleKey, fromBefore, storedKey } from './role-keys.mjs'
import { applyGraphPatch, applyOutputNotes, InterceptFailed } from './webhooks/intercept.mjs'

export const EDITOR_ROLES = Object.freeze(['editor', 'manager', 'owner'])
export const FIRST_RUN_DIRECT_ITEMS = 400

export class SignInNeeded extends Error {
  constructor(vendor) {
    super(`Sign in to ${vendor} again to keep this recipe running.`)
    this.name = 'SignInNeeded'
    this.code = 'sign_in_needed'
    this.vendor = vendor
  }
}
// A switch turned or access lost while the run was under way: it stops before it saves or changes
// anything outside Slatebox (stillAllowed, between the steps that do).
export class RunStopped extends Error {
  constructor(reason) {
    super('Recipes were paused or turned off while this run was under way.')
    this.name = 'RunStopped'
    this.code = reason
    this.reason = reason
  }
}
export class AccessLost extends Error {
  constructor(code = 'access_lost') {
    super('The person this recipe runs for no longer has access to its project.')
    this.name = 'AccessLost'
    this.code = code
  }
}

/** The hop a run started by this trigger's events would be (1 for a chain's first), or null past MAX_RECIPE_HOPS. */
export function nextHop(trigger) {
  const hop = (Number.isInteger(trigger?.hop) && trigger.hop > 0 ? trigger.hop : 0) + 1
  return hop > MAX_RECIPE_HOPS ? null : hop
}

const roleKeyOf = (slate) => (slate.key ? `${slate.role}/${slate.key}` : slate.role)
const validDesired = (desired) => desired && Array.isArray(desired.slates)

// A write that was not made and stops nothing: its person may not write there now, or somebody else saved in between.
const GOES_ON = Object.freeze([...WRITE_STOPS, 'saved_meanwhile'])
// How often a run reads a board somebody else saves meanwhile, before it leaves it to the next run.
const BOARD_READS = 3
// The slate's log, read to its end for a board whose cards have no rows: this many readings at most.
const LOG_READS = 20

/**
 * deps: { store, queue, clock, recipeFor(instance) → { manifest, run } (recipe-for.mjs), projects (A.6), switches, vendors (Map),
 *         slates (the app side: read, waiting, ghosts, events, apply, applyPreview, comment, paused, board,
 *         addBoard, boardEdits, mermaidHash), presence, permissions, outbound, intercepts,
 *         complete (the model call), prompts (the registry's instructions: has(id), text(id, values)), withAI, audit, notify,
 *         onPaused(instance, reason, { integration }) (the owner's email when it pauses itself, pause-mail.mjs), firstName, quarantine, origin,
 *         onRunDone(instance) (after a run is recorded: service.refreshCompanions),
 *         reader (reading/host.mjs: runs the recipes that read a repository's files in a process of their own; without
 *         one every recipe runs here), budgetOverrides, limits }
 */
// Log lines whose words the run's person should see where the run is shown (the wizard, the recipe's card and
// status), with the action that helps: out of agent credits (Add your own key / Top up) and a repository the
// GitHub App cannot read (give it access). DOGFOOD-ARCH-2/3, 2026-12-05.
export const NOTE_CODES = Object.freeze({ out_of_credits: 'credits', ai_allowance: 'credits', agent_refused: 'credits', repo_unreadable: 'github-access', person_cannot_write: 'github-write', connect_to_write: 'github-write', saved_meanwhile: 'again', board_refused: 'board', board_full: 'board', board_changing: 'again', board_beside: 'told', board_theirs: 'told', preview_time: 'preview', preview_first_pass: 'preview' })

/** The note a run ends with: its first log line NOTE_CODES names, in words, or null. */
export function runNote(log) {
  // a note about something missing (credits, GitHub access, a board) before a preview's own (first pass, out of time) and before
  // one that only tells (nothing is missing)
  const line = (log || []).find((l) => l && NOTE_CODES[l.code] && !['preview', 'told'].includes(NOTE_CODES[l.code])) || (log || []).find((l) => l && NOTE_CODES[l.code])
  if (!line) return null
  const more = (log || []).filter((l) => l && l.code === line.code).length - 1
  return { text: `${line.msg}${more > 0 ? ` (and ${more} more)` : ''}`, action: NOTE_CODES[line.code] }
}

export function createRunner(deps) {
  const { store, queue, clock = Date.now, recipeFor, projects, switches, vendors = new Map(), slates, presence = null, permissions, outbound, intercepts = null, complete, prompts = null, withAI = (_i, fn) => fn(), audit = async () => {}, notify = async () => {}, onPaused = async () => {}, firstName = async () => null, quarantine = (v) => v, origin = () => '', budgetOverrides = () => null, limits = RECIPE_LIMITS, claimUse = async () => true, reader = null, publicGate = null } = deps

  const emitSafe = (event) => outbound?.emit(event).catch(() => [])

  // The slate an instance keeps for a role (and the thing it is about).
  const slateIdOf = (instance, role, key = '') => instance.slateMap?.[storedKey(key ? `${role}/${key}` : role)]

  async function setInstance(instanceId, set) {
    await store.instances.updateOne({ _id: instanceId }, { $set: { ...set, updated: new Date(clock()) }, $inc: { rev: 1 } })
  }

  /** Stops an instance until a person acts (and says why, to its owner and to hooks). */
  async function stopInstance(instance, state, reason, run = null) {
    // Is this a new stop (not one it is already in, for the same reason)? Two runs of it that stop it
    // at once (both find the sign-in gone) email its owner once.
    const moved = await store.instances.updateOne(
      { _id: instance._id, $or: [{ state: { $ne: state } }, { pausedReason: { $ne: reason } }] },
      { $set: { state, pausedReason: reason } },
    )
    await setInstance(instance._id, { state, pausedReason: reason, pausedBy: null, nextDueAt: null, debounceUntil: null, pendingTrigger: null, slateSaves: [], savesDueAt: null })
    // A run of it under way stops too: its signal aborts at the next heartbeat (the run itself, when
    // it is the one stopping the instance, ends on its own).
    await store.runs.updateMany({ instanceId: instance._id, state: 'running', ...(run?._id && { _id: { $ne: run._id } }) }, { $set: { cancelRequested: true, cancelledBy: null } })
    await emitSafe({ type: 'recipe.paused', instance, run, data: { reason, by: null } })
    await audit({ action: 'recipe.paused', instance, details: { instanceId: instance._id, reason } })
    // out of credits: one notification for the pause, never one per refused run, and at most one a day (a resume that
    // is refused again pauses it again: credits-pause.mjs CREDITS_NOTICE_MS)
    const creditsTold = reason === CREDITS_REASON && moved.modifiedCount > 0
      ? (await store.instances.updateOne(
        { _id: instance._id, $or: [{ creditsToldAt: null }, { creditsToldAt: { $exists: false } }, { creditsToldAt: { $lte: new Date(clock() - CREDITS_NOTICE_MS) } }] },
        { $set: { creditsToldAt: new Date(clock()) } },
      )).modifiedCount > 0
      : false
    if (reason !== CREDITS_REASON || creditsTold) {
      const text = reason === CREDITS_REASON ? CREDITS_WORDS.notice(instance.name) : `${instance.name} stopped: ${reasonText(reason)}`
      await notify(instance.ownerId, { code: `recipe_${reason}`, instanceId: instance._id, projectId: instance.projectId, text }).catch(() => {})
    }
    if (moved.modifiedCount > 0) await tellOwner(instance, reason)
  }

  // The email to the person it runs for (pause-mail.mjs): only for a pause the recipe made itself;
  // an admin's pause of every recipe, or a person's, sends none.
  async function tellOwner(instance, reason) {
    if (reason === 'admin') return
    try {
      await onPaused(instance, reason, { integration: recipeFor(instance)?.manifest?.integration ?? null })
    } catch {
      // a mail failure never breaks the pause
    }
  }

  async function switchesSay(instance, run) {
    if (await switches.serverOff()) return 'kill_switch'
    if (!(await switches.installEnabled())) return 'kill_switch'
    if (instance.orgId && (await switches.orgRecipesOff(instance.orgId))) return 'kill_switch'
    if (await switches.ownerPaused(instance.ownerId, instance.projectId)) return 'paused'
    if (await projects.isRecipesPaused(instance.projectId)) return 'paused'
    if (run.mode === 'preview' ? !['draft', 'active', 'paused'].includes(instance.state) : instance.state !== 'active') return 'paused'
    return null
  }

  async function checkAccess(instance) {
    const role = await projects.roleFor(instance.ownerId, instance.projectId)
    if (!EDITOR_ROLES.includes(role)) throw new AccessLost()
    if (instance.orgId && !(await switches.isMember(instance.ownerId, instance.orgId))) throw new AccessLost('left_team')
  }

  // Between the steps that change things (each slate, each write outside Slatebox): the switches
  // and the owner's access, read again, so a kill switch or a lost role stops a run already going.
  async function stillAllowed(instance, run) {
    if (run.mode === 'preview') return
    const fresh = (await store.instances.findOne({ _id: instance._id })) || { ...instance, state: 'deleted' }
    const skip = await switchesSay(fresh, run)
    if (skip) throw new RunStopped(skip)
    try {
      await checkAccess(fresh)
    } catch (error) {
      if (error instanceof AccessLost) throw new RunStopped('blocked_access')
      throw error
    }
  }

  /** What a run just read of a cloud, and as which account: kept on the recipe before the recipe is given it (Sync to GitHub's yes is for these). */
  async function cloudsRead(instance, clouds) {
    if (clouds.every((cloud) => (instance.cloudsDrawn || []).includes(cloud))) return
    await store.instances.updateOne({ _id: instance._id }, { $addToSet: { cloudsDrawn: { $each: clouds } } })
    instance.cloudsDrawn = cloudsOf({ cloudsDrawn: [...(instance.cloudsDrawn || []), ...clouds] })
  }

  async function openVendors(instance, manifest, signal, budget, { told = null } = {}) {
    const out = {}
    // what it needs, and an optional integration only when its settings ask for it
    const names = new Set([manifest.integration, ...Object.keys(manifest.needs || {}), ...optionalInUse(manifest, instance.config)].filter(Boolean))
    for (const name of names) {
      const vendor = vendors.get(name)
      if (!vendor) throw new SignInNeeded(name)
      try {
        out[name] = await vendor.session(instance, { signal, budget, ...(told && { told }) })
      } catch (error) {
        if (error?.name === 'SignInNeeded' || error?.code === 'sign_in_needed' || error?.status === 401) throw new SignInNeeded(name)
        throw error
      }
    }
    return out
  }

  // The project's slates its person may open, read once per run (a mapped slate must be one of them).
  const listed = new WeakMap()
  async function projectSlates(instance) {
    // (a Sync to GitHub keeper is one project's, as its recipes are: it never reads another project's slates)
    if (!listed.has(instance)) listed.set(instance, projects.listSlates(instance.projectId, { folders: true, userId: instance.ownerId }).catch(() => []))
    return listed.get(instance)
  }

  // A slate the rule for outside apps closes to the person a recipe runs for (web/app/server/classroom/outside-apps.mjs: they
  // are in a class, and the slate is a class's or keeps students' words) is not read: the run says so, and changes nothing. Asked
  // for all the slates it keeps in one question, and for one by itself when that says no or the slate is not among them.
  // (a recipe that sends words of the slates it made itself, read by role, asks this for them too; none does so now)
  const openTo = new WeakMap()
  async function mayRead(instance, hit) {
    if (!openTo.has(instance)) openTo.set(instance, projectSlates(instance).then(async (all) => {
      const ids = all.filter((s) => (instance.watchSlates || []).includes(s.shareId)).map((s) => s._id)
      return new Set(ids.length && !(await switches.slatesRefused(instance.ownerId, ids)) ? ids : [])
    }))
    if ((await openTo.get(instance)).has(hit._id)) return
    const words = await switches.slatesRefused(instance.ownerId, [hit._id])
    if (words) throw Object.assign(new Error(`${hit.name || 'A slate'}: ${words}`), { status: 403, code: 'classroom_blocked', forPeople: true })
  }

  /** A slate of the project a recipe reads by its shareId (ctx.slates.read({ shareId })): what it
   * holds, its revision, and the recipe's own notes on it (metaNoteIds: its legend, its conflicts). */
  async function readProjectSlate(instance, { shareId, legends = false, comments = false } = {}, { preview = false, principal = null } = {}) {
    if (typeof shareId !== 'string') return null
    const hit = (await projectSlates(instance)).find((s) => s.shareId === shareId)
    if (!hit) return null
    await mayRead(instance, hit)
    // (a recipe built from words makes of it what it likes: what the slate holds of a cloud is the recipe's from here on)
    if (instance.spec && publicGate && !preview) await cloudsRead(instance, await publicGate.cloudsOn(instance, hit))
    const read = await slates.read(hit._id)
    if (!read) return null
    // legends: also the legend notes another recipe keeps there ("Synced from acme/api @ abc1234") and
    // Living architecture's legend card (reconcile.mjs card:box: the view's title, "As of", "Not drawn",
    // the icons' credits and "Up"): about the diagram, not in it (a slate followed by role, kept as a
    // file). The card's words come back as captionNoteIds: the file carries them as comments.
    const rows = legends
      ? (await store.notes.find({ slateId: hit._id }).toArray()).filter((r) => r.instanceId === instance._id || (r.kind === 'note' && /^(note|card):/.test(`${r.key ?? ''}`)))
      : await store.notes.find({ instanceId: instance._id, slateId: hit._id }).toArray()
    const name = read.name ?? hit.name ?? 'Untitled slate'
    const captionNoteIds = rows.filter((r) => r.instanceId !== instance._id && r.key === 'card:box').map((r) => r.noteId)
    const ownIds = new Set(rows.map((r) => r.noteId))
    const bare = (legends || comments) && !(read.slate.nodes || []).some((node) => !ownIds.has(node?.options?.id))
    // public: whether anyone may read it now (Sync to GitHub holds a team-only slate back from a public repository)
    return { slate: { ...read.slate, shareId, options: { ...(read.slate.options || {}), name } }, revision: read.revision, slateId: hit._id, shareId, name, metaNoteIds: rows.map((r) => r.noteId), captionNoteIds, public: (hit.slateVisibility ?? hit.visibility) === 'public',
      // drawingWaits: nothing drawn on it yet, and somebody's agent's notes wait there as suggestions
      ...(bare && principal && slates.ghosts && { drawingWaits: (await slates.ghosts(hit._id, principal).catch(() => [])).length > 0 }),
      // comments: its notes with an open comment by a person, id → why (what a sync would take away stays: mermaid/sync.mjs)
      ...(comments && slates.commented && { commented: await slates.commented(hit._id, instance.ownerId) }) }
  }

  /** The slate a mapped entry names, when it is in the project and in the instance's sync map; else null. */
  async function mappedTarget(instance, desired) {
    const hit = (await projectSlates(instance)).find((s) => s._id === desired.slateId)
    if (!hit || !(instance.watchSlates || []).includes(hit.shareId)) return null
    await mayRead(instance, hit)
    const read = await slates.read(hit._id)
    return read ? { slateId: hit._id, roleKey: roleKeyOf(desired), ...read, shareId: read.shareId || hit.shareId, made: false, mapped: true } : null
  }

  // Folders a desired slate names (desired.folder, from the project down): a name (a folder found by
  // its name, as recipes always did) or { key, name } (a folder the recipe keeps, found by its key even
  // after a person renamed it: Living architecture's repository tree). → the folder's id.
  const keyedFolders = (desired) => (desired.folder || []).some((item) => item && typeof item === 'object' && typeof item.key === 'string')
  const mapKey = (key) => encodeURIComponent(key).replace(/\./g, '%2E')
  // A folder that cannot be made there (a person moved the repository's folder so deep that the next
  // level would pass the project's depth cap, or a role changed) does not stop the run: the slate
  // goes in the deepest folder of its path that could be reached.
  async function folderOf(instance, desired) {
    let parent = instance.projectId
    for (const item of desired.folder || []) {
      try {
        if (item && typeof item === 'object' && typeof item.key === 'string' && projects.ensureManagedFolder) {
          const known = instance.folderMap?.[mapKey(item.key)] || null
          const folder = await projects.ensureManagedFolder(instance.ownerId, parent, { key: item.key, name: String(item.name || 'Folder').slice(0, 120), instanceId: instance._id, known })
          if (folder._id !== known) {
            await store.instances.updateOne({ _id: instance._id }, { $set: { [`folderMap.${mapKey(item.key)}`]: folder._id } })
            instance.folderMap = { ...(instance.folderMap || {}), [mapKey(item.key)]: folder._id }
          }
          parent = folder._id
        } else {
          const name = item && typeof item === 'object' ? item.name : item
          parent = (await projects.ensureFolder(instance.ownerId, parent, String(name || 'Folder').slice(0, 120)))._id
        }
      } catch (error) {
        if (!(Number.isInteger(error?.status) && error.status >= 400 && error.status < 500)) throw error
        break
      }
    }
    return parent
  }
  // The folder the recipe's key for this slate last named (no folder is made to find it).
  const keyedHome = (instance, desired) => {
    const last = [...(desired.folder || [])].reverse().find((item) => item && typeof item === 'object' && typeof item.key === 'string')
    return last ? instance.folderMap?.[mapKey(last.key)] || null : null
  }

  // A slate the recipe keeps goes where desired.folder says, but only while it is where the recipe
  // last put it (instance.placedIn): a slate a person (or Auto-organize) moved is theirs to place from
  // then on (placedIn null), and the recipe still keeps its content. The first run after folders came
  // (no placedIn yet) counts a slate as the recipe's where the recipe used to put it: drill-downs in
  // the "Modules" folder it made, the rest at the top of the project.
  const placements = new WeakMap()
  async function keepPlace(instance, desired, roleKey, slateId) {
    if (!keyedFolders(desired) || typeof projects.moveSlate !== 'function') return
    const hit = (await projectSlates(instance)).find((s) => s._id === slateId)
    if (!hit) return
    let placed = instance.placedIn ? instance.placedIn[storedKey(roleKey)] : undefined
    const wasNull = placed === null
    if (placed === null) {
      // a slate a person moved away and that is back in the recipe's own folder (an Auto-organize
      // undone, a move undone) is the recipe's to place again
      const home = keyedHome(instance, desired)
      if (!home || hit.projectId !== home) return
      placed = home
    }
    let ours
    if (typeof placed === 'string') ours = hit.projectId === placed
    else if (desired.role === 'drill') {
      const folder = (await foldersOf(instance)).find((f) => f._id === hit.projectId)
      ours = Boolean(folder && folder.name === 'Modules' && folder.parentId === instance.projectId && !folder.managedBy)
    } else ours = hit.projectId === instance.projectId
    const setPlaced = async (value) => {
      await store.instances.updateOne({ _id: instance._id }, { $set: { [`placedIn.${storedKey(roleKey)}`]: value } })
      instance.placedIn = { ...(instance.placedIn || {}), [storedKey(roleKey)]: value }
    }
    if (!ours) { await setPlaced(null); return }
    const target = await folderOf(instance, desired)
    if (target !== hit.projectId) {
      await projects.moveSlate(instance.ownerId, hit.shareId, target)
      const tally = placements.get(instance) || { moved: 0, emptied: new Set() }
      tally.moved += 1
      tally.emptied.add(hit.projectId)
      placements.set(instance, tally)
      hit.projectId = target
    }
    if (placed !== target || wasNull) await setPlaced(target)
  }
  const folderLists = new WeakMap()
  async function foldersOf(instance) {
    if (!folderLists.has(instance)) folderLists.set(instance, (projects.folders ? projects.folders(instance.projectId) : Promise.resolve([])).catch(() => []))
    return folderLists.get(instance)
  }
  // After a run's slates: say how many moved into the tree, and take away a folder the recipe emptied
  // that was its own (its legacy "Modules", or one it made), while it is empty. A layout change (Living
  // architecture's "Architecture" wrapper gone, owner 2026-12-02) empties folders no slate was in
  // directly (the wrapper, a product folder that held only folders): every folder the recipe made that
  // no slate of its is placed in goes too once empty, deepest first. A folder a person made, or one
  // holding anything a person put there, stays.
  async function settlePlaces(instance, say, repoLabel) {
    const tally = placements.get(instance)
    if (!tally?.moved) return
    placements.delete(instance)
    say('info', 'folders_placed', `Moved ${tally.moved} ${tally.moved === 1 ? 'slate' : 'slates'} into a folder tree that mirrors ${repoLabel || 'the repository'}.`)
    folderLists.delete(instance)
    const folders = await foldersOf(instance)
    const inUse = new Set(Object.values(instance.placedIn || {}))
    const gone = folders.filter((f) => {
      const legacy = tally.emptied.has(f._id) && f.name === 'Modules' && f.parentId === instance.projectId && !f.managedBy
      const own = f.managedBy?.instanceId === instance._id && (tally.emptied.has(f._id) || !inUse.has(f._id))
      return legacy || own
    }).sort((a, b) => (b.depth || 0) - (a.depth || 0))
    for (const f of gone) if (projects.removeEmptyFolder) await projects.removeEmptyFolder(instance.ownerId, f._id).catch(() => false)
    folderLists.delete(instance)
  }

  // Slates the recipe no longer keeps: a role its manifest retired (manifest.retiredRoles: Living
  // architecture's module graph and drill-downs, owner 2026-12-01: deleted on upgrade, no archive) or a
  // role key the run names (desired.drop: its service map with one repository). Each is deleted as its
  // owner would delete it (the Slates page's Delete: to the trash), forgotten, and the folders the recipe
  // made for them go too once empty (deepest first; never a folder this run still uses).
  async function retireSlates(instance, manifest, desired, say) {
    const retired = new Set(manifest.retiredRoles || [])
    const drop = new Set(Array.isArray(desired.drop) ? desired.drop : [])
    const keep = new Set(desired.slates.map(roleKeyOf))
    const gone = Object.entries(byRoleKey(instance.slateMap)).filter(([roleKey]) => roleKey !== STATUS_ROLE && !keep.has(roleKey) && (retired.has(roleKey.split('/')[0]) || drop.has(roleKey)))
    if (!gone.length || !projects.removeSlate) return
    let deleted = 0
    let forgot = 0
    for (const [roleKey, slateId] of gone) {
      const read = await slates.read(slateId).catch(() => null)
      if (read?.shareId && !(await projects.removeSlate(instance.ownerId, read.shareId).catch(() => false))) continue
      if (read?.shareId) deleted += 1
      forgot += 1
      delete instance.slateMap[storedKey(roleKey)]
      if (instance.placedIn) delete instance.placedIn[storedKey(roleKey)]
    }
    if (forgot) await store.instances.updateOne({ _id: instance._id }, { $set: { slateMap: { ...instance.slateMap }, placedIn: { ...(instance.placedIn || {}) } } })
    if (deleted) say('info', 'slates_retired', `Deleted ${deleted} ${deleted === 1 ? 'slate' : 'slates'} the recipe no longer draws (they wait in the trash for 30 days).`)
    // its own folders no slate of this run is in, once empty
    folderLists.delete(instance)
    const folders = await foldersOf(instance)
    const inUse = new Set(Object.values(instance.placedIn || {}))
    const own = folders.filter((f) => f.managedBy?.instanceId === instance._id && !inUse.has(f._id)).sort((a, b) => (b.depth || 0) - (a.depth || 0))
    for (const f of own) if (projects.removeEmptyFolder) await projects.removeEmptyFolder(instance.ownerId, f._id).catch(() => false)
    folderLists.delete(instance)
  }

  // The slate a desired entry lands on: a mapped slate (desired.slateId), the instance's own, else a
  // new one in the project (its folder).
  async function slateFor(instance, desired, { create }) {
    if (desired.slateId) return mappedTarget(instance, desired)
    const roleKey = roleKeyOf(desired)
    const known = instance.slateMap?.[storedKey(roleKey)]
    if (known) {
      const read = await slates.read(known)
      if (read) {
        await keepPlace(instance, desired, roleKey, known).catch((error) => console.error('[recipes] keeping a slate in its folder', error?.message)) // eslint-disable-line no-console
        return { slateId: known, roleKey, ...read, made: true }
      }
      // reported, and closed until somebody has looked at it (server/slate-reports): never drawn again beside it
      if (await slates.checking?.(known)) return { checking: true }
    }
    if (!create) return { slateId: null, roleKey, slate: { nodes: [] }, revision: 0, made: false }
    const parent = await folderOf(instance, desired)
    const made = await projects.createSlate(instance.ownerId, parent, { name: String(desired.name || 'Untitled').slice(0, 120), source: `recipe:${instance.recipeId}` })
    await store.instances.updateOne({ _id: instance._id }, { $set: { [`slateMap.${storedKey(roleKey)}`]: made.slateId, ...(keyedFolders(desired) && { [`placedIn.${storedKey(roleKey)}`]: parent }) } })
    instance.slateMap = { ...(instance.slateMap || {}), [storedKey(roleKey)]: made.slateId }
    if (keyedFolders(desired)) instance.placedIn = { ...(instance.placedIn || {}), [storedKey(roleKey)]: parent }
    const read = await slates.read(made.slateId)
    return { slateId: made.slateId, roleKey, ...(read || { slate: { nodes: [] }, revision: made.revision, shareId: made.shareId }), made: true, fresh: true }
  }

  async function ownedNotes(instanceId, slateId) {
    // notes and lines only: a board's cards and lanes are reconciled by applyBoard
    const rows = await store.notes.find({ instanceId, slateId, kind: { $in: ['note', 'connector'] } }).toArray()
    return new Map(rows.map((row) => [row.noteId, row]))
  }

  async function saveOwned(updates, removals, instanceId, slateId) {
    for (const row of updates) await store.notes.updateOne({ _id: row._id }, { $set: row }, { upsert: true })
    for (const id of removals) await store.notes.deleteOne({ _id: `${instanceId}:${slateId}:${id}` })
  }

  /**
   * One desired slate saved. → { slateId, shareId, stats, changes[], kept, revision } or null when it
   * could not be saved this run (the slate kept changing).
   */
  async function applySlate({ instance, manifest, run, principal, desired, gone, sourceLine, log, budget, revisionBySlate, statusSlate = false }) {
    let target = await slateFor(instance, desired, { create: true })
    if (target?.checking) {
      log('info', 'being_checked', `${desired.name || 'A slate'}: it is being checked, so it is left as it is until that is done.`)
      return { slateId: null, shareId: null, stats: null, changes: [], skipped: 'being_checked', revision: null }
    }
    if (!target) {
      log('warn', 'not_mapped', 'A slate the recipe keeps in step is no longer in this project or its sync map; it is left as it is.')
      return { slateId: desired.slateId, shareId: null, stats: null, changes: [], skipped: 'not_mapped', revision: null }
    }
    if (await slates.paused(target.slateId)) {
      log('warn', 'agents_paused', `${desired.name || target.name || 'A slate'}: people paused agents on it.`)
      return { slateId: target.slateId, shareId: target.shareId, stats: null, changes: [], skipped: 'agents_paused', revision: target.revision }
    }
    const principalFor = (direct) => ({ ...principal, direct })
    // A mapped slate first takes the recipe's own plans, on the revision the recipe read. A slate that
    // changed since is not guessed at: the run fails (retryable) before anything outside Slatebox,
    // and its cursor is not kept, so the next attempt reads the slate and the file again.
    const mappedChanges = []
    const mappedStats = { added: 0, updated: 0, removed: 0 }
    if (target.mapped && desired.plans?.length) {
      let revision = Number.isInteger(desired.expectedRevision) ? desired.expectedRevision : target.revision
      for (const plan of desired.plans) {
        budget.spend('ops', plan.operations?.length || 0)
        let saved
        try {
          saved = await slates.apply(principalFor(true), target.slateId, plan, revision, { runId: run._id })
        } catch (error) {
          if (error?.code === 'slate_changed') throw withSaved(Object.assign(new Error('The slate changed while the recipe worked.'), { name: 'SlateChanged', code: 'slate_changed', status: 409 }), mappedChanges)
          throw withSaved(error, mappedChanges)
        }
        if (saved.outcome === 'saved') revision = saved.revision
        mappedChanges.push({ slateId: target.slateId, operationRunId: saved.operationRunId || null, actionId: saved.actionId || null, outcome: saved.outcome, ...(saved.notesUnchanged && { notesUnchanged: true }), ...(target.fresh && { made: true }) })
        for (const op of plan.operations || []) {
          const n = Array.isArray(op.ids) ? op.ids.length : Number.isInteger(op.count) ? op.count : 1
          if (['add_nodes', 'connect_nodes'].includes(op.kind)) mappedStats.added += n
          else if (['delete_nodes', 'disconnect_nodes'].includes(op.kind)) mappedStats.removed += n
          else mappedStats.updated += 1
        }
      }
      target = { ...target, ...(await slates.read(target.slateId)) }
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const owned = await ownedNotes(instance._id, target.slateId)
      const before = new Map([...owned].map(([id, row]) => [id, { ...row }]))
      const since = instance.lastRun?.revisionBySlate?.[target.slateId] ?? (target.fresh || target.mapped ? target.revision : -1)
      const events = await slates.events(target.slateId, since)
      const touched = touchedSince(events, target.slateId, since, principal.tokenId)
      const waiting = await slates.waiting(target.slateId, principal)
      const ghosts = slates.ghosts ? await slates.ghosts(target.slateId, principal).catch(() => []) : []
      const pendingBefore = new Set([...owned.values()].filter((r) => r.pending).map((r) => r.noteId))
      // each try reads its own copy of the rows (reconcile marks a person's notes on the map it gets)
      const rows = owned
      const reconcile = (restyle, allowRelayout) => {
        const owned = new Map([...rows].map(([id, row]) => [id, { ...row }]))
        return reconcileSlate({ desired, current: target.slate, owned, touched, waiting, ghosts, boards: target.boards, gone, prefix: manifest.idPrefix, instanceId: instance._id, slateId: target.slateId, source: sourceLine, now: new Date(clock()), restyle, allowRelayout })
      }
      let allowRelayout = true
      let result = reconcile(Infinity, allowRelayout)
      // A slate laid out again (it no longer read at fit-to-screen) moves every note of the recipe's
      // on it: when this run's budget has no room for that (even with new looks left for later), it
      // waits for a run that does.
      if (result.relayout && !budget.fits('ops', result.ops) && !budget.fits('ops', reconcile(0, true).ops)) {
        allowRelayout = false
        result = reconcile(Infinity, allowRelayout)
        log('info', 'layout_waits', `${desired.name}: laying it out again to read at fit-to-screen waits for a run with room in its budget.`)
      }
      // A new look for many notes already there (Living architecture's roles) is spread over runs: a
      // slate whose whole restyle does not fit what is left of the budget gets what the source changed,
      // as many new looks as fit (keeping a fifth of the budget for the slates after it), and the rest
      // on later runs.
      if (result.ops && result.stats.restyled && !budget.fits('ops', result.ops)) {
        const base = reconcile(0, allowRelayout)
        const room = budget.left().ops - base.ops - Math.floor(budget.limits.ops / 5)
        result = room > 0 ? reconcile(room, allowRelayout) : base
        log('info', 'restyle_deferred', `${desired.name}: ${result.stats.restyleDeferred} notes get their new look on a later run.`)
      }
      const kept = result.ownedUpdates.filter((r) => pendingBefore.has(r.noteId) && r.pending === false && r.owner === 'recipe').length
      if (result.ops) budget.spend('ops', result.ops)
      // direct: the status slate always; the recipe's own slates once the owner chose auto; a first
      // build too large to review as suggestions is saved as one undoable action (the person saw it in Preview).
      const ownSlate = Object.values(instance.slateMap || {}).includes(target.slateId)
      const large = !instance.firstRunKept && ownSlate && result.ops > FIRST_RUN_DIRECT_ITEMS
      const direct = statusSlate || target.mapped || savesDirectly(instance, target.slateId) || large
      if (large) log('info', 'first_run_direct', `${desired.name}: ${result.ops} changes are saved as one action you can undo.`)
      let revision = target.revision
      const changes = [...mappedChanges]
      let conflict = false
      try {
        if (presence && result.plans.length && !statusSlate) await presence.plan(principalFor(direct), { _id: target.slateId, shareId: target.shareId }, [result.stats.added ? `Adding ${result.stats.added}` : 'Updating', 'Connecting', 'Done'].slice(0, 3)).catch(() => {})
        for (const plan of result.plans) {
          const saved = await slates.apply(principalFor(direct), target.slateId, plan, revision, { runId: run._id })
          if (saved.outcome === 'saved') revision = saved.revision
          changes.push({ slateId: target.slateId, operationRunId: saved.operationRunId || null, actionId: saved.actionId || null, outcome: saved.outcome, ...(saved.notesUnchanged && { notesUnchanged: true }), ...(target.fresh && { made: true }) })
        }
      } catch (error) {
        if (error?.code !== 'slate_changed' || changes.length > mappedChanges.length) throw withSaved(error, changes)
        conflict = true
      }
      if (conflict) {
        if (attempt === 0) {
          log('info', 'slate_changed', `${desired.name} changed while the recipe worked; reading it again.`)
          target = { ...target, ...(await slates.read(target.slateId)) }
          continue
        }
        log('warn', 'slate_changed', `${desired.name} kept changing; it tries again next run.`)
        return mappedChanges.length ? { skipped: 'slate_changed', changes: mappedChanges } : null
      }
      const suggested = changes.some((c) => c.outcome === 'suggested')
      // Suggested, not saved: a new note's row waits (pending) until a person keeps it; a change to
      // one the recipe already keeps is not recorded, so a discarded suggestion is proposed again.
      const updates = []
      for (const row of result.ownedUpdates) {
        const prev = before.get(row.noteId)
        if (!prev) updates.push(suggested ? { ...row, pending: true } : row)
        else if (prev.owner !== row.owner || Boolean(prev.pending) !== Boolean(row.pending) || Boolean(prev.gone) !== Boolean(row.gone)) updates.push(suggested ? { ...row, hash: prev.hash } : row)
        else if (!suggested) updates.push(row)
      }
      await saveOwned(updates, suggested ? result.ownedRemovals.filter((id) => !before.has(id) || before.get(id).pending) : result.ownedRemovals, instance._id, target.slateId)
      // named for Undo this run's window: they stay (run-undo.mjs)
      if (result.comments.length) changes.push({ slateId: target.slateId, outcome: 'comment' })
      for (const comment of result.comments) await slates.comment(principal, target.slateId, comment.noteId, comment.text).catch(() => log('warn', 'comment_failed', 'A removal comment could not be added.'))
      // boards on the slate (team boards, timelines)
      const boardStats = { added: 0, updated: 0, removed: 0, keptByPerson: 0 }
      let refused = null
      for (const board of desired.boards || []) {
        let done
        try {
          done = await applyBoard({ instance, principal: principalFor(direct), slateId: target.slateId, board, log })
        } catch (error) {
          // one board that refuses its edits is left as it is; the slate's notes and its other boards stand
          if (!isRefusal(error)) throw withSaved(error, changes)
          refused = refused || refusalText(error)
          log('warn', 'board_refused', `The ${board.title || desired.name} board does not show the newest cards: it refused them (${refusalText(error).replace(/\.$/, '')}).`)
          continue
        }
        for (const key of Object.keys(boardStats)) boardStats[key] += done?.[key] || 0
        // (a board that does not show what the run wanted is never told as done)
        if (done?.behind) refused = refused || done.behind
      }
      if (boardStats.added + boardStats.updated + boardStats.removed > 0) changes.push({ slateId: target.slateId, outcome: 'board' })
      revisionBySlate[target.slateId] = revision
      const stats = { ...result.stats }
      for (const key of Object.keys(mappedStats)) stats[key] = (stats[key] || 0) + mappedStats[key]
      for (const key of Object.keys(boardStats)) stats[key] = (stats[key] || 0) + boardStats[key]
      // a first build saved directly (too large for suggestions) counts as kept: the person saw it in
      // Preview, and nothing waits on the slate to keep (what follows it starts; the ask is offered)
      return { slateId: target.slateId, shareId: target.shareId, stats, changes, kept: kept + (large && changes.some((c) => c.outcome === 'saved') ? 1 : 0), revision, roleKey: target.roleKey, name: desired.name, refused }
    }
    return null
  }

  /**
   * The recipe's own boards on one of its slates, as they stand: [{ key, cards: [{ key, lane, owner,
   * label }] }] by the recipe's keys (a card a person moved is owner 'person', in the lane they put it).
   * Cards and lanes the recipe does not keep are left out. null when the slate is not made yet.
   */
  async function boardStateOf(instance, role, key = '') {
    const slateId = slateIdOf(instance, role, key)
    if (!slateId || !slates.board) return null
    const rows = await store.notes.find({ instanceId: instance._id, slateId, kind: { $in: ['card', 'lane'] } }).toArray()
    const out = []
    for (const boardKey of [...new Set(rows.map((r) => r.boardKey).filter(Boolean))]) {
      const current = await slates.board(slateId, boardKey, instance._id)
      if (!current) continue
      const row = { key: boardKey }
      const owned = boardRows(rows, boardKey)
      const mineOn = (kind, id) => (owned.get(id)?.kind === kind ? owned.get(id) : null)
      const laneKeyOf = (id) => mineOn('lane', id)?.key?.replace(/^lane:/, '') ?? null
      // what people did since the last run counts now (reconcile records it after the run)
      const touched = await boardTouched(instance, slateId, current, owned)
      const cards = []
      for (const card of current.cards || []) {
        const mine = mineOn('card', card.id)
        if (!mine || mine.gone) continue
        const owner = mine.owner === 'person' || takesOwnership(touched.get(card.id)) ? 'person' : 'recipe'
        cards.push({ key: mine.key.replace(/^card:/, ''), lane: laneKeyOf(card.laneId), owner, label: card.label })
      }
      out.push({ key: row.key.replace(/^board:/, ''), cards })
    }
    return out
  }

  /** The slate's log to its end, oldest first; null where it cannot be read whole (it proves nothing then). */
  async function wholeLog(slateId) {
    const log = []
    for (let n = 0; n < LOG_READS; n += 1) {
      const part = await slates.events(slateId, log.at(-1)?.revision ?? -1)
      if (!part.length) return log
      log.push(...part)
    }
    return null
  }

  /** Whether the slate's first board is one this recipe put there: the last to put a board in that place, or take one off, was its token. */
  const putByRecipe = (log, instance) => log?.findLast((row) => row.fields?.includes('creative'))?.actor?.tokenId === recipeTokenId(instance._id)

  /** The recipe lets go of a board (its row, and the rows of its cards and lanes): the next one it adds is new to it. */
  async function letGo(instance, slateId, boardKey) {
    await store.notes.deleteMany({ instanceId: instance._id, slateId, boardKey, kind: { $in: ['card', 'lane'] } })
    await store.notes.deleteMany({ instanceId: instance._id, slateId, key: boardKey, kind: 'board' })
  }

  /**
   * The board to go on with, or null for a new one. Two are let go of:
   * - the slate's first board, when somebody put another in its place since the last run (its id is given again) and no card of the
   *   recipe stands on it: theirs;
   * - one that refuses the recipe's columns, so that the library's sample cards stood there instead of the recipe's (until 2.101.1).
   *   It is taken off (kept for Undo) only when it is the very board the recipe put there, holds exactly the samples and was never
   *   changed. Any doubt: it stays, and the new one is beside it.
   */
  async function ownBoard({ instance, principal, slateId, board, boardKey, current, log }) {
    const row = await store.notes.findOne({ instanceId: instance._id, slateId, kind: 'board', key: boardKey })
    if (!row) return current
    const kept = await store.notes.find({ instanceId: instance._id, slateId, kind: { $in: ['card', 'lane'] }, boardKey }).toArray()
    const first = current.boardId === MAIN_BOARD
    if (first && kept.length && !kept.some((k) => k.kind === 'card' && current.cards.some((c) => c.id === k.noteId && (!k.wrote || k.wrote.label === c.label)))) {
      const since = instance.lastRun?.revisionBySlate?.[slateId] ?? -1
      const put = (await slates.events(slateId, since)).filter((e) => e.fields?.includes('creative'))
      if (put.length && !putByRecipe(put, instance)) {
        await letGo(instance, slateId, boardKey)
        log('info', 'board_theirs', 'The earlier board has cards of your own and is left alone. The recipe\'s cards are on a new board beside it.')
        return null
      }
    }
    if (!row.hash || boardThatHolds(row.hash) === row.hash || kept.length) return current // (kept: it took the recipe's cards)
    const put = !first || putByRecipe(await wholeLog(slateId), instance)
    const samples = put ? await slates.samplesOn(slateId, current.boardId, row.hash) : 'other'
    const off = samples === 'same' && current.revision === 0
    if (off) await slates.takeBoard(principal, slateId, current.boardId, current.slateRevision)
    await letGo(instance, slateId, boardKey)
    if (off) log('info', 'board_replaced', `The ${board.title || 'board'} board held only example cards. A new one with your cards is in its place.`)
    else if (samples !== 'other') log('info', 'board_beside', 'Your cards are on a new board. The earlier one held example cards; you can delete it.')
    else log('info', 'board_theirs', 'The earlier board has cards of your own and is left alone. The recipe\'s cards are on a new board beside it.')
    return null
  }

  /** The rows of one board, by card or lane id. Two of one id (a run that stopped between two saves): the newer. */
  const boardRows = (rows, boardKey) => new Map(rows.filter((r) => r.boardKey === boardKey).sort((a, b) => new Date(a.updated ?? 0) - new Date(b.updated ?? 0)).map((r) => [r.noteId, r]))

  /** What others did to a board's cards since the last run: what the cards say now, and for the slate's first board its log. → as touchedSince */
  async function boardTouched(instance, slateId, current, owned, desired) {
    const touched = changedByPeople(current, owned, desired)
    if (current.boardId !== MAIN_BOARD) return touched // (the log names no card of a further board, and its ids are other cards' there)
    const since = instance.lastRun?.revisionBySlate?.[slateId] ?? -1
    // (what was done to a card before the board was read that the recipe's own then came on, was done to another of that number)
    const later = (row, id) => !(Number.isInteger(owned.get(id)?.drawnAt) && owned.get(id).drawnAt >= row.revision)
    const log = (await slates.events(slateId, since)).map((row) => ({ ...row, properties: (row.properties || []).filter(([id]) => later(row, id)), moves: (row.moves || []).filter((move) => later(row, move.card || move.cardId || move.id)) }))
    for (const [id, props] of touchedSince(log, slateId, since, recipeTokenId(instance._id))) touched.set(id, new Set([...(touched.get(id) || []), ...props]))
    return touched
  }

  /**
   * Who the board's cards without a row are: until 2.101.1 a new card that took the number of one taken away lost its row, so a full
   * board ended with none and stood still. The slate's log says it (cardsByLog); what it cannot tell is 'before' on a board no run
   * has gone over since, else a person's. A log that cannot be read to its end proves nothing. → Map<cardId, 'recipe' | 'person' | 'before'>
   */
  async function strayCards(instance, slateId, current, owned, board, goneOver) {
    const cards = (current.cards || []).filter((c) => !owned.has(c.id))
    const words = new Set((board.cards || []).map((c) => boardText(c.label)))
    if (!cards.length || (goneOver && !cards.some((c) => words.has(c.label)))) return new Map()
    const log = current.boardId === MAIN_BOARD ? await wholeLog(slateId) : []
    const known = cardsByLog(log || [], recipeTokenId(instance._id))
    return new Map(cards.map((c) => [c.id, known.get(c.id) ?? (log && !goneOver ? 'before' : 'person')]))
  }

  /**
   * One board brought up to date. A card is changed, moved or taken away only when the recipe has its row on this very board, the
   * card still says and stands as the recipe left it, and the board is as it was read; somebody saved in between: read again.
   */
  async function applyBoard(input) {
    for (let attempt = 0; attempt < BOARD_READS; attempt += 1) {
      try {
        return await applyBoardAsRead(input)
      } catch (error) {
        if (error?.code !== 'slate_changed') throw error
      }
    }
    const said = `The ${input.board.title || 'board'} board kept changing while the recipe worked: it is left as it is, and the next run tries again.`
    input.log('warn', 'board_changing', said)
    return { behind: said }
  }

  async function applyBoardAsRead({ instance, principal, slateId, board: asked, log }) {
    const { board, together } = fitLanes(asked)
    if (together.length) log('info', 'board_columns', `The ${board.title || 'board'} board holds ${board.lanes.length} columns: ${together.join(', ')} are together in Other.`)
    const boardKey = `board:${board.key}`
    let current = await slates.board(slateId, boardKey, instance._id)
    if (current) current = await ownBoard({ instance, principal, slateId, board, boardKey, current, log })
    if (!current) {
      // (a board somebody deleted: what the recipe knew of its cards is of that board)
      await letGo(instance, slateId, boardKey)
      await slates.addBoard(principal, slateId, { key: boardKey, component: boardThatHolds(board.component), title: board.title, instanceId: instance._id })
      current = await slates.board(slateId, boardKey, instance._id)
      if (!current) {
        log('warn', 'board_missing', `The ${board.title} board could not be added.`)
        return null
      }
    }
    const rows = await store.notes.find({ instanceId: instance._id, slateId, kind: { $in: ['card', 'lane'] }, boardKey }).toArray()
    const owned = boardRows(rows, boardKey)
    const boardRow = await store.notes.findOne({ instanceId: instance._id, slateId, kind: 'board', key: boardKey })
    const standing = new Map((current.cards || []).map((c) => [c.id, c]))
    const touched = await boardTouched(instance, slateId, current, owned, board)
    // a card a person moved, and then wrote on or put an own one in the place of, is not the recipe's to follow again (reclaim)
    for (const [id, row] of owned) if (row.kind === 'card' && row.owner === 'person' && ['label', '*'].some((p) => touched.get(id)?.has(p))) owned.set(id, { ...row, personProps: [...new Set([...(row.personProps || []), 'label'])] })
    const strays = await strayCards(instance, slateId, current, owned, board, Boolean(boardRow?.cardsKept))
    const result = reconcileBoard({ desired: board, current, owned, touched, strays, instanceId: instance._id, slateId, now: new Date(clock()) })
    if (result.capped) {
      const others = [...standing.keys()].filter((id) => (owned.get(id) || result.ownedUpdates.find((row) => row.noteId === id))?.owner !== 'recipe' && strays.get(id) !== 'recipe').length
      log('warn', 'board_full', `The ${board.title || 'board'} board is full: ${result.capped} new ${result.capped === 1 ? 'card waits' : 'cards wait'} (the oldest left out; a board holds ${BOARD_CARD_LIMIT}).${others ? ` ${others === 1 ? '1 card there is' : `${others} cards there are`} not this recipe's to take away.` : ''}`)
    }
    const updates = new Map(result.ownedUpdates.map((row) => [row.noteId, row]))
    for (const [id, row] of new Map([...owned, ...updates])) {
      if (row.kind !== 'card' || row.gone) continue
      const card = standing.get(id)
      // a card a person took away is remembered by its key: the board gives its number to the next card
      if (row.owner === 'person' && !card && !id.startsWith('gone:')) updates.set(id, { ...row, _id: boardItemRowId(instance._id, slateId, boardKey, `gone:${row.key}`), noteId: `gone:${row.key}`, personProps: [...new Set([...(row.personProps || []), 'deleted'])] })
      // an older row learns once what its card says
      else if (row.owner === 'recipe' && card && !row.wrote) updates.set(id, { ...row, wrote: { label: card.label, lane: card.laneId } })
    }
    const wanted = new Map((board.cards || []).map((c) => [`card:${c.key}`, { label: boardText(c.label), hash: cardHash(boardText(c.label), c.lane) }]))
    /** The rows of the edits made (rest: those that were not): each written over an older one with its number, never deleted after it. */
    const saveRows = async (made, rest = []) => {
      const after = made.length ? (await slates.board(slateId, boardKey, instance._id)) || current : current
      const laneIdOf = (lane) => (after.lanes.find((l) => l.id === lane) || after.lanes.find((l) => l.label === lane))?.id ?? null
      const open = new Set(rest.map((e) => (e.kind.endsWith('_lane') ? e.lane : e.card)).filter(Boolean))
      const done = [...updates].filter(([id]) => !open.has(id))
      const laneOf = new Map(made.filter((e) => e.kind === 'add_card').map((e) => [e.key, e.lane]))
      const added = matchNewItems(made, current, after).map((item) => ({
        _id: boardItemRowId(instance._id, slateId, boardKey, item.id), instanceId: instance._id, slateId, noteId: item.id, key: item.key, kind: item.kind, owner: 'recipe', personProps: [],
        ...(item.kind === 'card' ? { hash: wanted.get(item.key)?.hash, wrote: { label: wanted.get(item.key)?.label, lane: laneOf.get(item.key) }, drawnAt: current.slateRevision ?? null } : { hash: contentHash(item.key) }),
        gone: false, pending: false, updated: new Date(clock()),
      }))
      const out = [...done.map(([, row]) => row), ...added]
      await saveOwned(out.map((row) => ({ ...row, boardKey, ...(row.wrote && { wrote: { ...row.wrote, lane: laneIdOf(row.wrote.lane) } }) })), [], instance._id, slateId)
      const over = new Set([...done.map(([id]) => id), ...added.map((row) => row.noteId), ...result.ownedRemovals.filter((id) => !open.has(id))])
      const kept = new Set(out.map((row) => row._id))
      for (const row of rows) if (over.has(row.noteId) && !kept.has(row._id)) await store.notes.deleteOne({ _id: row._id })
    }
    let revision = current.revision
    let sent = 0
    try {
      for (let start = 0; start < result.edits.length; start += 50) {
        const part = result.edits.slice(start, start + 50)
        revision = await slates.boardEdits(principal, slateId, current.boardId, part.map(({ key: _key, ...edit }) => edit), revision)
        sent = start + part.length
      }
    } catch (error) {
      // the parts already saved keep their cards (so a later run does not add them twice)
      if (sent) await saveRows(result.edits.slice(0, sent), result.edits.slice(sent))
      throw error
    }
    await saveRows(result.edits)
    if (boardRow && !boardRow.cardsKept) await store.notes.updateOne({ _id: boardRow._id }, { $set: { cardsKept: true } })
    // (more cards wanted than a board holds is the recipe's own choice of the newest; a place somebody else's card has is not)
    return { ...result.stats, ...(result.capped > Math.max(0, wanted.size - BOARD_CARD_LIMIT) && { behind: 'board_full' }) }
  }

  /**
   * Runs one claimed run to its end and records it (queue.finish). Never throws: a failure is the
   * run's outcome. → { state, preview?, result }
   */
  async function runOne({ run, instance }) {
    const started = clock()
    const log = []
    const say = (level, code, msg) => {
      if (log.length < limits.logLines) log.push(logLine(clock(), level, code, msg))
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(Object.assign(new Error('The run took longer than 10 minutes.'), { code: 'timeout' })), limits.runMs)
    const beat = setInterval(() => { // per-pod: the lease heartbeat of a run this server took
      queue.heartbeat(run._id).then((ok) => {
        if (!ok) controller.abort(Object.assign(new Error('The run was canceled.'), { code: 'cancelled' }))
      }).catch(() => {})
    }, limits.heartbeatMs)
    const entry = recipeFor(instance)
    const finish = (outcome) => queue.finish(run._id, outcome)
    // what this run saved so far: a run that fails partway keeps it on its record (it can be undone)
    const progress = { changes: [], writes: [] }
    try {
      if (!entry) {
        await stopInstance(instance, 'paused', 'unknown_recipe', run)
        return { state: (await finish({ state: 'skipped', skippedReason: 'paused', log: [logLine(clock(), 'warn', 'unknown_recipe', 'This server does not carry that recipe.')] })).state }
      }
      const { manifest } = entry
      const skip = await switchesSay(instance, run)
      if (skip) return { state: (await finish({ state: 'skipped', skippedReason: skip, log: [logLine(clock(), 'info', skip, 'Recipes are paused or off here.')] })).state }
      try {
        await checkAccess(instance)
      } catch (error) {
        if (!(error instanceof AccessLost)) throw error
        if (run.mode !== 'preview') await stopInstance(instance, 'blocked_access', 'access', run)
        return { state: (await finish({ state: 'skipped', skippedReason: 'blocked_access', log: [logLine(clock(), 'warn', error.code, error.message)] })).state }
      }
      // (an action the meter refused to start: { refused } for a recipe that draws without its agent, metering.mjs)
      const outcome = await withAI(instance, (action) => execute({ run, instance, manifest, recipe: entry, signal: controller.signal, say, log, progress, refusedBy: action?.refused || null }), { made: () => progress.changes.length > 0 || progress.writes.some((write) => write.state !== 'refused') })
      if (run.mode === 'preview') {
        await finish({ state: outcome.state, stats: outcome.stats, log, skippedReason: outcome.skippedReason || null, note: runNote(log) })
        return { state: outcome.state, preview: outcome.preview, wouldWrite: outcome.wouldWrite || [], note: runNote(log) }
      }
      const finished = await finish({ state: outcome.state, stats: outcome.stats, changes: outcome.changes, writes: outcome.writes, log, skippedReason: outcome.skippedReason || null, revisionBySlate: outcome.revisionBySlate, cursor: outcome.cursor, note: runNote(log) })
      await afterRun({ instance, manifest, run, outcome, finished, startedAt: started })
      return { state: finished.state, result: outcome }
    } catch (error) {
      const aborted = controller.signal.aborted
      const reasonCode = aborted ? controller.signal.reason?.code || 'timeout' : null
      // the meter's refusal (a Meteor.Error: its code on error.error, not error.code) keeps its code and its words
      const refusal = aborted ? null : meterRefusal(error)
      const err = aborted ? { name: 'Error', status: null, code: reasonCode } : refusal && !error?.code ? { name: 'Error', status: 402, code: refusal.code } : error
      if (error instanceof SignInNeeded && run.mode !== 'preview') await stopInstance(instance, 'needs_sign_in', 'sign_in', run)
      if (error?.name === 'GrantRevoked' && run.mode !== 'preview') await stopInstance(instance, 'paused', 'grant_revoked', run)
      // the vendor says why it cannot go on for its person (vendors/github/access.mjs): paused, not tried again
      if (error?.pauseReason && !aborted && run.mode !== 'preview') {
        const code = String(error.pauseReason).slice(0, 60)
        const done = await finish({ state: 'failed', log: [...log, logLine(clock(), 'warn', code, error.message)], error: { name: 'Error', status: 403, code }, retryable: false, changes: progress.changes, note: { text: error.message } })
        await stopInstance(instance, 'paused', code, run)
        return { state: done.state, error: { name: 'Error', status: 403, code } }
      }
      if (error instanceof RunStopped) {
        if (error.reason === 'blocked_access') await stopInstance(instance, 'blocked_access', 'access', run)
        const done = await finish({ state: 'skipped', skippedReason: error.reason, log: [...log, logLine(clock(), 'warn', error.reason, error.message)] })
        return { state: done.state }
      }
      // The meter refused the agent for want of credits (credits-pause.mjs): trying again on the next push or schedule
      // only fails again, so the first such failure pauses the recipe, with one notification; it resumes on its own
      // once credits are back (next month, a top-up, its person's own key), or when the person presses Resume.
      if (!aborted && run.mode !== 'preview' && isOutOfCredits(error)) {
        const code = String(error.error).slice(0, 60)
        const done = await finish({ state: 'failed', log: [...log, logLine(clock(), 'warn', 'out_of_credits', CREDITS_WORDS.paused)], error: { name: 'Error', status: 402, code }, retryable: false, changes: progress.changes })
        await stopInstance(instance, 'paused', CREDITS_REASON, run)
        await emitSafe({ type: 'run.failed', instance, run, data: { name: 'Error', status: 402, code } })
        return { state: done.state, error: { name: 'Error', status: 402, code } }
      }
      if (error instanceof InterceptFailed) {
        const done = await finish({ state: 'skipped', skippedReason: error.skippedReason, log: [...log, logLine(clock(), 'warn', error.skippedReason, error.message)] })
        return { state: done.state }
      }
      // The server log keeps where an unexpected failure came from (a stack: code paths, never content).
      if (!aborted && !(error instanceof SignInNeeded) && !Number.isInteger(error?.status)) deps.onUnexpected?.(error, { runId: run._id, recipeId: instance.recipeId })
      if (refusal) say('warn', 'agent_refused', `The agent could not start: ${refusal.message || 'no agent requests are left'}. Add your own key or top up.`)
      // an error that names its reason for people (error.forPeople: a repository the GitHub App cannot read) says it
      say('error', err?.code || 'failed', error instanceof SignInNeeded || error?.forPeople ? error.message : aborted ? (reasonCode === 'cancelled' ? 'The run was canceled.' : 'The run took longer than 10 minutes.') : 'The run failed.')
      const retryable = run.mode !== 'preview' && !(error instanceof SignInNeeded) && reasonCode !== 'cancelled' && (aborted || isRetryable(error))
      // (a preview's own note, first pass or out of time, is not why it failed: review of e53437fb6)
      const helps = runNote(log)
      const finished = await finish({ state: reasonCode === 'cancelled' ? 'cancelled' : 'failed', log, error: err, retryable, changes: progress.changes, note: (helps?.action !== 'preview' && helps) || (error?.forPeople ? { text: error.message, action: error.action || null } : null) })
      if (finished.paused) {
        await emitSafe({ type: 'recipe.paused', instance, run, data: { reason: 'failures', by: null } })
        await audit({ action: 'recipe.paused', instance, details: { instanceId: instance._id, reason: 'failures' } })
        await notify(instance.ownerId, { code: 'recipe_failures', instanceId: instance._id, projectId: instance.projectId, text: `${instance.name} stopped after 3 failed runs in a row.` }).catch(() => {})
        await tellOwner(instance, 'failures')
      }
      if (finished.state === 'failed') await emitSafe({ type: 'run.failed', instance, run, data: { name: String(err?.name || 'Error').slice(0, 60), status: Number.isInteger(err?.status) ? err.status : null, code: String(err?.code || 'failed').slice(0, 60) } })
      return { state: finished.state, error: err }
    } finally {
      clearTimeout(timer)
      clearInterval(beat)
      if (presence?.end) await presence.end(run._id, 'done').catch(() => {})
    }
  }

  // A row from before role-keys.mjs: its maps are stored again the way they are read now, once.
  async function keepKeys(instance) {
    const set = {}
    for (const field of ['slateMap', 'placedIn']) if (fromBefore(instance[field])) set[field] = asStored(byRoleKey(instance[field]))
    if (!Object.keys(set).length) return
    await store.instances.updateOne({ _id: instance._id }, { $set: set })
    Object.assign(instance, set)
  }

  // Sync to GitHub: each source's yes to a public repository as its recipe holds it now, never the keeper's own copy (a cloud
  // connected since is not covered, and a refresh of the copy can have failed). A source whose recipe is gone is left out.
  // cloudMaps: the slates mapped by hand that hold what runs in a cloud, and whether they wait for a yes (public-gate.mjs).
  async function withYesNow(instance) {
    const { config } = instance
    const sources = []
    for (const { confirmedPublic: _yes, clouds: _clouds, ...source } of Array.isArray(config?.sources) ? config.sources : []) {
      const now = await publicGate.sourceNow(source.instanceId, config.repo)
      if (now) sources.push({ ...source, ...now })
    }
    const maps = await publicGate.mapsNow(instance)
    // (what was said yes to there: each slate, and the clouds on it)
    const said = [...new Set(publicGate.yesesOf(instance).filter((yes) => yes.repo === config?.repo).flatMap((yes) => [`slate:${yes.shareId}`, ...yes.clouds]))].sort()
    return { ...config, ...(config?.sources && { sources }), ...(maps.size && { cloudMaps: Object.fromEntries(maps) }), ...(said.length && { cloudYes: said }) }
  }

  async function execute({ run, instance, manifest, recipe, signal, say, log, progress = { changes: [], writes: [] }, refusedBy = null }) {
    await keepKeys(instance)
    const syncs = manifest.id === 'github-mermaid-sync'
    if (syncs && publicGate) instance.config = await withYesNow(instance)
    const budget = createBudget(budgetLimits(manifest.cost.class, budgetOverrides()))
    let partial = null
    const principal = recipePrincipal(instance, run._id, manifest)
    const vendorSessions = await openVendors(instance, manifest, signal, budget, { told: run.mode === 'preview' ? null : (clouds) => cloudsRead(instance, clouds) })
    // (the request feature AI control routes it by: the manifest's own agent feature, else recipes)
    // a preview asks its agent for at most limits.previewAgentMs from its start: it answers while its person waits
    const startedAt = run.startedAt ? new Date(run.startedAt).getTime() : clock()
    const deadline = run.mode === 'preview' ? startedAt + (limits.previewAgentMs ?? RECIPE_LIMITS.previewAgentMs) : null
    const ai = createRecipeAI({ instance, recipeId: manifest.id, budget, complete, prompts, signal, claimUse, requestFeature: recipeFeature(manifest), onRefused: (code) => { partial = partial || (code === 'budget' ? 'budget' : 'ai_refused') }, log: say, refusedBy, deadline, now: clock })
    const { ctx, log: recipeLog, emitted, cursor, cursorChanged } = createRecipeContext({
      instance, run, manifest, signal, clock, budget, vendors: vendorSessions, ai, store, quarantine,
      readSlate: async (role, key = '') => {
        if (role && typeof role === 'object') return readProjectSlate(instance, role, { preview: run.mode === 'preview', principal })
        const id = slateIdOf(instance, role, key)
        return id ? slates.read(id) : null
      },
      mermaid: (slateId, options) => slates.mermaid?.(slateId, options) ?? null,
      boardState: (role, key = '') => boardStateOf(instance, role, key),
      project: {
        // (forAll: what a recipe lists goes onto a slate the whole project reads)
        listSlates: async ({ folders = true } = {}) => (await projects.listSlates(instance.projectId, { folders, userId: instance.ownerId, forAll: true })).map(({ _id, shareId, name, lastSaved, projectId }) => ({ _id, shareId, name, lastSaved, projectId, url: `${origin()}/canvas/${shareId}` })),
        recipes: async () => (await store.instances.find({ projectId: instance.projectId }, { limit: 100 }).toArray()).map((r) => ({ id: r._id, name: r.name, agentName: recipeFor(r)?.manifest?.agentName || r.name, slateMap: byRoleKey(r.slateMap) })),
      },
    })
    let answer
    try {
      answer = await abortable(Promise.resolve().then(() => (reader ? reader.run(recipe, ctx, { person: instance.ownerId }) : recipe.run(ctx))), signal)
    } catch (error) {
      if (!(error instanceof BudgetExceeded)) throw error
      throw Object.assign(new Error('The recipe used its budget before it had anything to show.'), { name: 'BudgetExceeded', code: 'budget' })
    } finally {
      log.push(...recipeLog.slice(0, Math.max(0, limits.logLines - log.length)))
    }
    let desired = answer?.desired
    if (!validDesired(desired)) throw Object.assign(new Error('The recipe answered no desired slates.'), { name: 'RecipeAnswer', code: 'bad_answer' })
    if (desired.partial) partial = partial || 'budget'
    desired = { ...desired, slates: desired.slates.filter((s) => s.role !== STATUS_ROLE && manifest.outputs.some((o) => o.role === s.role)) }
    if (intercepts && manifest.intercepts.includes('graph.ready')) {
      const patch = await intercepts.call('graph.ready', { instance, run, data: { slates: desired.slates.map((s) => ({ role: s.role, key: s.key, nodes: s.graph?.nodes.length || 0, edges: s.graph?.edges.length || 0 })) }, signal })
      if (patch) desired = applyGraphPatch(desired, patch)
    }
    if (intercepts && manifest.intercepts.includes('output.ready')) {
      const notes = await intercepts.call('output.ready', { instance, run, data: { slates: desired.slates.map((s) => ({ role: s.role, key: s.key })) }, signal })
      if (notes) desired = applyOutputNotes(desired, notes)
    }
    const stats = { vendorCalls: 0, tokensIn: 0, tokensOut: 0, ops: 0, added: 0, updated: 0, removed: 0, keptByPerson: 0, slatesChanged: [] }
    const finalize = (extra) => Object.assign(stats, budget.used, extra)

    // Links a recipe names as { url } or { slate: { role, key } } (one of its own slates) become the
    // address a note carries. Every slate of the run that links to another of its slates is made first
    // (empty, in its folder), so links down to a part's slate and up its breadcrumb resolve on the first
    // run, whatever the order. A preview makes no slate: there a link to a slate not made yet is linkSoon.
    // The preview and the run resolve links on this one path, so Preview shows what Turn on saves
    // (DOGFOOD-ARCH-1, 2026-12-05: links were resolved only after the preview had returned, so the engine
    // refused every { url } link with invalid_operation_plan and the wizard's Preview failed for every repo).
    const linksSlates = (d) => [...(d.graph?.nodes || []), ...(d.notes || []), ...(d.boards || []).flatMap((b) => b.cards || [])].some((item) => item?.link?.slate?.role)
    const named = new Set()
    for (const d of desired.slates) for (const item of [...(d.graph?.nodes || []), ...(d.notes || [])]) if (item?.link?.slate?.role) named.add(item.link.slate.key ? `${item.link.slate.role}/${item.link.slate.key}` : item.link.slate.role)
    if (run.mode !== 'preview' && desired.slates.some(linksSlates)) {
      for (const d of desired.slates) {
        if (d.slateId || !(d.graph || d.notes || d.boards) || !named.has(roleKeyOf(d))) continue
        if (signal.aborted) throw signal.reason
        await slateFor(instance, d, { create: true })
      }
    }
    const shareIdOf = new Map()
    const linkOf = async (link) => {
      if (!link || typeof link === 'string') return link || null
      if (typeof link.url === 'string') return link.url
      if (link.slate?.role) {
        const slateId = slateIdOf(instance, link.slate.role, link.slate.key)
        if (!slateId) return null
        if (!shareIdOf.has(slateId)) shareIdOf.set(slateId, (await slates.read(slateId))?.shareId || null)
        return shareIdOf.get(slateId) ? `${origin()}/canvas/${shareIdOf.get(slateId)}` : null
      }
      return null
    }
    // (a link to a slate not made yet still sizes its note for the link badge it will get: linkSoon)
    const withLinks = async (items) => Promise.all((items || []).map(async (item) => {
      if (item?.link === undefined) return item
      const link = await linkOf(item.link)
      return { ...item, link, ...(!link && item.link?.slate && { linkSoon: true }) }
    }))
    desired = {
      ...desired,
      slates: await Promise.all(desired.slates.map(async (d) => ({
        ...d,
        ...(d.graph && { graph: { ...d.graph, nodes: await withLinks(d.graph.nodes) } }),
        ...(d.notes && { notes: await withLinks(d.notes) }),
        ...(d.boards && { boards: await Promise.all(d.boards.map(async (b) => ({ ...b, cards: await withLinks(b.cards) }))) }),
      }))),
    }

    if (run.mode === 'preview') {
      const preview = []
      // (one plan at a time: others are answered between them)
      const applied = async (slate, plans) => {
        for (const plan of plans || []) {
          await new Promise((resolve) => { setImmediate(resolve) })
          slate = slates.applyPreview(slate, plan)
        }
        return slate
      }
      for (const entryDesired of desired.slates) {
        const target = await slateFor(instance, entryDesired, { create: false })
        if (!target || target.checking) continue
        let slate = target.mapped ? await applied(target.slate, entryDesired.plans) : target.slate
        const owned = target.slateId ? await ownedNotes(instance._id, target.slateId) : new Map()
        const result = reconcileSlate({ desired: entryDesired, current: slate, owned, prefix: manifest.idPrefix, instanceId: instance._id, slateId: target.slateId || 'preview', now: new Date(clock()) })
        slate = await applied(slate, result.plans)
        // counts: what the slate will hold (notes, connectors, cards: the wizard's captions) and what this
        // run changes on it (added, updated, removed). The run's change counts alone read "Empty for now"
        // under every card (PROD 2026-12-06, Living architecture's 24 slates).
        preview.push({ role: entryDesired.role, key: entryDesired.key || '', name: entryDesired.name, slate, counts: { ...result.stats, ...slateCounts(slate, entryDesired) } })
        for (const key of ['added', 'updated', 'removed', 'keptByPerson']) stats[key] += result.stats[key]
      }
      finalize({})
      // What it would change outside Slatebox, as words only: nothing is posted, no card is made.
      const wouldWrite = (answer.writes || []).slice(0, 20).map((w) => ({ kind: w.kind, target: targetLine(w.target || {}), text: String(w.body?.text || '').slice(0, 300) }))
      return { state: partial ? 'partial' : 'done', stats, preview, wouldWrite, skippedReason: null }
    }

    // A mapped slate with plans that cannot take them (agents paused on it): nothing is saved or sent
    // and the cursor stays, so the import is read again on a run after people resume agents there.
    for (const entryDesired of desired.slates) {
      if (!entryDesired.slateId || !entryDesired.plans?.length) continue
      const target = await mappedTarget(instance, entryDesired)
      if (target && (await slates.paused(target.slateId))) {
        say('warn', 'agents_paused', `${target.name || 'A synced slate'}: people paused agents on it, so the file's changes wait.`)
        finalize({})
        return { state: 'skipped', stats, changes: [], writes: [], changed: [], emitted: [], revisionBySlate: instance.lastRun?.revisionBySlate || {}, cursor: undefined, skippedReason: 'agents_paused', summary: '' }
      }
    }
    const revisionBySlate = { ...(instance.lastRun?.revisionBySlate || {}) }
    const changes = progress.changes
    const changed = []
    let keptAny = 0
    let skippedSlate = false
    const sourceLine = String(answer.source || answer.summary || manifest.label).slice(0, 80)
    for (const entryDesired of desired.slates) {
      if (signal.aborted) throw signal.reason
      await stillAllowed(instance, run)
      const roleKey = roleKeyOf(entryDesired)
      let done
      try {
        done = await applySlate({ instance, manifest, run, principal, desired: entryDesired, gone: desired.gone?.[roleKey] || null, sourceLine, log: say, budget, revisionBySlate })
      } catch (error) {
        if (error?.savedChanges) changes.push(...error.savedChanges)
        if (!isRefusal(error)) throw error
        // one slate that refuses: skipped and named; the run goes on and ends partial
        say('warn', 'slate_refused', `${String(entryDesired.name || roleKey || 'A slate').slice(0, 60)} was skipped: ${refusalText(error)}`)
        partial = partial || 'refused'
        continue
      }
      if (!done || done.skipped) {
        if (done?.changes) changes.push(...done.changes)
        skippedSlate = true
        continue
      }
      changes.push(...done.changes)
      if (done.refused) partial = partial || 'refused'
      keptAny += done.kept || 0
      // Where the slate sits for nested-slate navigation: the slate above it and its level.
      if (slates.setPlace && done.slateId && (entryDesired.up || entryDesired.level)) {
        const upId = entryDesired.up?.role ? slateIdOf(instance, entryDesired.up.role, entryDesired.up.key) : null
        const upShare = upId ? (shareIdOf.has(upId) ? shareIdOf.get(upId) : (await slates.read(upId))?.shareId || null) : null
        await slates.setPlace(done.slateId, { up: upShare, level: typeof entryDesired.level === 'string' ? entryDesired.level.slice(0, 40) : null })
          .catch((error) => say('warn', 'place_failed', `The slate's place in the trail could not be saved (${error?.message || 'error'}).`))
      }
      if (done.stats) {
        for (const key of ['added', 'updated', 'removed', 'keptByPerson']) stats[key] += done.stats[key] || 0
        if ((done.stats.added || 0) + (done.stats.updated || 0) + (done.stats.removed || 0) > 0) {
          stats.slatesChanged.push(done.slateId)
          changed.push(done)
        }
      }
    }
    await settlePlaces(instance, say, (instance.config?.repos || []).map((r) => String(r).split('/').pop()).join(', '))
    await retireSlates(instance, manifest, desired, say)
    if (run.mode !== 'preview') await shareByLink(instance, cursorChanged() ? cursor() : instance.cursor, say)
    // The owner kept the first run's suggestions: "Apply future updates automatically" is offered.
    if (keptAny && !instance.firstRunKept) {
      await setInstance(instance._id, { firstRunKept: true })
      instance.firstRunKept = true
    }
    // Outside Slatebox. Waiting cards the recipe says are stale go first (answer.retire: write keys).
    if (Array.isArray(answer.retire) && answer.retire.length && permissions.retire) await permissions.retire(instance, answer.retire, run)
    // A write may name one of the recipe's slates to link (body.slateRef { role, key }): it is given
    // that slate's address (body.slateUrl), now that this run has made or kept the slate.
    const slateUrlOf = async (ref) => {
      if (!ref || typeof ref.role !== 'string') return null
      const slateId = slateIdOf(instance, ref.role, ref.key)
      const shareId = slateId ? (await slates.read(slateId))?.shareId : null
      return shareId && origin() ? `${origin()}/canvas/${shareId}` : null
    }
    const writes = progress.writes
    const refusedFiles = []
    for (const proposed of (answer.writes || []).slice(0, 20)) {
      if (signal.aborted) throw signal.reason
      await stillAllowed(instance, run)
      const { slateRef, ...rest } = proposed?.body && typeof proposed.body === 'object' ? proposed.body : {}
      const slateUrl = slateRef ? await slateUrlOf(slateRef) : null
      const write = slateRef ? { ...proposed, body: { ...rest, ...(slateUrl && { slateUrl }) } } : proposed
      const intercept = intercepts
        ? (w) => intercepts.call('writeback.proposed', { instance, run, data: { kind: w.kind, target: w.target, decision: w.decision }, signal })
        : null
      const done = await permissions.perform(instance, write, run, { signal, intercept })
      if (done) writes.push(done)
      if (GOES_ON.includes(done?.reason)) {
        partial = partial || 'refused'
        const msg = `${write.target.repo}: ${REPO_SYNC_ERRORS[done.reason].words}`
        if (!log.some((l) => l.msg === msg)) say('warn', done.reason, msg)
      }
      if (done?.state === 'refused' && Array.isArray(write.body?.files)) refusedFiles.push(...write.body.files.map((f) => f?.path).filter((p) => typeof p === 'string'))
    }
    // Diagrams as code without sources (Living architecture's, hand-mapped slates): what a refused write
    // carried is not remembered as written. A file it took out is offered again, a page or document
    // written again, a diagram's last proposal dropped (2026-12-06 dogfood, Slatebox/slatebox#86: one
    // pull request of more than 40 files was refused, and the eight files it took out stayed for good).
    if (instance.recipeId === 'github-mermaid-sync' && !(instance.config?.sources || []).length && refusedFiles.length && cursorChanged()) {
      const c = cursor()
      for (const path of refusedFiles) {
        if (c.removed?.[path] === true) delete c.removed[path]
        if (c.docs?.[path] && c.docs[path] !== 'person') delete c.docs[path]
        if (c.files?.[path]?.proposed?.length) c.files[path] = { ...c.files[path], proposed: c.files[path].proposed.slice(0, -1) }
      }
    }
    // Sync to GitHub (a keeper with sources): a write GitHub or a hard limit refused is a failed sync
    // (it counts toward the keeper's pause and its status says why), and nothing this run offered is
    // remembered as written; files still waiting for permission are offered again next time.
    if (instance.recipeId === 'github-mermaid-sync' && (instance.config?.sources || []).length) {
      // where its person may not write now, it goes on and offers the files again: no failed sync
      const stopped = writes.some((w) => GOES_ON.includes(w.reason))
      const refused = writes.find((w) => w.state === 'refused' && !GOES_ON.includes(w.reason))
      if (refused) {
        const code = String(refused.reason || 'sync_refused').slice(0, 60)
        throw Object.assign(new Error(REPO_SYNC_ERRORS[code]?.words || 'GitHub refused the sync.'), { status: 409, code, forPeople: true })
      }
      const waiting = [...writes.flatMap((w) => w.waiting || []), ...(stopped ? refusedFiles : [])]
      if (waiting.length && cursorChanged()) {
        const c = cursor()
        for (const path of waiting) {
          if (c.docs) delete c.docs[path]
          if (c.written) delete c.written[path]
          // a file it took out that is still waiting is taken out again next time
          if (c.removed?.[path] === true) delete c.removed[path]
          // a diagram's last proposal never went: offered again
          if (c.files?.[path]?.proposed?.length) c.files[path] = { ...c.files[path], proposed: c.files[path].proposed.slice(0, -1) }
        }
      }
    }
    finalize({})
    const state = partial ? 'partial' : skippedSlate && !changes.length ? 'skipped' : 'done'
    return {
      state, stats, changes, writes, changed, emitted, revisionBySlate,
      cursor: cursorChanged() ? cursor() : undefined,
      skippedReason: state === 'skipped' ? 'slate_changed' : null,
      summary: String(answer.summary || '').slice(0, 200),
    }
  }

  // Living architecture's "Anyone with the link can view the architecture": each of its slates' own Share
  // settings follow it (public-view.mjs linkSharingPlan), on every run, so slates made before follow too.
  async function shareByLink(instance, runCursor, say) {
    if (!slates.setLinkSharing) return
    const plan = linkSharingPlan({ ...instance, cursor: runCursor || instance.cursor }, clock())
    if (!plan.length) return
    const opened = { ...(instance.linkOpened || {}) }
    let changed = 0
    for (const { slateId, open } of plan) {
      try {
        const done = await slates.setLinkSharing(slateId, { open })
        if (open && done) opened[slateId] = true
        if (!open) delete opened[slateId]
        if (done) changed += 1
      } catch (error) {
        say('warn', 'link_sharing_failed', `A slate's link sharing could not be set (${error?.message || 'error'}).`)
      }
    }
    if (JSON.stringify(opened) !== JSON.stringify(instance.linkOpened || {})) {
      await setInstance(instance._id, { linkOpened: opened })
      instance.linkOpened = opened
    }
    if (changed) say('info', 'link_sharing', `${changed} slate${changed === 1 ? '' : 's'}: link sharing set from "Anyone with the link can view the architecture".`)
  }

  // After the run is recorded: the status slate, the webhooks and the activity log.
  async function afterRun({ instance, manifest, run, outcome, finished }) {
    const fresh = (await store.instances.findOne({ _id: instance._id })) || instance
    const lastRun = await store.runs.findOne({ _id: run._id })
    try {
      // (the slates of the project's own list)
      const listed = new Set((await projects.listSlates(instance.projectId, { folders: true, userId: instance.ownerId, forAll: true })).map((row) => row._id))
      const slateRows = []
      for (const [roleKey, slateId] of Object.entries(byRoleKey(fresh.slateMap))) {
        if (roleKey === STATUS_ROLE || !listed.has(slateId)) continue
        const read = await slates.read(slateId)
        if (read) slateRows.push({ name: read.name || roleKey, shareId: read.shareId })
      }
      const cards = await store.cards.find({ instanceId: instance._id, state: 'waiting' }, { limit: STATUS_LIMITS.cards }).toArray()
      const cardCount = await store.cards.countDocuments({ instanceId: instance._id, state: 'waiting' })
      // its latest runs (the status slate draws a few and counts the rest)
      const runs = await store.runs.find({ instanceId: instance._id, state: { $in: ['done', 'partial', 'failed', 'skipped'] } }, { sort: { created: -1 }, limit: STATUS_LIMITS.runs }).toArray()
      const runCount = await store.runs.countDocuments({ instanceId: instance._id, state: { $in: ['done', 'partial', 'failed', 'skipped'] } })
      const desired = statusDesired({ instance: fresh, manifest, ownerFirstName: await firstName(instance.ownerId), lastRun, runs, runCount, slates: slateRows, slateCount: slateRows.length, cards, cardCount, origin: origin(), tz: fresh.triggers?.find((t) => t.tz)?.tz || 'UTC' })
      const budget = createBudget({ vendorCalls: 0, tokensIn: 0, tokensOut: 0, ops: 2000 })
      await applySlate({ instance: fresh, manifest, run, principal: recipePrincipal(fresh, run._id, manifest), desired, gone: null, sourceLine: 'the recipe', log: () => {}, budget, revisionBySlate: {}, statusSlate: true })
    } catch {
      // the status slate is a courtesy: a run's result stands without it
    }
    // (asked about the slates each event names too: sight.mjs)
    const naming = (changed) => (changed.length ? { ...run, slates: [...(run.slates || []), ...changed.map((one) => one.shareId)] } : run)
    await emitSafe({ type: 'run.finished', instance, run: naming(outcome.changed || []), data: { state: finished.state, durationMs: Math.max(0, clock() - new Date(lastRun?.startedAt || clock()).getTime()), stats: pickStats(outcome.stats), slatesChanged: outcome.stats.slatesChanged } })
    for (const done of outcome.changed || []) {
      await emitSafe({ type: 'slate.updated', instance, run: naming([done]), data: { slateId: done.slateId, shareId: done.shareId, url: `${origin()}/canvas/${done.shareId}`, added: done.stats.added || 0, updated: done.stats.updated || 0, removed: done.stats.removed || 0 } })
      if (slates.mermaidHash) {
        const after = await slates.mermaidHash(done.slateId).catch(() => null)
        if (after) await emitSafe({ type: 'diagram.changed', instance, run: naming([done]), data: { slateId: done.slateId, shareId: done.shareId, before: instance.lastRun?.mermaidBySlate?.[done.slateId] ?? null, after, mermaidUrl: `${origin()}/slates/${done.shareId}.mmd` } })
      }
    }
    for (const event of outcome.emitted || []) await emitSafe({ type: event.type, instance, run, data: event.data, manifest })
    await audit({ action: 'recipe.run', instance, coalesce: true, details: { instanceId: instance._id, recipeId: instance.recipeId, runId: run._id, outcome: finished.state, count: outcome.stats.slatesChanged.length } })
    // Its first run done: its person hears where its slates are ("Living architecture made 9 slates in
    // Living architecture."), not only when it stops or fails (the install wizard shows it too).
    if (!instance.lastRun && ['done', 'partial'].includes(finished.state)) {
      const made = Object.keys(fresh.slateMap || {}).filter((role) => role !== STATUS_ROLE).length
      const where = await Promise.resolve(projects?.get?.(instance.projectId)).then((p) => p?.name || null).catch(() => null)
      const text = `${instance.name} made ${made} ${made === 1 ? 'slate' : 'slates'}${where ? ` in ${where}` : ''}.`
      await notify(instance.ownerId, { code: 'recipe_first_run', instanceId: instance._id, projectId: instance.projectId, text }).catch(() => {})
    }
    // what follows this recipe's slates (Living architecture's Diagrams as code, service.mjs
    // refreshCompanions) is brought up to date first, so the runs below find a new slate in its list
    if (deps.onRunDone) await Promise.resolve().then(() => deps.onRunDone(fresh)).catch(() => {})
    await afterEvents({ instance, run, outcome }).catch(() => {})
  }

  // The project's recipes that run after this one's events (recipe_event), on a slate this run saved
  // that is in their sync map: one run each, at once, named after this run (so never twice). Each such
  // run counts one more hop from the run that started the chain: past MAX_RECIPE_HOPS none is queued,
  // and this run's notes say why (recipes never loop on each other's events).
  async function afterEvents({ instance, run, outcome }) {
    const types = new Set((outcome.emitted || []).map((e) => e.type))
    const saved = (outcome.changed || []).filter((c) => c.shareId && (c.changes || []).some((x) => x.outcome === 'saved')).map((c) => c.shareId)
    // Sync to GitHub: any run that saved a slate tells the keepers it syncs through (recipe.updated)
    if (saved.length && instance.repoSync?.on) types.add('recipe.updated')
    if (!types.size || !saved.length) return
    const hop = nextHop(run.trigger)
    const rows = await store.instances.find({ $or: [{ projectId: instance.projectId }, { sourceIds: instance._id }], state: 'active', watchSlates: { $in: saved } }, { limit: 50 }).toArray()
    for (const other of rows) {
      if (other._id === instance._id) continue
      const spec = (other.triggers || []).find((t) => t.kind === 'recipe_event' && types.has(t.event))
      if (!spec) continue
      if (hop === null) {
        await store.runs.updateOne({ _id: run._id }, { $push: { log: logLine(clock(), 'warn', 'hop_limit', `${other.name} was not started: recipes run at most ${MAX_RECIPE_HOPS} in a row on each other's changes.`) } })
        continue
      }
      const shareIds = saved.filter((id) => (other.watchSlates || []).includes(id))
      // a trigger that waits for more (a Sync to GitHub keeper's recipe.updated: two recipes after one push make one sync)
      if (Number.isInteger(spec.debounceMs) && spec.debounceMs > 0 && queue.trigger) {
        await queue.trigger(other._id, { kind: 'recipe_event', event: spec.event, from: instance._id, fromRun: run._id, shareIds, hop }, { debounceMs: spec.debounceMs })
        continue
      }
      await queue.enqueue(other, { kind: 'recipe_event', event: spec.event, from: instance._id, fromRun: run._id, shareIds, hop }, { id: `${other._id}:re:${run._id}` })
    }
  }

  /**
   * Whether a person kept any of this recipe's suggestions: a note it suggested (its row still
   * pending) that is a real note on its slate now. The next run records it (firstRunKept); a person
   * asked "Apply future updates automatically?" right after Keep all is answered from this.
   */
  async function keptSuggestions(instance) {
    const rows = await store.notes.find({ instanceId: instance._id, pending: true }, { limit: 2000 }).toArray()
    const bySlate = new Map()
    for (const row of rows) {
      if (!bySlate.has(row.slateId)) bySlate.set(row.slateId, new Set())
      bySlate.get(row.slateId).add(row.noteId)
    }
    for (const [slateId, ids] of bySlate) {
      const read = await slates.read(slateId).catch(() => null)
      if ((read?.slate?.nodes || []).some((node) => ids.has(node?.options?.id ?? node?.id))) return true
    }
    return false
  }

  return { runOne, execute, applySlate, stopInstance, keptSuggestions }
}

const pickStats = (s = {}) => ({ vendorCalls: s.vendorCalls || 0, tokensIn: s.tokensIn || 0, tokensOut: s.tokensOut || 0, ops: s.ops || 0, added: s.added || 0, updated: s.updated || 0, removed: s.removed || 0, keptByPerson: s.keptByPerson || 0 })

function abortable(promise, signal) {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(signal.reason)
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason)
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then((value) => {
      signal.removeEventListener('abort', onAbort)
      resolve(value)
    }, (error) => {
      signal.removeEventListener('abort', onAbort)
      reject(error)
    })
  })
}

function reasonText(reason) {
  return {
    access: 'the person it runs for no longer has access to the project. A manager can take it over.',
    sign_in: 'sign in to the integration again, then resume it.',
    failures: 'it failed 3 times in a row.',
    grant_revoked: 'a permission it used was taken back.',
    admin: 'an administrator paused every recipe on this server.',
    unknown_recipe: 'this server does not carry that recipe.',
    uninstalled: 'the app was removed from the integration.',
    connect_github: 'connect GitHub again and it goes on.',
    repo_access: 'the person it runs for can\'t open one of its repositories on GitHub. A manager who can may take it over.',
    permissions_changed: 'the integration\'s permissions changed.',
    credits: 'it is out of agent credits. Add your own key or top up; it starts again on its own when credits are back.',
  }[reason] || 'it was paused.'
}
