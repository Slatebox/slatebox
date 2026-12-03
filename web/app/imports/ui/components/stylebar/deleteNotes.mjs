// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The note bar's Delete: the notes the bar is about, and only those. Most often that is the whole
// selection (the engine's deleteSelection, as the Delete key). With notes a recipe keeps selected among
// others, the bar is for the others only (StyleBar, owner 2026-12-02), so "Delete 2 notes" removes those
// 2 and leaves the kept notes, never the whole selection behind a count that leaves them out.

/**
 * Delete `nodes` from `slate` (the app's slate, its engine at slate.v2; or the engine itself): the whole
 * selection when they are all of it, else each of them, then clear the selection.
 */
export function deleteNotes(slate, nodes) {
  if (!slate) return
  const engine = slate.v2 ?? slate
  const selected = engine.getSelectedNodes?.() ?? []
  const ids = new Set((nodes ?? []).map((n) => n?.options?.id ?? n?.id))
  const whole = selected.length === ids.size && selected.every((n) => ids.has(n?.options?.id ?? n?.id))
  if (whole || typeof engine.removeNode !== 'function') {
    slate.deleteSelection?.()
    return
  }
  if (engine.isReadOnly?.() || engine.isCommentOnly?.()) return
  for (const node of nodes) {
    // Not a locked note, nor one a recipe keeps (the engine's mayDelete; capabilitiesOf where it is older).
    if (engine.mayDelete ? !engine.mayDelete(node) : engine.capabilitiesOf?.(node)?.canDelete === false) continue
    if (node.options?.isComment && !engine.canRemoveComments?.()) continue
    engine.removeNode(node.options?.id ?? node.id)
  }
  engine.clearSelection?.()
}
