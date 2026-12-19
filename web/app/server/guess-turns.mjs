// Tries at something that can be guessed (a link's password, a class code), where only wrong ones count against an
// address. A wrong one is known only once it was checked, so tries sent all at once would every one of them pass a
// limit that has not counted any yet. Here no more run at once than could still be wrong; the others wait their turn,
// a moment for a class that types the right one, and are refused when the wrong ones used up the limit. MIT, pure.

/** → turn(key, left, run): left() is how many wrong ones the key has left now; resolves { refused: true } or { value: run()'s }. */
export function createGuessTurns() {
  const keys = new Map() // key → { running, waiting: [resolve] }
  return async function turn(key, left, run) {
    const row = keys.get(key) || { running: 0, waiting: [] }
    keys.set(key, row)
    try {
      while (left() > 0 && row.running >= left()) await new Promise((resolve) => { row.waiting.push(resolve) })
      if (left() <= 0) return { refused: true }
      row.running += 1
      try {
        return { value: await run() }
      } finally {
        row.running -= 1
      }
    } finally {
      for (const wake of row.waiting.splice(0)) wake()
      if (!row.running && keys.get(key) === row && !row.waiting.length) keys.delete(key)
    }
  }
}
