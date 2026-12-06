// Ask links (welcome-ecosystem.mjs chips): a note whose link is <origin>/new?say=<ask>&ask=1. On the canvas a click
// sends the ask to Ask Slatebox (Canvas.jsx onFollowLink); anywhere else (an export, another app) the same address opens
// /new with the words filled in (first-slate-route.mjs linkedWords), so the link is never dead. Kept apart from the
// welcome page so the canvas bundle takes only this. Pure.
const ASK_FLAG = 'ask'

/** The link a chip carries for an ask. */
export function askLink(text, origin = 'https://app.slatebox.com') {
  const params = new URLSearchParams({ say: String(text), [ASK_FLAG]: '1' })
  return `${String(origin).replace(/\/+$/, '')}/new?${params.toString()}`
}

/**
 * The ask a note's link carries, or null: a /new?say=…&ask=1 address on one of `origins` (slate-links.mjs
 * linkOrigins). The words are cut to Ask Slatebox's 1,200 characters, control characters dropped.
 */
export function askOfLink(link, origins = []) {
  const data = typeof link === 'string' ? link : link?.show && link.type === 'url' ? link.data : null
  if (typeof data !== 'string' || !data) return null
  let url
  try { url = new URL(data) } catch { return null }
  if (!origins.includes(url.origin) || url.pathname !== '/new' || url.searchParams.get(ASK_FLAG) !== '1') return null
  const said = [...String(url.searchParams.get('say') || '')].map((ch) => {
    const code = ch.codePointAt(0)
    return code < 32 || code === 127 ? ' ' : ch
  }).join('').replace(/\s+/g, ' ').trim().slice(0, 1200)
  return said || null
}

