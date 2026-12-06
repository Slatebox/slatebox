// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// recipes.draft: a person's words (or a change to a recipe, in words) as a spec, checked. One call of
// the fixed, versioned prompt recipes.draft (web/app/server/ai-control/prompts/recipes.mjs) answers a
// spec in a closed schema; validateSpec checks it; a spec that does not check gets one repair turn,
// then its problems are answered in plain words. What the model is given about the person: the
// integrations they connected and the names their pickers offer (never an id, a token or an address).
// Picks are matched back to ids here: a slot is filled in when exactly one choice matches the name the
// model gave, or when the picker offers only one. The card is built from the spec (describeSpec),
// never the model's words, so it says what will really run.
import {
  BOARD_COMPONENTS, describeSpec, LANES_BY, MAKE_KINDS, PICKERS, PRIORITIES, READ_OP_NAMES, RECIPE_SCHEMA, SINCE, SPEC_LIMITS, SPEC_WRITE_KINDS, specChanges,
  stripRecipe, TRIGGER_KINDS_CUSTOM, validateSpec, VENDOR_EVENTS,
} from '/imports/api/common/recipe-spec.mjs'
import { LIBRARY_CATEGORIES } from '/imports/api/common/library-model.mjs'
import { manifestForSpec, vendorsOf } from '../../recipes/custom/compile.mjs'
import { normalizeRepoSync, repoSyncLine } from '../../common/recipes/repo-sync.mjs'

export const DRAFT_LIMITS = Object.freeze({ words: 2000, choices: 40, maxIn: 8000, maxOut: 2000 })
const PICKER_OF_VENDOR = Object.freeze({ linear: 'linear-teams', slack: 'slack-channels', github: 'repos', google: 'google-file' })
// The settings pickers that list a person's own choices (recipes.pickerOptions): slots map onto them.
export const OPTION_PICKER = Object.freeze({ 'linear-teams': 'linear-teams', 'slack-channels': 'channels', repos: 'repos', slatemaps: 'slates' })

const text = (max) => ({ type: 'string', maxLength: max })
const slotName = { type: 'string', pattern: '^[a-z][a-z0-9_]{0,23}$' }
// Filters only issues in Linear: open or closed, one label, one assignee, one priority (urgent is Linear's priority 1, not a label).
const filter = { type: 'object', additionalProperties: false, properties: { state: { enum: ['open', 'closed', 'all'] }, label: text(60), assignee: text(60), priority: { enum: Object.keys(PRIORITIES) } } }
// A recipe built from words reads what started it only after a call (call_ended), which the drafter does not offer yet.
const DRAFT_READ_OPS = READ_OP_NAMES.filter((op) => op !== 'event')

/** The answer tool's parameters: a spec in its closed shape, the names it would pick, or why it cannot. */
export const DRAFT_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  properties: {
    cannot: { type: 'string', maxLength: 300, description: 'Only when Slatebox cannot do any of this as a recipe: one plain sentence saying why and what it can do instead.' },
    leftOut: { type: 'string', maxLength: 300, description: 'When the spec does most of what was asked but not all of it: one plain sentence saying what it leaves out and what it does instead.' },
    spec: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: text(SPEC_LIMITS.name), summary: text(SPEC_LIMITS.summary), agentName: text(SPEC_LIMITS.agentName), category: { enum: [...LIBRARY_CATEGORIES] },
        when: { type: 'object', additionalProperties: false, required: ['kind'], properties: { kind: { enum: [...TRIGGER_KINDS_CUSTOM.filter((k) => k !== 'call_ended')] }, cron: text(SPEC_LIMITS.cron), tz: text(SPEC_LIMITS.tz), event: { enum: Object.keys(VENDOR_EVENTS) }, slot: slotName } },
        read: { type: 'array', minItems: 1, maxItems: SPEC_LIMITS.reads, items: { type: 'object', additionalProperties: false, required: ['op', 'as'], properties: { op: { enum: DRAFT_READ_OPS }, slot: slotName, since: { enum: [...SINCE] }, filter, as: slotName, path: text(SPEC_LIMITS.path), range: text(SPEC_LIMITS.range) } } },
        make: { type: 'object', additionalProperties: false, required: ['kind'], properties: { kind: { enum: [...MAKE_KINDS] }, via: { enum: ['agent'] }, component: { enum: [...BOARD_COMPONENTS] }, lanesBy: { enum: [...LANES_BY] }, instruction: text(SPEC_LIMITS.instruction) } },
        into: { type: 'object', additionalProperties: false, required: ['slate', 'name', 'per', 'merge'], properties: { slate: { enum: ['new'] }, name: text(SPEC_LIMITS.slateName), per: { enum: ['run', 'key'] }, merge: { enum: ['replace', 'append'] } } },
        // (2026-12-06: a repository is Sync to GitHub now, repoSync below, never a spec write: older specs keep theirs)
        write: { type: 'array', maxItems: SPEC_LIMITS.writes, items: { type: 'object', additionalProperties: false, required: ['kind', 'to', 'mode'], properties: { kind: { enum: SPEC_WRITE_KINDS.filter((k) => k !== 'github.pull_request') }, to: { type: 'string', pattern: '^\\{[a-z][a-z0-9_]{0,23}\\}$' }, text: { enum: ['summary', 'link'] }, path: { type: 'string', maxLength: SPEC_LIMITS.path }, mode: { enum: ['approve'] } } } },
        slots: { type: 'object', additionalProperties: { type: 'object', additionalProperties: false, required: ['picker'], properties: { picker: { enum: Object.keys(PICKERS) }, label: text(SPEC_LIMITS.label), max: { type: 'integer', minimum: 1, maximum: 10 }, optional: { type: 'boolean' } } } },
      },
    },
    repoSync: {
      type: 'object',
      additionalProperties: false,
      required: ['on'],
      description: 'Only when they want what it keeps in a GitHub repository (a repository, GitHub, a docs folder, a commit): Sync to GitHub, which every recipe has.',
      properties: {
        on: { type: 'boolean' },
        repo: { type: 'string', maxLength: 201, description: 'The repository they named, exactly as connected lists it; leave it out when they named none.' },
        folder: { type: 'string', maxLength: 200, description: 'The folder they named (docs/roadmap/); leave it out for the default.' },
        mode: { enum: ['pull_request', 'branch'], description: 'pull_request (a pull request they merge) unless they asked to commit to a branch they named.' },
        branch: { type: 'string', maxLength: 120, description: 'Only with mode branch: the branch they named.' },
      },
    },
    picks: { type: 'object', additionalProperties: { type: 'string', maxLength: 80 }, description: 'For each slot, the name of the choice the person named (a team, a channel, a repository), exactly as listed in connected. Leave a slot out when they named none.' },
  },
})

const norm = (s) => String(s || '').trim().toLowerCase().replace(/^#/, '')

/** A slot's picks: the one choice whose name matches, or the only choice there is. → [value] | null */
/**
 * The draft's Sync to GitHub from the model's answer: null unless it said on; the repository only when
 * exactly one connected repository matches what was named; folder and branch checked as the option
 * checks them (a bad one falls back to the recipe's own). Never part of the spec (stripRecipe drops it).
 */
export function draftRepoSync(given, spec, repos = []) {
  if (!given || given.on !== true) return null
  const manifest = { id: 'custom', label: spec?.name || 'Recipe', outputs: [] }
  const named = autofill(repos, given.repo)
  const input = { on: true, ...(named?.length === 1 && { repo: named[0] }), mode: given.mode === 'branch' && given.branch ? 'branch' : 'pull_request', ...(given.folder && { folder: given.folder }), ...(given.mode === 'branch' && given.branch && { branch: given.branch }) }
  let { value, problems } = normalizeRepoSync(input, manifest, { name: spec?.name })
  if (problems.some((p) => p !== 'Pick a repository.')) ({ value } = normalizeRepoSync({ on: true, ...(input.repo && { repo: input.repo }) }, manifest, { name: spec?.name }))
  const { on, repo, folder, mode, branch } = value
  return { on, repo: repo || null, folder, mode, branch, include: value.include, diagramFormat: value.diagramFormat, pages: value.pages, reviewers: [] }
}

export function autofill(options, named) {
  if (!Array.isArray(options) || !options.length) return null
  if (named) {
    const hits = options.filter((o) => norm(o.label).replace(/\s*\(.*\)$/, '') === norm(named) || norm(o.label) === norm(named))
    if (hits.length === 1) return [hits[0].value]
    return null
  }
  return options.length === 1 ? [options[0].value] : null
}

/**
 * deps: {
 *   ai({ userId, prompt, values }) → the answer tool's object | null (one metered call of recipes.draft)
 *   connected(userId, integration) → boolean, connectUrl(userId, integration) → url | null
 *   options(userId, picker, projectId) → [{ value, label }] the person's own choices for a picker
 *   slateFacts(principal, shareId) → { name, boards: [{ component, lanes: [label] }], recipe: name | null } | null
 *   now() (ms)
 * }
 * draft(principal, { words, projectId, spec, from }) → { spec, lines, slots, missing, problems, config, changes? }
 */
export function createDrafter({ ai, connected = async () => false, connectUrl = async () => null, options = async () => [], slateFacts = async () => null, now = Date.now }) {
  // blind: a reviewer's change to someone else's recipe. Nothing of the reviewer's own (what they
  // connected, their teams, channels and slates) goes to the model, so none of it can end up in the recipe.
  return async function draft(principal, { words, projectId = null, spec: previous = null, from = null, blind = false } = {}) {
    const asked = String(words || '').replace(/\s+/g, ' ').trim().slice(0, DRAFT_LIMITS.words)
    if (!asked && !from) throw Object.assign(new Error('Say what the recipe should keep up to date.'), { status: 400, code: 'invalid_request' })
    const before = previous ? stripRecipe(previous) : null
    // What the person has connected, and the names (never the ids) of what they can pick.
    const connectedNow = {}
    const choices = {}
    for (const [vendor, picker] of Object.entries(PICKER_OF_VENDOR)) {
      if (blind) continue
      const yes = Boolean(await connected(principal.userId, vendor))
      connectedNow[vendor] = yes
      if (yes && OPTION_PICKER[picker]) choices[picker] = ((await options(principal.userId, OPTION_PICKER[picker], projectId).catch(() => [])) || []).slice(0, 500)
    }
    if (projectId && !blind) choices.slatemaps = ((await options(principal.userId, 'slates', projectId).catch(() => [])) || []).slice(0, 500)
    const facts = from?.shareId && !blind ? await slateFacts(principal, from.shareId) : null
    const material = {
      words: asked || `Make a recipe that keeps the slate "${facts?.name || 'this slate'}" up to date.`,
      ...(before && { change: before }),
      ...(facts && { slate: facts }),
      today: new Date(now()).toISOString().slice(0, 10),
      schema: RECIPE_SCHEMA,
      connected: blind ? 'unknown: this is a review of someone else\'s recipe; name no team, channel, repository or slate' : Object.fromEntries(Object.entries(connectedNow).map(([vendor, yes]) => [vendor, yes ? { names: (choices[PICKER_OF_VENDOR[vendor]] || []).slice(0, DRAFT_LIMITS.choices).map((o) => o.label) } : 'not connected'])),
      // a project's slates, said even when there are none (the recipe then keeps its own new slate and reads none)
      ...(projectId && !blind && { slates: (choices.slatemaps || []).slice(0, DRAFT_LIMITS.choices).map((o) => o.label) }),
    }
    let answer = await ai({ userId: principal.userId, prompt: material, values: {} })
    if (!answer) throw Object.assign(new Error('The agent could not draft this just now. Try again in a moment.'), { status: 503, code: 'ai_refused' })
    if (answer.cannot && !answer.spec) return { spec: before, lines: before ? describeSpec(before) : [], slots: [], missing: [], problems: [String(answer.cannot).slice(0, 300)], config: {} }
    const leftOutOf = (a) => (typeof a?.leftOut === 'string' && a.leftOut.trim() ? a.leftOut.trim().slice(0, 300) : null)
    let spec = stripRecipe({ ...(answer.spec || {}), schema: RECIPE_SCHEMA, engine: 'custom' })
    let checked = validateSpec(spec)
    if (!checked.ok) {
      const again = await ai({ userId: principal.userId, prompt: { ...material, last: answer.spec, problems: checked.problems.slice(0, 8), fix: 'That spec did not check. Answer again with the problems fixed, or say cannot.' }, values: {} })
      if (again?.spec) {
        answer = again
        spec = stripRecipe({ ...again.spec, schema: RECIPE_SCHEMA, engine: 'custom' })
        checked = validateSpec(spec)
      } else if (again?.cannot) return { spec: before, lines: before ? describeSpec(before) : [], slots: [], missing: [], problems: [String(again.cannot).slice(0, 300)], config: {} }
    }
    // Slots, with what can be filled in now (exactly one match), and what to connect first.
    const config = {}
    const labels = {}
    const slots = []
    for (const [name, slot] of Object.entries(spec.slots || {})) {
      const named = answer.picks?.[name]
      const list = choices[slot.picker] || []
      const picked = autofill(list, named)
      if (picked) {
        config[name] = picked
        labels[name] = list.filter((o) => picked.includes(o.value)).map((o) => o.label)
      }
      slots.push({ slot: name, picker: slot.picker, label: slot.label || PICKERS[slot.picker]?.many || name, optional: Boolean(slot.optional), max: slot.max || 10, ...(picked && { picked: labels[name] }) })
    }
    const missing = []
    // every vendor it reads, posts through, picks from or is started by (the same list the engine asks for)
    let vendors = []
    try { vendors = vendorsOf(spec).needed.filter((v) => v && PICKER_OF_VENDOR[v]) } catch { vendors = [] }
    for (const vendor of blind ? [] : vendors) {
      if (connectedNow[vendor]) continue
      const url = await Promise.resolve(connectUrl(principal.userId, vendor)).catch(() => null)
      missing.push({ integration: vendor, ...(url && { connectUrl: url }) })
    }
    let configSchema = null
    if (checked.ok) {
      try {
        configSchema = manifestForSpec(spec).configSchema
      } catch (error) {
        checked = { ok: false, problems: error.problems || [error.message] }
      }
    }
    // Sync to GitHub, when the words asked for a repository: the repository they named (one match in
    // what the person connected, else left for them to pick), a folder named for the recipe, a pull request
    const repoSync = draftRepoSync(answer.repoSync, spec, choices.repos || [])
    if (repoSync && !blind && !connectedNow.github && !missing.some((m) => m.integration === 'github')) {
      const url = await Promise.resolve(connectUrl(principal.userId, 'github')).catch(() => null)
      missing.push({ integration: 'github', ...(url && { connectUrl: url }) })
    }
    return {
      spec, lines: describeSpec(spec, labels), slots, missing, problems: checked.ok ? [] : checked.problems.slice(0, 12), config, ...(configSchema && { configSchema }),
      repoSync, ...(repoSync && { repoSyncLine: repoSyncLine(repoSync) }),
      ...(leftOutOf(answer) && { leftOut: leftOutOf(answer) }),
      ...(before && { changes: specChanges(before, spec) }),
    }
  }
}
