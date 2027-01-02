// The video being made, one at a time, for the whole page: the dialog that asked for it can be closed, the slate edited or left for
// another one, and it goes on. Where it is stands in one small store (what the chip at the edge of the page shows).
import { makeFilm, soundOf, Stopped } from './make.mjs'

const IDLE = Object.freeze({ state: 'idle' })
let now = IDLE, control = null, asked = false
const listeners = new Set()
const set = (next) => { now = next; for (const listener of listeners) listener() }
export const jobNow = () => now
export const onJob = (listener) => { listeners.add(listener); return () => listeners.delete(listener) }
export const isMaking = () => now.state === 'making'
export const FAILED = 'The video could not be made. Close other tabs that are working hard, and try again.'

/** Another one was asked for while this one is made: its card says when that can start. */
export function askedAgain() { if (isMaking() && !now.asked) { asked = true; set({ ...now, asked }) } }

/** (leaving the page ends it: the browser asks first) */
const stay = (event) => { event.preventDefault() }

/**
 * film: an open one (make.mjs openFilm); it is closed here, whatever happens. sound: whether it has any; can: whatItMakes's
 * onStart, onDone(job), onFail(error): told as it begins, and as it ends (a person's stop is an error too, Stopped)
 * → true once the file is there; now.url is it, until the next one or drop()
 */
export async function make({ film, sound, can, fileName, onStart = () => {}, onDone = () => {}, onFail = () => {} }) {
  if (isMaking()) { film.close(); return false }
  drop()
  const here = control = new AbortController(), began = performance.now(), base = { state: 'making', name: fileName, shape: film.shape }
  asked = false
  set({ ...base, share: 0, left: null })
  window.addEventListener('beforeunload', stay)
  onStart()
  let told = 0
  const tell = (share) => {
    const at = performance.now(), gone = (at - began) / 1000
    if (share < 1 && at - told < 250) return
    told = at; set({ ...base, asked, share, left: gone > 3 && share > 0.05 ? (gone / share) * (1 - share) : null })
  }
  try {
    const heard = sound ? await soundOf({ ...film.plan, seconds: film.seconds }, { stopped: () => here.signal.aborted }) : null
    if (here.signal.aborted) throw new Stopped()
    const blob = await makeFilm(film, { sound: heard, can, tell, signal: here.signal })
    set({ ...base, state: 'done', url: URL.createObjectURL(blob), bytes: blob.size, seconds: film.seconds })
    onDone(now)
    return true
  } catch (error) {
    if (error instanceof Stopped) set(IDLE)
    else { console.error('The video could not be made:', error); set({ ...base, state: 'failed', error: FAILED }) }
    onFail(error)
    return false
  } finally { window.removeEventListener('beforeunload', stay); film.close(); if (control === here) control = null }
}
export const stop = () => control?.abort()
/** The chip is closed: the file it held is let go. */
export function drop() { if (isMaking()) return; if (now.url) URL.revokeObjectURL(now.url); if (now !== IDLE) set(IDLE) }
