// A Keep that reloads the page while voice is on (a drawing saved with the slate, a workshop's
// notes): the reload waits until the agent has said what was kept, and the session is handed a
// ticket to carry on after it (useVoiceSession: pause, then sessionStorage for this tab, about a
// minute). After the reload the mic carries on the same conversation: the agent does not greet
// again. With no voice on, the page reloads at once, as it always did.
//
// Any other live audio session on the page (one per registration, such as a listening session)
// hands itself over the same way: the reload waits for every one of them, each at most as long as
// its own pauseForReload takes.
const live = new Set()

/** A live session registers itself: { pauseForReload() → Promise }. → unregister */
export function registerVoice(session) {
  live.add(session)
  return () => { live.delete(session) }
}

/** Whether a session is live on this page. */
export const voiceOn = () => live.size > 0

/** Every live session finishes and hands itself over, each for at most as long as it takes. */
export const pauseVoices = () => Promise.allSettled([...live].map((session) => Promise.resolve().then(() => session.pauseForReload())))

/** Reload the page, letting each live session finish and hand itself over first. */
export function reloadPage() {
  const sessions = [...live]
  if (!sessions.length) {
    window.location.reload()
    return
  }
  Promise.allSettled(sessions.map((session) => Promise.resolve().then(() => session.pauseForReload()))).finally(() => window.location.reload())
}
