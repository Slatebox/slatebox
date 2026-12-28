// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A script that did not arrive is asked for again before anyone hears of it: one answer lost on the way, or a server that
// could not answer just then (page.entry.mjs, the app's script; the app's own parts have chunk-retry.mjs).
export const AGAIN_MS = [300, 1200]

/** Calls `lost()` once `script` has failed for good. A browser never runs a failed tag again: each try is a new one, the same but for that. `arrived` hears of the one that came. */
export function askScript(script, { arrived = null, lost }, { after = AGAIN_MS, online = () => navigator.onLine !== false, wait = setTimeout } = {}) {
  if (arrived) script.addEventListener('load', arrived)
  script.addEventListener('error', () => {
    if (!after.length || !online()) { lost(); return }
    wait(() => {
      const next = script.ownerDocument.createElement('script')
      for (const { name, value } of script.attributes) next.setAttribute(name, value)
      next.async = false
      askScript(next, { arrived, lost }, { after: after.slice(1), online, wait })
      script.replaceWith(next)
    }, after[0])
  })
}
