// The action registry: the one place an action is declared. From a definition the app mounts
// the Meteor method the UI calls (ddp.mjs) and the /api/v1 route (http.mjs), and generates the
// OpenAPI document (openapi.mjs) and the tool and CLI contract (contract.mjs).
//
// The registry, not the action, owns: who may call (principals and scopes), the rate limit,
// input validation, the write mode, the idempotency record and comparison, and the error shape.
import { createHash } from 'node:crypto'
import { ActionError, problem, toActionError } from './errors.mjs'
import { validate } from './schema.mjs'
import { principalFromVisitor, tokenLike } from './principal.mjs'
import { slateForToken } from './slate-access.mjs'
import { audit as auditRecorder, auditContext, withAuditContext } from '../audit/recorder.mjs'
import { aboutOf, workOn, workOnNothing } from '../teams/working-on.mjs'
import { noTeamYet, waitsForTeam } from '../teams/named-team.mjs'
import { NO_TEAM_ACTIONS, namedFields } from '../teams/own-team.mjs'
import { SAME_ANSWER_MS, asCall } from './same-time.mjs'
import { slateTarget, specProblem } from '../audit/action-specs.mjs'
import { APPS } from '../mcp/slate-view.mjs'
import { agentPolicyRefusal, isOutsideClient, policyProblem } from '../agent-policy/hooks.mjs'

/** A save core that asks `fence(current)` of the slate as each save finds it, however often it is built again. */
export const fencedCore = (core, fence) => ({ ...core, save: (request) => core.save({ ...request, build: (current) => { fence(current); return request.build(current) } }) })

// A script's run keeps its calls and their inputs beside its answer (exec/service.mjs: context, not enumerable, so it is never
// sent or stored). The copy an answer is made with keeps it too: what looks at the slate a run drew reads it (mcp/slate-sight.mjs).
const withOwnRecord = (copy, body) => {
  const own = Object.getOwnPropertyDescriptor(body, 'context')
  return own && !own.enumerable ? Object.defineProperty(copy, 'context', own) : copy
}

/** What a call with no token and nobody signed in is told: a program's words. A page says its own (ddp.mjs). */
export const NO_CALLER = 'A valid Slatebox API token or sign-in is required.'

// The slate an action loaded by something else than its id (a room's code): its rules hold as if it had been named.
const aboutResource = (resource) => aboutOf({ shareId: resource?.shareId ?? resource?.slate?.shareId, slateId: resource?.slateId })
// Every slate and project a call names: moving a slate into a project is a change in both.
const namedPlaces = (input) => [...['shareId', 'slateId', 'projectId'].map((key) => aboutOf({ [key]: input[key] })), aboutOf({ shareId: input.targetShareId })].filter(Boolean)
// value with the ids of pairs ([one, other]) put back wherever they stand in its words
const withIds = (value, pairs) => {
  if (typeof value === 'string') return pairs.reduce((text, [one, other]) => text.replaceAll(one, other), value)
  if (Array.isArray(value)) return value.map((item) => withIds(item, pairs))
  const plain = value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))
  return plain ? Object.fromEntries(Object.entries(value).map(([key, item]) => [withIds(key, pairs), withIds(item, pairs)])) : value
}
const samePlace = (a, b) => Object.entries(a).every(([key, value]) => b?.[key] === value)

export const CONTRACT_VERSION = '1.0'
export const PRINCIPAL_KINDS = ['person', 'guest', 'agent', 'visitor']
// A Join by phone seat (principalFromSeat) is never one of an action's principals: no action may declare it, and
// every action refuses it. Only the rooms HTTP handlers accept a seat.
export const SEAT_REFUSAL = 'A Join by phone seat can only answer in its own room.'
export const WRITE_MODES = ['save', 'preview', 'propose']
const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
const IDEMPOTENCY = ['none', 'optional', 'required']
const KEY_PATTERN = /^[!-~]{1,128}$/

const fail = (id, message) => {
  throw new Error(`Action ${id || '(unnamed)'}: ${message}`)
}

export function pathParams(path) {
  return [...path.matchAll(/\{([A-Za-z][A-Za-z0-9]*)\}/g)].map((match) => match[1])
}

// Checks a definition once, at start, so a mistake fails the boot and not a caller.
export function defineAction(definition) {
  const {
    id,
    title,
    description,
    toolset,
    kind,
    scope = null,
    // Scopes the handler may check as well, for some inputs (ai:admin for a team's AI). Declared
    // so the scopes a connection may need are known from the actions alone.
    alsoScopes = [],
    principals = ['person'],
    mounts = { ddp: true },
    input,
    output,
    handler,
  } = definition
  if (typeof id !== 'string' || !/^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/.test(id))
    fail(id, 'needs an id of the form area.verb')
  if (typeof title !== 'string' || !title) fail(id, 'needs a title')
  if (typeof description !== 'string' || !description) fail(id, 'needs a description')
  if (typeof toolset !== 'string' || !toolset) fail(id, 'needs a toolset')
  if (!['read', 'write'].includes(kind)) fail(id, 'kind must be read or write')
  if (typeof handler !== 'function') fail(id, 'needs a handler')
  if (!principals.length || principals.some((p) => !PRINCIPAL_KINDS.includes(p)))
    fail(id, 'principals must be person, guest, agent or visitor')
  if (input?.type !== 'object' || typeof input.properties !== 'object')
    fail(id, 'input must be an object schema with properties')
  if (input.additionalProperties !== false)
    fail(id, 'input must refuse fields it does not declare')
  if (!output || typeof output !== 'object') fail(id, 'needs an output schema')
  if (Object.hasOwn(input.properties, 'mode')) fail(id, 'mode belongs to the registry, not to the input')
  // pageInput: the input as the app's own page sends it (ddp.mjs, inPage), with a field only the page uses. Nothing that
  // is served, listed or generated reads it, and everyone else (a token, exec, MCP) is held to input: there the field is
  // one the action does not declare.
  const { pageInput = null } = definition
  if (pageInput && (!mounts.ddp || pageInput.type !== 'object' || pageInput.additionalProperties !== false || JSON.stringify([Object.keys(pageInput.properties ?? {}), pageInput.required]) !== JSON.stringify([Object.keys(input.properties), input.required])))
    fail(id, 'pageInput is the input of a Meteor method, with the same fields at the top, and refuses fields it does not declare')
  if (input.oneOf && (mounts.http ? pathParams(mounts.http.path).length : 0))
    fail(id, 'an input with several forms carries body fields only')

  if (!Array.isArray(alsoScopes) || alsoScopes.some((item) => typeof item !== 'string' || !item))
    fail(id, 'alsoScopes is a list of scope names')

  const destructive = Boolean(definition.destructive)
  const openWorld = Boolean(definition.openWorld)
  // readOnly on a write: it changes nothing (it is a POST only because its input carries a key
  // or it reaches an outside address). It is shown as read-only and is never destructive.
  if (definition.readOnly !== undefined && typeof definition.readOnly !== 'boolean') fail(id, 'readOnly is true or false')
  if (kind === 'write' && definition.readOnly && (definition.destructive || definition.confirm))
    fail(id, 'a write that changes nothing is neither destructive nor confirmed')
  // changesNoSlate on a write: it changes no slate (so the exec gate lets it run in an in-app
  // conversation and does not hold it as widening access) but is not read-only, because it
  // spends or creates something (drawing shapes spends AI and fills the shape library).
  if (definition.changesNoSlate !== undefined && typeof definition.changesNoSlate !== 'boolean')
    fail(id, 'changesNoSlate is true or false')
  if (definition.changesNoSlate && (kind !== 'write' || definition.destructive || definition.confirm))
    fail(id, 'changesNoSlate is for a write that is neither destructive nor confirmed')
  // precheck(principal, input): a refusal the handler would make that depends only on who calls
  // and what they ask (a permission), run before a change is held, so it is refused at once.
  if (definition.precheck != null && typeof definition.precheck !== 'function') fail(id, 'precheck is a function')
  // personOnly: the words an agent is refused with (403 person_required), for something only a person does in
  // Slatebox. Checked for who calls alone (admit), before permissions, input or a hold, so no token, permission or
  // confirmation reaches it, on any surface. The action stays an agent's to see: what is served does not change.
  if (definition.personOnly != null && (typeof definition.personOnly !== 'string' || !definition.personOnly || !principals.includes('person')))
    fail(id, 'personOnly is the refusal an agent reads, on an action a person may call')
  // removes(input): for a destructive action whose calls do not all remove something, which do.
  // The exec gate names "removes" as the reason to hold only for those (destructive stays the hint).
  if (definition.removes != null && (typeof definition.removes !== 'function' || !definition.destructive))
    fail(id, 'removes is a function, on a destructive action')
  // peek(principal, input, ctx): what a write would do to the slate (or the library item) as it stands, read without
  // saving ({ edit, removes, say? }). The exec gate holds the call only when it removes something (or widens access,
  // where say is what the person agrees to, in words; or a link of theirs that stops, say naming it), and the person's agreement names that edit (registry.peek).
  if (definition.peek != null && (typeof definition.peek !== 'function' || kind !== 'write'))
    fail(id, 'peek is a function, on a write')
  const confirm = Boolean(definition.confirm)
  const idempotent = kind === 'read' ? true : Boolean(definition.idempotent)
  const modes = kind === 'read' ? [] : definition.modes || ['save']
  const idempotency = kind === 'read' ? 'none' : definition.idempotency || 'none'
  const replay = idempotency === 'none' ? null : definition.replay || 'stored'
  if (kind === 'read' && (definition.destructive || definition.modes || definition.idempotency))
    fail(id, 'a read takes no write mode, idempotency key or destructive flag')
  if (kind === 'write' && (!modes.includes('save') || modes.some((mode) => !WRITE_MODES.includes(mode))))
    fail(id, 'a write must save and may also preview or propose')
  if (!IDEMPOTENCY.includes(idempotency)) fail(id, 'idempotency must be none, optional or required')
  if (replay && !['stored', 'rerun'].includes(replay)) fail(id, 'replay must be stored or rerun')

  const http = mounts.http || null
  if (http) {
    if (!HTTP_METHODS.includes(http.method)) fail(id, 'http method is not supported')
    if (typeof http.path !== 'string' || !http.path.startsWith('/'))
      fail(id, 'http path must start with /')
    if (!principals.includes('agent')) fail(id, 'an HTTP route is called by a token (agent)')
    for (const param of pathParams(http.path)) {
      if (!Object.hasOwn(input.properties, param) || !(input.required || []).includes(param))
        fail(id, `path parameter ${param} must be a required input`)
    }
    if (kind === 'read' && http.method !== 'GET') fail(id, 'a read is a GET')
    if (kind === 'write' && http.method === 'GET') fail(id, 'a write is never a GET')
    if (http.ignoreUnknownQuery !== undefined && (http.ignoreUnknownQuery !== true || http.method !== 'GET'))
      fail(id, 'ignoreUnknownQuery is true on a GET or left out')
  }
  // A visitor has no account and no token: it may only read what a token may also read, and
  // the read has an HTTP route.
  if (principals.includes('visitor') && (kind !== 'read' || !mounts.http || !principals.includes('agent')))
    fail(id, 'a visitor only reads what a token may also read, and the read has an HTTP route')
  // publicCache: a visitor's answer may be cached by browsers and shared caches (and read from any
  // origin), for maxAge seconds at a shared cache. Only a read a visitor may make: anything with a
  // caller's own rights in it stays no-store.
  if (definition.publicCache != null) {
    const maxAge = definition.publicCache?.maxAge
    if (kind !== 'read' || !principals.includes('visitor')) fail(id, 'publicCache is for a read a visitor may make')
    // browserMaxAge (optional): how long a browser keeps it, at most maxAge (60 seconds when left out)
    const browserMaxAge = definition.publicCache?.browserMaxAge
    const extra = Object.keys(definition.publicCache).filter((key) => key !== 'maxAge' && key !== 'browserMaxAge')
    if (!Number.isInteger(maxAge) || maxAge < 1 || maxAge > 86400 || extra.length ||
      (browserMaxAge !== undefined && (!Number.isInteger(browserMaxAge) || browserMaxAge < 1 || browserMaxAge > maxAge)))
      fail(id, 'publicCache is { maxAge, browserMaxAge? } in whole seconds, 1 to 86400 (browserMaxAge at most maxAge)')
  }
  if (mounts.ddp && !principals.some((p) => p !== 'agent' && p !== 'visitor'))
    fail(id, 'a Meteor method is called by a signed-in session')
  if (!http && definition.tool)
    fail(id, 'tools and commands call the HTTP route, so the action needs one')
  // audit: what the activity log keeps of a write (server/audit/action-specs.mjs explains the
  // forms). A write may declare it here or in that file's ACTION_AUDIT; a read keeps nothing.
  if (definition.audit !== undefined && definition.audit !== null) {
    if (kind !== 'write') fail(id, 'a read keeps no activity log entry')
    const wrong = specProblem(definition.audit)
    if (wrong) fail(id, `audit ${wrong}`)
  }
  if (definition.tool) {
    const { name, title: toolTitle, description: toolDescription, ui, annotations, core, ...rest } = definition.tool
    if (typeof name !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/.test(name))
      fail(id, 'tool.name is snake_case, at most 64 characters')
    if (toolTitle !== undefined && (typeof toolTitle !== 'string' || !toolTitle)) fail(id, 'tool.title is text')
    if (toolDescription !== undefined && (typeof toolDescription !== 'string' || !toolDescription))
      fail(id, 'tool.description is text')
    // ui: the MCP Apps view a host draws the result in (server/mcp/slate-view.mjs APPS), for a read.
    if (ui !== undefined && (!APPS.some((app) => app.uri === ui) || kind !== 'read'))
      fail(id, 'tool.ui is the uri of one of the apps (APPS), on a read')
    // annotations: the MCP hints a host shows, apart from the exec gate (which reads destructive,
    // readOnly and confirm, and is never changed by these). They may only say more caution than the
    // action's own flags give: readOnlyHint false, destructiveHint true, idempotentHint false,
    // openWorldHint true. An overwrite a host should ask about first is destructiveHint true even
    // when undo can take it back; a write that saves nothing here but reaches an outside address
    // is not readOnlyHint.
    if (annotations !== undefined) {
      const allowed = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
      if (!annotations || typeof annotations !== 'object' || Array.isArray(annotations)) fail(id, 'tool.annotations is an object of hints')
      for (const [hint, value] of Object.entries(annotations)) {
        if (!Object.hasOwn(allowed, hint)) fail(id, `tool.annotations takes ${Object.keys(allowed).join(', ')}, not ${hint}`)
        if (value !== allowed[hint]) fail(id, `tool.annotations.${hint} may only be ${allowed[hint]}: a hint says more caution than the action, never less`)
      }
      if (kind === 'read' && annotations.destructiveHint) fail(id, 'a read is never destructiveHint')
    }
    // core: listed on /mcp by default (the core state of SLATEBOX_MCP_TYPED_TOOLS, agent-surface.mjs); about ten tools
    // say so. A tool that is not core still answers tools/call and is listed with ?tools=all.
    if (core !== undefined && core !== true) fail(id, 'tool.core is true, or left out')
    if (core && toolset === 'admin') fail(id, 'an admin tool is never listed, so never core')
    // A tool with a view (ui) is core: a host that draws results in the conversation (MCP Apps) finds it in the default list.
    if (ui !== undefined && core !== true) fail(id, 'a tool with a view (ui) is core: true')
    if (Object.keys(rest).length) fail(id, `tool takes name, title, description, ui, annotations and core, not ${Object.keys(rest).join(', ')}`)
  }

  // unblock: a call can take long (something is made elsewhere), so the person's other Meteor calls on the same connection
  // do not wait for it (ddp.mjs).
  if (definition.unblock !== undefined && typeof definition.unblock !== 'boolean') fail(id, 'unblock is true or false')
  // heldTool: exec, describe, REST and the clients have the method; its typed tool answers by name and is not listed yet.
  if (definition.heldTool !== undefined && typeof definition.heldTool !== 'boolean') fail(id, 'heldTool is true or false')
  // words: what people call this when they ask for it ("poster", "download as a PDF"), for describe({ q }) alone.
  if (definition.words != null && (typeof definition.words !== 'string' || !definition.words.trim() || definition.words.length > 400))
    fail(id, 'words is text of at most 400 characters')

  // Inputs the method has everywhere (exec, describe, REST, the clients) and its listed tool does not show yet, for the
  // same wait as heldTool. The tool still takes them.
  const heldInputs = definition.heldInputs ?? []
  if (!Array.isArray(heldInputs) || heldInputs.some((name) => !Object.hasOwn(definition.input?.properties ?? {}, name) || definition.input.required?.includes(name))) fail(id, 'heldInputs names optional inputs of its own')

  return Object.freeze({
    id,
    title,
    description,
    toolset,
    heldTool: definition.heldTool === true,
    heldInputs: Object.freeze([...heldInputs]),
    words: definition.words || null,
    unblock: definition.unblock === true,
    kind,
    readOnly: kind === 'read' || Boolean(definition.readOnly),
    changesNoSlate: kind === 'read' || Boolean(definition.readOnly) || Boolean(definition.changesNoSlate),
    destructive,
    idempotent,
    openWorld,
    confirm,
    scope,
    alsoScopes: [...alsoScopes],
    principals: [...principals],
    mounts: { ddp: Boolean(mounts.ddp), http },
    modes,
    idempotency,
    replay,
    input,
    pageInput,
    output,
    load: definition.load || null,
    precheck: definition.precheck || null,
    personOnly: definition.personOnly || null,
    removes: definition.removes || null,
    peek: definition.peek || null,
    handler,
    failure: definition.failure || null,
    // what the answer kept for a repeat of the same request leaves out (a link that opens something is shown once)
    keptAnswer: definition.keptAnswer || null,
    // fields this action refuses by name, with the words to say (a field set in the app only, never through it)
    refusedFields: definition.refusedFields ? Object.freeze({ ...definition.refusedFields }) : null,
    successStatus: definition.successStatus || (kind === 'write' ? 201 : 200),
    bodyLimit: definition.bodyLimit || '100kb',
    tool: definition.tool || null,
    publicCache: definition.publicCache ? { maxAge: definition.publicCache.maxAge, ...(definition.publicCache.browserMaxAge && { browserMaxAge: definition.publicCache.browserMaxAge }) } : null,
    audit: definition.audit || null,
  })
}

const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => value[key] !== undefined)
        .sort()
        .map((key) => [key, canonical(value[key])])
    )
  return value
}

// The request a key stands for. A top-level expectedRevision is when the edit may land, not
// the edit: a retry, or a script run again to confirm, reads the slate again and may send a
// later revision for the same edit, which replays it rather than conflicting.
export function requestFingerprint(actionId, input) {
  let request = input
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    const { expectedRevision: _when, ...rest } = input
    request = rest
  }
  return createHash('sha256')
    .update(JSON.stringify([actionId, canonical(request)]))
    .digest('hex')
}

// A refused permission, in the words that fit the caller: a connected app (OAuth) signs the
// person in again for it; a personal token cannot gain a scope, so a new one is made. An outside
// app's connection (principal.updateAccess) missing a slate permission gets one sentence the agent
// can pass on, with the link where the person allows it (Profile → Developer, then the consent page).
// The same text on /mcp and /mcp/apps: both show the registry's message.
export const SCOPE_DOING = Object.freeze({ 'slates:read': 'reading slates', 'slates:write': 'editing slates', 'slates:share': 'sharing', 'slates:delete': 'deleting' })
export const lacksScopeText = (principal, scope, why = '') => {
  if (!principal?.oauth) return `This token lacks the ${scope} permission${why}. Create a token that has it.`
  const doing = principal.updateAccess && Object.hasOwn(SCOPE_DOING, scope) ? SCOPE_DOING[scope] : null
  if (doing) return `This connection lacks the ${scope} permission${why}. Ask the person to reconnect Slatebox to allow ${doing}: ${principal.updateAccess}&allow=${scope}`
  return `This connection lacks the ${scope} permission${why}. Reconnect the app and allow ${scope} when Slatebox asks.`
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Whether a principal holds a scope. A read-only scope (name:read, such as ai:admin:read) is also
// held by whoever holds the scope it narrows (ai:admin): who may change something may read it.
// A narrower scope (NARROWER_SCOPES) is held by whoever holds the wider one it is part of: who may
// edit a slate may add a photo to it. Never the other way round.
export const NARROWER_SCOPES = Object.freeze({ 'slates:add-photo': 'slates:write' })
export const holdsScope = (principal, scope) =>
  Boolean(
    principal?.scopes?.includes(scope) ||
    (/^[a-z]+:[a-z]+:read$/.test(scope) && principal?.scopes?.includes(scope.slice(0, -5))) ||
    (Object.hasOwn(NARROWER_SCOPES, scope) && principal?.scopes?.includes(NARROWER_SCOPES[scope]))
  )

export function createRegistry({
  actions,
  components = {},
  scopes,
  deps = {},
  limiter = null,
  idempotency = null,
  now = Date.now,
  waitForPending = { intervalMs: 50, timeoutMs: 10000 },
  // A failure of this server is answered without its detail; the detail goes to the server's log
  // (a bare "could not be completed" with nothing logged once hid a broken disconnect for hours).
  logFailure = (id, error) => console.error(`[actions] ${id} failed:`, error?.stack || error),
  // The activity log (server/audit): what each write keeps (ACTION_AUDIT, or the action's own
  // audit), and the recorder its entries go to.
  auditSpecs = {},
  audit = auditRecorder,
  // A feature this server has not turned on (createAppRegistry: infographics.* while SLATEBOX_INFOGRAPHICS is off):
  // the action's refusal, or null. Asked on every call, so a flag read at start and one read later agree, with the call
  // ({ principal, input }), for an action only some of whose calls wait; without one it answers what a surface may list.
  gate = () => null,
  // the step a refusal goes out on (same-time.mjs)
  sameMs = SAME_ANSWER_MS,
}) {
  const byId = new Map()
  const routes = new Set()
  // Every action is checked before any is added, so a refused list adds nothing.
  function accept(list) {
    const ids = new Set()
    const added = new Set()
    for (const action of list) {
      if (byId.has(action.id) || ids.has(action.id)) throw new Error(`Action ${action.id} is declared twice`)
      const unknown = [action.scope, ...(action.alsoScopes || [])].find((item) => item !== null && !scopes.includes(item))
      if (unknown) throw new Error(`Action ${action.id}: unknown scope ${unknown}`)
      if (action.mounts.http) {
        const route = `${action.mounts.http.method} ${action.mounts.http.path.replace(/\{[^}]+\}/g, '{}')}`
        if (routes.has(route) || added.has(route)) throw new Error(`Action ${action.id}: ${route} is mounted twice`)
        added.add(route)
      }
      ids.add(action.id)
    }
    for (const route of added) routes.add(route)
    for (const action of list) byId.set(action.id, action)
  }
  accept(actions)
  // A gated action (turned off on this server) is refused once the caller is admitted, before its input or slate is
  // read: who may call is answered first, so a token that may not call it hears that, as for any other action.
  function refuseGated(action, principal, input) {
    const off = gate(action, { principal, input: input && typeof input === 'object' ? input : {} })
    if (off) throw problem(off.status || 501, off.code || 'not_available', off.message)
  }
  // Whether an action is turned on here (the gated ones are left out of what a surface lists).
  const turnedOn = (action) => !gate(action)

  function admit(action, caller) {
    // No session and no token: a read open to visitors runs as one (over HTTP, http.mjs has
    // already made one that carries the address it is counted by).
    const principal = caller || (action.principals.includes('visitor') ? principalFromVisitor(null) : null)
    if (!principal) throw problem(401, 'unauthorized', NO_CALLER)
    if (principal.kind === 'seat') throw problem(403, 'seat_not_allowed', SEAT_REFUSAL)
    if (!action.principals.includes(principal.kind)) {
      if (principal.kind === 'guest')
        throw problem(403, 'registration_required', 'Create an account to do this.')
      if (principal.kind === 'agent')
        throw problem(403, 'session_required', 'Sign in to Slatebox to do this. A token cannot.')
      throw problem(403, 'forbidden', 'This is not available to your account.')
    }
    // A sign-in made for one purpose (a move's device sign-in, the viewer app) reaches that purpose's actions only.
    if (principal.onlyActions && !principal.onlyActions.includes(action.id))
      throw problem(403, 'token_not_for_this', principal.onlyRefusal || 'This sign-in was made only to move a team. Use an access token from Profile → Developer for anything else.')
    // Before permissions: a token that lacks one must not be sent to ask for it, only to be refused again.
    if (action.personOnly && principal.kind === 'agent') throw problem(403, 'person_required', action.personOnly)
    // A visitor carries no scopes: what it may read is decided per resource (a public slate).
    if (action.scope && principal.kind !== 'visitor' && !holdsScope(principal, action.scope))
      throw problem(
        403,
        'insufficient_scope',
        lacksScopeText(principal, action.scope),
        { details: { requiredScope: action.scope } }
      )
    return principal
  }

  function readMode(action, raw) {
    const given = Object.hasOwn(raw, 'mode') ? raw.mode : undefined
    if (action.kind === 'read') {
      if (given !== undefined) throw problem(400, 'invalid_request', 'A read takes no mode.')
      return null
    }
    const mode = given === undefined ? 'save' : given
    if (!WRITE_MODES.includes(mode))
      throw problem(400, 'invalid_request', 'mode must be one of "save", "preview", "propose".')
    if (!action.modes.includes(mode))
      throw problem(
        400,
        'mode_unavailable',
        `This action cannot ${mode} here. It accepts mode ${action.modes.map((m) => `"${m}"`).join(' or ')}.`,
        { details: { modes: action.modes } }
      )
    return mode
  }

  function readKey(action, mode, key) {
    if (key === undefined || key === null || key === '') {
      if (action.idempotency === 'required' && mode === 'save')
        throw problem(
          400,
          'invalid_request',
          'Supply an Idempotency-Key of 1–128 printable characters without spaces.'
        )
      return null
    }
    if (action.idempotency === 'none')
      throw problem(400, 'invalid_request', 'This request takes no Idempotency-Key.')
    if (typeof key !== 'string' || !KEY_PATTERN.test(key))
      throw problem(
        400,
        'invalid_request',
        'Supply an Idempotency-Key of 1–128 printable characters without spaces.'
      )
    return mode === 'save' ? key : null
  }

  async function settle(record, subject, key) {
    // Wall-clock time: the injected clock stands still in tests and must not stall this wait.
    const deadline = Date.now() + waitForPending.timeoutMs
    let current = record
    while (current?.state === 'pending' && Date.now() < deadline) {
      await sleep(waitForPending.intervalMs)
      current = await idempotency.get(subject, key)
    }
    return current
  }

  const specOf = (action) => action.audit || auditSpecs[action.id] || null
  const quietly = (fn, ...args) => {
    try {
      return typeof fn === 'function' ? fn(...args) : undefined
    } catch {
      return undefined
    }
  }
  // After a save: the spec's entry, and agent.write for a token's save that left no entry of its own.
  async function recordWrite(action, principal, input, body, context) {
    const spec = specOf(action)
    if (spec?.when && quietly(spec.when, input, body) === false) return
    if (spec?.action) {
      const target = quietly(spec.target, input, body) || null
      const details = quietly(spec.details, input, body)
      const orgId = quietly(spec.orgId, input, body)
      const scope = quietly(spec.scope, input, body)
      await audit.record({
        ...(typeof scope === 'string' && scope && { scope }),
        action: spec.action,
        ...(target && { target }),
        ...(target?.type === 'slate' && target.id && { slateId: target.id }),
        ...(details && { details }),
        ...(typeof orgId === 'string' && orgId && { orgId }),
      }, { coalesce: Boolean(spec.coalesce) })
    }
    if (principal.kind === 'agent' && spec?.agentWrite !== false && !context.recorded.length) {
      const target = slateTarget(input, body)
      await audit.record({ action: 'agent.write', ...(target && { target, slateId: target.id }), details: { actionId: action.id } })
    }
  }

  // Every call runs in an activity log context: who calls, and what its writes recorded (audit.record).
  function run(caller, id, rawInput = {}, options = {}) {
    // what it asks of the agent is paid for by the team of the slate or project it names (metering/paying-team.mjs)
    const { shareId, slateId, projectId } = rawInput && typeof rawInput === 'object' ? rawInput : {}
    return inCall(caller, id, (context, call) => workOn({ shareId, slateId, projectId }, () => runAction(context, call, caller, id, rawInput, options)))
  }

  // Around everything asked for a caller outside run (the exec gate, a large body, an answer's picture): the same context, so
  // whoever goes by the team of the call (teams/own-team.mjs) finds it there too.
  const inContext = (caller, id, fn) => withAuditContext({ principal: caller || null, actionId: id, recorded: [], pending: [], stands: null }, fn)
  // The same, as a call with a clock of its own (same-time.mjs).
  const inCall = (caller, id, fn) => asCall((call) => inContext(caller, id, (context) => fn(context, call)), sameMs)

  // The caller as it stands now (teams/own-team.mjs standing), read again for each call: a script keeps one for its whole run.
  async function standing(caller) {
    const who = caller && deps.ownTeam ? await deps.ownTeam.standing(caller) : { principal: caller, account: null }
    const context = auditContext()
    if (context) context.principal = who.principal
    return who
  }

  // What the call names (teams/own-team.mjs named). → { principal, input } to go on with; as(fn) runs the action's own part;
  // back(value): an answer or a refusal with the ids the caller sent.
  async function ownThings({ principal, account }, action, input, call) {
    call.named = namedFields(action, input)
    const { visits, instead, own } = deps.ownTeam ? await deps.ownTeam.named(principal, action, input, account) : { visits: false, instead: {}, own: [] }
    call.named = call.named.filter((field) => !own.includes(field))
    const who = visits ? principalFromVisitor(null) : principal, ids = Object.entries(instead).map(([field, id]) => [id, input[field]])
    if (!ids.length) return { principal: who, input, as: (fn) => fn(), back: (value) => value }
    const asked = { ...input, ...instead }
    return { principal: who, input: asked, as: (fn) => workOn(asked, fn), back: (value) => withIds(value, ids) }
  }
  const refusedIn = (call, ctx) => { if (call.named?.some((field) => field !== 'shareId' || !ctx?.access)) call.waits = true }
  const inItsWords = (error, back) => {
    if (!(error instanceof Error)) return error
    error.message = back(error.message)
    if (error.details !== undefined) error.details = back(error.details)
    return error
  }
  // The action's own load, and then(principal, input, ctx) if there is one, with nothing saved: refused as run refuses.
  async function loaded(who, action, sent, call, then = null) {
    const ctx = { action, deps, mode: 'save', now, idempotencyKey: null, resource: null }
    let back = (value) => value
    try {
      const own = await ownThings(who, action, sent, call)
      back = own.back
      if (action.load) ctx.resource = await own.as(() => action.load(own.principal, own.input, ctx))
      return then && back(await own.as(() => then(own.principal, own.input, ctx)))
    } catch (error) {
      refusedIn(call, ctx)
      throw inItsWords(error, back)
    }
  }

  // A token whose person has another team open does nothing until they are back in its own: said with that team's name, before
  // anything is read or kept. It counts toward the limit like any call, so a client that keeps asking is slowed. One made in no
  // team, whose person is in one now, goes on with what is in no team (NO_TEAM_ACTIONS), and for the rest hears where to allow it.
  async function refuseWaiting(principal, action, { counted = false, account = null } = {}) {
    if (!principal.waits || (principal.waits === 'joined' && NO_TEAM_ACTIONS.has(action.id))) return
    const limit = !counted && limiter ? await limiter.take(principal, {}) : null
    if (limit && !limit.allowed) throw problem(429, 'rate_limited', 'Too many requests. Wait and retry.', { retryAfter: limit.resetSeconds })
    const connected = principal.oauth === true
    if (principal.waits === 'joined') {
      const orgId = account?.orgId ?? account?.teams?.find((one) => !one.disabled)?.orgId
      const joined = orgId && deps.teamOfApps ? await deps.teamOfApps({ userId: principal.userId, orgId }).catch(() => null) : null
      throw problem(409, 'team_switched', noTeamYet({ app: Boolean(principal.updateAccess), connected, team: joined?.name, why: joined?.why }))
    }
    const team = deps.teamOfApps ? await deps.teamOfApps({ userId: principal.userId, orgId: principal.teamId }).catch(() => null) : null
    throw problem(409, 'team_switched', waitsForTeam({ connected, team: team?.name }))
  }

  async function runAction(context, call, caller, id, rawInput = {}, { begun = false, idempotencyKey, projectKey = null, teamId, inPage = false, file = null, ownPage = false, asSeen = false, fence = null } = {}) {
    const action = byId.get(id)
    if (!action) throw problem(404, 'unknown_action', 'There is no such action.')
    const meta = {}
    let ctx = null, back = (value) => value
    try {
      let principal = admit(action, caller)
      refuseGated(action, principal, rawInput)
      context.principal = principal
      // Tokens and visitors are always counted; anything that reaches an outside address
      // (openWorld) is counted per account for every caller, people included.
      if (limiter && (principal.kind === 'agent' || (principal.kind === 'visitor' && principal.address) || (action.openWorld && principal.userId))) {
        meta.rateLimit = await limiter.take(principal, { openWorld: action.openWorld })
        if (!meta.rateLimit.allowed)
          throw problem(429, 'rate_limited', 'Too many requests. Wait and retry.', {
            retryAfter: meta.rateLimit.resetSeconds,
          })
      }
      const who = await standing(principal)
      principal = who.principal
      // begun: a script's own call (exec/gate.mjs). It began in the token's team, so another team opened meanwhile doesn't end what
      // asks nothing of the open team (NO_TEAM_ACTIONS); the rest waits, or it would be done in that other team.
      if (!(begun && principal.waits === 'team' && NO_TEAM_ACTIONS.has(action.id))) await refuseWaiting(principal, action, { counted: true, account: who.account })
      // A plain object only: a borrowed prototype would let fields arrive without being declared.
      const proto = rawInput && typeof rawInput === 'object' ? Object.getPrototypeOf(rawInput) : undefined
      if (proto !== Object.prototype && proto !== null)
        throw problem(400, 'invalid_request', 'Send the request fields as one JSON object.')
      const mode = readMode(action, rawInput)
      // A team's agent policy (server/agent-policy/hooks.mjs): an outside client (a member's token, through
      // the API, the CLI or MCP) may be kept to reading. A preview changes nothing; a script's calls are each
      // checked as their own action, so exec itself is not.
      const changes = isOutsideClient(principal) && action.kind === 'write' && !action.readOnly && mode !== 'preview' && action.toolset !== 'exec'
      const mayChange = async () => {
        const refusal = await agentPolicyRefusal(principal.userId, { feature: 'outsideClients', actionId: action.id })
        if (refusal) throw policyProblem(refusal)
      }
      // Its own team first, whatever slate is named: nothing is said yet of a slate the caller may not read.
      if (changes) await workOnNothing(mayChange)
      const { mode: _ignored, ...given } = rawInput
      // Declared defaults are filled in first, so a field left out and the same field sent
      // with its default are one request (for the idempotency comparison too).
      const refused = Object.entries(action.refusedFields || {}).find(([field]) => given[field] !== undefined)
      if (refused) throw problem(403, 'app_only', refused[1], { details: { field: refused[0] } })
      const sent = { ...given }
      for (const [name, schema] of Object.entries(action.input.properties))
        if (sent[name] === undefined && schema.default !== undefined) sent[name] = schema.default
      const invalid = validate((inPage && action.pageInput) || action.input, sent, components)
      if (invalid)
        throw problem(400, 'invalid_request', invalid.message, { details: { field: invalid.path } })
      const key = readKey(action, mode, idempotencyKey)
      // fence(slate): asked of the slate in the very save (exec/landing.mjs); no caller from outside can hand one in
      const asked = principal
      const own = await ownThings(who, action, sent, call), { input, as } = own
      principal = own.principal
      back = own.back
      // Asked again right before each save (slate-save.js) and each suggestion: the token was ended, its person left the team, or
      // may no longer change that slate. Another team opened meanwhile is no reason: what began in the token's team ends there.
      if (who.account) context.stands = async () => {
        const again = await standing(asked)
        if (ctx.access?.canEdit && ctx.stored?.shareId) await slateForToken(again.principal, ctx.stored.shareId, true, deps)
      }
      ctx = { action, deps: fence ? { ...deps, saveCore: fencedCore(deps.saveCore, fence) } : deps, mode, now, idempotencyKey: key, projectKey, teamId, inPage, resource: null,
        // the fields the caller sent themselves, without the defaults filled in above
        given: Object.keys(given).filter((name) => given[name] !== undefined),
        // a file the person's own page sent beside the input, as bytes (diagram-import/road.mjs); nobody else can hand one in
        ...(inPage && file && { file }),
        // a page this server laid out itself, being kept (exec/conversation.mjs): no caller from outside can say so
        ...(ownPage && { ownPage }), ...(asSeen && { asSeen }) }
      if (action.load) ctx.resource = await as(() => action.load(principal, input, ctx))
      // Now the rules of the teams it changes something in. A place the caller may not open is not asked for: the action
      // says what it says of one that is not there, and that team hears nothing (deps.opensPlace, teams/opens-meteor.js).
      if (changes) {
        const found = aboutResource(ctx.resource)
        if (found) await workOn(found, mayChange)
        for (const place of namedPlaces(input)) {
          if (found && samePlace(place, found)) continue
          if (!deps.opensPlace || await deps.opensPlace(principal, place)) await workOn(place, mayChange)
        }
      }
      // An action that names its slate or project by something else (a room, a proposal, a run) asks once it has found it.
      ctx.mayChange = async (find) => { if (changes) for (const place of [await find()].flat()) if (place) await workOn(place, mayChange) }

      const subject = principal.tokenId || principal.userId
      let reserved = false
      if (key) {
        if (!idempotency) throw new Error('This server has no idempotency store')
        const fingerprint = requestFingerprint(action.id, sent)
        ctx.fingerprint = fingerprint
        let decided = false
        for (let attempt = 0; attempt < 3 && !decided; attempt += 1) {
          const claim = await idempotency.reserve({ subject, key, action: action.id, fingerprint })
          if (claim.state === 'reserved') {
            reserved = true
            decided = true
            break
          }
          // The first request with this key may still be running: wait for its answer.
          const record = await settle(claim.record, subject, key)
          if (!record) continue // it failed and gave the key back; take it
          if (record.action !== action.id || record.fingerprint !== fingerprint)
            throw problem(409, 'idempotency_conflict', 'That key belongs to a different request. Use a new key.')
          if (record.state === 'pending')
            throw problem(409, 'request_in_progress', 'The first request with this key is still running.', {
              retryAfter: 1,
            })
          if (action.replay === 'stored') {
            meta.replayed = true
            return { status: 200, body: record.response, meta }
          }
          // replay 'rerun': the action's own receipt answers the repeat (see the action).
          decided = true
        }
        if (!decided)
          throw problem(409, 'request_in_progress', 'The first request with this key is still running.', {
            retryAfter: 1,
          })
      }
      let result
      try {
        result = back(await as(() => action.handler(principal, input, ctx)))
      } catch (error) {
        if (reserved) await idempotency.release(subject, key)
        throw error
      }
      const shaped =
        result && typeof result === 'object' && 'body' in result && Number.isInteger(result.status)
          ? result
          : { status: action.kind === 'write' && mode !== 'save' ? 200 : action.successStatus, body: result }
      if (action.kind === 'write' && shaped.body && typeof shaped.body === 'object' && !Array.isArray(shaped.body))
        shaped.body = withOwnRecord({ ...shaped.body, mode }, shaped.body)
      if (who.account) shaped.body = await deps.ownTeam.keep(asked, action, shaped.body, who.account)
      if (reserved) await idempotency.complete(subject, key, action.keptAnswer ? action.keptAnswer(shaped.body) : shaped.body)
      if (action.kind === 'write' && !action.readOnly && mode === 'save') {
        await audit.flush(context)
        await recordWrite(action, principal, input, shaped.body, context)
      }
      return { ...shaped, meta }
    } catch (error) {
      audit.discard(context)
      refusedIn(call, ctx)
      const actionError = inItsWords(toActionError(error, action.failure), back)
      // a token made in no team, for the team its person is in now (teams/named-team.mjs): with that team's name and rule
      if (actionError.inTeam && deps.teamOfApps) {
        const team = await deps.teamOfApps({ userId: context.principal.userId, orgId: actionError.inTeam.orgId }).catch(() => null)
        if (team) actionError.message = actionError.inTeam.say({ team: team.name, why: team.why })
      }
      // an action may put an error of ours in its own words: what went wrong is its cause
      if (actionError.status >= 500 && (actionError !== error || error.cause)) {
        try {
          logFailure(id, error.cause ?? error)
        } catch {}
      }
      actionError.meta = meta
      throw actionError
    }
  }

  // Whether this caller may make this call at all: the principal, the action's permission and
  // its precheck. Throws the refusal run would throw. The exec gate asks before it holds a
  // change for the person's agreement, so a call that would be refused anyway is not held.
  // A precheck may answer a promise (a permission read from the database, such as being this
  // server's administrator): admits then answers one too, and the gate awaits it.
  function admits(caller, id, input = {}) {
    const action = byId.get(id)
    if (!action) throw problem(404, 'unknown_action', 'There is no such action.')
    const principal = admit(action, caller)
    refuseGated(action, principal, input)
    const checked = action.precheck ? inContext(principal, id, () => action.precheck(principal, input && typeof input === 'object' ? input : {}, { deps })) : null
    if (typeof checked?.then !== 'function') return principal
    // one that reads: refused as run refuses
    return asCall(async (call) => {
      try {
        await checked
      } catch (error) {
        call.named = namedFields(action, input && typeof input === 'object' ? input : {})
        refusedIn(call, null)
        throw error
      }
      return principal
    }, sameMs)
  }

  // Whether this caller has the right to what a call names (the slate, the drawing: the action's own load). Throws the
  // refusal run would throw. The exec gate asks it of a change it is about to hold, so nobody is asked to agree to a change
  // the caller may not make at all. An input run would refuse is left to run.
  const reaches = (caller, id, rawInput = {}) => inCall(caller, id, async (_context, call) => {
    const action = byId.get(id)
    if (!action) return
    const who = await standing(caller)
    if (caller) await refuseWaiting(who.principal, action, { account: who.account })
    if (!action.load) return
    who.principal = admit(action, who.principal)
    const { mode: _ignored, ...input } = rawInput && typeof rawInput === 'object' ? rawInput : {}
    for (const [name, schema] of Object.entries(action.input.properties))
      if (input[name] === undefined && schema.default !== undefined) input[name] = schema.default
    if (validate(action.input, input, components)) return
    await loaded(who, action, input, call)
  })

  // Whether this caller may send this call its input, asked before a large body is read (http.mjs): who calls, the action's
  // permission and, when the address names the slate, the right to it. run asks all of it again.
  const mayStart = (caller, id, params = {}) => inCall(caller, id, async (_context, call) => {
    const action = byId.get(id)
    if (!action) throw problem(404, 'unknown_action', 'There is no such action.')
    const admitted = admit(action, caller)
    refuseGated(action)
    const who = await standing(admitted)
    await refuseWaiting(who.principal, action, { account: who.account })
    if (action.load && action.mounts.http && pathParams(action.mounts.http.path).includes('shareId'))
      await loaded(who, action, { ...params }, call)
  })

  // Whether this caller may read a slate, by the rules every action opens one with (slate-access.mjs). The exec gate asks it
  // before a slate counts for what a script has read.
  const opens = (caller, shareId) => inCall(caller, null, (_context, call) => workOn({ shareId }, async () => {
    const { principal } = await standing(caller)
    const byRule = (await deps.authorizeTokenForSlate?.(tokenLike(principal), shareId, false))?.authorized
    // some actions read for a token by its person's own rule (learn/slate-source-read.js)
    const open = byRule || (principal.userId && (await deps.resolveSlateForUser?.(shareId, principal.userId))?.canRead)
    if (!open) call.waits = true
    return Boolean(open)
  }))

  // What a call would do, read without saving (the action's peek), or null when the action cannot say.
  // Runs the call's own checks (who calls, its input, loading the slate) and throws their refusal.
  const peek = (caller, id, rawInput = {}) => inCall(caller, id, async (_context, call) => {
    const action = byId.get(id)
    if (!action?.peek) return null
    const who = await standing(admit(action, caller))
    await refuseWaiting(who.principal, action, { counted: true, account: who.account }) // (the run that follows counts it)
    refuseGated(action, who.principal, rawInput)
    const { mode: _ignored, ...input } = rawInput && typeof rawInput === 'object' ? rawInput : {}
    for (const [name, schema] of Object.entries(action.input.properties))
      if (input[name] === undefined && schema.default !== undefined) input[name] = schema.default
    if (validate(action.input, input, components)) return null
    return loaded(who, action, input, call, (...own) => action.peek(...own))
  })

  // Every scope a token may need for the actions an agent can call, in the vocabulary's order:
  // what /mcp's challenge and the OAuth metadata advertise.
  const neededScopes = () => {
    const needed = new Set(
      [...byId.values()].filter((action) => action.principals.includes('agent')).flatMap((action) => [action.scope, ...action.alsoScopes]).filter(Boolean)
    )
    return scopes.filter((scope) => needed.has(scope))
  }

  return {
    neededScopes,
    get: (id) => byId.get(id),
    list: () => [...byId.values()],
    // What a surface lists as callable here: every action this server has turned on.
    available: () => [...byId.values()].filter(turnedOn),
    turnedOn: (id) => (byId.has(id) ? turnedOn(byId.get(id)) : false),
    admits, mayStart, reaches, opens,
    peek,
    components,
    scopes,
    run,
  }
}

export { ActionError }
