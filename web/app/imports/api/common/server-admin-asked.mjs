// A browser's question "does this account administer this server?" (admin.status). Pure: no Meteor.
//
// While a page loads, Meteor already says who is signed in, but the server learns it only when the
// sign-in it is sent has finished, and a question can reach it first. The server then answers as for
// nobody: not an administrator. That answer was kept for the account, and administrators met the 404
// page on admin addresses (2026-12-22, more than half of the openings in Chromium). So an answer
// counts only when the server names the account it is for. Anything else (an early answer, a failed
// call) is no answer: it is never kept, and the question is asked again a little later.

/** The waits before asking again, in milliseconds; the last one repeats. */
export const ASK_AGAIN_MS = Object.freeze([250, 1000, 3000, 10_000, 30_000])

/** What the server said about userId: true, false, or null when it did not answer for that account. */
export function adminAnswerFor(answer, userId) {
  if (!userId || answer?.userId !== userId || typeof answer.admin !== 'boolean') return null
  return answer.admin
}

/**
 * ask() → the server's answer { admin, userId }. One question at a time per account, shared by every
 * component that wants it; only a real answer is kept.
 * → { read(userId) → Promise<true|false|null>, follow(userId, tell) → stop, settle(userId, still) → Promise<true|false> }
 *   follow tells the first real answer, however often it has to ask; stop ends the asking.
 *   settle is follow as a promise: the first real answer, or false once still() says the account is no longer signed in.
 */
export function createAdminAsker({ ask, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const answers = new Map()

  function read(userId) {
    if (!answers.has(userId)) {
      const asked = Promise.resolve().then(ask).then((answer) => adminAnswerFor(answer, userId), () => null).then((admin) => {
        if (admin === null) answers.delete(userId)
        return admin
      })
      answers.set(userId, asked)
    }
    return answers.get(userId)
  }

  function follow(userId, tell) {
    let live = true
    let timer = null
    const go = async (turn) => {
      const admin = await read(userId)
      if (!live) return
      if (admin === null) timer = setTimer(() => go(turn + 1), ASK_AGAIN_MS[Math.min(turn, ASK_AGAIN_MS.length - 1)])
      else tell(admin)
    }
    go(0)
    return () => { live = false; clearTimer(timer) }
  }

  async function settle(userId, still) {
    for (let turn = 0; still(); turn += 1) {
      const admin = await read(userId)
      if (admin !== null) return still() && admin
      await new Promise((go) => { setTimer(go, ASK_AGAIN_MS[Math.min(turn, ASK_AGAIN_MS.length - 1)]) })
    }
    return false
  }

  return { read, follow, settle }
}
