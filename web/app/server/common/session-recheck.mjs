// A per-server safety net for sign-in state, run by the regular pass's one timer (regular-pass-meteor.js hangs look() off
// it with regularPass.also). Each time the pass runs, this server's signed-in connections are read in one batched $in
// (chunked at MAX_IDS) and a connection whose login token is no longer on its account, or whose account is gone or turned
// off, is closed Meteor's own way (connectionHandle.close), so the page reconnects and lands on sign-in.
//
// Safe by construction: every close rests on a direct, authoritative read that showed the token gone, and the connection's
// token is read again at the last moment so one that signed in again is left alone. A read that throws or does not answer
// in time closes no one; an account the read did not return is gone, so its connection is closed. A connection that
// carries no token is left to Meteor.
//
// Meteor-free: the sessions, the token lookup, the users read, the timers and the close are passed in.

// One $in read never carries more than this many account ids; a fuller server is read in more than one.
export const MAX_IDS = 500
// A read that has not answered in this long is treated as a read that failed: it closes no one and is tried next time.
export const READ_TIMEOUT_MS = 15000

const chunk = (list, size) => {
  const out = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

/**
 * sessions() -> iterable of { id, userId, close } for THIS server's connections (close is connectionHandle.close).
 * loginTokenOf(id) -> the hashed login token on that connection, or null.
 * readUsers(ids) -> Promise<Map id -> { isDisabled:boolean, hashed:Set<string> }>; REJECTS when the database
 *   cannot be read, and returns no entry for an account that is gone.
 * maxIds, readTimeoutMs, setTimer/clearTimer (for the read timeout), onClose(reason, session), onError(error).
 */
export function createSessionRecheck({
  sessions,
  loginTokenOf,
  readUsers,
  maxIds = MAX_IDS,
  readTimeoutMs = READ_TIMEOUT_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (handle) => clearTimeout(handle),
  onClose = () => {},
  onError = () => {},
}) {
  let running = false

  // Rejects if the read has not answered within readTimeoutMs, so a read that never comes back cannot wedge the pass.
  const readWithin = (ids) => new Promise((resolve, reject) => {
    const timer = setTimer(() => reject(new Error('session read timed out')), readTimeoutMs)
    readUsers(ids).then(
      (value) => { clearTimer(timer); resolve(value) },
      (error) => { clearTimer(timer); reject(error) },
    )
  })

  // One full pass over this server's signed-in connections. Closes the stale ones; a failed or slow read closes none.
  async function pass() {
    const due = []
    for (const s of sessions()) {
      if (!s.userId) continue // not signed in on this connection
      const hashed = loginTokenOf(s.id)
      if (!hashed) continue // no token on the connection (already on its way out): leave it to Meteor
      due.push({ s, hashed })
    }
    if (!due.length) return { checked: 0, closed: 0, read: true }

    const ids = [...new Set(due.map((d) => d.s.userId))]
    const users = new Map()
    try {
      for (const part of chunk(ids, maxIds)) {
        const got = await readWithin(part) // eslint-disable-line no-await-in-loop
        for (const [k, v] of got) users.set(k, v)
      }
    } catch (error) {
      onError(error)
      return { checked: due.length, closed: 0, read: false } // a read that failed or timed out decides nothing
    }

    let closed = 0
    for (const { s, hashed } of due) {
      const u = users.get(s.userId)
      const reason = !u ? 'account_gone' : u.isDisabled === true ? 'account_disabled' : !u.hashed.has(hashed) ? 'token_removed' : null
      if (!reason) continue
      // the token was read before the database read; read it again now, so a connection that signed out and back in while
      // the read was on its way (it now carries a different token) is left alone and judged afresh next time
      if (loginTokenOf(s.id) !== hashed) continue
      try {
        s.close()
        onClose(reason, s)
        closed += 1
      } catch (error) {
        onError(error)
      }
    }
    return { checked: due.length, closed, read: true }
  }

  return {
    /** One pass, unless one is already running on this server (the shared timer decides how often). */
    async look() {
      if (running) return { ran: false, busy: true } // never two passes at once on one server
      running = true
      try {
        return { ran: true, ...(await pass()) }
      } finally {
        running = false
      }
    },
    /** One pass now (tests). */
    pass,
  }
}
