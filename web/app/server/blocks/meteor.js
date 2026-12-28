// People kept apart (core.mjs) on this server's collections. It imports only the collections, so every door of the slate
// rule (common/slate-access.js, methods/slates.js, projects/access-meteor.js, api-token-auth.mjs) may import it. The
// methods are slate-reports/meteor.js's.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { slateReportsHere } from '../../imports/api/common/slate-reports/offer.mjs'
import { createBlocks } from './core.mjs'

export const PersonBlocks = new Mongo.Collection('personBlocks')

const users = () => Meteor.users.rawCollection()
export const blocks = createBlocks({
  blocks: PersonBlocks.rawCollection(),
  users: users(),
  on: slateReportsHere,
  // apartAt is one of the fields a live seat rests on (common/relay-seat-prints.mjs): their open slates are asked again
  // within seconds. Never published to a browser.
  changed: (ids) => users().updateMany({ _id: { $in: ids } }, { $set: { apartAt: new Date() } }),
})
export const { apart, apartFrom } = blocks
