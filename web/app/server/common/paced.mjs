// Pacing for a one-time backfill that reads and writes a whole collection (2026-12-14: file-keys-001 read and stamped
// about a million documents on PROD in one tight loop beside the live app). A backfill calls tick() once per document:
// after every `batch` documents it waits `pauseMs`, so the one mongod serves the app's own reads between batches, and
// every `logEvery` documents it logs one progress line, so a long run shows where it is. MIT, runs without Meteor
// (scripts/upload-removal.test.mjs).

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

/**
 * { batch, pauseMs, logEvery, log(line, details), pause(ms) } → { tick(details), count }.
 * tick resolves at once inside a batch, and after the pause at a batch's end.
 */
export function createPace({ batch = 500, pauseMs = 50, logEvery = 10000, log = () => {}, pause = sleep } = {}) {
  const state = { count: 0 }
  async function tick(details = {}) {
    state.count += 1
    if (logEvery > 0 && state.count % logEvery === 0) log('progress', { ...details, done: state.count })
    if (batch > 0 && state.count % batch === 0) await pause(pauseMs)
  }
  return {
    tick,
    get count() { return state.count },
  }
}
