// A list of slates asked again when its person comes back to the tab (DisplaySlates.jsx): what others changed meanwhile
// shows, without a feed of its own.

/** A list is asked again at most this often. */
export const LIST_AGAIN_MS = 30_000

/**
 * Calls `ask()` when the page is looked at again, at least `every` ms after it was last asked (`lastAsked()`, a time):
 * someone back sooner is answered once that time is up, if they are still looking. Never while the page is hidden.
 * → stop()
 */
export function askOnReturn({ doc, lastAsked, ask, every = LIST_AGAIN_MS, now = Date.now, wait = setTimeout, drop = clearTimeout }) {
  let timer = null
  const looked = () => {
    drop(timer)
    timer = null
    if (doc.visibilityState !== 'visible') return
    const left = lastAsked() + every - now()
    if (left <= 0) ask()
    else timer = wait(looked, left)
  }
  doc.addEventListener('visibilitychange', looked)
  return () => { drop(timer); doc.removeEventListener('visibilitychange', looked) }
}

/**
 * The page to go to when the one asked for is gone (its slates were deleted or moved): the last that there is. null: the
 * answer stands as it is.
 */
export function lastPageLeft({ page, perPage, shown, total }) {
  const last = Math.ceil(total / perPage)
  return shown === 0 && last >= 1 && last < page ? last : null
}

/** What a picture of `slate` was drawn from: the same until the slate is saved again. */
export const savedMark = (slate) => String(slate?.lastSaved instanceof Date ? slate.lastSaved.getTime() : slate?.lastSaved ?? '')
