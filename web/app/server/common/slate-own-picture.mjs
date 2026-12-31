// The picture an editor's page takes of a slate (options.staticImage): what a public slate's link shows while a photo of
// somebody's own is on it (shared-picture.mjs). It is a stored file and follows the
// slate's sharing: Share, a class and Delete ask here, and nothing else does (no save, no copy, no move).
//
// pictureFor on the slate says what it was taken for: 'link' (the link's), 'embed' (an embedded slate's, by its own page), or
// 'choice' (somebody put it at a public address themselves). A chosen one stays. One from before this was kept says nothing,
// and counts as the link's. No Meteor.
import { PUBLIC_SLATE, publicSlate } from './share-image.mjs'

const HOUR = 3600_000
const FILE = /^\d{4}\/\d{2}\/(?:\d{2}\/)?([A-Za-z0-9_-]{1,80})_\d{13}\.png$/
const NOT_PUBLIC = Object.freeze({ $or: [{ 'options.isPublic': { $ne: true } }, { 'options.isPrivate': true }, { 'options.isUnlisted': true }] })

/** What these ask of a slate. */
export const PICTURED = Object.freeze({ pictureFor: 1, 'options.id': 1, 'options.staticImage': 1, 'options.isPublic': 1, 'options.isPrivate': 1, 'options.isUnlisted': 1 })

/** The id (options.id) of the slate whose picture this file is, by its name, or null. */
export const slateOfPicture = (key) => (typeof key === 'string' && !/\/present_/.test(key) ? FILE.exec(key)?.[1] ?? null : null)

/** Which of these files a slate shows now: a public one, or one whose picture somebody chose to put there. slates: raw. */
export async function slatePicturesShown(slates, keys, base) {
  const rows = await slates.find({ 'options.id': { $in: [...new Set(keys.map(slateOfPicture))] }, 'options.staticImage': { $in: keys.map((key) => `${base}/${key}`) } },
    { projection: { 'options.staticImage': 1, 'options.isPublic': 1, 'options.isPrivate': 1, 'options.isUnlisted': 1, pictureFor: 1 } }).toArray()
  return rows.filter((row) => publicSlate(row) || row.pictureFor === 'choice').map((row) => row.options.staticImage.slice(base.length + 1))
}

/**
 * slates, trash: raw collections. keyOf(url): a stored file's key, or null. removeNow(key).
 * queue(keys, { waitMs }): looked at then, and removed unless a slate shows it (upload-removal.js). remember(slateId, key): an
 * earlier picture of this slate, kept until release(slateId) says that its pictures go.
 */
export function createSlatePictures({ slates, trash, keyOf, queue, removeNow, remember, release, log = (...words) => console.warn(...words) }) { // eslint-disable-line no-console
  /** The file of this slate's picture when it goes with the link, or null. */
  function fileOf(slate) {
    const key = slate?.pictureFor === 'choice' ? null : keyOf(slate?.options?.staticImage)
    return key && slateOfPicture(key) === String(slate.options.id) ? key : null
  }
  const quietly = async (work) => { try { await work() } catch (error) { log('A slate\'s picture could not be taken away.', error?.name) } }

  // was: the slate as it was while it was public. Only such a one is ever given here: a picture on a slate that was not
  // public before stays as it is, whatever is done with the slate.
  async function drop(stored, at, was, still, again = true) {
    const key = fileOf(was), url = was.options?.staticImage
    let gone = null
    if (key) {
      // written down first, so it goes even when this server stops in between
      await queue([key], { waitMs: HOUR })
      gone = await stored.updateOne({ _id: was._id, [`${at}options.staticImage`]: url, ...still }, { $unset: { [`${at}options.staticImage`]: '', [`${at}options.staticImageTimestamp`]: '', [`${at}pictureFor`]: '' } })
      if (gone.modifiedCount && !await slates.findOne({ 'options.id': was.options.id, 'options.staticImage': url }, { projection: { _id: 1 } })) await removeNow(key)
    }
    if (!gone?.modifiedCount) {
      // (looked at once more after the change)
      const row = again && await stored.findOne({ _id: was._id, ...still }), now = at ? row?.slate : row
      if (now?.options?.staticImage && now.options.staticImage !== url) return drop(stored, at, { ...now, _id: was._id }, still, false)
      if (key) return
    }
    await release(was._id)
  }

  return Object.freeze({
    /** In the change of its sharing (was: the slate as that change found it). */
    leaving: (was) => quietly(async () => {
      const key = publicSlate(was) && fileOf(was)
      if (key) await queue([key], { waitMs: HOUR })
    }),
    /** That change is made. */
    left: (was) => quietly(async () => { if (publicSlate(was)) await drop(slates, '', was, NOT_PUBLIC) }),
    /** It was public, and lies in the trash. (One looked at after a report has its files looked after there: slate-reports/files.mjs.) */
    trashed: (was) => quietly(async () => { if (publicSlate(was)) await drop(trash, 'slate.', was, { checking: { $exists: false } }) }),
    /** These slates are deleted for good: the pictures of the public ones go. */
    deleted: (slateIds) => quietly(async () => {
      for (const was of await slates.find({ _id: { $in: slateIds }, ...PUBLIC_SLATE }, { projection: PICTURED }).toArray()) await drop(slates, '', was, {})
    }),
    /** before: the slate as it was when a new picture took the place of this one. */
    replaced: (before, url) => quietly(async () => {
      const key = ['link', 'embed'].includes(before?.pictureFor) && before.options?.staticImage !== url && fileOf(before)
      if (key) await remember(before._id, key)
    }),
    /** Whether the Share window has a line about this slate's stored picture. */
    async goes(slateId) {
      const slate = await slates.findOne({ _id: slateId, ...PUBLIC_SLATE }, { projection: PICTURED })
      return Boolean(slate && !slate.pictureFor && fileOf(slate))
    },
  })
}

// What makes slates private without Meteor (roster/held-slates.mjs) finds them here; slate-own-picture-meteor.js puts them in.
let here = { leaving: async () => {}, left: async () => {}, trashed: async () => {} }
export const usePictures = (pictures) => { here = pictures }
/** A public slate in `slates`, or (inTrash) one in the trash, is closed by change(). was: the slate as it was before (PICTURED). */
export async function closing(was, change, { inTrash = false } = {}) {
  if (!inTrash) await here.leaving(was)
  const out = await change()
  await (inTrash ? here.trashed(was) : here.left(was))
  return out
}
