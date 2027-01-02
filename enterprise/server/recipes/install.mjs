// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The recipe install wizard's server side (/recipes/install/:key, enterprise/client/recipes/install):
// one record per person per setup in progress (recipeInstalls, gone 7 days after its last change),
// read and changed only by its own person (anyone else's reads as not there), and the steps that make
// things: the project and the draft are made at Preview (so leaving earlier leaves nothing behind),
// Turn on writes the same fields recipes.update and recipes.activate always have. Which steps a
// recipe shows is the pure plan (enterprise/common/recipes/install-plan.mjs).
//
// No stray projects (owner, 2026-12-07: an empty second "Living architecture: code" left in the sidebar by
// a setup never turned on): a project the wizard makes is a starter (web/app/server/projects/core.mjs),
// hidden from the person's projects until Turn on keeps it, deleted when the setup is left, and swept
// after a day while still untouched. A second setup of a recipe for what an earlier one already reads
// offers that one ("You already have ... Open it"); any other new project never takes a name the person
// already has (the repository it reads goes after the recipe's name).
//
// A vendor's sign-in comes back here: GitHub's install screen carries the install's id in Slatebox's
// signed state (vendors/github/routes.mjs), Slack and Linear carry the wizard's address on their
// sign-in flow (signin.mjs returnTo); backFor / returnTo answer that address only for the install's
// own person.
import { saidMark } from './public-gate.mjs'
import { cloudsOf, defaultRepoSync, normalizeRepoSync, repoSyncBlock, yesCoversClouds } from '../../common/recipes/repo-sync.mjs'
import { shownSync } from '../../common/recipes/manifest.mjs'
import { randomBytes } from 'node:crypto'
import { RECIPES_OFF } from '../../common/recipes/words.mjs'
import { isValidTimeZone } from '../../common/recipes/cron.mjs'
import { describeSpec } from '/imports/api/common/recipe-spec.mjs'
import { recipeTemplate } from '/imports/api/common/recipe-templates.mjs'
import { INSTALL_ID, INSTALL_KEY, accessWords, currentStep, defaultOptions, defaultPicks, filesIn, installBlock, installPlan, listedPicker, picksDone, pickerOf, triggersFor, vendorsFor, wizardPath, withFiles, VENDOR_NAMES } from '../../common/recipes/install-plan.mjs'
import { RecipeRefused, defaultName } from './service.mjs'
import { presetCreate } from './library.mjs'
import { RETENTION } from './store.mjs'

export const INSTALL_TTL_MS = RETENTION.installDays * 86400 * 1000
const GONE = 'That setup is not there any more. Start it again.'
const BUILTIN_ITEM = 'builtin-recipe-'
const refuse = (status, code, message, details) => {
  throw new RecipeRefused(status, code, message, details)
}

/** A new install id: 128 random bits, base64url (22 characters). */
export const newInstallId = (random = randomBytes) => random(16).toString('base64url')

/** At most this many setups in progress per person: starting another forgets the oldest. */
export const MAX_OPEN_INSTALLS = 20
// sizes: a drafted spec, one pick (a list of files or slates), all the picks together
const MAX_SPEC = 24000
const MAX_PICK = 8000
const MAX_PICKS = 24000
const size = (v) => { try { return JSON.stringify(v).length } catch { return Infinity } }
const clean = (value, max = 200) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max)
const isPick = (v) => size(v) <= MAX_PICK && (typeof v === 'string' ? v.length <= 300 : Array.isArray(v) && v.length <= 50 && v.every((x) => (typeof x === 'string' && x.length <= 300) || (x && typeof x === 'object' && !Array.isArray(x))))
const isOption = (v) => ['boolean', 'number', 'string'].includes(typeof v) || (v && typeof v === 'object' && JSON.stringify(v).length <= 4000)

/**
 * deps: {
 *   installs                the recipeInstalls collection (findOne, find, insertOne, updateOne, deleteOne, deleteMany)
 *   service                 the recipes service (service.mjs): create, update, preview, turnOnInstalled, get, draft, hooksAdd
 *   recipeFor, catalog()    the built-ins (manifests)
 *   switches                { serverOff, installEnabled }
 *   connected(userId, vendor) → boolean
 *   connectUrl(userId, vendor, { installId }) → GitHub's install screen carrying the install (or null)
 *   pickerOptions(userId, picker, projectId) → [{ value, label }]
 *   fileNames(userId, ids) → { [id]: name }, the person's own Google files by their name now
 *   roleFor(userId, projectId), projectName(projectId)
 *   createProject(principal, name) → projectId   (a starter: hidden until settleProject, gone at discardProject)
 *   settleProject(projectId)                   the project is the person's now (Turn on)
 *   discardProject(principal, projectId) → boolean   the setup was left: its project goes while untouched
 *   projectNames(userId) → [name]               the projects the person owns (a new one never repeats a name)
 *   installedFor(userId, recipeId) → [{ projectId, projectName, config }]   that recipe of theirs, turned on
 *   libraryItem(principal, itemId) → { itemId, version, title, spec } | null
 *   forkLibrary(principal, { itemId, projectId, name }) → { instanceId }
 *   slatesOf(instanceId) → [{ name, shareId }]   (the slates it keeps, for "Your slates are ready"; null when it can't be told)
 *   projectSlates(projectId) → number            (slates in a project and its folders: an empty draft project is used again)
 *   isGuest(userId) → boolean
 *   clock, random (bytes)
 * }
 */
export function createInstallService(deps) {
  const { installs, service, recipeFor, catalog, switches, clock = Date.now, connected = async () => false, connectUrl = async () => null, pickerOptions = async () => [], fileNames = async () => ({}), roleFor, projectName = async () => null, createProject, libraryItem = async () => null, forkLibrary = null, slatesOf = async () => [], projectSlates = null, isGuest = async () => false, settleProject = async () => false, discardProject = async () => false, projectNames = async () => [], installedFor = async () => [] } = deps
  const random = deps.random || randomBytes
  const builtinIds = () => new Set(catalog().map((m) => m.id))
  const now = () => new Date(clock())
  // what a yes to a public repository is for: the clouds these picks draw, with their projects, subscriptions and accounts
  const cloudsIn = async (principal, config) => (service.cloudsIn ? service.cloudsIn(principal, config) : cloudsOf({ config }))
  const RANK = { viewer: 1, commenter: 2, editor: 3, manager: 4, owner: 5 }

  async function requireOn() {
    if ((await switches.serverOff()) || !(await switches.installEnabled())) refuse(409, 'recipes_off', RECIPES_OFF)
  }
  async function person(principal) {
    if (principal?.kind !== 'person' || !principal.userId) refuse(403, 'session_required', 'Sign in to Slatebox to set up a recipe.')
    if (await isGuest(principal.userId)) refuse(401, 'sign_in_needed', 'Make an account or sign in to set up a recipe: it runs for you, with your own connections.')
  }
  async function editorOf(principal, projectId) {
    const role = typeof projectId === 'string' ? await roleFor(principal.userId, projectId) : null
    if (!role) refuse(404, 'not_found', 'That project is not there, or it is not shared with you.')
    if ((RANK[role] || 0) < RANK.editor) refuse(403, 'forbidden', 'Only editors of a project can add recipes to it. Put it in another project.')
  }
  // Someone else's install, or one past its 7 days, reads exactly as a missing one.
  async function load(principal, installId) {
    const doc = typeof installId === 'string' && INSTALL_ID.test(installId) ? await installs.findOne({ _id: installId }) : null
    if (!doc || doc.userId !== principal.userId || clock() - new Date(doc.updatedAt).getTime() > INSTALL_TTL_MS) refuse(404, 'not_found', GONE)
    if (doc.picks) doc.picks = withFiles(manifestOf(doc), doc.picks)
    return doc
  }
  const save = async (doc, set) => {
    const next = { ...set, updatedAt: now() }
    await installs.updateOne({ _id: doc._id }, { $set: next })
    return Object.assign(doc, next)
  }

  /** The recipe a record installs: a built-in's manifest, or a recipe built from words compiled from its draft. */
  function manifestOf(doc) {
    if (!doc.recipeId) return null
    if (doc.recipeId === 'custom') return doc.draftSpec ? recipeFor({ recipeId: 'custom', spec: doc.draftSpec })?.manifest || null : null
    return recipeFor({ recipeId: doc.recipeId })?.manifest || null
  }
  const configOf = (doc) => ({ ...(doc.options || {}), ...(doc.picks || {}) })

  /**
   * What a key installs: a built-in (github-architecture, or its library item builtin-recipe-…, which
   * brings its preset), a library item (its spec: a built-in's preset, or a recipe built from words),
   * new (built from words in the wizard), or pick (choose one first).
   */
  async function resolveKey(principal, key) {
    if (key === 'new' || key === 'pick') return { key, recipeId: null }
    const ids = builtinIds()
    if (ids.has(key)) return { key, recipeId: key, libraryItemId: null }
    if (key.startsWith(BUILTIN_ITEM) && ids.has(key.slice(BUILTIN_ITEM.length))) return { key, recipeId: key.slice(BUILTIN_ITEM.length), libraryItemId: key }
    const item = await libraryItem(principal, key).catch(() => null)
    const spec = item?.spec
    if (!spec) refuse(404, 'unknown_recipe', 'There is no such recipe.')
    if (spec.engine && spec.engine !== 'custom') {
      if (!ids.has(spec.engine)) refuse(404, 'unknown_recipe', 'This server does not carry that recipe.')
      return { key, recipeId: spec.engine, libraryItemId: item.itemId, libraryVersion: item.version ?? null, title: clean(item.title, 120) || null, preset: spec.preset || null }
    }
    return { key, recipeId: 'custom', libraryItemId: item.itemId, libraryVersion: item.version ?? null, title: clean(item.title, 120) || null, draftSpec: spec }
  }

  // The settings a built-in starts with: its library preset (a schedule, a board kind), then the wizard's own presets.
  function startingOptions(manifest, recipeId, preset) {
    const fromTemplate = preset || recipeTemplate(recipeId)?.spec?.preset || null
    const made = manifest && fromTemplate ? presetCreate(manifest, fromTemplate).config : {}
    return { ...made, ...defaultOptions(manifest) }
  }

  async function connectionsOf(userId, manifest, config, repoSync = null) {
    const out = {}
    for (const vendor of vendorsFor(manifest, config, repoSync)) out[vendor] = Boolean(await Promise.resolve(connected(userId, vendor)).catch(() => false))
    return out
  }

  /** The wizard's view of an install: the recipe, the plan and where each step stands. Picks it can make are made. */
  async function view(principal, doc) {
    const manifest = manifestOf(doc)
    let config = configOf(doc)
    const links = manifest ? await connectionsOf(principal.userId, manifest, config, syncOf(doc, manifest)) : {}
    const updates = {}
    if (manifest && Object.values(links).some((c) => !c) && !doc.connectSeen) updates.connectSeen = true
    // the picks a connection offers, ticked by the recipe's rules (all repositories up to its limit, the one channel)
    const block = manifest ? installBlock(manifest, { name: doc.draftSpec?.name }) : null
    const choices = {}
    if (manifest && !doc.instanceId) {
      for (const key of block.picks) {
        const picker = listedPicker(pickerOf(manifest.configSchema.properties[key]))
        if (!picker || picker === 'slates' || doc.picks?.[key] !== undefined) continue
        const vendor = picker === 'repos' ? 'github' : picker === 'channels' ? 'slack' : 'linear'
        if (links[vendor] === false) continue
        choices[key] = await Promise.resolve(pickerOptions(principal.userId, picker, doc.where?.projectId || null)).catch(() => [])
      }
      const ticked = defaultPicks(manifest, choices, doc.picks || {})
      if (Object.keys(ticked).length) updates.picks = { ...(doc.picks || {}), ...ticked }
    }
    if (Object.keys(updates).length) await save(doc, updates)
    config = configOf(doc)
    const sync = manifest ? syncOf(doc, manifest) : null
    const shownClouds = sync ? await cloudsIn(principal, config) : []
    const plan = installPlan(manifest, {
      key: doc.key, signedIn: true, connected: links, connectSeen: Boolean(doc.connectSeen), whereProjectId: doc.projectId || doc.where?.projectId || null,
      optionsSeen: Boolean(doc.optionsSeen), config, previewed: Boolean(doc.previewedAt), on: Boolean(doc.onAt), repoSync: sync, syncSeen: Boolean(doc.syncSeen),
    })
    const connect = []
    for (const [vendor, isConnected] of Object.entries(links)) {
      // GitHub's install screen, back to this setup: Connect while not connected, "Add repos on GitHub" after
      const url = vendor === 'github' ? await Promise.resolve(connectUrl(principal.userId, 'github', { installId: doc._id })).catch(() => null) : null
      connect.push({ vendor, name: VENDOR_NAMES[vendor] || vendor, connected: isConnected, access: accessWords(manifest, vendor), ...(url && { url }) })
    }
    const whereId = doc.projectId || doc.where?.projectId || null
    const files = filesIn(manifest, doc.picks)
    return {
      installId: doc._id, key: doc.key, path: wizardPath(doc.key, { i: doc._id }),
      recipe: manifest
        ? {
          id: manifest.id, label: doc.draftSpec?.name || manifest.label, summary: doc.draftSpec?.summary || manifest.summary || '', agentName: manifest.agentName,
          integration: manifest.integration, outputs: (manifest.outputs || []).map((o) => ({ role: o.role, name: o.name, kind: o.kind })), configSchema: manifest.configSchema,
          inbound: triggersFor(manifest, true).some((t) => t.kind === 'inbound'), install: block, ...shownSync(manifest),
          ...(doc.draftSpec && { card: describeSpec(doc.draftSpec) }),
        }
        : null,
      draft: doc.recipeId === 'custom' ? { words: doc.draftWords || '', problems: doc.draftProblems || [] } : null,
      where: { projectId: whereId, projectName: whereId ? await Promise.resolve(projectName(whereId)).catch(() => null) : null, newName: doc.where?.newName || block?.projectName || null, locked: Boolean(doc.projectId) },
      picks: doc.picks || {}, ...(files.length && { fileNames: await Promise.resolve(fileNames(principal.userId, files)).catch(() => ({})) }), options: doc.options || {}, updates: doc.updates !== false, applyAuto: doc.applyAuto !== false, ...(doc.confirmPublic && { confirmPublic: true }), ...(doc.confirmDefaultBranch && { confirmDefaultBranch: true }),
      connect, plan, step: currentStep(plan),
      // Sync to GitHub (the sync step): off by default; Living architecture: code starts it on, each repository it reads
      repoSync: sync, ...(shownClouds.length && { confirmSaid: saidMark(shownClouds) }), syncSeen: Boolean(doc.syncSeen), ...(doc.repoSyncError && { repoSyncError: doc.repoSyncError }),
      projectId: doc.projectId || null, instanceId: doc.instanceId || null, previewed: Boolean(doc.previewedAt), on: Boolean(doc.onAt), runId: doc.runId || null,
      ...(doc.onAt && doc.instanceId && { slates: await Promise.resolve(slatesOf(doc.instanceId)).catch(() => null) }),
    }
  }

  async function adopt(principal, doc, resolved) {
    const manifest = manifestOf({ ...doc, ...resolved })
    const options = manifest ? startingOptions(manifest, resolved.recipeId, resolved.preset) : {}
    return save(doc, {
      key: doc.key === 'pick' ? 'pick' : resolved.key, recipeId: resolved.recipeId ?? null, libraryItemId: resolved.libraryItemId ?? null, libraryVersion: resolved.libraryVersion ?? null,
      title: resolved.title ?? null, draftSpec: resolved.draftSpec ?? doc.draftSpec ?? null, picks: {}, options, connectSeen: false, optionsSeen: false, previewedAt: null,
    })
  }

  // The setup's Sync to GitHub: what the person chose, else the recipe's start (Living architecture: code's
  // keepInRepo default maps to on, each repository it reads); null for the keeper itself.
  function syncOf(doc, manifest) {
    if (!repoSyncBlock(manifest).offered) return null
    if (doc.repoSync) return doc.repoSync
    const start = defaultRepoSync(manifest, { name: doc.draftSpec?.name || doc.title || manifest.label })
    const keep = manifest.install?.defaults?.keepInRepo === true && doc.options?.keepInRepo !== false
    return keep ? { ...start, on: true, repo: '@read' } : start
  }
  function checkedSync(manifest, given, doc) {
    const { value, problems } = normalizeRepoSync(given, manifest, { name: doc.draftSpec?.name || doc.title || manifest.label, current: doc.repoSync || null })
    // in the wizard a repository may still be missing while sync is on: Turn on asks for it
    const real = problems.filter((p) => p !== 'Pick a repository.')
    if (real.length) refuse(400, 'bad_repo_sync', real[0], { problems: real })
    return value
  }

  const api = {
    /**
     * Starts a setup. key: a built-in's id, a library item's id, new (words or a drafted spec) or pick;
     * projectId: where it goes (an editor's project); instanceId: a draft already in a project
     * (Finish setting up: its own install, made once); config: what a drafted spec already picked (only
     * its picks are kept). → the view
     */
    async start(principal, { key, projectId = null, words = null, spec = null, config = null, instanceId = null, repoSync = null } = {}) {
      await requireOn()
      await person(principal)
      if (spec !== null && spec !== undefined && size(spec) > MAX_SPEC) refuse(400, 'bad_spec', 'That recipe is too long. Describe it again, more briefly.')
      if (instanceId) return api.forDraft(principal, instanceId)
      if (typeof key !== 'string' || !INSTALL_KEY.test(key)) refuse(400, 'invalid_request', 'Name the recipe to set up.')
      if (projectId) await editorOf(principal, projectId)
      await makeRoom(principal.userId)
      const resolved = await resolveKey(principal, key)
      const doc = {
        _id: newInstallId(random), userId: principal.userId, key, recipeId: resolved.recipeId ?? null,
        libraryItemId: resolved.libraryItemId ?? null, libraryVersion: resolved.libraryVersion ?? null, title: resolved.title ?? null,
        draftWords: key === 'new' ? clean(words, 2000) || null : null, draftSpec: resolved.draftSpec ?? null, draftProblems: [],
        where: { projectId: projectId || null, newName: null }, picks: {}, options: {}, updates: true, applyAuto: true, connectSeen: false, optionsSeen: false,
        projectId: null, instanceId: null, previewedAt: null, onAt: null, runId: null, createdAt: now(), updatedAt: now(),
      }
      // a recipe drafted already (Ask Slatebox, Make this a recipe): its spec comes along, and its picks
      if (key === 'new' && spec && typeof spec === 'object') {
        doc.recipeId = 'custom'
        doc.draftSpec = spec
        const drafted = manifestOf(doc)
        if (!drafted) refuse(400, 'bad_spec', 'That recipe does not check. Describe it again.')
        doc.picks = picksFrom(drafted, config, doc.draftSpec?.name)
      }
      const manifest = manifestOf(doc)
      if (manifest) doc.options = startingOptions(manifest, doc.recipeId, resolved.preset)
      // a drafted recipe's Sync to GitHub (recipes.draft's repoSync) comes along, checked
      if (manifest && repoSync && typeof repoSync === 'object') doc.repoSync = checkedSync(manifest, repoSync, doc)
      await installs.insertOne(doc)
      return view(principal, doc)
    },

    /** "Finish setting up" on a draft card: that draft's own install (made once), at the step it waits on. */
    async forDraft(principal, instanceId) {
      const { recipe } = await service.get(principal, instanceId)
      if (!recipe.mine) refuse(403, 'not_owner', 'Only the person this recipe runs for can finish setting it up.')
      if (recipe.state !== 'draft') refuse(409, 'already_on', 'This recipe is already on.')
      const had = await installs.findOne({ userId: principal.userId, instanceId })
      if (had && clock() - new Date(had.updatedAt).getTime() <= INSTALL_TTL_MS) return view(principal, had)
      await makeRoom(principal.userId)
      const manifest = recipe.spec ? recipeFor({ recipeId: 'custom', spec: recipe.spec })?.manifest : recipeFor({ recipeId: recipe.recipeId })?.manifest
      const block = manifest ? installBlock(manifest) : { picks: [] }
      const picks = Object.fromEntries(Object.entries(recipe.config || {}).filter(([k]) => block.picks.includes(k)))
      const options = Object.fromEntries(Object.entries(recipe.config || {}).filter(([k]) => !block.picks.includes(k)))
      const doc = {
        _id: newInstallId(random), userId: principal.userId, key: recipe.spec ? (recipe.libraryItemId || 'new') : recipe.recipeId, recipeId: recipe.spec ? 'custom' : recipe.recipeId,
        libraryItemId: recipe.libraryItemId || null, libraryVersion: recipe.libraryVersion ?? null, title: recipe.name, draftWords: null, draftSpec: recipe.spec || null, draftProblems: [],
        where: { projectId: recipe.projectId, newName: null }, picks, options: { ...(manifest ? defaultOptions(manifest) : {}), ...options }, updates: true, applyAuto: true, connectSeen: false, optionsSeen: false,
        projectId: recipe.projectId, instanceId, previewedAt: null, onAt: null, runId: null, createdAt: now(), updatedAt: now(),
      }
      await installs.insertOne(doc)
      return view(principal, doc)
    },

    async get(principal, { installId }) {
      await requireOn()
      return view(principal, await load(principal, installId))
    },

    /**
     * Changes what the setup says: recipe (pick: which one), where ({ projectId } or { newName }), picks,
     * options, updates (the triggers switch), applyAuto. Each is checked against the recipe; a change
     * after the preview asks for the preview again.
     */
    async set(principal, { installId, patch = {} } = {}) {
      await requireOn()
      const doc = await load(principal, installId)
      if (doc.onAt) refuse(409, 'already_on', 'This recipe is on already. Change it in its Settings.')
      if (patch.recipe !== undefined) {
        if (doc.key !== 'pick' || doc.instanceId) refuse(400, 'invalid_request', 'This setup is for one recipe already.')
        if (typeof patch.recipe !== 'string' || !INSTALL_KEY.test(patch.recipe) || ['new', 'pick'].includes(patch.recipe)) refuse(400, 'invalid_request', 'Pick a recipe.')
        await adopt(principal, doc, await resolveKey(principal, patch.recipe))
      }
      const manifest = manifestOf(doc)
      const set = {}
      if (patch.where !== undefined) {
        if (doc.projectId) refuse(409, 'locked', 'It has its project already: it was made when you saw the preview.')
        const where = patch.where && typeof patch.where === 'object' ? patch.where : {}
        if (where.projectId) await editorOf(principal, where.projectId)
        set.where = { projectId: where.projectId || null, newName: where.projectId ? null : clean(where.newName, 80) || null }
      }
      if (patch.picks !== undefined) {
        if (!manifest) refuse(400, 'invalid_request', 'Pick or describe the recipe first.')
        const block = installBlock(manifest, { name: doc.draftSpec?.name })
        const picks = patch.picks && typeof patch.picks === 'object' ? patch.picks : {}
        for (const [key, value] of Object.entries(picks)) {
          if (!block.picks.includes(key)) refuse(400, 'bad_config', 'This recipe has no such choice.', { pointer: `/${key}` })
          if (value !== null && !isPick(value)) refuse(400, 'bad_config', 'Choose from the list.', { pointer: `/${key}` })
        }
        set.picks = withFiles(manifest, Object.fromEntries(Object.entries({ ...(doc.picks || {}), ...picks }).filter(([, v]) => v !== null)))
        if (size(set.picks) > MAX_PICKS) refuse(400, 'bad_config', 'That is too much to choose at once.')
      }
      if (patch.options !== undefined) {
        if (!manifest) refuse(400, 'invalid_request', 'Pick or describe the recipe first.')
        const block = installBlock(manifest)
        const props = manifest.configSchema.properties
        const options = patch.options && typeof patch.options === 'object' ? patch.options : {}
        for (const [key, value] of Object.entries(options)) {
          // what Slatebox keeps for itself (a companion's followed slates) is never set here
          if (!props[key] || block.picks.includes(key) || key === 'followed') refuse(400, 'bad_config', 'This recipe has no such setting.', { pointer: `/${key}` })
          if (value !== null && !isOption(value)) refuse(400, 'bad_config', 'That setting takes another kind of value.', { pointer: `/${key}` })
        }
        set.options = Object.fromEntries(Object.entries({ ...(doc.options || {}), ...options }).filter(([, v]) => v !== null))
      }
      if (patch.updates !== undefined) set.updates = Boolean(patch.updates)
      // its options were shown (Options' Show what it makes sends them, and the updates switch)
      if (patch.options !== undefined || patch.updates !== undefined) set.optionsSeen = true
      if (patch.tz !== undefined) set.tz = typeof patch.tz === 'string' && isValidTimeZone(patch.tz) ? patch.tz : 'UTC'
      if (patch.applyAuto !== undefined) set.applyAuto = Boolean(patch.applyAuto)
      // the sync step: its choice (checked), seen once; the person's yes to a public repository or the default branch
      if (patch.repoSync !== undefined) {
        if (!manifest) refuse(400, 'invalid_request', 'Pick or describe the recipe first.')
        set.repoSync = patch.repoSync === null ? null : checkedSync(manifest, patch.repoSync, doc)
        set.syncSeen = true
      }
      if (patch.syncSeen !== undefined) set.syncSeen = Boolean(patch.syncSeen) || Boolean(set.syncSeen)
      // a yes is for the choice it was given with: a new choice (another repository, branch or way) without
      // the tick, or the tick taken away, clears it (a yes for one repository never carries to another)
      if (patch.repoSync !== undefined) {
        set.confirmPublic = patch.confirmPublic === true
        set.confirmDefaultBranch = patch.confirmDefaultBranch === true
      } else {
        if (patch.confirmPublic !== undefined) set.confirmPublic = patch.confirmPublic === true
        if (patch.confirmDefaultBranch !== undefined) set.confirmDefaultBranch = patch.confirmDefaultBranch === true
      }
      // the same where it writes to each repository it reads: other repositories picked, and the yes is asked for again
      const read = (picks) => JSON.stringify([...(Array.isArray(picks?.repos) ? picks.repos : [])].sort())
      if (set.picks && set.confirmPublic === undefined && doc.confirmPublic && syncOf(doc, manifest)?.repo === '@read' && read(set.picks) !== read(doc.picks)) Object.assign(set, { confirmPublic: false, syncSeen: false })
      // nor to a cloud switched on since: the yes keeps the clouds it was given with, and that step is asked again
      const clouds = await cloudsIn(principal, configOf({ ...doc, ...set }))
      // (and it is for the clouds that step showed: confirmSaid, the view's; where they are others by now it is asked again)
      if (set.confirmPublic === true && clouds.length && patch.confirmSaid !== saidMark(clouds)) Object.assign(set, { confirmPublic: false, syncSeen: false })
      if (set.confirmPublic === true) set.confirmClouds = clouds
      else if (set.confirmPublic === undefined && doc.confirmPublic === true && !yesCoversClouds({ clouds: doc.confirmClouds }, clouds)) Object.assign(set, { confirmPublic: false, syncSeen: false })
      if (set.picks || set.options || set.updates !== undefined || set.where) set.previewedAt = null
      if (Object.keys(set).length) await save(doc, set)
      return view(principal, doc)
    },

    /** Describe it (key new): recipes.draft makes its spec from the words (or changes the spec in words). */
    async describe(principal, { installId, words } = {}) {
      await requireOn()
      const doc = await load(principal, installId)
      if (doc.recipeId !== 'custom' && doc.key !== 'new') refuse(400, 'invalid_request', 'This recipe is not built from words.')
      if (doc.onAt) refuse(409, 'already_on', 'This recipe is on already. Change it in its Settings.')
      const said = clean(words, 2000)
      if (!said) refuse(400, 'invalid_request', 'Say what it should keep up to date.')
      const made = await service.draft(principal, { words: said, projectId: doc.projectId || doc.where?.projectId || null, ...(doc.draftSpec && { spec: doc.draftSpec }) })
      if (!made?.spec) {
        await save(doc, { draftWords: said, draftProblems: (made?.problems || []).slice(0, 6).map((p) => clean(p, 300)) })
        refuse(400, 'bad_spec', made?.problems?.[0] || 'That could not be made into a recipe. Say it another way.', { problems: (made?.problems || []).slice(0, 6) })
      }
      const picks = Object.fromEntries(Object.entries(made.config || {}).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length)))
      await save(doc, { recipeId: 'custom', draftWords: said, draftSpec: made.spec, draftProblems: (made.problems || []).slice(0, 6).map((p) => clean(p, 300)), picks: { ...(doc.picks || {}), ...picks }, previewedAt: null })
      // after the preview made its draft, a change in words is that draft's new spec
      if (doc.instanceId) await service.update(principal, doc.instanceId, { spec: made.spec })
      return view(principal, doc)
    },

    /**
     * The preview: the project (when new) and the draft are made now, once each (kept on the record),
     * its settings saved on the draft, then the first run in memory (recipes.preview): nothing saved
     * or posted. → { ...view, preview }
     */
    async preview(principal, { installId } = {}) {
      await requireOn()
      const doc = await load(principal, installId)
      const manifest = manifestOf(doc)
      if (!manifest) refuse(400, 'invalid_request', doc.key === 'new' ? 'Describe the recipe first.' : 'Pick a recipe first.')
      const config = configOf(doc)
      const links = await connectionsOf(principal.userId, manifest, config)
      const missing = Object.entries(links).filter(([, ok]) => !ok).map(([v]) => VENDOR_NAMES[v] || v)
      if (missing.length) refuse(409, 'connect_first', `Connect ${missing.join(' and ')} first.`)
      if (!picksDone(manifest, config)) refuse(400, 'bad_config', 'Choose what it reads first.')
      const instanceId = await made(principal, doc, manifest)
      // nothing is allowed yet: a permission a setting names (a pull request) is given at Turn on
      await saveSettings(principal, doc, manifest, instanceId, { grant: false })
      const shown = await service.preview(principal, instanceId)
      await save(doc, { previewedAt: now() })
      return { ...(await view(principal, doc)), preview: shown }
    },

    /**
     * Turn on: its settings once more, then on with the wizard's switch (applyAuto: the first run saves
     * directly; off: it suggests), the first run queued. A recipe that runs from a webhook gets its
     * signed address now, shown once. → { ...view, runId, hook? }
     */
    async turnOn(principal, { installId } = {}) {
      await requireOn()
      const doc = await load(principal, installId)
      if (doc.onAt) return view(principal, doc)
      const manifest = manifestOf(doc)
      if (!manifest || !doc.instanceId || !doc.previewedAt) refuse(409, 'preview_first', 'See the preview first: it shows what it makes before anything is saved.')
      // a setup left open past a day: the project its preview made was swept, with its draft. The preview makes it again.
      if (await projectGone(principal, doc)) {
        await save(doc, { projectId: null, instanceId: null, previewedAt: null })
        refuse(409, 'preview_first', 'This setup sat for a day, so the project its preview made was cleared away. See the preview again: it makes it anew.')
      }
      await saveSettings(principal, doc, manifest, doc.instanceId, { grant: false })
      // Sync to GitHub off in the sync step: said before it turns on, so nothing it had by default
      // (Living architecture: code's keepInRepo) opens a pull request
      const chosen = syncOf(doc, manifest)
      if (chosen && !chosen.on && service.setRepoSync) await service.setRepoSync(principal, doc.instanceId, { repoSync: { on: false } }).catch(() => null)
      const on = await service.turnOnInstalled(principal, doc.instanceId, { applyAuto: doc.applyAuto !== false })
      // Sync to GitHub, as the sync step said, once it is on (its permission given by this Turn on). A refusal
      // (a public repository not confirmed, the App not on that repository) leaves the recipe on and says why.
      const sync = syncOf(doc, manifest)
      if (sync?.on && service.setRepoSync) {
        try {
          // (its own Settings may have switched a cloud on since the step was ticked)
          const { recipe } = await service.get(principal, doc.instanceId)
          const confirmPublic = doc.confirmPublic === true && yesCoversClouds({ clouds: doc.confirmClouds }, await cloudsIn(principal, recipe.config))
          await service.setRepoSync(principal, doc.instanceId, { repoSync: sync, confirmPublic, confirmClouds: doc.confirmClouds || [], confirmDefaultBranch: doc.confirmDefaultBranch === true })
        } catch (error) {
          await save(doc, { repoSyncError: { code: String(error?.code || 'failed').slice(0, 60), words: String(error?.message || 'Sync to GitHub did not turn on.').slice(0, 300) } })
        }
      }
      const inbound = doc.recipeId === 'custom' ? doc.draftSpec?.when?.kind === 'inbound' : triggersFor(manifest, doc.updates !== false).some((t) => t.kind === 'inbound')
      const hook = inbound ? await service.hooksAdd(principal, { instanceId: doc.instanceId, direction: 'inbound' }).catch(() => null) : null
      await save(doc, { onAt: now(), runId: on?.runId || null })
      // on: the project it made is the person's to keep (no longer a starter)
      await Promise.resolve(settleProject(doc.projectId)).catch(() => false)
      return { ...(await view(principal, doc)), runId: on?.runId || null, ...(hook && { hook }) }
    },

    /**
     * Leave the setup (Cancel): its record goes. The project its preview made goes with its draft while
     * nothing else is in it; a draft in a project the person chose stays there, as "Finish setting up".
     */
    async abandon(principal, { installId } = {}) {
      const doc = await load(principal, installId)
      await installs.deleteOne({ _id: doc._id })
      const discarded = !doc.onAt && wizardMade(doc) ? Boolean(await Promise.resolve(discardProject(principal, doc.projectId)).catch(() => false)) : false
      return { abandoned: true, discarded, instanceId: discarded ? null : doc.instanceId || null, projectId: discarded ? null : doc.projectId || null }
    },

    /** An account deleted: every setup of that person's goes (users.delete, a member removed). */
    async forgetPerson(userId) {
      if (typeof userId !== 'string' || !userId) return 0
      return (await installs.deleteMany({ userId }))?.deletedCount ?? 0
    },

    /** GitHub's return (signed state { userId, installId }): the wizard's address, only for the install's own person. */
    async backFor(state = {}) {
      const { installId, userId } = state || {}
      if (typeof installId !== 'string' || !INSTALL_ID.test(installId) || typeof userId !== 'string') return null
      const doc = await installs.findOne({ _id: installId })
      if (!doc || doc.userId !== userId || clock() - new Date(doc.updatedAt).getTime() > INSTALL_TTL_MS) return null
      return wizardPath(doc.key, { i: doc._id })
    },

    /** Slack's and Linear's return: the wizard's address for this person's install, or null. */
    async returnTo(principal, installId) {
      if (!installId) return null
      return api.backFor({ installId, userId: principal?.userId })
    },
  }

  // The project this setup made itself (not one the person chose, nor a draft's own)
  const wizardMade = (doc) => Boolean(doc.projectId) && !doc.where?.projectId
  // The project this setup made is gone (swept after a day untouched, or deleted). A lookup that fails is an error,
  // never "gone": a setup is never sent to make a second project by a hiccup.
  const projectGone = async (principal, doc) => wizardMade(doc) && !(await roleFor(principal.userId, doc.projectId))

  // What a recipe reads, as its picks say (repositories, channels, teams): one setup per person per recipe per source.
  function sourcesOf(manifest, config) {
    const out = []
    for (const key of installBlock(manifest).picks) {
      const picker = listedPicker(pickerOf(manifest.configSchema.properties[key]))
      if (!picker || picker === 'slates') continue
      for (const v of [].concat(config?.[key] ?? [])) if (typeof v === 'string' && v) out.push(v)
    }
    return out
  }
  const SOURCE_WORDS = { repos: 'repository', channels: 'channel', teams: 'team' }
  const fold = (v) => String(v).trim().toLowerCase()
  const sourceLabel = (sources) => (sources.length ? `${sources[0]}${sources.length > 1 ? ` +${sources.length - 1}` : ''}` : '')

  // The person already has this recipe on for what this setup reads: that one is offered, never a second project.
  async function offerInstalled(principal, doc, manifest) {
    if (!doc.recipeId || doc.recipeId === 'custom') return
    const mine = sourcesOf(manifest, configOf(doc))
    if (!mine.length) return
    const wanted = new Set(mine.map(fold))
    const rows = await Promise.resolve(installedFor(principal.userId, doc.recipeId)).catch(() => [])
    const found = (rows || []).find((row) => row?.projectId && sourcesOf(manifest, row.config).some((v) => wanted.has(fold(v))))
    if (!found) return
    const same = sourcesOf(manifest, found.config).filter((v) => wanted.has(fold(v)))
    const picker = installBlock(manifest).picks.map((key) => listedPicker(pickerOf(manifest.configSchema.properties[key]))).find((p) => SOURCE_WORDS[p])
    const name = found.projectName || installBlock(manifest).projectName
    refuse(409, 'already_installed', `You already have ${name} for ${sourceLabel(same)}. Open it, or choose another ${SOURCE_WORDS[picker] || 'source'}.`, {
      action: 'open-project', projectId: found.projectId, projectName: name, path: `/projects/${found.projectId}`,
    })
  }

  // A new project's name: the recipe's (or the one the person gave), unless they already have a project of that
  // name; then what it reads goes after it ("Living architecture: code · acme/api"), else a number.
  async function distinctName(principal, base, manifest, doc) {
    const taken = new Set(((await Promise.resolve(projectNames(principal.userId)).catch(() => [])) || []).map(fold))
    const fits = (name) => !taken.has(fold(name))
    if (fits(base)) return base
    const label = sourceLabel(sourcesOf(manifest, configOf(doc)))
    const named = label ? `${base} · ${label}`.slice(0, 80) : null
    if (named && fits(named)) return named
    for (let n = 2; n < 100; n += 1) {
      const numbered = `${(named || base).slice(0, 74)} (${n})`
      if (fits(numbered)) return numbered
    }
    return `${base.slice(0, 60)} ${Date.now().toString(36)}`
  }

  // The project (a new one named after the recipe, or the one picked) and the draft, each made once.
  async function made(principal, doc, manifest) {
    // the project it made earlier is gone (swept after a day untouched, or deleted): it is made again
    if (await projectGone(principal, doc)) await save(doc, { projectId: null, instanceId: null, previewedAt: null })
    if (!doc.projectId && !doc.where?.projectId) {
      const again = await earlierDraft(principal, doc)
      if (again) await save(doc, again)
    }
    if (!doc.projectId) {
      let projectId = doc.where?.projectId || null
      if (projectId) await editorOf(principal, projectId)
      else {
        await offerInstalled(principal, doc, manifest)
        const base = doc.where?.newName || installBlock(manifest, { name: doc.draftSpec?.name }).projectName
        projectId = await createProject(principal, await distinctName(principal, base, manifest, doc))
      }
      if (!projectId) refuse(500, 'project_failed', 'The project could not be made. Try again.')
      await save(doc, { projectId })
    }
    if (doc.instanceId) return doc.instanceId
    const name = doc.title || doc.draftSpec?.name || manifest.label
    let instanceId = null
    if (doc.libraryItemId && forkLibrary) instanceId = (await forkLibrary(principal, { itemId: doc.libraryItemId, projectId: doc.projectId, name }).catch((error) => (doc.recipeId !== 'custom' && error?.code === 'not_found' ? null : Promise.reject(error))))?.instanceId || null
    if (!instanceId) {
      const created = doc.recipeId === 'custom'
        ? await service.create(principal, doc.projectId, { recipeId: 'custom', spec: doc.draftSpec, partial: true, name })
        : await service.create(principal, doc.projectId, { recipeId: doc.recipeId, config: {}, partial: true, name })
      instanceId = created.recipe.instanceId
    }
    await save(doc, { instanceId })
    return instanceId
  }

  // A setup that would make a new project, by a person who already made one for this recipe at an earlier
  // setup's Preview and never turned it on: that project and its draft are used again while the project
  // still holds only that draft and no slate (DOGFOOD 2026-12-06: each visit to the wizard that reached
  // Preview made one more empty "Living architecture" project with a draft in it). The earlier setup
  // goes (one setup per draft, as Finish setting up keeps it). → { projectId, instanceId } or null
  async function earlierDraft(principal, doc) {
    if (!projectSlates || !doc.recipeId || doc.recipeId === 'custom' || doc.libraryItemId) return null
    const rows = await installs.find({
      userId: principal.userId, recipeId: doc.recipeId, _id: { $ne: doc._id }, onAt: null, libraryItemId: null,
      'where.projectId': null, projectId: { $ne: null }, instanceId: { $ne: null },
    }, { sort: { updatedAt: -1 }, limit: 5 }).toArray()
    for (const row of rows) {
      if ((row.where?.newName || null) !== (doc.where?.newName || null)) continue
      const found = await service.get(principal, row.instanceId).catch(() => null)
      const recipe = found?.recipe
      if (!recipe || !recipe.mine || recipe.state !== 'draft' || recipe.projectId !== row.projectId) continue
      // only that draft (and the companions its settings made: Diagrams as code beside Living architecture: code)
      const others = await service.list(principal, row.projectId).catch(() => null)
      if (!others || others.recipes.some((r) => r.instanceId !== row.instanceId && r.companionOf !== row.instanceId)) continue
      if ((await projectSlates(row.projectId).catch(() => 1)) !== 0) continue
      await installs.deleteOne({ _id: row._id })
      return { projectId: row.projectId, instanceId: row.instanceId }
    }
    return null
  }

  // The draft's settings as the wizard has them: the picks and options on what it already holds (a
  // library preset), and a built-in's triggers from the updates switch (a recipe built from words keeps its own).
  async function saveSettings(principal, doc, manifest, instanceId, { grant = false } = {}) {
    const { recipe } = await service.get(principal, instanceId)
    const config = { ...(recipe.config || {}), ...configOf(doc) }
    if (manifest.id === 'github-mermaid-sync') delete config.followed
    const triggers = doc.recipeId === 'custom' ? undefined : triggersFor(manifest, doc.updates !== false, doc.tz || 'UTC')
    // a built-in named for what it watches, unless it came with a name of its own (a library item)
    const name = doc.recipeId !== 'custom' && !doc.title ? defaultName(manifest, config, 120) : undefined
    await service.update(principal, instanceId, { config, ...(triggers && { triggers }), ...(name && { name }), grant })
  }

  // The picks a drafted spec already resolved (channels, teams), checked as the wizard checks them.
  function picksFrom(manifest, config, name) {
    if (!config || typeof config !== 'object' || Array.isArray(config)) return {}
    const block = installBlock(manifest, { name })
    const picks = Object.fromEntries(Object.entries(config).filter(([key, v]) => block.picks.includes(key) && v !== null && v !== undefined && !(Array.isArray(v) && !v.length) && isPick(v)))
    return size(picks) <= MAX_PICKS ? picks : {}
  }

  // At most MAX_OPEN_INSTALLS setups in progress per person: starting another forgets the oldest.
  async function makeRoom(userId) {
    const open = await installs.find({ userId, onAt: null }, { sort: { updatedAt: 1 } }).toArray()
    for (const old of open.slice(0, Math.max(0, open.length - MAX_OPEN_INSTALLS + 1))) await installs.deleteOne({ _id: old._id })
  }

  return api
}
