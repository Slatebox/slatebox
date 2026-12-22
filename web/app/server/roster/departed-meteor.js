// departed.mjs on this server's collections, and its gate on team claims (AuthManager.userHasClaim). It imports only
// the collections and AuthManager, so any door (projects/access-meteor.js, trash/meteor.js) may import it.
import { MongoInternals } from 'meteor/mongo'
import AuthManager from '../../imports/api/common/AuthManager'
import { Projects } from '../../imports/api/common/models'
import { createDepartedHolds } from './departed.mjs'

const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)

export const departedHolds = createDepartedHolds({
  get identities() { return collection('rosterIdentities') },
  get classes() { return collection('rosterClasses') },
  get connections() { return collection('rosterConnections') },
  projects: Projects.rawCollection(),
  get organizations() { return collection('organizations') },
})

// a team claim counts in a team only while its holder is not someone off the roster whose class sits there
AuthManager.setTeamClaimGate(async (userId, orgId) => !(await departedHolds.heldTeam(userId, orgId)))
