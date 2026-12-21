// Pages that broke in someone's browser (imports/api/common/page-errors.mjs says what a report is): one log line for each
// kind in a 5-minute window, however often it came, written as the window ends or the server stops:
//
//   [page-errors] {"at":"2026-12-21T15:00:00.000Z","s":300,"n":3,"how":"page","error":"React 299",
//     "file":"ui/components/AgentStarters.jsx","route":"/canvas/:id","build":"2.69.0+3aed3a06"}
//
// Look for "how":"page" first: there the person lost the page. Never who, which slate, an address or an error's words.
// Plain Node, no Meteor (server/metrics/connection.js wires it).
import { cleanBreak } from '../../imports/api/common/page-errors.mjs'

// Kinds written out per window; more of them are counted in one last line ("how":"more").
export const KINDS = 20

export function createPageErrors({ now = () => Date.now(), log = console.log } = {}) {
  let kinds = new Map()
  let more = 0
  let start = 0

  return {
    /** A browser's report; answers whether it was taken. */
    report(raw) {
      const broke = cleanBreak(raw)
      if (!broke) return false
      if (!kinds.size) start = now()
      const key = JSON.stringify(broke)
      const kind = kinds.get(key)
      if (kind) kind.n += 1
      else if (kinds.size < KINDS) kinds.set(key, { n: 1, broke })
      else more += 1
      return true
    },
    /** Write the window's lines and start the next. Answers them. */
    flush() {
      const when = { at: new Date(start).toISOString(), s: Math.round((now() - start) / 1000) }
      const lines = [...kinds.values()].map(({ n, broke }) => ({ ...when, n, ...broke }))
      if (more) lines.push({ ...when, n: more, how: 'more' })
      kinds = new Map()
      more = 0
      for (const line of lines) log(`[page-errors] ${JSON.stringify(line)}`)
      return lines
    },
  }
}
