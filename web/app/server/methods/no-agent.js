// Why the agent cannot make something for this person: turned off, not set up, or their allowance is used. One answer for a
// message in Ask Slatebox (canvas-conversation.js) and for a file attached to one (chat-files/meteor.js).
import { Meteor } from 'meteor/meteor'
import { draftingRefusal } from '../../imports/api/common/native-canvas-conversation.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { GUEST_AGENT_REASON } from '../../imports/api/common/guest-save.mjs'
import { outsideSearchRefusal } from '../classroom/outside-search-meteor.js'
import { refusalCode } from '../classroom/outside-search.mjs'
import { aiRefusal } from '../metering/meteor'
import { refusalErrorArgs } from '../metering/refusal-pay.mjs'
import { resolveRequestConnection } from './ai/ai-settings'

/** picture: a picture was asked for. → { error, reason, ... } (refusal-pay.mjs refusalErrorArgs) */
export async function noAgentFor(user, { picture = false } = {}) {
  const selfHosted = Meteor.settings.public?.env === 'selfhost'
  // a model connected in the settings or AI control counts too (canStartAI offers it to members): a guest is told to sign in
  const aiOn = selfHosted && (Meteor.settings.selfHosted?.workshopAI === true || Boolean(user?.isAnonymous && await resolveRequestConnection({ feature: 'workshop', userId: user._id }).then((choice) => choice?.connection && !choice.error, () => false)))
  return draftingRefusal({ selfHosted, aiOn, guest: Boolean(user?.isAnonymous), meter: await aiRefusal(user), picture, studio: designHere() })
}

/**
 * Why no picture is drawn for this guest on this slate, or null: theirs come from the free agent requests, so the meter says,
 * in its own words. None on a class's slate, where a guest may be a student who is not signed in (classroom/outside-search.mjs).
 */
export async function noGuestPicture(user, shareId) {
  const inClass = await outsideSearchRefusal({ userId: user._id, shareId, making: true })
  if (inClass) return new Meteor.Error(refusalCode(inClass), inClass)
  const refusal = await aiRefusal(user, 'shape')
  return refusal && new Meteor.Error(...refusalErrorArgs({ ...refusal, error: 'guest', reason: refusal.code === 'guest' && refusal.message ? refusal.message : GUEST_AGENT_REASON }))
}
