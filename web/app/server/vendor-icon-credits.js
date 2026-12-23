// The icon credit legend's record (imports/api/common/vendor-icons/legend.mjs): for each slate,
// whether its legend note was made, whether a person deleted it, and the vendor icon sets it names.
// shapes.apply (deps.iconCredits) and the style bar (iconCredits.get / iconCredits.set) read and
// keep it, so a legend is made once, kept up to date, and never made again once deleted.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { check } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { resolvePresentationSlate } from './methods/creative-slates'
import { cleanRecord } from '../imports/api/common/vendor-icons/legend.mjs'

export const IconCreditLegends = new Mongo.Collection('iconCreditLegends')

/** The store the actions use: { get(slateId), set(slateId, record) }. */
export const iconCreditStore = {
  async get(slateId) {
    const row = slateId ? await IconCreditLegends.findOneAsync({ _id: String(slateId) }) : null
    return row ? cleanRecord(row) : null
  },
  async set(slateId, record) {
    const clean = cleanRecord(record)
    if (!slateId || !clean) return
    await IconCreditLegends.upsertAsync({ _id: String(slateId) }, { $set: { ...clean, updatedAt: new Date() } })
  },
}

// The slate a person may edit, by its address: these are asked by the slate's page.
async function editable(userId, shareId) {
  if (!userId || typeof shareId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(shareId)) throw new Meteor.Error('unavailable')
  const access = await resolvePresentationSlate(shareId, userId, true, null, { inPage: true })
  if (!access?.canEdit) throw new Meteor.Error('unavailable', 'Open a slate you can edit.')
  return access.slateBase
}

Meteor.methods({
  async 'iconCredits.get'(input) {
    check(input, { shareId: String })
    const slate = await editable(this.userId, input.shareId)
    return iconCreditStore.get(slate._id)
  },
  async 'iconCredits.set'(input) {
    check(input, { shareId: String, record: { created: Boolean, deleted: Boolean, sets: [String] } })
    const slate = await editable(this.userId, input.shareId)
    await iconCreditStore.set(slate._id, input.record)
    return true
  },
})

DDPRateLimiter.addRule({ type: 'method', name: (n) => n === 'iconCredits.get' || n === 'iconCredits.set', connectionId: () => true }, 60, 60000)
