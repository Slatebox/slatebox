// Did this page load come from one of our own pages? A /new#brief link's words run at once ONLY when the person
// arrived from a page that holds nobody else's content — our marketing site, docs or blog (they use such links as
// one-click buttons and that should stay quick), or a self-hosted server's own marketing address. From anywhere else,
// or from an app or a chat that opens the link with no referrer, the words stand in the box and wait for one click
// (like /new?say=, whose words start at once from slatebox.com itself alone: server/first-load/new-shell.mjs ownVisit).
// A guest is treated the same — this goes by where the load came from, never by who. Pure
// (scripts/from-our-pages.test.mjs).
//
// The app's OWN address (app./test.slatebox.com, or a self-host's app address) is NOT trusted as a sender: it serves
// other people's slates, whose notes can carry a web link the engine opens with window.open(address, '_blank',
// 'noopener') — without noreferrer — so a stranger's note linking to /new#brief=… would otherwise run at once. The
// app's one own way to start a brief (WorkshopConversation.onNewSlate) carries a one-time mark instead (markOwnBrief).

// Our canonical cloud marketing pages — never the app (app./test.slatebox.com). A self-hosted server adds its own
// marketing address through `sites` (settings.public.marketingOrigin); its app address(es) go in `own` and are never
// trusted, even when the page is open at a different address (a slatebox.team tunnel, say).
//
// INVARIANT for every address listed here: a page on it must NEVER turn another person's text into a link. These
// origins are trusted to auto-run a #brief (and slatebox.com to start ?say= words), so the moment one of them renders
// user-authored text as a working link, a stranger could plant a /new#brief=… or /new?say=… link on a trusted page. The live site keeps to this today — library/gallery/
// course pages escape people's titles, summaries and steps as plain text, and links are built only from our own paths
// and item slugs; the Markdown link writer is used only for the blog and changelog, which are our own words (verified
// against release bdcdc953). Keep it so, or drop the offending subpath/subdomain from this list.
export const OUR_ORIGINS = Object.freeze([
  'https://slatebox.com',
  'https://www.slatebox.com',
  'https://docs.slatebox.com',
  'https://blog.slatebox.com',
])

export const originOf = (value) => {
  try { return value ? new URL(value).origin : null } catch { return null }
}

/**
 * @param {string} referrer  document.referrer / LANDING.referrer: the page this load came from, '' when none.
 * @param {object} [opts]
 * @param {string[]} [opts.sites]  a self-hosted server's own MARKETING origins (settings.public.marketingOrigin).
 * @param {string[]} [opts.own]  the app's own address(es) — window.location.origin and settings.public.baseUrl — which
 *   serve other people's slates and are NEVER trusted as a sender, whatever OUR_ORIGINS or `sites` say.
 * @returns {boolean} true only when the referrer's origin is one of our marketing pages or the server's own marketing
 *   address, and is not one of the app's own addresses.
 */
export function fromOurPages(referrer, { sites = [], own = [] } = {}) {
  const from = originOf(referrer)
  if (!from) return false // no referrer (an app, a chat, a stripped link): the words wait for a click
  const ours = new Set((Array.isArray(own) ? own : []).map(originOf).filter(Boolean))
  const extra = (Array.isArray(sites) ? sites : []).map(originOf).filter((o) => o && !ours.has(o))
  const trusted = new Set([...OUR_ORIGINS, ...extra])
  for (const o of ours) trusted.delete(o) // the app never trusts its own address(es), even if listed as a marketing site
  return trusted.has(from)
}

// The app's own "start this as a brief" (WorkshopConversation.onNewSlate) has no trusted referrer — it is a same-origin
// navigation. It marks the exact words it is about to open, and OpenBriefTalk runs them at once when the mark matches.
// One-time (sessionStorage, this tab only): written before navigating, read and removed on arrival, so it can never be
// replayed and belongs to only those words. Each reads storage inside its own try, so a browser that blocks storage
// throws nothing out to the caller (onNewSlate still navigates; OpenBriefTalk still opens) — the words simply wait.
const OWN_BRIEF = 'slatebox.ownBrief'
const sessionStore = (given) => given || (typeof window !== 'undefined' ? window.sessionStorage : null)

export function markOwnBrief(words, storage) {
  try { sessionStore(storage).setItem(OWN_BRIEF, String(words)) } catch { /* no storage (a locked-down browser): the words wait */ }
}

export function takeOwnBrief(words, storage) {
  try {
    const store = sessionStore(storage)
    const held = store.getItem(OWN_BRIEF)
    store.removeItem(OWN_BRIEF)
    return held !== null && held === String(words)
  } catch { return false }
}
