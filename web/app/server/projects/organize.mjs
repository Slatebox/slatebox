/* eslint-disable no-underscore-dangle */
// Auto-organize with the agent: the agent PROPOSES a folder tree for a project's slates and the moves
// into it, a person keeps all of it, some of it or none, and a kept proposal can be undone for 30
// days. Nothing moves before a person (or a script a person confirmed) applies it; nothing is ever
// deleted or renamed; a slate is moved only by someone who may move it (projects core rules), and
// only if it is still where the proposal saw it.
//
// The request is one agent request (surface projects.organize, meter feature project-organize): the
// free agent allowance pays for it, then Pro credits, a balance or the person's own key (the meter
// decides; self-host has none). A retry of propose with the same idempotency key answers what was
// stored and charges nothing (the registry's idempotency record).
//
// Pure apart from the injected stores and deps, so the tests run it on in-memory collections
// (scripts/project-organize.test.mjs).
//   core       the projects core (core.mjs): caller, withRole, driveTree, folderIds, create
//   stores     { reorgs, projects, slates } raw collections (findOne, find().toArray(), insertOne, updateOne, deleteOne)
//   request    (options, principal) => req() response    the model call (feature project-organize)
//   run        (fn(action), principal) => fn's result    inside the metered agent request
//   audit      { record(entry) }
//   withTransaction, newId, now
import { problem } from '../actions/errors.mjs'
import { MAX_FOLDER_DEPTH, PROJECT_NAME_MAX, atLeast, projectCan } from '../../imports/api/common/project-roles.mjs'
import { codePromptText, promptText } from '../ai-control/prompts/index.mjs'

export const ORGANIZE_FEATURE = 'project-organize'
export const ORGANIZE_LIMITS = Object.freeze({
  newFolders: 40,
  moves: 500,
  slates: 500,
  instructions: 500,
  descriptionChars: 280,
  noteTitles: 12,
  noteTitleChars: 80,
  reasonChars: 120,
  history: 20,
  proposalHours: 24,
  undoDays: 30,
  draftingMinutes: 5,
})
const DAY = 24 * 60 * 60 * 1000
const NEW_REF = /^new:[A-Za-z0-9_-]{1,40}$/

// The one tool the model answers with. Its description is a prompt (tool.propose_organization).
export const ORGANIZE_TOOL = Object.freeze({
  name: 'propose_organization',
  description: codePromptText('tool.propose_organization'),
  parameters: {
    type: 'object',
    properties: {
      folders: {
        type: 'array',
        description: 'New folders only. ref is new: and a short word; parent is the id of a folder it already has, the project id, or the ref of another new folder.',
        maxItems: ORGANIZE_LIMITS.newFolders,
        items: {
          type: 'object',
          properties: { ref: { type: 'string' }, name: { type: 'string' }, parent: { type: 'string' } },
          required: ['ref', 'name', 'parent'],
        },
      },
      moves: {
        type: 'array',
        maxItems: ORGANIZE_LIMITS.moves,
        items: {
          type: 'object',
          properties: {
            shareId: { type: 'string' },
            to: { type: 'string', description: 'The id of a folder it already has, the project id, or the ref of a new folder.' },
            reason: { type: 'string' },
          },
          required: ['shareId', 'to', 'reason'],
        },
      },
    },
    required: ['folders', 'moves'],
  },
})

export const organizeTool = () => ({ ...ORGANIZE_TOOL, description: promptText('tool.propose_organization') })

/**
 * The one request Auto-organize sends (a forced propose_organization call): the instructions, the
 * project as JSON data, and the person's own words apart, marked as theirs. Pure.
 *   project       { projectId, name, organizing, folders: [{ id, name, parent, recipe? }], slates: [slateBrief] }
 *   instructions  the person's words, or ''
 */
export function organizeRequest({ project, instructions = '' }) {
  const prompts = [{ role: 'user', content: [{ type: 'text', text: promptText('projects.organize.user', { project: JSON.stringify(project) }) }] }]
  if (instructions) prompts.push({ role: 'user', content: [{ type: 'text', text: promptText('projects.organize.wish', { instructions }) }] })
  return {
    system: promptText('projects.organize.system', { maxDepth: MAX_FOLDER_DEPTH, maxFolders: ORGANIZE_LIMITS.newFolders, maxMoves: ORGANIZE_LIMITS.moves }),
    prompts,
    functions: [organizeTool()],
    function_call: { name: ORGANIZE_TOOL.name },
  }
}

const clip = (text, n) => {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim()
  return value.length > n ? `${value.slice(0, n - 1)}…` : value
}
const cleanFolderName = (value) => clip(String(value ?? '').replace(/[\u0000-\u001f/\\]/g, ' '), PROJECT_NAME_MAX)

/** What the model reads of a slate: never more than these few fields. */
export function slateBrief(slate, { userId, managed = false } = {}) {
  const titles = []
  for (const node of Array.isArray(slate.nodes) ? slate.nodes : []) {
    const text = clip(node?.options?.text, ORGANIZE_LIMITS.noteTitleChars)
    if (text && !titles.includes(text)) titles.push(text)
    if (titles.length >= ORGANIZE_LIMITS.noteTitles) break
  }
  return {
    shareId: slate.shareId,
    name: clip(slate.options?.name || 'Untitled slate', 120),
    ...(slate.options?.description && { description: clip(slate.options.description, ORGANIZE_LIMITS.descriptionChars) }),
    ...(titles.length && { notes: titles }),
    folder: slate.projectId,
    ...(slate.userId === userId && { yours: true }),
    ...(managed && { recipe: true }),
  }
}

/**
 * The plan from the model's answer: a tool call's input (an object or JSON text), or JSON in its text.
 * → { folders: [], moves: [] } (empty when nothing usable came back).
 */
export function readPlan(response) {
  const json = response?.json
  const content = Array.isArray(json?.content) ? json.content : []
  const candidates = [content.find((part) => part?.type === 'tool_use')?.input, json?.arguments, json, response?.message?.content]
  for (const candidate of candidates) {
    let value = candidate
    if (typeof value === 'string') {
      const start = value.indexOf('{')
      const end = value.lastIndexOf('}')
      if (start < 0 || end <= start) continue
      try { value = JSON.parse(value.slice(start, end + 1)) } catch { continue }
    }
    if (value && typeof value === 'object' && (Array.isArray(value.moves) || Array.isArray(value.folders))) {
      return { folders: Array.isArray(value.folders) ? value.folders : [], moves: Array.isArray(value.moves) ? value.moves : [] }
    }
  }
  return { folders: [], moves: [] }
}

/**
 * Check a proposed plan against the project as it is. Pure.
 *   tree    every project row of the drive: { _id, parentId, depth, name }
 *   slates  the slates in scope: { shareId, projectId, userId, name }
 *   plan    { folders: [{ ref, name, parent }], moves: [{ shareId, to, reason }] }
 *   scopeId the folder (or the drive) being organized: new folders and moves stay within it
 *   canMove (slate) => true | false   whether the caller may move that slate
 * → { folders: [{ ref, name, parentRef, depth }], moves: [{ moveId, shareId, name, from, to, reason, movable, why? }], problems: [code] }
 * Refuses (drops, with a problem code) unknown ids, folders that would loop, nest deeper than maxDepth,
 * repeat a name beside another, stay empty, or go outside scope; moves of unknown slates, to unknown
 * places or to where a slate already is. Anything that asks to delete or rename is ignored: a plan
 * only makes folders and moves slates. Past the caps (40 folders, 500 moves) it refuses the plan.
 */
export function validatePlan({ tree, slates, plan, scopeId, maxDepth = MAX_FOLDER_DEPTH, canMove = () => true }) {
  const problems = []
  const byId = new Map(tree.map((row) => [row._id, row]))
  const scopeIds = new Set()
  const children = new Map()
  for (const row of tree) if (row.parentId) children.set(row.parentId, [...(children.get(row.parentId) || []), row._id])
  for (const queue = [scopeId]; queue.length;) {
    const id = queue.shift()
    if (scopeIds.has(id)) continue
    scopeIds.add(id)
    queue.push(...(children.get(id) || []))
  }
  const rawFolders = Array.isArray(plan?.folders) ? plan.folders : []
  const rawMoves = Array.isArray(plan?.moves) ? plan.moves : []
  if (rawFolders.length > ORGANIZE_LIMITS.newFolders) throw problem(422, 'plan_too_big', `The agent proposed more than ${ORGANIZE_LIMITS.newFolders} new folders. Try again with a narrower scope.`)
  if (rawMoves.length > ORGANIZE_LIMITS.moves) throw problem(422, 'plan_too_big', `The agent proposed more than ${ORGANIZE_LIMITS.moves} moves. Try again with a narrower scope.`)

  // New folders: unique refs, a real parent, no loops, within the depth and the scope, unique names beside each other.
  const fresh = new Map()
  for (const item of rawFolders) {
    const ref = typeof item?.ref === 'string' ? item.ref.trim() : ''
    const name = cleanFolderName(item?.name)
    const parent = typeof item?.parent === 'string' ? item.parent.trim() : typeof item?.parentRef === 'string' ? item.parentRef.trim() : ''
    if (!NEW_REF.test(ref) || fresh.has(ref)) { problems.push('bad_folder_ref'); continue }
    if (!name) { problems.push('bad_folder_name'); continue }
    fresh.set(ref, { ref, name, parentRef: parent })
  }
  const depthOf = new Map()
  const resolveDepth = (ref, seen = new Set()) => {
    if (depthOf.has(ref)) return depthOf.get(ref)
    const folder = fresh.get(ref)
    if (!folder || seen.has(ref)) return null
    seen.add(ref)
    let parentDepth
    if (fresh.has(folder.parentRef)) parentDepth = resolveDepth(folder.parentRef, seen)
    else if (scopeIds.has(folder.parentRef)) parentDepth = byId.get(folder.parentRef)?.depth ?? 0
    else parentDepth = null
    const depth = parentDepth === null || parentDepth === undefined ? null : parentDepth + 1
    depthOf.set(ref, depth)
    return depth
  }
  for (const ref of [...fresh.keys()]) {
    const depth = resolveDepth(ref)
    if (depth === null) { problems.push(fresh.get(ref).parentRef && fresh.has(fresh.get(ref).parentRef) ? 'folder_loop' : 'unknown_parent'); fresh.delete(ref); continue }
    if (depth > maxDepth) { problems.push('too_deep'); fresh.delete(ref) }
  }
  // a folder whose parent was dropped goes too (repeat until nothing changes)
  for (let changed = true; changed;) {
    changed = false
    for (const [ref, folder] of fresh) {
      if (folder.parentRef.startsWith('new:') && !fresh.has(folder.parentRef)) { fresh.delete(ref); problems.push('unknown_parent'); changed = true }
    }
  }
  // unique names beside each other (case-insensitive), the existing folders included
  const siblingNames = new Map()
  const nameKey = (parent, name) => `${parent}\u0000${name.toLowerCase()}`
  for (const row of tree) if (row.parentId) siblingNames.set(nameKey(row.parentId, row.name), row._id)
  for (const [ref, folder] of [...fresh]) {
    const key = nameKey(folder.parentRef, folder.name)
    if (siblingNames.has(key)) { problems.push('duplicate_name'); fresh.delete(ref); continue }
    siblingNames.set(key, ref)
  }

  // Moves: a known slate in scope, to a place in scope (or a kept new folder), somewhere it is not already.
  const slateBy = new Map(slates.map((slate) => [slate.shareId, slate]))
  const moved = new Set()
  const moves = []
  for (const item of rawMoves) {
    const shareId = typeof item?.shareId === 'string' ? item.shareId.trim() : ''
    const to = typeof item?.to === 'string' ? item.to.trim() : typeof item?.toRef === 'string' ? item.toRef.trim() : ''
    const slate = slateBy.get(shareId)
    if (!slate || moved.has(shareId)) { problems.push('unknown_slate'); continue }
    if (!(fresh.has(to) || scopeIds.has(to))) { problems.push('unknown_place'); continue }
    if (to === slate.projectId) continue
    moved.add(shareId)
    const movable = canMove(slate)
    moves.push({
      moveId: `m${moves.length + 1}`,
      shareId,
      name: slate.name,
      from: slate.projectId,
      to,
      reason: clip(item?.reason || '', ORGANIZE_LIMITS.reasonChars),
      movable,
      ...(!movable && { why: 'Only its owner or a manager can move it.' }),
    })
  }
  // A new folder that nothing goes into (and holds no new folder that something goes into) is dropped.
  const used = new Set()
  for (const move of moves) {
    for (let ref = move.to; fresh.has(ref) && !used.has(ref); ref = fresh.get(ref).parentRef) used.add(ref)
  }
  for (const ref of [...fresh.keys()]) if (!used.has(ref)) { fresh.delete(ref); problems.push('empty_folder') }
  const folders = [...fresh.values()].map((folder) => ({ ...folder, depth: depthOf.get(folder.ref) }))
    .sort((a, b) => a.depth - b.depth || a.name.localeCompare(b.name))
  return { folders, moves, problems: [...new Set(problems)] }
}

export function createProjectOrganizer({ core, stores, request, run, audit = { record: async () => null }, withTransaction = (fn) => fn(undefined), newId, now = () => new Date() }) {
  const { reorgs, projects, slates } = stores
  const record = (entry) => Promise.resolve(audit.record(entry)).catch(() => null)
  const notFound = () => problem(404, 'not_found', 'That proposal is not here any more.')

  // Whether the caller may move this slate within its project: its owner as an editor, or a manager.
  const mayMove = (who, role) => (slate) => (slate.userId === who.user._id ? projectCan(role, 'moveOwnSlates') : projectCan(role, 'moveAnySlateWithin'))

  function statusOf(row, at = now()) {
    if (row.status === 'proposed' && new Date(row.expiresAt) <= at) return 'expired'
    return row.status
  }

  function view(row, at = now()) {
    const status = statusOf(row, at)
    const undoUntil = row.applied ? new Date(new Date(row.applied.at).getTime() + ORGANIZE_LIMITS.undoDays * DAY) : null
    return {
      proposalId: row._id,
      projectId: row.driveId,
      scopeId: row.scopeId,
      status,
      instructions: row.instructions || '',
      created: new Date(row.created).toISOString(),
      expiresAt: new Date(row.expiresAt).toISOString(),
      cost: row.usage || { route: 'unmetered', micros: 0 },
      folders: row.plan.folders.map(({ ref, name, parentRef, depth }) => ({ ref, name, parentRef, depth })),
      moves: row.plan.moves.map((move) => ({ ...move })),
      ...(row.applied && {
        applied: {
          at: new Date(row.applied.at).toISOString(),
          moved: row.applied.moves.length,
          foldersMade: row.applied.createdFolderIds.length,
          folderIds: { ...(row.applied.folderIds || {}) },
          skipped: (row.applied.skipped || []).map((item) => ({ ...item })),
        },
      }),
      ...(row.undone && { undone: { at: new Date(row.undone.at).toISOString(), restored: row.undone.restored, skipped: row.undone.skipped.map((item) => ({ ...item })), foldersRemoved: row.undone.foldersRemoved } }),
      undoable: status === 'applied' && undoUntil > at,
      ...(undoUntil && { undoUntil: undoUntil.toISOString() }),
    }
  }

  async function propose(principal, projectId, { instructions = '', includeSubfolders = true } = {}) {
    const who = await core.caller(principal)
    if (who.user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to organize projects.')
    const { project: scope, drive, role } = await core.withRole(who, projectId, 'createFolder')
    const wish = typeof instructions === 'string' ? instructions.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim() : ''
    if (wish.length > ORGANIZE_LIMITS.instructions) throw problem(400, 'invalid_request', `Say how to organize it in at most ${ORGANIZE_LIMITS.instructions} characters.`)
    const at = now()
    // One proposal is drafted at a time per project (a unique index on drafting rows holds this
    // across servers); one left behind by a stopped server stops counting after a few minutes.
    const staleBefore = new Date(at.getTime() - ORGANIZE_LIMITS.draftingMinutes * 60 * 1000)
    await reorgs.updateOne({ driveId: drive._id, status: 'drafting', created: { $lt: staleBefore } }, { $set: { status: 'failed', purgeAt: new Date(at.getTime() + 7 * DAY) } })
    if (await reorgs.findOne({ driveId: drive._id, status: 'drafting' })) throw problem(409, 'organize_busy', 'The agent is already organizing this project. Try again in a moment.')
    const id = newId()
    try {
      await reorgs.insertOne({ _id: id, driveId: drive._id, scopeId: scope._id, createdBy: who.user._id, status: 'drafting', instructions: wish, created: at, expiresAt: new Date(at.getTime() + ORGANIZE_LIMITS.proposalHours * 60 * 60 * 1000), purgeAt: new Date(at.getTime() + 8 * DAY), plan: { folders: [], moves: [] } })
    } catch (error) {
      if (error?.code === 11000) throw problem(409, 'organize_busy', 'The agent is already organizing this project. Try again in a moment.')
      throw error
    }
    try {
      const tree = await core.driveTree(drive._id)
      const ids = await core.folderIds(scope._id, { nested: includeSubfolders !== false })
      const inScope = await slates.find({ projectId: { $in: ids } }, {
        projection: { _id: 1, shareId: 1, userId: 1, projectId: 1, 'options.name': 1, 'options.description': 1, 'nodes.options.text': 1 },
        sort: { lastSaved: -1 },
        limit: ORGANIZE_LIMITS.slates,
      }).toArray()
      if (inScope.length < 2) throw problem(422, 'nothing_to_organize', 'There is nothing to organize here yet: add a few slates first.')
      const managedFolders = new Set(tree.filter((row) => row.managedBy).map((row) => row._id))
      const managedSlates = new Set(inScope.filter((slate) => managedFolders.has(slate.projectId)).map((slate) => slate.shareId))
      const briefs = inScope.map((slate) => slateBrief(slate, { userId: who.user._id, managed: managedSlates.has(slate.shareId) }))
      const folderRows = tree.filter((row) => row._id !== drive._id).map((row) => ({ id: row._id, name: row.name, parent: row.parentId, ...(row.managedBy && { recipe: true }) }))
      const project = { projectId: drive._id, name: drive.name, organizing: scope._id, folders: folderRows, slates: briefs }
      let usage = { route: 'unmetered', micros: 0 }
      const response = await run(async (action) => {
        const answer = await request(organizeRequest({ project, instructions: wish }), principal)
        usage = { route: action?.route || 'unmetered', micros: Math.round(action?.spentMicros || 0) }
        return answer
      }, principal)
      if (response?.abort) throw problem(response.status || 402, response.code || 'agent_unavailable', response.abortMessage || 'The agent could not organize this project just now.')
      const slateRows = inScope.map((slate) => ({ shareId: slate.shareId, projectId: slate.projectId, userId: slate.userId, name: slate.options?.name || 'Untitled slate' }))
      const plan = validatePlan({ tree, slates: slateRows, plan: readPlan(response), scopeId: scope._id, canMove: mayMove(who, role) })
      if (!plan.moves.length) throw problem(422, 'no_plan', 'The agent found nothing to move: this project already looks organized.')
      const basis = { folders: tree.map((row) => ({ id: row._id, name: row.name, parentId: row.parentId ?? null })) }
      await reorgs.updateOne({ _id: id }, { $set: { status: 'proposed', plan: { folders: plan.folders, moves: plan.moves }, problems: plan.problems, basis, usage } })
      return view(await reorgs.findOne({ _id: id }))
    } catch (error) {
      await reorgs.updateOne({ _id: id }, { $set: { status: 'failed', purgeAt: new Date(at.getTime() + 7 * DAY) } })
      throw error
    }
  }

  async function load(principal, proposalId, need = 'open') {
    if (typeof proposalId !== 'string' || !proposalId) throw notFound()
    const row = await reorgs.findOne({ _id: proposalId })
    if (!row || row.status === 'drafting' || row.status === 'failed') throw notFound()
    const who = await core.caller(principal)
    let access
    try {
      access = await core.withRole(who, row.driveId, need)
    } catch (error) {
      if (error?.status === 404) throw notFound()
      throw error
    }
    return { row, who, ...access }
  }

  async function get(principal, projectId, { proposalId = null } = {}) {
    if (proposalId) {
      const { row } = await load(principal, proposalId)
      if (projectId && row.driveId !== projectId && row.scopeId !== projectId) {
        const who = await core.caller(principal)
        const { drive } = await core.withRole(who, projectId, 'open')
        if (drive._id !== row.driveId) throw notFound()
      }
      return { proposals: [view(row)] }
    }
    const who = await core.caller(principal)
    const { drive } = await core.withRole(who, projectId, 'open')
    const rows = await reorgs.find({ driveId: drive._id, status: { $in: ['proposed', 'applied', 'undone', 'discarded'] } }, { sort: { created: -1 }, limit: ORGANIZE_LIMITS.history }).toArray()
    return { proposals: rows.map((row) => view(row)) }
  }

  // accept: 'all', or { moveIds: [...] } (none: the proposal is discarded).
  async function apply(principal, proposalId, { accept = 'all' } = {}) {
    const { row, who, drive, role } = await load(principal, proposalId, 'createFolder')
    const at = now()
    const status = statusOf(row, at)
    if (status === 'expired') throw problem(409, 'proposal_expired', 'This proposal expired. Ask the agent again.')
    if (status !== 'proposed') throw problem(409, 'proposal_closed', 'This proposal was already kept or discarded.')
    const wanted = accept === 'all' ? null : new Set(Array.isArray(accept?.moveIds) ? accept.moveIds : [])
    if (wanted && !Array.isArray(accept?.moveIds)) throw problem(400, 'invalid_request', 'accept is "all" or { moveIds }.')
    const kept = row.plan.moves.filter((move) => move.movable && (!wanted || wanted.has(move.moveId)))
    if (!kept.length) {
      const closed = await reorgs.updateOne({ _id: row._id, status: 'proposed' }, { $set: { status: 'discarded', discardedAt: at, purgeAt: new Date(at.getTime() + 7 * DAY) } })
      if (closed && closed.matchedCount === 0) throw problem(409, 'proposal_closed', 'This proposal was already kept or discarded.')
      return view(await reorgs.findOne({ _id: row._id }), at)
    }
    // Claim the proposal first, so two people keeping it at once cannot both apply it.
    const claimed = await reorgs.updateOne({ _id: row._id, status: 'proposed' }, { $set: { status: 'applying' } })
    if (claimed && claimed.matchedCount === 0) throw problem(409, 'proposal_closed', 'This proposal was already kept or discarded.')
    const skipped = []
    const createdFolderIds = []
    const folderIds = {}
    const done = []
    try {
      const tree = await core.driveTree(drive._id)
      const inDrive = new Set(tree.map((item) => item._id))
      const current = await slates.find({ shareId: { $in: kept.map((move) => move.shareId) } }, { projection: { _id: 1, shareId: 1, userId: 1, projectId: 1, 'options.name': 1 } }).toArray()
      const byShare = new Map(current.map((slate) => [slate.shareId, slate]))
      const canMove = mayMove(who, role)
      const ready = []
      for (const move of kept) {
        const slate = byShare.get(move.shareId)
        if (!slate || slate.projectId !== move.from) { skipped.push({ shareId: move.shareId, code: 'slate_changed' }); continue }
        if (!canMove(slate)) { skipped.push({ shareId: move.shareId, code: 'forbidden' }); continue }
        if (!move.to.startsWith('new:') && !inDrive.has(move.to)) { skipped.push({ shareId: move.shareId, code: 'folder_gone' }); continue }
        ready.push({ move, slate })
      }
      // Only the new folders a kept move needs, parents first (core.create checks the depth and logs each one).
      const needed = new Set()
      const byRef = new Map(row.plan.folders.map((folder) => [folder.ref, folder]))
      for (const { move } of ready) for (let ref = move.to; byRef.has(ref) && !needed.has(ref); ref = byRef.get(ref).parentRef) needed.add(ref)
      const order = row.plan.folders.filter((folder) => needed.has(folder.ref)).sort((a, b) => a.depth - b.depth)
      for (const folder of order) {
        const parentId = folder.parentRef.startsWith('new:') ? folderIds[folder.parentRef] : folder.parentRef
        if (!parentId || (!inDrive.has(parentId) && !createdFolderIds.includes(parentId))) continue
        const made = await core.create(principal, { name: folder.name, parentId })
        folderIds[folder.ref] = made.projectId
        createdFolderIds.push(made.projectId)
      }
      await withTransaction(async (session) => {
        for (const { move, slate } of ready) {
          const to = move.to.startsWith('new:') ? folderIds[move.to] : move.to
          if (!to) { skipped.push({ shareId: move.shareId, code: 'folder_gone' }); continue }
          const result = await slates.updateOne({ _id: slate._id, projectId: move.from }, { $set: { projectId: to }, $inc: { sharingRevision: 1 } }, { session })
          if (result && result.matchedCount === 0) { skipped.push({ shareId: move.shareId, code: 'slate_changed' }); continue }
          done.push({ shareId: move.shareId, from: move.from, to })
        }
      })
    } catch (error) {
      await reorgs.updateOne({ _id: row._id, status: 'applying' }, { $set: { status: 'proposed' } })
      throw error
    }
    await reorgs.updateOne({ _id: row._id }, {
      $set: {
        status: 'applied',
        applied: { at, by: who.user._id, createdFolderIds, folderIds, moves: done, skipped },
        purgeAt: new Date(at.getTime() + 90 * DAY),
      },
    })
    await record({
      action: 'project.reorganized',
      target: { type: 'project', id: drive._id, name: drive.name },
      ...(drive.orgId && { orgId: drive.orgId }),
      details: { projectId: drive._id, count: done.length, mode: `${createdFolderIds.length} new folders` },
    })
    return view(await reorgs.findOne({ _id: row._id }), at)
  }

  // Put back what a kept proposal moved: each slate that is still where it was put goes back where it
  // was (a slate someone moved since stays), and each folder the proposal made goes if it is empty now.
  async function undo(principal, proposalId) {
    const { row, who, drive, role } = await load(principal, proposalId, 'createFolder')
    const at = now()
    if (row.status !== 'applied') throw problem(409, 'not_applied', 'Only a kept proposal can be undone, once.')
    if (new Date(row.applied.at).getTime() + ORGANIZE_LIMITS.undoDays * DAY <= at.getTime()) throw problem(409, 'undo_expired', `A reorganize can be undone for ${ORGANIZE_LIMITS.undoDays} days.`)
    const claimed = await reorgs.updateOne({ _id: row._id, status: 'applied' }, { $set: { status: 'undoing' } })
    if (claimed && claimed.matchedCount === 0) throw problem(409, 'not_applied', 'Only a kept proposal can be undone, once.')
    const skipped = []
    let restored = 0
    let foldersRemoved = 0
    try {
      const tree = await core.driveTree(drive._id)
      const inDrive = new Set(tree.map((item) => item._id))
      const current = await slates.find({ shareId: { $in: row.applied.moves.map((move) => move.shareId) } }, { projection: { _id: 1, shareId: 1, userId: 1, projectId: 1 } }).toArray()
      const byShare = new Map(current.map((slate) => [slate.shareId, slate]))
      const canMove = mayMove(who, role)
      await withTransaction(async (session) => {
        for (const move of row.applied.moves) {
          const slate = byShare.get(move.shareId)
          if (!slate || slate.projectId !== move.to) { skipped.push({ shareId: move.shareId, code: 'moved_since' }); continue }
          if (!canMove(slate)) { skipped.push({ shareId: move.shareId, code: 'forbidden' }); continue }
          // its old folder was deleted since: it goes to the project itself
          const back = inDrive.has(move.from) ? move.from : drive._id
          const result = await slates.updateOne({ _id: slate._id, projectId: move.to }, { $set: { projectId: back }, $inc: { sharingRevision: 1 } }, { session })
          if (result && result.matchedCount === 0) { skipped.push({ shareId: move.shareId, code: 'moved_since' }); continue }
          restored += 1
        }
      })
      // the folders it made, deepest first, while empty
      const made = new Set(row.applied.createdFolderIds)
      const rows = tree.filter((item) => made.has(item._id)).sort((a, b) => (b.depth || 0) - (a.depth || 0))
      for (const folder of rows) {
        const hasSlates = await slates.countDocuments({ projectId: folder._id })
        const hasFolders = await projects.countDocuments({ parentId: folder._id })
        if (hasSlates || hasFolders) continue
        const gone = await projects.deleteOne({ _id: folder._id, rootId: drive._id })
        if (gone?.deletedCount) {
          foldersRemoved += 1
          await record({ action: 'project.folder_deleted', target: { type: 'project', id: folder._id, name: folder.name }, ...(drive.orgId && { orgId: drive.orgId }), details: { projectId: drive._id, count: 0 } })
        }
      }
    } catch (error) {
      await reorgs.updateOne({ _id: row._id, status: 'undoing' }, { $set: { status: 'applied' } })
      throw error
    }
    await reorgs.updateOne({ _id: row._id }, { $set: { status: 'undone', undone: { at, by: who.user._id, restored, skipped, foldersRemoved } } })
    await record({
      action: 'project.reorganize_undone',
      target: { type: 'project', id: drive._id, name: drive.name },
      ...(drive.orgId && { orgId: drive.orgId }),
      details: { projectId: drive._id, count: restored },
    })
    return view(await reorgs.findOne({ _id: row._id }), at)
  }

  return Object.freeze({ propose, get, apply, undo, view })
}

/** Whether role may ask for a proposal at all (the page's button). */
export const mayOrganize = (role) => atLeast(role, 'editor')
