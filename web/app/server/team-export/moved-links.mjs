// Links of teams that came before December 2026: an import wrote a link between two of its slates with the slate's new id, but
// left the old server's name in it. Nothing is at that address. It is read when somebody follows it, and no stored link changes.
const SLATE_AT = /^\/canvas\/([A-Za-z0-9_-]{4,64})\/?$/

/**
 * slateOf(shareId) → { teamImportId } | null. sourceOf(importId) → the address the import's file said it came from | null.
 * mayOpen(userId, shareId): this person may open that slate now.
 * → hereNow(userId, address): the path the slate is opened at here, or null: the address is opened as it stands.
 */
export function createMovedLinks({ slateOf, sourceOf, mayOpen }) {
  return async (userId, address) => {
    if (typeof address !== 'string' || address.length > 2000 || !URL.canParse(address)) return null
    const url = new URL(address)
    const shareId = SLATE_AT.exec(url.pathname)?.[1]
    const importId = shareId && (await slateOf(shareId))?.teamImportId
    const source = importId && (await sourceOf(importId))
    if (!source || !URL.canParse(source) || new URL(source).origin !== url.origin) return null
    return (await mayOpen(userId, shareId)) ? `/canvas/${shareId}${url.search}${url.hash}` : null
  }
}
