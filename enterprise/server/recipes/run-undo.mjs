// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Undo this run: takes back what one run of a recipe saved on its slates, and nothing else.
// Each direct save of a run is one agent action on its slate (server/agents/suggestions.mjs applied), filed under the
// run's id; the run remembers it (run.changes[].actionId, runner.mjs). An action is undone only when it names this run
// and this slate; a run with a saved change that names none is refused whole, before anything is changed.
// It goes the way a person undoes an agent's action on the canvas (agent-suggestions.mjs undoAgentWork), newest first:
// what anybody changed since stays, and so does a note somebody stopped the updates of (ownership.mjs makeMine), as it
// is, whether the run made it or changed it. Suggestions, boards, comments, new slates and what went outside Slatebox stay too;
// look() says so before anyone presses.
// An agent does it for a person who could press the button (their own edit right on every slate, and the right to manage
// the recipe), unless somebody chose otherwise there (mayUndoFor), after its person agreed (peek: the exec gate's
// confirmation_required). The run and the slate's history say which agent did it, and for whom.
import { createHash } from 'node:crypto'
import { tokenLike } from '/server/actions/principal.mjs'
import { confirmWords } from '../../common/recipes/undo-words.mjs'

export const CANT_UNDO = 'This run can’t be undone here. On the slate, the recipe’s Activity takes back its updates one by one.'
export const UNDO_WORDS = Object.freeze({
  undone: 'This run was undone.',
  undoneBy: (agent, name) => (agent ? `${agent}, an agent, undid this run for ${name || 'a person'}.` : `${name} undid this run.`),
  suggested: 'This run only made suggestions. Keep or discard them on the slate.',
  nothing: 'This run saved nothing that can be undone here.',
  expired: 'A run can be undone for 7 days. This one can’t be undone any more.',
  changed: 'Everything this run saved was changed, taken back or stopped from updating since, so there is nothing left to undo.',
  going: 'This run is being undone right now.',
  running: 'This run isn’t finished yet.',
})
const FINISHED = ['done', 'partial']
// a press that never came to its end is let go after this long
const CLAIM_MS = 5 * 60 * 1000

/**
 * slateOf (below) in the app: the slate and whether this principal may undo on it. The edit right is the asker's own
 * (owner, named on it, or an editor of its project), never only the one a public slate's link gives everyone; an agent
 * needs its person's right as its token carries it, and nobody chose otherwise for it (mayUndoFor, agent-suggestions.mjs).
 *   read(slateId) → { shareId, name, slate } | null, deps (the app's actions'), roleFor(userId, projectId) → role | null
 */
export function slateForUndo({ read, deps, roleFor, mayUndoFor }) {
  return async (principal, slateId) => {
    const found = await read(slateId)
    if (!found) return null
    const { shareId, name, slate } = found
    const { slate: row, authorized, access } = await deps.authorizeTokenForSlate(tokenLike(principal), shareId, true)
    const agent = principal.kind === 'agent'
    let canEdit = Boolean(agent ? authorized : (await deps.resolveSlateForUser(shareId, principal.userId))?.canEdit)
    if (canEdit && !access?.isOwner && !access?.grantKey && access?.linkRole === 'EDIT') canEdit = ['editor', 'manager', 'owner'].includes(row?.projectId ? await roleFor(principal.userId, row.projectId) : null)
    const refusal = canEdit && agent ? await mayUndoFor(principal, row, deps) : null
    return { shareId, name, canEdit: canEdit && !refusal, ...(refusal && { refusal }), slate }
  }
}

/**
 * deps: {
 *   runs (the recipeRuns collection), clock,
 *   findAction(slateId, actionId) → the stored action or null,
 *   slateOf(principal, slateId) → { shareId, name, canEdit, refusal?: { status, code, words }, slate: { nodes } }, or null
 *     when the slate is gone (refusal: why this principal may not, when it is not for want of the edit right),
 *   takenNotes(slateId) → ids of the notes there whose updates somebody stopped,
 *   undoWork(principal, { shareId, actionId, keepChanged, leave, dry, slate }) → suggestions.mjs undo's answer,
 *   applyPreview(slate, plan) → the slate with a plan on it (nothing saved),
 * }
 */
export function createRunUndo({ runs, clock = Date.now, findAction, slateOf, takenNotes, undoWork, applyPreview }) {
  const refused = (code, words) => ({ state: 'refused', code, words, slates: [], stays: [], work: [] })

  /**
   * What an undo of this run would do for this principal. state: ready | refused | hidden (it may not, on one of its slates).
   * exact: per saved change, what goes back (its items and the operations) and what stays.
   */
  async function look(principal, run) {
    if (run.undoneAt) return refused('already_undone', UNDO_WORDS.undone)
    if (!FINISHED.includes(run.state)) return refused('not_finished', UNDO_WORDS.running)
    const rows = run.changes || []
    const saved = rows.filter((row) => row.outcome === 'saved' && !row.notesUnchanged)
    if (!saved.length) return rows.some((row) => row.outcome === 'suggested') ? refused('nothing_to_undo', UNDO_WORDS.suggested) : refused('nothing_to_undo', UNDO_WORDS.nothing)
    const slates = new Map()
    for (const slateId of new Set(saved.map((row) => row.slateId))) slates.set(slateId, await slateOf(principal, slateId))
    const not = [...slates.values()].find((slate) => slate && !slate.canEdit)
    if (not) return { ...refused('forbidden', ''), state: 'hidden', refusal: not.refusal || { status: 403, code: 'edit_role_required', words: 'Only people who can edit every slate this run changed can undo it.' } }
    if (saved.some((row) => !row.actionId)) return refused('run_not_undoable', CANT_UNDO)
    const work = []
    let until = null
    for (const row of [...saved].reverse()) {
      if (!slates.get(row.slateId)) continue // deleted since: nothing of it to take back
      const action = await findAction(row.slateId, row.actionId)
      if (!action) return refused('expired', UNDO_WORDS.expired)
      if (action.runId !== run._id || action.slateId !== row.slateId || action.mode !== 'direct') return refused('run_not_undoable', CANT_UNDO)
      const ends = action.expiresAt ? new Date(action.expiresAt) : null
      if (ends && (!until || ends < until)) until = ends
      work.push(row)
    }
    const out = new Map()
    const now = new Map([...slates].filter(([, slate]) => slate).map(([id, slate]) => [id, { nodes: slate.slate.nodes || [] }]))
    const taken = new Map()
    for (const slateId of now.keys()) taken.set(slateId, await takenNotes(slateId))
    let left = 0
    const exact = []
    for (const row of work) {
      const slate = slates.get(row.slateId)
      let tried
      try {
        tried = await undoWork(principal, { shareId: slate.shareId, actionId: row.actionId, keepChanged: true, leave: taken.get(row.slateId), dry: true, slate: now.get(row.slateId) })
      } catch (error) {
        if (error?.code === 'nothing_to_undo') continue
        throw error
      }
      left += tried.left.length
      exact.push([row.slateId, row.actionId, tried.undone, tried.operations, tried.left])
      if (!tried.undone.length) continue
      now.set(row.slateId, applyPreview(now.get(row.slateId), { message: 'Undo', operations: tried.operations }))
      const count = out.get(row.slateId) || { slateId: row.slateId, shareId: slate.shareId, name: slate.name, added: 0, changed: 0, removed: 0, lines: 0 }
      for (const kind of tried.kinds) count[{ add: 'added', update: 'changed', remove: 'removed' }[kind] || 'lines'] += 1
      out.set(row.slateId, count)
    }
    if (!out.size) return refused('nothing_to_undo', UNDO_WORDS.changed)
    const has = (test) => rows.some(test)
    const writes = (run.writes || []).filter((w) => w.state !== 'refused')
    const stays = [
      ...(left ? [{ kind: 'changed', count: left }] : []),
      ...(has((row) => row.made) ? [{ kind: 'made', count: new Set(rows.filter((row) => row.made).map((row) => row.slateId)).size }] : []),
      ...(has((row) => row.outcome === 'suggested') ? [{ kind: 'suggested' }] : []),
      ...(has((row) => ['board', 'comment'].includes(row.outcome)) ? [{ kind: 'boards' }] : []),
      ...(writes.length ? [{ kind: 'outside', count: writes.length }] : []),
    ]
    return { state: 'ready', slates: [...out.values()], stays, ...(until && { until: until.toISOString() }), work, exact }
  }

  const refuse = (status, code, message) => { throw Object.assign(new Error(message), { status, code }) }

  /** Takes it back. A second press changes nothing. → { undone, slates, left } */
  async function undo(principal, run) {
    const seen = await look(principal, run)
    if (seen.state === 'hidden') refuse(seen.refusal.status, seen.refusal.code, `${seen.refusal.words} Nothing was changed.`)
    if (seen.state !== 'ready') refuse(409, seen.code, `${seen.words} Nothing was changed.`)
    const now = new Date(clock())
    const claimed = await runs.updateOne({ _id: run._id, undoneAt: null, $or: [{ undoing: null }, { undoing: { $lt: new Date(now.getTime() - CLAIM_MS) } }] }, { $set: { undoing: now } })
    if (!(claimed.modifiedCount ?? claimed.matchedCount)) refuse(409, 'already_undone', `${(await runs.findOne({ _id: run._id }))?.undoneAt ? UNDO_WORDS.undone : UNDO_WORDS.going} Nothing was changed.`)
    const touched = new Set()
    let undone = 0
    let left = 0
    try {
      for (const row of seen.work) {
        const slate = await slateOf(principal, row.slateId)
        if (!slate) continue
        try {
          const done = await undoWork(principal, { shareId: slate.shareId, actionId: row.actionId, keepChanged: true, leave: await takenNotes(row.slateId) })
          left += done.left.length
          if (done.undone.length) { undone += 1; touched.add(row.slateId) }
        } catch (error) {
          if (error?.code !== 'nothing_to_undo') throw error
        }
      }
    } catch (error) {
      // what is taken back so far stays so; pressing again goes on with the rest
      await runs.updateOne({ _id: run._id }, { $set: { undoing: null } })
      if (error?.code === 'slate_changed') refuse(409, 'slate_changed', 'A slate changed while the run was being undone. Undo it again to take back the rest.')
      throw error
    }
    await runs.updateOne({ _id: run._id }, { $set: { undoing: null, undoneAt: new Date(clock()), undoneBy: principal.userId, ...(principal.kind === 'agent' && { undoneByAgent: principal.tokenName || 'An agent' }) } })
    return { undone, slates: [...touched], left }
  }

  /**
   * What an agent's person agrees to first (the registry's peek): what goes back on each slate and what stays. edit names
   * exactly that (look's exact: which notes and lines, and what happens to each, not how many), so an agreement holds only
   * while the same would go back. null: nothing to agree to, the call refuses.
   */
  async function peek(principal, run) {
    const seen = await look(principal, run)
    if (seen.state !== 'ready') return null
    const parts = confirmWords(seen)
    const edit = createHash('sha256').update(JSON.stringify([run._id, seen.exact, parts])).digest('base64url').slice(0, 22)
    return { edit, removes: parts.reduce((sum, part) => sum + part.count, 0), parts }
  }

  return { look, undo, peek }
}
