// The Meteor side of photos: the studio's published switches (flag.mjs), and photo links (links.mjs, links-http.mjs) with
// their stores. Off by default; while photo links are off no photo is taken and every address answers 404, but what strangers
// sent while they were on is still cleared in its time (the daily sweep, and a deleted slate's or account's links).
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { Slates } from '../../imports/api/common/models'
import { publishedDesign } from '../../imports/api/common/design/parts.mjs'
import { photoLinksOn } from '../../imports/api/common/photos/flag.mjs'
import { canEditSlate, findSlate } from '../common/slate-access'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { singleton } from '../singleton'
import { removeUploadNow } from '../upload-removal'
import { requestAddress, addressBucket, isProxyAddress } from '../metering/client-address.mjs'
import { addressHash } from '../metering/address-store-meteor'
import { PHOTO_CLEAN_LIMITS } from '../common/photo-clean.mjs'
import { photoStore } from './store'
import { createPhotoLinks, photoLinkLimits } from './links.mjs'
import { PHOTO_LINK_PATH, PHOTO_SCRIPT_FILE, photoLinksRouter } from './links-http.mjs'

Meteor.settings.public = Meteor.settings.public || {}
Meteor.settings.public.design = {
  ...publishedDesign(process.env, Meteor.settings),
  photoLinks: photoLinksOn(process.env, Meteor.settings),
}
export const photoLinksHere = () => photoLinksOn(process.env, Meteor.settings)

const PhotoLinks = new Mongo.Collection('photoLinks')
const LinkPhotos = new Mongo.Collection('linkPhotos')
const PhotoLinkCounts = new Mongo.Collection('photoLinkCounts')
const raw = (collection) => collection.rawCollection()
const alive = async (slateId) => Boolean(await Slates.findOneAsync({ _id: slateId }, { fields: { _id: 1 } }))

export const photoLinks = createPhotoLinks({
  links: {
    get: (id) => raw(PhotoLinks).findOne({ _id: id }),
    insert: (link) => raw(PhotoLinks).insertOne(link),
    ofSlate: (slateId) => raw(PhotoLinks).find({ slateId }).sort({ createdAt: -1 }).limit(20).toArray(),
    of: ({ slateIds, userId }) => raw(PhotoLinks).find({ $or: [{ slateId: { $in: slateIds } }, ...(userId ? [{ userId }] : [])] }).toArray(),
    stop: (id, { at, by }) => raw(PhotoLinks).updateOne({ _id: id, stoppedAt: { $exists: false } }, { $set: { stoppedAt: at, stoppedBy: by } }),
    // One more photo, only while there is room and the link is open: two servers can never both take the last place.
    reserve: async (id, most) => (await raw(PhotoLinks).updateOne({ _id: id, added: { $lt: most }, stoppedAt: { $exists: false } }, { $inc: { added: 1 } })).modifiedCount === 1,
    release: (id) => raw(PhotoLinks).updateOne({ _id: id, added: { $gt: 0 } }, { $inc: { added: -1 } }),
    async report(id, report) {
      const { modifiedCount } = await raw(PhotoLinks).updateOne({ _id: id, 'reports.person': { $ne: report.person }, 'reports.place': { $ne: report.place } }, { $push: { reports: report } })
      return { counted: modifiedCount === 1, reports: (await raw(PhotoLinks).findOne({ _id: id }, { projection: { reports: 1 } }))?.reports?.length ?? 0 }
    },
    endedBefore: (at) => raw(PhotoLinks).find({ $or: [{ endsAt: { $lt: at } }, { stoppedAt: { $lt: at } }] }).limit(200).toArray(),
    remove: (id) => raw(PhotoLinks).deleteOne({ _id: id }),
  },
  photos: {
    get: (id) => raw(LinkPhotos).findOne({ _id: id }),
    insert: (photo) => raw(LinkPhotos).insertOne(photo),
    ofSlate: (slateId) => raw(LinkPhotos).find({ slateId }).sort({ createdAt: 1 }).limit(1000).toArray(),
    ofLink: (linkId) => raw(LinkPhotos).find({ linkId }).toArray(),
    remove: async (ids) => (await raw(LinkPhotos).deleteMany({ _id: { $in: ids } })).deletedCount,
  },
  counts: {
    async add(key, by, until) {
      const row = await raw(PhotoLinkCounts).findOneAndUpdate({ _id: key }, { $inc: { n: by }, ...(until && { $setOnInsert: { expiresAt: until } }) }, { upsert: by > 0, returnDocument: 'after', includeResultMetadata: false })
      return row?.n ?? 0
    },
  },
  files: { ...photoStore, letGo: removeUploadNow },
  token: () => Random.secret(32),
  id: () => Random.id(),
  keyed: (text) => addressHash('photo-link', text),
  slateLives: alive,
  // the canvas's own rule, asked each time someone opens the link or its editors look at it
  mayEdit: async (userId, slateId) => Boolean(await Meteor.users.findOneAsync({ _id: userId, isDisabled: { $ne: true }, 'services.sso.revokedAt': null }, { fields: { _id: 1 } })) &&
    canEditSlate(userId, await findSlate({ slateId })),
  limits: photoLinkLimits(Meteor.settings),
  log: (what, details) => console.log(`[photo-links] ${what}`, details), // eslint-disable-line no-console
})

// A deleted slate's, and a deleted account's, links go with the photos nobody put on a slate.
addRemovalHooks({
  slatesRemoved: (slateIds) => photoLinks.forget({ slateIds }),
  accountRemoved: (userId) => photoLinks.forget({ userId }),
})

export const mountPhotoLinks = (app) => app.use(PHOTO_LINK_PATH, photoLinksRouter({
  links: photoLinks,
  on: photoLinksHere,
  nameOf: async (slateId) => (await Slates.findOneAsync({ _id: slateId }, { fields: { 'options.name': 1 } }))?.options?.name ?? '',
  // an address that stands for many callers (a proxy's) is not one person's
  addressOf: (req) => { const address = requestAddress(req); return address && !isProxyAddress(address) ? addressBucket(address) : null },
  script: () => Assets.getTextAsync(PHOTO_SCRIPT_FILE), // eslint-disable-line no-undef
  maxBytes: PHOTO_CLEAN_LIMITS.maxBytes,
  log: (what, details) => console.error(`[photo-links] ${what}`, details), // eslint-disable-line no-console
}))

Meteor.startup(() => {
  // on or off: links turned off again must not keep the photos of people who were never asked. Soon after a start too: a
  // server that is updated every day never reaches its 24th hour (still once a day in all, singleton.js)
  singleton('photoLinks.sweep', 24 * 60 * 60 * 1000, async () => {
    await photoLinks.sweep().catch((error) => console.error('[photo-links] sweep', error?.message)) // eslint-disable-line no-console
  }, { firstAfterMs: 10 * 60 * 1000 })
})
