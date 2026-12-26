// The Meteor side of the card beside a board Slatebox made for a person (core.mjs): its methods and their limits.
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { principalFromUser } from '../actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../api-token-core.mjs'
import { createToolBoards } from './core.mjs'

const M = CONSTANTS.methods.boardSource
let service = null

/** The service over the app's collections. `shared` is mount.js's deps. */
export function createAppToolBoards(shared) {
  service = createToolBoards({ saveCore: shared.saveCore, resolveSlateForUser: shared.resolveSlateForUser })
  return service
}

const answering = (name) => async function answer(input) {
  const user = this.userId ? await Meteor.users.findOneAsync({ _id: this.userId }) : null
  if (!user || !service) throw new Meteor.Error('not_found', 'This slate is unavailable.')
  try { return await service[name](principalFromUser(user, API_TOKEN_SCOPES), input && typeof input === 'object' ? input : {}) } catch (error) {
    if (Number.isInteger(error?.status) && typeof error?.code === 'string') throw new Meteor.Error(error.code, error.message)
    console.error('[board-source]', error?.code || error?.name)
    throw new Meteor.Error('unavailable', 'That could not be done just now. Try again.')
  }
}
Meteor.methods({ [M.examples]: answering('examples') })
DDPRateLimiter.addRule({ type: 'method', name: M.examples, userId: (userId) => Boolean(userId) }, 12, 60000)
