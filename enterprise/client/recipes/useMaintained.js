// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The slate's recipe notes for React: the one shared store (maintainedStore.mjs) over recipes.notesOn,
// and Stop updating / its Undo, used by the "Kept up to date" panel, the note bar's notice and the Undo bar.
import { useEffect, useSyncExternalStore } from 'react'
import recipesApi from './recipesApi'
import { createMaintainedStore, eachNote } from './maintainedStore.mjs'

export const maintainedStore = createMaintainedStore({ fetch: (input) => recipesApi.notesOn(input) })

/** { shareId, recipes, stopped } for this slate (asks when the slate changes, then every 2 minutes). */
export function useMaintained(shareId) {
  useEffect(() => (shareId ? maintainedStore.use(shareId) : undefined), [shareId])
  const snap = useSyncExternalStore(maintainedStore.subscribe, maintainedStore.get)
  return snap.shareId === shareId ? snap : { shareId, recipes: [], stopped: null }
}

/** Stop updating these notes (each kept by a recipe). → { done, failed, refused } */
export async function stopUpdating(shareId, noteIds, agents) {
  const result = await eachNote(noteIds, (noteId) => recipesApi.makeMine({ shareId, noteId }))
  if (result.done.length) maintainedStore.dropNotes(result.done)
  maintainedStore.setStopped({ shareId, agents, noteIds: result.done, done: result.done.length, failed: result.failed.length + result.refused.length, at: Date.now() })
  return result
}

/** The Undo: the recipes keep these notes up to date again (those nobody changed since). */
export async function undoStop(shareId, noteIds) {
  const result = await eachNote(noteIds, (noteId) => recipesApi.keepUpdating({ shareId, noteId }))
  await maintainedStore.refresh()
  return result
}
