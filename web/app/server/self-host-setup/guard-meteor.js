// The Meteor side of guard.mjs on a self-hosted Slatebox: invite-only sign-up
// (settings.selfHosted.signup) and per-address limits on signing in, making an account and
// resetting a password. Imported by meteor.js; nothing here is registered on Slatebox Cloud.
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { createdByServer } from '../common/accounts'
import { addressBucket } from '../metering/client-address.mjs'
import { noteRefusal } from '../limit-refusals.mjs'
import { setupAppliesHere, setupRequired } from './state.js'
import { ADDRESS_LIMITS, TOO_MANY_FAILED, createFailureCounter, signUpRefusal, signupMode } from './guard.mjs'

if (setupAppliesHere) {
  const mode = signupMode(Meteor.settings)

  Accounts.validateNewUser(async (user) => {
    const refusal = signUpRefusal(user, { mode, trusted: createdByServer(), setUp: !(await setupRequired()) })
    if (refusal) throw new Meteor.Error(403, refusal)
    return true
  })

  for (const [name, count, interval] of ADDRESS_LIMITS) {
    DDPRateLimiter.addRule({ type: 'method', name, clientAddress: () => true }, count, interval)
  }

  const failures = createFailureCounter()
  const addressOf = (attempt) => addressBucket(attempt?.connection?.clientAddress)
  const counted = (attempt) => ['password', 'passkey'].includes(attempt?.type)
  Accounts.validateLoginAttempt((attempt) => {
    if (counted(attempt) && failures.blocked(addressOf(attempt))) {
      noteRefusal('failed sign-ins')
      throw new Meteor.Error(429, TOO_MANY_FAILED)
    }
    return attempt.allowed
  })
  Accounts.onLoginFailure((attempt) => {
    if (counted(attempt) && attempt?.error?.error !== 429) failures.record(addressOf(attempt))
  })
}
