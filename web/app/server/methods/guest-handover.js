// users.handOverGuest: right after a guest signs in to an account, the slates they made as the guest
// come with them (the rules: imports/api/common/guest-handover.mjs; the page: imports/api/client/guest-handover.js).
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { Slates, SlateAccess, SlateSnapshots, SlatePresentations, SlatePresentationConversations } from '../../imports/api/common/models'
import { SlateTrash } from '../trash/meteor'
import { attributionToCarry, handOverGuest } from '../../imports/api/common/guest-handover.mjs'
import { learn } from '../learn/meteor'
import { handOverGuestCourses } from '../learn/public-courses-meteor'
import { growthHandOver } from '../growth/meteor'
import { openedRows } from '../slates-opened/store'
import { handOverGuestReports } from '../slate-reports/meteor'

const reassign = (collection, field = 'userId', also = []) => async (fromId, toId) =>
  collection.rawCollection().updateMany({ [field]: fromId }, { $set: { [field]: toId, ...Object.fromEntries(also.map(f => [f, toId])) } })
    .then(result => result.modifiedCount)

const deps = {
  // eslint-disable-next-line no-underscore-dangle
  hashToken: token => Accounts._hashLoginToken(token),
  findGuest: hashedToken => Meteor.users.findOneAsync({ isAnonymous: true, 'services.resume.loginTokens.hashedToken': hashedToken }, { fields: { _id: 1 } }),
  findHandedOver: (guestId, memberId) => Meteor.users.findOneAsync({ _id: guestId, isAnonymous: true, handedOverTo: memberId }, { fields: { _id: 1 } }),
  findMember: memberId => Meteor.users.findOneAsync({ _id: memberId }, { fields: { _id: 1, isAnonymous: 1, orgId: 1 } }),
  moves: [
    { name: 'slates', move: reassign(Slates) },
    // which of them were only opened (server/slates-opened)
    { name: 'opened', move: (fromId, toId) => openedRows.handOver(fromId, toId) },
    // (a version kept by itself says whose slate it was: server/slate-versions/emptied.mjs placeOf)
    { name: 'snapshots', move: async (fromId, toId) => await reassign(SlateSnapshots)(fromId, toId) + await reassign(SlateSnapshots, 'ownerId')(fromId, toId) },
    { name: 'presentations', move: reassign(SlatePresentations) },
    { name: 'presentationChats', move: reassign(SlatePresentationConversations) },
    { name: 'shares', move: reassign(SlateAccess, 'owningUserId') },
    // a slate in the guest's trash: the row and the slate kept in it
    { name: 'trash', move: reassign(SlateTrash, 'userId', ['slate.userId']) },
    // what they learned as the guest: their knowledge check attempts and their progress through courses (server/learn)
    { name: 'learning', move: (fromId, toId) => learn.claimGuest(fromId, toId) },
    // the public courses they built and published as the guest: their drafts and the courses they author (server/learn/public-publish.mjs)
    { name: 'courses', move: handOverGuestCourses },
    // the slates they reported and the people they blocked (server/slate-reports)
    { name: 'reports', move: handOverGuestReports },
  ],
  // an account made during the guest's visit (Continue with Google, GitHub or Microsoft makes a new one) keeps where the guest came from
  carryAttribution: async (guestId, memberId) => {
    const fields = { createdAt: 1, firstTouch: 1, firstMade: 1, referredBy: 1 }
    const [guest, member] = await Promise.all([Meteor.users.findOneAsync({ _id: guestId }, { fields }), Meteor.users.findOneAsync({ _id: memberId }, { fields })])
    const $set = attributionToCarry(guest, member)
    if ($set) await Meteor.users.updateAsync({ _id: memberId }, { $set })
  },
  // the funnel follows the guest into the account (growthPeople: handedOverTo on the guest's row, guests on the account's)
  linkFunnel: (guestId, memberId) => growthHandOver(guestId, memberId),
  // the guest stays (a purchase made as the guest stays with it, server/pro-claim.mjs), marked with where its slates went
  endGuestSession: (guestId, memberId) => Meteor.users.updateAsync({ _id: guestId, isAnonymous: true },
    { $set: { 'services.resume.loginTokens': [], handedOverTo: memberId, handedOverAt: new Date() } }),
  // the server's log: which guest went to which account, and how much came (ids only)
  log: ({ guestId, memberId, counts }) => console.log('[guest-handover]', guestId, '->', memberId, JSON.stringify(counts)), // eslint-disable-line no-console
}

Meteor.methods({
  async [CONSTANTS.methods.users.handOverGuest](guestToken, guestId) {
    check(guestToken, String)
    check(guestId, Match.Maybe(String))
    const done = await handOverGuest(deps, { memberId: this.userId, guestToken, guestId })
    // What the page has open (a slate's board, its comments, who is there) was asked for as the account the moment it signed in,
    // before the slates were its own: refused, and following nothing. Set again, also to who it already is, Meteor runs them once
    // more and sends the page what it now may have. Before the answer: the page draws the slate again on it.
    if (done.moved || done.reason === 'done') await this.setUserId(this.userId)
    return done
  },
})

DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.users.handOverGuest, connectionId: () => true }, 5, 60000)
