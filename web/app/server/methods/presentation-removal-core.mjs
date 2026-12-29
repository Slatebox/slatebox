// How a presentation is taken down, and how it goes: its preview picture first, then its row, so no picture is left behind
// that nothing names any more. Every way a presentation goes comes through here (presentation-removal.js holds the
// collections). Runs without Meteor.

// (whole rows are read, each with its copy of a slate)
const BATCH = 20
// how many rounds in a row may delete nothing before it is an error, tried again later by whoever asked
const ROUNDS = 5
const PUBLISHED = Object.freeze({ isPublished: '', publishedFor: '', publishedAt: '', snapshotGeneration: '', imageUrl: '', imageWidth: '', imageHeight: '' })

/**
 * rows: the presentations (a raw collection); keyOf(imageUrl, id): the file of that presentation's own preview, or null;
 * queue(keys): the files are removed by the next run of the removal queue, unless a published presentation still shows them
 * (upload-removal.mjs previews). release(rows): the pictures they show, and the copies made for them, are looked at in three
 * days and go when nothing else shows them. Both throw when they could not write that down.
 */
export function createPresentationRemoval({ rows, keyOf, queue, release = async () => {} }) {
  const keysOf = (list) => [...new Set(list.map((row) => row?.imageUrl && keyOf(row.imageUrl, row._id)).filter(Boolean))]

  /**
   * A published version comes down: its picture is taken off it, and every picture still being drawn for it is refused, in
   * one write. → the row as it was, or null when there was none to take down.
   */
  const withdraw = (query) => rows.findOneAndUpdate(query, { $unset: { ...PUBLISHED } }, { returnDocument: 'before', includeResultMetadata: false })

  /** The presentations the selector finds are deleted. Stopped part way, the next run finds the rest. → how many went. */
  async function remove(selector) {
    let removed = 0
    let still = 0
    for (;;) {
      const found = await rows.find(selector, { limit: BATCH }).toArray()
      if (!found.length) return removed
      await release(found)
      await queue(keysOf(found))
      // (one drawn since they were read; and none is put on them from here on)
      const down = []
      for (const row of found) if (row.isPublished || row.imageUrl) down.push(await withdraw({ _id: row._id }))
      const since = keysOf(down)
      if (since.length) await queue(since)
      // (one published again since has a new picture: it stays for the next round, which takes both)
      const { deletedCount } = await rows.deleteMany({ _id: { $in: found.map((row) => row._id) }, isPublished: { $ne: true } })
      removed += deletedCount
      still = deletedCount ? 0 : still + 1
      if (still === ROUNDS) throw new Error('presentations were published again and again while they were being deleted')
    }
  }

  return { withdraw, remove, keysOf }
}
