// A card that came from a tool (tool-boards.mjs): known by its id, and it keeps the item's address. Small and apart, because
// a card's bar reads it on every board.
const CARD = /^tw[0-9a-f]{12}$/
const NAMES = [[/(^|\.)github\.com$/, 'GitHub'], [/(^|\.)linear\.app$/, 'Linear'], [/\.atlassian\.net$/, 'Jira']]

export const isItemCard = (card) => CARD.test(card?.id ?? '')
/** Where the item is on its tool, for "Open on GitHub": { url, label }, or null for any other card. */
export function itemLink(card) {
  if (!isItemCard(card)) return null
  try {
    const url = new URL(card.asNote.link.data)
    if (url.protocol !== 'https:') return null
    const name = NAMES.find(([host]) => host.test(url.hostname))?.[1]
    return { url: url.href, label: name ? `Open on ${name}` : 'Open its page' }
  } catch { return null }
}
