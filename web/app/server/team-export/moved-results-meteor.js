// The Meteor side of moved quiz results (moved-results.mjs): the collection, the person's own methods and what removes them.
import { AsyncLocalStorage } from 'node:async_hooks'
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Accounts } from 'meteor/accounts-base'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { singleton } from '../singleton'
import { createMovedResults } from './moved-results.mjs'

export const MovedResults = new Mongo.Collection('learnMovedResults')
export const movedResults = createMovedResults({ collection: MovedResults.rawCollection(), users: Meteor.users.rawCollection() })

// docs/team-export.md promises this: scores nobody accepts within 12 months are deleted.
Meteor.startup(() => singleton('movedResults.sweep', 24 * 60 * 60 * 1000, () => movedResults.sweep(), { firstAfterMs: 10 * 60 * 1000 }))

// Accepting an invitation signs the person in: their results are theirs at that moment.
Accounts.onLogin(({ user }) => {
  movedResults.signedIn(user).catch((error) => console.error('Moved quiz results were not marked as accepted; the next sign-in tries again.', error?.message))
})

const METHODS = CONSTANTS.methods.movedResults
const id = Match.OneOf(null, String)

// Not in the action registry, the API, MCP or the CLI: only a person, in a browser.
Meteor.methods({
  async [METHODS.mine]() {
    return this.userId ? { results: await movedResults.mine(this.userId), confirm: await movedResults.toConfirm(this.userId) } : { results: [], confirm: [] }
  },
  async [METHODS.remove](opts) {
    check(opts, { id })
    if (!this.userId) throw new Meteor.Error('not-signed-in', 'Sign in to delete your quiz results.')
    return movedResults.remove(this.userId, opts.id)
  },
  // The link in an invitation: whoever holds it reads the results waiting there and may delete them, signed in or not.
  async [METHODS.byLink](opts) {
    check(opts, { token: String })
    return movedResults.byLink(opts.token)
  },
  async [METHODS.removeByLink](opts) {
    check(opts, { token: String, id })
    return movedResults.removeByLink(opts.token, opts.id)
  },
})
for (const [name, count] of [[METHODS.mine, 60], [METHODS.remove, 60], [METHODS.byLink, 30], [METHODS.removeByLink, 60]])
  DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, count, 60_000)

// A slate deleted for good takes the results of its quizzes; a deleted account takes its own.
addRemovalHooks({
  slatesRemoved: (ids) => movedResults.slatesRemoved(ids),
  accountRemoved: (userId) => movedResults.accountRemoved(userId),
})

// Accounts renders an enrollment email itself: the link to the results reaches it (email/setup.js) while it is sent.
const sending = new AsyncLocalStorage()
export const withResultsLink = (url, send) => sending.run(url || null, send)
export const resultsLinkBeingSent = () => sending.getStore() || null
