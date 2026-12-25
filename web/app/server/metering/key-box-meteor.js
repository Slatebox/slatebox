// Meteor glue for the boxes a person types their own key into (key-box.mjs): Credits (keys.save, meteor.js) and
// Models in the profile and the team settings (ai.update and ai.check, methods/ai/ai-settings.js), and the server's own
// keys (ai.keys.*, ai-control/index.mjs). One count of tries for all of them.
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { MongoInternals } from 'meteor/mongo'
import { emailsOfUser, noKeyProblem, ownAddressProblem, pastedSecretProblem } from '/imports/api/common/pasted-secret.mjs'
import { createWindowQuota } from '../actions/rate-limit.mjs'
import { createKeyBox } from './key-box.mjs'

export const keyBoxProblem = createKeyBox({
  tries: createWindowQuota({ collection: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('apiRateWindows') }),
  checkPassword: async (user, typed) => !(await Accounts._checkPasswordAsync(user, typed))?.error, // eslint-disable-line no-underscore-dangle
})

/** Everything that makes a typed value no key of this provider, or the model typed beside it no model, in words for the person, or null. */
export async function typedKeyProblem(userId, typed, provider, { model = null } = {}) {
  const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { emails: 1, services: 1 } })
  const emails = emailsOfUser(user)
  return pastedSecretProblem(typed, { label: 'key', emails }) || noKeyProblem(typed, provider)
    || ownAddressProblem(model, { label: 'model name', emails }) || keyBoxProblem(user, typed, model)
}
