// The words typed in the comment drawer and not posted yet: kept per person, slate and note while the tab is open, so a
// refused post, another note's thread, a reload or losing the comment role never loses them or shows them on another note.
export const PREFIX = 'slatebox:comment-draft:'
const held = new Map()

export const draftKey = ({ userId, slateId, nodeId }) => (userId && slateId && nodeId ? `${PREFIX}${userId}:${slateId}:${nodeId}` : null)

const store = () => { try { return globalThis.sessionStorage ?? null } catch { return null } }

/** Forgets every kept word: Sign out was chosen, here or in another tab. */
export function forgetDrafts(storage = store()) {
  held.clear()
  try {
    for (const key of Array.from({ length: storage?.length ?? 0 }, (_, i) => storage.key(i))) if (key?.startsWith(PREFIX)) storage.removeItem(key)
  } catch { /* storage blocked: nothing was kept there */ }
}

/** The words kept for this person on this note, or ''. */
export function readDraft(key, storage = store()) {
  if (!key) return ''
  if (held.has(key)) return held.get(key)
  try { return storage?.getItem(key) || '' } catch { return '' }
}

/** The names of everything kept that starts with this, in this page and in this tab. */
export function draftKeys(start, storage = store()) {
  const keys = new Set(held.keys())
  try { for (let i = 0; i < (storage?.length ?? 0); i += 1) keys.add(storage.key(i)) } catch { /* storage blocked: this page's own */ }
  return [...keys].filter((key) => key?.startsWith(start))
}

/** Every kept word of this person on this slate, whichever note it was for. */
export function draftsOn({ userId, slateId }, storage = store()) {
  if (!userId || !slateId) return []
  return draftKeys(`${PREFIX}${userId}:${slateId}:`, storage).map((key) => readDraft(key, storage)).filter((text) => text.trim())
}

/** Keeps the words as they are typed; '' (posted, or cleared by hand) forgets them. */
export function keepDraft(key, text, storage = store()) {
  if (!key) return
  if (text) held.set(key, text)
  else held.delete(key)
  try {
    if (text) storage?.setItem(key, text)
    else storage?.removeItem(key)
  } catch { /* storage blocked or full: kept for this page's life */ }
}
