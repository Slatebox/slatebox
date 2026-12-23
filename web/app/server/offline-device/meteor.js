// The Meteor side of account-gone.mjs: one method, for anyone (the asking page is signed out by then), counted per address.
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { accountGone } from './account-gone.mjs'

const users = { findOne: (selector, { projection }) => Meteor.users.findOneAsync(selector, { fields: projection }) }

Meteor.methods({
  async [CONSTANTS.methods.offlineDevice.accountGone](input) {
    const answer = await accountGone({ users, userId: input?.userId })
    if (!answer) throw new Meteor.Error(400, 'That is not an account id.', 'bad_request')
    return answer
  },
})

// a page asks about the one account it held: a few a minute per connection, and per network address (a school's
// computers share one) enough for a class signing out at once
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.offlineDevice.accountGone, connectionId: () => true }, 5, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.offlineDevice.accountGone, clientAddress: () => true }, 120, 3600000)
