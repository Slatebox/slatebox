// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The browser half of Slatebox Live (the agent that builds a slate from a call). The MIT app leaves
// seven slots for it; each is filled once its piece is in this build, so a slot with nothing here
// renders nothing (no control that does nothing):
//   canvas.live      Listen to a call, Tell the room and the Listening bar, on a slate
//   huddle.live      the same from a Slatebox huddle (its own call audio)
//   team.live        a team's switches: whether the agent may listen, who may start it, retention,
//                    providers, blocked domains, and the team's recent calls with their transcripts
//   profile.live     the person's own 'Let the agent listen in my calls' and their recent calls
//   admin.live       the install's switches and the Cloud-wide daily budget
//   page.zoomPanel   the side panel inside a Zoom meeting (/zoom/panel): sign in, pick the slate,
//                    then the slate itself with the Zoom bar (canvas.live inside the panel)
//   start.live       the start page's "Turn a call into a slate": a new slate with Listen to a call opened on it
// context: { edition, via, features, agentInvite } (enterprise/client/index.jsx).

import ListenButton from './ListenButton'
import HuddleListen from './HuddleListen'
import LiveTeamSettings from './LiveTeamSettings'
import LiveProfile from './LiveProfile'
import LiveAdmin from './LiveAdmin'
import ZoomPanel from './ZoomPanel'
import StartListenTile from './StartListenTile'
import { setLiveContext } from './live-context.js'

export const LIVE_SLOTS = Object.freeze(['canvas.live', 'huddle.live', 'team.live', 'profile.live', 'admin.live', 'page.zoomPanel', 'start.live'])

// slot → component, as each piece lands (Live's later packages add their line here)
export const LIVE_COMPONENTS = Object.freeze({
  'canvas.live': ListenButton,
  'huddle.live': HuddleListen,
  'team.live': LiveTeamSettings,
  'profile.live': LiveProfile,
  'admin.live': LiveAdmin,
  'page.zoomPanel': ZoomPanel,
  'start.live': StartListenTile,
})
// the + menu's "Turn a past Zoom meeting into a slate" (addmenu.import is shared with Google's import:
// enterprise/client/index.jsx fills it with both)
export { ZoomImportEntry } from './PastMeetingImport'
// and "Invite Slatebox to a Zoom meeting" (opens Listen to a call on Zoom)
export { default as ZoomInviteEntry } from './ZoomInviteEntry'

/** Fills each of Live's slots that has its piece in this build. → { filled: [slot] } */
export function registerLive(api, context, components = LIVE_COMPONENTS) {
  // Slatebox Cloud or a self-hosted install: minutes and plan words show on Cloud only
  setLiveContext(context)
  const filled = []
  for (const [slot, component] of Object.entries(components)) {
    if (!LIVE_SLOTS.includes(slot)) throw new Error(`enterprise: Slatebox Live has no slot ${slot}`)
    if (!component) continue
    api.fill(slot, component)
    filled.push(slot)
  }
  return { filled }
}
