// The stored files that only a removed slate used (docs/slate-reports.md): out of reach at once when an administrator decides
// Remove, so their own addresses answer nothing any more, and deleted when the slate is (30 days later, or with its owner's
// account). Restored before that, the slate has them again at the same addresses. While a slate is only closed nothing here
// runs. No Meteor.
//
// Which files: what the slate, its versions, what waits on it, its chat, its presentations and what was hidden with it in
// the library name (common/upload-removal.mjs uploadKeysIn), the picture its link showed (options.staticImage) and its
// presentations' share pictures. A file anything else names is kept: another slate, a copy, somebody's own library item.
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

const fits = (doc, selector) => Object.entries(selector).every(([field, want]) => (want?.$in ? want.$in.includes(doc[field]) : doc[field] === want))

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
  const isThere = async (slateId) => Boolean(await collection('slates').findOne({ _id: slateId }, { projection: { _id: 1 } }) || await collection('slateTrash').findOne({ _id: slateId }, { projection: { _id: 1 } }))

  // The slate is back, or gone for good: its files are too. One after another, each off the list once it is done.
  async function settle(slateId) {
    const back = await isThere(slateId)
    const returned = []
    try {
      for (const { from, to } of await asideOf(slateId)) {
        if (back) { if (await move(to, from)) returned.push(from) } else await remove(to)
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
      if (!(await collection('slatePresentations').findOne({ _id: { $ne: card._id }, isPublished: true, imageUrl: card.url }, { projection: { _id: 1 } }))) also.push(card.key)
    }
    if (!keys.size && !also.length) return null
    // restored while this read: its files stay
    if (!(await isRemoved(slateId))) return null
    const except = (name, doc) => own.some((one) => one.collection === name && fits(doc, one.selector))
    const before = new Map((await asideOf(slateId)).map(({ from, to }) => [from, to]))
    const take = async (key) => {
      let to = before.get(key)
      if (!to) {
        to = newKey(key)
        await cases().updateOne({ _id: slateId }, { $push: { aside: { from: key, to } } })
      }
      return move(key, to)
    }
    const done = await removeNow([...keys], { except, also, take })
    if (done.waiting) return now() + AGAIN_FAILED_MS
    return done.kept ? now() + AGAIN_USED_MS : null
  }
}
