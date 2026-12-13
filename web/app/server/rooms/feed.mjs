// Join by phone: the room feed. One watcher per room per server process (pod), however many phones follow it:
//   - the room record is watched (Meteor observeChanges in meteor.js; a rev poll in tests and plain Node). A change
//     is batched for FEED_TIMING.batchMs (250 ms, as server/voting/feed.mjs) into one read of the room, its tally
//     and the questions the room sees;
//   - while an activity is open, its tally's rev is read every batchMs too (answers move the tally, not the room);
//   - the view (imports/api/common/rooms/view.mjs) is serialized once and the same bytes go to every client of this
//     pod: SSE streams, long-polls waiting for a newer rev, and the host's publication.
// The view's rev is the room's rev plus its tally's rev: both only grow, and every pod reads the same records, so
// two pods give the same rev for the same state. No sticky sessions.
//
// Reactions are counted here, in memory, in 2-second buckets (reactions.mjs), and sent as their own event: never
// saved, and never in the view's bytes (which stay the same for every phone and every pod).
import { createHash } from 'node:crypto'
import { FEED_TIMING } from '../voting/feed.mjs'
import { ACTIVITY_KINDS } from '../../imports/api/common/rooms/activity.mjs'
import { buildRoomView, serializeRoomView } from '../../imports/api/common/rooms/view.mjs'
import { createReactionCounter } from '../../imports/api/common/rooms/reactions.mjs'

export const ROOM_FEED_TIMING = Object.freeze({ batchMs: FEED_TIMING.batchMs, tallyMs: FEED_TIMING.batchMs, idleStopMs: 30_000 })

const etagOf = (bytes) => `"${createHash('sha256').update(bytes).digest('base64url').slice(0, 22)}"`

/**
 * A watcher that reads the room's rev every intervalMs (tests, and a server without Meteor's observers).
 * readRev(roomId) → number or null.
 */
export function pollWatch(readRev, { intervalMs = 100, timers = globalThis } = {}) {
  return (roomId, onChange) => {
    let last
    let stopped = false
    const handle = timers.setInterval(async () => { // per-pod: one watch per room this server feeds
      try {
        const rev = await readRev(roomId)
        if (stopped) return
        // The first read counts as a change too: anything written between the feed's first read and this one shows.
        if (rev !== last) onChange()
        last = rev
      } catch {}
    }, intervalMs)
    return () => {
      stopped = true
      timers.clearInterval(handle)
    }
  }
}

/**
 * store: { viewState(roomId), tallyRev(roomId, activityId) } (core.mjs). watch(roomId, onChange) → stop() (or a
 * promise of it). Clients are { send(event, data) }: event 'view' (data: the view's bytes) or 'reactions'
 * (data: { at, counts }).
 */
export function createRoomFeeds({ store, watch, now = () => Date.now(), timing = ROOM_FEED_TIMING, timers = globalThis, kinds = ACTIVITY_KINDS, onError = () => {} }) {
  if (!store || typeof watch !== 'function') throw new Error('createRoomFeeds needs the store and a watch')
  const roomsHere = new Map()

  function deliver(entry, event, data) {
    for (const client of entry.clients) {
      try {
        client.send(event, data)
      } catch (error) {
        onError(error)
      }
    }
  }

  async function build(entry) {
    const state = await store.viewState(entry.roomId)
    if (!state) return null
    const view = buildRoomView({
      room: state.room,
      activity: state.activity,
      tally: state.tally,
      questions: state.questions,
      // The room's own last change, not this pod's clock: the same state makes the same bytes on every pod.
      now: Number.isFinite(state.room.updatedAt) ? state.room.updatedAt : 0,
      kinds,
    })
    const bytes = serializeRoomView(view)
    return { rev: view.rev, bytes, etag: etagOf(bytes), status: view.status, activityOpen: state.activity?.status === 'open', activityId: state.activity?.id || null, tallyRev: state.tallyRev }
  }

  async function refresh(entry) {
    if (entry.stopped) return
    if (entry.running) {
      entry.again = true
      return
    }
    entry.running = true
    try {
      do {
        entry.again = false
        const next = await build(entry)
        if (entry.stopped) return
        if (!next) continue
        const changed = !entry.current || entry.current.bytes !== next.bytes
        entry.current = next
        if (changed) {
          deliver(entry, 'view', next.bytes)
          for (const waiter of [...entry.waiters]) waiter(next)
        }
      } while (entry.again && !entry.stopped)
    } catch (error) {
      onError(error)
    } finally {
      entry.running = false
    }
  }

  function changed(entry) {
    if (entry.stopped || entry.pending) return
    entry.pending = timers.setTimeout(() => {
      entry.pending = null
      refresh(entry)
    }, timing.batchMs)
  }

  async function tick(entry) {
    if (entry.stopped) return
    const t = now()
    const done = entry.reactions.take(t)
    for (const bucket of done) if (Object.values(bucket.counts).some(Boolean)) deliver(entry, 'reactions', { at: bucket.at, counts: bucket.counts })
    const current = entry.current
    if (current?.activityOpen && current.activityId) {
      try {
        const rev = await store.tallyRev(entry.roomId, current.activityId)
        if (rev !== current.tallyRev) changed(entry)
      } catch (error) {
        onError(error)
      }
    }
    if (!entry.clients.size && !entry.waiters.size) {
      entry.idleSince ??= t
      if (t - entry.idleSince >= timing.idleStopMs) stopEntry(entry)
    } else entry.idleSince = null
  }

  function stopEntry(entry) {
    entry.stopped = true
    if (entry.pending) timers.clearTimeout(entry.pending)
    if (entry.ticker) timers.clearInterval(entry.ticker)
    Promise.resolve(entry.stopWatch).then((stop) => (typeof stop === 'function' ? stop() : stop?.stop?.())).catch(onError)
    for (const waiter of [...entry.waiters]) waiter(null)
    if (roomsHere.get(entry.roomId) === entry) roomsHere.delete(entry.roomId)
  }

  // The room's entry on this pod, started (watching, first view built) once.
  function entryOf(roomId) {
    let entry = roomsHere.get(roomId)
    if (entry && !entry.stopped) return entry
    entry = { roomId, clients: new Set(), waiters: new Set(), current: null, pending: null, running: false, again: false, stopped: false, idleSince: null, reactions: createReactionCounter() }
    roomsHere.set(roomId, entry)
    entry.ready = (async () => {
      await refresh(entry)
      // No such room: nothing is watched for it (an unknown id costs one read, never an observer).
      if (!entry.current) {
        stopEntry(entry)
        return entry
      }
      entry.stopWatch = watch(roomId, () => changed(entry))
      entry.ticker = timers.setInterval(() => { // per-pod: the tally of a room this server feeds
        tick(entry)
      }, timing.tallyMs)
      return entry
    })()
    return entry
  }

  return {
    /** Follow a room: the current view at once, then every change. → unsubscribe(), or null when there is no room. */
    async subscribe(roomId, client) {
      const entry = entryOf(roomId)
      await entry.ready
      if (!entry.current) return null
      entry.clients.add(client)
      client.send('view', entry.current.bytes)
      return () => entry.clients.delete(client)
    },
    /** The room's view now: { rev, bytes, etag, status } or null. */
    async current(roomId) {
      const entry = entryOf(roomId)
      await entry.ready
      return entry.current
    },
    /** Waits up to ms for a view with another rev than rev. → the view, or null when nothing changed. */
    async waitFor(roomId, rev, ms) {
      const entry = entryOf(roomId)
      await entry.ready
      if (!entry.current) return null
      if (entry.current.rev !== rev) return entry.current
      return new Promise((resolve) => {
        const waiter = (view) => {
          if (view && view.rev === rev) return
          timers.clearTimeout(timer)
          entry.waiters.delete(waiter)
          resolve(view)
        }
        const timer = timers.setTimeout(() => {
          entry.waiters.delete(waiter)
          resolve(null)
        }, ms)
        entry.waiters.add(waiter)
      })
    },
    /** A reaction, counted on this pod (core.react checked the seat and its limit first). */
    react(roomId, key) {
      return entryOf(roomId).reactions.add(key, now())
    },
    /** Read the room again now (a host action on this pod, so its phones need not wait for the watcher). */
    poke(roomId) {
      const entry = roomsHere.get(roomId)
      if (entry && !entry.stopped) changed(entry)
    },
    /** Rooms followed on this pod (tests, metrics). */
    size: () => roomsHere.size,
    stop() {
      for (const entry of [...roomsHere.values()]) stopEntry(entry)
    },
  }
}
