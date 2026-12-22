// A recipe as data (slatebox.recipe/1): what a person built in plain words, checked, described and
// stripped by one pure module the server, the browser and the library share. A spec never holds a
// binding: the channels, repositories and teams a person picks, the slates a recipe keeps, its
// permissions, webhooks and their secrets live with the person's own copy (the instance's config,
// recipeHooks and the grant tables), never here. So a spec can be banked in the library and used by
// anyone, who then picks and connects their own.
//
// The one engine that runs a spec (enterprise/recipes/custom/) reads only from READ_OPS and writes
// only the kinds in SPEC_WRITE_KINDS, each one asking a person first until they allow it. A spec
// whose engine names a built-in recipe carries only that recipe's non-personal preset.
//
// Pure: no imports outside imports/api/common/. Tested in scripts/recipe-spec.test.mjs.
import { LIBRARY_CATEGORIES, secretInPath } from './library-model.mjs'

export const RECIPE_SCHEMA = 'slatebox.recipe/1'
export const MIN_SCHEDULE_MINUTES = 15

export const SPEC_LIMITS = Object.freeze({
  bytes: 16 * 1024, name: 80, summary: 280, agentName: 40, instruction: 1200, slateName: 120, label: 60,
  reads: 4, writes: 2, slots: 8, agentCalls: 1, cron: 100, tz: 64, path: 200, range: 40, filterText: 60, preset: 2048, template: 200,
})

// The recipes Slatebox carries as code: a spec with one of these engines only presets it.
export const BUILTIN_RECIPE_IDS = Object.freeze([
  'github-architecture', 'github-infrastructure', 'github-pr-impact', 'github-mermaid-sync',
  'linear-roadmap', 'linear-cycle-board', 'linear-release-map',
  'slack-decision-log', 'slack-timeline', 'slack-concepts', 'slack-digest',
  'google-sheet-board', 'google-design-doc', 'webhook-render', 'project-index',
  // SharePoint and OneDrive (dark until settings.connectors.microsoftImport.enabled; no library template)
  'sharepoint-diagram',
])
// When each built-in runs as it comes: its manifest's default triggers (enterprise/recipes/<id>/manifest.mjs,
// default: true), in the manifest's order, without their debounce. Here so the library's card can say when a
// recipe repeats without the enterprise code; scripts/recipe-spec.test.mjs checks it against the manifests.
export const BUILTIN_RECIPE_TRIGGERS = Object.freeze({
  'github-architecture': [{ kind: 'vendor', event: 'github.push' }, { kind: 'vendor', event: 'github.pull_request', when: 'prComments' }, { kind: 'schedule', cron: '0 3 * * *' }],
  'github-infrastructure': [{ kind: 'vendor', event: 'github.push' }, { kind: 'schedule', cron: '0 */6 * * *' }],
  'github-pr-impact': [{ kind: 'vendor', event: 'github.pull_request' }],
  'github-mermaid-sync': [{ kind: 'vendor', event: 'github.push' }, { kind: 'slate_saved' }, { kind: 'recipe_event', event: 'architecture.updated' }],
  'linear-roadmap': [{ kind: 'vendor', event: 'linear.project' }, { kind: 'schedule', cron: '0 3 * * *' }],
  'linear-cycle-board': [{ kind: 'vendor', event: 'linear.issue' }, { kind: 'vendor', event: 'linear.cycle' }, { kind: 'schedule', cron: '30 3 * * *' }],
  'linear-release-map': [{ kind: 'vendor', event: 'github.release' }, { kind: 'schedule', cron: '15 4 * * *' }],
  'slack-decision-log': [{ kind: 'vendor', event: 'slack.message' }, { kind: 'schedule', cron: '0,30 7-19 * * 1-5' }, { kind: 'schedule', cron: '0 18 * * *' }],
  'slack-timeline': [{ kind: 'vendor', event: 'slack.message' }, { kind: 'schedule', cron: '0,30 7-19 * * 1-5' }, { kind: 'schedule', cron: '30 18 * * *' }],
  'slack-concepts': [{ kind: 'schedule', cron: '0 8 * * 1' }, { kind: 'vendor', event: 'slack.message' }],
  'slack-digest': [{ kind: 'schedule', cron: '30 7 * * 1' }],
  'google-sheet-board': [{ kind: 'vendor', event: 'google.file_changed' }],
  'google-design-doc': [{ kind: 'vendor', event: 'google.file_changed' }],
  'webhook-render': [{ kind: 'inbound' }],
  'project-index': [{ kind: 'schedule', cron: '0 * * * *' }],
  'sharepoint-diagram': [{ kind: 'vendor', event: 'microsoft.file_changed' }],
})
// The preset fields a built-in may carry: how it looks and when it runs, never what it reads.
export const PRESET_FIELDS = Object.freeze(['format', 'merge', 'component', 'cron', 'sections', 'presentation', 'text', 'style', 'pairsWith'])

export const TRIGGER_KINDS_CUSTOM = Object.freeze(['schedule', 'vendor', 'inbound', 'slate_saved', 'manual', 'call_ended'])
export const VENDOR_EVENTS = Object.freeze({
  'github.push': 'github', 'github.pull_request': 'github', 'github.release': 'github',
  'linear.issue': 'linear', 'linear.project': 'linear', 'linear.cycle': 'linear',
  'slack.message': 'slack', 'google.file_changed': 'google',
})

// What a slot picks, from whose connection.
export const PICKERS = Object.freeze({
  'linear-teams': { vendor: 'linear', what: 'Linear team', many: 'Linear teams' },
  'slack-channels': { vendor: 'slack', what: 'Slack channel', many: 'Slack channels' },
  repos: { vendor: 'github', what: 'repository', many: 'repositories' },
  slatemaps: { vendor: null, what: 'slate in this project', many: 'slates in this project' },
  'google-file': { vendor: 'google', what: 'Google file', many: 'Google files' },
})

// Every read a spec may name: read-only, from the person's own connection or the recipe's own project.
//   slot   the picker its slot must be (null: no slot)
//   words  how the card says it ("open issues in Linear")
export const READ_OPS = Object.freeze({
  'linear.issues': { vendor: 'linear', slot: 'linear-teams', words: 'issues in Linear', budget: 6 },
  'linear.projects': { vendor: 'linear', slot: 'linear-teams', words: 'projects in Linear', budget: 4 },
  'linear.active_cycle': { vendor: 'linear', slot: 'linear-teams', words: 'the current Linear cycle', budget: 6 },
  'github.releases': { vendor: 'github', slot: 'repos', words: 'releases on GitHub', budget: 2 },
  'github.compare': { vendor: 'github', slot: 'repos', words: 'new commits on GitHub', budget: 3 },
  'github.contents': { vendor: 'github', slot: 'repos', words: 'a file in the repository', budget: 2 },
  'slack.channel_messages': { vendor: 'slack', slot: 'slack-channels', words: 'decisions, commitments and questions in Slack', budget: 24 },
  'google.sheet_values': { vendor: 'google', slot: 'google-file', words: 'rows of a Google Sheet', budget: 2 },
  'google.document': { vendor: 'google', slot: 'google-file', words: 'a Google Doc', budget: 2 },
  'inbound.payload': { vendor: null, slot: null, words: 'what your systems post to its webhook', budget: 0 },
  event: { vendor: null, slot: null, words: 'what started the run', budget: 0 },
  'slate.notes': { vendor: null, slot: 'slatemaps', words: 'notes on slates in this project', budget: 0 },
})
export const READ_OP_NAMES = Object.freeze(Object.keys(READ_OPS))

// The changes outside Slatebox a spec may propose (a subset of the runtime's WRITE_KINDS). Each asks
// the person first, on its card, until they give it a standing permission themselves.
//   slack.post            the link or a short summary, in a channel the person picks
//   github.pull_request   the diagram it keeps, as one Mermaid file (path, .mmd or .md) in a repository
//                         the person picks, on its own slatebox/ branch (specBranch), in one pull request
//                         a person merges: never the default branch, never merged, never another path
//                         (the GitHub vendor's hard limits, enterprise/server/recipes/vendors/github/perform.mjs)
export const SPEC_WRITE_KINDS = Object.freeze(['slack.post', 'github.pull_request'])
const WRITE_TARGET = Object.freeze({ 'slack.post': 'slack-channels', 'github.pull_request': 'repos' })
const WRITE_KEYS = Object.freeze({ 'slack.post': ['kind', 'to', 'text', 'mode'], 'github.pull_request': ['kind', 'to', 'path', 'mode'] })
// A file a pull request may change: a Mermaid file or a Markdown file, inside the repository.
export const SPEC_FILE_PATH = /^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[\w./-]{1,200}\.(?:mmd|md)$/

// Files a person keeps that a recipe built from words never takes over, whatever their folder: a
// project's own documents and the instructions people give coding agents, and anything in a hidden
// folder (.github/, .cursor/). Slatebox also never replaces a file it did not write (the GitHub
// vendor's onlyOurs hard limit); this keeps such paths out of a spec in the first place.
const RESERVED_FILE = /^(?:readme|changelog|contributing|license|licence|security|code_of_conduct|support|governance|codeowners|agents|agent|claude|gemini|copilot-instructions|conventions|llms|llms-full|notice|authors)\.(?:mmd|md)$/i
/** Why a path is one a recipe built from words may not keep, or null. */
export function reservedSpecPath(path) {
  const parts = `${path ?? ''}`.split('/')
  if (parts.some((p) => p.startsWith('.'))) return 'a hidden folder'
  if (RESERVED_FILE.test(parts.at(-1))) return `${parts.at(-1)}, a file people keep`
  return null
}

/**
 * The branch a recipe built from words opens its pull request from: its own, named after the recipe
 * itself (slatebox/recipe-<its id>), so two recipes never share one (even with the same name), a
 * rename keeps the same pull request, and it never meets slatebox/architecture (Living
 * architecture's). Without the id (a draft not added yet): the shape it will have.
 */
export function specBranch(spec, instanceId = null) {
  const id = `${instanceId ?? ''}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)
  return id ? `slatebox/recipe-${id}` : 'slatebox/recipe-…'
}
export const SPEC_BRANCH = /^slatebox\/recipe-[A-Za-z0-9_-]{1,40}$/

// The boards a spec may keep (the same list webhook-render draws: enterprise/recipes/webhook-render/manifest.mjs RENDER_COMPONENTS).
export const BOARD_COMPONENTS = Object.freeze(['team-board', 'launch-plan', 'hiring-plan', 'sales-pipeline', 'now-next-later', 'retro', 'triage', 'impact-effort', 'goals-owners', 'customer-go-live', 'incident-review'])
export const LANES_BY = Object.freeze(['status', 'assignee', 'label', 'project', 'channel', 'date'])
export const MAKE_KINDS = Object.freeze(['board', 'graph', 'mermaid', 'text'])
export const SINCE = Object.freeze(['last_run', '1d', '7d', '30d'])
// A read's filter (linear.issues only): Linear's priorities by name, as Linear numbers them (1 is urgent).
export const PRIORITIES = Object.freeze({ urgent: 1, high: 2, medium: 3, low: 4 })
export const FILTER_KEYS = Object.freeze(['state', 'label', 'assignee', 'priority'])
// The reads a filter applies to (the engine reads each filter key only there).
const FILTERED_READS = Object.freeze(['linear.issues'])
export const CARD_FIELDS = Object.freeze(['key', 'label', 'lane', 'owner', 'due', 'link'])
export const ITEM_FIELDS = Object.freeze(['key', 'label', 'link', 'at', 'status', 'assignee', 'label_name', 'project', 'channel', 'date', 'owner', 'due', 'kind', 'text'])
const TEMPLATE_FILTERS = /^(date|lower|count|first:\d{1,2})$/
const NAME = /^[a-z][a-z0-9_]{0,23}$/
// Words a listed name never uses (server/actions/agent-surface.mjs keeps the same list for tools).
const PROMOTIONAL = ['free', 'best', 'miro', 'alternative']

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const text = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
const strings = (value, out = []) => {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out))
  else if (isObj(value)) Object.values(value).forEach((v) => strings(v, out))
  return out
}

// ---------- what a spec must never hold ----------
const TOKEN = /\b(?:xox[abposr]-[A-Za-z0-9-]{6,}|gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|lin_(?:api|oauth)_[A-Za-z0-9]{10,}|sk-[A-Za-z0-9_-]{10,}|glpat-[A-Za-z0-9_-]{10,}|AKIA[0-9A-Z]{12,})/
const URLISH = /\b(?:https?|ftp|wss?):\/\/|\bwww\.[a-z0-9-]+\.[a-z]/i
const USERINFO = /:(?<=\b[a-z][a-z0-9+.-]*:)\/\/[^\s/@]+@/i
const EMAIL = /[A-Za-z0-9._%+-]@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/
const PHONE = /(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/
// Ids that belong in a slot: Slack channel, user and team ids, UUIDs (Linear, Google), Linear issue keys are fine.
const ID_LITERAL = /\b(?:[CGUTW](?=[A-Z0-9]*\d)[A-Z0-9]{8,12}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|1[A-Za-z0-9_-]{32,43})\b/

/** Whether a string holds what looks like a secret: a token's shape, or a long random code (library-model secretInPath). */
export function secretIn(value) {
  const s = String(value || '')
  if (TOKEN.test(s)) return 'what looks like an access token'
  for (const word of s.split(/[\s,;"'()[\]{}<>]+/)) {
    if (word.length < 16) continue
    const found = secretInPath('https://check.invalid/' + encodeURIComponent(word))
    if (found && !/^a word like/.test(found.why)) return found.why
  }
  return null
}

// ---------- templates ----------
/** The parts of a template: {date} {title}, or a path fill {item.label|lower}. → [{ name, path, filters }] or throws a sentence. */
export function templateParts(template, { names = [] } = {}) {
  const out = []
  for (const m of String(template).matchAll(/\{([^{}]*)\}/g)) {
    const [head, ...filters] = m[1].split('|').map((s) => s.trim())
    if (!filters.every((f) => TEMPLATE_FILTERS.test(f))) throw new Error(`"{${m[1]}}" uses a filter Slatebox does not have (date, lower, first:N, count).`)
    if (head === 'date' || head === 'title') { out.push({ name: head, path: null, filters }); continue }
    const [name, field, ...rest] = head.split('.')
    if (rest.length || !NAME.test(name || '') || (field !== undefined && !ITEM_FIELDS.includes(field))) throw new Error(`"{${m[1]}}" is not something Slatebox can fill in.`)
    if (names.length && !names.includes(name) && name !== 'item') throw new Error(`"{${m[1]}}" names nothing the recipe reads.`)
    out.push({ name, path: field ?? null, filters })
  }
  if (/[{}]/.test(String(template).replace(/\{[^{}]*\}/g, ''))) throw new Error('A brace in a name is not closed.')
  return out
}

/** A template filled in: { date, title, ...values }; item fields by path. Pure. */
export function fillTemplate(template, values = {}) {
  return String(template).replace(/\{([^{}]*)\}/g, (_m, inner) => {
    const [head, ...filters] = inner.split('|').map((s) => s.trim())
    const [name, field] = head.split('.')
    let value = field ? values[name]?.[field] : values[head]
    for (const f of filters) {
      if (f === 'lower') value = String(value ?? '').toLowerCase()
      else if (f === 'count') value = Array.isArray(value) ? value.length : value ? 1 : 0
      else if (f === 'date') value = typeof value === 'string' || typeof value === 'number' ? new Date(value).toISOString().slice(0, 10) : ''
      else if (f.startsWith('first:')) value = Array.isArray(value) ? value.slice(0, Number(f.slice(6))) : String(value ?? '').slice(0, Number(f.slice(6)))
    }
    if (Array.isArray(value)) return value.map((v) => (isObj(v) ? v.label ?? '' : v)).join(', ')
    return value === undefined || value === null ? '' : String(value)
  })
}

// ---------- cron, enough to check and say it ----------
const CRON_FIELD = /^(\*|\d{1,2}(-\d{1,2})?)(\/\d{1,2})?(,(\*|\d{1,2}(-\d{1,2})?)(\/\d{1,2})?)*$/
const WEEKDAY_NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays']
function expand(field, min, max) {
  const out = new Set()
  for (const part of field.split(',')) {
    const [range, stepText] = part.split('/')
    const step = stepText ? Number(stepText) : 1
    let [a, b] = range === '*' ? [min, max] : range.split('-').map(Number)
    if (b === undefined) b = stepText ? max : a
    if (!(a >= min && b <= max && a <= b && step >= 1)) return null
    for (let v = a; v <= b; v += step) out.add(v)
  }
  return [...out].sort((x, y) => x - y)
}
/** A five-field schedule, checked: → { ok, minutes, hours, weekdays, gap } or { ok: false, problem }. */
export function readCron(cron) {
  const parts = String(cron || '').trim().split(/\s+/)
  if (parts.length !== 5 || !parts.every((p) => CRON_FIELD.test(p))) return { ok: false, problem: 'A schedule is five fields: minute hour day month weekday ("0 9 * * 1").' }
  const minutes = expand(parts[0], 0, 59)
  const hours = expand(parts[1], 0, 23)
  const days = expand(parts[2], 1, 31)
  const months = expand(parts[3], 1, 12)
  const weekdays = expand(parts[4].replace(/\b7\b/g, '0'), 0, 6)
  if (!minutes || !hours || !days || !months || !weekdays) return { ok: false, problem: 'A schedule field is out of range.' }
  // The shortest gap between two runs: within an hour, and across an hour into the next one it runs in.
  let gap = 60
  for (let i = 1; i < minutes.length; i += 1) gap = Math.min(gap, minutes[i] - minutes[i - 1])
  const consecutiveHours = hours.length === 24 || hours.some((h, i) => i > 0 && h - hours[i - 1] === 1)
  if (consecutiveHours) gap = Math.min(gap, 60 - minutes.at(-1) + minutes[0])
  else if (minutes.length === 1) gap = Math.max(gap, 60)
  return { ok: true, minutes, hours, weekdays, everyDay: parts[2] === '*' && parts[4] === '*', gap }
}
const clock = (h, m) => `${h}:${String(m).padStart(2, '0')}`
/** A schedule in words: "Mondays 9:00", "Weekdays 7:30", "Every day 18:00", "Every hour". */
export function cronWords(cron) {
  const read = readCron(cron)
  if (!read.ok) return 'On a schedule'
  const { minutes, hours, weekdays } = read
  if (hours.length === 24 && minutes.length === 1) return minutes[0] ? `Every hour at :${String(minutes[0]).padStart(2, '0')}` : 'Every hour'
  if (minutes.length > 1 || hours.length > 3) return `${minutes.length * hours.length} times a day`
  const at = hours.map((h) => clock(h, minutes[0])).join(' and ')
  if (weekdays.length === 7) return `Every day ${at}`
  if (weekdays.join() === '1,2,3,4,5') return `Weekdays ${at}`
  return `${weekdays.map((d) => WEEKDAY_NAMES[d]).join(', ')} ${at}`
}

// ---------- when a recipe repeats, in a few words (its card's header) ----------
const ONE_WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const REPEAT_EVENTS = {
  'github.push': 'On every push', 'github.pull_request': 'On each pull request', 'github.release': 'On each release',
  'linear.issue': 'When Linear issues change', 'linear.project': 'When Linear projects change', 'linear.cycle': 'When a Linear cycle changes',
  'slack.message': 'As messages arrive', 'google.file_changed': 'When the Google file changes',
}
const REPEAT_VENDORS = { github: 'GitHub', linear: 'Linear', slack: 'Slack', google: 'Google' }
/**
 * A schedule as a repeat: "Every hour", "Every day at 3:00", "Weekdays at 7:30", "Every Monday at 7:30". A schedule
 * limited to days of the month or to months is said only as "On a schedule" (never "Every day" for a monthly run).
 */
export function scheduleRepeat(cron) {
  const read = readCron(cron)
  if (!read.ok) return 'On a schedule'
  const [, , dayField, monthField] = String(cron).trim().split(/\s+/)
  if (dayField !== '*' || monthField !== '*') return 'On a schedule'
  const { minutes, hours, weekdays } = read
  const days = weekdays.length === 7 ? '' : weekdays.join() === '1,2,3,4,5' ? ' on weekdays' : ` on ${weekdays.map((d) => WEEKDAY_NAMES[d]).join(', ')}`
  if (hours.length === 24 && minutes.length === 1) return `${minutes[0] ? `Every hour at :${String(minutes[0]).padStart(2, '0')}` : 'Every hour'}${days}`
  if (minutes.length > 1 || hours.length > 3) return `${minutes.length * hours.length} times a day${days}`
  const at = hours.map((h) => clock(h, minutes[0])).join(' and ')
  if (weekdays.length === 7) return `Every day at ${at}`
  if (weekdays.join() === '1,2,3,4,5') return `Weekdays at ${at}`
  if (weekdays.length === 1) return `Every ${ONE_WEEKDAY[weekdays[0]]} at ${at}`
  return `${weekdays.map((d) => WEEKDAY_NAMES[d]).join(', ')} at ${at}`
}
function triggerRepeat(t) {
  if (t?.kind === 'vendor') return REPEAT_EVENTS[t.event] || null
  if (t?.kind === 'schedule') return scheduleRepeat(t.cron)
  if (t?.kind === 'inbound') return 'When its webhook is called'
  if (t?.kind === 'slate_saved') return 'When its slate is saved'
  if (t?.kind === 'call_ended') return 'After each call'
  if (t?.kind === 'manual') return 'When you run it'
  return null
}
// A built-in's triggers as installing it sets them (enterprise/server/recipes/library.mjs presetCreate): its preset's
// schedule takes the place of the manifest's schedules, its events stay; a preset schedule on a built-in that never
// runs on one is ignored. Kept in the manifest's order, so "On every push" still leads where a push comes first.
function builtinTriggers(spec) {
  const defaults = BUILTIN_RECIPE_TRIGGERS[spec.engine] || []
  const cron = spec.preset?.cron
  if (typeof cron !== 'string' || !defaults.some((t) => t.kind === 'schedule')) return defaults
  const out = []
  for (const t of defaults) {
    if (t.kind !== 'schedule') out.push(t)
    else if (!out.some((o) => o.kind === 'schedule')) out.push({ kind: 'schedule', cron })
  }
  return out
}
/**
 * When a recipe runs again, in a few words, from its spec alone: a built-in by its preset's schedule or its
 * manifest's first default trigger (BUILTIN_RECIPE_TRIGGERS), a recipe from words by its "when". Two events
 * from one vendor first ("linear.issue", "linear.cycle"): "When Linear changes"; an event and its slates'
 * saves: "On every push or slate save". → string, or null when
 * nothing says (the card then says it keeps itself up to date).
 */
export function recipeRepeat(spec) {
  if (!spec || typeof spec !== 'object') return null
  const builtin = spec.engine && spec.engine !== 'custom'
  const triggers = builtin ? builtinTriggers(spec) : (isObj(spec.when) ? [spec.when] : [])
  const first = triggers[0]
  if (first?.kind === 'vendor' && typeof first.event === 'string') {
    const vendor = first.event.split('.')[0]
    const events = new Set(triggers.filter((t) => t.kind === 'vendor' && String(t.event).startsWith(vendor + '.')).map((t) => t.event))
    // a push and the pull requests a switch turns on (Living architecture: code): both, in words
    if (events.size === 2 && events.has('github.push') && events.has('github.pull_request')) return 'On every push and each pull request'
    if (events.size > 1 && REPEAT_VENDORS[vendor]) return `When ${REPEAT_VENDORS[vendor]} changes`
    // an event and its slates' saves both run it (Mermaid sync: either side): "On every push or slate save"
    const words = REPEAT_EVENTS[first.event]
    if (words?.startsWith('On ') && triggers.some((t) => t.kind === 'slate_saved')) return `${words} or slate save`
  }
  for (const t of triggers) {
    const words = triggerRepeat(t)
    if (words) return words
  }
  return null
}

// ---------- the check ----------
const KNOWN_TOP = ['schema', 'name', 'summary', 'agentName', 'category', 'engine', 'preset', 'when', 'read', 'make', 'into', 'write', 'slots']

/**
 * A spec, checked. → { ok, problems: [sentence] }. Every problem is in plain words for the person who
 * wrote the recipe; the first one is what the card shows.
 */
export function validateSpec(spec) {
  const problems = []
  const no = (message) => problems.push(message)
  if (!isObj(spec)) return { ok: false, problems: ['A recipe is an object.'] }
  let size = 0
  try { size = new TextEncoder().encode(JSON.stringify(spec)).length } catch { return { ok: false, problems: ['A recipe is plain data.'] } }
  if (size > SPEC_LIMITS.bytes) return { ok: false, problems: [`A recipe is at most ${SPEC_LIMITS.bytes / 1024} KB; this one is ${Math.ceil(size / 1024)} KB.`] }
  for (const key of Object.keys(spec)) if (!KNOWN_TOP.includes(key)) no(`A recipe has no "${key}". Personal settings stay with your copy, never in the recipe.`)
  if (spec.schema !== RECIPE_SCHEMA) no(`A recipe says schema "${RECIPE_SCHEMA}".`)
  if (!text(spec.name, SPEC_LIMITS.name)) no(`Give it a name of at most ${SPEC_LIMITS.name} characters.`)
  else if (!/^[A-Z0-9]/.test(spec.name.trim())) no('Start its name with a capital letter (sentence case).')
  if (!text(spec.summary, SPEC_LIMITS.summary)) no(`Say in one line, at most ${SPEC_LIMITS.summary} characters, what it keeps up to date.`)
  if (spec.agentName !== undefined && !text(spec.agentName, SPEC_LIMITS.agentName)) no(`Its agent's name is at most ${SPEC_LIMITS.agentName} characters.`)
  for (const field of ['name', 'summary', 'agentName']) {
    const value = String(spec[field] || '')
    if (/\bAI\b/.test(value)) no(`Say "agent", not "AI", in its ${field === 'agentName' ? 'agent\'s name' : field}.`)
    const promo = PROMOTIONAL.find((w) => new RegExp(`\\b${w}\\b`, 'i').test(value))
    if (promo) no(`Leave "${promo}" out of its ${field === 'agentName' ? 'agent\'s name' : field}.`)
  }
  if (spec.category !== undefined && !LIBRARY_CATEGORIES.includes(spec.category)) no(`Its category is one of ${LIBRARY_CATEGORIES.join(', ')}.`)
  // What a spec must never carry, wherever it is: secrets, addresses, people's contact details, ids.
  const all = strings(spec)
  for (const s of all) {
    const why = secretIn(s)
    if (why) { no(`It holds ${why}. A recipe never carries a sign-in: each person connects their own.`); break }
  }
  // checked as written and with each {…} fill taken out, so a fill cannot split an address the check would see
  const unfilled = all.flatMap((s) => [s, s.replace(/\{[^{}]*\}/g, '')])
  if (unfilled.some((s) => USERINFO.test(s))) no('It holds an address with a sign-in in it.')
  else if (unfilled.some((s) => URLISH.test(s))) no('Leave web addresses out of a recipe. It reads from what you connect, and links come from what it reads.')
  for (const field of ['name', 'summary']) if (EMAIL.test(String(spec[field] || '')) || PHONE.test(String(spec[field] || ''))) no(`Leave email addresses and phone numbers out of its ${field}.`)
  if (unfilled.some((s) => ID_LITERAL.test(s))) no('It names a channel, team or file by its id. Use a slot instead, so each person picks their own.')

  if (spec.engine !== undefined && spec.engine !== 'custom') {
    if (!BUILTIN_RECIPE_IDS.includes(spec.engine)) no(`There is no built-in recipe "${spec.engine}".`)
    for (const key of ['when', 'read', 'make', 'into', 'write', 'slots']) if (spec[key] !== undefined) no(`A recipe built on ${spec.engine} carries only its preset, not "${key}".`)
    if (spec.preset !== undefined) {
      if (!isObj(spec.preset)) no('A preset is an object.')
      else {
        for (const key of Object.keys(spec.preset)) if (!PRESET_FIELDS.includes(key)) no(`A preset has no "${key}".`)
        if (JSON.stringify(spec.preset).length > SPEC_LIMITS.preset) no('Its preset is too long.')
        if (spec.preset.cron !== undefined) checkCron(spec.preset.cron, no)
      }
    }
    return { ok: problems.length === 0, problems: [...new Set(problems)] }
  }
  if (spec.preset !== undefined) no('Only a recipe built on a built-in one has a preset.')

  // slots
  const slots = isObj(spec.slots) ? spec.slots : {}
  if (spec.slots !== undefined && !isObj(spec.slots)) no('slots is an object of named pickers.')
  if (Object.keys(slots).length > SPEC_LIMITS.slots) no(`A recipe has at most ${SPEC_LIMITS.slots} slots.`)
  for (const [name, slot] of Object.entries(slots)) {
    if (!NAME.test(name)) no(`The slot "${name}" is lowercase letters, digits and underscores.`)
    if (!isObj(slot) || !PICKERS[slot.picker]) { no(`The slot "${name}" picks one of ${Object.keys(PICKERS).join(', ')}.`); continue }
    for (const key of Object.keys(slot)) if (!['picker', 'label', 'max', 'optional'].includes(key)) no(`The slot "${name}" has no "${key}".`)
    if (slot.label !== undefined && !text(slot.label, SPEC_LIMITS.label)) no(`The slot "${name}" has a label of at most ${SPEC_LIMITS.label} characters.`)
    if (slot.max !== undefined && !(Number.isInteger(slot.max) && slot.max >= 1 && slot.max <= 10)) no(`The slot "${name}" takes 1 to 10.`)
    if (slot.optional !== undefined && typeof slot.optional !== 'boolean') no(`The slot "${name}" is optional or not.`)
  }
  const slotOf = (ref) => (typeof ref === 'string' && /^\{[a-z][a-z0-9_]{0,23}\}$/.test(ref) ? ref.slice(1, -1) : ref)
  const needSlot = (name, picker, where) => {
    if (typeof name !== 'string' || !slots[name]) { no(`${where} names a slot the recipe does not have ("${name ?? ''}").`); return false }
    if (picker && slots[name].picker !== picker) { no(`${where} needs a ${PICKERS[picker].what} slot; "${name}" picks a ${PICKERS[slots[name].picker].what}.`); return false }
    return true
  }

  // when
  const when = spec.when
  let watched = null
  if (!isObj(when) || !TRIGGER_KINDS_CUSTOM.includes(when.kind)) {
    if (when?.kind === 'recipe_event') no('A recipe built from words never runs after another recipe (that could loop). Pick a schedule, an event or a webhook.')
    else no(`Say when it runs: ${TRIGGER_KINDS_CUSTOM.join(', ')}.`)
  } else {
    const allowed = { schedule: ['kind', 'cron', 'tz'], vendor: ['kind', 'event', 'slot'], inbound: ['kind'], slate_saved: ['kind', 'slot'], manual: ['kind'], call_ended: ['kind'] }[when.kind]
    for (const key of Object.keys(when)) if (!allowed.includes(key)) no(`"${when.kind}" takes no "${key}".`)
    if (when.kind === 'schedule') {
      checkCron(when.cron, no)
      if (when.tz !== undefined && !(typeof when.tz === 'string' && /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(when.tz) && when.tz.length <= SPEC_LIMITS.tz)) no('Its time zone is a name like America/Chicago.')
    }
    if (when.kind === 'vendor') {
      if (!VENDOR_EVENTS[when.event]) no(`It runs on one of ${Object.keys(VENDOR_EVENTS).join(', ')}.`)
      if (when.slot !== undefined) {
        const picker = { github: 'repos', linear: 'linear-teams', slack: 'slack-channels', google: 'google-file' }[VENDOR_EVENTS[when.event]]
        if (needSlot(when.slot, picker, 'Its event')) watched = when.slot
      }
    }
    if (when.kind === 'slate_saved' && needSlot(when.slot, 'slatemaps', 'Saving a slate')) watched = when.slot
  }

  // read
  const reads = Array.isArray(spec.read) ? spec.read : []
  if (!Array.isArray(spec.read) || !reads.length) no('Say what it reads (at least one thing).')
  if (reads.length > SPEC_LIMITS.reads) no(`A recipe reads at most ${SPEC_LIMITS.reads} things.`)
  const names = []
  const readSlots = new Set()
  for (const [i, r] of reads.entries()) {
    const where = `Read ${i + 1}`
    if (!isObj(r) || !READ_OPS[r.op]) { no(`${where} reads one of ${READ_OP_NAMES.join(', ')}.`); continue }
    for (const key of Object.keys(r)) if (!['op', 'slot', 'since', 'filter', 'as', 'path', 'range'].includes(key)) no(`${where} has no "${key}".`)
    const op = READ_OPS[r.op]
    if (op.slot) { if (needSlot(r.slot, op.slot, where)) readSlots.add(r.slot) } else if (r.slot !== undefined) no(`${where} (${r.op}) takes no slot.`)
    if (r.op === 'inbound.payload' && when?.kind !== 'inbound') no('Only a recipe that runs from its webhook reads what is posted to it.')
    // An event's own words are read only after a call (its recap); a vendor event carries only ids, so a recipe reads the vendor itself.
    if (r.op === 'event' && when?.kind !== 'call_ended') no('Only a recipe that runs when a call ends reads what started it. Read the tool itself instead (its issues, pull requests or messages).')
    if (r.filter !== undefined && !FILTERED_READS.includes(r.op)) no(`${where}: only issues in Linear are filtered.`)
    if (r.since !== undefined && !SINCE.includes(r.since)) no(`${where} reads since one of ${SINCE.join(', ')}.`)
    checkFilter(r.filter, no, where)
    if (r.path !== undefined && (r.op !== 'github.contents' || !text(r.path, SPEC_LIMITS.path) || /(^|\/)\.\.(\/|$)|^\//.test(r.path))) no(`${where}: a file path is inside the repository (no "..").`)
    if (r.op === 'github.contents' && r.path === undefined) no(`${where} names the file to read (path).`)
    if (r.range !== undefined && (r.op !== 'google.sheet_values' || !/^(?:[A-Za-z0-9 _-]{1,30}!)?[A-Z]{1,3}\d{0,6}(?::[A-Z]{1,3}\d{0,6})?$/.test(r.range))) no(`${where}: a range reads like A1:F200.`)
    if (!NAME.test(r.as || '')) no(`${where} names what it read ("as": lowercase, like issues).`)
    else if (names.includes(r.as)) no(`Two reads are both called "${r.as}".`)
    else names.push(r.as)
  }

  // make
  const make = spec.make
  let agentCalls = 0
  if (!isObj(make) || !MAKE_KINDS.includes(make.kind)) no(`Say what it keeps: ${MAKE_KINDS.join(', ')}.`)
  else if (make.via === 'agent') {
    agentCalls += 1
    for (const key of Object.keys(make)) if (!['kind', 'via', 'component', 'instruction'].includes(key)) no(`What it keeps has no "${key}".`)
    if (!text(make.instruction, SPEC_LIMITS.instruction)) no(`Tell its agent what to make, in at most ${SPEC_LIMITS.instruction} characters.`)
    else {
      if (EMAIL.test(make.instruction) || PHONE.test(make.instruction)) no('Leave email addresses and phone numbers out of what its agent is told.')
      if (/\{\{|\$\{|<%|`/.test(make.instruction)) no('Its agent\'s instructions are plain words, without code or expressions.')
    }
    if (make.kind === 'board' && !BOARD_COMPONENTS.includes(make.component)) no(`A board is one of ${BOARD_COMPONENTS.join(', ')}.`)
  } else {
    for (const key of Object.keys(make)) if (!['kind', 'component', 'lanesBy', 'cards', 'via'].includes(key)) no(`What it keeps has no "${key}".`)
    if (make.via !== undefined) no('What it keeps is made by its agent (via: agent) or laid out as read.')
    if (make.kind !== 'board') no('Without its agent, a recipe keeps a board. Ask its agent to draw a diagram or write text.')
    if (!BOARD_COMPONENTS.includes(make.component)) no(`A board is one of ${BOARD_COMPONENTS.join(', ')}.`)
    if (make.lanesBy !== undefined && !LANES_BY.includes(make.lanesBy)) no(`Its lanes come from one of ${LANES_BY.join(', ')}.`)
    if (make.cards !== undefined) {
      if (!isObj(make.cards)) no('cards maps a card\'s parts to what was read.')
      else {
        for (const key of Object.keys(make.cards)) if (![...CARD_FIELDS, 'from'].includes(key)) no(`A card has no "${key}".`)
        if (make.cards.from !== undefined && !names.includes(make.cards.from)) no(`Its cards come from something it reads ("${make.cards.from}" is not read).`)
        for (const key of CARD_FIELDS) {
          const t = make.cards[key]
          if (t === undefined) continue
          if (!text(t, SPEC_LIMITS.template)) { no(`A card's ${key} is at most ${SPEC_LIMITS.template} characters.`); continue }
          // A card's link is the link of what was read, as read: never an address the recipe makes up.
          if (key === 'link' && !/^\{[a-z][a-z0-9_]{0,23}\.link\}$/.test(t)) { no('A card links only to what it read ({issues.link}), never to an address the recipe writes.'); continue }
          try { templateParts(t, { names }) } catch (error) { no(error.message) }
        }
      }
    }
  }
  if (agentCalls > SPEC_LIMITS.agentCalls) no('A recipe asks its agent once a run.')

  // into
  const into = spec.into
  if (!isObj(into)) no('Say which slate it keeps.')
  else {
    for (const key of Object.keys(into)) if (!['slate', 'name', 'per', 'merge'].includes(key)) no(`Where it keeps its slate has no "${key}".`)
    // A recipe keeps its own slate in the project (a slate someone else keeps is read, never written).
    if (into.slate !== 'new') no('It keeps its own new slate in the project (slate: new).')
    if (into.slot !== undefined) no('Its own slate has no slot.')
    if (!text(into.name, SPEC_LIMITS.slateName)) no(`Name its slate in at most ${SPEC_LIMITS.slateName} characters.`)
    else {
      try {
        if (templateParts(into.name).some((p) => p.name !== 'date' && p.name !== 'title')) no('A slate\'s name fills in only {date} and {title}.')
      } catch (error) { no(error.message) }
    }
    if (!['run', 'key'].includes(into.per)) no('It keeps one slate (per: run) or one per day (per: key).')
    if (!['replace', 'append'].includes(into.merge)) no('Each run replaces what it keeps (merge: replace) or adds to it (append).')
  }

  // write
  const writes = spec.write === undefined ? [] : spec.write
  if (!Array.isArray(writes)) no('write lists what it may post.')
  else {
    if (writes.length > SPEC_LIMITS.writes) no(`A recipe posts at most ${SPEC_LIMITS.writes} things.`)
    for (const [i, w] of writes.entries()) {
      const where = `Post ${i + 1}`
      if (!isObj(w) || !SPEC_WRITE_KINDS.includes(w.kind)) { no(`${where}: a recipe built from words may only post a link or summary to Slack, or open a pull request with its diagram on GitHub (${SPEC_WRITE_KINDS.join(', ')}).`); continue }
      for (const key of Object.keys(w)) if (!WRITE_KEYS[w.kind].includes(key)) no(`${where} has no "${key}".`)
      const to = slotOf(w.to)
      if (w.kind === 'github.pull_request') {
        if (typeof w.to !== 'string' || !/^\{[a-z][a-z0-9_]{0,23}\}$/.test(w.to)) no(`${where} opens its pull request in a slot, like {repo}.`)
        else if (needSlot(to, WRITE_TARGET[w.kind], where) && slots[to].max !== 1) no(`${where}: a pull request goes to one repository (its slot picks max 1).`)
        if (typeof w.path !== 'string' || !SPEC_FILE_PATH.test(w.path)) no(`${where} names the one file it keeps (path), a .mmd or .md file inside the repository, like docs/architecture/overview.mmd.`)
        else if (reservedSpecPath(w.path)) no(`${where} keeps its own file, never ${reservedSpecPath(w.path)}: pick a new file, like docs/architecture/overview.mmd.`)
        if (!isObj(make) || !['graph', 'mermaid'].includes(make.kind) || make.via !== 'agent') no(`${where}: only a diagram (kind graph or mermaid, drawn by its agent) goes to the repository as a file.`)
        if (w.mode !== 'approve') no(`${where} asks you first (mode: approve). You can let it open pull requests on its own later, yourself.`)
        continue
      }
      if (typeof w.to !== 'string' || !/^\{[a-z][a-z0-9_]{0,23}\}$/.test(w.to)) no(`${where} posts to a slot, like {channel}.`)
      else if (needSlot(to, WRITE_TARGET[w.kind], where)) {
        if (readSlots.has(to) || watched === to) no(`${where} would post into the channel it reads, which could loop. Pick another channel.`)
      }
      if (!['summary', 'link'].includes(w.text)) no(`${where} posts the link or a short summary.`)
      if (w.mode !== 'approve') no(`${where} asks you first (mode: approve). You can let it post on its own later, yourself.`)
    }
  }
  for (const [name, slot] of Object.entries(slots)) {
    const used = reads.some((r) => r?.slot === name) || when?.slot === name || (Array.isArray(writes) && writes.some((w) => slotOf(w?.to) === name))
    if (!used) no(`The slot "${name}" is not used.`)
    if (slot?.optional && when?.slot === name) no(`The slot "${name}" is needed, so it is not optional.`)
  }
  return { ok: problems.length === 0, problems: [...new Set(problems)] }
}

function checkCron(cron, no) {
  if (typeof cron !== 'string' || cron.length > SPEC_LIMITS.cron) return no('Say when it runs as a schedule ("0 9 * * 1" is Mondays at 9).')
  const read = readCron(cron)
  if (!read.ok) return no(read.problem)
  if (read.gap < MIN_SCHEDULE_MINUTES) no(`A recipe runs at most every ${MIN_SCHEDULE_MINUTES} minutes.`)
}

function checkFilter(filter, no, where) {
  if (filter === undefined) return
  if (!isObj(filter)) return no(`${where}: a filter is an object.`)
  for (const [key, value] of Object.entries(filter)) {
    if (!FILTER_KEYS.includes(key)) no(`${where}: a filter has ${FILTER_KEYS.join(', ')}, not "${key}".`)
    else if (key === 'state' && !['open', 'closed', 'all'].includes(value)) no(`${where}: state is open, closed or all.`)
    else if (key === 'priority' && !PRIORITIES[value]) no(`${where}: priority is ${Object.keys(PRIORITIES).join(', ')}.`)
    else if (key !== 'state' && key !== 'priority' && !text(value, SPEC_LIMITS.filterText)) no(`${where}: a ${key} is a short name.`)
  }
}

// ---------- the card ----------
const VENDOR_WORDS = { github: 'GitHub', linear: 'Linear', slack: 'Slack', google: 'Google' }
const EVENT_WORDS = {
  'github.push': 'someone pushes to a repository', 'github.pull_request': 'a pull request opens or changes', 'github.release': 'a release is published',
  'linear.issue': 'an issue changes in Linear', 'linear.project': 'a project changes in Linear', 'linear.cycle': 'a cycle changes in Linear',
  'slack.message': 'someone writes in a channel', 'google.file_changed': 'a Google file changes',
}
const COMPONENT_WORDS = (c) => String(c || 'board').split('-').map((w, i) => (i ? w : w[0].toUpperCase() + w.slice(1))).join(' ').replace(/^Now next later$/, 'Now, next, later')
/** "a Triage board", "an Incident review board", "a Team board": a board component in words, with its article. */
const boardWords = (c) => {
  const words = COMPONENT_WORDS(c)
  const noun = /board$/i.test(words) ? words : `${words} board`
  return `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`
}

/**
 * The four lines of a recipe's card, from the spec alone (never the model's words): what will really
 * run. config (optional) is the instance's own picks as labels: { slot: 'Web' | ['#eng'] }.
 * → [{ key: 'when'|'reads'|'keeps'|'posts', label, text, slots: [slot names on this line] }]
 */
export function describeSpec(spec, labels = {}) {
  const lines = []
  const slotText = (name) => {
    const slot = spec.slots?.[name]
    const picked = labels[name]
    if (Array.isArray(picked) ? picked.length : picked) return Array.isArray(picked) ? picked.join(', ') : String(picked)
    return slot ? `a ${PICKERS[slot.picker].what} you pick` : name
  }
  const picked = (name) => (Array.isArray(labels[name]) ? labels[name].length > 0 : Boolean(labels[name]))
  if (spec.engine && spec.engine !== 'custom') {
    lines.push({ key: 'when', label: 'When', text: spec.preset?.cron && (BUILTIN_RECIPE_TRIGGERS[spec.engine] || []).some((t) => t.kind === 'schedule') ? `${cronWords(spec.preset.cron)} (your time zone)` : recipeRepeat(spec) || 'As its built-in recipe runs', slots: [] })
    lines.push({ key: 'reads', label: 'Reads', text: `What you pick when you add it (${spec.engine})`, slots: [] })
    lines.push({ key: 'keeps', label: 'Keeps', text: spec.preset?.component ? capital(boardWords(spec.preset.component)) : 'Its slates in your project', slots: [] })
    lines.push({ key: 'posts', label: 'Posts', text: 'Nothing, unless you allow it when you add it', slots: [] })
    return lines
  }
  const w = spec.when || {}
  const whenText = w.kind === 'schedule' ? `${cronWords(w.cron)} (${w.tz ? w.tz : 'your time zone'})`
    : w.kind === 'vendor' ? `When ${EVENT_WORDS[w.event] || w.event}${w.slot ? ` (${slotText(w.slot)})` : ''}`
      : w.kind === 'inbound' ? 'When your systems post to its webhook'
        : w.kind === 'slate_saved' ? `When someone saves ${slotText(w.slot)}`
          : w.kind === 'call_ended' ? 'When a call in this project ends'
            : 'When you run it'
  lines.push({ key: 'when', label: 'When', text: whenText, slots: w.slot ? [w.slot] : [] })
  const readParts = (spec.read || []).map((r) => {
    const op = READ_OPS[r.op]
    if (!op) return r.op
    const state = r.filter?.state === 'open' ? 'open ' : r.filter?.state === 'closed' ? 'closed ' : ''
    const priority = r.filter?.priority ? `${r.filter.priority} ` : ''
    const label = `${r.filter?.label ? ` labeled ${r.filter.label}` : ''}${r.filter?.assignee ? ` assigned to ${r.filter.assignee}` : ''}`
    const since = r.since === 'last_run' ? ' since the last run' : r.since ? ` from the last ${r.since.replace('d', ' days').replace(/^1 days$/, 'day')}` : ''
    const where = r.slot ? ` in ${slotText(r.slot)}` : ''
    const path = r.path ? ` (${r.path})` : ''
    return `${priority}${state}${op.words}${label}${where}${path}${since}`
  })
  lines.push({ key: 'reads', label: 'Reads', text: capital(readParts.join('; ')) || 'Nothing yet', slots: (spec.read || []).map((r) => r.slot).filter(Boolean) })
  const m = spec.make || {}
  const what = m.kind === 'board' ? boardWords(m.component) : m.kind === 'graph' ? 'a diagram' : m.kind === 'mermaid' ? 'a Mermaid diagram' : 'a written summary'
  const by = m.via === 'agent' ? ', drawn by its agent' : m.lanesBy ? `, in lanes by ${m.lanesBy}` : ''
  const into = spec.into || {}
  const on = into.per === 'key' ? `on a new slate each day, "${into.name}"` : `on a new slate, "${into.name}"`
  lines.push({ key: 'keeps', label: 'Keeps', text: capital(`${what}${by} ${on}`), slots: [] })
  const posts = (spec.write || []).map((wr) => {
    const slot = String(wr.to).replace(/[{}]/g, '')
    const vendor = VENDOR_WORDS[wr.kind.split('.')[0]]
    if (wr.kind === 'github.pull_request') return `its diagram as ${wr.path} in ${slotText(slot)}, in a pull request from its own slatebox/ branch that a person merges. It asks you first each time, until you allow it on its own`
    return `the ${wr.text === 'summary' ? 'summary' : 'link'} to ${picked(slot) ? `${slotText(slot)} in ${vendor}` : slotText(slot)}. It asks you first each time, until you allow it to post on its own`
  })
  lines.push({ key: 'posts', label: 'Posts', text: posts.length ? capital(posts.join('; ')) : 'Nothing outside Slatebox', slots: (spec.write || []).map((wr) => String(wr.to).replace(/[{}]/g, '')) })
  return lines
}
const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s)

/** The integrations a spec reads or posts through (each person connects their own). */
export function specIntegrations(spec) {
  if (!spec) return []
  // a built-in reads the integration its id names (slack-digest: Slack; webhook-render and project-index: none)
  if (spec.engine && spec.engine !== 'custom') return ['github', 'linear', 'slack', 'google'].filter((v) => spec.engine.startsWith(v + '-'))
  const out = new Set()
  for (const r of spec.read || []) if (READ_OPS[r.op]?.vendor) out.add(READ_OPS[r.op].vendor)
  if (spec.when?.kind === 'vendor' && VENDOR_EVENTS[spec.when.event]) out.add(VENDOR_EVENTS[spec.when.event])
  for (const w of spec.write || []) if (typeof w?.kind === 'string') out.add(w.kind.split('.')[0])
  for (const s of Object.values(spec.slots || {})) if (PICKERS[s?.picker]?.vendor) out.add(PICKERS[s.picker].vendor)
  return [...out]
}

// ---------- what travels ----------
/**
 * A spec with nothing personal left: only the fields a recipe has, rebuilt from the spec (an
 * instance's config, match, grants, hooks, secrets, sync map, cursor and owner never come along).
 * Takes a spec or an instance ({ spec, config, ... }).
 */
export function stripRecipe(specOrInstance) {
  const spec = isObj(specOrInstance?.spec) ? specOrInstance.spec : specOrInstance
  if (!isObj(spec)) return null
  const pick = (value, keys) => (isObj(value) ? Object.fromEntries(keys.filter((k) => value[k] !== undefined).map((k) => [k, structuredClone(value[k])])) : undefined)
  const out = { schema: RECIPE_SCHEMA }
  for (const key of ['name', 'summary', 'agentName', 'category', 'engine']) if (typeof spec[key] === 'string') out[key] = spec[key]
  if (spec.engine && spec.engine !== 'custom') {
    if (isObj(spec.preset)) out.preset = pick(spec.preset, PRESET_FIELDS)
    return out
  }
  if (isObj(spec.when)) out.when = pick(spec.when, ['kind', 'cron', 'tz', 'event', 'slot'])
  if (Array.isArray(spec.read)) out.read = spec.read.map((r) => pick(r, ['op', 'slot', 'since', 'filter', 'as', 'path', 'range']))
  if (isObj(spec.make)) out.make = pick(spec.make, ['kind', 'via', 'component', 'instruction', 'lanesBy', 'cards'])
  if (isObj(spec.into)) out.into = pick(spec.into, ['slate', 'name', 'per', 'merge'])
  if (Array.isArray(spec.write)) out.write = spec.write.map((w) => pick(w, ['kind', 'to', 'text', 'path', 'mode']))
  if (isObj(spec.slots)) out.slots = Object.fromEntries(Object.entries(spec.slots).map(([k, s]) => [k, pick(s, ['picker', 'label', 'max', 'optional'])]))
  return out
}

// ---------- identity ----------
/** A spec as one canonical string (keys sorted): what specHash and the server's sha256 cache key both read. */
export const canonicalSpec = (spec) => canonical(stripRecipe(spec))
const canonical = (value) => {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (isObj(value)) return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
  return JSON.stringify(value ?? null)
}
/** A spec's identity: the same spec, the same hash, in the browser and on the server (FNV-1a, 64 bits as two halves). */
export function specHash(spec) {
  const s = canonical(stripRecipe(spec))
  let h1 = 0x811c9dc5
  let h2 = 0x01000193 ^ s.length
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
}

/** What changed between two specs, line by line on the card: [{ key, before, after }]. */
export function specChanges(before, after) {
  const a = before ? describeSpec(before) : []
  const b = describeSpec(after)
  return b.map((line) => ({ key: line.key, label: line.label, before: a.find((x) => x.key === line.key)?.text ?? null, after: line.text })).filter((c) => c.before !== c.after)
}
