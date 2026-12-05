// Slatebox Live's ways in, seen and opened, for the growth funnel (growth tick 46; imports/api/common/growth.mjs
// LIVE_ENTRY_STEPS, server/growth/meteor.js growth.live). Slatebox Cloud only, never with Do Not Track or Global Privacy
// Control, only for a signed-in account (a guest is one). The server counts each once per account per entry; the page
// sends each once per account per page load, so a canvas that redraws does not ask again.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import { growthOn, liveEntryKind, privacySignal } from '../common/growth.mjs'

const sent = new Set()

/** step: 'seen' | 'opened'; entry: one of LIVE_START_ENTRIES (anything else is not sent). */
export function reportLive(step, entry) {
  const kind = liveEntryKind(entry)
  const userId = Meteor.userId()
  if (!kind || (step !== 'seen' && step !== 'opened') || !userId) return
  const key = `${userId}:${step}:${kind}`
  if (sent.has(key)) return
  sent.add(key)
  if (!growthOn(Meteor.settings) || privacySignal()) return
  Meteor.callAsync(CONSTANTS.methods.growth.live, { step, entry: kind }).catch(() => {})
}

export default reportLive
