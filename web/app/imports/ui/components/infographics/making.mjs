// Asks the server which step the infographic being made is at ('read', 'facts', 'plan' or 'draw'), every two seconds, until
// it is told to stop. null from the server: nothing new to say, the last step stays. → the way to stop.
export const MAKING_EVERY_MS = 2000

export function askMaking({ call, onStep, wait = setTimeout, clear = clearTimeout }) {
  let gone = false, timer
  const look = async () => {
    try {
      const said = await call()
      if (gone) return
      if (said?.step) onStep(said.step)
    } catch (error) {
      // a server without it: the words go by time alone
      if (error?.error === 404) return
    }
    if (!gone) timer = wait(look, MAKING_EVERY_MS)
  }
  timer = wait(look, MAKING_EVERY_MS)
  return () => { gone = true; clear(timer) }
}
