// Why the agent cannot make something for this person: turned off, not set up, or their allowance is used. One answer for a
// message in Ask Slatebox (canvas-conversation.js) and for a file attached to one (chat-files/meteor.js).
import { Meteor } from 'meteor/meteor'
import { draftingRefusal } from '../../imports/api/common/native-canvas-conversation.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { aiRefusal } from '../metering/meteor'
import { resolveRequestConnection } from './ai/ai-settings'

/** picture: a picture was asked for. → { error, reason, ... } (refusal-pay.mjs refusalErrorArgs) */
export async function noAgentFor(user, { picture = false } = {}) {
  const selfHosted = Meteor.settings.public?.env === 'selfhost'
  // a model connected in the settings or AI control counts too (canStartAI offers it to members): a guest is told to sign in
  const aiOn = selfHosted && (Meteor.settings.selfHosted?.workshopAI === true || Boolean(user?.isAnonymous && await resolveRequestConnection({ feature: 'workshop', userId: user._id }).then((choice) => choice?.connection && !choice.error, () => false)))
  return draftingRefusal({ selfHosted, aiOn, guest: Boolean(user?.isAnonymous), meter: await aiRefusal(user), picture, studio: designHere() })
}
