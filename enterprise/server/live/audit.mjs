// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Live's activity log entries (web/app/server/audit/events.mjs, group live), one builder each,
// recorded through api.audit. An entry names the slate or the team, where the audio came from, how
// long and how many updates: never what was said, never a transcript, never a speaker's words.
// Pure: each builder answers the entry; liveAudit(api) records them.

export const LIVE_SOURCES = Object.freeze(['device', 'huddle', 'zoom.rtms', 'zoom.after'])

const slateTarget = (slate) => ({ type: 'slate', id: String(slate?._id ?? slate?.id ?? ''), ...(slate?.name && { name: String(slate.name) }) })
const whole = (value) => (Number.isFinite(value) && value > 0 ? Math.round(value) : 0)
// the input format's 'daily' (a Slatebox huddle) reads as huddle in the log
const sourceOf = (source) => (source === 'daily' ? 'huddle' : LIVE_SOURCES.includes(source) ? source : 'device')

export const liveEntries = Object.freeze({
  sessionStarted: ({ slate, orgId = null, source, provider = null }) => ({
    action: 'live.session.started', target: slateTarget(slate), slateId: slateTarget(slate).id, orgId,
    details: { source: sourceOf(source), ...(provider && { provider: String(provider) }) },
  }),
  sessionEnded: ({ slate, orgId = null, source, provider = null, minutes, windows }) => ({
    action: 'live.session.ended', target: slateTarget(slate), slateId: slateTarget(slate).id, orgId,
    details: { source: sourceOf(source), ...(provider && { provider: String(provider) }), minutes: whole(minutes), windows: whole(windows) },
  }),
  settingsChanged: ({ orgId = null, retentionDays = null }) => ({
    action: 'live.settings.changed', target: { type: 'team', id: String(orgId ?? 'server') }, orgId,
    details: { ...(Number.isInteger(retentionDays) && { retentionDays }) },
  }),
  transcriptDeleted: ({ slate, orgId = null }) => ({
    action: 'live.transcript.deleted', target: slateTarget(slate), slateId: slateTarget(slate).id, orgId, details: {},
  }),
  undone: ({ slate, orgId = null, count }) => ({
    action: 'live.undone', target: slateTarget(slate), slateId: slateTarget(slate).id, orgId, details: { count: whole(count) },
  }),
  zoomDeauthorized: ({ orgId = null }) => ({
    action: 'live.zoom.deauthorized', target: { type: 'integration', id: 'zoom', name: 'Zoom' }, orgId, details: {},
  }),
  // a Zoom user paired with this account by a code, to be signed in inside Zoom (zoom/sign-in.mjs)
  zoomPaired: ({ orgId = null }) => ({
    action: 'live.zoom.paired', target: { type: 'integration', id: 'zoom', name: 'Zoom' }, orgId, details: {},
  }),
  // the person ended Zoom sign-in pairings (Profile, an agent, or Not you? in the panel): how many
  zoomUnpaired: ({ orgId = null, count = 1 }) => ({
    action: 'live.zoom.unpaired', target: { type: 'integration', id: 'zoom', name: 'Zoom' }, orgId, details: { count: whole(count) },
  }),
  // someone in the call opted out: how many have so far in this session, never who
  optOut: ({ slate, orgId = null, source, count = 1 }) => ({
    action: 'live.optout', target: slateTarget(slate), slateId: slateTarget(slate).id, orgId, details: { source: sourceOf(source), count: whole(count) },
  }),
})

/**
 * The builders bound to the host's audit: liveAudit(api).sessionStarted({...}) records one entry.
 * input.actor names who did it where no call is running to say so (a session's start and end, at
 * hello and at its close: the person who started it).
 */
export function liveAudit(api) {
  return Object.freeze(Object.fromEntries(Object.entries(liveEntries).map(([name, build]) => [name, (input, options) => api.audit({ ...build(input), ...(input?.actor && { actor: input.actor }) }, options)])))
}
