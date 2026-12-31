// own-team.mjs on the real collections.
import { MongoInternals } from 'meteor/mongo'
import { ownPhone } from '../oauth/viewer-path.mjs'
import { createOwnTeam } from './own-team.mjs'

export const ownTeam = createOwnTeam({
  collection: (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name),
  ownPhone,
})
