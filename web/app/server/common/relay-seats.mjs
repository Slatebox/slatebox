// The one place that decides whether someone who is in a slate's live room may still be there.
//
// A seat is one person at one address of one slate: what collaborators.init, collaborators.refresh
// and slates.live were asked (`ask`), the room tokens issued for it, and the pages that show it.
// This server watches every seat it gave until its tokens have run out, and those of a server that stopped
// (relay-seat-record.mjs). It looks at the data the
// slate rule reads, not at the code that writes it: every LOOK_MS it reads the few access fields of
// the slates, sharing rows, projects, accounts and API tokens its seats depend on, in one query a
// collection, and asks the slate rule again (check, below) for each seat whose fields changed. Any
// way of changing someone's access is seen, with nothing for its author to call. Each seat is also
// asked again every FULL_MS whatever those fields say.
//
// When a seat's role goes down:
//   - the relay is told which tokens end, or are read-only from now on (relay-control.mjs), again
//     until it answers, and then every REPEAT_MS until they have run out: a relay that restarted
//     hears it again;
//   - the pages are told their role (collaborators.seat, methods/collaborators.js).
// When it goes up, or comes back, the pages are told; they ask for a new token.
// While a seat may stay, its connection may too: the page renews its token every minute, and when it has not (it cannot
// reach an app server, say), this server carries the connection on itself (KEEP_BEFORE_MS), up to the token's own end.
// A slate that has no record yet (a new one, before its first save) is 'new': nobody lost anything.
// A check that fails decides nothing: the seat is asked again. A server that can read nothing (the database is away) does
// not say it is there either, and the relay lets connections be until their tokens' own end.
//
// Meteor-free: the collections and the check are passed in.
export const LOOK_MS = 1500
export const FULL_MS = 60000
export const REPEAT_MS = 15000
export const HERE_MS = 10000
// A connection with less than this left of its short limit is carried on, by this much from now.
export const KEEP_BEFORE_MS = 90000
export const KEEP_SECONDS = 180
// A new slate's first save comes soon: until then it is asked for at every look.
export const NEW_MS = 120000

const LEVEL = { none: 0, read: 1, write: 2 }
/** relayAccess's answer as a role: 'write', 'read' or 'none'. */
export const roleOf = (access) => (access?.code === 'ok' ? (access.role === 'write' ? 'write' : 'read') : 'none')

const keyOf = (ask) => JSON.stringify(Object.keys(ask).sort().filter((name) => ask[name] !== undefined && ask[name] !== null).map((name) => [name, ask[name]]))

/**
 * check(ask) -> relayAccess's answer now, for the account and session of the ask.
 * prints(asks) -> Map(ask -> text): the access fields each ask depends on, as text (relay-seat-prints.mjs).
 * record: the passes on the database (relay-seat-record.mjs).
 * post(message) -> 'ok' | 'unknown' | 'failed' (relay-control.mjs).
 */
export function createRelaySeats({ check, prints, post, now = Date.now, setTimer = setInterval, clearTimer = clearInterval, record = null, onError = () => {} }) {
  const seats = new Map()
  // tokens that ended, until they run out: nonce -> { room, role, until, sentAt }
  const over = new Map()
  let timer = null
  let looking = null
  let hereAt = 0

  function seatFor(ask) {
    const key = keyOf(ask)
    let seat = seats.get(key)
    if (!seat) {
      seat = { key, ask, slateId: null, role: null, until: null, tokens: new Map(), pages: new Set(), print: null, checkedAt: now(), madeAt: now() }
      seats.set(key, seat)
    }
    return seat
  }
  const idle = (seat) => !seat.pages.size && !seat.tokens.size

  // What the slate rule just said for a seat.
  function settle(seat, access) {
    const role = access?.code === 'slate-not-found' && !seat.slateId ? 'new' : roleOf(access)
    if (access?.slateId) seat.slateId = access.slateId // eslint-disable-line no-param-reassign
    seat.until = access?.until ?? null // eslint-disable-line no-param-reassign
    seat.checkedAt = now() // eslint-disable-line no-param-reassign
    for (const [n, token] of seat.tokens) {
      const moved = access?.code === 'ok' && access.room !== token.room
      const to = moved || role === 'new' ? 'none' : role
      if (LEVEL[token.role] <= LEVEL[to]) continue
      over.set(n, { room: token.room, role: to, until: token.exp, sentAt: 0 })
      if (to === 'none') seat.tokens.delete(n)
      else token.role = to
    }
    if (seat.role === role) return
    seat.role = role // eslint-disable-line no-param-reassign
    for (const page of seat.pages) page(role)
  }

  async function ask(seat) {
    const asked = (seat.asked ?? 0) + 1
    seat.asked = asked // eslint-disable-line no-param-reassign
    const access = await check(seat.ask)
    // (a newer question is on its way, or has answered)
    if (seat.asked === asked) settle(seat, access)
  }

  async function tell() {
    const at = now()
    const rooms = new Map()
    for (const [n, token] of over) {
      if (token.until * 1000 <= at) { over.delete(n); continue }
      if (token.sentAt && at - token.sentAt < REPEAT_MS) continue
      if (!rooms.has(token.room)) rooms.set(token.room, [])
      rooms.get(token.room).push([n, token])
    }
    await Promise.all([...rooms].map(async ([room, list]) => {
      const answer = await post({ room, ends: list.map(([n, token]) => ({ n, room, role: token.role, until: token.until })) })
      if (answer === 'failed') return
      for (const [n, token] of list) if (over.get(n) === token) token.sentAt = at // eslint-disable-line no-param-reassign
    }))
  }

  // The connections whose page has not renewed them: carried on while the slate rule still gives their role.
  async function keep(fine) {
    const at = now()
    const rooms = new Map()
    for (const seat of fine) {
      for (const [n, token] of seat.tokens) {
        if (!token.soft || token.next || token.soft * 1000 - at > KEEP_BEFORE_MS || token.hard * 1000 <= at) continue
        const s = Math.min(token.hard, Math.floor(at / 1000) + KEEP_SECONDS)
        if (s <= token.soft) continue
        if (!rooms.has(token.room)) rooms.set(token.room, [])
        rooms.get(token.room).push([token, s, { n, room: token.room, to: n, role: token.role, s, exp: token.hard }])
      }
    }
    await Promise.all([...rooms].map(async ([room, list]) => {
      if (await post({ room, renews: list.map(([, , renew]) => renew) }) === 'failed') return
      for (const [token, s] of list) token.soft = s // eslint-disable-line no-param-reassign
    }))
  }

  // A pass another server issued: asked about at this look, as if this server had just issued it.
  function adopt({ n, ask: asked, room, role, soft, exp, until, next }) {
    const seat = seatFor(asked)
    if (!seat.tokens.has(n)) seat.tokens.set(n, { room, role, exp: exp + 60, hard: exp, soft, next, watchUntil: until })
    seat.print = null
  }

  async function look() {
    const at = now()
    try { for (const row of (await record?.turn()) ?? []) adopt(row) } catch (error) { onError(error) }
    const all = [...seats.values()]
    for (const seat of all) {
      for (const [n, token] of seat.tokens) if (token.watchUntil * 1000 <= at) seat.tokens.delete(n)
      if (idle(seat)) seats.delete(seat.key)
    }
    const watched = all.filter((seat) => !idle(seat))
    const asks = new Set(watched.filter((seat) => at - seat.checkedAt >= FULL_MS || (seat.role === 'new' && at - seat.madeAt < NEW_MS) || (seat.until !== null && seat.until <= at)))
    let read = true
    const fine = new Set(watched)
    try {
      const found = await prints(watched)
      for (const seat of watched) {
        const print = found.get(seat)
        // the first look has nothing to compare with: what changed since the token was issued counts too
        if (print !== seat.print) asks.add(seat)
        seat.next = print
      }
    } catch (error) { read = false; onError(error) }
    await Promise.all([...asks].map(async (seat) => {
      const { next } = seat
      try { await ask(seat); if (next !== undefined) seat.print = next } catch (error) { fine.delete(seat); onError(error) }
    }))
    const here = read && at - hereAt >= HERE_MS
    if (here) hereAt = at
    // what ended goes first: nothing of it is carried on
    await Promise.all([tell(), here ? post({}) : null])
    if (read) await keep(fine)
  }

  /** One look at a time; one asked for meanwhile waits for it. */
  function run() {
    if (!looking) looking = look().catch(onError).finally(() => { looking = null })
    return looking
  }

  return {
    /**
     * A room token was issued: watched until it can open nothing. ask: who asked, for what.
     * access: relayAccess's answer it was issued on. token: { n, exp, soft }.
     */
    issued(asked, access, { n, exp, soft = null }) {
      const seat = seatFor(asked)
      // The relay may keep a connection to `exp` while no app server speaks to it; this server is speaking to it.
      seat.tokens.set(n, { room: access.room, role: roleOf(access), exp: exp + 60, hard: exp, soft, next: false, watchUntil: exp + 60 })
      record?.issued({ n, ask: asked, room: access.room, role: roleOf(access), soft, exp, until: exp + 60 })
      settle(seat, access)
      // The answer it was issued on may be older than the last look: asked again at the next.
      seat.print = null
    },
    /** The connection of an earlier token of this person's carries on with the new one. fromEnd: that token's short limit. */
    renewed({ from, fromEnd = null, to, room, role, soft, exp }) {
      if (fromEnd) record?.renewed(from, fromEnd + 60)
      for (const seat of seats.values()) {
        const token = seat.tokens.get(from)
        // (it opens nothing past its own short limit, and holds no connection any more)
        if (token) Object.assign(token, { next: true, watchUntil: Math.min(token.watchUntil, (token.soft ?? token.hard) + 60) })
      }
      return post({ room, renews: [{ n: from, room, to, role, ...(soft && { s: soft }), exp }] })
    },
    /** A page shows this seat: told(role) now and whenever it changes. Resolves a function that stops. */
    async page(asked, told) {
      const seat = seatFor(asked)
      seat.pages.add(told)
      const { role } = seat
      try { await ask(seat) } catch (error) { onError(error) }
      if (seat.role !== null && seat.role === role) told(seat.role)
      return () => seat.pages.delete(told)
    },
    look: run,
    start() { timer ??= setTimer(run, LOOK_MS) },
    stop() { clearTimer(timer); timer = null },
    size: () => ({ seats: seats.size, over: over.size }),
  }
}
