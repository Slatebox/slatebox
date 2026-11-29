// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Live: the agent that builds a slate from a call. registerLive(api, context) is called once
// from enterprise/server/index.js, beside registerRecipes and not behind the invited agents' kill
// switch (Live is Slatebox's own agent, not an outside one). Nothing is added while settings.live.enabled
// is false. Where it runs:
//   enterprise/live/           the pure domain (settings, requests, the ledger and its fold)
//   enterprise/server/live/    the server (plan gating and minutes, sessions, speech to text, saves, Zoom)
//   enterprise/client/live/    the browser (Listen to a call, Tell the room, the Listening bar)
//   enterprise/common/live/    the words both say
// The MIT app gives it only generic doors: the catalogue's call.listen and call.build parts, the
// meter's plan route, api.addSocket (a listen-only socket under /live/), the /integrations/zoom/
// raw-body prefix, the live.* activity log actions, and its slots (canvas.live, team.live,
// admin.live, huddle.live, page.zoomPanel).
//
// Who may listen (entitlement.mjs): on Slatebox Cloud, Slatebox Pro and Business; on a self-hosted
// server, every signed-in account. Listening minutes and Cloud's daily budget: allowance.mjs.
/* eslint-disable no-console */
import { liveConfig } from '../../live/config.mjs'
import { liveActions } from './actions.mjs'

/**
 * → { enabled: false } where Live is turned off, else { enabled: true, config, running() }
 * (config: liveConfig's from the settings file, which later parts of Live read; running(): the
 * gating started at server start, with the administrator's stored overrides, or null before then).
 */
export function registerLive(api, context, { log = console, start = null } = {}) {
  const config = liveConfig(context?.settings)
  for (const problem of config.problems) log.warn?.('[live]', problem)
  if (!config.enabled) return { enabled: false }
  let started = null
  const running = () => {
    if (!started) throw Object.assign(new Error('Listening to calls is starting. Try again in a moment.'), { status: 409, code: 'starting' })
    return started.status
  }
  api.addActions(liveActions(running))
  api.onStartup(async () => {
    const begin = start || (await import('./meteor.js')).startLiveGating
    started = await begin({ settings: context?.settings || {}, cloud: context?.via === 'cloud', log })
  })
  return { enabled: true, config, running: () => started }
}
