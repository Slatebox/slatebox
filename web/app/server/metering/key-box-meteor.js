// Meteor glue for the boxes a person types their own key into (key-box.mjs): Credits (keys.save, meteor.js) and
// Models in the profile and the team settings (ai.update and ai.check, methods/ai/ai-settings.js), and the server's own
// keys (ai.keys.*, ai-control/index.mjs). Every other service's key asks through key-box.mjs. One count of tries for all of them.
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { MongoInternals } from 'meteor/mongo'
import { emailsOfUser, noKeyProblem, ownAddressProblem, pastedSecretProblem } from '/imports/api/common/pasted-secret.mjs'
import { createWindowQuota } from '../actions/rate-limit.mjs'
import { createKeyBox, setOwnSignInCheck } from './key-box.mjs'

export const keyBoxProblem = createKeyBox({
  tries: createWindowQuota({ collection: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('apiRateWindows') }),
  checkPassword: async (user, typed) => !(await Accounts._checkPasswordAsync(user, typed))?.error, // eslint-disable-line no-underscore-dangle
})

const personOf = (userId) => Meteor.users.findOneAsync({ _id: userId }, { fields: { emails: 1, services: 1 } })
const firstOf = (list, problem) => list.reduce((words, one) => words || problem(one), null)

/**
 * Everything that makes a typed value no key of this provider, or the model typed beside it no model, in words for the
 * person, or null. The model is compared with the person's own address only, which is no try. name: what an administrator
 * calls the key (it may well be somebody's address).
 */
export async function typedKeyProblem(userId, typed, provider, { model = null, modelLabel = 'model name', name = null, parts = false } = {}) {
  const user = await personOf(userId)
  const emails = emailsOfUser(user)
  return firstOf([...(parts ? `${typed ?? ''}`.split(':') : []), typed], (text) => pastedSecretProblem(text, { label: 'key', emails }))
    || noKeyProblem(typed, provider) || ownAddressProblem(model, { label: modelLabel, emails })
    || keyBoxProblem(user, { value: typed, parts }, { value: name, label: 'name' })
}

// every other box that takes another service's key asks through key-box.mjs
setOwnSignInCheck(async (userId, fields) => {
  const user = await personOf(userId)
  const emails = emailsOfUser(user)
  return firstOf(fields, ({ value, label }) => ownAddressProblem(value, { label, emails })) || keyBoxProblem(user, ...fields)
})
