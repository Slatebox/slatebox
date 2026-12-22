// Long work in short turns: `await pause()` between two pieces gives the server back whenever this turn has run long
// enough, so other requests are answered while a heavy slate is read. Turns of different work never follow each other
// without the server having looked at its other requests between them, however much of it waits.
export const TURN_MS = 20

let last = Promise.resolve()
const nextTurn = () => {
  last = last.then(() => new Promise((done) => { setImmediate(done) }))
  return last
}

export function turns({ ms = TURN_MS, now = () => performance.now() } = {}) {
  let since = now()
  return async (always = false) => {
    if (!always && now() - since < ms) return
    await nextTurn()
    since = now()
  }
}

/** Work written as steps (imports/api/common/steps.mjs), run in turns. */
export async function inTurns(steps, pause = turns()) {
  for (;;) {
    const { done, value } = steps.next()
    if (done) return value
    await pause()
  }
}

const lines = new Map()
/**
 * One piece of work at a time for each name; the others wait, in the order they came. patience: how long one waits for
 * the one before it at most, ms, for work that may itself wait for something that never answers.
 */
export async function oneAtATime(name, work, { patience } = {}) {
  const before = lines.get(name)
  const mine = (async () => {
    if (before) {
      let timer
      await Promise.race([before.catch(() => {}), ...(patience ? [new Promise((done) => { timer = setTimeout(done, patience) })] : [])])
      clearTimeout(timer)
    }
    return work()
  })()
  lines.set(name, mine)
  try {
    return await mine
  } finally {
    if (lines.get(name) === mine) lines.delete(name)
  }
}
