// One lost request must not take a page down (first-five-minutes review, 2026-12-21): a part of the app is fetched with a
// single POST, and one that failed left /new on the page the server sent, with nothing behind its Make it. A request the
// network lost, or the server could not answer just then, is asked again before anyone hears of it. Pure: no Meteor.

export const RETRY_AFTER_MS = Object.freeze([300, 1000, 3000])

/** Whether asking again can help: no answer at all, or a server that is busy or restarting. Never offline (the page says so). */
export function worthAsking(error, { online = globalThis.navigator?.onLine } = {}) {
  if (online === false) return false
  const status = Number(error?.status)
  return !(status > 0) || status >= 500 || status === 408 || status === 429
}

/** `ask()` with its retries: the first answer, or the last error. */
export async function askAgain(ask, { after = RETRY_AFTER_MS, wait = ms => new Promise(done => { setTimeout(done, ms) }), worth = worthAsking } = {}) {
  for (let tried = 0; ; tried++) {
    try {
      return await ask()
    } catch (error) {
      if (tried >= after.length || !worth(error)) throw error
      await wait(after[tried])
    }
  }
}
