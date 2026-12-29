// Auto-organize with the agent (server/projects/organize.mjs): the agent proposes a folder tree for a
// project's slates and the moves into it; a person keeps all, some or none of it; a kept proposal can
// be undone for 30 days. Nothing moves when it is proposed. Keeping one changes where slates are, so
// a script or an agent waits for a person's yes (confirm). Proposing is an agent request: the person's
// free agent requests, then Pro credits or their own key; a retry with the same key is not charged.
import { defineAction } from './registry.mjs'
import { projectIdInput } from './project-schemas.mjs'

const proposalIdInput = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'A proposal (projects.organize.propose answers it).' }

const proposalOutput = {
  type: 'object',
  properties: {
    proposalId: { type: 'string' },
    projectId: { type: 'string', description: 'The project.' },
    scopeId: { type: 'string', description: 'The folder (or the project) it organizes.' },
    status: { type: 'string', enum: ['proposed', 'applying', 'applied', 'undoing', 'undone', 'discarded', 'expired'] },
    read: {
      type: 'object',
      description: 'What the agent read: every slate in full, or for a large project less of each (short: 3 note titles; names: names only), and how many of the slates (the most recently saved).',
      properties: { detail: { type: 'string', enum: ['full', 'short', 'names'] }, considered: { type: 'integer' }, total: { type: 'integer' }, units: { type: 'integer' } },
    },
    instructions: { type: 'string' },
    created: { type: 'string' },
    expiresAt: { type: 'string', description: 'Keep it before then (24 hours).' },
    cost: { type: 'object', properties: { route: { type: 'string', description: 'allowance (free agent requests), credits, balance, byok (your own key) or unmetered.' }, micros: { type: 'integer' } } },
    folders: {
      type: 'array',
      description: 'New folders it would make (ref new:…), parents first.',
      items: { type: 'object', properties: { ref: { type: 'string' }, name: { type: 'string' }, parentRef: { type: 'string' }, depth: { type: 'integer' } }, required: ['ref', 'name', 'parentRef'] },
    },
    moves: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          moveId: { type: 'string' }, shareId: { type: 'string' }, name: { type: 'string' }, from: { type: 'string' },
          to: { type: 'string', description: 'A folder id, the project id, or a new folder\'s ref.' },
          reason: { type: 'string' }, movable: { type: 'boolean', description: 'false: you may not move it (why says so).' }, why: { type: 'string' },
        },
        required: ['moveId', 'shareId', 'from', 'to', 'movable'],
      },
    },
    applied: {
      type: 'object',
      properties: {
        at: { type: 'string' }, moved: { type: 'integer' }, foldersMade: { type: 'integer' },
        folderIds: { type: 'object', description: 'Each new folder\'s ref and the id it was made with.' },
        skipped: { type: 'array', items: { type: 'object', properties: { shareId: { type: 'string' }, code: { type: 'string' } } } },
      },
    },
    undone: { type: 'object', properties: { at: { type: 'string' }, restored: { type: 'integer' }, foldersRemoved: { type: 'integer' }, foldersLeft: { type: 'integer', description: 'Empty folders it made that stay: renamed since, or only a manager can delete folders.' }, skipped: { type: 'array', items: { type: 'object' } } } },
    undoable: { type: 'boolean' },
    undoUntil: { type: 'string' },
  },
  required: ['proposalId', 'projectId', 'status', 'folders', 'moves'],
}

export const organizerOf = (deps) => {
  if (!deps.projectOrganizer) throw new Error('projects.organize: the actions need deps.projectOrganizer (server/projects/meteor.js)')
  return deps.projectOrganizer
}

export const projectsOrganizePropose = defineAction({
  id: 'projects.organize.propose',
  title: 'Propose organization',
  description:
    'Ask the agent to propose folders and moves for a project\'s slates. It moves nothing: a person keeps it with projects.organize.apply. It organizes projectId (a project or folder) and its folders (includeSubfolders false: only its own slates), following instructions when given. It makes folders and moves slates only; it never deletes or renames. Slates you may not move come back with movable false. One agent request (your daily agent requests, then Pro credits or your own key), sized to the project: a large one is read with less of each slate (read says how much; projects.organize.get with estimate says it first). Repeating it with the same Idempotency-Key answers the same at no cost, an answer that was paid for but proposed nothing included. An editor of the project may.',
  toolset: 'organize',
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotency: 'required',
  successStatus: 201,
  mounts: { ddp: true, http: { method: 'POST', path: '/projects/{projectId}/organize', operationId: 'proposeProjectOrganization' } },
  input: {
    type: 'object',
    properties: {
      projectId: projectIdInput,
      instructions: { type: 'string', maxLength: 500, description: 'How to organize it, in a person\'s words.' },
      includeSubfolders: { type: 'boolean', default: true },
    },
    required: ['projectId'],
    additionalProperties: false,
  },
  output: proposalOutput,
  audit: { off: 'a proposal changes nothing; keeping it is logged (project.reorganized)' },
  tool: { name: 'propose_project_organization', title: 'Propose a folder tree for a project', description: 'Ask the agent to propose folders and moves for one of the person\'s projects. Nothing moves until a person keeps it.' },
  async handler(principal, input, ctx) {
    const { deps } = ctx
    return organizerOf(deps).propose(principal, input.projectId, { instructions: input.instructions, includeSubfolders: input.includeSubfolders !== false, requestKey: ctx.idempotencyKey || null, fingerprint: ctx.fingerprint || null })
  },
})

export const projectsOrganizeGet = defineAction({
  id: 'projects.organize.get',
  title: 'Get organize proposals',
  description:
    'Read a project\'s Auto-organize proposals, or one by proposalId. Newest first (the last 20): what each proposed, what keeping it did, and whether it can still be undone. estimate true: also what proposing for projectId (and its folders) would read and cost, before anything runs.',
  toolset: 'organize',
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/projects/{projectId}/organize', operationId: 'getProjectOrganization' } },
  input: {
    type: 'object',
    properties: { projectId: projectIdInput, proposalId: proposalIdInput, estimate: { type: 'boolean', default: false } },
    required: ['projectId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      proposals: { type: 'array', items: proposalOutput },
      estimate: {
        type: 'object',
        description: 'What proposing would read and cost: the slates there, how many it reads and how much of each, and its estimate in millionths of a dollar (none where nothing is metered). It is one agent request.',
        properties: { slates: { type: 'integer' }, considered: { type: 'integer' }, detail: { type: 'string', enum: ['full', 'short', 'names'] }, units: { type: 'integer' }, estimateMicros: { type: 'integer' } },
      },
    },
    required: ['proposals'],
  },
  tool: { name: 'get_project_organization', title: 'Read Auto-organize proposals', description: 'Read a project\'s Auto-organize proposals, or one of them, and whether a kept one can still be undone.' },
  async handler(principal, input, { deps }) {
    return organizerOf(deps).get(principal, input.projectId, { proposalId: input.proposalId || null, estimate: input.estimate === true && !input.proposalId })
  },
})

export const projectsOrganizeApply = defineAction({
  id: 'projects.organize.apply',
  title: 'Keep organization',
  description:
    'Keep a proposal: make its folders and move its slates, all or some. It makes the new folders its kept moves need and moves those slates (accept "all", or { moveIds }; none discards it). A slate that moved since the proposal, or that you may not move, is skipped and named in applied.skipped. Nothing is deleted. It can be undone for 30 days (projects.organize.undo). A script or agent waits for a person\'s yes.',
  toolset: 'organize',
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  confirm: true,
  idempotency: 'required',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/projects/organize/{proposalId}/apply', operationId: 'applyProjectOrganization' } },
  input: {
    type: 'object',
    properties: {
      proposalId: proposalIdInput,
      accept: {
        oneOf: [
          { type: 'string', enum: ['all'] },
          { type: 'object', properties: { moveIds: { type: 'array', maxItems: 500, items: { type: 'string', maxLength: 16 } } }, required: ['moveIds'], additionalProperties: false },
        ],
        default: 'all',
        description: '"all", or { moveIds } to keep some (an empty list discards it).',
      },
    },
    required: ['proposalId'],
    additionalProperties: false,
  },
  output: proposalOutput,
  audit: { inside: 'the organizer records project.reorganized and each folder made (server/projects/organize.mjs)' },
  tool: { name: 'apply_project_organization', title: 'Keep a proposed folder tree', description: 'Keep all or some of an Auto-organize proposal: make its folders and move its slates. Waits for the person\'s yes.', annotations: { destructiveHint: true } },
  async handler(principal, input, { deps, mayChange }) {
    await mayChange(() => organizerOf(deps).projectOf(principal, input.proposalId))
    return organizerOf(deps).apply(principal, input.proposalId, { accept: input.accept ?? 'all' })
  },
})

export const projectsOrganizeUndo = defineAction({
  id: 'projects.organize.undo',
  title: 'Undo organization',
  description:
    'Undo a kept Auto-organize proposal within 30 days, putting slates back. Each slate still where it was put goes back, and each folder it made goes if it is empty now and still has its name (a manager may delete folders; undone.foldersLeft counts the rest). A slate someone moved since stays where they put it (undone.skipped). A script or agent waits for a person\'s yes.',
  toolset: 'organize',
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  confirm: true,
  idempotency: 'required',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/projects/organize/{proposalId}/undo', operationId: 'undoProjectOrganization' } },
  input: { type: 'object', properties: { proposalId: proposalIdInput }, required: ['proposalId'], additionalProperties: false },
  output: proposalOutput,
  audit: { inside: 'the organizer records project.reorganize_undone (server/projects/organize.mjs)' },
  tool: { name: 'undo_project_organization', title: 'Undo an Auto-organize', description: 'Put back the slates a kept Auto-organize moved, within 30 days, and remove the folders it made if empty. Waits for the person\'s yes.', annotations: { destructiveHint: true } },
  async handler(principal, input, { deps, mayChange }) {
    await mayChange(() => organizerOf(deps).projectOf(principal, input.proposalId))
    return organizerOf(deps).undo(principal, input.proposalId)
  },
})

export default [projectsOrganizePropose, projectsOrganizeGet, projectsOrganizeApply, projectsOrganizeUndo]
