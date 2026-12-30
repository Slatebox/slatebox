// own-team.mjs on the real collections.
import { MongoInternals } from 'meteor/mongo'
import { VIEWER_RESOURCE_PATH } from '../oauth/viewer-path.mjs'
import { createOwnTeam } from './own-team.mjs'

export const ownTeam = createOwnTeam({
  collection: (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name),
  // the phone app is the person's own, not an agent of theirs: its tokens keep to no team
  ownPhone: (row) => row.kind === 'oauth' && String(row.resource ?? '').endsWith(VIEWER_RESOURCE_PATH),
})
