// How often each limit refused someone, as one line a minute in this server's log: the route, what refused it
// and how many times, never who. So a limit that turns real people away can be seen. MIT, pure
// (scripts/request-address.test.mjs).
const MAX_NAMES = 200

export function createRefusalLog({ log = (line) => console.warn(line), everyMs = 60_000, timers = globalThis } = {}) { // eslint-disable-line no-console
  let counts = new Map()
  let timer = null
  const flush = () => {
    timer = null
    const line = counts
    counts = new Map()
    if (line.size) log(`[limits] refused in the last ${Math.round(everyMs / 1000)} s: ${[...line].map(([name, n]) => `${name} ${n}`).join(', ')}`)
  }
  /** name: the route's own fixed name, never anything a request carries. */
  const note = (name) => {
    const key = counts.has(name) || counts.size < MAX_NAMES ? name : 'other'
    counts.set(key, (counts.get(key) || 0) + 1)
    if (timer) return
    timer = timers.setTimeout(flush, everyMs)
    timer?.unref?.()
  }
  return { note, flush }
}

/** This server process's one log. */
export const { note: noteRefusal } = createRefusalLog()

/** The same for Meteor's limiter (DDPRateLimiter): the method or publication refused, which is always one this server has. */
export function noteDdpRefusals(limiter, note = noteRefusal) {
  const check = limiter._checkRules
  limiter._checkRules = (rules, input) => {
    const result = check.call(limiter, rules, input)
    if (result?.allowed === false) note(`${input?.type || 'method'} ${input?.name}`)
    return result
  }
}
