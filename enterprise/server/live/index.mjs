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
// The listen-only socket (/live/ws, session.mjs), the opt-out page (/live/optout/<id>,
// optout-route.mjs), the notice page (/live/notice, notice-page.mjs) and Zoom's addresses
// (zoom/routes.mjs: POST /integrations/zoom/events, signed by the Zoom app's webhook secret token,
// and the side panel's GET /zoom/panel headers) are registered here, at once, since the app mounts
// sockets and routes at its start; its sessions are built from the dependencies meteor.js makes at
// startup. connectors(): the running connector service (its Integration apps hold the Zoom app; its
// readOwnTools reads a person's Zoom connection), or null where invited agents are off.
/* eslint-disable no-console */
import { liveConfig } from '../../live/config.mjs'
import { LIVE_PATH, CLOSE_CODES, serverMessage } from '../../common/live/protocol.mjs'
import { CLOSING_WORDS } from '../../common/live/words.mjs'
import { liveActions } from './actions.mjs'
import { createCallSession } from './session.mjs'
import { optOutRoutes } from './optout-route.mjs'
import { noticeRoute } from '../../live/notice-page.mjs'
import { zoomRoutes } from './zoom/routes.mjs'

// a connection before Live has started on this server: told to try again, and done at once
function notReady({ client }) {
  try {
    client?.send?.(serverMessage('closing', { reason: 'unavailable', message: CLOSING_WORDS.unavailable }))
    client?.close?.(CLOSE_CODES.unavailable, 'unavailable')
  } catch { /* gone */ }
  return { id: null, done: Promise.resolve(), admitted: () => false, state: () => 'closed', userId: () => null, moving: async () => {} }
}

/**
 * → { enabled: false } where Live is turned off, else { enabled: true, config, running() }
 * (config: liveConfig's from the settings file, which later parts of Live read; running(): the
 * gating started at server start, with the administrator's stored overrides, or null before then).
 */
export function registerLive(api, context, { log = console, start = null, connectors = () => null } = {}) {
  const config = liveConfig(context?.settings)
  for (const problem of config.problems) log.warn?.('[live]', problem)
  if (!config.enabled) return { enabled: false }
  let started = null
  const running = () => {
    if (!started) throw Object.assign(new Error('Listening to calls is starting. Try again in a moment.'), { status: 409, code: 'starting' })
    return started.services
  }
  api.addActions(liveActions(running))
  // the no-account opt-out page (/live/optout/<id>): routes are mounted at start, the roster once Live runs
  const forwardedCount = Number.parseInt(process.env.HTTP_FORWARDED_COUNT, 10) || 0
  for (const route of optOutRoutes({ roster: () => started?.store?.roster ?? null, forwardedCount })) api.addRoute(route)
  // the notice page Tell the room links to (/live/notice): what is captured, by whom, how long it is kept
  api.addRoute(noticeRoute({ about: () => (started?.about ? started.about() : null) }))
  // Zoom's webhooks and the side panel's page (each Zoom piece is behind settings.live.zoom.*)
  for (const route of zoomRoutes({
    secret: async () => (started?.zoom ? (await started.zoom.app())?.webhookSecret ?? null : null),
    events: { claim: (id) => (started?.zoom ? started.zoom.events.claim(id) : Promise.resolve(false)) },
    receiver: () => started?.zoom?.receiver ?? null,
    log: (entry) => log.info?.('[live]', JSON.stringify(entry)),
  })) api.addRoute(route)
  api.addSocket({
    path: LIVE_PATH,
    // the relay gives the browser's socket and its admit; everything else is the running server's
    createSession: (deps) => (started?.sessionDeps ? createCallSession({ ...started.sessionDeps, client: deps.client, admit: deps.admit }) : notReady(deps)),
    sessionDeps: {},
    perPod: () => (started ? started.config().limits.perPod : 1),
    perPerson: () => (started ? started.config().limits.perPerson : 1),
    openElsewhere: (userId, options) => (started?.openElsewhere ? started.openElsewhere(userId, options) : Promise.resolve(0)),
  })
  api.onStartup(async () => {
    const begin = start || (await import('./meteor.js')).startLiveGating
    started = await begin({ settings: context?.settings || {}, cloud: context?.via === 'cloud', log, api, connectors })
  })
  return { enabled: true, config, running: () => started }
}
