import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { waitForSessionWipes } from './session-wipe.mjs'
import { SESSIONS_OPEN, SESSIONS_OPEN_REASON } from '../../imports/api/common/reset-words.mjs'

waitForSessionWipes(Accounts, Meteor.server.method_handlers, {
  refusal(error) {
    // (a Meteor.Error is not logged by the method that throws it, so the cause is said here)
    console.error('[sign-out] the sessions of an account could not be ended:', error?.message)
    return new Meteor.Error(SESSIONS_OPEN, SESSIONS_OPEN_REASON)
  },
})
