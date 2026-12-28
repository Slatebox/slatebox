// Runs server work written for a Meteor method as one person, where no method runs: a token's request (methods/users.js
// teamInvitationService). Meteor.userId(), Meteor.userAsync() and every check see that person exactly as over a connection
// of theirs, and there is no connection (as leave-save-meteor.js does for a page's last save).
import { Meteor } from 'meteor/meteor'
import { DDP } from 'meteor/ddp-client'
import { Random } from 'meteor/random'

function apart(userId, work) {
  const fields = {
    isSimulation: false,
    userId,
    setUserId: () => { throw new Meteor.Error('not-allowed', 'This signs no one in.') },
    connection: null,
    randomSeed: Random.id(),
  }
  // Meteor's own invocation (ddp-common, there with ddp-server; not a package this app names), or its fields alone
  const MethodInvocation = globalThis.Package?.['ddp-common']?.DDPCommon?.MethodInvocation
  const invocation = MethodInvocation ? new MethodInvocation(fields) : { ...fields, unblock() {} }
  return DDP._CurrentMethodInvocation.withValue(invocation, () => work(invocation))
}

/** work(invocation) as userId: in the method of theirs that runs now (its connection, its address), else in one of its own. */
export function asPerson(userId, work) {
  const now = DDP._CurrentMethodInvocation.get()
  return now && now.userId === userId ? work(now) : apart(userId, work)
}
