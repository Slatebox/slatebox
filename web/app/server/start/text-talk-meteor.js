// The start conversation's switch (text-talk.mjs) over this server's settings and its Admin > AI.
import { Meteor } from 'meteor/meteor'
import { resolveRequestConnection } from '../methods/ai/ai-settings'
import { snapshotHolder } from '../ai-control/index.mjs'
import { meterOn } from '../metering/meteor'
import { createTextTalk, textTalkSaid } from './text-talk.mjs'

export const textTalk = createTextTalk({
  env: process.env,
  settings: Meteor.settings,
  // the server's own model, nobody's own key: asked as the interview asks (start/meteor.js modelMissing)
  route: () => resolveRequestConnection({ feature: 'start.interview', userId: null, request: { tools: true } }),
  guestsMay: meterOn,
  generation: () => snapshotHolder.current().generation,
})

// Said by the operator, it never changes and nothing is watched. Else a key added in Admin > AI counts from the next page
// on, as fast as the other parts learn it (ai.surfaces.status).
if (textTalkSaid(process.env, Meteor.settings) === null) {
  const refresh = () => textTalk.refresh().catch((error) => console.error('[start] the talk switch', error?.message))
  Meteor.startup(() => {
    refresh()
    Meteor.setInterval(refresh, 5000) // per-pod: the public settings of the pages this server sends
  })
}
