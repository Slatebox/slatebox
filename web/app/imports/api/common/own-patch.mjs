// Apart from what follows the changes (heard-changes.mjs), because every page's first load has offline-slates.mjs, which needs only this.
import { onlyPlaces } from './save-diff.mjs'

/** The patch with only what its page's person did. The undo marker is the server's to judge (undoMarker). */
export function ownPatch(patch, heard) {
  const notes = new Set(heard.notes)
  const paths = new Map(heard.paths.map((one) => [one.id, new Set(one.paths)]))
  const added = patch.added.filter((note) => !notes.has(note.options.id))
  return {
    ...patch,
    changed: patch.changed.filter(({ id }) => !notes.has(id))
      .map((one) => (paths.has(one.id) ? { ...one, paths: one.paths.filter((path) => !paths.get(one.id).has(path)) } : one))
      .filter((one) => one.paths.length),
    added,
    removed: patch.removed.filter((id) => !notes.has(id)),
    ...(patch.back && { back: patch.back.filter(({ note }) => !notes.has(note.options.id)) }),
    order: heard.order || onlyPlaces(patch, added) ? null : patch.order,
    options: heard.settings ? Object.fromEntries(Object.entries(patch.options).filter(([key]) => !heard.settings.includes(key))) : patch.options,
  }
}
