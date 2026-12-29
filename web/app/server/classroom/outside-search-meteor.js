// The outside-search rule (outside-search.mjs) over this server's collections. A slate's page is told with the slate itself
// (slates.open: outsideSearch, makePictures) whether there is a picture and icon search, and "Make a picture", to show; a page that opened it before its person
// signed in asks again (classroom.outsideSearch). Yes or no only, never why or whose slate.
// And the rule for apps outside Slatebox (outside-apps.mjs), over the same collections.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { museumPicturesOn } from '../../imports/api/common/design/parts.mjs'
import { pictureSwitches } from '../pictures/choice.mjs'
import { createClassLeaving } from './class-leaving.mjs'
import { createClassPeople } from './class-people.mjs'
import { createClassSlates } from './class-slates.mjs'
import { createOutsideApps } from './outside-apps.mjs'
import { writeMark } from './class-mark.mjs'
import { createOutsideSearch, refusalCode } from './outside-search.mjs'

const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)

const collections = {
  users: Meteor.users.rawCollection(),
  slates: collection('slates'),
  slateAccess: collection('slateAccess'),
  projects: collection('projects'),
  organizations: collection('organizations'),
  ltiPlatforms: collection('ltiPlatforms'),
  posts: collection('classroomPosts'),
  events: collection('slateEvents'),
  libraryItems: collection('libraryItems'),
}
const rule = createOutsideSearch(collections)
/** Whether a slate or a project is a class's (class-slates.mjs). */
export const classSlates = createClassSlates(collections)

/** The rule for apps outside Slatebox (outside-apps.mjs) over the same collections: { student(userId), refusal({ userId, where }) }. */
export const outsideApps = createOutsideApps({
  users: collections.users, classSlates, studentsWords: rule.studentsWords, wordsFrom: rule.wordsFrom,
  classPeople: createClassPeople({ ...collections, identities: collection('rosterIdentities'), classes: collection('rosterClasses'), ltiClasses: collection('ltiClasses') }),
})

/** Why this person may not search outside from this slate (words for them), or null. */
export const outsideSearchRefusal = (who) => rule.refusal(who)

// Where the design studio is on, or the museums' pictures, no student has searched pictures.
const noStudents = () => designHere() || museumPicturesOn(process.env, Meteor.settings)

/** Why this person gets no searched picture, or null: every door a picture is searched for or taken through asks
 *  this one. Where the studio or the museums' pictures are on no student has any; with both off, as before them (outsideSearchRefusal). */
export const pictureSearchRefusal = (who) => rule.refusal({ ...who, pictures: noStudents() })

/** Why the agent looks for no picture here, or null: every door of a picture nobody typed a search for asks this one (its drawings,
 *  its presentations, "another picture" there, agents outside). None on a class slate (outside-search.mjs unasked). */
export const agentPicturesRefusal = (who) => rule.unasked({ ...who, pictures: noStudents() })
/** The same for icons: The Noun Project is not asked, and the built-in shapes and icons stay. */
export const agentIconsRefusal = (who) => rule.unasked({ ...who, icons: true })
/** The same for a picture that is made from what stands on the slate (an infographic's hero picture). */
export const agentMakingRefusal = (who) => rule.unasked({ ...who, making: true })
/** Whether this slate is a class's: a page with nobody signed in offers no guest account there. */
export const classSlate = (shareId) => rule.ofClass(shareId)
/** The same by the slate's own id, and in the trash. One that is gone may have been a class's; one that cannot be read throws. */
export async function slateOfClass(slateId) {
  const slate = (await classSlates.slateById(slateId)) || (await classSlates.inTrash(collection('slateTrash'), slateId))
  return !slate || slate.classCopy === true || classSlates.onClassSlate(slate)
}
/** What a copy of this slate carries: { classCopy } (class-mark.mjs: true or 'unsure'), with classCopyFrom where that is known, or nothing. of: { slateId } or { shareId } */
export const classCopyMark = rule.copyMark
/** A slate that takes in what carries a mark carries it from then on (class-mark.mjs writeMark). */
export const markClassCopy = (slateId, classCopy = true, from = null) => writeMark(collection('slates'), slateId, classCopy, from)
const leaving = createClassLeaving({ slates: collection('slates'), slateTrash: collection('slateTrash'), projects: collection('projects'), rule, classSlates })
/** Before a slate leaves its class or comes into one, a project is deleted, assignments are forgotten, and a team holds classes for the first time: what carries the mark along (class-leaving.mjs). */
export const { slateMoves: keepClassMark, projectEnds: keepClassMarksIn, postsEnd: keepAssignedMarks, teamStarts: keepWordsOfBefore } = leaving

/** The same as a method's refusal: throws where they may not. */
const refuse = (rule) => async (who) => { // eslint-disable-line no-shadow
  const words = await rule(who)
  if (words) throw new Meteor.Error(refusalCode(words), words)
}
export const refuseOutsideSearch = refuse(outsideSearchRefusal)
export const refusePictureSearch = refuse(pictureSearchRefusal)
export const refuseAgentPictures = refuse(agentPicturesRefusal)
export const refuseAgentIcons = refuse(agentIconsRefusal)

/** Whether a page shows the searches (making: "Make a picture"); no, when it cannot be told: the slate opens all the same. */
const offered = (rule) => (who) => rule(who).then((words) => !words, (error) => { // eslint-disable-line no-shadow
  console.error('[outside-search]', error?.message)
  return false
})
export const outsideSearchOffered = offered(outsideSearchRefusal)
/** The same for the chat's picture card, by the rule its search has. */
export const pictureSearchOffered = offered(pictureSearchRefusal)
const deckPicturesOffered = offered(agentPicturesRefusal)
// Whether a presentation of this slate may have pictures looked for, by the rule every such search has: true, false, or 'account' for a
// guest where an account would bring them (methods/images.js ownPicturesOpen: they are never a guest's).
async function deckPictures({ userId, shareId }) {
  if (!(await deckPicturesOffered({ userId, shareId, deck: true }))) return false
  const user = userId ? await Meteor.users.findOneAsync(userId, { fields: { isAnonymous: 1 } }) : null
  if (user && !user.isAnonymous) return true
  const { museums, wikipedia } = pictureSwitches({ settings: Meteor.settings, env: process.env })
  return (museums || wikipedia) && 'account'
}

Meteor.methods({
  async 'classroom.outsideSearch'(input = {}) {
    check(input, { shareId: Match.Maybe(Match.OneOf(String, null)), making: Match.Maybe(Boolean), deck: Match.Maybe(Boolean) })
    if (input.deck) return deckPictures({ userId: this.userId, shareId: input.shareId })
    return outsideSearchOffered({ userId: this.userId, shareId: input.shareId, making: input.making === true })
  },
})
DDPRateLimiter.addRule({ type: 'method', name: 'classroom.outsideSearch', connectionId: () => true }, 60, 60000)
