// The moment between a sign-in and the guest's slates being the account's (guest-handover.js). Back from Google on a slate
// they made as a guest, the page asked for it a millisecond before it asked for the hand-over: the server said no, rightly,
// and the page showed "This slate is private" to its owner (2026-12-24). An answer from before the hand-over's end is
// therefore asked for once more after it. Who may open what stays the server's to say, each time.
const running = new Set()
/** The longest a slate waits for it: a browser's storage may never answer, or the account's guest flag never come. */
export const COMING_OVER_MS = 10000
let endedAt = -Infinity

/** A guest's slates are on their way to the account, from the sign-in itself. Answers the call that says it is over, well or not. */
export function comingOver() {
  let end
  const run = new Promise((resolve) => { end = resolve })
  const over = () => {
    if (!running.delete(run)) return
    clearTimeout(limit)
    endedAt = Date.now()
    end()
  }
  const limit = setTimeout(over, COMING_OVER_MS)
  running.add(run)
  return over
}

/** `answer` was asked for at `since`: that answer, at once, or what ask() says after a hand-over that ended later than that. */
export async function onceHandedOver(since, answer, ask) {
  if (!running.size && endedAt < since) return answer
  await Promise.all(running)
  return ask()
}
