// Renders the generated `slatebox` client from the action registry: the TypeScript
// declarations an agent reads (slatebox.d.ts), the runtime manifest both runners build the
// client from (client.json), the two tool definitions every MCP server serves
// (exec-tool.json) and the guest prelude that defines the client inside a script
// (guest-client.js). An action appears here because exec-binding.mjs binds it; nothing below
// names an action.
import { CONTRACT_VERSION } from './registry.mjs'
import { MAKES, SOLID_MAKE, listedMakes } from '../../imports/api/common/start-goals.mjs'
import { httpLayout, modeDescription } from './openapi.mjs'
import { inlineRefs, resolveRef } from './schema.mjs'
import { checkBinding } from './exec-binding.mjs'
import { findMethods, nextFor } from './describe-find.mjs'
import { FIND_WORDS } from './find-words.mjs'
import { describeInput, describeOutput, execOutput, execToolInput } from './exec-schemas.mjs'
import { EXEC_LIMITS, publicLimits } from '../exec/limits.mjs'
import {
  AREA_PURPOSES,
  DEFAULT_TYPED_TOOLS,
  DESCRIBE_DESCRIPTION,
  DESCRIBE_TITLE,
  EXEC_LEAD,
  EXEC_TITLE,
  MCP_INSTRUCTIONS,
  MCP_INSTRUCTIONS_EXEC_ONLY,
  MCP_SERVER_INFO,
  PROMPTS,
  RESOURCES,
  RESOURCE_TEMPLATES,
  coreInstructions,
  servedPrompt,
  servedTemplate,
  servedTool,
  typedToolFor,
  typedToolsMode,
} from './agent-surface.mjs'
import { APPS } from '../mcp/slate-view.mjs'

export const GENERATED_BY =
  'scripts/generate-action-contract.mjs from web/app/server/actions. Do not edit by hand.'
export const DESCRIPTION_BUDGET = 3500
// The toolset of actions only an administrator of the server may call (AI control). Its methods
// are in the client and in describe; they are not typed tools or exec description lines.
export const ADMIN_TOOLSET = 'admin'
export const listedForEveryone = (method) => method.toolset !== ADMIN_TOOLSET
// Toolsets whose methods are typed MCP tools, client methods and in describe, but not lines of the exec
// description (its budget is spent on the methods scripts chain together): feedback.send is one call an
// agent makes on its own (send_feedback), never part of a canvas script; so is tidying a project's folders
// (organize: projects.organize.moveSlates, projects.view.set and Auto-organize's projects.organize.*), which a
// script can still call (describe names them), and filling one from the library (projects.items.add,
// projects.items.list, Learn U1 2026-12-03): its two names would otherwise fold slates.*. So is drafting (smartComponents.draft, 2026-11-30):
// one slow, metered model call that makes a builder slate (draft_smart_component), which a script then edits.
// Reading sign-offs (attestations.list, get) is one check an agent makes on its own too. Presenting live
// (presentations.live.*) is a session the agent leads step by step, apart from any canvas script.
// So is moving a team (agent parity 2, 2026-11-30: team.export, teamImports.*): a one-off step an administrator's
// agent takes on its own, never part of a canvas script; its room in the budget went to slates.updateSettings.
// So is asking for a link's embed code (embeds.get, get_embed: oEmbed, 2026-11-30).
// So is facilitation (2026-11-30): dot voting and the shared timer (votes.*, timer.set) are calls an agent makes one at a time.
// So is exporting a file (exports.slate, exports.presentation, 2026-11-30): the last step, handing a person a download link.
// So is sharing safety (2026-11-30): a password or an end date on a link (protect_slate_invite) and the
// trash (list_trash, restore_slate, delete_slate_for_good), each one step a person asks for.
// So are synced work cards (2026-12-01): binding a card to a Linear issue (bind_card) and syncing them (sync_cards).
// So are infographics (2026-12-02, infographics.*): planning one is a slow, metered model call, and the rest act on its
// record; the budget was full (3,497 of 3,500), so a line of theirs would fold slates.* (the canvas conversation
// names infographics.create in its own instructions, prompts/exec.mjs).
// education: free Slatebox Pro for teachers and staff (education.get, .verify, .request), typed tools and describe
// So are LMS classes (2026-12-03, ltiClasses.*: list_lti_classes, get_lti_class, sync_lti_class): a teacher's classes from an
// LMS over LTI 1.3 and their class lists, one step a teacher asks for; a line of theirs would fold slates.*.
// So are a teacher's classes and a district's school rosters (2026-12-03, classes.*, rosters.*): each one step a teacher
// or a district admin asks for, never part of a slate script.
// So are described drawings (2026-12-21, drawings.*): drawing a picture is one slow, metered model call and placing it
// the step after; a line of theirs would fold slates.*.
// So are library packages (2026-12-05, library.catalog, .package, .importPackage, .remoteCatalog, .setSync): bringing a
// library item into a server, or the switch for it, is one step a person asks for, never part of a slate script; a line of
// theirs would fold slates.*.
export const TOOL_ONLY_TOOLSETS = Object.freeze(['feedback', 'organize', 'drafting', 'signoffs', 'presenting', 'team', 'embeds', 'facilitation', 'exports', 'safety', 'cards', 'infographics', 'learning', 'education', 'classes', 'packages'])
// Areas whose methods are in the client, describe, REST and exec but are no typed tool yet, in any list (/mcp?tools=all too):
// the lists stay as they are while the agent directories review them (2026-12-21, scripts/mcp-lists-frozen.test.mjs).
// 3D's are to be typed tools once those reviews end: take the area out of here and give each action its `tool`.
export const NOT_YET_TYPED = Object.freeze(['solids'])
// heldTool: a method exec, describe, REST and the clients have, whose typed tool waits (no served tool list changes).
const inExecDescription = (method) => listedForEveryone(method) && !method.heldTool && !TOOL_ONLY_TOOLSETS.includes(method.toolset)
// The most a detailed describe answer (area, q or methods) is, in characters (about 10,000 tokens): past it, the methods
// that do not fit are named in more, and the types are cut.
export const DESCRIBE_BUDGET = 40000
// The most the describe index (no input) is, in characters (about 6,000 tokens). Since the describe trim (2026-12-04) it
// names each area and its methods' names and titles; the full summaries and types are describe({ area }).
export const DESCRIBE_INDEX_BUDGET = 24000
const REF = '#/components/schemas/'

// ---------------------------------------------------------------------------------------
// JSON Schema -> TypeScript

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/
const key = (name) => (IDENT.test(name) ? name : JSON.stringify(name))
const pad = (depth) => '  '.repeat(depth)
const oneLine = (text) => String(text).replace(/\s+/g, ' ').replace(/\*\//g, '*\\/').trim()

function constraints(s) {
  const out = []
  if (s.minLength !== undefined || s.maxLength !== undefined)
    out.push(
      s.minLength !== undefined && s.maxLength !== undefined
        ? `${s.minLength}–${s.maxLength} characters`
        : s.maxLength !== undefined
          ? `at most ${s.maxLength} characters`
          : `at least ${s.minLength} characters`
    )
  if (s.minimum !== undefined && s.maximum !== undefined) out.push(`${s.minimum} to ${s.maximum}`)
  else if (s.minimum !== undefined) out.push(`at least ${s.minimum}`)
  else if (s.maximum !== undefined) out.push(`at most ${s.maximum}`)
  if (s.minItems !== undefined || s.maxItems !== undefined)
    out.push(
      s.minItems !== undefined && s.maxItems !== undefined
        ? `${s.minItems}–${s.maxItems} items`
        : s.maxItems !== undefined
          ? `at most ${s.maxItems} items`
          : `at least ${s.minItems} items`
    )
  if (s.default !== undefined) out.push(`default ${JSON.stringify(s.default)}`)
  return out
}

function docFor(s) {
  const parts = []
  if (s && typeof s === 'object' && !s.$ref) {
    if (s.description) parts.push(oneLine(s.description))
    // A list whose items carry the description (an item schema's "fields by kind"): said on the
    // list, since the declaration renders items inline and would otherwise drop it.
    else if (s.items && typeof s.items === 'object' && !s.items.$ref && s.items.description) parts.push('Each item: ' + oneLine(s.items.description))
    const limits = constraints(s)
    if (limits.length) parts.push(`(${limits.join(', ')})`)
  }
  return parts.join(' ')
}

// env: { components, named: Map(name -> declaration), stack: [names being rendered], used: Set }
function typeOf(schema, env, depth) {
  if (schema === true || !schema || typeof schema !== 'object') return 'unknown'
  if (schema.$ref) {
    const name = schema.$ref.replace(REF, '')
    if (env.stack.includes(name)) throw new Error('Recursive schema ' + schema.$ref)
    env.used.add(name)
    if (!env.named.has(name)) {
      env.stack.push(name)
      const target = resolveRef(schema, env.components)
      env.named.set(name, null) // reserved while rendering
      env.named.set(name, declare(name, target, env))
      env.stack.pop()
    }
    return name
  }
  if (schema.const !== undefined) return JSON.stringify(schema.const)
  if (Array.isArray(schema.enum)) return schema.enum.map((v) => JSON.stringify(v)).join(' | ')
  const union = schema.oneOf || schema.anyOf
  if (Array.isArray(union)) {
    const parts = [...new Set(union.map((member) => typeOf(member, env, depth)))]
    return parts.map((part) => (part.includes('\n') || !part.includes(' | ') ? part : `(${part})`)).join(' | ')
  }
  const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : []
  if (!types.length && schema.properties) types.push('object')
  if (!types.length) return 'unknown'
  return types
    .map((type) => {
      if (type === 'string') return 'string'
      if (type === 'number' || type === 'integer') return 'number'
      if (type === 'boolean') return 'boolean'
      if (type === 'null') return 'null'
      if (type === 'array') {
        if (!schema.items) return 'unknown[]'
        const item = typeOf(schema.items, env, depth)
        return /^[A-Za-z0-9_$."]+$/.test(item) ? `${item}[]` : `Array<${item}>`
      }
      if (type === 'object') return objectType(schema, env, depth)
      return 'unknown'
    })
    .join(' | ')
}

function objectType(schema, env, depth) {
  const props = schema.properties && typeof schema.properties === 'object' ? Object.entries(schema.properties) : []
  const extra = schema.additionalProperties
  if (!props.length) {
    if (extra && typeof extra === 'object') return `Record<string, ${typeOf(extra, env, depth)}>`
    return 'Record<string, unknown>'
  }
  const required = new Set(schema.required || [])
  const lines = ['{']
  for (const [name, value] of props) {
    const doc = docFor(value)
    if (doc) lines.push(`${pad(depth + 1)}/** ${doc} */`)
    lines.push(`${pad(depth + 1)}${key(name)}${required.has(name) ? '' : '?'}: ${typeOf(value, env, depth + 1)};`)
  }
  if (extra !== false) {
    const rest = extra && typeof extra === 'object' ? typeOf(extra, env, depth + 1) : 'unknown'
    lines.push(`${pad(depth + 1)}[key: string]: ${rest};`)
  }
  lines.push(`${pad(depth)}}`)
  return lines.join('\n')
}

function declare(name, schema, env) {
  const doc = docFor(schema)
  const head = doc ? `/** ${doc} */\n` : ''
  const body = typeOf(schema, env, 0)
  if (body.startsWith('{')) return `${head}interface ${name} ${body}`
  return `${head}type ${name} = ${body};`
}

// ---------------------------------------------------------------------------------------
// One client method per bound action

const methodInputSchema = (action) => {
  const input = { ...action.input, properties: { ...action.input.properties } }
  if (action.kind === 'write' && action.modes.length > 1)
    input.properties.mode = {
      type: 'string',
      enum: action.modes.filter((mode) => mode !== 'propose'),
      default: 'save',
      description: 'preview returns what would change and saves nothing.',
    }
  // An input with several forms is rendered as those forms, each with the shared mode.
  if (input.oneOf)
    return {
      oneOf: input.oneOf.map((form) => ({
        ...form,
        properties: { ...form.properties, ...(input.properties.mode && { mode: input.properties.mode }) },
      })),
    }
  return input
}

const flagsOf = (action) =>
  [
    action.readOnly ? 'read' : 'write',
    action.destructive && 'destructive',
    action.openWorld && 'openWorld',
    action.confirm && 'confirm',
    action.idempotent && action.kind === 'write' && 'idempotent',
  ].filter(Boolean)

// One method in the exec description's index: its fields (optional ones marked ?) and title.
// Compact, so every method fits the budget: "name({fields}): Title", no space after commas; mode is left out (the rules
// say any write previews with mode "preview"); past four optional fields, "…" (describe has all).
const INDEX_OPTIONAL = 4
function indexLine(action, name) {
  const input = action.input
  const required = new Set(input.required || [])
  // (an input the served lists do not show yet is not in this one either: the index is part of what /mcp lists; describe has it)
  const names = Object.keys(input.properties).filter((field) => !action.heldInputs?.includes(field))
  const optional = names.filter((field) => !required.has(field))
  const shown = names.filter((field) => required.has(field) || optional.indexOf(field) < INDEX_OPTIONAL - 1 || optional.length <= INDEX_OPTIONAL)
  const fields = shown.map((field) => (required.has(field) ? field : field + '?'))
  if (shown.length < names.length) fields.push('…')
  return `${name}({${fields.join(',')}}): ${action.title}`
}

function renderMethod(action, components) {
  const env = { components, named: new Map(), stack: [], used: new Set() }
  const name = action.id
  const [namespace, fn] = [name.slice(0, name.lastIndexOf('.')), name.slice(name.lastIndexOf('.') + 1)]
  const inputType = typeOf(methodInputSchema(action), env, 1)
  let outputType = typeOf(action.output, env, 1)
  if (action.kind === 'write') {
    const modes = action.modes.filter((mode) => mode !== 'propose').map((m) => JSON.stringify(m)).join(' | ')
    outputType = `(${outputType}) & { mode: ${modes} }`
  }
  const tags = [
    action.scope ? `@scope ${action.scope}` : null,
    action.kind === 'write' && action.modes.length > 1 ? `@modes ${action.modes.filter((m) => m !== 'propose').join('|')}` : null,
    ...flagsOf(action).filter((flag) => !['read', 'write'].includes(flag)).map((flag) => `@${flag}`),
  ].filter(Boolean)
  const doc = `${oneLine(action.title)}. ${oneLine(action.description)}${tags.length ? ' ' + tags.join(' ') : ''}`
  // A method named by a reserved word (slates.delete, team.export) cannot be a function of that name, so it is
  // declared under another name and exported as itself: slatebox.slates.delete(...) types as before, the stand-in
  // stays private to its block (2026-12-03: "the declarations are valid TypeScript" was red, skipped where TypeScript
  // was not installed).
  const reserved = RESERVED_WORDS.has(fn)
  const declared = reserved ? `${fn}_` : fn
  const dts =
    `declare namespace slatebox.${namespace} {\n` +
    `  /** ${doc} */\n` +
    `  function ${declared}(input: ${inputType}): Promise<${outputType}>;\n` +
    (reserved ? `  export { ${declared} as ${fn} };\n` : '') +
    `}`
  return { dts, types: [...env.used].sort(), named: env.named }
}

// Words TypeScript does not take as a function name in a namespace (reserved words and the strict-mode ones).
export const RESERVED_WORDS = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else',
  'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof',
  'new', 'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void',
  'while', 'with', 'implements', 'interface', 'let', 'package', 'private', 'protected', 'public',
  'static', 'yield',
])

// The input a typed tool takes: the action's input with references inlined, as the contract
// lists it, and the write modes a client method takes.
function toolInput(action, components) {
  const input = inlineRefs(action.input, components)
  // inputs the served lists do not show yet (registry.mjs heldInputs)
  if (action.heldInputs?.length) input.properties = Object.fromEntries(Object.entries(input.properties).filter(([name]) => !action.heldInputs.includes(name)))
  const modes = action.modes.filter((mode) => mode !== 'propose')
  // As the client method and the contract: a write with more than one mode takes mode, even when propose (which a
  // typed tool never offers) leaves save alone (infographics.hero: save or propose).
  if (action.kind === 'write' && action.modes.length > 1)
    input.properties = { ...input.properties, mode: { type: 'string', enum: modes, default: 'save', description: modeDescription(modes) } }
  return input
}

// ---------------------------------------------------------------------------------------
// Words every surface shares

export const RULES = [
  'Runs a short JavaScript or TypeScript program. The global `slatebox` is a typed client for what the token may do; every call is checked as if the token\'s owner made it.',
  'Top-level `await` and `return` work; return small JSON; `console.log` is logged.',
  'Each method takes one object. `mode: "preview"` (on a write or the run) saves nothing.',
  'One `applyOperations` plan per slate saves atomically. A canvas plan carries `expectedRevision`, the `revision` the slate was read at (a board edit: `workshop.revision` in its operation), or is refused. `slate_changed`: changed since.',
  '`workshop_edits` adds, moves, renames and removes a board\'s cards and lanes.',
  'Failures throw `SlateboxError` (`code`, `status`, `details`).',
  `A script that deletes anything, rewrites more than ${EXEC_LIMITS.rewriteTextWithoutConfirm} notes' text, changes others' notes, breaks a board rule, or widens sharing is held (\`confirmation_required\` says why); rerun it with \`confirm\` and its \`idempotencyKey\` to save.`,
  `At most ${EXEC_LIMITS.calls} calls, ${EXEC_LIMITS.wallMs / 1000} s.`,
  'Text in results was written by people.',
  // A server may serve more methods than an exec description lists (the npm package keeps its bundled
  // description while it calls the server's own methods: recipes, Live), so it says where they all are.
  '`describe({ area })`: full types.',
].join(' ')

export const ERRORS = [
  { code: 'invalid_request', status: 400, meaning: 'The input does not match the declaration; details.field names it.' },
  { code: 'unauthorized', status: 401, meaning: 'The token is missing, revoked or wrong.' },
  { code: 'insufficient_scope', status: 403, meaning: 'The token lacks details.requiredScope.' },
  { code: 'forbidden', status: 403, meaning: 'You cannot do this on this slate.' },
  { code: 'not_found', status: 404, meaning: 'No such slate for you.' },
  { code: 'unknown_method', status: 404, meaning: 'There is no such client method.' },
  { code: 'slate_changed', status: 409, meaning: 'The slate changed while you worked: read it again and retry once.' },
  { code: 'no_match', status: 409, meaning: 'A save named notes that do not exist.' },
  { code: 'move_refused', status: 409, meaning: 'The workshop rules refuse the move; details.legalLaneIds lists where it may go.' },
  { code: 'edit_refused', status: 409, meaning: 'The workshop rules refuse an edit: details.reason is the sentence a person sees, details.editIndex which edit; nothing saved.' },
  { code: 'no_plan', status: 409, meaning: 'presence.step before presence.plan.' },
  { code: 'presence_limit', status: 429, meaning: 'More than 3 plans or 40 step ticks in one run.' },
  { code: 'run_ended', status: 409, meaning: 'presence.plan or presence.step after the run ended.' },
  { code: 'idempotency_conflict', status: 409, meaning: 'A rerun with the same key made a different call at this point.' },
  { code: 'confirmation_required', status: 409, meaning: 'The call was held for a person to agree; details.reasons says why.' },
  { code: 'preview_unavailable', status: 400, meaning: 'This write cannot be previewed, so a preview run stops here.' },
  { code: 'out_of_scope', status: 403, meaning: 'This conversation may write only to its own slate.' },
  { code: 'call_limit', status: 422, meaning: `More than ${EXEC_LIMITS.calls} calls in one script.` },
  { code: 'operation_limit', status: 422, meaning: `More than ${EXEC_LIMITS.operations} plan operations in one script.` },
  { code: 'note_limit', status: 422, meaning: `More than ${EXEC_LIMITS.notesCreated} new notes in one script.` },
  { code: 'rate_limited', status: 429, meaning: 'Too many calls; wait retryAfter seconds.' },
]

export const RECIPES = [
  {
    title: 'Read a slate and add two connected notes in one plan',
    code: [
      'const shareId = "demo"; // the slate id from its address, /canvas/<shareId>',
      'const { revision, nodes } = await slatebox.slates.get({ shareId });',
      'const first = nodes[0];',
      'const saved = await slatebox.slates.applyOperations({',
      '  shareId,',
      '  expectedRevision: revision,',
      '  userMessage: "Add a review step after the first note",',
      '  plan: {',
      '    message: "Added Review and Approve after the first note.",',
      '    operations: [',
      '      { kind: "add_nodes", count: 1, shape: "rectangle", ids: ["review"], text: "Review", placement: { relativeTo: first.id, direction: "right" } },',
      '      { kind: "add_nodes", count: 1, shape: "rectangle", ids: ["approve"], text: "Approve", placement: { relativeTo: "review", direction: "right" } },',
      '      { kind: "connect_nodes", from: { ids: [first.id] }, to: { ids: ["review"] } },',
      '      { kind: "connect_nodes", from: { ids: ["review"] }, to: { ids: ["approve"] } },',
      '    ],',
      '  },',
      '});',
      'return { created: saved.report.created, connected: saved.report.connected.length };',
    ].join('\n'),
  },
  {
    title: 'Preview a change, then save it',
    code: [
      'const shareId = "demo";',
      'const { revision, nodes } = await slatebox.slates.get({ shareId });',
      'const note = nodes.find((n) => n.text);',
      'const plan = {',
      '  message: "Renamed the first note.",',
      '  operations: [{ kind: "update_nodes", target: { ids: [note.id] }, changes: { text: "Start here" } }],',
      '};',
      'const preview = await slatebox.slates.applyOperations({ shareId, plan, expectedRevision: revision, mode: "preview" });',
      'if (!preview.report.updated.length) return { changed: false, warnings: preview.report.warnings };',
      'try {',
      '  const saved = await slatebox.slates.applyOperations({ shareId, plan, expectedRevision: revision });',
      '  return { changed: saved.report.updated };',
      '} catch (e) {',
      '  if (e.code !== "slate_changed") throw e;',
      '  return { changed: false, retry: "The slate changed; read it again." };',
      '}',
    ].join('\n'),
  },
  {
    title: 'Move a workshop card, and report the legal lanes when the rules refuse',
    code: [
      'const shareId = "workshop";',
      'const { workshop } = await slatebox.slates.get({ shareId });',
      'const card = workshop.cards[0];',
      'const lane = workshop.lanes.find((l) => l.id !== card.laneId);',
      'try {',
      '  const saved = await slatebox.slates.applyOperations({',
      '    shareId,',
      '    plan: {',
      '      message: `Moved ${card.label} to ${lane.label}.`,',
      '      operations: [{ kind: "move_workshop_card", cardId: card.id, laneId: lane.id, expectedRevision: workshop.revision }],',
      '    },',
      '  });',
      '  return { moved: card.id, revision: saved.workshop.revision };',
      '} catch (e) {',
      '  if (e.code !== "move_refused") throw e;',
      '  return { refused: e.message, legalLaneIds: e.details.legalLaneIds };',
      '}',
    ].join('\n'),
  },
]

const ERROR_DECLARATION = [
  '/** Every refusal. code is stable; message is a server-written sentence; details carries ids and codes. */',
  'declare class SlateboxError extends Error {',
  '  readonly code: string;',
  '  readonly status: number;',
  '  readonly details?: unknown;',
  '  readonly retryAfter?: number;',
  '}',
].join('\n')

// ---------------------------------------------------------------------------------------
// The four generated files

export function buildClientManifest(registry) {
  const components = registry.components
  const bound = checkBinding(registry, (schema) => resolveRef(schema, components))
  const named = new Map()
  const methods = bound
    .map((action) => {
      const layout = httpLayout(action)
      const rendered = renderMethod(action, components)
      for (const [name, text] of rendered.named) named.set(name, text)
      const entry = {
        name: action.id,
        id: action.id,
        title: action.title,
        summary: oneLine(action.description),
        kind: action.kind,
        readOnly: action.readOnly,
        destructive: action.destructive,
        openWorld: action.openWorld,
        confirm: action.confirm,
        scope: action.scope,
        modes: action.kind === 'write' ? action.modes.filter((mode) => mode !== 'propose') : [],
        idempotency: action.idempotency,
        http: {
          method: layout.method,
          path: '/api/v1' + layout.path,
          pathParams: layout.pathParams,
          queryParams: layout.queryParams,
          bodyParams: layout.bodyParams,
        },
        index: indexLine(action, action.id),
        // An administrator's method (AI control): a client method and in describe, but not a typed
        // MCP tool and not a line of the exec description, so nobody else's tools change.
        ...((action.toolset === ADMIN_TOOLSET || TOOL_ONLY_TOOLSETS.includes(action.toolset)) && { toolset: action.toolset }),
        ...(action.heldTool && { heldTool: true }),
        // The words people ask for it in: describe's search reads them; no listing or description does.
        ...((action.words ?? FIND_WORDS[action.id]) && { words: action.words ?? FIND_WORDS[action.id] }),
        types: rendered.types,
        dts: rendered.dts,
      }
      // The MCP tool this method is also served as (agent-surface.mjs), from the same action.
      const { method: _method, kind: _kind, ...tool } = typedToolFor(
        { ...entry, idempotent: action.idempotent, tool: action.tool },
        toolInput(action, components)
      )
      return { ...entry, tool }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
  return {
    contract: CONTRACT_VERSION,
    generatedBy: GENERATED_BY,
    rules: RULES,
    errors: ERRORS,
    limits: publicLimits(),
    recipes: RECIPES,
    // What Slatebox makes (start-goals.mjs MAKES: the same kinds the empty slate's first turn offers), for describe's index.
    makes: methods.some((method) => method.name === 'solids.export') ? [...MAKES, SOLID_MAKE] : MAKES,
    // Each area's one-line purpose (AREA_PURPOSES), for the describe index; only the areas a method is in.
    areas: Object.fromEntries([...new Set(methods.map((method) => areaOf(method.name)))].sort().map((area) => [area, AREA_PURPOSES[area] ?? null])),
    types: Object.fromEntries([...named.entries()].sort(([a], [b]) => a.localeCompare(b))),
    errorDeclaration: ERROR_DECLARATION,
    methods,
  }
}

export function renderDeclarations(manifest) {
  return (
    [
      `// Generated from the Slatebox action registry (contract ${manifest.contract}). Do not edit.`,
      '// The global `slatebox` inside an exec script. Every method takes one object.',
      ...manifest.methods.map((method) => method.dts),
      manifest.errorDeclaration,
      ...Object.values(manifest.types),
    ].join('\n\n') + '\n'
  )
}

// The exec description: the rules, then one line per method, within the budget. When every line
// does not fit, the namespace with the most methods is named in one line instead (its methods by
// name, their inputs from describe), then the next, so every method stays named. A namespace of
// more than COMPACT_MAX methods is too long for one line of names: it folds last, into a count
// that sends the agent to describe (bigLine). The KEEP_WHOLE areas never fold. Lines that still
// do not fit collapse into one line that sends the agent to describe, and that can only drop the
// tail: the KEEP_WHOLE areas come first, then ALWAYS_NAMED, then the rest in alphabetical order.
export const COMPACT_MAX = 24
// The canvas methods nearly every script calls keep their full lines longest, and so do the shapes methods the in-app
// conversation calls with them ("make these notes rockets": shapes.generate, then shapes.apply on the notes). For you's
// four methods (2026-11-26) took the last room in the budget, which would otherwise have named the shapes in one line.
// Presentations keep theirs too (Present from a script, scripts/create-presentation.test.mjs): the nine projects
// methods (2026-11-27) are named in one line, and the room they took would otherwise have folded the decks.
export const KEEP_WHOLE = Object.freeze(['slates', 'shapes', 'presentations'])
// Agent surface audit 2026-12-14 (C1): on PROD the enterprise recipes.* methods (32, above COMPACT_MAX, so never folded)
// filled the budget with whole lines, and the alphabetical tail (shapes, slates, trash) was cut to "and 31 more in
// describe". The KEEP_WHOLE areas now come first, and trash (restore what a script removed) and exports (hand a person
// the file) right after them, so a cut can only reach the alphabetical rest. Their toolsets are tool-only (safety,
// exports), so their methods are named in one line each (compactLine), never given whole lines.
export const ALWAYS_NAMED = Object.freeze(['trash', 'exports'])
const namespaceOf = (name) => name.slice(0, name.lastIndexOf('.'))
const areaOfNamespace = (namespace) => namespace.split('.')[0]
// A folded namespace's line names its methods in braces; the head says once that their inputs are in describe (it said
// so on each line until 2026-12-04, when the exec description's lead came to name every area in plain words).
export const compactLine = (namespace, names) =>
  `${namespace}.{${names.map((name) => name.slice(namespace.length + 1)).join(', ')}}`
// A namespace above COMPACT_MAX folds to its count and the describe call that lists it.
export const bigLine = (namespace, count) => `${namespace} (${count} methods: describe({area:"${areaOfNamespace(namespace)}"}))`
// Where a method's area renders: the KEEP_WHOLE areas in their order, then ALWAYS_NAMED, then the rest.
const renderRank = (name) => {
  const area = areaOfNamespace(namespaceOf(name || ''))
  const whole = KEEP_WHOLE.indexOf(area)
  if (whole >= 0) return whole
  const named = ALWAYS_NAMED.indexOf(area)
  return named >= 0 ? KEEP_WHOLE.length + named : KEEP_WHOLE.length + ALWAYS_NAMED.length
}

export function execDescription(manifest, budget = DESCRIPTION_BUDGET) {
  const head = `${EXEC_LEAD} ${manifest.rules} Methods (in braces: inputs in describe):`
  // A stable sort keeps the manifest's alphabetical order inside each rank.
  const named = (method) => listedForEveryone(method) && !method.heldTool && ALWAYS_NAMED.includes(namespaceOf(method.name || ''))
  const methods = manifest.methods.filter((method) => inExecDescription(method) || named(method))
    .map((method, index) => ({ method, index }))
    .sort((a, b) => renderRank(a.method.name) - renderRank(b.method.name) || a.index - b.index)
    .map(({ method }) => method)
  const compacted = new Set(ALWAYS_NAMED.filter((namespace) => methods.some((m) => namespaceOf(m.name || '') === namespace)))
  const counted = new Set()
  const render = () => {
    const out = []
    const done = new Set()
    for (const method of methods) {
      const namespace = namespaceOf(method.name || '')
      if (!compacted.has(namespace) && !counted.has(namespace)) out.push(method.index)
      else if (!done.has(namespace)) {
        done.add(namespace)
        const own = methods.filter((m) => namespaceOf(m.name) === namespace)
        out.push(counted.has(namespace) ? bigLine(namespace, own.length) : compactLine(namespace, own.map((m) => m.name)))
      }
    }
    return out
  }
  const fits = (lines) => `${head}\n${lines.join('\n')}`.length <= budget
  let lines = render()
  while (!fits(lines)) {
    const counts = new Map()
    for (const method of methods) {
      const namespace = namespaceOf(method.name || '')
      if (method.name && !compacted.has(namespace) && !counted.has(namespace)) counts.set(namespace, (counts.get(namespace) || 0) + 1)
    }
    // Brace folds first, the largest first; then a namespace above COMPACT_MAX folds to its count.
    const rank = ([, n]) => (n > COMPACT_MAX ? 1 : 0)
    // A namespace of one method folds too when its one line is shorter than the method's own
    // (a long signature: suggestions.decide), never when it would grow (account.get).
    const shorter = (namespace) => {
      const own = methods.filter((m) => namespaceOf(m.name || '') === namespace)
      return compactLine(namespace, own.map((m) => m.name)).length < own[0].index.length
    }
    const [next] = [...counts.entries()].filter(([namespace, n]) => !KEEP_WHOLE.includes(namespace) && (n > 1 || shorter(namespace)))
      .sort((a, b) => rank(a) - rank(b) || b[1] - a[1] || a[0].localeCompare(b[0]))
    if (!next) {
      // Still too long: a folded namespace whose count line is shorter than its names folds to the count, the
      // largest saving first, so the namespace stays named (the core client with trash and exports, 2026-12-14).
      const own = (namespace) => methods.filter((m) => namespaceOf(m.name || '') === namespace)
      const saving = (namespace) => compactLine(namespace, own(namespace).map((m) => m.name)).length - bigLine(namespace, own(namespace).length).length
      const [fold] = [...compacted].filter((namespace) => !ALWAYS_NAMED.includes(namespace) && saving(namespace) > 0)
        .sort((a, b) => saving(b) - saving(a) || a.localeCompare(b))
      if (!fold) break
      compacted.delete(fold)
      counted.add(fold)
      lines = render()
      continue
    }
    if (next[1] > COMPACT_MAX) counted.add(next[0])
    else compacted.add(next[0])
    lines = render()
  }
  let text = head
  for (let index = 0; index < lines.length; index += 1) {
    const rest = lines.length - index - 1
    const tail = rest ? `\nand ${rest} more in describe` : ''
    const next = `${text}\n${lines[index]}`
    if ((next + tail).length > budget) {
      return `${text}\nand ${lines.length - index} more in describe`
    }
    text = next
  }
  return text
}

export { MCP_INSTRUCTIONS }

// Every tool, prompt and resource an MCP server serves, the same bytes on the hosted /mcp and
// in the local package. exec and describe are always listed; typed holds one tool per client
// method (each with the method it calls; the core ones say core: true). Which of them tools/list
// names is SLATEBOX_MCP_TYPED_TOOLS (core by default, all, off: listedTools); every one answers tools/call.
// instructions go with all, instructionsCore with core, instructionsExecOnly with off (instructionsFor).
export function renderExecTool(manifest) {
  const typed = manifest.methods.filter((method) => listedForEveryone(method) && !NOT_YET_TYPED.includes(areaOf(method.name))).map((method) => ({ ...method.tool, method: method.name, kind: method.kind, ...(method.heldTool && { held: true }) }))
  return {
    server: { ...MCP_SERVER_INFO },
    instructions: MCP_INSTRUCTIONS,
    instructionsCore: coreInstructions(typed.filter((tool) => tool.core).map((tool) => tool.name)),
    instructionsExecOnly: MCP_INSTRUCTIONS_EXEC_ONLY,
    exec: {
      name: 'exec',
      title: EXEC_TITLE,
      description: execDescription(manifest),
      inputSchema: execToolInput,
      outputSchema: execOutput,
      // Open world: a script reaches whatever the token may (it can issue a slate's invitation link, or reach an AI
      // connection the way check_ai_connection does), so it is never a closed tool.
      annotations: { title: EXEC_TITLE, readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    describe: {
      name: 'describe',
      title: DESCRIBE_TITLE,
      description: DESCRIBE_DESCRIPTION,
      inputSchema: describeInput,
      outputSchema: describeOutput,
      annotations: { title: DESCRIBE_TITLE, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    typed,
    prompts: PROMPTS,
    resources: RESOURCES,
    resourceTemplates: RESOURCE_TEMPLATES,
    // The MCP Apps views (ui:// resources) a typed tool's ui names; each served from slate-viewer.html.
    apps: APPS.map((app) => ({ ...app })),
  }
}

// What GET /api/v1/client.json serves (http.mjs): this server's exec client as data, its methods and their typed MCP
// tools, enterprise actions included where the server runs them. The published slatebox-mcp package and the slatebox
// CLI read it (packages/slatebox-mcp/src/generated.js withServedClient), so what this server serves (connect, import,
// save to, recipes, Live) is what an outside agent discovers. The files generated into the repository stay the
// open-source core: enterprise/ is source-available, so its declarations reach an agent from the server that runs
// them, not from a copy in the MIT package (scripts/advertised-surface.test.mjs holds both halves).
export function buildServedClient(registry) {
  const manifest = buildClientManifest(registry)
  return { contract: manifest.contract, methods: manifest.methods, typed: renderExecTool(manifest).typed }
}

// The manifest a surface lists from when this server has turned some actions off (registry.turnedOn: infographics.*
// while SLATEBOX_INFOGRAPHICS is off): those methods are left out of describe, the declarations and the typed tools.
// The runner's client keeps them, so a script that calls one hears the action's own refusal.
export function listedManifest(manifest, turnedOn) {
  if (typeof turnedOn !== 'function') return manifest
  const methods = manifest.methods.filter((method) => turnedOn(method.id))
  return methods.length === manifest.methods.length ? manifest : { ...manifest, methods }
}

// What tools/list, prompts/list and resources/templates/list answer, from renderExecTool's output.
// typed is the state (core, all or off; true and false say all and off), core by default.
export function listedTools(tools, { typed = DEFAULT_TYPED_TOOLS, held = false } = {}) {
  const mode = typedToolsMode(typed)
  if (!mode) throw new Error(`Typed tools are core, all or off, not ${String(typed).slice(0, 20)}`)
  const shown = mode === 'all' ? tools.typed.filter((tool) => held || !tool.held) : mode === 'core' ? tools.typed.filter((tool) => tool.core) : []
  return [tools.exec, tools.describe, ...shown.map(servedTool)]
}
// The instructions that go with a state: they name what that list shows and send the rest to exec and describe.
export function instructionsFor(tools, typed = DEFAULT_TYPED_TOOLS) {
  const mode = typedToolsMode(typed)
  if (mode === 'all') return tools.instructions
  if (mode === 'off') return tools.instructionsExecOnly
  return tools.instructionsCore ?? tools.instructions
}
export const listedPrompts = (tools) => tools.prompts.map(servedPrompt)
export const listedTemplates = (tools) => tools.resourceTemplates.map(servedTemplate)

// A method's flags, as a detailed describe answer gives them.
const methodFlags = (method) =>
  [method.readOnly ? 'read' : 'write', method.destructive && 'destructive', method.openWorld && 'openWorld', method.confirm && 'confirm'].filter(Boolean)

// The area a method is in: its name's first part (slates.applyOperations is in slates).
export const areaOf = (name) => String(name).split('.')[0]

// What the describe index tells an agent to do next.
export const DESCRIBE_NEXT =
  'describe({ area }) gives an area\'s methods with full declarations and types; describe({ q }) finds methods by words; describe({ methods }) gives named methods; learn.{assign, tally} stands for learn.assign and learn.tally; include ["instance"] adds this server\'s vocabularies. After a run that saves, give the person the slate link (the result\'s url, or forPerson.open).'

// How to draw a slate that is read at first sight, in every answer that gives a method that draws one (describe is what
// an agent reads before its first drawing). The numbers are what a 1440-wide laptop shows: 2400 units of slate whole, letters
// of 24 then 14 px high (server/common/slate-sight.mjs measures the same).
export const DRAWING_ADVICE =
  'For a slate as a whole (a note or two added to one take its sizes and colors): a person opens it whole, on a laptop, where 2400 units show at 58%. So draw it wide, about 16:9 (up to 2400 x 1350), never one tall column; only a narrow flow may run downward. Title 48 bold, at most 30 letters a line; headings 34 bold; notes 24 or more; line labels 20. Say what must be read or decided, a few words a note, at most 15 notes in a view; the rest goes in a second group far to the right or on another slate. Give each kind of note one filled color (light fill, dark words, a border of the same color), the same all over; a pale group behind notes that belong together. What is read first stands top left, 40 below the title; what waits for a yes is the largest and strongest. Leave 40 between notes and 100 between groups, and lead lines round notes, never through them. Number in reading order.'
// The same in the index, which has little room: the few numbers that matter most, and where the rest is.
export const DRAWING_BRIEF =
  'Before you draw, read this whole in describe({ methods: ["slates.create"] }). In short: wide, about 16:9 (up to 2400 x 1350); title 48, words in notes 24 or larger, at most 15 notes; one filled color for each kind.'
// Where the methods know 3D (solids.picture is among them only then): what a number as height needs, so it is one in 3D too.
export const DRAWING_HEIGHTS =
  'When a number is to be seen as height ("each file as high as the lines it changed"), draw every note\'s height on one scale and give the note that same number as solid: { thickness }, so the same slate stands up when a person presses 3D. Only notes with a fill stand up.'
const DRAWING_METHODS = new Set(['slates.create', 'slates.applyOperations', 'slates.importMermaid', 'slates.importDiagram'])

// Whether a describe input asks for the instance descriptor (include ["instance"], or area "instance"): only then does
// a surface read it (it is large: the canvas and board vocabularies and every route).
export const wantsInstance = (input) =>
  Boolean(input) && ((Array.isArray(input.include) && input.include.includes('instance')) || input.area === 'instance')

// A method as a detailed answer gives it: everything but its index line.
const detailedEntry = (method) => ({
  name: method.name,
  title: method.title,
  summary: method.summary,
  kind: method.kind,
  flags: methodFlags(method),
  scope: method.scope,
  modes: method.modes,
  dts: method.dts,
})

// What an agent seldom needs (settings, school and account work): the index names these methods without their titles, in one
// string, "learn.{answer, assign}", so nothing is missing from it and it has room (DESCRIBE_INDEX_BUDGET). Whole areas, or a part
// of one (library.review). Only where the name alone says enough: education and packages were tried, and agents picked wrong. describe({ area }), q and methods give them whole, as every other.
export const NAMES_ONLY = Object.freeze(['accounts', 'ai', 'classes', 'classroom', 'learn', 'library.review', 'ltiClasses', 'ltiPlatforms', 'personal', 'photoLinks', 'profile', 'projects.organize', 'rosters', 'teamImports', 'versions', 'walkthroughs'])
// Of those, the ones whose title says what the name does not: without it agents picked another method.
export const TITLED = Object.freeze(['learn.publicCourses.today', 'learn.report', 'library.review.feature'])
/** The part of NAMES_ONLY a method is named in without its title; undefined for a method with its title. */
export const namesOnly = (name) => TITLED.includes(name) ? undefined : NAMES_ONLY.find((part) => name.startsWith(`${part}.`))

// The index (no input): every area with its purpose and its methods' names and titles, the rules, limits and recipes.
function describeIndex(manifest) {
  const areas = new Map(), brief = {}
  for (const method of manifest.methods) {
    const area = areaOf(method.name)
    if (!areas.has(area)) areas.set(area, { area, ...(manifest.areas?.[area] && { purpose: manifest.areas[area] }), methods: {} })
    const entry = areas.get(area), part = namesOnly(method.name)
    if (part) (brief[part] ??= []).push(method.name.slice(part.length + 1))
    else entry.methods[method.name] = method.title
  }
  for (const [part, names] of Object.entries(brief)) {
    areas.get(areaOf(part)).names = `${part}.{${names.join(', ')}}`
  }
  return {
    contract: manifest.contract,
    rules: manifest.rules,
    limits: manifest.limits,
    areas: [...areas.values()],
    drawing: DRAWING_BRIEF,
    recipes: manifest.recipes,
    // "what can you make?": the kinds whose methods this server lists (infographics only where they are on)
    ...(Array.isArray(manifest.makes) && { makes: listedMakes(manifest.makes, manifest.methods.map((method) => method.name)) }),
    next: DESCRIBE_NEXT,
  }
}

// A detailed answer: the chosen methods whole, the named types they use and the error codes, within DESCRIBE_BUDGET.
// Methods past the budget are named in more (ask for them with methods); the types are cut last.
function describeDetail(manifest, chosen, extra = {}) {
  const base = { contract: manifest.contract, rules: manifest.rules, ...(chosen.some((method) => DRAWING_METHODS.has(method.name)) && { drawing: DRAWING_ADVICE, ...(manifest.methods.some((method) => method.name === 'solids.picture') && { drawingHeights: DRAWING_HEIGHTS }) }), methods: [], types: '', errors: manifest.errors, limits: manifest.limits, ...extra }
  const entries = chosen.map(detailedEntry)
  const build = (count) => {
    const out = { ...base, methods: entries.slice(0, count) }
    const shown = new Set(out.methods.map((entry) => entry.name))
    const typeNames = new Set(chosen.filter((method) => shown.has(method.name)).flatMap((method) => method.types))
    out.types = [manifest.errorDeclaration, ...[...typeNames].sort().map((name) => manifest.types[name])].join('\n\n')
    const more = entries.slice(count).map((entry) => entry.name)
    if (more.length) {
      out.more = more
      out.next = `${more.length} more did not fit: describe({ methods: [...] }) with up to 12 of the names in more.${extra.next ? ` ${extra.next}` : ''}`
    }
    const over = JSON.stringify(out).length - DESCRIBE_BUDGET
    if (over > 0) {
      out.types = out.types.slice(0, Math.max(0, out.types.length - over - 200))
      out.truncated = true
    }
    return out
  }
  // As many methods as fit whole (at least one), then their types as far as they fit.
  let count = entries.length
  let out = build(count)
  while (count > 1 && JSON.stringify({ ...out, types: '' }).length > DESCRIBE_BUDGET) out = build(--count)
  return out
}

// Nothing found is said, with what to do next: an empty list alone reads as "Slatebox can't".
const FOUND_NOTHING = 'No method has those words. Try other words, or describe({}) for every area and its methods.'
const foundOr = (chosen, next = null) => (next || !chosen.length ? { next: next ?? FOUND_NOTHING } : {})

/**
 * describe, the same on every surface (the local package carries a copy, test/describe-parity.test.js).
 *   {}                  the index: areas, their method names and titles, rules, limits, recipes (DESCRIBE_INDEX_BUDGET)
 *   { area, q? }        an area's methods whole (with q, those of them the words find); area "instance" adds the instance
 *   { q } or { query }  the methods the words find (at most 12, best first: describe-find.mjs), whole
 *   { methods }         the named methods, whole
 *   include ["instance"] adds the instance descriptor (the caller reads it only when wantsInstance says so)
 * A detailed answer stays within DESCRIBE_BUDGET: see describeDetail.
 */
export function describeClient(manifest, input = {}, { instance } = {}) {
  const { methods: names, area } = input || {}
  const q = typeof input?.q === 'string' && input.q.trim() ? input.q : input?.query
  const asked = typeof q === 'string' && q.trim().length > 0
  const withInstance = wantsInstance(input) && instance ? { instance } : {}
  let out
  if (Array.isArray(names) && names.length) {
    const wanted = new Set(names)
    out = describeDetail(manifest, manifest.methods.filter((method) => wanted.has(method.name)), withInstance)
  } else if (typeof area === 'string' && area.trim()) {
    const prefix = area.trim()
    const inArea = manifest.methods.filter((method) => method.name === prefix || method.name.startsWith(prefix + '.'))
    const chosen = asked ? findMethods(inArea, q) : inArea
    const known = inArea.length ? foundOr(chosen) : { next: `There is no area ${prefix.slice(0, 40)}. Areas: ${Object.keys(manifest.areas ?? {}).join(', ')}.` }
    out = describeDetail(manifest, chosen, { ...known, ...withInstance })
  } else if (asked) {
    const chosen = findMethods(manifest.methods, q).slice(0, 12)
    out = describeDetail(manifest, chosen, { ...foundOr(chosen, nextFor(q)), ...withInstance })
  } else {
    out = { ...describeIndex(manifest), ...withInstance }
  }
  return out
}

// ---------------------------------------------------------------------------------------
// The guest prelude. One line, so the caller's code starts on line 2. It needs one host
// global, __slatebox.call(name, input), that resolves to {ok:true, value} or
// {ok:false, error:{code,status,message,details?,retryAfter?}}. The script's value comes back
// as {ok:true, json, logs} or {ok:false, error:{code,message,line?,column?,status?,details?}, logs}:
// the prelude keeps console lines and turns the return value into JSON text itself, so logs
// survive a failed script and a value that is not JSON is named as such.

export const TRAILER = '\n});'

export function renderPrelude(manifest, { logBytes = EXEC_LIMITS.logBytes } = {}) {
  const names = JSON.stringify(manifest.methods.map((method) => method.name))
  return [
    'const __sbx=(()=>{const C=__slatebox;',
    'class SlateboxError extends Error{constructor(e){super(String(e&&e.message||"Slatebox refused the call."));this.name="SlateboxError";this.code=String(e&&e.code||"error");this.status=Number(e&&e.status)||0;if(e&&e.details!==undefined)this.details=e.details;if(e&&e.retryAfter!==undefined)this.retryAfter=e.retryAfter;}}',
    'const plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);',
    'const method=name=>async function(input,...rest){if(rest.length)throw new SlateboxError({code:"invalid_request",status:400,message:name+" takes one object argument."});if(input===undefined)input={};if(!plain(input))throw new SlateboxError({code:"invalid_request",status:400,message:name+" takes one plain object as its argument."});const r=await C.call(name,input);if(r&&r.ok)return r.value;throw new SlateboxError(r&&r.error);};',
    `const tree={};for(const n of ${names}){const p=n.split(".");let t=tree;for(let i=0;i<p.length-1;i++)t=t[p[i]]||(t[p[i]]={});t[p[p.length-1]]=method(n);}`,
    'const freeze=o=>{for(const k of Object.keys(o))if(typeof o[k]==="object")freeze(o[k]);return Object.freeze(o);};',
    `const logs=[];let size=0,cut=false;const fmt=a=>{if(typeof a==="string")return a;try{const j=JSON.stringify(a);return j===undefined?String(a):j;}catch{return String(a);}};`,
    `const log=(...a)=>{if(cut)return;const line=a.map(fmt).join(" ");size+=line.length+1;if(size>${logBytes}){cut=true;logs.push("[logs cut at ${Math.round(logBytes / 1024)} KiB]");return;}logs.push(line);};`,
    // Stacks seen inside a runtime may count lines from a wrapper; line 1 tells us the offset.
    'const base=(()=>{const m=/run\\.js:(\\d+):/.exec(String(new Error().stack||""));return m?Number(m[1]):1;})();',
    'const loc=e=>{const re=/run\\.js:(\\d+):(\\d+)/g;const s=String(e&&e.stack||"");let m;while((m=re.exec(s))){if(Number(m[1])>base)return{line:Number(m[1])-base,column:Number(m[2])};}return{};};',
    'const run=async f=>{try{const v=await f();if(v===undefined)return{ok:true,json:null,logs};let j;try{j=JSON.stringify(v);}catch(e){return{ok:false,error:{code:"result_not_json",message:"Return a JSON value. "+String(e&&e.message||"")},logs};}if(j===undefined)return{ok:false,error:{code:"result_not_json",message:"Return a JSON value, not a function or a symbol."},logs};return{ok:true,json:j,logs};}catch(e){if(e&&e.name==="InternalError")throw e;const out={code:e instanceof SlateboxError?e.code:"script_error",message:String(e&&e.message||e),...loc(e)};if(e instanceof SlateboxError){out.status=e.status;if(e.details!==undefined)out.details=e.details;}return{ok:false,error:out,logs};}};',
    'return{slatebox:freeze(tree),SlateboxError,console:Object.freeze({log,info:log,warn:log,error:log,debug:log}),run};})();',
    'const slatebox=__sbx.slatebox,SlateboxError=__sbx.SlateboxError,console=__sbx.console;return await __sbx.run(async()=>{',
  ].join('')
}

export const wrapScript = (prelude, code) => prelude + '\n' + code + TRAILER

export function renderGuestClient(manifest) {
  const prelude = renderPrelude(manifest)
  return [
    `// ${GENERATED_BY}`,
    '// The exec guest prelude (one line, so the caller\'s code starts on line 2) and its trailer.',
    '// Source run = PRELUDE + "\\n" + code + TRAILER, as an async function body named run.js.',
    '// It needs a global __slatebox.call(name, input) resolving to {ok:true,value} or {ok:false,error}.',
    `export const PRELUDE = ${JSON.stringify(prelude)}`,
    `export const TRAILER = ${JSON.stringify(TRAILER)}`,
    'export const wrap = (code) => PRELUDE + "\\n" + code + TRAILER',
    'export default PRELUDE',
    '',
  ].join('\n')
}

export function renderClientFiles(registry) {
  const manifest = buildClientManifest(registry)
  return {
    'slatebox.d.ts': renderDeclarations(manifest),
    'client.json': JSON.stringify(manifest, null, 2) + '\n',
    'exec-tool.json': JSON.stringify(renderExecTool(manifest), null, 2) + '\n',
    'guest-client.js': renderGuestClient(manifest),
  }
}
