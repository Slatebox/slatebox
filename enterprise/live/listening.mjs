// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Listening badge's rows: what everyone with a slate open learns about the agent listening on it
// (the live.listening publication, enterprise/server/live/meteor.js, into the browser's client-only
// collection liveListening). Only that it listens, since when, whether it is paused, where the sound
// comes from and the first name of who started it; never who else spoke, anything said, the
// provider, the cost or the person's id. mine: the viewer started it (their own bar shows instead).
// Pure.

export const LISTENING_COLLECTION = 'liveListening'
const SOURCES = Object.freeze(['device', 'daily', 'zoom.rtms', 'zoom.import'])

/** A person's first name as the badge shows it, or null. */
export function firstName(user) {
  const p = user?.profile || {}
  const name = (typeof p.firstName === 'string' && p.firstName.trim()) || (typeof p.name === 'string' && p.name.trim()) || ''
  return name ? name.split(/\s+/)[0].slice(0, 40) : null
}

/**
 * A session row → the badge's row, or null when it is not listening now (ended, or a server that
 * stopped ticking more than `within` ago).
 */
export function listeningRow(doc, { viewerId = null, starter = null, now = Date.now(), within = 3 * 60_000 } = {}) {
  if (!doc || (doc.state !== 'open' && doc.state !== 'moving')) return null
  const ticked = doc.lastTickAt instanceof Date ? doc.lastTickAt.getTime() : Number(doc.lastTickAt)
  if (!Number.isFinite(ticked) || now - ticked > within) return null
  return {
    startedAt: doc.startedAt instanceof Date ? doc.startedAt : null,
    paused: doc.paused === true,
    source: SOURCES.includes(doc.source) ? doc.source : 'device',
    starterName: firstName(starter),
    mine: Boolean(viewerId && doc.userId === viewerId),
  }
}
