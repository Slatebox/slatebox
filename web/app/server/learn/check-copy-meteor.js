// The Meteor side of check-copy.mjs, on the real collections. It imports no other part of Learn, so the doors a slate opens
// through (methods/slates.js, common/relay-seats-meteor.js, publications.js) can ask it.
import { MongoInternals } from 'meteor/mongo'
import { Projects } from '../../imports/api/common/models'
import { API_TOKEN_SCOPES } from '../api-token-core.mjs'
import { principalFromUser } from '../actions/principal.mjs'
import { createCheckCopies } from './check-copy.mjs'
import { createLearnAttempts } from './attempts.mjs'

const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
const FIELDS = { projection: { rootId: 1, 'course.path': 1 } }

export const checkCopies = createCheckCopies({
  async driveOf(projectId) {
    const found = await Projects.rawCollection().findOne({ _id: projectId }, FIELDS)
    return !found || !found.rootId || found.rootId === found._id ? found : Projects.rawCollection().findOne({ _id: found.rootId }, FIELDS)
  },
  attempts: { mine: (...asked) => createLearnAttempts({ collection: collection('learnAttempts') }).mine(...asked) },
  principalOf: (user) => principalFromUser(user, API_TOKEN_SCOPES),
})
