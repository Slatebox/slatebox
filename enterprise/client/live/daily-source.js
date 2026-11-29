// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A Slatebox huddle as a listening source (capture.js mode daily): the audio tracks of everyone in
// the Daily call, the person's own included, followed as people join, leave and turn their mic on
// or off. Only tracks that carry sound are taken; nothing is sent to Daily. Pure apart from the
// call object it is given.

const usable = (track) => Boolean(track && track.kind === 'audio' && track.readyState !== 'ended')

/** The call's audio tracks now: [MediaStreamTrack]. */
export function huddleTracks(callObject) {
  const people = callObject?.participants?.() || {}
  const out = []
  for (const person of Object.values(people)) {
    const audio = person?.tracks?.audio
    const track = audio?.persistentTrack || audio?.track || null
    // a remote voice that plays, or the person's own mic while it sends
    if (usable(track) && (audio.state === 'playable' || audio.state === 'sendable' || person.local)) out.push(track)
  }
  return out
}

/**
 * Follows the call: add(track) when someone's sound starts, remove(trackId) when it stops or they
 * leave. → stop()
 */
export function followHuddle(callObject, { add, remove }) {
  if (!callObject?.on) return () => {}
  const known = new Map()
  const sync = () => {
    const now = new Map(huddleTracks(callObject).map((t) => [t.id, t]))
    for (const [id, track] of now) if (!known.has(id)) { known.set(id, track); add(track) }
    for (const id of [...known.keys()]) if (!now.has(id)) { known.delete(id); remove(id) }
  }
  const events = ['track-started', 'track-stopped', 'participant-joined', 'participant-updated', 'participant-left']
  for (const name of events) callObject.on(name, sync)
  sync()
  return () => {
    for (const name of events) try { callObject.off?.(name, sync) } catch { /* gone */ }
    known.clear()
  }
}
