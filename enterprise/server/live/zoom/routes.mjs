// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The addresses Zoom calls and opens (registered through api.addRoute):
//   POST /integrations/zoom/events  every Zoom webhook of the Slatebox app (event subscriptions and the
//                                   deauthorization endpoint): checked first (verify.mjs, the webhook
//                                   secret token over the raw body, signed in the last five minutes;
//                                   one that fails gets 401 and nothing else), then answered at once
//                                   and handled after (receiver.mjs): endpoint.url_validation (its
//                                   answer is the reply), meeting.rtms_started, meeting.rtms_stopped
//                                   and app_deauthorized. Zoom retries an event it thinks was missed;
//                                   each is handled once (liveZoomEvents, an hour).
//   GET  /zoom/panel                the side panel's page: the app's own page (Meteor's), with the
//                                   headers Zoom requires of an in-client app (HSTS, nosniff, a CSP
//                                   that lets Zoom's Apps SDK load, a referrer policy) set here and
//                                   passed on to the page.
// Everything logged is metadata: the event's kind and what came of it, never a meeting's words.
import { readRaw } from '../../slack/verify.mjs'
import { urlValidationAnswer, verifyZoomRequest, zoomEventId, zoomHeaders } from './verify.mjs'

export const ZOOM_PATHS = Object.freeze({ events: '/integrations/zoom/events', panel: '/zoom/panel' })
export const ZOOM_APPS_ORIGINS = Object.freeze(['https://appssdk.zoom.us', 'https://*.zoom.us'])
export const HANDLED_EVENTS = Object.freeze(['meeting.rtms_started', 'meeting.rtms_stopped', 'app_deauthorized'])

// what Zoom checks an app's home page for (OWASP secure headers), and what the panel needs to run
export const PANEL_HEADERS = Object.freeze({
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'unsafe-eval' ${ZOOM_APPS_ORIGINS.join(' ')}`,
    "style-src 'self' 'unsafe-inline' https:",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "connect-src 'self' wss: https:",
    "media-src 'self' blob:",
    'frame-ancestors \'self\' https://*.zoom.us',
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '),
})

/**
 * secret(): the Zoom app's webhook secret token (null where none is set); events: { claim(id) → bool };
 * receiver(): the running receiver (receiver.mjs) or null before start; later(fn): after the answer;
 * log(entry): metadata only. → [{ method, path, handler }] for api.addRoute
 */
export function zoomRoutes({ secret, events, receiver, later = (fn) => setImmediate(fn), log = () => {}, now = Date.now }) {
  const after = (kind, fn) => later(() => Promise.resolve().then(fn).catch((error) => log({ kind: 'zoom_failed', what: kind, error: String(error?.message || error).slice(0, 120) })))
  return [
    {
      method: 'POST',
      path: ZOOM_PATHS.events,
      async handler(req, res) {
        let raw
        try {
          raw = await readRaw(req)
        } catch {
          return res.status(413).end()
        }
        const key = await Promise.resolve(secret()).catch(() => null)
        if (!key) {
          log({ kind: 'zoom_not_set_up' })
          return res.status(503).end()
        }
        const { timestamp, signature } = zoomHeaders(req)
        if (!verifyZoomRequest({ secret: key, timestamp, signature, raw, now: now() })) {
          log({ kind: 'zoom_unsigned' })
          return res.status(401).end()
        }
        let body
        try {
          body = JSON.parse(raw.toString('utf8'))
        } catch {
          return res.status(400).end()
        }
        if (!body || typeof body !== 'object' || typeof body.event !== 'string') return res.status(400).end()
        if (body.event === 'endpoint.url_validation') {
          const answer = urlValidationAnswer(key, body.payload?.plainToken)
          return answer ? res.status(200).json(answer) : res.status(400).end()
        }
        res.status(200).end()
        const type = body.event.slice(0, 60)
        log({ kind: 'zoom_event', type })
        if (!HANDLED_EVENTS.includes(type)) return undefined
        const first = await Promise.resolve(events.claim(zoomEventId(body))).catch(() => false)
        if (!first) return undefined
        const payload = body.payload && typeof body.payload === 'object' ? body.payload : {}
        // rtms events name the meeting at the top of payload (older ones under object)
        const meeting = { ...payload, ...(payload.object && typeof payload.object === 'object' ? { meeting_uuid: payload.meeting_uuid ?? payload.object.uuid } : {}) }
        return after(type, async () => {
          const running = receiver()
          if (!running) return log({ kind: 'zoom_not_ready', type })
          const out = type === 'meeting.rtms_started' ? await running.started(meeting)
            : type === 'meeting.rtms_stopped' ? await running.stopped(meeting)
              : await running.deauthorized(payload)
          return log({ kind: 'zoom_handled', type, outcome: out?.outcome ?? null, reason: out?.reason ?? null })
        })
      },
    },
    {
      method: 'GET',
      path: ZOOM_PATHS.panel,
      handler(req, res, next) {
        for (const [name, value] of Object.entries(PANEL_HEADERS)) res.setHeader(name, value)
        // the page is the app's own (Meteor answers after this); a panel opened outside Zoom just shows it
        return typeof next === 'function' ? next() : res.status(200).end()
      },
    },
  ]
}
