// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A recipe built from words (a slatebox.recipe/1 spec) as the manifest the runtime already knows:
// its integrations and scopes from what it reads and posts, its triggers from when it runs, its
// settings form from its slots (each person picks their own), its one output, its writes (each asks
// first), and its cost class, computed from what it reads, whether it asks its agent, and how often
// it runs: never declared. The result passes the same validateManifest every built-in recipe passes
// (data mode), so a spec that compiles is one the runner, permissions and webhooks handle as any other.
import { defineRecipe, MIN_SCHEDULE_MINUTES } from '../../common/recipes/manifest.mjs'
import { CHANNEL_ID, SLACK_READ_NEEDS, tzSchema } from '../_slack-ledger/config.mjs'
import { INPUT_SCHEMA } from '../_shared/render-input.mjs'
import { PICKERS, READ_OPS, readCron, SPEC_BRANCH, specHash, stripRecipe, validateSpec, VENDOR_EVENTS } from '/imports/api/common/recipe-spec.mjs'

export const CUSTOM_ID = 'custom'
export const CUSTOM_ROLE = 'main'
// What one call to the agent may cost a run (the shape step: ≤ 8k in, 2k out, one repair turn).
export const AGENT_TOKENS = Object.freeze([0, 20000])
const SCOPES = Object.freeze({ linear: ['read'], github: ['metadata:read', 'contents:read'], slack: SLACK_READ_NEEDS, google: ['drive.file'] })
const SLACK_POST = ['chat:write']
// A pull request with the recipe's diagram: write its one file on a slatebox/ branch, open the pull request.
const GITHUB_PR = ['contents:write', 'pull_requests:write']
const REPO = '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$'

// A slot's setting: the picker's own values, by id (never typed: the picker lists the person's).
const VALUE = Object.freeze({
  'linear-teams': { type: 'string', pattern: '^[0-9a-f-]{8,64}$' },
  'slack-channels': { type: 'string', pattern: CHANNEL_ID },
  repos: { type: 'string', pattern: '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$' },
  slatemaps: { type: 'string', pattern: '^[A-Za-z0-9_-]{4,64}$' },
  // a file the Google Picker chose: its id, and the name and kind it shows
  'google-file': { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string', pattern: '^[A-Za-z0-9_-]{10,200}$' }, name: { type: 'string', maxLength: 200 }, mimeType: { type: 'string', maxLength: 100 } } },
})
// The settings form's picker for a slot (enterprise/client/recipes/recipesModel.mjs configFields).
const FORM_PICKER = Object.freeze({ 'linear-teams': 'linear-teams', 'slack-channels': 'channels', repos: 'repos', slatemaps: 'slates', 'google-file': 'files' })

export class SpecError extends Error {
  constructor(problems) {
    super(problems[0] || 'That recipe could not be read.')
    this.name = 'SpecError'
    this.status = 400
    this.code = 'bad_spec'
    this.problems = problems
  }
}

const sentenceCase = (words) => words.charAt(0).toUpperCase() + words.slice(1)

/** The settings form a spec's slots make: one picker per slot, required unless it is optional; the time zone. */
export function configSchemaFor(spec) {
  const properties = {}
  const required = []
  for (const [name, slot] of Object.entries(spec.slots || {})) {
    const max = slot.max || 10
    properties[name] = {
      type: 'array', minItems: slot.optional ? 0 : 1, maxItems: max, uniqueItems: true, items: { ...VALUE[slot.picker] },
      title: slot.label || sentenceCase(PICKERS[slot.picker].many), description: `Pick ${max === 1 ? `the ${PICKERS[slot.picker].what}` : `up to ${max} ${PICKERS[slot.picker].many}`}.`,
      'x-slatebox-picker': FORM_PICKER[slot.picker],
    }
    if (!slot.optional) required.push(name)
  }
  properties.tz = { ...tzSchema }
  return { type: 'object', additionalProperties: false, required, properties }
}

/** The vendors a spec reads, posts through and is started by; and the ones only an optional slot uses. */
export function vendorsOf(spec) {
  const needed = new Set()
  const optional = new Map()
  const slotVendor = (name) => PICKERS[spec.slots?.[name]?.picker]?.vendor || null
  for (const r of spec.read || []) if (READ_OPS[r.op]?.vendor) needed.add(READ_OPS[r.op].vendor)
  if (spec.when?.kind === 'vendor') needed.add(VENDOR_EVENTS[spec.when.event])
  for (const w of spec.write || []) {
    const name = String(w.to).replace(/[{}]/g, '')
    const vendor = w.kind.split('.')[0]
    if (spec.slots?.[name]?.optional && !needed.has(vendor)) optional.set(vendor, name)
    else needed.add(vendor)
  }
  for (const [name, slot] of Object.entries(spec.slots || {})) {
    const vendor = slotVendor(name)
    if (vendor && !slot.optional) needed.add(vendor)
  }
  for (const v of needed) optional.delete(v)
  return { needed: [...needed], optional }
}

/** How many times a day it may run, by its trigger (a vendor event is debounced to at most every half hour). */
export function runsPerDay(spec) {
  const w = spec.when || {}
  if (w.kind === 'schedule') {
    const c = readCron(w.cron)
    return c.ok ? Math.max(1 / 7, (c.minutes.length * c.hours.length * c.weekdays.length) / 7) : 1
  }
  if (w.kind === 'vendor' || w.kind === 'slate_saved') return 48
  if (w.kind === 'inbound') return 96
  if (w.kind === 'call_ended') return 8
  return 4
}

/** The cost class, computed: each read's fixed budget, the agent call, times how often it runs. */
export function costOf(spec) {
  const calls = (spec.read || []).reduce((n, r) => n + (READ_OPS[r.op]?.budget || 0), 0) + (spec.write || []).length
  const tokens = spec.make?.via === 'agent' ? AGENT_TOKENS : [0, 0]
  const daily = runsPerDay(spec) * (calls + tokens[1] / 1000)
  const cls = daily <= 150 ? 'low' : daily <= 1500 ? 'medium' : 'high'
  return { class: cls, tokensPerRun: [...tokens], vendorCallsPerRun: [0, Math.max(0, calls)] }
}

const DEBOUNCE = Object.freeze({ 'slack.message': 30 * 60000, 'linear.issue': 5 * 60000, 'linear.project': 5 * 60000, 'linear.cycle': 5 * 60000, 'github.push': 60000, 'github.pull_request': 60000, 'github.release': 0, 'google.file_changed': 5 * 60000 })

/** The manifest a spec compiles to. Throws SpecError (with every problem) for a spec that does not check. */
export function manifestForSpec(input) {
  const spec = stripRecipe(input)
  const checked = validateSpec(spec)
  if (!checked.ok) throw new SpecError(checked.problems)
  if (spec.engine && spec.engine !== CUSTOM_ID) throw new SpecError([`This recipe runs as the built-in ${spec.engine}, not from words.`])
  const { needed, optional } = vendorsOf(spec)
  const posts = (spec.write || []).map((w) => w.kind.split('.')[0])
  const reads = (v) => (spec.read || []).some((r) => READ_OPS[r.op]?.vendor === v) || (spec.when?.kind === 'vendor' && VENDOR_EVENTS[spec.when.event] === v)
  const needs = Object.fromEntries(needed.map((v) => {
    const scopes = [...(reads(v) ? SCOPES[v] : []), ...(posts.includes(v) && v === 'slack' ? SLACK_POST : []), ...(posts.includes(v) && v === 'github' ? ['metadata:read', 'contents:read', ...GITHUB_PR] : [])]
    return [v, scopes.length ? [...new Set(scopes)] : [...SCOPES[v]]]
  }))
  const w = spec.when
  const triggers = []
  if (w.kind === 'schedule') triggers.push({ kind: 'schedule', cron: w.cron.trim().split(/\s+/).join(' '), default: true })
  if (w.kind === 'vendor') triggers.push({ kind: 'vendor', event: w.event, debounceMs: DEBOUNCE[w.event] ?? 0, default: true })
  if (w.kind === 'inbound') triggers.push({ kind: 'inbound', default: true })
  if (w.kind === 'slate_saved') triggers.push({ kind: 'slate_saved', debounceMs: 10 * 60000, default: true })
  if (w.kind === 'call_ended') triggers.push({ kind: 'call_ended', default: true })
  triggers.push({ kind: 'manual', ...(w.kind === 'manual' && { default: true }) })
  const make = spec.make
  const outputs = [{ role: CUSTOM_ROLE, name: spec.into.name, kind: make.kind === 'board' ? 'board' : 'diagram', ...(make.kind === 'board' && { component: make.component }), per: spec.into.per === 'key' ? 'day' : 'run' }]
  const writes = (spec.write || []).map((wr) => (wr.kind === 'github.pull_request'
    // Its one file, its own branch, one repository: a permission covers exactly that and nothing wider
    // (the branch is the instance's own, slatebox/recipe-<id>: service.grant checks it is this one's).
    ? {
      kind: wr.kind,
      scopeSchema: {
        type: 'object', additionalProperties: false, required: ['repos', 'branchPrefix', 'paths'],
        properties: { repos: { type: 'array', minItems: 1, maxItems: 1, items: { type: 'string', pattern: REPO } }, branchPrefix: { type: 'string', pattern: SPEC_BRANCH.source }, paths: { type: 'array', minItems: 1, maxItems: 1, items: { type: 'string', enum: [wr.path] } } },
      },
      describe: (scope) => `Open pull requests in ${(scope?.repos || []).join(', ') || 'the repository you pick'} from ${scope?.branchPrefix || 'its own slatebox/ branch'}, changing only ${wr.path}, as you`,
    }
    : {
      kind: wr.kind,
      scopeSchema: { type: 'object', additionalProperties: false, required: ['channels'], properties: { channels: { type: 'array', minItems: 1, maxItems: 1, items: { type: 'string', pattern: CHANNEL_ID } } } },
      describe: (scope) => `Post the ${wr.text === 'summary' ? 'summary' : 'link'} of ${spec.name} in ${(scope?.channels || []).map((c) => '<#' + c + '>').join(', ') || 'the channel you pick'}, as you`,
    }))
  const integration = needed[0] || null
  return defineRecipe({
    id: CUSTOM_ID,
    version: 1,
    label: spec.name.slice(0, 60),
    summary: spec.summary.slice(0, 280),
    agentName: (spec.agentName || 'Recipe agent').slice(0, 40),
    integration,
    needs,
    optional: Object.fromEntries([...optional].map(([vendor, slot]) => [vendor, { scopes: vendor === 'slack' ? [...SLACK_POST] : [...(SCOPES[vendor] || ['read'])], when: slot }])),
    triggers,
    configSchema: configSchemaFor(spec),
    inputSchema: w.kind === 'inbound' ? INPUT_SCHEMA : null,
    outputs,
    writes,
    events: [],
    intercepts: ['output.ready', 'writeback.proposed'],
    cost: costOf(spec),
    idPrefix: 'uc',
  }, { data: true })
}

/** How vendor events find an instance of this spec (RecipeInstance.match), from its picks. */
export function matchForSpec(spec, config = {}) {
  const picked = (picker) => [...new Set(Object.entries(spec.slots || {}).filter(([, s]) => s.picker === picker).flatMap(([name]) => config[name] || []))]
  const { needed, optional } = vendorsOf(spec)
  const vendors = new Set([...needed, ...optional.keys()])
  const out = {}
  if (vendors.has('github')) out.github = { installationId: config.installationId ?? null, repos: picked('repos') }
  if (vendors.has('slack')) out.slack = { teamId: null, channels: picked('slack-channels') }
  if (vendors.has('linear')) out.linear = { organizationId: null, teams: picked('linear-teams') }
  if (vendors.has('google')) out.google = { fileIds: picked('google-file').map((f) => (typeof f === 'string' ? f : f?.id)).filter(Boolean) }
  return out
}

/** The slates a spec's save trigger watches (the instance's watchSlates): its slot's picks, in its own project. */
export function watchSlatesForSpec(spec, config = {}) {
  if (spec.when?.kind !== 'slate_saved') return []
  return [...new Set((config[spec.when.slot] || []).filter((id) => typeof id === 'string'))].slice(0, 100)
}

export { MIN_SCHEDULE_MINUTES, specHash }
