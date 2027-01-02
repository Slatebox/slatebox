// What an infographic that is being made is at, for the page that waits for it (canvasConversation.making): read (what it is made
// from), facts, plan, draw. Told from inside the run to whoever started it; a run nobody listens to tells nobody.
import { AsyncLocalStorage } from 'node:async_hooks'

export const MAKING_STEPS = Object.freeze(['read', 'facts', 'plan', 'draw'])
const listening = new AsyncLocalStorage()
/** Runs work; tell(step) hears each step an infographic in it comes to. */
export const hearingSteps = (tell, work) => listening.run(tell, work)
export const atStep = (step) => { listening.getStore()?.(step) }
