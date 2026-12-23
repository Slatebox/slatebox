// The Meteor side of phones.mjs and phones-methods.mjs: the stored Admin › Phones choice, read at most
// every few seconds, phonesOn() for the places a phone's token is checked, and the methods of
// Admin › Phones and Account › Devices.
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { SlateApiTokens, SystemSettings } from '../../imports/api/common/models'
import { isInstanceAdmin } from '../permissions'
import { viewerClient, VIEWER_CLIENT_ID } from '../oauth/viewer.mjs'
import { PHONES_ID, phonesBasis, phonesState } from './phones.mjs'
import { PhonesRefusal, phonesMethods } from './phones-methods.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'

const FRESH_MS = 5000
let cached = null

const storedChoice = () => SystemSettings.findOneAsync({ _id: PHONES_ID }, { fields: { on: 1, by: 1, at: 1, basis: 1 } })

export async function currentPhones({ fresh = false } = {}) {
  if (!fresh && cached && Date.now() - cached.at < FRESH_MS) return cached.state
  const state = phonesState(Meteor.settings, await storedChoice())
  cached = { at: Date.now(), state }
  return state
}

export const phonesOn = async () => (await currentPhones()).on

const methods = phonesMethods({
  settings: () => Meteor.settings,
  clientId: viewerClient(Meteor.settings)?.clientId || VIEWER_CLIENT_ID,
  origin: () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl(),
  stored: storedChoice,
  async choose(on, userId) {
    await SystemSettings.rawCollection().updateOne({ _id: PHONES_ID }, { $set: { on, by: userId, at: new Date(), basis: phonesBasis(Meteor.settings) } }, { upsert: true })
    // This process answers with the new choice at once; others within FRESH_MS.
    cached = null
  },
  tokens: {
    find: (selector) => SlateApiTokens.find(selector, { fields: { tokenHash: 0, refreshHash: 0, refreshHashPrev: 0, codeHash: 0 } }).fetchAsync(),
    revoke: (selector) => SlateApiTokens.updateAsync(selector, { $set: { revokedAt: Date.now() } }, { multi: true }),
  },
  async people(ids) {
    const rows = ids.length ? await Meteor.users.find({ _id: { $in: ids } }, { fields: { profile: 1, emails: 1 } }).fetchAsync() : []
    return new Map(rows.map((user) => [user._id, {
      name: shownName(user) || null,
      email: user.emails?.[0]?.address || null,
    }]))
  },
  isAdmin: isInstanceAdmin,
})

const asMeteor = (fn) => async function call(...args) {
  try {
    return await fn.call(methods, this.userId, ...args)
  } catch (error) {
    if (error instanceof PhonesRefusal) throw new Meteor.Error(error.code, error.message)
    throw error
  }
}

const P = CONSTANTS.methods.phones
const D = CONSTANTS.methods.devices
Meteor.methods({
  [P.status]: asMeteor(methods.status),
  [P.set]: asMeteor(methods.set),
  [P.revoke]: asMeteor(methods.revoke),
  [P.signOutAll]: asMeteor(methods.signOutAll),
  [D.list]: asMeteor(methods.devices),
  [D.revoke]: asMeteor(methods.revokeMine),
  [D.signOutAll]: asMeteor(methods.signOutMine),
})
for (const name of [...Object.values(P), ...Object.values(D)]) {
  DDPRateLimiter.addRule({ type: 'method', name, userId: () => true }, 30, 60000)
}
