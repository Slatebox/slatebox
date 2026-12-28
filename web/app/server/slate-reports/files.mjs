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
// Something that names a file only after it was set aside has it again when the removed slate is gone for good: who names it
// is asked once more right before anything is deleted.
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
 *   move(from, to) → whether there was such a file (common/set-aside.js); remove(key); uncache(keys): the CDN forgets them;
 *   newKey(key) → a random name for a file set aside; base() → the file store's address; keyOf(url) → the key of a stored
 *   file's address, or null; now
 * What was set aside stands on the slate's case, `aside: [{ from, to }]`, written before a file is moved.
 */
export function createSlateFiles({ collection, checked, removeNow, move, remove, uncache = async () => {}, newKey, base, keyOf, now = Date.now }) {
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

  // The slate is back, or gone for good: its files are too. One after another, each off the list once it is done.
  async function settle(slateId, shareId) {
    const where = await whereIs(slateId)
    if (where === 'going') return now() + AGAIN_FAILED_MS
    const aside = await asideOf(slateId)
    const free = new Set() // nothing but removed slates names it
    if (where === 'gone' && aside.length) {
      const ownerOf = await removedOwners({ slateId, shareId })
      const done = await removeNow(aside.map((file) => file.from), { except: (name, doc) => ownerOf(name, doc) !== undefined, take: async (key) => { free.add(key); return false } })
      if (done.waiting) return now() + AGAIN_FAILED_MS
    }
    const returned = []
    try {
      for (const { from, to } of aside) {
        const others = await elsewhere(from, to)
        if (where === 'back' || !free.has(from)) {
          for (const place of [to, ...others]) if (await move(place, from)) { returned.push(from); break }
        } else if (!others.length || !(await move(to, others[0]))) await remove(to)
        await cases().updateOne({ _id: slateId }, { $pull: { aside: { to } } })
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
    return await collection('slates').findOne({ 'options.id': id, 'options.staticImage': url }, { projection: { _id: 1 } }) ? null : key
  }

  /**
   * The documents of every removed slate, and of this one also when it is gone for good and something of it was left:
   * (name, doc) → the slate a document is one of, or undefined. Their own (ownDocuments) are one field each, so all of them
   * are asked at once.
   */
  async function removedOwners({ slateId, shareId }) {
    const rows = await collection('slateTrash').find({ 'checking.state': 'removed' }, { projection: { _id: 1, shareId: 1 } }).toArray()
    if (!rows.some((row) => row._id === slateId)) rows.push({ _id: slateId, shareId })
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

  /** Set the files of a removed slate aside, bring back those of a restored one, delete those of one that is gone and nobody else uses. → when to look again (ms), or null: nothing is left to do. */
  return async function settleFiles({ slateId, shareId }) {
    const next = await setAside({ slateId, shareId })
    // restored, or deleted for good, before this or while it ran
    return await isRemoved(slateId) ? next : settle(slateId, shareId)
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
    const shown = await preview(row.slate)
    const also = shown ? [shown] : []
    for (const card of cards) {
      // (a copy of a presentation may show the same picture)
      const same = await collection('slatePresentations').find({ _id: { $ne: card._id }, isPublished: true, imageUrl: card.url }).toArray()
      if (same.filter((doc) => !except('slatePresentations', doc)).length === 0) also.push(card.key)
    }
    if (!keys.size && !also.length) return null
    // restored while this read: its files stay
    if (!(await isRemoved(slateId))) return null
    const before = new Map((await asideOf(slateId)).map(({ from, to }) => [from, to]))
    const take = async (key) => {
      let to = before.get(key)
      if (!to) {
        to = newKey(key)
        await cases().updateOne({ _id: slateId }, { $push: { aside: { from: key, to } } })
      }
      // the other removed slates that name it have it on their cases too, whichever of them comes back or goes first
      for (const [other, names] of shared) {
        if (names.has(key)) await cases().updateOne({ _id: other, 'aside.from': { $ne: key } }, { $push: { aside: { from: key, to: newKey(key) } } })
      }
      return move(key, to)
    }
    const done = await removeNow([...keys], { except, also, take })
    if (done.waiting) return now() + AGAIN_FAILED_MS
    return done.kept ? now() + AGAIN_USED_MS : null
  }
}
