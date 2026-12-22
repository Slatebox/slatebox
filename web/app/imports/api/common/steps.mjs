// Work written as a generator that yields between short steps: finish() runs it at once, and a server gives way to other
// requests between them (server/common/turns.mjs inTurns).
export function finish(steps) {
  for (;;) {
    const { done, value } = steps.next()
    if (done) return value
  }
}
