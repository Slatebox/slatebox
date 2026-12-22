// Pages that broke in someone's browser (imports/api/common/page-errors.mjs says what a report is): one log line for each
// kind in a 5-minute window, however often it came, written as the window ends or the server stops:
//
//   [page-errors] {"at":"2026-12-21T15:00:00.000Z","s":300,"n":3,"how":"page","error":"React 299",
//     "file":"ui/components/AgentStarters.jsx","route":"/canvas/:id","build":"2.69.0+3aed3a06"}
//
// Look for "how":"page" first: there the person lost the page. Never who, which slate, an address or an error's words.
// One connection's reports count for at most OF_ONE kinds, so a caller making kinds up leaves room for the real ones, and a
// full window writes the kinds that came most.
// Plain Node, no Meteor (server/metrics/connection.js wires it).
import { cleanBreak } from '../../imports/api/common/page-errors.mjs'

// Kinds written out per window; the rest are counted in one last line ("how":"more"). HELD: how many are told apart meanwhile.
export const KINDS = 20
export const HELD = 400
export const OF_ONE = 6

export function createPageErrors({ now = () => Date.now(), log = console.log } = {}) {
  let kinds = new Map()
  let seen = new WeakMap() // a connection → how many kinds it brought in this window
  let more = 0
  let start = 0

  return {
    /** A browser's report, and the connection it came over (only counted by, never kept); answers whether it was taken. */
    report(raw, from = null) {
      const broke = cleanBreak(raw)
      if (!broke) return false
      if (!kinds.size && !more) start = now()
      const key = JSON.stringify(broke)
      const kind = kinds.get(key)
      const brought = from ? seen.get(from) ?? 0 : 0
      if (kind) kind.n += 1
      else if (brought >= OF_ONE || kinds.size >= HELD) more += 1
      else {
        kinds.set(key, { n: 1, broke })
        if (from) seen.set(from, brought + 1)
      }
      return true
    },
    /** Write the window's lines and start the next. Answers them. */
    flush() {
      const when = { at: new Date(start).toISOString(), s: Math.round((now() - start) / 1000) }
      const most = [...kinds.values()].sort((a, b) => b.n - a.n)
      const lines = most.slice(0, KINDS).map(({ n, broke }) => ({ ...when, n, ...broke }))
      const rest = most.slice(KINDS).reduce((total, { n }) => total + n, more)
      if (rest) lines.push({ ...when, n: rest, how: 'more' })
      kinds = new Map()
      seen = new WeakMap()
      more = 0
      for (const line of lines) log(`[page-errors] ${JSON.stringify(line)}`)
      return lines
    },
  }
}
