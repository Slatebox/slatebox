// The real stores and sender for invite by email (email-invites.mjs): the slateEmailInvites collection, the app's mail
// path and the account's name. A pending invite is gone 30 days after it lapses (TTL); sent ones are kept as long so
// the per-address and per-sender limits can count them.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Email } from 'meteor/email'
import { Random } from 'meteor/random'
import { Accounts } from 'meteor/accounts-base'
import { Organizations, Slates } from '../../imports/api/common/models'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { shortName } from '../../imports/api/common/short-name.mjs'
import { createEmailInvites, inviteMailBlock } from './email-invites.mjs'
import { apartFrom } from '../blocks/meteor'

const SlateEmailInvites = new Mongo.Collection('slateEmailInvites')
const DAY = 24 * 3_600_000
const mailAvailable = () => Boolean(process.env.MAIL_URL || Meteor.settings.packages?.email?.service)

export function meteorEmailInvites({ manageInvite, appOrigin }) {
  const invites = SlateEmailInvites.rawCollection()
  return createEmailInvites({
    store: {
      insert: (doc) => invites.insertOne({ ...doc, purgeAt: new Date((doc.expiresAt || doc.createdAt) + 30 * DAY) }),
      update: (id, set) => invites.updateOne({ _id: id }, { $set: set }),
      claim: (id, from, set, { ownerId, notExpiredAt } = {}) => invites.findOneAndUpdate(
        { _id: id, state: from, ...(ownerId && { ownerId }), ...(notExpiredAt && { expiresAt: { $gt: notExpiredAt } }) },
        { $set: set },
        { returnDocument: 'before', includeResultMetadata: false },
      ),
      pendingFor: (shareId, ownerId, at) => invites.find({ shareId, ownerId, state: 'pending', expiresAt: { $gt: at } }, { sort: { createdAt: 1 }, limit: 20 }).toArray(),
      countPending: (shareId, at) => invites.countDocuments({ shareId, state: 'pending', expiresAt: { $gt: at } }),
      countSent: ({ ownerId, since }) => invites.countDocuments({ ownerId, state: 'sent', sentAt: { $gte: since } }),
      countToAddress: ({ key, since }) => invites.countDocuments({ addressKey: key, state: 'sent', sentAt: { $gte: since } }),
      ownedSlate: async (shareId, ownerId) => {
        const slate = await Slates.rawCollection().findOne({ shareId, userId: ownerId }, { projection: { _id: 1, orgId: 1, 'options.name': 1 } })
        return slate ? { _id: slate._id, orgId: slate.orgId, name: slate.options?.name || '' } : null
      },
    },
    manageInvite,
    sendMail: (mail) => Email.sendAsync({ from: Meteor.settings.mailFrom || 'no-reply@slatebox.com', ...mail }),
    mailBlock: (email) => inviteMailBlock({ settings: Meteor.settings, mailAvailable: mailAvailable(), email }),
    accountOf: (userId) => Meteor.users.rawCollection().findOne({ _id: userId }, { projection: { _id: 1, classroom: 1, emails: 1 } }),
    async keptApart(ownerId, address) {
      const others = await apartFrom(ownerId)
      return Boolean(others) && others.has((await Accounts.findUserByEmail(address, { fields: { _id: 1 } }))?._id)
    },
    // Slatebox Cloud emails invitations only for a confirmed address (as users.invite); a self-hosted server's own rules
    cloud: () => Meteor.settings.public?.payments?.cloud === true,
    userName: async (userId) => {
      try {
        // it goes to someone outside: only a name they gave themselves, never the first part of their address
        const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { isAnonymous: 1, profile: 1 } })
        return user && user.isAnonymous !== true && shownName(user) ? shortName(user) : ''
      } catch {
        return ''
      }
    },
    teamName: async (slate) => (slate?.orgId && (await Organizations.findOneAsync({ _id: slate.orgId }, { fields: { name: 1 } }))?.name) || '',
    appOrigin,
    newId: () => Random.id(17),
  })
}

Meteor.startup(async () => {
  const invites = SlateEmailInvites.rawCollection()
  await invites.createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 })
  await invites.createIndex({ shareId: 1, ownerId: 1, state: 1 })
  await invites.createIndex({ ownerId: 1, state: 1, sentAt: 1 })
  await invites.createIndex({ addressKey: 1, state: 1, sentAt: 1 })
})
