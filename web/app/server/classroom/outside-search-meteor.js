// The outside-search rule (outside-search.mjs) over this server's collections. A slate's page is told with the slate itself
// (slates.open: outsideSearch) whether there is a picture and icon search to show; a page that opened it before its person
// signed in asks again (classroom.outsideSearch). Yes or no only, never why or whose slate.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { createOutsideSearch } from './outside-search.mjs'

const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)

const rule = createOutsideSearch({
  users: Meteor.users.rawCollection(),
  slates: collection('slates'),
  slateAccess: collection('slateAccess'),
  projects: collection('projects'),
  organizations: collection('organizations'),
  ltiPlatforms: collection('ltiPlatforms'),
  posts: collection('classroomPosts'),
})

/** Why this person may not search outside from this slate (words for them), or null. */
export const outsideSearchRefusal = (who) => rule.refusal(who)

/** The same as a method's refusal: throws where they may not. */
export async function refuseOutsideSearch(who) {
  const words = await outsideSearchRefusal(who)
  if (words) throw new Meteor.Error('classroom_blocked', words)
}

/** Whether a page shows the searches; no, when it cannot be told: the slate opens all the same. */
export const outsideSearchOffered = (who) => outsideSearchRefusal(who).then((words) => !words, (error) => {
  console.error('[outside-search]', error?.message)
  return false
})

Meteor.methods({
  async 'classroom.outsideSearch'(input = {}) {
    check(input, { shareId: Match.Maybe(Match.OneOf(String, null)) })
    return outsideSearchOffered({ userId: this.userId, shareId: input.shareId })
  },
})
DDPRateLimiter.addRule({ type: 'method', name: 'classroom.outsideSearch', connectionId: () => true }, 60, 60000)
