// The outside-search rule (outside-search.mjs) over this server's collections. A slate's page is told with the slate itself
// (slates.open: outsideSearch) whether there is a picture and icon search to show; a page that opened it before its person
// signed in asks again (classroom.outsideSearch). Yes or no only, never why or whose slate.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { designHere } from '../../imports/api/common/design/flag.mjs'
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
  events: collection('slateEvents'),
})

/** Why this person may not search outside from this slate (words for them), or null. */
export const outsideSearchRefusal = (who) => rule.refusal(who)

/** Why this person gets no searched picture, or null: every door a picture is searched for or taken through asks
 *  this one. Where the design studio is on no student has any; with it off, as before it (outsideSearchRefusal). */
export const pictureSearchRefusal = (who) => rule.refusal({ ...who, pictures: designHere() })

/** Why the agent looks for no picture here, or null: every door of a picture nobody typed a search for asks this one (its drawings,
 *  its presentations, "another picture" there, agents outside). None on a class slate (outside-search.mjs unasked). */
export const agentPicturesRefusal = (who) => rule.unasked({ ...who, pictures: designHere() })
/** The same for icons: The Noun Project is not asked, and the built-in shapes and icons stay. */
export const agentIconsRefusal = (who) => rule.unasked({ ...who, icons: true })
/** The same for a picture that is made from what stands on the slate (an infographic's hero picture). */
export const agentMakingRefusal = (who) => rule.unasked({ ...who, making: true })
/** What a copy of this slate carries: { classCopy: true } when it is a class slate's, else nothing. of: { slateId } or { shareId } */
export const classCopyMark = async (of) => (await rule.classCopy(of) ? { classCopy: true } : {})

/** The same as a method's refusal: throws where they may not. */
const refuse = (rule) => async (who) => { // eslint-disable-line no-shadow
  const words = await rule(who)
  if (words) throw new Meteor.Error('classroom_blocked', words)
}
export const refuseOutsideSearch = refuse(outsideSearchRefusal)
export const refusePictureSearch = refuse(pictureSearchRefusal)
export const refuseAgentPictures = refuse(agentPicturesRefusal)
export const refuseAgentIcons = refuse(agentIconsRefusal)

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
