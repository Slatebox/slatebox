// A slate that was taken down (its canvas closed, or it is drawn again) has no notes left. Read then, as a save that waited
// does, it would say that every note was removed: such a slate is never read for a save, nor kept on the device.

/** The `error` of a save whose slate closed before it was read: nothing was sent, and there is nothing to try again. */
export const SLATE_CLOSED = 'slate-closed'

/** Whether this slate was taken down (`_destroyed`, private in slateboxjs src/core/Slate.ts destroy: set before its notes go). */
export const takenDown = slate => Boolean((slate?.v2 ?? slate)?._destroyed) // eslint-disable-line no-underscore-dangle

/** Stops a save that would read a slate taken down. */
export function stillOpen(slate) {
  if (takenDown(slate)) throw Object.assign(new Error('The slate closed before this save.'), { error: SLATE_CLOSED })
}
