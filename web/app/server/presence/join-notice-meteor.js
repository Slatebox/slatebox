// The Meteor side of "X joined your slate" (join-notice.mjs): the slate and name reads, the bell line, the index.
// Called from collaborators.init and .refresh (server/methods/collaborators.js) once the room check passed.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import CONSTANTS from '../../imports/api/common/constants'
import { Messages, Slates } from '../../imports/api/common/models'
import { AGENT_MADE_FIELD } from '../../imports/api/common/agent-made.mjs'
import { createJoinNotices, ensureJoinNoticeIndexes } from './join-notice.mjs'

const joinNoticeRows = new Mongo.Collection('slateJoinNotices').rawCollection()
export const joinNotices = createJoinNotices({
  notices: joinNoticeRows,
  slateOf: async (slateId) => {
    const slate = await Slates.rawCollection().findOne({ _id: slateId }, { projection: { userId: 1, shareId: 1, 'options.name': 1, [`options.${AGENT_MADE_FIELD}`]: 1 } })
    return slate ? { userId: slate.userId, shareId: slate.shareId, name: slate.options?.name, madeByAgent: slate.options?.[AGENT_MADE_FIELD] } : null
  },
  nameOf: async (userId) => {
    const person = await Meteor.users.findOneAsync(userId, { fields: { 'profile.firstName': 1, 'profile.lastName': 1 } })
    return person?.profile?.firstName ? `${person.profile.firstName} ${person.profile.lastName || ''}`.trim() : null
  },
  notify: ({ ownerId, text, url }) => Messages.insertAsync({
    timestamp: Date.now(),
    userId: ownerId,
    text,
    read: false,
    priority: 5,
    type: CONSTANTS.messageTypes.system,
    ...(url && { action: { type: CONSTANTS.messageActionTypes.link, url, toolTip: 'Open the slate' } }),
  }),
})
Meteor.startup(() => {
  ensureJoinNoticeIndexes(joinNoticeRows)
    .catch((error) => console.warn(`join notices: indexes not made (${error.message})`))
})
