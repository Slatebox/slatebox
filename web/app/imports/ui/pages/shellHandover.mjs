// The start page takes over from the question the server's page shows on /new before the app has drawn (new-shell.mjs):
// what was typed there, where the cursor (or a selection) was, whether the person was in it, and an Enter pressed there
// while the app was on its way. The served box stays shown while someone is in it (its CSS), so every letter lands in one
// box or the other, and the switch happens within one task: no key can come between reading it and taking over.

/** The served page's question while it is shown, else null. */
export function shellBox(doc = globalThis.document) {
  const shell = doc?.getElementById?.('sb-new')
  const input = shell?.querySelector?.('input[name="say"]')
  return shell && input && !shell.hidden ? { shell, input } : null
}

/**
 * Words kept from before a reload ("Try again") go into the served box when it is empty, so they are taken over like typed
 * ones. → whether they were put back.
 */
export function keepWords({ input }, words, most = 1200) {
  if (input.value || !words) return false
  input.value = String(words).slice(0, most)
  return true
}

/** Someone whose words came back after Try again was in the box when it stalled: they are again, the cursor at their end. */
export function backInBox(read, kept) {
  if (!kept || !read.value) return read
  return { ...read, start: read.value.length, end: read.value.length, direction: 'none', focused: true }
}

/** What the served box holds, where its cursor is, and whether the person is in it, mid-word in an input method, or sent it. */
export function readShell({ shell, input }, doc = globalThis.document, most = 1200) {
  const value = String(input.value || '').slice(0, most)
  const at = (n) => Math.min(Math.max(Number.isInteger(n) ? n : value.length, 0), value.length)
  return {
    value,
    start: at(input.selectionStart),
    end: at(input.selectionEnd),
    direction: input.selectionDirection || 'none',
    focused: doc?.activeElement === input,
    composing: input.hasAttribute('data-composing'),
    sent: shell.hasAttribute('data-sb-sent'),
  }
}

/** The app's box takes the served one's place: the cursor where it was (only for someone who was in it), the served box hidden. */
export function takeOver({ shell }, box, read) {
  if (read.focused && box) {
    box.focus({ preventScroll: true })
    try { box.setSelectionRange(read.start, read.end, read.direction) } catch { /* a box that holds no selection */ }
  }
  shell.removeAttribute('data-sb-sent')
  shell.hidden = true
}
