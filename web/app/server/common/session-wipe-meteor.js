import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { keepSessionMarks, waitForSessionWipes } from './session-wipe.mjs'
import { SESSIONS_OPEN, SESSIONS_OPEN_REASON } from '../../imports/api/common/reset-words.mjs'

waitForSessionWipes(Accounts, Meteor.server.method_handlers, {
  refusal(error) {
    // (a Meteor.Error is not logged by the method that throws it, so the cause is said here)
    console.error('[sign-out] the sessions of an account could not be ended:', error?.message)
    return new Meteor.Error(SESSIONS_OPEN, SESSIONS_OPEN_REASON)
  },
})
keepSessionMarks(Accounts, Meteor.server.method_handlers, {
  refused: (words) => new Meteor.Error(words),
  tryAgain(error) {
    if (error) console.error('[sign-out] a session could not be traded:', error.message)
    return new Meteor.Error('try-again', 'That did not work. Try again in a moment.')
  },
})
