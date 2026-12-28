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
import { madeThrough } from '../connections/connection-id.mjs'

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

/** What the model reads of a slate: never more than these few fields (fewer for a large project, fitBriefs). */
export function slateBrief(slate, { userId, managed = false, noteTitles = ORGANIZE_LIMITS.noteTitles, descriptionChars = ORGANIZE_LIMITS.descriptionChars } = {}) {
  const titles = []
  for (const node of noteTitles > 0 && Array.isArray(slate.nodes) ? slate.nodes : []) {
    const text = clip(node?.options?.text, ORGANIZE_LIMITS.noteTitleChars)
    if (text && !titles.includes(text)) titles.push(text)
    if (titles.length >= noteTitles) break
  }
  return {
    shareId: slate.shareId,
    name: clip(slate.options?.name || 'Untitled slate', 120),
    ...(descriptionChars > 0 && slate.options?.description && { description: clip(slate.options.description, descriptionChars) }),
    ...(titles.length && { notes: titles }),
    folder: slate.projectId,
    ...(slate.userId === userId && { yours: true }),
    ...(managed && { recipe: true }),
  }
}

// How much of a project the agent reads, so one request stays near what its estimate says. The
// slates' briefs (as JSON) are kept within maxChars (about 25k tokens): a large project's slates are
// read with less of each (3 note titles and a short description, then names only), and past that only
// the most recently saved that fit. One estimate unit per charsPerUnit of briefs.
export const ORGANIZE_INPUT = Object.freeze({ maxChars: 96000, charsPerUnit: 24000 })
export const BRIEF_DETAILS = Object.freeze([
  Object.freeze({ detail: 'full', noteTitles: ORGANIZE_LIMITS.noteTitles, descriptionChars: ORGANIZE_LIMITS.descriptionChars }),
  Object.freeze({ detail: 'short', noteTitles: 3, descriptionChars: 120 }),
  Object.freeze({ detail: 'names', noteTitles: 0, descriptionChars: 0 }),
])

/**
 * The briefs the agent reads, within the input budget. Pure.
 *   slates     the slates in scope, most recently saved first
 *   total      how many slates the scope holds (it may hold more than were read)
 * → { briefs, detail: 'full'|'short'|'names', considered, total, chars, units }
 */
export function fitBriefs(slates, { userId, managedOf = () => false, total = slates.length, maxChars = ORGANIZE_INPUT.maxChars } = {}) {
  const sized = (briefs) => JSON.stringify(briefs).length
  let briefs = []
  for (const level of BRIEF_DETAILS) {
    briefs = slates.map((slate) => slateBrief(slate, { userId, managed: managedOf(slate), noteTitles: level.noteTitles, descriptionChars: level.descriptionChars }))
    const chars = sized(briefs)
    if (chars <= maxChars) return { briefs, detail: level.detail, considered: briefs.length, total: Math.max(total, briefs.length), chars, units: unitsOf(chars) }
  }
  // names only and still too long: the most recently saved that fit
  const kept = []
  let chars = 2
  for (const brief of briefs) {
    const size = JSON.stringify(brief).length + 1
    if (chars + size > maxChars) break
    kept.push(brief)
    chars += size
  }
  return { briefs: kept, detail: 'names', considered: kept.length, total: Math.max(total, slates.length), chars, units: unitsOf(chars) }
}
const unitsOf = (chars) => Math.max(1, Math.ceil(chars / ORGANIZE_INPUT.charsPerUnit))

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

// A keep or an undo that stopped part way (a server stopped, a crash) is settled after this long:
// what the slates show wins (organizer.settle).
export const ORGANIZE_STALE_MINUTES = 10

export function createProjectOrganizer({ core, stores, request, run, estimateMicros = () => null, audit = { record: async () => null }, withTransaction = (fn) => fn(undefined), newId, now = () => new Date() }) {
  const { reorgs, projects, slates } = stores
  const record = (entry) => Promise.resolve(audit.record(entry)).catch(() => null)
  const notFound = () => problem(404, 'not_found', 'That proposal is not here any more.')

  // Whether the caller may move this slate within its project: its owner as an editor, or a manager.
  const mayMove = (who, role) => (slate) => (slate.userId === who.user._id ? projectCan(role, 'moveOwnSlates') : projectCan(role, 'moveAnySlateWithin'))
  // The folders a keep made: { ref: { id, name } } (rows from before names were kept hold ids).
  const madeOf = (row) => Object.fromEntries(Object.entries(row?.made || {}).map(([ref, item]) => [ref, typeof item === 'string' ? { id: item, name: null } : item]))
  const idsOf = (made) => Object.fromEntries(Object.entries(made).map(([ref, item]) => [ref, item.id]))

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
      ...(row.read && { read: { ...row.read } }),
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
      ...(row.undone && {
        undone: {
          at: new Date(row.undone.at).toISOString(),
          restored: row.undone.restored,
          skipped: row.undone.skipped.map((item) => ({ ...item })),
          foldersRemoved: row.undone.foldersRemoved,
          ...(row.undone.foldersLeft && { foldersLeft: row.undone.foldersLeft }),
        },
      }),
      undoable: status === 'applied' && undoUntil > at,
      ...(undoUntil && { undoUntil: undoUntil.toISOString() }),
    }
  }

  // What the agent would read of a scope (a project or folder, with its folders unless not nested),
  // within the input budget.
  async function readScope(who, scope, tree, { nested = true } = {}) {
    const ids = await core.folderIds(scope._id, { nested })
    const selector = await core.listed(who, ids)
    const inScope = await slates.find(selector, {
      projection: { _id: 1, shareId: 1, userId: 1, projectId: 1, 'options.name': 1, 'options.description': 1, 'nodes.options.text': 1 },
      sort: { lastSaved: -1 },
      limit: ORGANIZE_LIMITS.slates,
    }).toArray()
    const total = await slates.countDocuments(selector)
    const managedFolders = new Set(tree.filter((row) => row.managedBy).map((row) => row._id))
    const fitted = fitBriefs(inScope, { userId: who.user._id, managedOf: (slate) => managedFolders.has(slate.projectId), total })
    const read = new Set(fitted.briefs.map((brief) => brief.shareId))
    return { ...fitted, slates: inScope.filter((slate) => read.has(slate.shareId)) }
  }
  const readWords = ({ detail, considered, total, units }) => ({ detail, considered, total, units })

  /**
   * What asking the agent would read and cost, before anything runs (the dialog's cost line).
   * → { slates, considered, detail, units, estimateMicros? }   estimateMicros: none where nothing is metered
   */
  async function estimate(principal, projectId, { includeSubfolders = true } = {}) {
    const who = await core.caller(principal)
    const { project: scope, drive } = await core.withRole(who, projectId, 'open')
    const tree = await core.driveTree(drive._id)
    const fitted = await readScope(who, scope, tree, { nested: includeSubfolders !== false })
    const micros = estimateMicros(fitted.units)
    return { slates: fitted.total, considered: fitted.considered, detail: fitted.detail, units: fitted.units, ...(Number.isFinite(micros) && { estimateMicros: Math.round(micros) }) }
  }

  // tokenId: the connected app that asked, if one did (connections/forget.mjs takes it back when the app is disconnected).
  // requestKey/requestBy/fingerprint: the registry's idempotency key, whose it is and what it asked.
  // An answer that could not become a proposal (nothing to move, a plan too big) costs the person nothing. It is kept
  // under that key, so a retry with the same key answers the same without asking the agent again (the registry gives a
  // key back when the action fails).
  async function propose(principal, projectId, { instructions = '', includeSubfolders = true, requestKey = null, fingerprint = null } = {}) {
    const who = await core.caller(principal)
    if (who.user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to organize projects.')
    const { project: scope, drive, role } = await core.withRole(who, projectId, 'createFolder')
    const wish = typeof instructions === 'string' ? instructions.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim() : ''
    if (wish.length > ORGANIZE_LIMITS.instructions) throw problem(400, 'invalid_request', `Say how to organize it in at most ${ORGANIZE_LIMITS.instructions} characters.`)
    const requestBy = principal?.tokenId || principal?.userId || who.user._id
    if (requestKey) {
      const earlier = await reorgs.findOne({ driveId: drive._id, requestKey, requestBy, status: 'failed' })
      if (earlier?.outcome) {
        if (fingerprint && earlier.fingerprint && earlier.fingerprint !== fingerprint) throw problem(409, 'idempotency_conflict', 'That key belongs to a different request. Use a new key.')
        throw problem(earlier.outcome.status, earlier.outcome.code, earlier.outcome.message, { details: { replayed: true } })
      }
    }
    const at = now()
    // One proposal is drafted at a time per project (a unique index on drafting rows holds this
    // across servers); one left behind by a stopped server stops counting after a few minutes.
    const staleBefore = new Date(at.getTime() - ORGANIZE_LIMITS.draftingMinutes * 60 * 1000)
    await reorgs.updateOne({ driveId: drive._id, status: 'drafting', created: { $lt: staleBefore } }, { $set: { status: 'failed', purgeAt: new Date(at.getTime() + 7 * DAY) } })
    if (await reorgs.findOne({ driveId: drive._id, status: 'drafting' })) throw problem(409, 'organize_busy', 'The agent is already organizing this project. Try again in a moment.')
    const id = newId()
    try {
      await reorgs.insertOne({ _id: id, driveId: drive._id, scopeId: scope._id, createdBy: who.user._id, ...madeThrough(principal), status: 'drafting', instructions: wish, created: at, expiresAt: new Date(at.getTime() + ORGANIZE_LIMITS.proposalHours * 60 * 60 * 1000), purgeAt: new Date(at.getTime() + 8 * DAY), plan: { folders: [], moves: [] } })
    } catch (error) {
      if (error?.code === 11000) throw problem(409, 'organize_busy', 'The agent is already organizing this project. Try again in a moment.')
      throw error
    }
    let usage = null
    let answered = false
    let read = null
    try {
      const tree = await core.driveTree(drive._id)
      const fitted = await readScope(who, scope, tree, { nested: includeSubfolders !== false })
      if (fitted.total < 2) throw problem(422, 'nothing_to_organize', 'There is nothing to organize here yet: add a few slates first.')
      read = readWords(fitted)
      const folderRows = tree.filter((row) => row._id !== drive._id).map((row) => ({ id: row._id, name: row.name, parent: row.parentId, ...(row.managedBy && { recipe: true }) }))
      const project = { projectId: drive._id, name: drive.name, organizing: scope._id, folders: folderRows, slates: fitted.briefs }
      const slateRows = fitted.slates.map((slate) => ({ shareId: slate.shareId, projectId: slate.projectId, userId: slate.userId, name: slate.options?.name || 'Untitled slate' }))
      // The answer is read inside the metered request: one with nothing to propose fails there, so it costs the person
      // nothing (metering/context.mjs allOrNothing) and says so.
      let plan = null
      const response = await run(async (action) => {
        const answer = await request(organizeRequest({ project, instructions: wish }), principal)
        if (answer?.abort) return answer
        answered = true
        plan = validatePlan({ tree, slates: slateRows, plan: readPlan(answer), scopeId: scope._id, canMove: mayMove(who, role) })
        if (!plan.moves.length) throw problem(422, 'no_plan', 'The agent found nothing to move: this project already looks organized.')
        usage = { route: action?.route || 'unmetered', micros: Math.round(action?.spentMicros || 0) }
        return answer
      }, principal, { units: fitted.units })
      if (response?.abort) throw problem(response.status || 402, response.code || 'agent_unavailable', response.abortMessage || 'The agent could not organize this project just now.')
      const basis = { folders: tree.map((row) => ({ id: row._id, name: row.name, parentId: row.parentId ?? null })) }
      await reorgs.updateOne({ _id: id }, { $set: { status: 'proposed', plan: { folders: plan.folders, moves: plan.moves }, problems: plan.problems, basis, usage: usage || { route: 'unmetered', micros: 0 }, read } })
      return view(await reorgs.findOne({ _id: id }))
    } catch (error) {
      // answered, but no proposal: kept under the request's key (a 4xx the caller reads as it is)
      const keep = answered && requestKey && Number.isInteger(error?.status) && error.status >= 400 && error.status < 500 && typeof error.code === 'string'
      await reorgs.updateOne({ _id: id }, {
        $set: {
          status: 'failed',
          purgeAt: new Date(at.getTime() + 7 * DAY),
          ...(usage && { usage }),
          ...(read && { read }),
          ...(keep && { requestKey, requestBy, ...(fingerprint && { fingerprint }), outcome: { status: error.status, code: error.code, message: error.message } }),
        },
      })
      throw error
    }
  }

  // A keep or undo left part way by a server that stopped: after ORGANIZE_STALE_MINUTES, what the
  // slates show wins. A keep whose moves landed is kept (applied, so it can be undone); one whose
  // moves did not is a proposal again (the folders it made are kept on it and used again). An undo
  // goes back to kept: undoing again puts back what is still where it was put.
  async function settle(row, at = now()) {
    if (!row || (row.status !== 'applying' && row.status !== 'undoing')) return row
    const since = new Date(row.busy?.since || row.created)
    if (at.getTime() - since.getTime() < ORGANIZE_STALE_MINUTES * 60 * 1000) return row
    if (row.status === 'undoing') {
      await reorgs.updateOne({ _id: row._id, status: 'undoing' }, { $set: { status: 'applied' }, $unset: { busy: '' } })
      return reorgs.findOne({ _id: row._id })
    }
    const planned = Array.isArray(row.busy?.moves) ? row.busy.moves : []
    const current = planned.length ? await slates.find({ shareId: { $in: planned.map((move) => move.shareId) } }, { projection: { shareId: 1, projectId: 1 } }).toArray() : []
    const where = new Map(current.map((slate) => [slate.shareId, slate.projectId]))
    const moves = planned.filter((move) => where.get(move.shareId) === move.to).map(({ shareId, from, to }) => ({ shareId, from, to }))
    const made = madeOf(row)
    if (moves.length) {
      await reorgs.updateOne({ _id: row._id, status: 'applying' }, {
        $set: {
          status: 'applied',
          applied: { at: since, by: row.busy?.by || row.createdBy, createdFolderIds: Object.values(made).map((item) => item.id), folderIds: idsOf(made), moves, skipped: [], settled: true },
          purgeAt: new Date(since.getTime() + 90 * DAY),
        },
        $unset: { busy: '' },
      })
    } else {
      await reorgs.updateOne({ _id: row._id, status: 'applying' }, { $set: { status: 'proposed' }, $unset: { busy: '' } })
    }
    return reorgs.findOne({ _id: row._id })
  }

  async function load(principal, proposalId, need = 'open') {
    if (typeof proposalId !== 'string' || !proposalId) throw notFound()
    const found = await reorgs.findOne({ _id: proposalId })
    if (!found || found.status === 'drafting' || found.status === 'failed') throw notFound()
    const who = await core.caller(principal)
    let access
    try {
      access = await core.withRole(who, found.driveId, need)
    } catch (error) {
      if (error?.status === 404) throw notFound()
      throw error
    }
    const row = await settle(found)
    return { row, who, ...access }
  }

  // A proposal as this person is told it: only the slates a list of the project gives them now (core.listed), and their own.
  // What it was made from may be shut for them, or was since; a slate that is gone is named to nobody.
  async function toldTo(who, driveId, answer) {
    const skipped = [answer.applied?.skipped, answer.undone?.skipped].filter(Boolean)
    const named = [...new Set([...answer.moves, ...skipped.flat()].map((item) => item.shareId))]
    if (!named.length) return answer
    const theirs = await core.listed(who, await core.folderIds(driveId, { nested: true }))
    const rows = await slates.find({ shareId: { $in: named }, $or: [theirs, { userId: who.user._id }] }, { projection: { shareId: 1 } }).toArray()
    const given = new Set(rows.map((row) => row.shareId))
    if (named.every((shareId) => given.has(shareId))) return answer
    const only = (list) => list.filter((item) => given.has(item.shareId))
    const moves = only(answer.moves)
    // a new folder only what is left goes in, or that holds one of those
    const byRef = new Map(answer.folders.map((folder) => [folder.ref, folder]))
    const used = new Set()
    for (const move of moves) for (let ref = move.to; byRef.has(ref) && !used.has(ref); ref = byRef.get(ref).parentRef) used.add(ref)
    return {
      ...answer, moves, folders: answer.folders.filter((folder) => used.has(folder.ref)),
      ...(answer.applied && { applied: { ...answer.applied, skipped: only(answer.applied.skipped) } }),
      ...(answer.undone && { undone: { ...answer.undone, skipped: only(answer.undone.skipped) } }),
    }
  }

  // A proposal as the caller may keep it: movable for them, not for whoever proposed it.
  async function forCaller(answer, who, role) {
    if (answer.status !== 'proposed' || !answer.moves.length) return answer
    const owners = new Map((await slates.find({ shareId: { $in: answer.moves.map((move) => move.shareId) } }, { projection: { shareId: 1, userId: 1 } }).toArray()).map((slate) => [slate.shareId, slate.userId]))
    const canMove = mayMove(who, role)
    return {
      ...answer,
      moves: answer.moves.map(({ why, ...move }) => {
        const movable = owners.has(move.shareId) && canMove({ userId: owners.get(move.shareId) })
        return { ...move, movable, ...(!movable && { why: 'Only its owner or a manager can move it.' }) }
      }),
    }
  }

  async function get(principal, projectId, { proposalId = null, estimate: withEstimate = false } = {}) {
    if (proposalId) {
      const { row, who, role } = await load(principal, proposalId)
      if (projectId && row.driveId !== projectId && row.scopeId !== projectId) {
        const { drive } = await core.withRole(who, projectId, 'open')
        if (drive._id !== row.driveId) throw notFound()
      }
      return { proposals: [await forCaller(await toldTo(who, row.driveId, view(row)), who, role)] }
    }
    const who = await core.caller(principal)
    const { drive } = await core.withRole(who, projectId, 'open')
    for (const busy of await reorgs.find({ driveId: drive._id, status: { $in: ['applying', 'undoing'] } }, { limit: ORGANIZE_LIMITS.history }).toArray()) await settle(busy)
    const rows = await reorgs.find({ driveId: drive._id, status: { $in: ['proposed', 'applying', 'applied', 'undoing', 'undone', 'discarded'] } }, { sort: { created: -1 }, limit: ORGANIZE_LIMITS.history }).toArray()
    return { proposals: await Promise.all(rows.map((row) => toldTo(who, drive._id, view(row)))), ...(withEstimate && { estimate: await estimate(principal, projectId) }) }
  }

  // Take away folders a keep made, deepest first, each only while it is empty and still has the name
  // it was made with (a folder someone renamed is theirs now). Through the projects core, so the role
  // rules hold (a manager deletes folders) and the log records each. → { removed, left: [id] }
  async function removeMadeFolders(principal, driveId, made) {
    const items = Object.values(made)
    if (!items.length) return { removed: 0, left: [] }
    const nameOf = new Map(items.map((item) => [item.id, item.name]))
    const tree = await core.driveTree(driveId)
    const rows = tree.filter((item) => nameOf.has(item._id)).sort((a, b) => (b.depth || 0) - (a.depth || 0))
    let removed = 0
    const left = []
    for (const folder of rows) {
      const madeAs = nameOf.get(folder._id)
      if (madeAs && madeAs !== folder.name) { left.push(folder._id); continue }
      if (await slates.countDocuments({ projectId: folder._id }) || await projects.countDocuments({ parentId: folder._id })) { left.push(folder._id); continue }
      try {
        const out = await core.remove(principal, folder._id, { onlyIfEmpty: true })
        if (out?.deleted) removed += 1
        else left.push(folder._id)
      } catch {
        left.push(folder._id)
      }
    }
    return { removed, left }
  }

  // accept: 'all', or { moveIds: [...] } (none: the proposal is discarded).
  async function apply(principal, proposalId, { accept = 'all' } = {}) {
    const { row, who, drive, role } = await load(principal, proposalId, 'createFolder')
    const at = now()
    const status = statusOf(row, at)
    if (status === 'expired') throw problem(409, 'proposal_expired', 'This proposal expired. Ask the agent again.')
    if (status === 'applying') throw problem(409, 'proposal_busy', 'This proposal is being kept right now.')
    if (status !== 'proposed') throw problem(409, 'proposal_closed', 'This proposal was already kept or discarded.')
    const wanted = accept === 'all' ? null : new Set(Array.isArray(accept?.moveIds) ? accept.moveIds : [])
    if (wanted && !Array.isArray(accept?.moveIds)) throw problem(400, 'invalid_request', 'accept is "all" or { moveIds }.')
    // movable was worked out for whoever proposed it: whoever keeps it may move more (a manager keeping
    // an editor's proposal) or less, so it is worked out again below for them
    const told = new Set((await toldTo(who, drive._id, view(row, at))).moves.map((move) => move.moveId))
    const kept = row.plan.moves.filter((move) => (!wanted || wanted.has(move.moveId)) && told.has(move.moveId))
    // (one they were told nothing of is not theirs to close either)
    if (!kept.length && !(wanted && !wanted.size)) throw problem(409, 'nothing_to_move', 'There is nothing in this proposal for you to move.')
    if (!kept.length) {
      const closed = await reorgs.updateOne({ _id: row._id, status: 'proposed' }, { $set: { status: 'discarded', discardedAt: at, purgeAt: new Date(at.getTime() + 7 * DAY) } })
      if (closed && closed.matchedCount === 0) throw problem(409, 'proposal_closed', 'This proposal was already kept or discarded.')
      return toldTo(who, drive._id, view(await reorgs.findOne({ _id: row._id }), at))
    }
    // Claim the proposal first, so two people keeping it at once cannot both apply it. From here on
    // the row says what this keep has done (busy, made), so a keep that stops part way is settled
    // from it (settle) and kept long enough for that.
    const claimed = await reorgs.updateOne({ _id: row._id, status: 'proposed' }, { $set: { status: 'applying', busy: { since: at, by: who.user._id }, purgeAt: new Date(at.getTime() + 90 * DAY) } })
    if (claimed && claimed.matchedCount === 0) throw problem(409, 'proposal_closed', 'This proposal was already kept or discarded.')
    const skipped = []
    let done = []
    let made = madeOf(row)
    try {
      const tree = await core.driveTree(drive._id)
      const inDrive = new Set(tree.map((item) => item._id))
      // folders an earlier try made and could not take away are used again, while they are still here
      made = Object.fromEntries(Object.entries(made).filter(([, item]) => inDrive.has(item.id)))
      const current = await slates.find({ shareId: { $in: kept.map((move) => move.shareId) } }, { projection: { _id: 1, shareId: 1, userId: 1, projectId: 1, 'options.name': 1 } }).toArray()
      const byShare = new Map(current.map((slate) => [slate.shareId, slate]))
      const canMove = mayMove(who, role)
      const ready = []
      for (const move of kept) {
        const slate = byShare.get(move.shareId)
        if (!slate || slate.projectId !== move.from) { skipped.push({ shareId: move.shareId, code: 'slate_changed' }); continue }
        if (!canMove(slate)) { if (move.movable || wanted) skipped.push({ shareId: move.shareId, code: 'forbidden' }); continue }
        if (!move.to.startsWith('new:') && !inDrive.has(move.to)) { skipped.push({ shareId: move.shareId, code: 'folder_gone' }); continue }
        ready.push({ move, slate })
      }
      // Only the new folders a kept move needs, parents first (core.create checks the depth and logs
      // each one); each is written to the row as it is made.
      const needed = new Set()
      const byRef = new Map(row.plan.folders.map((folder) => [folder.ref, folder]))
      for (const { move } of ready) for (let ref = move.to; byRef.has(ref) && !needed.has(ref); ref = byRef.get(ref).parentRef) needed.add(ref)
      const order = row.plan.folders.filter((folder) => needed.has(folder.ref)).sort((a, b) => a.depth - b.depth)
      for (const folder of order) {
        if (made[folder.ref]) continue
        const parentId = folder.parentRef.startsWith('new:') ? made[folder.parentRef]?.id : folder.parentRef
        if (!parentId || !inDrive.has(parentId)) continue
        const out = await core.create(principal, { name: folder.name, parentId })
        made = { ...made, [folder.ref]: { id: out.projectId, name: out.name ?? folder.name } }
        inDrive.add(out.projectId)
        await reorgs.updateOne({ _id: row._id }, { $set: { made } })
      }
      const planned = []
      for (const { move, slate } of ready) {
        const to = move.to.startsWith('new:') ? made[move.to]?.id : move.to
        if (!to) { skipped.push({ shareId: move.shareId, code: 'folder_gone' }); continue }
        planned.push({ shareId: move.shareId, slateId: slate._id, from: move.from, to })
      }
      await reorgs.updateOne({ _id: row._id }, { $set: { 'busy.moves': planned.map(({ shareId, from, to }) => ({ shareId, from, to })) } })
      // The driver runs this again on a passing error: each try starts its tallies afresh.
      let changed = []
      await withTransaction(async (session) => {
        done = []
        changed = []
        for (const move of planned) {
          const result = await slates.updateOne({ _id: move.slateId, projectId: move.from }, { $set: { projectId: move.to }, $inc: { sharingRevision: 1 } }, { session })
          if (result && result.matchedCount === 0) { changed.push({ shareId: move.shareId, code: 'slate_changed' }); continue }
          done.push({ shareId: move.shareId, from: move.from, to: move.to })
        }
      })
      skipped.push(...changed)
    } catch (error) {
      // nothing moved (the moves are one transaction): the folders this keep made go while empty;
      // any that cannot (a role that may not delete folders) stay on the proposal for the next try
      const { left } = await removeMadeFolders(principal, drive._id, made).catch(() => ({ left: Object.values(made).map((item) => item.id) }))
      const still = Object.fromEntries(Object.entries(made).filter(([, item]) => left.includes(item.id)))
      await reorgs.updateOne({ _id: row._id, status: 'applying' }, { $set: { status: 'proposed', made: still }, $unset: { busy: '' } })
      throw error
    }
    await reorgs.updateOne({ _id: row._id }, {
      $set: {
        status: 'applied',
        applied: { at, by: who.user._id, createdFolderIds: Object.values(made).map((item) => item.id), folderIds: idsOf(made), moves: done, skipped },
        made,
        purgeAt: new Date(at.getTime() + 90 * DAY),
      },
      $unset: { busy: '' },
    })
    await record({
      action: 'project.reorganized',
      target: { type: 'project', id: drive._id, name: drive.name },
      ...(drive.orgId && { orgId: drive.orgId }),
      details: { projectId: drive._id, count: done.length, mode: `${Object.keys(made).length} new folders` },
    })
    return toldTo(who, drive._id, view(await reorgs.findOne({ _id: row._id }), at))
  }

  // Put back what a kept proposal moved: each slate that is still where it was put goes back where it
  // was (a slate someone moved since stays), and each folder the proposal made goes if it is empty now
  // and still has its name, through the projects core (a manager deletes folders; for anyone else the
  // empty folders stay, counted in undone.foldersLeft).
  async function undo(principal, proposalId) {
    const { row, who, drive, role } = await load(principal, proposalId, 'createFolder')
    const at = now()
    if (row.status === 'undoing') throw problem(409, 'proposal_busy', 'This reorganize is being undone right now.')
    if (row.status !== 'applied') throw problem(409, 'not_applied', 'Only a kept proposal can be undone, once.')
    if (new Date(row.applied.at).getTime() + ORGANIZE_LIMITS.undoDays * DAY <= at.getTime()) throw problem(409, 'undo_expired', `A reorganize can be undone for ${ORGANIZE_LIMITS.undoDays} days.`)
    const claimed = await reorgs.updateOne({ _id: row._id, status: 'applied' }, { $set: { status: 'undoing', busy: { since: at, by: who.user._id } } })
    if (claimed && claimed.matchedCount === 0) throw problem(409, 'not_applied', 'Only a kept proposal can be undone, once.')
    const skipped = []
    let restored = 0
    let foldersRemoved = 0
    let foldersLeft = 0
    try {
      const tree = await core.driveTree(drive._id)
      const inDrive = new Set(tree.map((item) => item._id))
      const current = await slates.find({ shareId: { $in: row.applied.moves.map((move) => move.shareId) } }, { projection: { _id: 1, shareId: 1, userId: 1, projectId: 1 } }).toArray()
      const byShare = new Map(current.map((slate) => [slate.shareId, slate]))
      const canMove = mayMove(who, role)
      const ready = []
      for (const move of row.applied.moves) {
        const slate = byShare.get(move.shareId)
        if (!slate || slate.projectId !== move.to) { skipped.push({ shareId: move.shareId, code: 'moved_since' }); continue }
        if (!canMove(slate)) { skipped.push({ shareId: move.shareId, code: 'forbidden' }); continue }
        // its old folder was deleted since: it goes to the project itself
        ready.push({ move, slate, back: inDrive.has(move.from) ? move.from : drive._id })
      }
      // The driver runs this again on a passing error: each try starts its tallies afresh.
      let changed = []
      await withTransaction(async (session) => {
        restored = 0
        changed = []
        for (const { move, slate, back } of ready) {
          const result = await slates.updateOne({ _id: slate._id, projectId: move.to }, { $set: { projectId: back }, $inc: { sharingRevision: 1 } }, { session })
          if (result && result.matchedCount === 0) { changed.push({ shareId: move.shareId, code: 'moved_since' }); continue }
          restored += 1
        }
      })
      skipped.push(...changed)
      // the folders it made, deepest first, while empty (rows from before names were kept: by id)
      const made = Object.keys(madeOf(row)).length
        ? madeOf(row)
        : Object.fromEntries((row.applied.createdFolderIds || []).map((id) => [id, { id, name: null }]))
      const out = await removeMadeFolders(principal, drive._id, made)
      foldersRemoved = out.removed
      foldersLeft = out.left.length
    } catch (error) {
      await reorgs.updateOne({ _id: row._id, status: 'undoing' }, { $set: { status: 'applied' }, $unset: { busy: '' } })
      throw error
    }
    await reorgs.updateOne({ _id: row._id }, { $set: { status: 'undone', undone: { at, by: who.user._id, restored, skipped, foldersRemoved, foldersLeft } }, $unset: { busy: '' } })
    await record({
      action: 'project.reorganize_undone',
      target: { type: 'project', id: drive._id, name: drive.name },
      ...(drive.orgId && { orgId: drive.orgId }),
      details: { projectId: drive._id, count: restored },
    })
    return toldTo(who, drive._id, view(await reorgs.findOne({ _id: row._id }), at))
  }

  /** The project a proposal is for, for somebody who may keep it. → { projectId } */
  const projectOf = async (principal, proposalId) => ({ projectId: (await load(principal, proposalId, 'createFolder')).drive._id })

  return Object.freeze({ propose, get, projectOf, estimate, apply, undo, settle, view })
}

/** Whether role may ask for a proposal at all (the page's button). */
export const mayOrganize = (role) => atLeast(role, 'editor')
