// What kinds of slates a list holds, and the slates of the kinds a person picked (imports/api/common/slate-kinds.mjs).
// Without Meteor: meteor.js hands in the collections, the tests stand-ins. The caller gives the list's own query, already
// held to what its person may see; nothing here reads a slate outside it, so no count or kind says anything of another.
//
// A slate's own kinds are one short text on it (kindMark), read here with a few fields and never with its notes. A slate
// from before there was a mark is read once, as a list it is in is counted, and gets one: MARK_BATCH at a time, for
// MARK_MS at most in one request. A request that runs out says how many are left (`left`) and the page asks again, so
// slates nobody opens are told right too, with no migration.
import { KIND_FIELDS, cleanChoice, hasChoice, kindMark, kindsOfMark, matchesChoice, TAG_WORDS, tagLabel, tagsOf, VISIBILITIES } from '../../imports/api/common/slate-kinds.mjs'

export const MARK_BATCH = 100
export const MARK_MS = 1500

const ROW = Object.freeze({ _id: 1, shareId: 1, projectId: 1, kindMark: 1, 'options.isPublic': 1, 'options.isUnlisted': 1 })
const LATEST = Object.freeze({ lastSaved: -1 })

/**
 * deps: {
 *   slates          the slates collection (MongoDB driver)
 *   presentations   the slatePresentations collection
 *   keptByRecipes({ projectIds, userId }) → [{ slateId, recipeId, label }]: what recipes keep there (recipes-hooks.mjs)
 *   now?()
 * }
 */
export function createSlateKinds({ slates, presentations, keptByRecipes = async () => [], now = Date.now }) {
  // The rows of a list, small, in its order.
  const rowsOf = (query, { sort = LATEST, collation = null } = {}) =>
    slates.find(query, { projection: { ...ROW }, sort, ...(collation && { collation }) }).toArray()

  // Works out the marks a list's rows lack, and puts them on the rows. → how many are left for the next time
  async function mark(rows) {
    const without = rows.filter((row) => !kindsOfMark(row.kindMark))
    const until = now() + MARK_MS
    let done = 0
    while (done < without.length && (done === 0 || now() < until)) {
      const batch = without.slice(done, done + MARK_BATCH)
      const read = new Map((await slates.find({ _id: { $in: batch.map((row) => row._id) } }, { projection: { ...KIND_FIELDS, revision: 1 } }).toArray()).map((slate) => [slate._id, slate]))
      const writes = []
      for (const row of batch) {
        const slate = read.get(row._id)
        const had = row.kindMark ?? null
        // (a slate deleted in between is a plain one until the list is asked again)
        row.kindMark = kindMark(slate)
        // only while it is as it was read: a save in between has written its own
        if (slate) writes.push({ updateOne: { filter: { _id: row._id, revision: slate.revision ?? null, kindMark: had }, update: { $set: { kindMark: row.kindMark } } } })
      }
      if (writes.length) await slates.bulkWrite(writes, { ordered: false })
      done += batch.length
    }
    return without.length - Math.min(done, without.length)
  }

  // What stands beside the slates of these rows: which have a presentation this person may know of, and which recipes keep them.
  async function beside(rows, userId) {
    if (!rows.length) return { tags: () => [], labels: new Map() }
    const [shown, kept] = await Promise.all([
      presentations.find({ slateShareId: { $in: rows.map((row) => row.shareId) }, $or: [{ userId }, { isPublished: true }] }, { projection: { _id: 0, slateShareId: 1 } }).toArray(),
      keptByRecipes({ projectIds: [...new Set(rows.map((row) => row.projectId).filter(Boolean))], userId }),
    ])
    const presented = new Set(shown.map((row) => row.slateShareId))
    const recipes = new Map()
    const labels = new Map()
    for (const { slateId, recipeId, label } of kept) {
      recipes.set(slateId, [...new Set([...(recipes.get(slateId) ?? []), recipeId])])
      labels.set(`recipe:${recipeId}`, label)
    }
    return { labels, tags: (row, kinds) => tagsOf(kinds, { presentation: presented.has(row.shareId), recipes: recipes.get(row._id) ?? [], options: row.options }) }
  }

  // Every row with its tags. A row that has no mark yet has none ({ tags: null }).
  async function tagged(query, userId, order) {
    const rows = await rowsOf(query, order)
    const left = await mark(rows)
    const { tags, labels } = await beside(rows, userId)
    return { left, labels, rows: rows.map((row) => { const kinds = kindsOfMark(row.kindMark); return { row, tags: kinds && tags(row, kinds) } }) }
  }

  return {
    /**
     * The tags of a list, for its filter: the most used first, who can open them last.
     * apart: tags whose slates the list keeps out until they are asked for (My slates: courses).
     * → { tags: [{ id, label, count, apart? }], total, left }
     */
    async tags({ query, userId, apart = [] }) {
      const { rows, labels, left } = await tagged(query, userId)
      const counts = new Map()
      let total = 0
      const count = (tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1)
      for (const { tags } of rows) {
        if (!tags) { total += 1; continue }
        const away = tags.filter((tag) => apart.includes(tag))
        if (away.length) { away.forEach(count); continue }
        total += 1
        tags.forEach(count)
      }
      const open = (id) => VISIBILITIES.indexOf(id)
      const listed = [...counts].map(([id, n]) => ({ id, label: labels.get(id) ?? tagLabel(id), count: n, ...(apart.includes(id) && { apart: true }) }))
      listed.sort((a, b) => (open(a.id) < 0 ? 0 : 1) - (open(b.id) < 0 ? 0 : 1) || b.count - a.count || a.label.localeCompare(b.label))
      return { tags: listed, total, left }
    },

    /**
     * The slates of a list that match a choice, in the list's order: { ids, left }. apart: as in tags().
     * With `skip` and `limit` the caller takes its page from ids; ids.length is how many there are.
     */
    async pick({ query, userId, only, not, apart = [], sort, collation }) {
      const choice = cleanChoice({ only, not })
      const { rows, left } = await tagged(query, userId, { sort, collation })
      const away = apart.filter((tag) => !choice.only.includes(tag))
      return { left, ids: rows.filter(({ tags }) => tags && !tags.some((tag) => away.includes(tag)) && matchesChoice(tags, choice)).map(({ row }) => row._id) }
    },

    /** Slates already read whole, each with its tags ({ id, label }) for its card, who can open it left out (the card says it). */
    async forCards(slatesRead, userId) {
      const { tags, labels } = await beside(slatesRead, userId)
      return slatesRead.map((slate) => ({
        ...slate,
        kinds: tags(slate, kindsOfMark(kindMark(slate))).filter((tag) => !VISIBILITIES.includes(tag) && tag !== 'plain' && tag !== 'recipe').map((id) => ({ id, label: labels.get(id) ?? TAG_WORDS[id]?.one ?? tagLabel(id) })),
      }))
    },
  }
}

export { cleanChoice, hasChoice }
