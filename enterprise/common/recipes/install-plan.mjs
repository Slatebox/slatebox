// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The recipe install wizard's plan (/recipes/install/:key): which steps a recipe needs, in order, and
// what each starts with, so every recipe installs the same way from every entry point. Pure and
// browser-safe: the server (enterprise/server/recipes/install.mjs) and the wizard
// (enterprise/client/recipes/install) both read it.
//
// Steps, each shown only when the recipe needs it:
//   pick      choose a recipe (the project's "Add a recipe": key pick)
//   describe  say it in words (key new): recipes.draft makes it, then the wizard goes on
//   account   sign in or make an account, inside the wizard (signed out, or a guest)
//   where     the project it keeps (default: a new project named after the recipe, made on its own, so the
//             stepper leaves it out; a recipe about a project's own slates, install.where 'existing',
//             asks which project first)
//   connect   one Connect per integration not connected yet (redirects, back to the wizard)
//   choose    its pickers: repositories, channels, teams, files, slates
//   options   the few settings the recipe names (manifest install.options), the rest folded away: shown
//             once (what it may write, such as a pull request, is seen before anything is made); its
//             button is Show what it makes
//   sync      Sync to GitHub (enterprise/common/recipes/repo-sync.mjs): off by default, so Continue with nothing
//             changed is fine; every recipe but the keeper itself (manifest repoSync: false)
//   preview   its first run on real data, nothing saved or posted (the project and draft are made here):
//             it runs on its own only after a click on the page, never from a link alone
//   turnOn    one switch (apply updates automatically, on) and Turn on: the first run saves directly
import { defaultTriggers, optionalInUse } from './manifest.mjs'
import { repoSyncBlock } from './repo-sync.mjs'

export const WIZARD_PATH = '/recipes/install'
/** A wizard key: a built-in recipe id, a library item id, new (built from words) or pick (choose one). */
export const INSTALL_KEY = /^[A-Za-z0-9_-]{1,120}$/
/** An install record's id: 128 random bits, base64url. */
export const INSTALL_ID = /^[A-Za-z0-9_-]{22,64}$/
export const STEP_IDS = Object.freeze(['pick', 'describe', 'account', 'where', 'connect', 'choose', 'options', 'sync', 'preview', 'turnOn'])
export const STEP_LABELS = Object.freeze({
  pick: 'Pick a recipe', describe: 'Describe it', account: 'Your account', where: 'Where it lives', connect: 'Connect',
  choose: 'Choose', options: 'Options', sync: 'Sync to GitHub', preview: 'Preview', turnOn: 'Turn on',
})
export const PICK_DEFAULTS = Object.freeze(['all-if-at-most-max', 'only-one'])
export const VENDOR_NAMES = Object.freeze({ github: 'GitHub', slack: 'Slack', linear: 'Linear', google: 'Google', microsoft: 'SharePoint and OneDrive', clouds: 'your clouds' })

// What Connect says each integration is given, in plain words, when the recipe says nothing of its own.
const ACCESS = Object.freeze({
  github: 'Slatebox reads the repositories you pick and their history. It changes something on GitHub only when you allow it for this recipe.',
  slack: 'Slatebox reads the channels you pick, as you. It posts only when you allow it for this recipe.',
  linear: 'Slatebox reads your Linear teams and their issues, as you. It changes something in Linear only when you allow it for this recipe.',
  clouds: 'Slatebox lists what runs in the clouds you connect, as you, and describes it. It never changes anything there.',
  google: 'Slatebox reads only the files you pick. It changes a file only when you allow it for this recipe.',
  microsoft: 'Slatebox reads only the SharePoint and OneDrive files you give it, as you, and changes nothing there. Anyone who can see its slates sees what is drawn, even without access to the files.',
})

/** The wizard's address for a key, with what it starts from (an install in progress, a project, words). */
export function wizardPath(key, { i = null, project = null, words = null } = {}) {
  const k = INSTALL_KEY.test(String(key || '')) ? key : 'new'
  const query = [
    i && INSTALL_ID.test(i) && `i=${i}`,
    project && /^[A-Za-z0-9]{1,40}$/.test(project) && `project=${project}`,
    words && `words=${encodeURIComponent(String(words).slice(0, 2000))}`,
  ].filter(Boolean)
  return `${WIZARD_PATH}/${k}${query.length ? `?${query.join('&')}` : ''}`
}

// The recipes' own picker names (x-picker) as the wizard's; server: filled in from the person's connection.
const X_PICKERS = Object.freeze({ 'slack.channel': 'channels', 'google.doc': 'files', 'google.sheet': 'files', 'slack.workspace': 'server' })
/** A setting's picker: repos, channels, linear-teams, files, slates, slatemaps, server, or null. */
export const pickerOf = (p) => (p && (p['x-slatebox-picker'] || X_PICKERS[p['x-picker']])) || null
/** A file setting's ids, whatever it holds: ids, or files as Google's Picker gives them ({ id, name }). */
export const fileIdsOf = (value) => (Array.isArray(value) ? value : value ? [value] : []).map((f) => (typeof f === 'string' ? f : f?.id)).filter((id) => typeof id === 'string' && id)
/**
 * What a file setting keeps, as its recipe asks for it: ids; the one id where it takes one; or, in a
 * recipe built from words, the files themselves ({ id, name }).
 */
export function keptFiles(prop, value) {
  if (value === null || value === undefined) return value
  if (prop?.type !== 'array') return fileIdsOf(value)[0] ?? null
  const ids = [...new Set(fileIdsOf(value))]
  if (prop.items?.type !== 'object') return ids
  const rows = [value].flat()
  return ids.map((id) => rows.find((f) => f?.id === id) || { id })
}
/** Settings with their files as the recipe asks for them (a setup begun while the page still sent whole files goes on). */
export const withFiles = (manifest, config) => Object.fromEntries(Object.entries(config || {}).map(([key, v]) => { const prop = manifest?.configSchema?.properties?.[key]; return [key, pickerOf(prop) === 'files' ? keptFiles(prop, v) : v] }).filter(([, v]) => v !== null))
/** The ids of every file its settings name. */
export const filesIn = (manifest, config) => [...new Set(Object.entries(config || {}).filter(([key]) => pickerOf(manifest?.configSchema?.properties?.[key]) === 'files').flatMap(([, v]) => fileIdsOf(v)))]
// recipes.pickerOptions answers these; files come from Google's own Picker, in the page
const LISTED = Object.freeze(['repos', 'channels', 'linear-teams', 'slates'])
export const listedPicker = (picker) => (LISTED.includes(picker) ? picker : null)

/**
 * A recipe's install block: its own (manifest.install), or one made from its settings (a recipe built
 * from words: its slots are the picks, no options, named after itself).
 * → { projectName, where, picks, options, defaults, pickDefaults, access, updates }
 */
export function installBlock(manifest, { name = null } = {}) {
  const props = manifest?.configSchema?.properties || {}
  const required = new Set(manifest?.configSchema?.required || [])
  const own = manifest?.install || null
  // anything a person must fill in that is neither picked nor an option is a pick too (a sheet's template)
  const derivedPicks = Object.entries(props).filter(([key, p]) => {
    const picker = pickerOf(p)
    if (picker === 'server') return false
    return Boolean(picker) || (required.has(key) && p.default === undefined)
  }).map(([key]) => key)
  const defaults = own?.defaultTriggers === false ? [] : defaultTriggers(manifest || { triggers: [{ kind: 'manual' }] })
  return {
    projectName: String(own?.projectName || name || manifest?.label || 'Recipes').slice(0, 80),
    // new: a new project named after it (default); existing: one of the person's projects, asked first
    where: own?.where === 'existing' ? 'existing' : 'new',
    picks: (own?.picks || derivedPicks).filter((key) => props[key]),
    options: (own?.options || []).filter((key) => props[key]),
    defaults: { ...(own?.defaults || {}) },
    pickDefaults: { ...(own?.pickDefaults || {}) },
    access: own?.access || null,
    // "Update on every push and nightly": a switch for a recipe that starts with more than one trigger
    // of its own (an event and a schedule), worded by the recipe
    updates: own?.updates || (defaults.filter((t) => t.kind !== 'manual' && t.kind !== 'inbound').length > 1 ? 'Update as things change and on its schedule' : null),
  }
}

/** The integrations a recipe needs connected for these settings: its own, those it needs, optional ones its settings turn on, and GitHub while Sync to GitHub is on. */
export function vendorsFor(manifest, config = {}, repoSync = null) {
  if (!manifest) return []
  return [...new Set([manifest.integration, ...Object.keys(manifest.needs || {}), ...optionalInUse(manifest, config), repoSync?.on === true && repoSyncBlock(manifest).offered ? 'github' : null].filter(Boolean))]
}

/** What Connect tells someone a vendor is given: the recipe's own sentence for its main integration, else the vendor's. */
export function accessWords(manifest, vendor) {
  const block = installBlock(manifest)
  if (block.access && vendor === manifest?.integration) return block.access
  return ACCESS[vendor] || 'Slatebox reads what you pick, as you. It changes something there only when you allow it for this recipe.'
}

/**
 * The settings a recipe starts with in the wizard: its install block's presets, then each option's own
 * default (the rest keep the schema's defaults, as the recipe applies them).
 */
export function defaultOptions(manifest) {
  const block = installBlock(manifest)
  const props = manifest?.configSchema?.properties || {}
  const out = {}
  for (const key of block.options) {
    if (block.defaults[key] !== undefined) out[key] = block.defaults[key]
    else if (props[key]?.default !== undefined) out[key] = props[key].default
  }
  for (const [key, value] of Object.entries(block.defaults)) if (props[key] && out[key] === undefined) out[key] = value
  return out
}

/**
 * The picks the wizard ticks for someone, from what their connections offer (choices: { key: [{ value }] }):
 * every repository when there are at most as many as the recipe takes (all-if-at-most-max), the one
 * channel, team or repository when there is exactly one (only-one, and any picker by default). The GitHub
 * recipes tick no repository among several (DOGFOOD-ARCH-3, 2026-12-05: every listed repository was
 * ticked, one the App could not read with them). Keys already picked stay as they are.
 */
export function defaultPicks(manifest, choices = {}, picked = {}) {
  const block = installBlock(manifest)
  const props = manifest?.configSchema?.properties || {}
  const out = {}
  for (const key of block.picks) {
    if (picked[key] !== undefined) continue
    const p = props[key]
    // (a choice its connection cannot read now, unreadable: a repository the GitHub App lost, is never ticked)
    const options = (choices[key] || []).filter((o) => !o?.unreadable).map((o) => o?.value).filter((v) => typeof v === 'string')
    if (!options.length) continue
    const many = p.type === 'array'
    const max = Number.isInteger(p.maxItems) ? p.maxItems : many ? Infinity : 1
    const rule = block.pickDefaults[key] || 'only-one'
    if (rule === 'all-if-at-most-max' && many && options.length <= max) out[key] = options
    else if (options.length === 1) out[key] = many ? options : options[0]
  }
  return out
}

/** Whether the picks the recipe needs are made (each required pick set, lists not empty). */
export function picksDone(manifest, config = {}) {
  const block = installBlock(manifest)
  const required = new Set(manifest?.configSchema?.required || [])
  return block.picks.every((key) => {
    if (!required.has(key)) return true
    const v = config?.[key]
    return !(v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length))
  })
}

/** The triggers for the updates switch: on, the recipe's own (and Run now); off, Run now only. */
export function triggersFor(manifest, updates = true, tz = 'UTC') {
  if (!manifest) return []
  const own = defaultTriggers(manifest, tz)
  const manual = manifest.triggers.some((t) => t.kind === 'manual') ? [{ kind: 'manual' }] : []
  if (!updates) return manual.length ? manual : own
  return [...own, ...manual.filter(() => !own.some((t) => t.kind === 'manual'))]
}

/**
 * The steps, in order, each { id, label, done, auto? } (auto: it happens on its own, so the stepper leaves
 * it out). state: {
 *   key            the wizard's key (new, pick, a recipe id or a library item id)
 *   signedIn       false for someone signed out or a guest
 *   connected      { [vendor]: boolean }
 *   connectSeen    Connect was shown once (it stays, marked done, after coming back)
 *   whereProjectId the project picked (a recipe that asks which project)
 *   optionsSeen    its options were shown and continued from once
 *   repoSync       its Sync to GitHub choice (repo-sync.mjs), off by default
 *   syncSeen       the Sync to GitHub step was shown and continued from once
 *   config         the picks and options so far
 *   previewed, on  the preview ran; it is on
 * }
 * manifest is null until a recipe is picked (pick) or drafted (new).
 */
export function installPlan(manifest, state = {}) {
  const { key = null, signedIn = true, connected = {}, connectSeen = false, whereProjectId = null, optionsSeen = false, config = {}, previewed = false, on = false, repoSync = null, syncSeen = false } = state
  const steps = []
  const add = (id, done, auto = false) => steps.push({ id, label: STEP_LABELS[id], done: Boolean(done), ...(auto && { auto: true }) })
  if (key === 'pick') add('pick', Boolean(manifest))
  if (!signedIn) add('account', false)
  if (key === 'new') add('describe', Boolean(manifest))
  const block = manifest ? installBlock(manifest) : null
  if (block?.where === 'existing') add('where', Boolean(whereProjectId))
  else add('where', true, true)
  if (manifest) {
    const vendors = vendorsFor(manifest, config, repoSync)
    const allConnected = vendors.every((v) => connected[v] === true)
    if (vendors.length && (!allConnected || connectSeen)) add('connect', allConnected)
    if (block.picks.length) add('choose', picksDone(manifest, config))
    if (block.options.length || block.updates) add('options', optionsSeen)
    if (repoSyncBlock(manifest).offered) add('sync', syncSeen)
  }
  add('preview', previewed)
  add('turnOn', on)
  return steps
}

/** The step to show: the first not done (a step asked for by name, when it is in the plan). */
export function currentStep(plan, asked = null) {
  if (asked && plan.some((s) => s.id === asked)) return asked
  return (plan.find((s) => !s.done) || plan[plan.length - 1])?.id || null
}
