// How a presentation is taken down, and how it goes: its preview picture first, then its row, so no picture is left behind
// that nothing names any more. Every way a presentation goes comes through here (presentation-removal.js holds the
// collections). Runs without Meteor.
import { PUBLISHED_AS } from '../../imports/api/common/presentation-private.mjs'

// (whole rows are read, each with its copy of a slate)
const BATCH = 20
// how many rounds in a row may delete nothing before it is an error, tried again later by whoever asked
const ROUNDS = 5
// of a class slate held for somebody who left (roster/held-slates.mjs): nothing publishes it again
export const HELD_DOWN = Object.freeze({ isPublished: false, heldUnpublished: true })
const PUBLISHED = Object.freeze({ isPublished: '', publishedFor: '', publishedAt: '', snapshotGeneration: '', [PUBLISHED_AS]: '', imageUrl: '', imageWidth: '', imageHeight: '' })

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

  /** The published ones the selector finds come down for good, with their pictures; they themselves stay. Stopped part way, the next run finds the rest. */
  async function hold(selector) {
    const { isPublished: _own, ...rest } = PUBLISHED
    for (const row of await rows.find({ ...selector, isPublished: true }, { projection: { imageUrl: 1 } }).toArray()) {
      await queue(keysOf([row]))
      const before = await rows.findOneAndUpdate({ _id: row._id, isPublished: true }, { $set: { ...HELD_DOWN }, $unset: { ...rest } }, { returnDocument: 'before', includeResultMetadata: false })
      // (again: a run of the queue in between found it still shown, or it was drawn anew)
      if (before) await queue(keysOf([before]))
    }
  }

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

  return { withdraw, hold, remove, keysOf }
}
