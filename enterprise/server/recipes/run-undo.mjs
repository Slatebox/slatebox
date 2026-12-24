// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Undo this run: takes back what one run of a recipe saved on its slates, and nothing else.
// Each direct save of a run is one agent action on its slate (server/agents/suggestions.mjs applied), filed under the
// run's id; the run remembers it (run.changes[].actionId, runner.mjs). An action is undone only when it names this run
// and this slate; a run with a saved change that names none is refused whole, before anything is changed.
// It goes the way a person undoes an agent's action on the canvas (agent-suggestions.mjs undoAgentWork), newest first:
// what anybody changed since stays. Suggestions, boards, comments, new slates and what went outside Slatebox stay too;
// look() says so before anyone presses.

export const CANT_UNDO = 'This run can’t be undone here. On the slate, the recipe’s Activity takes back its updates one by one.'
export const UNDO_WORDS = Object.freeze({
  undone: 'This run was undone.',
  suggested: 'This run only made suggestions. Keep or discard them on the slate.',
  nothing: 'This run saved nothing that can be undone here.',
  expired: 'A run can be undone for 7 days. This one can’t be undone any more.',
  changed: 'Everything this run saved was changed or taken back since, so there is nothing left to undo.',
  going: 'This run is being undone right now.',
  running: 'This run isn’t finished yet.',
})
const FINISHED = ['done', 'partial']
// a press that never came to its end is let go after this long
const CLAIM_MS = 5 * 60 * 1000

/**
 * deps: {
 *   runs (the recipeRuns collection), clock,
 *   findAction(slateId, actionId) → the stored action or null,
 *   slateOf(principal, slateId) → { shareId, name, canEdit, slate: { nodes } }, or null when the slate is gone,
 *   undoWork(principal, { shareId, actionId, keepChanged, dry, slate }) → suggestions.mjs undo's answer,
 *   applyPreview(slate, plan) → the slate with a plan on it (nothing saved),
 * }
 */
export function createRunUndo({ runs, clock = Date.now, findAction, slateOf, undoWork, applyPreview }) {
  const refused = (code, words) => ({ state: 'refused', code, words, slates: [], stays: [], work: [] })

  /** What an undo of this run would do for this person. state: ready | refused | hidden (no edit right on one of its slates). */
  async function look(principal, run) {
    if (run.undoneAt) return refused('already_undone', UNDO_WORDS.undone)
    if (!FINISHED.includes(run.state)) return refused('not_finished', UNDO_WORDS.running)
    const rows = run.changes || []
    const saved = rows.filter((row) => row.outcome === 'saved' && !row.notesUnchanged)
    if (!saved.length) return rows.some((row) => row.outcome === 'suggested') ? refused('nothing_to_undo', UNDO_WORDS.suggested) : refused('nothing_to_undo', UNDO_WORDS.nothing)
    const slates = new Map()
    for (const slateId of new Set(saved.map((row) => row.slateId))) slates.set(slateId, await slateOf(principal, slateId))
    if ([...slates.values()].some((slate) => slate && !slate.canEdit)) return { ...refused('forbidden', ''), state: 'hidden' }
    if (saved.some((row) => !row.actionId)) return refused('run_not_undoable', CANT_UNDO)
    const work = []
    for (const row of [...saved].reverse()) {
      if (!slates.get(row.slateId)) continue // deleted since: nothing of it to take back
      const action = await findAction(row.slateId, row.actionId)
      if (!action) return refused('expired', UNDO_WORDS.expired)
      if (action.runId !== run._id || action.slateId !== row.slateId || action.mode !== 'direct') return refused('run_not_undoable', CANT_UNDO)
      work.push(row)
    }
    const out = new Map()
    const now = new Map([...slates].filter(([, slate]) => slate).map(([id, slate]) => [id, { nodes: slate.slate.nodes || [] }]))
    let left = 0
    for (const row of work) {
      const slate = slates.get(row.slateId)
      let tried
      try {
        tried = await undoWork(principal, { shareId: slate.shareId, actionId: row.actionId, keepChanged: true, dry: true, slate: now.get(row.slateId) })
      } catch (error) {
        if (error?.code === 'nothing_to_undo') continue
        throw error
      }
      left += tried.left.length
      if (!tried.undone.length) continue
      now.set(row.slateId, applyPreview(now.get(row.slateId), { message: 'Undo', operations: tried.operations }))
      const count = out.get(row.slateId) || { slateId: row.slateId, name: slate.name, added: 0, changed: 0, removed: 0, lines: 0 }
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
    return { state: 'ready', slates: [...out.values()], stays, work }
  }

  const refuse = (status, code, message) => { throw Object.assign(new Error(message), { status, code }) }

  /** Takes it back. A second press changes nothing. → { undone, slates, left } */
  async function undo(principal, run) {
    const seen = await look(principal, run)
    if (seen.state === 'hidden') refuse(403, 'edit_role_required', 'Only people who can edit every slate this run changed can undo it. Nothing was changed.')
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
          const done = await undoWork(principal, { shareId: slate.shareId, actionId: row.actionId, keepChanged: true })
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
    await runs.updateOne({ _id: run._id }, { $set: { undoing: null, undoneAt: new Date(clock()), undoneBy: principal.userId } })
    return { undone, slates: [...touched], left }
  }

  return { look, undo }
}
