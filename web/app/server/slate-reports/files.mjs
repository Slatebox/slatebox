// The stored files that only a removed slate used (docs/slate-reports.md): out of reach at once when an administrator decides
// Remove, so their own addresses answer nothing any more, and deleted when the slate is (30 days later, or with its owner's
// account). Restored before that, the slate has them again at the same addresses. While a slate is only closed nothing here
// runs. No Meteor.
//
// Which files: what the slate, its versions, what waits on it, its chat, its presentations and what was hidden with it in
// the library name (common/upload-removal.mjs uploadKeysIn), the picture its link showed (options.staticImage) and its
// presentations' share pictures. A file anything else names is kept: another slate, a copy, somebody's own library item.
// Another removed slate is no such use: a picture two of them name is out of reach once both are removed. It stands on the
// case of each, lies in one place, and whichever is restored first brings it back; gone for good with one, the other has it.
// What decides is the moment a file is set aside. What names it by then keeps it where it is, so who names it is asked again
// right after the move, and a file that something saved before the move names goes back at once. A name written later, into a
// slate, a version or a presentation, neither brings a file back nor keeps it: only the removed slate itself, restored, does.
//
// A name like Logo.png from before 2026 is not one the reference check reads, so such a file stays; so does an earlier
// picture of the slate that nothing names any more.
import { ownedSnapshotKey } from '../common/presentationSnapshot.mjs'
import { uploadKeysIn } from '../common/upload-removal.mjs'
import { purgeSelectors } from '../trash/core.mjs'

const HOUR = 3600_000
/** When to look again: after a failure, and while something else still names one of the files. */
export const AGAIN_FAILED_MS = HOUR
export const AGAIN_USED_MS = 24 * HOUR

/** When a document was last written, as far as it says so itself, or null: the latest time it carries. */
const WRITTEN = ['lastSaved', 'updatedAt', 'editedAt', 'publishedAt', 'savedAt', 'createdAt', 'created', 'timestamp', 'at', 'date']
export function writtenAt(doc) {
  const times = WRITTEN.map((field) => doc?.[field]).filter((value) => value instanceof Date || typeof value === 'number' || typeof value === 'string').map((value) => new Date(value).getTime()).filter(Number.isFinite)
  return times.length ? Math.max(...times) : null
}

/** Where a slate's own documents are: { collection, selector }, one field each. items: library items hidden with it. */
export function ownDocuments({ slateId, shareId, items = [] }) {
  return [
    { collection: 'slateTrash', selector: { _id: slateId } },
    ...purgeSelectors({ _id: slateId, shareId }),
    { collection: 'agentSuggestions', selector: { slateId } },
    ...(shareId ? ['slatePresentations', 'slatePresentationConversations'].map((collection) => ({ collection, selector: { slateShareId: shareId } })) : []),
    { collection: 'libraryItems', selector: { hiddenBySlate: slateId } },
    ...(items.length ? [{ collection: 'libraryVersions', selector: { itemId: { $in: items } } }] : []),
  ]
}

/**
 * deps: collection(name) → a raw collection; checked(slateId) → its row in the trash's store, or null;
 *   removeNow(keys, { except(name, doc), also, take(key) }) → { removed, kept, waiting } (common/upload-removal.mjs);
 *   there(key) → whether a file lies at that address; move(from, to) → whether there was such a file (both common/set-aside.js);
 *   remove(key); uncache(keys): the CDN forgets them;
 *   newKey(key) → a random name for a file set aside; base() → the file store's address; keyOf(url) → the key of a stored
 *   file's address, or null; now
 * What was set aside stands on the slate's case, `aside: [{ from, to }]`, written before a file is moved, and until who names it
 * was asked again, `asked: [{ from, at }]` with the time it went: a server that stops in between leaves the question open.
 */
export function createSlateFiles({ collection, checked, removeNow, there, move, remove, uncache = async () => {}, newKey, base, keyOf, now = Date.now }) {
  const cases = () => collection('slateReportCases')
  const asideOf = async (slateId) => (await cases().findOne({ _id: slateId }, { projection: { aside: 1 } }))?.aside || []
  const isRemoved = async (slateId) => (await checked(slateId))?.checking?.state === 'removed'
  /** 'back': the slate is there, or in its owner's trash or closed again. 'going': being deleted, which may stop part way. 'gone': for good. */
  async function whereIs(slateId) {
    if (await collection('slates').findOne({ _id: slateId }, { projection: { _id: 1 } })) return 'back'
    const row = await collection('slateTrash').findOne({ _id: slateId }, { projection: { purgingAt: 1, 'checking.state': 1 } })
    if (!row) return 'gone'
    return row.purgingAt || row.checking?.state === 'removed' ? 'going' : 'back'
  }
  /** Where else a file set aside may lie: the other removed slates that name it. */
  async function elsewhere(from, to) {
    const rows = await cases().find({ 'aside.from': from }, { projection: { aside: 1 } }).toArray()
    return rows.flatMap((one) => (one.aside || []).filter((file) => file.from === from && file.to !== to).map((file) => file.to))
  }

  // At its address again, and so on nobody's list: set aside anew, who names it is asked anew.
  async function bringBack(place, from) {
    if (!(await move(place, from))) return false
    await cases().updateMany({ 'aside.from': from }, { $pull: { aside: { from }, asked: { from } } })
    return true
  }

  // The slate is back, or gone for good: its files are too. One after another, each off the list once it is done.
  async function settle(slateId) {
    const where = await whereIs(slateId)
    if (where === 'going') return now() + AGAIN_FAILED_MS
    const returned = []
    try {
      for (const { from, to } of await asideOf(slateId)) {
        const others = await elsewhere(from, to)
        if (where === 'back') {
          for (const place of [to, ...others]) if (await bringBack(place, from)) { returned.push(from); break }
        } else if (!others.length || !(await move(to, others[0]))) await remove(to)
        await cases().updateOne({ _id: slateId }, { $pull: { aside: { to }, asked: { from } } })
      }
    } finally {
      // (a cache may hold the answer that nothing is there)
      if (returned.length) await uncache(returned)
    }
    return null
  }

  // The picture the slate's link showed, when it is this slate's own: the name the server gave it, and no other slate shows it.
  async function preview(slate) {
    const url = slate?.options?.staticImage
    const id = String(slate?.options?.id ?? '')
    const key = keyOf(url)
    if (!key || !/^[A-Za-z0-9_-]{1,80}$/.test(id) || !new RegExp(`(?:^|/)${id}_\\d+\\.(?:png|svg)$`).test(key)) return null
    return { key, named: () => collection('slates').find({ 'options.id': id, 'options.staticImage': url }).toArray() }
  }

  /**
   * The documents of every removed slate: (name, doc) → the slate a document is one of, or undefined. Their own (ownDocuments)
   * are one field each, so all of them are asked at once.
   */
  async function removedOwners({ slateId, shareId }) {
    const rows = await collection('slateTrash').find({ 'checking.state': 'removed' }, { projection: { _id: 1, shareId: 1 } }).toArray()
    const items = await collection('libraryItems').find({ hiddenBySlate: { $in: rows.map((row) => row._id) } }, { projection: { _id: 1, hiddenBySlate: 1 } }).toArray()
    const owners = new Map() // collection → [[field, Map(value → slate)]]
    for (const row of rows) {
      for (const { collection: name, selector } of ownDocuments({ slateId: row._id, shareId: row.shareId || (row._id === slateId && shareId) || null, items: items.filter((one) => one.hiddenBySlate === row._id).map((one) => one._id) })) {
        const [[field, want]] = Object.entries(selector)
        if (!owners.has(name)) owners.set(name, new Map())
        const byField = owners.get(name)
        if (!byField.has(field)) byField.set(field, new Map())
        for (const value of want?.$in || [want]) byField.get(field).set(value, row._id)
      }
    }
    return (name, doc) => {
      for (const [field, slates] of owners.get(name) || []) if (slates.has(doc[field])) return slates.get(doc[field])
      return undefined
    }
  }

  /** Set the files of a removed slate aside, bring back those of a restored one, delete those of one that is gone. → when to look again (ms), or null: nothing is left to do. */
  return async function settleFiles({ slateId, shareId }) {
    const next = await setAside({ slateId, shareId })
    // restored, or deleted for good, before this or while it ran
    return await isRemoved(slateId) ? next : settle(slateId)
  }

  async function setAside({ slateId, shareId }) {
    const row = await checked(slateId)
    if (row?.checking?.state !== 'removed') return null
    const items = (await collection('libraryItems').find({ hiddenBySlate: slateId }, { projection: { _id: 1 } }).toArray()).map((one) => one._id)
    const own = ownDocuments({ slateId, shareId: row.shareId || shareId || null, items })
    const keys = new Set()
    const cards = []
    const ownerOf = await removedOwners({ slateId, shareId })
    const shared = new Map() // another removed slate → the files of this one it names too
    const except = (name, doc) => {
      const owner = ownerOf(name, doc)
      if (owner && owner !== slateId) shared.set(owner, new Set([...(shared.get(owner) || []), ...uploadKeysIn(doc), ...(name === 'slatePresentations' ? [keyOf(doc.imageUrl)] : [])]))
      return owner !== undefined
    }
    for (const { collection: name, selector } of own) {
      for await (const doc of collection(name).find(selector)) {
        uploadKeysIn(doc).forEach((key) => keys.add(key))
        const card = name === 'slatePresentations' && ownedSnapshotKey(doc.imageUrl, base(), doc._id, doc.snapshotGeneration)
        if (card) cards.push({ _id: doc._id, url: doc.imageUrl, key: card })
      }
    }
    // The pictures the reference check does not read, each with who else shows it: the slate's link, a copy of a presentation.
    const shown = await preview(row.slate)
    const pictures = new Map(shown ? [[shown.key, { name: 'slates', find: shown.named }]] : [])
    for (const card of cards) pictures.set(card.key, { name: 'slatePresentations', find: () => collection('slatePresentations').find({ _id: { $ne: card._id }, isPublished: true, imageUrl: card.url }).toArray() })
    const namedBy = async ({ name, find }, by = () => true) => (await find()).some((doc) => (name === 'slates' || !except(name, doc)) && by(doc))

    // restored while this read: its files stay
    if (!(await isRemoved(slateId))) return null
    const noted = await cases().findOne({ _id: slateId }, { projection: { aside: 1, asked: 1 } })
    const before = new Map((noted?.aside || []).map(({ from, to }) => [from, to]))
    const open = new Map((noted?.asked || []).map(({ from, at }) => [from, at])) // file → when it went, while who names it is still to be asked again
    // Only what still lies at its address is asked about: what was set aside, here or with another removed slate, stays so.
    const mine = []
    for (const key of keys) if (await there(key)) mine.push(key)
    const also = []
    for (const [key, picture] of pictures) if (await there(key) && !(await namedBy(picture))) also.push(key)
    const take = async (key) => {
      if (!before.has(key)) {
        // the other removed slates that name it by now have it on their cases too, whichever of them comes back or goes first
        for (const [other, names] of shared) {
          if (names.has(key)) await cases().updateOne({ _id: other, 'aside.from': { $ne: key } }, { $push: { aside: { from: key, to: newKey(key) } } })
        }
        before.set(key, newKey(key))
        await cases().updateOne({ _id: slateId }, { $push: { aside: { from: key, to: before.get(key) } } })
      }
      await went(key)
      const moved = await move(key, before.get(key))
      if (moved) await went(key)
      return moved
    }
    // (the time before the move stands there first: a server that stops half way leaves the earlier one)
    const went = async (key) => {
      const at = now()
      await cases().updateOne({ _id: slateId }, { $push: { asked: { from: key, at } } })
      await cases().updateOne({ _id: slateId }, { $pull: { asked: { from: key, at: { $lt: at } } } })
      open.set(key, at)
    }
    const done = await removeNow(mine, { except, also, take })
    if (done.waiting) return now() + AGAIN_FAILED_MS
    if (!open.size) return done.kept ? now() + AGAIN_USED_MS : null

    // Named meanwhile, by something saved before the file went: it goes back.
    const by = (key) => (doc) => !(writtenAt(doc) > open.get(key))
    const named = new Set()
    const again = await removeNow([...open.keys()].filter((key) => keys.has(key)), {
      except: (name, doc) => {
        if (!except(name, doc)) for (const key of uploadKeysIn(doc)) if (open.has(key) && by(key)(doc)) named.add(key)
        return true
      },
      take: async () => false,
    })
    if (again.waiting) return now() + AGAIN_FAILED_MS
    for (const [key, picture] of pictures) if (open.has(key) && await namedBy(picture, by(key))) named.add(key)
    const returned = []
    try {
      for (const key of open.keys()) {
        if (named.has(key) && await bringBack(before.get(key), key)) returned.push(key)
        else await cases().updateOne({ _id: slateId }, { $pull: { asked: { from: key } } })
      }
    } finally {
      if (returned.length) await uncache(returned)
    }
    return done.kept || returned.length ? now() + AGAIN_USED_MS : null
  }
}
