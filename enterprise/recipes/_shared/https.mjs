// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The https links a note may carry. Apart from text.mjs because the browser loads it too (the recipe
// catalog: webhook-render/manifest.mjs → render-input.mjs): text.mjs hashes with node:crypto, which in a
// browser build brings Node's whole crypto polyfill (about 340 modules) into the enterprise chunk.

/** An https link a note may carry, or null. */
export function https(raw) {
  if (typeof raw !== 'string' || raw.length > 2000) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    return url.href
  } catch {
    return null
  }
}
