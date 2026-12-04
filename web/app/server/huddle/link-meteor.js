// The real stores for huddle.link (link.mjs): the slate's open call (HuddleCalls) and whether this server runs calls.
import { Meteor } from 'meteor/meteor'
import { HuddleCalls } from '../../imports/api/common/models'
import { createHuddleLinks } from './link.mjs'

export function meteorHuddleLinks({ quota, appOrigin }) {
  return createHuddleLinks({
    openCall: (shareId) => HuddleCalls.rawCollection().findOne({ shareId, state: 'open' }, { projection: { mode: 1, participants: 1, roomExpAt: 1, provider: 1 } }),
    configured: () => (Meteor.settings.daily?.apiKey ? null : Meteor.settings.public?.env === 'selfhost' ? 'selfhost' : 'cloud'),
    quota,
    appOrigin,
  })
}
