// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Live: the agent that builds a slate from a call. registerLive(api, context) is called once
// from enterprise/server/index.js, beside registerRecipes and not behind the invited agents' kill
// switch (Live is Slatebox's own agent, not an outside one). Nothing is added while settings.live.enabled
// is false. Where it runs:
//   enterprise/live/           the pure domain (settings, requests, the ledger and its fold)
//   enterprise/server/live/    the server (sessions, speech to text, saves, Zoom)
//   enterprise/client/live/    the browser (Listen to a call, Tell the room, the Listening bar)
//   enterprise/common/live/    the words both say
// The MIT app gives it only generic doors: the catalogue's call.listen and call.build parts, the
// meter's plan route, api.addSocket (a listen-only socket under /live/), the /integrations/zoom/
// raw-body prefix, the live.* activity log actions, and its slots (canvas.live, team.live,
// admin.live, huddle.live, page.zoomPanel).
/* eslint-disable no-console */
import { liveConfig } from '../../live/config.mjs'

/**
 * → { enabled: false } where Live is turned off, else { enabled: true, config } (config: liveConfig's,
 * which later parts of Live read; what the settings file got wrong is said once here).
 */
export function registerLive(api, context, { log = console } = {}) {
  const config = liveConfig(context?.settings)
  for (const problem of config.problems) log.warn?.('[live]', problem)
  if (!config.enabled) return { enabled: false }
  return { enabled: true, config }
}
