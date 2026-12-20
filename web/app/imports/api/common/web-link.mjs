// A note's link to a web page, followed. The address was written by whoever made the note (the style bar takes http and
// https only, but a slate can be saved by a program), so only an address that opens a page, a mail or a phone call is
// followed, and the page it opens gets no hold on this one (noopener). MIT; runs in the browser and in tests.

const OPENS = new Set(['http:', 'https:', 'mailto:', 'tel:'])

/** The address a link's data opens (one without a scheme is read from `base`, as window.open reads it), or null. */
export function webAddress(data, base) {
  if (typeof data !== 'string' || !data.trim()) return null
  try {
    const url = new URL(data.trim(), base || undefined)
    return OPENS.has(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

/**
 * The engine's onFollowLink for a web link: opens it in a new tab, or does nothing for an address that is not one.
 * → true when the link was a web link (the engine does nothing more), false for any other kind.
 */
export function followWebLink(link, win = globalThis.window) {
  if (link?.type !== 'url') return false
  const address = webAddress(link.data, win?.location?.href)
  if (address) win.open(address, '_blank', 'noopener')
  return true
}
