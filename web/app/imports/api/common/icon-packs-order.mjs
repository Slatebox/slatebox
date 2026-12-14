// The order the icon picker lists packs in (NodeShape's pack menu): the person's own packs first, then everyone
// else's, each group by name. The iconPacks publication never cuts their own (server/icon-packs/visible.mjs), and this
// keeps them at the top of the list too (r3 walk B5: own packs sat among hundreds of public ones).
// scripts/icon-packs-visible.test.mjs.

const byName = (a, b) => String(a?.name ?? '').localeCompare(String(b?.name ?? ''), undefined, { sensitivity: 'base' })

/** packs: icon pack headers ({ _id, name, userId }); userId: the signed-in person. → a new array. */
export function ownPacksFirst(packs = [], userId = null) {
  const list = Array.isArray(packs) ? packs.filter(Boolean) : []
  const own = list.filter((pack) => userId && pack.userId === userId).sort(byName)
  const others = list.filter((pack) => !userId || pack.userId !== userId).sort(byName)
  return [...own, ...others]
}
