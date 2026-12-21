import { Meteor } from 'meteor/meteor'

/** Whether what this account has running waits until its person has looked (./core.mjs). */
// eslint-disable-next-line import/prefer-default-export
export const accountHeld = async (userId) => Boolean(typeof userId === 'string' && userId
  && await Meteor.users.findOneAsync({ _id: userId, accountHold: { $exists: true } }, { fields: { _id: 1 } }))
