// The icon packs a person sees in the icon picker (the iconPacks publication, server/publications.js): their own private
// packs, every public pack and their team's packs, headers only. Their own packs come first and are never cut (all of them,
// live, however many); other people's fill the rest of ICON_PACKS_MAX. The publication used to take any 500 with no
// order, so on a server with many public packs a person's own could be left out (edges A16, 2026-12-13). Pure: the
// publication passes the reads in; scripts/icon-packs-visible.test.mjs.

export const ICON_PACKS_MAX = 500

/** Who may see which packs: their own private ones, every public one, and their team's ('org') ones. */
export function visibleIconPacksQuery({ userId, orgId = null } = {}) {
  const query = { $or: [{ $and: [{ userId }, { visibility: 'private' }] }, { $and: [{ visibility: 'public' }] }] }
  if (orgId) query.$or.push({ $and: [{ orgId }, { visibility: 'org' }] })
  return query
}

/**
 * The selector the publication watches: every visible pack of the person's own (live: a pack they make or change shows at
 * once), then other people's visible packs by name, as many as fit in ICON_PACKS_MAX with their own.
 * `fetch(selector, { fields, sort, limit })` → rows ({ _id }). → a selector.
 */
export async function iconPacksSelector(fetch, { userId, orgId = null, max = ICON_PACKS_MAX } = {}) {
  const visible = visibleIconPacksQuery({ userId, orgId })
  const own = { $and: [visible, { userId }] }
  const ownRows = await fetch(own, { fields: { _id: 1 }, sort: { name: 1 }, limit: max })
  const room = Math.max(0, max - ownRows.length)
  const others = room ? await fetch({ $and: [visible, { userId: { $ne: userId } }] }, { fields: { _id: 1 }, sort: { name: 1 }, limit: room }) : []
  return { $or: [own, { _id: { $in: others.map(({ _id: id }) => id) } }] }
}
