// The stored files that only a removed slate used (docs/slate-reports.md): gone at once when an administrator decides
// Remove, so their own addresses answer nothing any more. While a slate is only closed nothing here runs. No Meteor.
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
 *   removeNow(keys, { except(name, doc), also }) → { removed, kept, waiting } (common/upload-removal.mjs);
 *   base() → the file store's address; keyOf(url) → the key of a stored file's address, or null; now
 */
export function createSlateFiles({ collection, checked, removeNow, base, keyOf, now = Date.now }) {
  // The picture the slate's link showed, when it is this slate's own: the name the server gave it, and no other slate shows it.
  async function preview(slate) {
    const url = slate?.options?.staticImage
    const id = String(slate?.options?.id ?? '')
    const key = keyOf(url)
    if (!key || !/^[A-Za-z0-9_-]{1,80}$/.test(id) || !new RegExp(`(?:^|/)${id}_\\d+\\.(?:png|svg)$`).test(key)) return null
    return await collection('slates').findOne({ 'options.id': id, 'options.staticImage': url }, { projection: { _id: 1 } }) ? null : key
  }

  /** → when to look again (ms), or null: nothing is left to do, or the slate is not a removed one any more. */
  return async function removeFiles({ slateId, shareId }) {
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
    if ((await checked(slateId))?.checking?.state !== 'removed') return null
    const except = (name, doc) => own.some((one) => one.collection === name && fits(doc, one.selector))
    const done = await removeNow([...keys], { except, also })
    if (done.waiting) return now() + AGAIN_FAILED_MS
    // what is gone is not named as a picture to show: brought back, the slate's link has the plain card until its next picture
    if (shown) await collection('slateTrash').updateOne({ _id: slateId, checking: { $exists: true } }, { $unset: { 'slate.options.staticImage': '', 'slate.options.staticImageTimestamp': '' } })
    for (const card of cards) if (also.includes(card.key)) await collection('slatePresentations').updateOne({ _id: card._id, imageUrl: card.url }, { $unset: { imageUrl: '', imageWidth: '', imageHeight: '' } })
    return done.kept ? now() + AGAIN_USED_MS : null
  }
}
