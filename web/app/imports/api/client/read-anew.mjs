// A page that missed a saved edit reads its slate anew (SlateOperationListener's onBehind). By itself only for someone who is
// just looking: nobody loses words, a menu or their place in a talk to it. Everyone else is asked to, by a line.
const FIELDS = 'textarea, select, input:not([type=button]):not([type=checkbox]):not([type=radio]), [contenteditable=""], [contenteditable=true], [contenteditable=plaintext-only]'
const WRITTEN = 'textarea, [contenteditable=""], [contenteditable=true], [contenteditable=plaintext-only]'
const OVER = '[role=dialog], .MuiModal-root:not(.MuiModal-hidden), .MuiDialog-root'
const AGAIN_MS = 60_000
const keyOf = (id) => 'readAnew:' + id

/** Whether someone is in the middle of something here: a talk, a dialog or a drawer is open, or a field holds the cursor or words. */
export function inTheMiddle(page = document) {
  if (page.querySelector(OVER) || page.activeElement?.closest?.(FIELDS)) return true
  return [...page.querySelectorAll(WRITTEN)].some((field) => field.getClientRects().length && String(field.value ?? field.textContent ?? '').trim())
}

/**
 * Whether the page may read slate `id` anew by itself now, noted as done when so. Once: after that only when the server has
 * answered it in between (answered), and never twice within a minute. A browser that keeps nothing: no.
 */
export function mayReadAnew(id, { store = sessionStorage, page = document, now = Date.now() } = {}) {
  try {
    if (inTheMiddle(page)) return false
    const last = JSON.parse(store.getItem(keyOf(id)) ?? 'null')
    if (last && !(last.answered && now - last.at >= AGAIN_MS)) return false
    store.setItem(keyOf(id), JSON.stringify({ at: now, answered: false }))
    return true
  } catch { return false }
}

/** The server sends this page the slate's edits: reading it anew worked. */
export function answered(id, { store = sessionStorage } = {}) {
  try {
    const last = JSON.parse(store.getItem(keyOf(id)) ?? 'null')
    if (last && !last.answered) store.setItem(keyOf(id), JSON.stringify({ ...last, answered: true }))
  } catch { /* nothing kept, nothing to note */ }
}
