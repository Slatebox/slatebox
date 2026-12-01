// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One answer of recipes.notesOn per slate, shared by the slate's "Kept up to date" panel
// (MaintainedNotes) and the note bar's notice (SelectionRecipeNotice), so the two never disagree and the
// slate asks once. Also the last Stop updating, so its Undo outlives the selection that made it
// (StoppedUndo shows it). Pure: the fetch is passed in, so it is tested in node (scripts/recipes-ui.test.mjs).

export function createMaintainedStore({ fetch, refreshMs = 120000 } = {}) {
  let shareId = null
  let recipes = []
  let stopped = null // { agents, noteIds, done, failed, at } for Undo
  let timer = null
  let users = 0
  const listeners = new Set()
  let snapshot = { shareId, recipes, stopped }
  const notify = () => {
    snapshot = { shareId, recipes, stopped }
    listeners.forEach((l) => l())
  }
  async function load() {
    const asked = shareId
    if (!asked) return
    try {
      const answer = await fetch({ shareId: asked })
      if (asked !== shareId) return
      recipes = Array.isArray(answer?.recipes) ? answer.recipes : []
    } catch {
      if (asked !== shareId) return
      recipes = []
    }
    notify()
  }
  return {
    /** Start (or keep) asking about this slate; returns a release function. */
    use(next) {
      users += 1
      if (next !== shareId) {
        shareId = next || null
        recipes = []
        stopped = null
        notify()
        load()
      }
      if (!timer && refreshMs) timer = setInterval(load, refreshMs)
      return () => {
        users -= 1
        if (users <= 0 && timer) { clearInterval(timer); timer = null }
      }
    },
    refresh: load,
    get: () => snapshot,
    /** Notes left the recipes now (Stop updating), before the server is asked again. */
    dropNotes(noteIds) {
      const gone = new Set(noteIds)
      recipes = recipes.map((r) => ({ ...r, noteIds: (r.noteIds || []).filter((id) => !gone.has(id)) }))
      notify()
    },
    setStopped(next) {
      stopped = next
      notify()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/**
 * Stop updating, note by note (recipes.makeMine takes one note), and its Undo (recipes.keepUpdating).
 * call: (noteId) => Promise. → { done: noteId[], failed: noteId[], refused: noteId[] (409 changed_by_person) }
 */
export async function eachNote(noteIds, call) {
  const out = { done: [], failed: [], refused: [] }
  const settled = await Promise.allSettled(noteIds.map((id) => call(id)))
  settled.forEach((r, i) => {
    const code = r.reason?.error || r.reason?.code
    if (r.status === 'fulfilled') out.done.push(noteIds[i])
    else if (code === 'changed_by_person') out.refused.push(noteIds[i])
    else out.failed.push(noteIds[i])
  })
  return out
}
