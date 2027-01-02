// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The recipes UI's words and rules, pure so they are tested in node (scripts/recipes-ui.test.mjs):
// state chips, "runs for Ana", last and next run lines, schedule presets, the form a recipe's
// configSchema makes, the standing-permission rows, webhook events and samples, and the run and
// delivery tables. The server checks everything again (enterprise/server/recipes/*): the UI only
// leaves out what would be refused, so no control does nothing.
import { specBranch } from '/imports/api/common/recipe-spec.mjs'
import { EACH_READ_REPO, REPO_SYNC_ERRORS, normalizeRepoSync, permissionWords, publicAlso, repoSyncLine } from '../../common/recipes/repo-sync.mjs'
import { LATER_WORDS, backWords, staysWords } from '../../common/recipes/undo-words.mjs'
import { SYNC_TO_GITHUB, isKeeper, keeperRepo, syncLine } from '../../common/recipes/sync-naming.mjs'
import { pullRequestCall } from '/imports/api/common/pr-ready-words.mjs'

// "Ready to merge" (owner 2026-12-07): the words every place uses for a Sync to GitHub pull request
export { MERGE_HINT, mergedLine, pullRequestCall, waitingLine } from '/imports/api/common/pr-ready-words.mjs'

export const RECIPES_OFF_COPY = 'An admin turns recipes on in Admin › Recipes.'

export const INTEGRATION_WORDS = Object.freeze({
  github: 'GitHub', linear: 'Linear', slack: 'Slack', google: 'Google Drive', microsoft: 'SharePoint and OneDrive', null: 'Webhooks and schedules',
})
const INTEGRATION_ORDER = ['github', 'linear', 'slack', 'google', 'microsoft', null]

export const STATE_WORDS = Object.freeze({
  draft: { label: 'Draft', color: 'default', help: 'Not turned on yet.' },
  active: { label: 'On', color: 'success', help: 'Runs on its triggers.' },
  paused: { label: 'Paused', color: 'default', help: 'Paused. Nothing runs until it is resumed.' },
  needs_sign_in: { label: 'Needs sign-in', color: 'warning', help: 'Its integration needs signing in again.' },
  blocked_access: { label: 'Lost access', color: 'warning', help: 'Its owner no longer has access to this project. A manager can take it over.' },
  blocked_limit: { label: 'Over its limit', color: 'warning', help: 'It reached its run or usage limit for now.' },
  failed: { label: 'Stopped after errors', color: 'error', help: 'It failed 3 times in a row and paused itself.' },
})

export const stateChip = (state) => STATE_WORDS[state] || { label: 'Unknown', color: 'default', help: '' }

/** Why a recipe stopped, said on its card (the runtime pauses with a reason; a person's pause has none to tell). */
export const PAUSED_WORDS = Object.freeze({
  failures: { label: 'Stopped after errors', color: 'error', help: 'It failed 3 times in a row and paused itself. Runs says why; Resume tries again.' },
  sign_in: { label: 'Needs sign-in', color: 'warning', help: 'Sign in to its integration again, then resume it.' },
  access: { label: 'Lost access', color: 'warning', help: 'Its owner no longer has access to this project. A manager can take it over.' },
  grant_revoked: { label: 'Paused', color: 'warning', help: 'A permission it used was taken back. Resume runs it without that change.' },
  permissions_changed: { label: 'Paused', color: 'warning', help: 'Its integration’s permissions changed. Check them, then resume it.' },
  uninstalled: { label: 'Paused', color: 'warning', help: 'The Slatebox app was removed from its integration. Add it again, then resume it.' },
  connect_github: { label: 'Connect GitHub again', color: 'warning', help: 'Connect GitHub again and it goes on. Its slates stay as they are.' },
  repo_access: { label: 'No access on GitHub', color: 'warning', help: 'The person it runs for can’t open one of its repositories on GitHub. Resume it once they can, or a manager who can open it takes it over. Its slates stay as they are.' },
  unknown_recipe: { label: 'Paused', color: 'warning', help: 'This server no longer carries this recipe.' },
  credits: { label: 'Out of agent credits', color: 'warning', help: 'Paused: out of agent credits. Add your own key or top up. It starts again on its own when credits are back, or choose Resume. Pushes meanwhile wait and run once then; scheduled runs meanwhile are skipped.' },
})
/** Paused because its person is out of agent credits (the card offers the way to add them). */
export const creditsPaused = (instance) => instance?.state === 'paused' && instance?.pausedReason === 'credits'
export const CREDITS_PAUSED_LINE = 'Paused: out of agent credits. Add your own key or top up.'
/** Its person connects GitHub again: now (paused), or by a day (it still runs). null: nothing to say. */
export const connectGithub = (instance) => {
  if (instance?.state === 'paused' && instance.pausedReason === 'connect_github') return 'Connect GitHub again and it goes on.'
  if (!instance?.connectAgainBy || instance.state !== 'active') return null
  return `Connect GitHub again: until you do, this recipe writes nothing to your repositories, and after ${new Date(instance.connectAgainBy).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} it pauses.`
}
/** Another manager may take it over: its person lost the project, or a repository. */
export const canTakeOver = (instance) => instance?.state === 'blocked_access' || (instance?.state === 'paused' && ['repo_access', 'connect_github'].includes(instance.pausedReason))
export const CREDITS_ACTION = { label: 'Add credits or your own key', to: '/profile?tab=credits' }
/** The chip for an instance: its state, or why it was paused. */
export const instanceChip = (instance) => (instance?.state === 'paused' && PAUSED_WORDS[instance.pausedReason]) || stateChip(instance?.state)
/** States a person can resume from (Resume runs it again; sign-in and access need fixing first). */
export const canResume = (state) => ['paused', 'failed', 'blocked_limit'].includes(state)
export const canPause = (state) => state === 'active'

export const RUN_STATE_WORDS = Object.freeze({
  queued: 'Waiting', running: 'Running', done: 'Done', partial: 'Partly done', failed: 'Failed', skipped: 'Skipped', cancelled: 'Canceled',
})
export const SKIPPED_WORDS = Object.freeze({
  paused: 'paused', kill_switch: 'recipes are off', no_change: 'nothing had changed', debounced: 'folded into the next run',
  budget: 'over its budget', blocked_access: 'lost access', slate_changed: 'the slate changed while it worked', hook_failed: 'a webhook did not answer',
  hook_waits: 'the account of the person who added its webhook is paused',
})

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || ''
/** "GitHub architect · runs for Ana": the agent's name and whose sign-ins it uses. */
export function runsFor(agentName, ownerName) {
  const who = firstName(ownerName)
  return who ? `${agentName} · runs for ${who}` : agentName
}

const MINUTE = 60e3
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const time = (at) => (at instanceof Date ? at.getTime() : typeof at === 'string' || typeof at === 'number' ? new Date(at).getTime() : NaN)

export function ago(at, now = Date.now()) {
  const t = time(at)
  if (!Number.isFinite(t)) return ''
  const d = Math.max(0, now - t)
  if (d < MINUTE) return 'just now'
  if (d < HOUR) return `${Math.floor(d / MINUTE)} min ago`
  if (d < DAY) return `${Math.floor(d / HOUR)} h ago`
  if (d < 2 * DAY) return 'yesterday'
  return `${Math.floor(d / DAY)} days ago`
}

export function until(at, now = Date.now()) {
  const t = time(at)
  if (!Number.isFinite(t)) return ''
  const d = t - now
  if (d <= MINUTE) return 'any moment'
  if (d < HOUR) return `in ${Math.ceil(d / MINUTE)} min`
  if (d < DAY) return `in ${Math.round(d / HOUR)} h`
  if (d < 2 * DAY) return 'tomorrow'
  return `in ${Math.round(d / DAY)} days`
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * The card's instance with its latest run folded in (recipes.runsFor, a live list of its own): a run that
 * finished after the instance's lastRun ends "running" on the card at once, as the instance list would.
 * DOGFOOD 2026-12-06: a card kept saying "Its first run is under way…" after the run finished, until a
 * refresh; the card now follows the run itself too, not only the instance's lock.
 *   run   the newest run of this instance ({ state, finishedAt, stats, note }) or null
 */
const LIVE_RUN_STATES = new Set(['queued', 'running'])
export function withLatestRun(instance, run) {
  if (!instance || !run || LIVE_RUN_STATES.has(run.state) || !run.finishedAt) return instance
  const at = new Date(run.finishedAt).getTime()
  const known = instance.lastRun?.at ? new Date(instance.lastRun.at).getTime() : -Infinity
  // (a run the instance already counts says nothing new: a later run may hold the lock now)
  if (!Number.isFinite(at) || at <= known) return instance
  const s = run.stats || {}
  const changed = (s.added || 0) + (s.updated || 0) + (s.removed || 0)
  return { ...instance, running: false, lastRun: { ...(instance.lastRun || {}), at: run.finishedAt, runId: run._id, outcome: run.state, changed, note: run.note || null } }
}

/** Whether a card waits on a run (and so watches its newest run): one under way, or an active recipe with none yet. */
export const waitsOnRun = (instance) => Boolean(instance?.running || (instance?.state === 'active' && !instance?.lastRun?.at))

/**
 * An instance card's run line: a run under way first (running is on the live list while a run holds
 * its lock), and an active recipe with no run yet is starting its first (Turn on queues it at once).
 */
export function runStatusLine(instance, now = Date.now()) {
  if (instance?.state === 'draft') return 'Not turned on yet'
  if (instance?.running) return instance.lastRun?.at ? `Running now · last run ${ago(instance.lastRun.at, now)}` : 'Its first run is under way…'
  if (instance?.state === 'active' && !instance.lastRun?.at) return 'Its first run is starting…'
  return lastRunLine(instance?.lastRun, now)
}

/** "2 min ago · 3 notes changed" for an instance card; a run's note (runner.mjs runNote) says why it was partial or failed, or what a good run did that its person should know. */
export function lastRunLine(lastRun, now = Date.now()) {
  if (!lastRun?.at) return 'No runs yet'
  const when = ago(lastRun.at, now)
  const changed = Number(lastRun.ops ?? lastRun.changed ?? 0)
  const note = typeof lastRun.note?.text === 'string' && lastRun.note.text ? lastRun.note.text : null
  if (lastRun.outcome === 'failed') return note ? `${when} · failed: ${note}` : `${when} · failed (Runs says why)`
  if (lastRun.outcome === 'skipped') return `${when} · skipped`
  const line = `${when} · ${changed ? `${plural(changed, 'note')} changed` : 'nothing changed'}`
  if (lastRun.outcome === 'partial') return `${line} · done in part${note ? `: ${note}` : ''}`
  return note && lastRun.note.action === 'told' ? `${line} · ${note}` : line
}

const BOARD_CALLS = Object.freeze({ new: 'to get it on a new one', again: 'to bring the board up to date' })
/**
 * The last run left a board without the recipe's data, and another run helps (service.mjs boardCall): its words, and the button
 * for whoever may run it here (canRun; elsewhere: they may, but a phone runs none). Nothing while a run is under way, nor of any
 * run but the last.
 * → { text, action } or null
 */
export function boardCall(instance, { canRun = false, elsewhere = false } = {}) {
  const { runId, call } = instance?.boardCall || {}
  if (!BOARD_CALLS[call] || instance.state !== 'active' || instance.running || runId !== instance.lastRun?.runId) return null
  const what = 'The last run couldn’t put your data on the board.'
  if (canRun) return { text: `${what} Run it again ${BOARD_CALLS[call]}.`, action: 'Run it again' }
  return { text: elsewhere ? `${what} On a computer, run it again ${BOARD_CALLS[call]}.` : what, action: null }
}

/**
 * The buttons a run's note offers (runner.mjs NOTE_CODES): out of agent credits, Add your own key and Top up
 * (both on the Credits tab); a repository the GitHub App cannot read, its access on GitHub (githubUrl, when known).
 * → [{ label, href }]
 */
export function noteActions(action, { githubUrl = null } = {}) {
  if (action === 'credits') return [{ label: 'Add your own key', href: '/profile?tab=credits' }, { label: 'Top up', href: '/profile?tab=credits' }]
  if (action === 'github-access' && githubUrl) return [{ label: 'Give access on GitHub', href: githubUrl }]
  return []
}

export const EVENT_TRIGGER_WORDS = Object.freeze({
  'github.push': 'On every push',
  'github.pull_request': 'On every pull request',
  'slack.fold': 'As the channels talk (every 30 minutes)',
  'google.watch': 'When the file changes',
  'project.slates_changed': 'When the project’s slates change',
  'recipe.after': 'After another recipe changes its slates',
  'slate.saved': 'When someone edits a kept slate',
})

export const RECIPE_EVENT_WORDS = Object.freeze({
  'architecture.updated': 'After Living architecture changes a synced slate',
})

/** "10 minutes", "1 minute", "30 seconds": a trigger's quiet time. */
export function quietWords(ms) {
  const n = Number.isFinite(ms) ? ms : 0
  if (n >= 60000) return plural(Math.round(n / 60000), 'minute')
  return plural(Math.max(0, Math.round(n / 1000)), 'second')
}

export const CRON_PRESETS = Object.freeze([
  { id: 'every-15', label: 'Every 15 minutes', cron: '*/15 * * * *' },
  { id: 'hourly', label: 'Every hour', cron: '0 * * * *' },
  { id: 'daily-3', label: 'Every day at 03:00', cron: '0 3 * * *' },
  { id: 'daily-9', label: 'Every day at 09:00', cron: '0 9 * * *' },
  { id: 'weekday-18', label: 'Every weekday at 18:00', cron: '0 18 * * 1-5' },
  { id: 'monday-0730', label: 'Every Monday at 07:30', cron: '30 7 * * 1' },
  { id: 'monday-8', label: 'Every Monday at 08:00', cron: '0 8 * * 1' },
])

export function cronWords(cron) {
  const preset = CRON_PRESETS.find((p) => p.cron === String(cron || '').trim())
  return preset ? preset.label : `On the schedule ${cron}`
}

const FIELD_RANGES = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]]
function fieldOk(part, [lo, hi]) {
  return part.split(',').every((piece) => {
    const [range, step] = piece.split('/')
    if (step !== undefined && !/^\d+$/.test(step)) return false
    if (range === '*') return true
    const [a, b] = range.split('-')
    const n = (x) => /^\d+$/.test(x) && Number(x) >= lo && Number(x) <= hi
    return b === undefined ? n(a) : n(a) && n(b) && Number(a) <= Number(b)
  })
}

/** The smallest gap, in minutes, between runs the minute field allows (60 for one fixed minute). */
function minuteGap(minute) {
  if (minute === '*') return 1
  const step = minute.match(/^\*\/(\d+)$/)
  if (step) return Number(step[1])
  if (/^\d+$/.test(minute)) return 60
  const values = minute.split(',').flatMap((piece) => {
    const [range, s] = piece.split('/')
    const [a, b = a] = range === '*' ? ['0', '59'] : range.split('-')
    const out = []
    for (let i = Number(a); i <= Number(b); i += Number(s || 1)) out.push(i)
    return out
  }).sort((x, y) => x - y)
  if (values.length < 2) return 60
  let gap = 60 - values[values.length - 1] + values[0]
  for (let i = 1; i < values.length; i += 1) gap = Math.min(gap, values[i] - values[i - 1])
  return gap
}

/** A five-field schedule, no more often than every `minMinutes` (RECIPE_LIMITS.minScheduleMinutes). */
export function validateCron(cron, { minMinutes = 15 } = {}) {
  const parts = String(cron || '').trim().split(/\s+/)
  if (parts.length !== 5) return { ok: false, error: 'A schedule has five parts: minute, hour, day, month and weekday.' }
  if (!parts.every((p, i) => fieldOk(p, FIELD_RANGES[i]))) return { ok: false, error: 'One of the five parts is not a valid value.' }
  if (minuteGap(parts[0]) < minMinutes) return { ok: false, error: `Recipes run at most every ${minMinutes} minutes.` }
  return { ok: true, error: null }
}

export function triggerWords(trigger) {
  if (!trigger) return ''
  if (trigger.kind === 'schedule') return cronWords(trigger.cron)
  if (trigger.kind === 'vendor') return EVENT_TRIGGER_WORDS[trigger.event] || `On ${trigger.event}`
  if (trigger.kind === 'manual') return 'When someone clicks Run now'
  if (trigger.kind === 'inbound') return 'When a webhook calls it'
  if (trigger.kind === 'slate_saved') return `When someone edits a synced slate (${quietWords(trigger.debounceMs)} after the last edit)`
  if (trigger.kind === 'recipe_event') return RECIPE_EVENT_WORDS[trigger.event] || 'After another recipe changes a synced slate'
  return trigger.kind
}

/** "Next run in 5 min", "Runs on every push", or why it will not run. */
export function nextRunLine(instance, now = Date.now()) {
  if (!instance) return ''
  if (instance.state !== 'active') return instanceChip(instance).help
  if (instance.nextDueAt) return `Next run ${until(instance.nextDueAt, now)}`
  const vendor = (instance.triggers || []).find((t) => t.kind === 'vendor')
  if (vendor) return `Runs ${triggerWords(vendor).replace(/^On /, 'on ')}`
  if ((instance.triggers || []).some((t) => t.kind === 'slate_saved')) return 'Runs after someone edits a synced slate'
  if ((instance.triggers || []).some((t) => t.kind === 'inbound')) return 'Runs when a webhook calls it'
  return 'Runs when someone clicks Run now'
}

/** A class's recipe that runs on saves: whose saves do not start it, or ''. */
export const studentSavesLine = (instance) => (instance?.ofClass && (instance.repoSync?.on || (instance.triggers || []).some((t) => t.kind === 'slate_saved'))
  ? 'Changes by students don\'t start this recipe.' : '')

export const COST_WORDS = Object.freeze({
  low: 'Light: mostly reads, little agent work',
  medium: 'Some agent work each run',
  high: 'Heavy: agent work on every run',
})

/** The catalog by integration, GitHub first and webhook/schedule recipes last. */
export function groupCatalog(recipes) {
  // a recipe kept only for instances made before it was folded into another (listed: false) is not offered
  const list = (Array.isArray(recipes) ? recipes : []).filter((r) => r && r.listed !== false)
  return INTEGRATION_ORDER
    .map((integration) => ({
      integration,
      label: INTEGRATION_WORDS[integration],
      recipes: list.filter((r) => (r.integration ?? null) === integration).sort((a, b) => a.label.localeCompare(b.label)),
    }))
    .filter((g) => g.recipes.length)
}

/** "Makes: Service map, Modules for each repo, What changed (board)". */
export function outputsLine(manifest) {
  const names = (manifest?.outputs || []).filter((o) => o.role !== 'status').map((o) => {
    const name = String(o.name || o.role).replace(/\s*[—-]\s*\{[^}]+\}/g, '').replace(/\{[^}]+\}/g, '').trim()
    const per = o.per ? ` for each ${o.per}` : ''
    return `${name}${per}${o.kind === 'board' ? ' (board)' : ''}`
  })
  return names.length ? `Makes: ${names.join(', ')}` : ''
}

/** Whether a GitHub recipe can reach GitHub here: connected, or an App whose install screen Connect opens. */
export const githubReady = (manifest) => manifest?.integration !== 'github' || Boolean(manifest.connected || manifest.connectUrl)

/**
 * What the Connect step says when the integration is not set up on this server: an admin is sent to
 * set it up (and comes back to the setup); anyone else is told who can.
 */
export function notSetUpWords(integration, { admin = false } = {}) {
  const name = INTEGRATION_WORDS[integration] || 'This integration'
  if (integration === 'github') {
    return admin
      ? 'GitHub is not set up on this server yet. Create the server\'s GitHub App in one click, then come back here to install it on your repos.'
      : 'GitHub is not set up on this server yet. Ask your admin to set up GitHub for Slatebox.'
  }
  return admin ? `${name} is not set up on this server yet. Add it in the admin area, under Integration apps.` : `${name} is not set up on this server yet. Ask your admin to add it.`
}

const humanize = (key) => {
  const words = String(key).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * The form a recipe's configSchema makes (ConfigForm.jsx): one field per property, in order.
 * `x-slatebox-picker` names a picker: 'repos' (GitHub repos the install sees), 'channels' (Slack
 * channels the person is in), 'files' (Google Picker), 'cron' (schedule presets), 'paths' (globs).
 */
// The recipes' own picker names (x-picker in enterprise/recipes/*/manifest.mjs) as the form's.
// 'server': Slatebox fills the value in from the person's connection (the Slack workspace), so the
// form shows no field for it.
const X_PICKERS = Object.freeze({ 'slack.channel': 'channels', 'google.doc': 'files', 'google.sheet': 'files', 'slack.workspace': 'server' })
const pickerOf = (p) => p['x-slatebox-picker'] || X_PICKERS[p['x-picker']] || null

export function configFields(schema) {
  const props = schema?.properties || {}
  const required = new Set(schema?.required || [])
  return Object.entries(props).filter(([, p]) => pickerOf(p) !== 'server').map(([key, p]) => {
    const picker = pickerOf(p)
    let kind = 'text'
    if (picker === 'repos' && p.type !== 'array') kind = 'repos'
    else if (picker) kind = picker
    else if (Array.isArray(p.enum)) kind = 'select'
    else if (p.type === 'boolean') kind = 'boolean'
    // a group of yes/no settings ("Slates to keep": service map, modules, API surface): one switch each
    else if (p.type === 'object' && p.properties && Object.keys(p.properties).length && Object.values(p.properties).every((x) => x?.type === 'boolean')) kind = 'switches'
    // a group of mixed settings folded away under one heading (Living architecture: code's "Pull requests"),
    // shown only while the yes/no setting it names is on ('x-slatebox-when')
    else if (p.type === 'object' && p.properties && Object.keys(p.properties).length) kind = 'group'
    else if (p.type === 'integer' || p.type === 'number') kind = 'number'
    else if (p.type === 'array' && Array.isArray(p.items?.enum)) kind = 'multiselect'
    else if (p.type === 'array') kind = 'list'
    return {
      key,
      kind,
      label: p.title || humanize(key),
      help: p.description || '',
      required: required.has(key),
      default: p.default,
      options: Array.isArray(p.enum) ? p.enum : Array.isArray(p.items?.enum) ? p.items.enum : null,
      optionLabels: p['x-slatebox-labels'] || null,
      min: p.minimum ?? p.minItems ?? p.minLength ?? null,
      max: p.maximum ?? p.maxItems ?? p.maxLength ?? null,
      multiple: p.type === 'array',
      ...(kind === 'files' && { schemaOf: p }),
      ...(kind === 'switches' && { switches: Object.entries(p.properties).map(([k, x]) => ({ key: k, label: x.title || SWITCH_WORDS[k] || humanize(k), default: x.default })) }),
      ...(kind === 'group' && { schema: { type: 'object', properties: p.properties, required: p.required || [] } }),
      ...(typeof p['x-slatebox-when'] === 'string' && { when: p['x-slatebox-when'] }),
    }
  })
}

// The repo picker's hint when no repository is listed yet: where to add some, only when there is a
// Slatebox app on GitHub to add them to (on a server with none, the Connect step says who sets it up).
export function emptyPickerHint(kind, { githubReady = true } = {}) {
  if (kind === 'repos') return githubReady ? 'No repos yet: add some to the Slatebox app on GitHub.' : ''
  if (kind === 'linear-teams') return 'No teams yet: connect Linear first.'
  if (kind === 'slates') return 'This project has no slates yet. Add one, then pick it here.'
  return 'No channels yet: invite Slatebox to a channel first.'
}

// The words for a group's switches that have no title of their own (Living architecture's "Slates to keep").
const SWITCH_WORDS = Object.freeze({ serviceMap: 'Service map', modules: 'Modules', api: 'API surface' })

/**
 * The value a select shows: what is set, else the schema's default (a recipe made before the setting existed
 * has nothing set, and the run follows the default). Never '' while the field has a default: an empty select's
 * label sat in the box and read as the chosen value (DOGFOOD 2026-12-06, "Anyone with the link can view the
 * architecture"). A value that is not one of the options shows as the default too.
 */
export function selectValue(field, value) {
  if (field?.multiple) return Array.isArray(value) ? value : []
  const options = Array.isArray(field?.options) ? field.options : []
  if (value !== undefined && value !== null && value !== '' && options.includes(value)) return value
  return options.includes(field?.default) ? field.default : ''
}

/** Whether a yes/no setting is on: what is set, else the schema's default (a fresh draft has nothing set yet). */
export const switchOn = (value, fallback) => (value === undefined || value === null ? fallback === true : Boolean(value))

/**
 * A config with the schema's defaults filled in where nothing is set yet (a draft added from the
 * library or a copy starts empty): the form shows what the recipe will do, and saves it. Only values
 * the schema names a default for (a group of switches by each switch's default); lists stay unset.
 */
export function withDefaults(schema, config = {}) {
  const out = { ...(config || {}) }
  for (const [key, p] of Object.entries(schema?.properties || {})) {
    if (p.type === 'object' && p.properties && Object.values(p.properties).every((x) => x?.type === 'boolean')) {
      const inner = Object.fromEntries(Object.entries(p.properties).filter(([, x]) => x.default !== undefined).map(([k, x]) => [k, x.default]))
      if (Object.keys(inner).length || out[key] !== undefined) out[key] = { ...inner, ...(out[key] || {}) }
      continue
    }
    if (out[key] === undefined && p.default !== undefined && p.type !== 'array') out[key] = p.default
  }
  return out
}

export function defaultConfig(schema) {
  const out = {}
  for (const f of configFields(schema)) {
    if (f.default !== undefined) out[f.key] = f.default
    else if (f.multiple) out[f.key] = []
    else if (f.kind === 'boolean') out[f.key] = false
  }
  return out
}

/** A schema's count rule ('x-slatebox-count', as enterprise/common/recipes/manifest.mjs countProblem reads it). */
export function countProblem(schema, config = {}) {
  const rule = schema?.['x-slatebox-count']
  if (!rule || !Array.isArray(rule.fields) || !rule.fields.length) return null
  const n = rule.fields.reduce((sum, key) => sum + (Array.isArray(config?.[key]) ? config[key].length : 0), 0)
  if ((Number.isInteger(rule.min) && n < rule.min) || (Number.isInteger(rule.max) && n > rule.max)) return { message: rule.message || `Choose ${rule.min} to ${rule.max}.`, field: rule.fields[0] }
  return null
}

/** The schema's own rules on a config (the server validates again): errors by field key. */
export function validateConfig(schema, value) {
  const errors = {}
  const props = schema?.properties || {}
  const v = value || {}
  for (const key of schema?.required || []) {
    const x = v[key]
    if (x === undefined || x === null || x === '' || (Array.isArray(x) && !x.length)) errors[key] = 'Fill this in.'
  }
  for (const [key, p] of Object.entries(props)) {
    const x = v[key]
    if (errors[key] || x === undefined || x === null || x === '') continue
    if (p.type === 'string' && typeof x !== 'string') errors[key] = 'Enter text.'
    else if ((p.type === 'integer' || p.type === 'number') && (typeof x !== 'number' || !Number.isFinite(x) || (p.type === 'integer' && !Number.isInteger(x)))) errors[key] = 'Enter a number.'
    else if (p.type === 'boolean' && typeof x !== 'boolean') errors[key] = 'Choose yes or no.'
    else if (p.type === 'array' && !Array.isArray(x)) errors[key] = 'Choose one or more.'
    else if (Array.isArray(p.enum) && !p.enum.includes(x)) errors[key] = 'Choose one of the options.'
    else if (typeof x === 'number' && p.minimum !== undefined && x < p.minimum) errors[key] = `At least ${p.minimum}.`
    else if (typeof x === 'number' && p.maximum !== undefined && x > p.maximum) errors[key] = `At most ${p.maximum}.`
    else if (typeof x === 'string' && p.maxLength !== undefined && x.length > p.maxLength) errors[key] = `At most ${p.maxLength} characters.`
    else if (typeof x === 'string' && p.minLength !== undefined && x.length < p.minLength) errors[key] = `At least ${p.minLength} characters.`
    else if (Array.isArray(x) && p.minItems !== undefined && x.length < p.minItems) errors[key] = `Choose at least ${p.minItems}.`
    else if (Array.isArray(x) && p.maxItems !== undefined && x.length > p.maxItems) errors[key] = `Choose at most ${p.maxItems}.`
    else if (Array.isArray(x) && Array.isArray(p.items?.enum) && x.some((i) => !p.items.enum.includes(i))) errors[key] = 'Choose from the options.'
    else if (pickerOf(p) === 'cron') { const c = validateCron(x); if (!c.ok) errors[key] = c.error }
  }
  if (schema?.additionalProperties === false) {
    for (const key of Object.keys(v)) if (!props[key]) errors[key] = 'This recipe has no such setting.'
  }
  const count = countProblem(schema, v)
  if (count && !errors[count.field]) errors[count.field] = count.message
  return { ok: Object.keys(errors).length === 0, errors }
}

const list = (items, none) => {
  const a = (Array.isArray(items) ? items : []).filter(Boolean)
  if (!a.length) return none
  if (a.length === 1) return a[0]
  return `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`
}

// Linear teams are ids in a scope, so they are counted, not named.
const teamWords = (teams) => {
  const n = Array.isArray(teams) ? teams.length : 0
  if (!n) return 'the chosen teams'
  return n === 1 ? 'one team' : `${n} teams`
}

export const WRITE_KIND_WORDS = Object.freeze({
  'github.check_run': (s) => `Add a check to pushes in ${list(s.repos, 'the chosen repos')}`,
  'github.pr_comment': (s) => `Comment on pull requests in ${list(s.repos, 'the chosen repos')}, one comment kept up to date`,
  // a branchPrefix ending in / covers the branches under it; without, exactly that one branch
  // Sync to GitHub's direct commits: exactly one branch (the default one only when the person said so)
  'github.commit': (s) => `Commit to ${s.branch || 'the branch you name'} in ${list(s.repos, 'the chosen repos')}${s.defaultBranch ? ' (no review)' : ''}, changing only ${list(s.paths, 'its folder')}`,
  'github.pull_request': (s) => `Open pull requests in ${list(s.repos, 'the chosen repos')} ${typeof s.branchPrefix === 'string' && !s.branchPrefix.endsWith('/') ? `from ${s.branchPrefix}` : 'on branches named slatebox/…'}, changing only ${list(s.paths, 'the mapped files')}`,
  'slack.post': (s) => `Post to ${list((s.channels || []).map((c) => (String(c).startsWith('#') ? c : `#${c}`)), 'the chosen channels')}`,
  'google.write_sheet': (s) => `Write back to ${list(s.files, 'the chosen sheets')}`,
  'linear.update_item': (s) => `Move Linear issues to another status in ${teamWords(s.teams)}, and change nothing else`,
  'linear.update_project': (s) => `Change Linear projects' target dates in ${teamWords(s.teams)}, and change nothing else`,
  'linear.comment': (s) => `Comment on Linear issues in ${teamWords(s.teams)}`,
})

/** The exact words for one outside change a recipe may make, with its scope filled in. */
export function writePermissionText(kind, scope = {}) {
  const words = WRITE_KIND_WORDS[kind]
  return words ? words(scope || {}) : `Make ${kind} changes`
}

/** The paths a sync map writes: its folder (all of it) and any mapped file outside the folder. */
export function syncPaths(config = {}) {
  const raw = typeof config.folder === 'string' ? config.folder : 'docs/architecture/'
  const folder = raw && !raw.endsWith('/') ? `${raw}/` : raw
  const files = (config.maps || []).map((m) => m?.file).filter((f) => typeof f === 'string' && f && !(folder && f.startsWith(folder)))
  return [...new Set([folder ? `${folder}**` : '**', ...files])]
}

/** "Synced with acme/api docs/architecture/checkout.mmd @ 1a2b3c4", for a synced slate. */
export function syncedLine(s) {
  if (!s?.repo) return ''
  const where = [s.repo, s.path].filter(Boolean).join(' ')
  if (s.bare) return `Not saved to ${where} yet`
  return `Synced with ${where}${s.commit ? ` @ ${String(s.commit).slice(0, 7)}` : ''}`
}

/** The slate's sync chip, short ("Synced: checkout.mmd @ 1a2b3c4", or "Synced with 2 files"); syncedLine is in its details. */
export function syncedChip(synced) {
  const rows = (Array.isArray(synced) ? synced : []).filter((s) => s?.repo)
  if (!rows.length) return ''
  if (rows.length > 1) return `Synced with ${rows.length} files`
  const [s] = rows
  const file = String(s.path || '').split('/').filter(Boolean).pop() || s.repo
  if (s.bare) return `Not saved yet: ${file}`
  return `Synced: ${file}${s.commit ? ` @ ${String(s.commit).slice(0, 7)}` : ''}`
}

/** What a synced slate says beside its line: changes waiting in a pull request, or the next save. */
export function syncedState(s, now = Date.now()) {
  if (!s) return ''
  if (s.state !== 'active') return 'Paused: edits are not saved to the repository until it is resumed.'
  if (s.bare) return 'Nothing is drawn here yet. Once you keep a drawing on this slate, its file follows.'
  if (s.savesDueAt) return `Your edits go to the repository ${until(s.savesDueAt, now)}.`
  // a pull request open: the call to action says where it waits (prCallOf), this line only that edits are in it
  if (s.pending || s.pullRequest?.state === 'open') return 'Changes wait in the pull request for a review.'
  return 'Up to date with the repository.'
}

/** A file for the browser to download (a Mermaid file from a waiting change): its name and text. */
export function downloadName(path) {
  return String(path || 'diagram.mmd').split('/').pop().replace(/[^\w.-]+/g, '-') || 'diagram.mmd'
}

/**
 * The standing-permission rows for an instance: each kind the manifest may write, its exact scope
 * (from the config: repos, channels, paths, files), and whether it is granted. Unchecked by default.
 * A kind the install has not verified (offered: false) is left out, never shown disabled.
 */
export function permissionRows(manifest, config = {}, grants = []) {
  return (manifest?.writes || []).filter((w) => w.offered !== false).map((w) => {
    // a recipe built from words posts to the channel its slot picks (customManifestOf: w.slot)
    // (or opens its pull request in the repository its slot picks, from its own branch, changing only its one file)
    const picked = w.slot ? (Array.isArray(config?.[w.slot]) ? config[w.slot] : []).slice(0, 1) : []
    const scope = w.slot ? (w.kind === 'github.pull_request' ? { repos: picked, branchPrefix: w.branch, paths: [w.path] } : { channels: picked }) : scopeFromConfig(w.kind, config)
    const grant = (grants || []).find((g) => g.kind === w.kind && !g.revokedAt)
    return { kind: w.kind, scope, text: writePermissionText(w.kind, scope), granted: Boolean(grant), grantId: grant?._id || grant?.grantId || null, expiresAt: grant?.expiresAt || null }
  })
}

export function scopeFromConfig(kind, config = {}) {
  const c = config || {}
  // Diagrams as code: one repository, its folder and each mapped file outside it, slatebox/ branches.
  if (kind === 'github.pull_request' && typeof c.repo === 'string') return { repos: [c.repo], branchPrefix: 'slatebox/', paths: syncPaths(c) }
  if (kind.startsWith('github.')) return { repos: c.repos || (c.repo ? [c.repo] : []), ...(kind === 'github.pull_request' && { paths: c.paths || ['docs/architecture/*.mmd'] }) }
  if (kind === 'slack.post') return { channels: c.postChannels || c.channels || [] }
  if (kind === 'google.write_sheet') return { files: c.fileNames || c.files || [] }
  // Linear: the teams the recipe reads, and only an issue's status or a project's target date.
  if (kind === 'linear.update_item') return { teams: c.teams || [], fields: ['state'] }
  if (kind === 'linear.update_project') return { teams: c.teams || [], fields: ['targetDate'] }
  if (kind === 'linear.comment') return { teams: c.teams || [] }
  return {}
}

// The events every recipe sends (enterprise/common/recipes/events.mjs), and what each means.
export const COMMON_EVENTS = Object.freeze([
  { id: 'run.started', label: 'A run started' },
  { id: 'run.finished', label: 'A run finished' },
  { id: 'run.failed', label: 'A run failed' },
  { id: 'slate.updated', label: 'A slate was updated' },
  { id: 'diagram.changed', label: 'A diagram changed (with its Mermaid)' },
  { id: 'approval.needed', label: 'A change outside Slatebox waits for approval' },
  { id: 'writeback.done', label: 'A change outside Slatebox was made' },
  { id: 'writeback.declined', label: 'A change outside Slatebox was declined' },
  { id: 'recipe.paused', label: 'The recipe paused' },
  { id: 'recipe.resumed', label: 'The recipe resumed' },
])

/** The outbound hook's checklist: the common events, then the recipe's own (none for a project-wide hook). */
export function hookEvents(manifest) {
  const own = (manifest?.events || []).map((id) => ({ id, label: humanize(id.replace(/\./g, ' ')), own: true }))
  return [...COMMON_EVENTS, ...own]
}

export const INTERCEPT_WORDS = Object.freeze({
  'graph.ready': 'Before it draws: add, change or drop parts of the diagram',
  'output.ready': 'After it draws: add up to 12 notes beside the legend',
  'writeback.proposed': 'Before a change outside Slatebox: approve, veto or hold it',
})

export function interceptPoints(manifest) {
  const points = [...(manifest?.intercepts || [])]
  if ((manifest?.writes || []).length && !points.includes('writeback.proposed')) points.push('writeback.proposed')
  return points.map((id) => ({ id, label: INTERCEPT_WORDS[id] || id }))
}

/** A URL an outbound hook or intercept may call: https, and not a local or private address (the server checks again). */
export function hookUrlProblem(url) {
  let u
  try { u = new URL(String(url || '').trim()) } catch { return 'Enter the full address, starting with https://' }
  if (u.protocol !== 'https:') return 'The address must start with https://'
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) return 'The address must be reachable on the internet.'
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === '::1' || /^f[cd]/i.test(host)) return 'The address must be reachable on the internet.'
  return null
}

/**
 * The curl sample for an inbound hook: the body signed with the hook's secret, as Slatebox signs
 * outbound ones (t=<unix>,v1=<hex hmac_sha256(secret, t + "." + body)>). The secret stays in an
 * environment variable; it is never written into the sample.
 */
export function inboundCurlSample(url, inputExample = {}) {
  const body = JSON.stringify({ reason: 'Called from my build', data: inputExample || {} })
  return [
    `BODY='${body.replace(/'/g, "'\\''")}'`,
    'T=$(date +%s)',
    'SIG=$(printf \'%s.%s\' "$T" "$BODY" | openssl dgst -sha256 -hmac "$SLATEBOX_HOOK_SECRET" | sed \'s/^.* //\')',
    `curl -X POST '${url}' \\`,
    "  -H 'Content-Type: application/json' \\",
    '  -H "Slatebox-Signature: t=$T,v1=$SIG" \\',
    '  -H "Slatebox-Delivery: $(uuidgen)" \\',
    '  --data "$BODY"',
  ].join('\n')
}

export function formatDuration(ms) {
  const n = Number(ms)
  if (!Number.isFinite(n) || n < 0) return ''
  if (n < 1000) return `${Math.round(n)} ms`
  const s = Math.round(n / 1000)
  if (s < 60) return `${s} s`
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

export function formatTokens(n) {
  const v = Number(n)
  if (!Number.isFinite(v) || v <= 0) return '0'
  if (v < 1000) return String(Math.round(v))
  if (v < 1e6) return `${(v / 1000).toFixed(v < 10000 ? 1 : 0).replace(/\.0$/, '')}k`
  return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M`
}

const TRIGGER_KIND_WORDS = { schedule: 'Schedule', vendor: 'Change', manual: 'Run now', inbound: 'Webhook' }

/** One row of the run history (RecipeRuns.jsx). */
export function runRow(run, now = Date.now()) {
  const stats = run?.stats || {}
  const added = stats.added || 0
  const updated = stats.updated || 0
  const removed = stats.removed || 0
  const writes = run?.writes || []
  const state = RUN_STATE_WORDS[run?.state] || run?.state || ''
  return {
    id: run?._id,
    when: ago(run?.startedAt || run?.dueAt, now),
    trigger: run?.trigger?.kind === 'vendor' ? (EVENT_TRIGGER_WORDS[run.trigger.event] || run.trigger.event) : (TRIGGER_KIND_WORDS[run?.trigger?.kind] || ''),
    preview: run?.mode === 'preview',
    state: run?.state === 'skipped' && run.skippedReason ? `${state}: ${SKIPPED_WORDS[run.skippedReason] || run.skippedReason}` : state,
    duration: formatDuration(run?.durationMs),
    tokens: formatTokens((stats.tokensIn || 0) + (stats.tokensOut || 0)),
    changes: added + updated + removed ? [added && `${added} added`, updated && `${updated} updated`, removed && `${removed} removed`].filter(Boolean).join(', ') : 'No changes',
    kept: stats.keptByPerson ? `${plural(stats.keptByPerson, 'note')} kept as people left them` : '',
    slates: run?.changes ? [...new Set(run.changes.map((c) => c.slateId))] : [],
    writes: writes.map((w) => ({ text: `${w.kind}${w.target?.repo ? ` · ${w.target.repo}` : ''}${w.target?.channel ? ` · ${w.target.channel}` : ''}`, state: w.state === 'card' ? 'waiting for approval' : w.state })),
    // whether the server is asked if it can be undone, and how (recipes.undoPlan)
    asksUndo: ['done', 'partial'].includes(run?.state) && (run?.changes || []).some((c) => ['saved', 'suggested'].includes(c.outcome)),
    log: (run?.log || []).map((l) => ({ ...l, when: ago(l.at, now) })),
    error: run?.error ? [run.error.name, run.error.code, run.error.status].filter(Boolean).join(' · ') : '',
  }
}

/** The window before Undo this run (recipes.undoPlan): what goes back on each slate, what stays, and until when it can be done. */
export function undoRunWords(plan) {
  const until = plan?.until ? new Date(plan.until).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : null
  return {
    title: 'Undo this run?',
    back: (plan?.slates || []).map((s) => ({ slateId: s.slateId, name: s.name, text: backWords(s) })),
    stays: staysWords(plan?.stays),
    later: [LATER_WORDS, ...(until ? [`You can undo this run until ${until}.`] : [])],
  }
}

/** What the page says once a run was undone. */
export const undoneWords = (done) => (done?.left ? `Undone. What somebody changed or stopped updating stayed (${done.left}).` : 'Undone.')

/** One row of a hook's delivery log. */
export function deliveryRow(d, now = Date.now()) {
  const words = { pending: 'Waiting to retry', delivered: 'Delivered', failed: 'Failed', dead: 'Gave up' }
  return {
    id: d?._id,
    event: d?.event,
    attempt: d?.attempt ?? 1,
    state: words[d?.state] || d?.state,
    code: d?.responseCode ?? '',
    duration: formatDuration(d?.durationMs),
    when: ago(d?.nextAt || d?.at, now),
  }
}

/** The recipes keeping notes on a slate, from recipes.notesOn's answer ({ recipes: [...] }). */
export function maintainedFrom(answer) {
  return Array.isArray(answer?.recipes) ? answer.recipes : []
}

// What a recipe does on the slate, in one short phrase: "Redraws this map from acme/api on every merge".
const DOES = Object.freeze({
  'github-architecture': (from) => `Redraws this map from ${from || 'GitHub'}`,
  'github-infrastructure': (from) => `Maps the infrastructure from ${from || 'GitHub'}`,
  'github-mermaid-sync': (from) => `Keeps this diagram in step with ${from || 'GitHub'}`,
  'github-pr-impact': (from) => `Shows what pull requests change in ${from || 'GitHub'}`,
  'linear-roadmap': () => 'Updates this roadmap from Linear',
  'linear-cycle-board': () => 'Updates this cycle board from Linear',
  'linear-release-map': () => 'Updates this release map from Linear',
  'slack-decision-log': () => 'Adds decisions from Slack',
  'slack-timeline': () => 'Updates this timeline from Slack',
  'slack-concepts': () => 'Updates this glossary from Slack',
  'slack-digest': () => 'Writes a digest from Slack',
  'google-sheet-board': () => 'Updates this board from Google Sheets',
  'google-design-doc': () => 'Updates these notes from a Google Doc',
  'project-index': () => 'Lists this project’s slates',
  'webhook-render': () => 'Redraws these notes',
})
// What starts it, as the end of that phrase.
const WHEN_EVENT = Object.freeze({
  'github.push': 'on every merge',
  'github.pull_request': 'on every pull request',
  'github.release': 'on every release',
  'linear.issue': 'as issues change',
  'linear.cycle': 'as cycles change',
  'linear.project': 'as projects change',
  'google.file_changed': 'when the file changes',
  'google.watch': 'when the file changes',
  'slack.message': 'as the channels talk',
})
const lowerFirst = (text) => (text ? text[0].toLowerCase() + text.slice(1) : '')

/** "on every merge", "every day at 03:00", "when its webhook is called", or '' (only by hand). */
export function recipeWhenWords(trigger) {
  if (!trigger?.kind) return ''
  if (trigger.kind === 'vendor') return WHEN_EVENT[trigger.event] || ''
  if (trigger.kind === 'schedule') return lowerFirst(cronWords(trigger.cron))
  if (trigger.kind === 'inbound') return 'when its webhook is called'
  if (trigger.kind === 'slate_saved') return 'when someone edits the slate'
  if (trigger.kind === 'recipe_event') return 'after another recipe changes the slate'
  return ''
}

/** "Redraws this map from acme/api on every merge": what a recipe keeping notes here does, in one phrase. */
export function recipeDoesLine(recipe) {
  const repo = recipe?.source?.repo ? String(recipe.source.repo) : ''
  const from = repo && recipe.source.more > 0 ? `${repo} and ${plural(recipe.source.more, 'more repository', 'more repositories')}` : repo
  const integration = recipe?.integration && INTEGRATION_WORDS[recipe.integration]
  const does = DOES[recipe?.recipeId]?.(from) || (from || integration ? `Updates these notes from ${from || integration}` : 'Updates these notes')
  const when = recipeWhenWords(recipe?.trigger)
  return when ? `${does} ${when}` : does
}

/**
 * The slate's "Kept up to date" panel: one row per recipe keeping notes here, from recipes.notesOn's
 * answer. Each row: the recipe's agent name and its integration (for its logo), what it does in one
 * phrase, how many notes it keeps, its last run, and where Open recipe goes (its project's Recipes
 * tab, only for people who can open the project).
 * Sync to GitHub (the keeper, sync-naming.mjs) is an option of the recipe it belongs to
 * (parentInstanceId): when that recipe keeps notes here too, the keeper is a sub-line of its row
 * (children: "Sync to GitHub: acme/api · Paused", with its own Show notes and Open recipe); otherwise
 * it is a row of its own, "GitHub architect · Sync to GitHub: acme/api" or "Sync to GitHub · acme/api".
 */
export function maintainedRows(instances, now = Date.now()) {
  const list = (Array.isArray(instances) ? instances : []).filter((i) => (i.noteIds || []).length)
  const shown = new Set(list.map((i) => i.instanceId))
  const pausedWords = (i) => (i.state && i.state !== 'active' ? stateChip(i.state).label : '')
  const openPath = (i) => (i.projectId ? `/projects/${encodeURIComponent(i.projectId)}?tab=recipes&recipe=${encodeURIComponent(i.instanceId)}` : null)
  const under = (i) => isKeeper(i) && i.parentInstanceId && i.parentInstanceId !== i.instanceId && shown.has(i.parentInstanceId)
  const titleOf = (i) => {
    if (!isKeeper(i)) return i.agentName || i.name || 'Recipe'
    const repo = keeperRepo(i)
    if (i.parentAgentName) return `${i.parentAgentName} · ${syncLine(repo)}`
    return repo ? `${SYNC_TO_GITHUB} · ${repo}` : SYNC_TO_GITHUB
  }
  const child = (i) => ({
    instanceId: i.instanceId,
    title: SYNC_TO_GITHUB,
    line: [syncLine(keeperRepo(i)), pausedWords(i)].filter(Boolean).join(' · '),
    meta: [plural(i.noteIds.length, 'note'), i.lastRunAt ? `last run ${ago(i.lastRunAt, now)}` : 'no runs yet'].join(' · '),
    noteIds: i.noteIds,
    openPath: openPath(i),
    // the keeper's own Sync to GitHub pull request, now that it sits under its recipe
    pullRequest: pullRequestCall(i.pullRequest),
  })
  return list.filter((i) => !under(i)).map((i) => {
    const meta = [plural(i.noteIds.length, 'note'), i.lastRunAt ? `last run ${ago(i.lastRunAt, now)}` : 'no runs yet', pausedWords(i), firstName(i.ownerName) && `runs for ${firstName(i.ownerName)}`].filter(Boolean)
    return {
      instanceId: i.instanceId,
      title: titleOf(i),
      integration: i.integration ?? null,
      does: recipeDoesLine(i),
      meta: meta.join(' · '),
      noteIds: i.noteIds,
      openPath: openPath(i),
      children: list.filter((k) => under(k) && k.parentInstanceId === i.instanceId).map(child),
      // its Sync to GitHub pull request: "Waiting for you: pull request #86 · Review and merge on GitHub ↗", or "Merged ✓ Dec 7"
      pullRequest: pullRequestCall(i.pullRequest),
    }
  })
}

/** The pill on the slate: "Kept up to date by GitHub architect", or "by 2 recipes". */
export function maintainedPill(instances) {
  const rows = maintainedRows(instances)
  if (!rows.length) return ''
  return `Kept up to date by ${rows.length === 1 ? rows[0].title : `${rows.length} recipes`}`
}

// The one line that tells Stop updating from Lock (More › Locked), and how editing a note counts.
export const STOP_VS_LOCK = 'Locking a note (More › Locked) keeps it as it is for everyone, people included.'
export const EDITING_STOPS = 'To move or edit a note, choose Stop updating first.'
export const PANEL_HINT = 'To keep a note as it is, select it and choose Stop updating.'

/**
 * The selection's notice in the note bar, when selected notes are kept up to date by a recipe:
 *   { noteIds, agents, title, explain, button, buttonLabel } or null.
 * noteIds: the selected notes any recipe keeps (Stop updating takes these; other selected notes are untouched).
 */
export function selectionNotice(instances, selectedIds) {
  const picked = new Set(selectedIds || [])
  const kept = (Array.isArray(instances) ? instances : []).map((i) => ({ agent: i.agentName || i.name || 'a recipe', noteIds: (i.noteIds || []).filter((id) => picked.has(id)) }))
    .filter((i) => i.noteIds.length)
  if (!kept.length) return null
  const noteIds = [...new Set(kept.flatMap((i) => i.noteIds))]
  const agents = [...new Set(kept.map((i) => i.agent))]
  const one = noteIds.length === 1
  const who = agents.length === 1 ? agents[0] : `${agents.length} recipes`
  return {
    noteIds,
    agents,
    title: one ? 'This note updates automatically' : `These ${noteIds.length} notes update automatically`,
    explain: `${who} ${agents.length === 1 ? 'changes' : 'change'} ${one ? 'it' : 'them'} when the source changes. ${one ? 'Locked while it updates' : 'Locked while they update'} automatically. Stop updating to move or edit ${one ? 'it' : 'them'}.`,
    button: 'Stop updating',
    buttonLabel: one ? 'Stop updating this note' : `Stop updating these ${noteIds.length} notes`,
  }
}

/** After Stop updating (done: how many it took), and after its Undo. */
export function stoppedWords({ agents = [], done = 0, failed = 0 } = {}) {
  const who = agents.length === 1 ? agents[0] : 'The recipes'
  const notes = done === 1 ? 'this note' : `these ${done} notes`
  const base = done ? `${who} won’t change ${notes} again.` : ''
  const miss = failed ? `${plural(failed, 'note')} couldn’t be changed. Try again.` : ''
  return [base, miss].filter(Boolean).join(' ')
}
export function resumedWords({ agents = [], done = 0, kept = 0 } = {}) {
  const who = agents.length === 1 ? agents[0] : 'The recipes'
  const base = done ? `${who} ${agents.length === 1 ? 'updates' : 'update'} ${done === 1 ? 'this note' : `these ${done} notes`} again.` : ''
  const stays = kept ? `${plural(kept, 'note')} changed since, so ${kept === 1 ? 'it stays' : 'they stay'} yours.` : ''
  return [base, stays].filter(Boolean).join(' ')
}

/**
 * The preview's slates as the wizard draws them, one picture each. A preview saves nothing, so its slates
 * have no shareId; SnapSlate draws into the element named slate_<shareId>, so every picture went into
 * the first card's (PROD 2026-12-06: one drawn card and 23 blank ones). Each gets a made-up id of its
 * own, never a real slate's (as library/previewSlate.mjs does), unique among the cards. Pure.
 */
export function previewCards(preview) {
  return (preview?.slates || []).map((s, i) => {
    const slate = s.slate && typeof s.slate === 'object' ? s.slate : {}
    const tag = String(`${s.role || ''}_${s.key || s.name || ''}`).replace(/[^A-Za-z0-9_]/g, '').slice(0, 40)
    return { ...s, slate: { ...slate, nodes: Array.isArray(slate.nodes) ? slate.nodes : [], shareId: `recipe_preview_${i}_${tag}` } }
  })
}

/** What one preview slate holds, for its caption: "30 notes · 18 connectors", or "Empty for now". */
export function previewCaption(s) {
  const c = s?.counts || {}
  const n = (k) => Number(c[k]) || 0
  return [n('notes') && plural(n('notes'), 'note'), n('connectors') && plural(n('connectors'), 'connector'), n('cards') && plural(n('cards'), 'card')].filter(Boolean).join(' · ') || 'Empty for now'
}

/** The first run's preview, in one line: "Makes 3 slates · 42 notes, 18 connectors · about 12k tokens", or why there is none yet. */
export function previewSummary(preview, { inbound = false } = {}) {
  const slates = preview?.slates || []
  if (!slates.length) return inbound ? 'Nothing to show yet: the first slate comes when something is posted to it.' : 'It makes no slate from what you chose yet.'
  const sum = (k) => slates.reduce((n, s) => n + (Number(s.counts?.[k]) || 0), 0)
  const parts = [`Makes ${plural(slates.length, 'slate')}`]
  const what = [sum('notes') && plural(sum('notes'), 'note'), sum('connectors') && plural(sum('connectors'), 'connector'), sum('cards') && plural(sum('cards'), 'card')].filter(Boolean)
  if (what.length) parts.push(what.join(', '))
  const tokens = (preview?.tokens?.in || 0) + (preview?.tokens?.out || 0)
  if (tokens) parts.push(`about ${formatTokens(tokens)} tokens a run`)
  return parts.join(' · ')
}

/** What the recipes UI shows here: 'on', 'off-admin' (the switch, for a server admin) or 'hidden'. */
export function recipesAvailability({ answer = null, error = null, admin = false } = {}) {
  if (answer && !error) return 'on'
  const code = error?.error || error?.code
  if (code === 'recipes_off') return admin ? 'off-admin' : 'hidden'
  return 'hidden'
}

/** A refusal from a recipes.* action, in words to show. */
export function recipeErrorWords(error) {
  const code = error?.error || error?.code
  const words = {
    recipes_off: RECIPES_OFF_COPY,
    recipes_team_off: 'Your team’s admins have turned recipes off for the team.',
    limit_instances: 'You have the most recipes one person can run. Delete one first.',
    rate_limited: 'It ran a lot in the last hour. Try again later.',
    needs_sign_in: 'Its integration needs signing in again.',
    forbidden: 'You don’t have permission to do that here.',
    bad_config: 'Some settings need fixing.',
    not_found: 'This recipe isn’t here any more.',
    timeout: 'The preview took too long. Try fewer repos or channels.',
  }
  // a Sync to GitHub refusal (enterprise/common/recipes/repo-sync.mjs): the server's sentence when it gave one
  return words[code] || error?.reason || REPO_SYNC_ERRORS[code]?.words || 'That didn’t work. Try again.'
}

export const DESCRIBE_PROMPT = 'Describe what it should keep up to date'
export const DESCRIBE_EXAMPLE = 'Every Monday at 9, put open Linear bugs for the Web team on a triage board and post the link in #eng.'

/**
 * What a recipe built from words reads as a manifest for the UI's cards and menus (its agent, its
 * outputs, whether it posts), from the instance's own spec. Built-ins use the catalog's manifest.
 */
export function customManifestOf(instance) {
  const spec = instance?.spec
  if (!spec) return null
  return {
    id: 'custom', label: spec.name, summary: spec.summary, agentName: spec.agentName || 'Recipe agent', integration: null, connected: true,
    outputs: [{ role: 'main', name: spec.into?.name || spec.name, kind: spec.make?.kind === 'board' ? 'board' : 'diagram' }],
    writes: (spec.write || []).map((w) => ({ kind: w.kind, slot: String(w.to || '').replace(/[{}]/g, ''), ...(w.kind === 'github.pull_request' && { path: w.path, branch: specBranch(spec, instance._id || instance.instanceId) }) })), triggers: [{ kind: spec.when?.kind || 'manual' }], configSchema: instance.configSchema || null,
  }
}

/** The card line a picked slot shows: its label words, or what is still to pick. */
export const slotWords = (slot, picked) => (picked?.length ? picked.join(', ') : `Pick ${slot.max === 1 ? 'a' : 'the'} ${String(slot.label || 'choice').toLowerCase()}`)

/** "Update available · Review": a newer version of the library item a recipe was added from. */
export const updateLine = (newer) => (newer ? `Update available (version ${newer}) · Review` : '')

/** The audience choices of Save to library, in order. */
export const AUDIENCE_CHOICES = Object.freeze([
  { audience: 'private', label: 'Just me', help: 'Only you see it in your library.' },
  { audience: 'team', label: 'My team', help: 'Everyone in your team can use it now. No review.' },
  { audience: 'public', label: 'Everyone (reviewed)', help: 'Sent for review. Once approved, anyone can find and use it.' },
])

/** An instance's schedule (its schedule trigger), or null. */
export const scheduleOf = (triggers = []) => (triggers || []).find((t) => t?.kind === 'schedule') || null

/**
 * Its triggers with this schedule: a built-in recipe's schedule (Living architecture's 03:00) is the
 * instance's own to change, in the person's time zone, no more often than every 15 minutes (the server
 * checks again). null cron drops the schedule.
 */
export function withSchedule(triggers = [], cron, tz = 'UTC') {
  const rest = (triggers || []).filter((t) => t?.kind !== 'schedule')
  if (!cron) return rest
  const at = (triggers || []).findIndex((t) => t?.kind === 'schedule')
  const next = { kind: 'schedule', cron: String(cron).trim().split(/\s+/).join(' '), tz: tz || 'UTC' }
  const out = [...rest]
  out.splice(at >= 0 ? Math.min(at, out.length) : out.length, 0, next)
  return out
}

/**
 * A draft's triggers as its setup shows them: a draft is not on yet, so the schedule it came with
 * (Living architecture's 03:00, made on the server in UTC) is a time in the person's own zone. The
 * dialog says "In your time zone", so that is what is saved, and the schedule runs there.
 */
export function draftTriggers(triggers = [], tz = 'UTC') {
  return (triggers || []).map((t) => (t?.kind === 'schedule' ? { ...t, tz: tz || 'UTC' } : t))
}

/** The time zone words a schedule shows: its own zone, and the person's when theirs is another. */
export function scheduleZoneWords(scheduled, mine) {
  const zone = scheduled?.tz || 'UTC'
  return zone === mine ? `Times are in your time zone (${zone}).` : `Times are in ${zone}. Yours is ${mine}.`
}

/** Whether a recipe's setup offers a schedule to change (a built-in that runs on one). */
export const offersSchedule = (manifest) => manifest?.id !== 'custom' && (manifest?.triggers || []).some((t) => t.kind === 'schedule')

export const triggerKey = (t) => (t.kind === 'vendor' || t.kind === 'recipe_event' ? `${t.kind}:${t.event}` : t.kind)

/** A config as it is sent: a sync map's rows with no slate picked yet are left out. */
export function withoutEmptyMaps(config = {}) {
  if (!Array.isArray(config?.maps)) return config
  return { ...config, maps: config.maps.filter((m) => m && typeof m.shareId === 'string' && m.shareId) }
}

/** recipes.get's live permissions as the permission rows read them (_id, kind). */
export function grantsOf(got) {
  return (got?.grants || got?.permissions || []).map((g) => ({ ...g, _id: g._id || g.grantId }))
}


/** How many of the recipes' suggestions on a slate were kept (agentSuggestions actions from a recipe's agent). */
export function keptFromRecipes(actions = []) {
  let n = 0
  for (const action of actions || []) {
    if (action?.origin !== 'recipe') continue
    for (const item of action.items || []) if (item?.state === 'kept') n += 1
  }
  return n
}

/** "Apply future updates automatically?", asked once after the first Keep: its words. */
export function autoAskWords(ask = {}) {
  const agent = ask.agentName || 'This recipe'
  return {
    title: 'Apply future updates automatically?',
    body: `${agent} keeps ${ask.name || 'these slates'} up to date. Yes: its next runs save their changes directly, and each run is one undo. Not now: they keep arriving as suggestions for you to keep.`,
    after: 'You can change this any time on its card in the project\'s Recipes tab. Its status slate says which it does.',
  }
}

// ── Sync to GitHub (every recipe: enterprise/common/recipes/repo-sync.mjs) ──────────────────────────
export { repoSyncLine, permissionWords }

/** What a sync is doing, as its Settings and card say it (RepoSyncView.state). */
export const REPO_SYNC_STATE_WORDS = Object.freeze({
  off: 'Not synced',
  waiting: 'Waiting for its first sync',
  syncing: 'Syncing now',
  ok: 'Up to date',
  held: 'Some files are held',
  failing: 'Syncing failed',
  paused: 'Sync paused',
})
export const repoSyncStateWords = (view) => REPO_SYNC_STATE_WORDS[view?.on === false ? 'off' : view?.state] || REPO_SYNC_STATE_WORDS.waiting

export const REPO_SYNC_SWITCH = 'Keep these slates in a GitHub repo'
export const REPO_SYNC_HELP = 'Slatebox writes their files in one folder of the repository and nowhere else. Off by default.'
export const REPO_SYNC_OFF_NOTE = 'Turning it off keeps the files already in the repository.'
export const EACH_READ_REPO_WORDS = 'Each repository it reads'

/** The warning shown with Commit to the default branch: "Changes go straight to main with no review. ..." */
export function defaultBranchWarning(branch) {
  const name = branch || 'the default branch'
  return `Changes go straight to ${name} with no review. Anyone watching ${name} sees each update.`
}

/** "How it writes": a pull request (default), commits to a branch, or commits to the default branch (warned). */
export function repoSyncModeChoices(defaultBranch) {
  return [
    { value: 'pull_request', label: 'Pull request', help: 'One pull request, kept up to date. You merge it.' },
    { value: 'branch', label: 'Commit to a branch', help: 'Commits go to a branch you name, never the default one. No pull request.' },
    { value: 'default_branch', label: `Commit to ${defaultBranch || 'the default branch'}`, help: defaultBranchWarning(defaultBranch || null) },
  ]
}

/** The repository picker's choices: "Each repository it reads" first for a recipe that reads repositories. */
export function repoChoices(options = [], { perRepo = false } = {}) {
  const listed = (options || []).filter((o) => typeof o?.value === 'string').map((o) => ({ value: o.value, label: o.label || o.value }))
  return perRepo ? [{ value: EACH_READ_REPO, label: EACH_READ_REPO_WORDS }, ...listed.filter((o) => o.value !== EACH_READ_REPO)] : listed
}

/** "acme/api is public. Anyone on the internet will be able to read these 3 slates, including ones only your team can see now." */
export function publicConfirmWords(repo, count, recipeId = null, { onlyClouds = false } = {}) {
  const also = publicAlso(recipeId)
  const n = Number.isInteger(count) && count > 0 ? count : null
  const where = `${repo || 'This repository'} is public. Anyone on the internet will be able to read`
  const said = onlyClouds ? `${where} what this recipe keeps there.` : n === 1 ? `${where} this slate, which only your team can see now.` : `${where} ${n ? `these ${n} slates` : 'these slates'}, including ones only your team can see now.`
  return also ? `${said} ${also}` : said
}
export const PUBLIC_CONFIRM_LABEL = 'I understand: anyone can read these slates there'
/** What a card that waits for a yes to a public repository says: with a box to tick under it, what to do with that. */
export const waitingWords = (why, mine) => (mine && why.fact && why.said ? `${why.fact} Tick the box below, then approve.` : why.words)

/**
 * A fix row for a sync refusal or check: { code, words, fix, url } from REPO_SYNC_ERRORS, the server's own
 * words first. Takes a refused call (Meteor.Error: error, reason, details), a check's fix, or a code.
 */
export function repoSyncFix(given) {
  if (!given) return null
  const code = typeof given === 'string' ? given : given.code || given.error || null
  if (!code) return null
  const known = REPO_SYNC_ERRORS[code] || null
  const details = (typeof given === 'object' && (given.details?.details ?? given.details)) || {}
  const words = (typeof given === 'object' && (given.words || given.reason)) || known?.words || null
  if (!words) return null
  return { code, words, fix: known?.fix || null, url: (typeof given === 'object' && given.url) || details.fixUrl || details.connectUrl || null }
}

/** The fix rows a repository check shows (RepoCheck): not installed, cannot write, protected, folder taken, public. */
export function repoCheckRows(check) {
  if (!check) return []
  const rows = []
  if (check.fix) rows.push(repoSyncFix(check.fix))
  else if (check.installed === false) rows.push(repoSyncFix('github_not_installed'))
  else if (check.canWrite === false) rows.push(repoSyncFix('app_cannot_write'))
  if (check.branchProtected && !rows.some((r) => r?.code === 'protected_branch')) rows.push(repoSyncFix('protected_branch'))
  if (check.folderTaken && !rows.some((r) => r?.code === 'folder_taken')) rows.push({ ...repoSyncFix('folder_taken'), words: `“${check.folderTaken.name || 'Another recipe'}” already keeps that folder in this repository. Pick another folder.` })
  return rows.filter(Boolean)
}

/** The checks of each repository a recipe will read as one: the first thing to fix, by its repository, and every public one. */
export function checkOfEach(checks) {
  const wrong = checks.find((c) => c.fix)
  const open = checks.filter((c) => c.installed !== false && c.private === false && c.publicWarning)
  return {
    repo: EACH_READ_REPO, installed: checks.every((c) => c.installed !== false), canRead: checks.every((c) => c.canRead !== false), canWrite: checks.every((c) => c.canWrite !== false), private: !open.length,
    sharesWith: [], publicWarning: open.length ? { ...open[0].publicWarning, repos: open.map((c) => c.repo) } : null,
    fix: wrong ? { ...wrong.fix, ...(checks.length > 1 && wrong.fix.words && { words: `${wrong.repo}: ${wrong.fix.words}` }) } : null,
  }
}

/** "Shares pull request #86 with Living architecture: infrastructure", or ''. */
export function sharesWithLine(sharesWith = [], pr = null) {
  const names = (sharesWith || []).map((s) => s?.name).filter(Boolean)
  if (!names.length) return ''
  return `Shares ${pr?.number ? `pull request #${pr.number}` : 'its pull request'} with ${names.join(', ')}`
}

/** The last sync, in one line: when, the pull request or commit, files changed, held and waiting. */
export function repoSyncLastLine(last, now = Date.now()) {
  if (!last) return 'Not synced yet.'
  const parts = [last.at ? `Last synced ${ago(last.at, now)}` : 'Last synced']
  if (last.pr?.number) parts.push(`pull request #${last.pr.number}${last.pr.state && last.pr.state !== 'open' ? ` (${last.pr.state})` : ''}`)
  else if (last.commit?.sha) parts.push(`commit ${String(last.commit.sha).slice(0, 7)}`)
  parts.push(`${last.written ?? 0} ${last.written === 1 ? 'file' : 'files'} changed`)
  if (last.held?.length) parts.push(`${last.held.length} held`)
  if (last.waiting?.length) parts.push(`${last.waiting.length} waiting for permission`)
  return parts.join(' · ')
}

/** A recipe card's "Syncs to …" line, or '' when it is not synced. */
export const syncsToLine = (repoSync) => (repoSync?.on ? `Syncs to ${repoSyncLine(repoSync)}` : '')

/** The permission sentence for a sync, as the grant describes it ("Open one pull request in acme/api ..."). */
export const repoSyncPermission = (repoSync) => (repoSync?.on && repoSync?.repo ? `${permissionWords(repoSync)}.` : '')

/** The keeper permissions a source recipe shows under Changes outside Slatebox (recipes.get grants with via: repoSync). */
export function repoSyncGrantRows(grants = []) {
  return (grants || []).filter((g) => g?.via === 'repoSync' && !g.revokedAt).map((g) => ({
    kind: g.kind, via: 'repoSync', granted: true, grantId: g._id || g.grantId || null,
    text: g.describe || writePermissionText(g.kind, g.scope || {}), expiresAt: g.expiresAt || null,
  }))
}

/** A one-way synced file's line on its slate: "Synced to acme/api docs/roadmap/roadmap.md, edit here". */
export function oneWayLine(s) {
  if (!s?.repo) return ''
  return `Synced to ${[s.repo, s.path].filter(Boolean).join(' ')}, edit here`
}
/** The kinds the recipe rebuilds or a person edits only in Slatebox: their files are never read back. */
export const ONE_WAY_KINDS = Object.freeze(['board', 'document', 'status', 'mindmap', 'gantt'])
export const isOneWay = (s) => Boolean(s && (s.direction === 'one-way' || ONE_WAY_KINDS.includes(s.kind)))

/** A public repository and slates only the team sees: the person ticks the confirm first (a recipe's check says so). */
export const needsPublicConfirm = (value, check) => Boolean(value?.on && check && check.private === false && check.publicWarning)

/**
 * Whether Sync to GitHub's step (or Save in Settings) must wait: off never waits; on waits for a fine
 * setting (normalizeRepoSync's problems), the public-repository tick, and the default-branch tick.
 */
export function repoSyncBlocked({ value, manifest, name = null, check = null, confirmed = false, confirmedDefault = false } = {}) {
  if (!value?.on) return false
  if (normalizeRepoSync(value, manifest, { name }).problems.length) return true
  if (needsPublicConfirm(value, check) && !confirmed) return true
  // nothing to sync with on this server yet (no GitHub App), or a branch another recipe writes another way
  if (['github_app_missing', 'mode_conflict'].includes(check?.fix?.code)) return true
  if (value.mode === 'default_branch' && !confirmedDefault) return true
  return false
}

/** A recipe card's pull request line (the stored record from recipes.forProject, or recipes.list's pullRequest). */
export const recipePullRequest = (instance, options) => pullRequestCall(instance?.pullRequest || instance?.syncPullRequest, options)
