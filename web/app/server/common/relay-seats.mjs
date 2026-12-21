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
// asked again every FULL_MS whatever those fields say, but for a read-only one (a slate's picture on a list page, of
// which there are the most): it is asked when those fields change, and when a link it came through ends
// (one whose answer says `recheck` rests on more than those fields, and is asked every FULL_MS too).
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
// A check that fails decides nothing: the seat is asked again. A server that can read nothing (the database is away) sends
// nothing at all, not even what ended before: any message tells the relay the app is there to renew connections, and it is
// not. The relay then lets connections be until their tokens' own end.
// An answer counts for the tokens that were there when it was asked for: one given out meanwhile stands, and is asked about next.
//
// Meteor-free: the collections and the check are passed in.
export const LOOK_MS = 1500
export const FULL_MS = 60000
export const REPEAT_MS = 15000
export const HERE_MS = 10000
// A connection with less than this left of its short limit is carried on, by this much from now.
export const KEEP_BEFORE_MS = 90000
export const KEEP_SECONDS = 180
// One message carries at most this many tokens, and this much text (the relay takes 256 KB, signed and encoded).
export const PART_ENTRIES = 500
const PART_BYTES = 150000
// Tokens the seat of one signed-in session holds at a time. A page that renews holds about five; past this the oldest
// ends, at the relay too. Without a session (`login`) a seat may be more people than one, as a guest's visitor id is the
// caller's word: there the limit is on what one connection to this server asked for in one room, whatever ids it gave,
// and only that connection's own oldest token ends. Over REST (relay-live.mjs) there is no such connection, and no limit.
export const SEAT_TOKENS = 200
const CHECKS_AT_ONCE = 50
// A new slate's first save comes soon: until then it is asked for at every look.
export const NEW_MS = 120000

const LEVEL = { none: 0, read: 1, write: 2 }
/** relayAccess's answer as a role: 'write', 'read' or 'none'. */
export const roleOf = (access) => (access?.code === 'ok' ? (access.role === 'write' ? 'write' : 'read') : 'none')

const keyOf = (ask) => JSON.stringify(Object.keys(ask).sort().filter((name) => ask[name] !== undefined && ask[name] !== null).map((name) => [name, ask[name]]))

/** list in parts a message can carry. entry(item) -> what the message says of it. */
function partsOf(list, entry) {
  const parts = []
  let bytes = Infinity
  for (const item of list) {
    const size = Buffer.byteLength(JSON.stringify(entry(item))) + 1
    if (bytes + size > PART_BYTES || parts.at(-1).length >= PART_ENTRIES) { parts.push([]); bytes = 0 }
    parts.at(-1).push(item)
    bytes += size
  }
  return parts
}
const eachOf = async (list, atOnce, run) => {
  const waiting = [...list]
  await Promise.all(Array.from({ length: Math.min(atOnce, waiting.length) }, async () => {
    while (waiting.length) await run(waiting.pop()) // eslint-disable-line no-await-in-loop
  }))
}

/**
 * check(ask) -> relayAccess's answer now, for the account and session of the ask.
 * prints(asks) -> Map(ask -> text): the access fields each ask depends on, as text (relay-seat-prints.mjs). It rejects when
 *   the database cannot be read, for no asks too.
 * record: the passes on the database (relay-seat-record.mjs).
 * post(message) -> 'ok' | 'unknown' | 'failed' (relay-control.mjs).
 */
export function createRelaySeats({ check, prints, post, now = () => Date.now(), setTimer = setInterval, clearTimer = clearInterval, record = null, onError = () => {} }) {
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
  // [connection, room] -> the tokens it asked for with no session: token -> its seat
  const callers = new Map()
  const idle = (seat) => !seat.pages.size && !seat.tokens.size

  // What the slate rule just said for a seat.
  function settle(seat, access) {
    const role = access?.code === 'slate-not-found' && !seat.slateId ? 'new' : roleOf(access)
    if (access?.slateId) seat.slateId = access.slateId // eslint-disable-line no-param-reassign
    seat.until = access?.until ?? null // eslint-disable-line no-param-reassign
    seat.recheck = access?.recheck === true // eslint-disable-line no-param-reassign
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

  // print: the access fields as they were read just before, kept with the answer.
  async function ask(seat, print) {
    const asked = (seat.asked ?? 0) + 1
    seat.asked = asked // eslint-disable-line no-param-reassign
    const access = await check(seat.ask)
    // (a newer question is on its way or has answered, or a token was given out meanwhile)
    if (seat.asked !== asked) return
    settle(seat, access)
    if (print !== undefined) seat.print = print // eslint-disable-line no-param-reassign
  }

  // One room's list in parts, each on its own: one that is not taken is sent again later, and holds up no other.
  const send = (room, name, list, entry, taken) => Promise.all(partsOf(list, entry).map(async (part) => {
    const answer = await Promise.resolve(post({ room, [name]: part.map(entry) })).catch((error) => { onError(error); return 'failed' })
    if (answer !== 'failed') part.forEach(taken)
  }))

  async function tell() {
    const at = now()
    const rooms = new Map()
    for (const [n, token] of over) {
      if (token.until * 1000 <= at) { over.delete(n); continue }
      if (token.sentAt && at - token.sentAt < REPEAT_MS) continue
      if (!rooms.has(token.room)) rooms.set(token.room, [])
      rooms.get(token.room).push([n, token])
    }
    await Promise.all([...rooms].map(([room, list]) => send(room, 'ends', list,
      ([n, token]) => ({ n, room, role: token.role, until: token.until }),
      ([n, token]) => { if (over.get(n) === token) token.sentAt = at }))) // eslint-disable-line no-param-reassign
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
    await Promise.all([...rooms].map(([room, list]) => send(room, 'renews', list,
      ([, , renew]) => renew, ([token, s]) => { token.soft = s }))) // eslint-disable-line no-param-reassign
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
    for (const [key, own] of callers) {
      for (const [n, seat] of own) if (!seat.tokens.has(n)) own.delete(n)
      if (!own.size) callers.delete(key)
    }
    const watched = all.filter((seat) => !idle(seat))
    const asks = new Set(watched.filter((seat) => ((!seat.ask.readOnly || seat.recheck) && at - seat.checkedAt >= FULL_MS) || (seat.role === 'new' && at - seat.madeAt < NEW_MS) || (seat.until !== null && seat.until <= at)))
    const hereDue = at - hereAt >= HERE_MS
    // whether the database answered at this look: with nothing read, nothing is sent
    let read = false
    const fine = new Set(watched)
    if (watched.length || over.size || hereDue) try {
      const found = await prints(watched)
      read = true
      for (const seat of watched) {
        const print = found.get(seat)
        // the first look has nothing to compare with: what changed since the token was issued counts too
        if (print !== seat.print) asks.add(seat)
        seat.next = print
      }
    } catch (error) { onError(error) }
    // (with nothing read, each question would only wait for the database too)
    if (!read) return
    await eachOf(asks, CHECKS_AT_ONCE, async (seat) => {
      try { await ask(seat, seat.next) } catch (error) { fine.delete(seat); onError(error) }
    })
    if (hereDue) hereAt = at
    // what ended goes first: nothing of it is carried on
    await Promise.all([tell(), hereDue ? post({}) : null])
    await keep(fine)
  }

  /** One look at a time; one asked for meanwhile waits for it. */
  function run() {
    if (!looking) looking = look().catch(onError).finally(() => { looking = null })
    return looking
  }

  return {
    /**
     * A room token was issued: watched until it can open nothing. ask: who asked, for what.
     * access: relayAccess's answer it was issued on. token: { n, exp, soft }. caller: the connection that asked.
     */
    issued(asked, access, { n, exp, soft = null }, caller = null) {
      const seat = seatFor(asked)
      const end = (from, first) => {
        const token = from.tokens.get(first)
        from.tokens.delete(first)
        if (token) over.set(first, { room: token.room, role: 'none', until: token.exp, sentAt: 0 })
      }
      if (asked.login) while (seat.tokens.size >= SEAT_TOKENS) end(seat, seat.tokens.keys().next().value)
      else if (caller) {
        const key = JSON.stringify([caller, access.room])
        if (!callers.has(key)) callers.set(key, new Map())
        const own = callers.get(key)
        for (const [held, from] of own) if (!from.tokens.has(held)) own.delete(held)
        while (own.size >= SEAT_TOKENS) {
          const [first, from] = own.entries().next().value
          own.delete(first)
          end(from, first)
        }
        own.set(n, seat)
      }
      // (a question asked before this token was given out says nothing about it)
      seat.asked = (seat.asked ?? 0) + 1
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
    callers: () => callers.size,
  }
}
