// The question the server's page shows on /new, as far as every page needs it from the start: whether it is shown, and that it
// goes as another page opens. How the start page takes over from it: shellHandover.mjs, which comes with that page.

/** The served page's question while it is shown, else null. */
export function shellBox(doc = globalThis.document) {
  const shell = doc?.getElementById?.('sb-new')
  const input = shell?.querySelector?.('input[name="say"]')
  return shell && input && !shell.hidden ? { shell, input } : null
}

const EARLY = ['data-sb-sent', 'data-sb-make', 'data-sb-group', 'data-sb-hold', 'data-sb-ask', 'data-sb-taken', 'data-sb-paste']
/** The served page is over: hidden, and nothing of what was done there is left on it. */
export const gone = (shell) => { for (const name of EARLY) shell.removeAttribute(name); shell.hidden = true }

/** The served page with a message sent there and the next one begun, else null. */
export function nextWords(doc = globalThis.document) {
  const served = shellBox(doc)
  return served && served.shell.hasAttribute('data-sb-sent') && served.input.value ? served : null
}

/**
 * The served page goes as another page opens, unless the next message is being written in it: then it stays until Ask Slatebox's
 * box is here (handNext), but no longer than NEXT_MS. → what was still in it when it went without one, for lost(words).
 */
export const NEXT_MS = 30000
export function leaveShell({ doc = globalThis.document, lost = () => {}, later = setTimeout } = {}) {
  const served = shellBox(doc)
  if (!served) return
  if (!nextWords(doc)) { gone(served.shell); return }
  later(() => { const still = nextWords(doc); if (still) { const words = still.input.value; gone(still.shell); lost(words) } }, NEXT_MS)
}
