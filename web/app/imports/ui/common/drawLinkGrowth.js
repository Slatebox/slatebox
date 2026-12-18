// The growth funnel's diagram link steps (imports/api/common/growth.mjs DRAW_STEPS): a link opened, and Edit or Share
// pressed on it. What is sent is the step and where this browser first came from; never the diagram, its name, its size
// or the address. Slatebox Cloud only; nothing with Do Not Track or Global Privacy Control, nothing from a crawler or
// headless browser (unless it is our own probe).
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../api/common/constants'
import { LANDING } from '../../api/client/landing.mjs'
import { growthOn, planVisit, privacySignal, readRemembered, uncountedBrowser } from '../../api/common/growth.mjs'

export default function reportDrawStep(step) {
  try {
    if (!growthOn(Meteor.settings) || privacySignal()) return
    const remembered = readRemembered()
    if (uncountedBrowser({ location: LANDING, remembered })) return
    // on a first visit the beacon (GrowthBeacon.jsx) may not have kept the source yet: read the same way, and not kept here
    const { send } = planVisit({ location: LANDING, remembered })
    Meteor.callAsync(CONSTANTS.methods.growth.drawLink, { step, source: send.source, campaign: send.campaign, probe: send.probe === true }).catch(() => {})
  } catch { /* never in the person's way */ }
}
