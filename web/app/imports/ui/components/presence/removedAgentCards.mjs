// The integrations whose agent this person removed from a slate, kept in this browser per person: Ask Slatebox's
// "Show <agent> in your menus?" card stays gone after a reload too (r2w3-1213 walk B: removedIntegrationsAtom lived only
// in memory, so the card came back). Invited again, it is forgotten and the card returns. No React or Meteor here.
const LIMIT = 50
const keyFor = (userId) => `sb.removedAgentCards.${userId}`

// localStorage, or nothing where it is blocked (private windows, storage off).
const pageStorage = () => {
  try { return globalThis.localStorage ?? null } catch { return null }
}

/** The integrationIds this person removed an agent of (newest last). */
export function removedAgentCards(userId, storage = pageStorage()) {
  if (!userId || !storage) return []
  try {
    const list = JSON.parse(storage.getItem(keyFor(userId)) || '[]')
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string' && id) : []
  } catch {
    return []
  }
}

function save(userId, list, storage) {
  try {
    if (list.length) storage.setItem(keyFor(userId), JSON.stringify(list.slice(-LIMIT)))
    else storage.removeItem(keyFor(userId))
  } catch { /* storage full or blocked: this visit still hides it (removedIntegrationsAtom) */ }
}

/** Removed from a slate: its card stays gone, here and after a reload. */
export function rememberRemovedAgentCard(userId, integrationId, storage = pageStorage()) {
  if (!userId || !integrationId || !storage) return
  const list = removedAgentCards(userId, storage).filter((id) => id !== integrationId)
  save(userId, [...list, integrationId], storage)
}

/** Invited again (on a slate's roster): forget these, so their cards can come back. */
export function forgetRemovedAgentCards(userId, integrationIds, storage = pageStorage()) {
  if (!userId || !storage || !Array.isArray(integrationIds) || !integrationIds.length) return
  const list = removedAgentCards(userId, storage)
  const left = list.filter((id) => !integrationIds.includes(id))
  if (left.length !== list.length) save(userId, left, storage)
}
