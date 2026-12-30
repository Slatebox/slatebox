// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A recipe's manifest: what it is, what it needs, when it runs, what it keeps in a project, what it
// may propose to change outside Slatebox, what it tells webhooks and where hooks may step in.
// defineRecipe checks one at import time, so a mistake fails the boot (and the recipe's own test),
// never a run. Pure and browser-safe: the catalog the UI reads is these manifests.
import { isValidCron, shortestGapMinutes } from './cron.mjs'
import { COMMON_EVENT_NAMES, EVENT_NAME } from './events.mjs'
import { repoSyncManifestProblem } from './repo-sync.mjs'

export const RECIPE_ID = /^[a-z][a-z0-9-]{2,40}$/
// clouds: the clouds a person connects for Living architecture: infrastructure (read-only: DigitalOcean,
// OVHcloud and Vultr through their hosted MCP servers, Hetzner through its API with a read-only token),
// only ever an optional integration (enterprise/server/recipes/vendors/clouds)
export const INTEGRATIONS = Object.freeze(['github', 'slack', 'google', 'linear', 'clouds', 'microsoft'])
// slate_saved: a person saved a slate in the recipe's sync map (config.maps), debounced per slate
// from that slate's last save. recipe_event: another recipe in the project sent `event` after a run
// that changed a slate in the sync map. Both need a sync map (the instance's watchSlates).
// call_ended: a call in the recipe's project ended (Slatebox Live), with what it decided and asked.
export const TRIGGER_KINDS = Object.freeze(['vendor', 'schedule', 'manual', 'inbound', 'slate_saved', 'recipe_event', 'call_ended'])
// How many recipes may run one after another on each other's events (recipe_event): past it, none is queued.
export const MAX_RECIPE_HOPS = 3
export const OUTPUT_KINDS = Object.freeze(['diagram', 'board', 'index', 'presentation'])
// Changes outside Slatebox a recipe may propose. Each needs a standing permission per recipe
// (enterprise/server/recipes/permissions.mjs) or a person's approval on an action card.
export const WRITE_KINDS = Object.freeze(['github.check_run', 'github.pr_comment', 'github.pull_request', 'github.commit', 'slack.post', 'google.write_sheet', 'linear.update_item', 'linear.update_project', 'linear.comment'])
export const INTERCEPT_POINTS = Object.freeze(['graph.ready', 'output.ready', 'writeback.proposed'])
export const COST_CLASSES = Object.freeze(['low', 'medium', 'high'])
export const MIN_SCHEDULE_MINUTES = 15
export const MAX_DEBOUNCE_MS = 6 * 3600 * 1000

export class ManifestError extends Error {
  constructor(id, message) {
    super(`Recipe ${id || '(unnamed)'}: ${message}`)
    this.name = 'ManifestError'
  }
}

const isText = (value, max = 120) => typeof value === 'string' && value.trim().length > 0 && value.length <= max
const isRange = (value) => Array.isArray(value) && value.length === 2 && value.every((n) => Number.isInteger(n) && n >= 0) && value[0] <= value[1]
const isObjectSchema = (schema) => schema && typeof schema === 'object' && schema.type === 'object' && typeof schema.properties === 'object' && schema.additionalProperties === false
const sentenceCase = (text) => /^[A-Z0-9]/.test(text) && !/\s[A-Z][a-z]+\s[A-Z][a-z]+/.test(text.replace(/GitHub|Slack|Google|Slatebox|Mermaid|Drive|Sheets|Docs|API|PR|Linear|SharePoint|OneDrive|Microsoft/g, 'x'))

/**
 * The manifest's first problem as a sentence, or null. data: a manifest compiled from a recipe built
 * from words (enterprise/recipes/custom/compile.mjs): it may read one integration and post through
 * another it needs, and a write may say its scope as a sentence (describe) instead of a function.
 */
export function validateManifest(m, { data = false } = {}) {
  if (!m || typeof m !== 'object') return 'a manifest is an object'
  if (typeof m.id !== 'string' || !RECIPE_ID.test(m.id)) return 'id is 3 to 41 lowercase letters, digits and dashes'
  if (!Number.isInteger(m.version) || m.version < 1) return 'version is a whole number from 1'
  if (!isText(m.label, 60) || !sentenceCase(m.label)) return 'label is sentence case, at most 60 characters'
  if (!isText(m.agentName, 40)) return 'agentName is at most 40 characters'
  if (/\bAI\b/.test(m.label) || /\bAI\b/.test(m.agentName)) return 'say "agent", not "AI"'
  if (!isText(m.summary ?? 'x', 280)) return 'summary is at most 280 characters'
  if (m.integration !== null && !INTEGRATIONS.includes(m.integration)) return `integration is null or one of ${INTEGRATIONS.join(', ')}`
  if (m.needs !== undefined) {
    if (!m.needs || typeof m.needs !== 'object') return 'needs maps an integration to its scopes'
    for (const [vendor, scopes] of Object.entries(m.needs)) {
      if (!INTEGRATIONS.includes(vendor)) return `needs names an unknown integration ${vendor}`
      if (!Array.isArray(scopes) || scopes.some((scope) => !isText(scope, 80))) return `needs.${vendor} is a list of scopes`
    }
  }
  if (!Array.isArray(m.triggers) || !m.triggers.length) return 'triggers lists at least one'
  for (const [k, t] of m.triggers.entries()) {
    if (!TRIGGER_KINDS.includes(t?.kind)) return `triggers[${k}].kind is one of ${TRIGGER_KINDS.join(', ')}`
    if (t.kind === 'vendor') {
      if (!m.integration) return `triggers[${k}] is a vendor event, but the recipe has no integration`
      // its own integration's events, or those of another it needs (a release map reads GitHub too)
      const from = [m.integration, ...Object.keys(m.needs || {})]
      if (typeof t.event !== 'string' || !from.some((v) => t.event.startsWith(v + '.'))) return `triggers[${k}].event starts with ${m.integration}.`
    }
    if (t.kind === 'recipe_event' && (typeof t.event !== 'string' || !EVENT_NAME.test(t.event) || COMMON_EVENT_NAMES.includes(t.event))) return `triggers[${k}].event names another recipe's own event`
    if (t.kind === 'schedule') {
      if (!isValidCron(t.cron)) return `triggers[${k}].cron is not a five-field schedule`
      if (shortestGapMinutes(t.cron, 'UTC', Date.UTC(2026, 0, 5)) < MIN_SCHEDULE_MINUTES) return `triggers[${k}] runs more often than every ${MIN_SCHEDULE_MINUTES} minutes`
    }
    if (t.debounceMs !== undefined && (!Number.isInteger(t.debounceMs) || t.debounceMs < 0 || t.debounceMs > MAX_DEBOUNCE_MS)) return `triggers[${k}].debounceMs is 0 to 6 hours`
  }
  if (!isObjectSchema(m.configSchema)) return 'configSchema is an object schema that refuses undeclared fields'
  // A trigger a yes/no setting turns on (Living architecture: code's pull request comments): no run is
  // queued for it while the setting is off (triggerOn).
  for (const [k, t] of m.triggers.entries()) {
    if (t.when !== undefined && (typeof t.when !== 'string' || m.configSchema.properties[t.when]?.type !== 'boolean')) return `triggers[${k}].when names one of the recipe's yes/no settings`
  }
  if (m.listed !== undefined && typeof m.listed !== 'boolean') return 'listed is true or false'
  // An integration a recipe reads only when a setting asks for it (the weekly digest's Linear
  // section): opened for a run only then, so a recipe without it never needs it connected.
  if (m.optional !== undefined) {
    if (!m.optional || typeof m.optional !== 'object') return 'optional maps an integration to { scopes, when }'
    for (const [vendor, o] of Object.entries(m.optional)) {
      if (!INTEGRATIONS.includes(vendor)) return `optional names an unknown integration ${vendor}`
      if (vendor === m.integration || m.needs?.[vendor]) return `optional.${vendor} is needed already`
      if (!Array.isArray(o?.scopes) || o.scopes.some((scope) => !isText(scope, 80))) return `optional.${vendor}.scopes is a list of scopes`
      if (typeof o.when !== 'string' || !m.configSchema.properties[o.when]) return `optional.${vendor}.when names one of the recipe's settings`
    }
  }
  if (m.inputSchema !== null && m.inputSchema !== undefined && !isObjectSchema(m.inputSchema)) return 'inputSchema is null or an object schema that refuses undeclared fields'
  if (m.triggers.some((t) => t.kind === 'inbound') && !m.inputSchema) return 'an inbound trigger needs an inputSchema'
  if (!Array.isArray(m.outputs) || !m.outputs.length) return 'outputs lists the slates it keeps'
  const roles = new Set()
  for (const [k, o] of m.outputs.entries()) {
    if (!/^[a-z][a-z0-9-]{0,40}$/.test(o?.role || '')) return `outputs[${k}].role is lowercase letters and dashes`
    if (o.role === 'status') return 'the status slate is kept by the runtime, not listed'
    if (roles.has(o.role)) return `outputs role ${o.role} is listed twice`
    roles.add(o.role)
    if (!isText(o.name, 80)) return `outputs[${k}].name is at most 80 characters`
    if (!OUTPUT_KINDS.includes(o.kind)) return `outputs[${k}].kind is one of ${OUTPUT_KINDS.join(', ')}`
    if (o.kind === 'board' && !isText(o.component, 40)) return `outputs[${k}] is a board and names its component`
  }
  for (const [k, w] of (m.writes || []).entries()) {
    if (!WRITE_KINDS.includes(w?.kind)) return `writes[${k}].kind is one of ${WRITE_KINDS.join(', ')}`
    const through = data ? [m.integration, ...Object.keys(m.needs || {}), ...Object.keys(m.optional || {})].filter(Boolean) : [m.integration].filter(Boolean)
    if (through.length && !through.some((v) => w.kind.startsWith(v + '.'))) return `writes[${k}] writes to another integration`
    if (typeof w.describe !== 'function' && !(data && isText(w.describe, 200))) return `writes[${k}].describe(scope) says the scope in plain words`
    if (!isObjectSchema(w.scopeSchema)) return `writes[${k}].scopeSchema is an object schema`
  }
  for (const name of m.events || []) {
    if (!EVENT_NAME.test(name)) return `event ${name} is lowercase words joined by dots`
    if (COMMON_EVENT_NAMES.includes(name)) return `event ${name} is a common event; every recipe sends it`
  }
  for (const point of m.intercepts || []) if (!INTERCEPT_POINTS.includes(point)) return `intercept ${point} is one of ${INTERCEPT_POINTS.join(', ')}`
  if (!m.cost || !COST_CLASSES.includes(m.cost.class) || !isRange(m.cost.tokensPerRun) || !isRange(m.cost.vendorCallsPerRun)) return 'cost is { class, tokensPerRun: [min, max], vendorCallsPerRun: [min, max] }'
  if (typeof m.idPrefix !== 'string' || !/^[a-z]{2,4}$/.test(m.idPrefix)) return 'idPrefix is 2 to 4 lowercase letters'
  const sync = repoSyncManifestProblem(m.repoSync)
  if (sync) return sync
  return installProblem(m)
}

// The install wizard's block (enterprise/common/recipes/install-plan.mjs): data only, naming the recipe's own settings.
function installProblem(m) {
  const install = m.install
  if (install === undefined || install === null) return null
  if (typeof install !== 'object') return 'install is an object'
  const props = m.configSchema.properties
  if (!isText(install.projectName, 60) || !sentenceCase(install.projectName)) return 'install.projectName is sentence case, at most 60 characters'
  if (install.projectName !== m.label) return 'install.projectName is the recipe\'s label (one name per recipe)'
  for (const list of ['picks', 'options']) {
    if (!Array.isArray(install[list])) return `install.${list} lists settings`
    const unknown = install[list].find((key) => !props[key])
    if (unknown) return `install.${list} names ${unknown}, which is not one of its settings`
  }
  const notSwitch = install.options.find((key) => props[key].type !== 'boolean')
  if (notSwitch) return `install.options are yes/no settings; ${notSwitch} is not`
  for (const key of Object.keys(install.defaults || {})) if (!props[key]) return `install.defaults names ${key}, which is not one of its settings`
  for (const [key, rule] of Object.entries(install.pickDefaults || {})) {
    if (!install.picks.includes(key)) return `install.pickDefaults names ${key}, which it does not pick`
    if (!['all-if-at-most-max', 'only-one'].includes(rule)) return `install.pickDefaults.${key} is all-if-at-most-max or only-one`
  }
  if (install.where !== undefined && !['new', 'existing'].includes(install.where)) return 'install.where is new or existing'
  if (install.access !== undefined && !isText(install.access, 300)) return 'install.access is at most 300 characters'
  if (install.updates !== undefined && !isText(install.updates, 60)) return 'install.updates is at most 60 characters'
  if (/\bAI\b/.test(`${install.access || ''} ${install.updates || ''}`)) return 'say "agent", not "AI"'
  return null
}

/** Checks and freezes a manifest. Throws ManifestError. */
export function defineRecipe(manifest, options = {}) {
  const wrong = validateManifest(manifest, options)
  if (wrong) throw new ManifestError(manifest?.id, wrong)
  const deep = (value) => {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.freeze(value)
      for (const item of Object.values(value)) deep(item)
    }
    return value
  }
  return deep({ inputSchema: null, needs: {}, optional: {}, writes: [], events: [], intercepts: [], summary: '', ...manifest })
}

/**
 * A config schema's count rule ('x-slatebox-count': { fields, min, max, message }): lists that together
 * hold min to max items (Diagrams as code: slates mapped by hand and followed by role). The first
 * problem as { message, field } (the first field), or null.
 */
export function countProblem(schema, config = {}) {
  const rule = schema?.['x-slatebox-count']
  if (!rule || !Array.isArray(rule.fields) || !rule.fields.length) return null
  const n = rule.fields.reduce((sum, key) => sum + (Array.isArray(config?.[key]) ? config[key].length : 0), 0)
  if ((Number.isInteger(rule.min) && n < rule.min) || (Number.isInteger(rule.max) && n > rule.max)) return { message: rule.message || `Choose ${rule.min} to ${rule.max}.`, field: rule.fields[0] }
  return null
}

/** The optional integrations an instance's settings turn on (a non-empty list, or a set value). */
export function optionalInUse(manifest, config = {}) {
  return Object.entries(manifest?.optional || {}).filter(([, o]) => {
    const value = config?.[o.when]
    return Array.isArray(value) ? value.length > 0 : Boolean(value)
  }).map(([vendor]) => vendor)
}

/**
 * Whether an instance takes a trigger now: a trigger the manifest gates on a yes/no setting (when) only
 * while that setting is on (its schema default when the instance never set it). trigger: the
 * instance's own ({ kind, event }) or the event a vendor sent.
 */
export function triggerOn(manifest, instance, trigger) {
  const spec = (manifest?.triggers || []).find((t) => t.kind === trigger?.kind && (t.kind !== 'vendor' && t.kind !== 'recipe_event' ? true : t.event === trigger?.event))
  if (!spec?.when) return true
  const value = instance?.config?.[spec.when]
  return value === undefined ? manifest.configSchema?.properties?.[spec.when]?.default === true : value === true
}

/** Whether the catalog offers a recipe to add (a recipe kept only for instances made before it was folded into another is not). */
export const isListed = (manifest) => manifest?.listed !== false

/** The triggers an instance starts with: those marked default, else the first. */
export function defaultTriggers(manifest, tz = 'UTC') {
  const picked = manifest.triggers.filter((t) => t.default)
  return (picked.length ? picked : [manifest.triggers[0]]).map((t) => ({
    kind: t.kind,
    ...(t.kind === 'schedule' && { cron: t.cron, tz }),
    ...(t.kind === 'vendor' && { event: t.event, debounceMs: t.debounceMs ?? 0 }),
    ...(t.kind === 'slate_saved' && { debounceMs: t.debounceMs ?? 0 }),
    ...(t.kind === 'recipe_event' && { event: t.event }),
  }))
}

/** A recipe's own Sync to GitHub (or false), for every page that shows it: without it a page takes it for an ordinary recipe. */
export const shownSync = (m) => (m.repoSync === undefined ? {} : { repoSync: m.repoSync && { ...m.repoSync } })

/** What the catalog shows of a manifest (functions dropped). */
export function publicManifest(m) {
  return {
    id: m.id, version: m.version, label: m.label, summary: m.summary, agentName: m.agentName, integration: m.integration, needs: m.needs,
    ...(m.listed === false && { listed: false }),
    optional: Object.fromEntries(Object.entries(m.optional || {}).map(([vendor, o]) => [vendor, { scopes: [...o.scopes], when: o.when }])),
    triggers: m.triggers.map((t) => ({ ...t })), configSchema: m.configSchema, inputSchema: m.inputSchema,
    outputs: m.outputs.map((o) => ({ ...o })),
    writes: m.writes.map((w) => ({ kind: w.kind, scopeSchema: w.scopeSchema })),
    events: [...m.events], intercepts: [...m.intercepts], cost: { ...m.cost },
    ...(m.install && { install: JSON.parse(JSON.stringify(m.install)) }),
    ...shownSync(m),
  }
}
