// What agents suggest on a slate, and what people do with it, on every surface (the canvas's
// Keep and Discard on each ghost and on an agent's chip, REST, exec, the MCP tools):
//   suggestions.list    anyone who may open the slate: what is waiting, and each agent's activity
//   suggestions.decide  keep or discard waiting suggestions, or undo one agent action (kept
//                       suggestions, or a direct edit): whoever may edit the slate; only people
//                       keep (no agent keeps any agent's suggestions), and an agent undoes only
//                       its own actions
//   agents.control      people only (the app): pause or resume every agent on the slate, or let one
//                       agent edit directly (settings.public.agents.editDirectly), which only the
//                       person who brought that agent or the slate's owner may choose. Not on the
//                       token surfaces (exec, MCP, API) on purpose: an agent never resumes agents or
//                       widens an agent's rights. The one documented exception to exec everywhere.
// The store and its rules: server/agents/suggestions.mjs.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { commentedNotes, loadSlate, slateForPage } from './slate-access.mjs'
import { suggestedForReader } from '../common/slate-for-reader.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { applyToCanvas } from './slate-operations.mjs'
import { space3dOf } from '../common/solid-fields.mjs'
import { publicAction, readerOf, shownTo } from '../agents/suggestions.mjs'

const id64 = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' }
const agentIdInput = { ...id64, description: "The agent's id on this slate, as suggestions.list gives it (agents[].agentId)." }
const actionIdInput = { ...id64, description: 'The action, as list_suggestions gives it (actions[].actionId).' }

// How the page names what it keeps: with what it showed when Keep was pressed (seen: each action's prints, as its subscription
// gives them), so nothing an agent changed since is saved (store.asShown). Told to no tool.
const seenInput = { type: 'array', maxItems: 1000, items: { type: 'string', maxLength: 90, pattern: '^[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$' } }
const shownInput = (id) => ({ oneOf: [id, { type: 'object', properties: { id, seen: seenInput }, required: ['id', 'seen'], additionalProperties: false }] })
const namedIn = ({ actionId }) => (typeof actionId === 'object' && !Array.isArray(actionId) ? actionId : { id: actionId })

const storeOf = (deps) => {
  if (!deps.suggestions) throw problem(501, 'not_available', 'Agent suggestions are not available on this server.')
  return deps.suggestions
}

// A signed-in page by the session's rule (deps.resolveSlateForUser), a token by its account's
// rule on the slate (authorizeTokenForSlate). write: the edit right is needed.
const loadFor = (write) => async (principal, input, ctx) => {
  if (principal.kind === 'person' || principal.kind === 'guest') {
    const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, { inPage: ctx.inPage === true })
    if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    if (write && !found.canEdit)
      throw problem(403, 'edit_role_required', 'Only people who can edit this slate keep, discard or undo what agents do on it.')
    ctx.access = { canEdit: Boolean(found.canEdit) }
    return slateForPage(found, principal, ctx)
  }
  return loadSlate(write)(principal, input, ctx)
}

// Saves a kept suggestion or an undo through the edit path, as whoever kept or undid it. Also answers the slate's real
// size just before and after the save, which the undo of a kept size puts back.
const saverFor = (ctx) => async (principal, slate, plan, attribution) => {
  let space3d
  const result = await applyToCanvas(principal, { plan, userMessage: '', expectedRevision: slate.revision ?? 0 }, {
    ...ctx, mode: 'save', idempotencyKey: null, resource: slate, attribution, ...(attribution?.undo && { source: 'undo' }),
    onApplied: ({ before, after }) => { space3d = { before: space3dOf(before), after: space3dOf(after) } },
  })
  return { revision: result.body.revision, space3d }
}

const AGENT_REFUSED = 'The person can press Undo this run themselves in Slatebox, under the recipe’s Runs.'
/**
 * Why this agent may not take back a recipe's run for its person on this slate, or null. Its person agrees each time (the
 * exec gate), so the default, that agents suggest, is no bar; what somebody chose is: agents paused, outside agents off
 * (deps.outsideAgentsRefused, where enterprise code runs), or this agent put back to suggesting (suggestions.mjs setMode).
 * Nor does one that only ever suggests (principal.suggest, onlyOwnerSees).
 */
export async function mayUndoFor(principal, slate, deps) {
  if (principal.kind !== 'agent' || principal.builtin === 'recipe') return { status: 403, code: 'people_only', words: 'Only a person, or an agent acting for them, can undo this.' }
  const controls = await storeOf(deps).controlsOf(slate._id)
  if (controls.paused) return { status: 423, code: 'agents_paused', words: `Agents are paused on a slate this run changed. ${AGENT_REFUSED}` }
  if (await deps.outsideAgentsRefused?.(principal, slate)) return { status: 403, code: 'agents_off', words: `Agents are turned off on a slate this run changed. ${AGENT_REFUSED}` }
  const chosen = Object.keys(controls.suggestOnly).length > 0 && controls.suggestOnly[(await deps.presence.identify(principal, slate)).agentId] === true
  if (chosen || principal.suggest === true || principal.onlyOwnerSees === true)
    return { status: 403, code: 'suggests_only', words: `This agent may only suggest on a slate this run changed. ${AGENT_REFUSED}` }
  return null
}

/**
 * Undo of one agent action for a host that knows the action (a recipe's Undo this run): the same rules as
 * suggestions.decide's undo (the edit right on the slate, what this person may see of it, the host's gate). An agent does
 * it for its person, whose work the action is to take back; the host has asked whether this agent may (mayUndoFor).
 * choice: { shareId, actionId, keepChanged, leave, dry } (suggestions.mjs undo); with dry, slate: { nodes } is what it is
 * tried on in place of the stored notes. ctx: { deps, now }.
 */
export async function undoAgentWork(principal, choice, ctx) {
  const slate = await loadFor(true)(principal, choice, ctx)
  if (principal.kind !== 'person') {
    const refusal = await mayUndoFor(principal, slate, ctx.deps)
    if (refusal) throw problem(refusal.status, refusal.code, refusal.words)
  }
  const store = storeOf(ctx.deps)
  if (await store.hiddenFrom?.(slate._id, choice.actionId, principal.userId)) throw problem(404, 'not_found', 'There is no such agent action on this slate.')
  const gate = !choice.dry && ctx.deps.suggestionGate ? await ctx.deps.suggestionGate(principal, slate, { decision: 'undo', actionId: choice.actionId }) : null
  const { actionId, keepChanged, leave, dry } = choice
  const talked = keepChanged && ctx.deps.comments ? await ctx.deps.comments.list({ slateId: slate._id, slate, readerId: principal.userId, all: true }) : []
  const commented = principal.kind === 'agent' ? await commentedNotes(ctx.deps, slate, principal) : null
  return store.undo(principal, dry && choice.slate ? { ...slate, nodes: choice.slate.nodes } : slate, { actionId, forPerson: true, keepChanged, keepNotes: talked.map((row) => row.nodeId), commented, leave, dry, skip: gate?.skip || [] }, saverFor(ctx))
}

const editDirectlyOn = (deps) => Boolean(deps.agentOptions?.editDirectly?.())

const itemSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    kind: { type: 'string', enum: ['add', 'update', 'remove', 'link', 'unlink', 'board'] },
    state: { type: 'string', enum: ['pending', 'kept', 'discarded', 'applied', 'undone', 'refused'] },
    nodeId: { type: 'string' },
    node: { type: 'object', description: 'add: the note as it would be stored.' },
    changes: { type: 'object', description: 'update: the note keys the agent changes.' },
    previous: { type: 'object', description: 'update: what those keys were.' },
    parentId: { type: 'string' },
    association: { type: 'object', description: 'link / unlink: the line.' },
    boardId: { type: 'string', description: 'board: the board it deletes, with its title and how many cards it has.' },
    title: { type: 'string' },
    cards: { type: 'integer' },
    reason: { type: 'string', description: 'refused: why it could not be kept.' },
    decidedBy: { type: 'string', description: 'The first name of whoever kept or discarded it.' },
  },
  required: ['id', 'kind', 'state'],
}
const actionSchema = {
  type: 'object',
  properties: {
    actionId: { type: 'string' },
    agentId: { type: 'string' },
    label: { type: 'string' },
    origin: { type: ['string', 'null'], description: 'visiting (its own MCP client), invited, or slatebox.' },
    via: { type: ['string', 'null'] },
    invitedBy: { type: ['string', 'null'] },
    summary: { type: 'string', description: 'What it suggests, in plain words: "2 new notes and 1 line".' },
    message: { type: ['string', 'null'] },
    mode: { type: 'string', enum: ['suggest', 'direct'] },
    createdAt: { type: 'string' },
    undoable: { type: 'boolean' },
    undone: { type: 'boolean' },
    onlyAsker: { type: 'boolean', description: 'Shown only to the person who asked (an agent answering from Slack): nobody else on the slate sees it until they keep it.' },
    items: { type: 'array', items: itemSchema },
  },
  required: ['actionId', 'agentId', 'label', 'summary', 'mode', 'items'],
}

const list = defineAction({
  id: 'suggestions.list',
  title: 'Suggestions',
  description:
    'What agents suggested on a slate and what became of it: every suggestion still waiting (people on the slate see each as a ghost with Keep and Discard), and each agent\'s recent actions (kept, discarded, undone, applied directly). Also whether agents are paused there and how each agent\'s edits land (suggest or direct).',
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  // The canvas reads this; a token reads the same list with the slate (slates.get include=suggestions).
  principals: ['person', 'guest'],
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      agentId: { ...agentIdInput, description: 'Only this agent\'s.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      paused: { type: 'boolean' },
      editDirectly: { type: 'boolean', description: 'Whether people here may let an agent edit directly.' },
      agents: {
        type: 'array',
        items: { type: 'object', properties: { agentId: { type: 'string' }, label: { type: 'string' }, mode: { type: 'string', enum: ['suggest', 'direct'] }, waiting: { type: 'integer' } }, required: ['agentId', 'label', 'mode', 'waiting'] },
      },
      actions: { type: 'array', items: actionSchema },
    },
    required: ['shareId', 'paused', 'editDirectly', 'agents', 'actions'],
  },
  load: loadFor(false),
  async handler(principal, input, { deps, resource: slate, access }) {
    const store = storeOf(deps)
    const [actions, controls, reader] = await Promise.all([store.list(slate._id), store.controlsOf(slate._id), readerOf(store, slate, principal.userId)])
    const shown = await reader.actions(shownTo(actions, principal.userId).filter((action) => !input.agentId || action.agentId === input.agentId))
    const agents = new Map()
    for (const action of shown) {
      const agent = agents.get(action.agentId) || { agentId: action.agentId, label: action.label, mode: controls.modes[action.agentId] === 'direct' && editDirectlyOn(deps) ? 'direct' : 'suggest', waiting: 0 }
      agent.label = action.label
      agent.waiting += action.items.filter((item) => item.state === 'pending').length
      agents.set(action.agentId, agent)
    }
    return { shareId: slate.shareId, paused: controls.paused, editDirectly: editDirectlyOn(deps), agents: [...agents.values()], actions: shown.map((action) => suggestedForReader(slate, publicAction(action, { shown: access?.canEdit ? null : slate.nodes ?? [] }))) }
  },
})

const decide = defineAction({
  id: 'suggestions.decide',
  title: 'Keep/discard/undo',
  description:
    'Decide what an agent\'s work on a slate becomes, as the canvas does. keep or discard: what it suggested, as Keep and Discard on each ghost: name the action (actionId, from your edit or slates.get include=suggestions), optionally some of its items (itemIds); Keep all on an agent\'s chip decides each of its actions. Keeping saves them as one change (a line brings the new notes at its ends); an item whose note is gone is refused and says why. Discarding saves nothing. undo: one action (actionId) that was kept or saved directly, as Undo in the agent\'s activity list: only that action, and only what nobody changed since (left[] says what stayed and why), so it never undoes another agent\'s work or a person\'s. Needs the edit right on the slate. Only people keep: an agent never keeps suggestions, and undoes only its own work. An invited agent\'s action card (a waiting note that stands for a change outside Slatebox, such as a new Linear issue) is approved by keeping that note on its own (itemIds) and declined by discarding it; Keep all never approves one, and held[] says why a card waits.',
  toolset: 'slates',
  kind: 'write',
  // Keeping a suggested removal, or undoing an added note, removes a note.
  destructive: true,
  removes: (input) => input?.decision !== 'discard',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/suggestions/decide', operationId: 'decideSuggestions' } },
  idempotency: 'optional',
  replay: 'stored',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      decision: { type: 'string', enum: ['keep', 'discard', 'undo'] },
      actionId: actionIdInput,
      itemIds: { type: 'array', minItems: 1, maxItems: 200, items: id64, description: 'Only these items of the action.' },
    },
    required: ['shareId', 'decision', 'actionId'],
    additionalProperties: false,
  },
  pageInput: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      decision: { type: 'string', enum: ['keep', 'discard', 'undo'] },
      actionId: shownInput(actionIdInput),
      itemIds: { type: 'array', minItems: 1, maxItems: 200, items: id64 },
    },
    required: ['shareId', 'decision', 'actionId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      shareId: { type: 'string' },
      revision: { type: 'integer' },
      revisions: { type: 'array', items: { type: 'integer' }, description: 'keep: every revision it was saved at (a large answer is saved in parts); revision is the last.' },
      kept: { type: 'array', items: { type: 'object' } },
      discarded: { type: 'array', items: { type: 'object' } },
      refused: { type: 'array', items: { type: 'object' } },
      undone: { type: 'array', items: { type: 'string' }, description: 'undo: the items undone.' },
      left: { type: 'array', items: { type: 'object' }, description: 'undo: the items left as they are, each with its reason.' },
      held: { type: 'array', items: { type: 'object' }, description: 'keep: waiting items that stand for a change outside Slatebox (an action card) and were not approved, each with why (approve each card on its own; only its inviter approves unless they let others). discard: cards whose change is being made right now (they cannot be stopped) or was already made.' },
    },
    required: ['ok', 'shareId'],
  },
  precheck(_principal, input) {
    if (input.decision === 'undo' && input.itemIds)
      throw problem(400, 'invalid_request', 'undo takes the whole action: send its actionId without itemIds.')
  },
  load: loadFor(true),
  failure: { code: 'decide_failed', message: 'The agent\'s work could not be kept, discarded or undone. Retry.' },
  tool: { name: 'decide_suggestions', title: 'Keep, discard or undo agent work', description: 'Keep (save) or discard what an agent suggested on a shared slate (one action or some of its items), or undo one agent action that was kept or saved directly.' },
  async handler(principal, sent, ctx) {
    const { deps, resource: slate } = ctx, { id: actionId, seen } = namedIn(sent), input = { ...sent, actionId }
    decide.precheck(principal, input)
    const store = storeOf(deps)
    const choice = { actionId: input.actionId, itemIds: input.itemIds, seen }
    // An answer shown only to the person who asked (Slack's) is not there for anyone else: refused
    // before the gate, so nobody else approves, declines or keeps any part of it.
    if (await store.hiddenFrom?.(slate._id, input.actionId, principal.userId))
      throw problem(404, 'not_found', 'There is no such suggestion on this slate.')
    // (before the gate: a change outside Slatebox is made there)
    if (input.decision === 'keep' && seen) await store.asShown(slate, choice, principal.userId)
    // A host's gate (deps.suggestionGate, set where enterprise code runs): some waiting notes stand
    // for a change outside Slatebox (an invited agent's action card). Keeping one approves that
    // change, so the gate runs it first, only for whoever may approve it, and says what it held
    // back; discarding declines it; undo leaves its record (nothing outside can be undone).
    const gate = deps.suggestionGate ? await deps.suggestionGate(principal, slate, { decision: input.decision, actionId: input.actionId, itemIds: input.itemIds }) : null
    const held = gate?.held?.length ? { held: gate.held } : {}
    if (input.decision === 'undo') {
      // (an agent takes no note away that a person has an open comment on, as with slates.undo; a person's own Undo works as always)
      const commented = principal.kind === 'agent' ? await commentedNotes(deps, slate, principal) : null
      const out = await store.undo(principal, slate, { actionId: input.actionId, skip: gate?.skip || [], commented }, saverFor(ctx))
      return { ok: true, shareId: slate.shareId, ...out, left: [...(out.left || []), ...(gate?.left || [])] }
    }
    if (input.decision === 'discard') {
      // A card whose change is being made right now cannot be declined: the gate holds it back.
      if (Array.isArray(gate?.itemIds)) {
        if (!gate.itemIds.length) return { ok: true, shareId: slate.shareId, revision: slate.revision ?? 0, discarded: [], refused: [], ...held }
        choice.itemIds = gate.itemIds
      }
      const out = await store.discard(principal, slate, choice)
      return { ok: true, shareId: slate.shareId, revision: slate.revision ?? 0, ...out, ...held }
    }
    if (Array.isArray(gate?.itemIds)) {
      if (!gate.itemIds.length) return { ok: true, shareId: slate.shareId, revision: slate.revision ?? 0, kept: [], refused: [], ...held }
      choice.itemIds = gate.itemIds
    }
    const out = await store.keep(principal, slate, choice, saverFor(ctx))
    return { ok: true, shareId: slate.shareId, ...out, ...held }
  },
})

const control = defineAction({
  id: 'agents.control',
  title: 'Pause agents or set how one edits',
  // People's controls over agents (the roster's Pause all agents and an agent's Edit directly): an
  // agent never resumes agents or widens an agent's rights, so this is not on the token surfaces.
  description:
    'On a slate: paused true stops every agent\'s edits there (Pause all agents), paused false lets them edit again; agentId with editing "direct" lets that agent\'s edits save at once (each one undoable): only the person who brought the agent, or the slate\'s owner; editing "suggest" puts it back to suggesting (any editor). Needs the edit right. "direct" is offered where settings allow it (settings.public.agents.editDirectly).',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest'],
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      paused: { type: 'boolean' },
      agentId: agentIdInput,
      editing: { type: 'string', enum: ['suggest', 'direct'], description: 'How that agent\'s edits land: suggest (ghosts for a person to keep) or direct (saved at once, each undoable).' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      shareId: { type: 'string' },
      paused: { type: 'boolean' },
      modes: { type: 'object', description: 'agentId: "direct" for each agent that edits directly.' },
    },
    required: ['ok', 'shareId', 'paused', 'modes'],
  },
  precheck(principal, input) {
    if (input.paused === undefined && input.editing === undefined) throw problem(400, 'invalid_request', 'Send paused, or agentId with editing.')
    if ((input.editing === undefined) !== (input.agentId === undefined)) throw problem(400, 'invalid_request', 'editing and agentId go together.')
    if (principal.kind !== 'person' && input.editing === 'direct')
      throw problem(403, 'person_required', 'Only a signed-in person who can edit the slate lets an agent edit directly.')
  },
  load: loadFor(true),
  failure: { code: 'control_failed', message: 'Agents could not be paused or changed. Retry.' },
  async handler(principal, input, { deps, resource: slate }) {
    control.precheck(principal, input)
    const store = storeOf(deps)
    let state = await store.controlsOf(slate._id)
    if (input.editing === 'direct' && !editDirectlyOn(deps))
      throw problem(403, 'edit_directly_off', 'Letting an agent edit directly is not available here yet. Its edits stay suggestions.')
    // Edit directly is the choice of the person who brought the agent (or the slate's owner); any
    // editor may put an agent back to suggesting.
    if (input.editing === 'direct' && !(await store.maySetDirect(slate, input.agentId, principal.userId)))
      throw problem(403, 'agent_owner_only', 'Only the person who brought this agent, or the slate\'s owner, can let it edit directly.')
    if (input.paused !== undefined) state = await store.pause(slate._id, input.paused, principal)
    if (input.editing !== undefined) state = await store.setMode(slate._id, input.agentId, input.editing, principal)
    return { ok: true, shareId: slate.shareId, paused: state.paused, modes: state.modes }
  },
})

export default [list, decide, control]
