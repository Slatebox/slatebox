// The lasting name of a presentation's step (`sid`). It is on the step in every list the presentation is kept in (the steps
// it plays, a style's deck, the direction the next style is made from) and on its speaker notes, and every change names the
// step by it, never by its number: two steps may show the same notes and say the same words, and another window, or an
// agent, may have moved, added or taken off steps meanwhile. Pure.
const NAME = /^[\w.~-]{1,64}$/

/** A step's name, or '' where it has none (a list made from the slate just now, a page opened before steps had names). */
export const stepId = (step) => (typeof step?.sid === 'string' && NAME.test(step.sid) ? step.sid : '')
export const idField = (step) => { const sid = stepId(step); return sid ? { sid } : {} }
/** A name for a new step: long enough that two windows never choose the same one. */
export const newStepId = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (byte) => (byte % 36).toString(36)).join('')
/** Whether every one of these steps has its name. */
export const haveIds = (steps) => Array.isArray(steps) && steps.length > 0 && steps.every(stepId)
/** Where the step with this name is, or -1. */
export const placeOfId = (steps, sid) => (sid ? steps.findIndex((step) => stepId(step) === sid) : -1)
/** Whether these steps say which they are: a list that knows names has them on all of its steps, but for those made since. */
export const named = (steps) => Array.isArray(steps) && steps.some(stepId)
/** Which of `before` each of `after` is, by their names, or -1 (one made since, or a copy with the name of another); null where one of the two lists knows none. */
export function placesById(before, after) {
  if (!haveIds(before) || !named(after)) return null
  const places = after.map((step) => placeOfId(before, stepId(step)))
  return places.map((at, k) => (places.indexOf(at) === k ? at : -1))
}

// What a style puts around a presentation: its title and ending, and the closer look at a step.
const FRAME = { title: '_title', cover: '_title', finale: '_finale' }
/** Whether a step was made by a style: named after what it is. */
export const styleMade = (step) => /^_|\.deep~*$/.test(stepId(step))
/** Whether a step was saved under a name of its own: not one a style gives, nor one it only has from its place when it is read (withIds). */
export const ownName = (step) => Boolean(stepId(step)) && !styleMade(step) && !/^[sd]\d{1,3}~*$/.test(stepId(step))
/**
 * Steps with a name each: those that have one keep it (of two with the same one, the first). A style's own title, opening, ending and
 * closer looks are named after what they are, so the next style's are the same ones. fresh: new names for the others; without
 * it they are named by their place, the same for everybody who reads the same steps, until they are saved. all: false names
 * only what is a style's own.
 */
export function withIds(steps, { fresh = false, own = 's', all: every = true } = {}) {
  const taken = new Set(steps.map(stepId)), used = new Set()
  // (the wide shot a style opens on, where the presentation has none of its own)
  const opens = steps.findIndex((step) => !FRAME[step?.layout])
  let before = ''
  const all = steps.map((step, at) => {
    let sid = stepId(step)
    if (!sid || used.has(sid)) {
      sid = FRAME[step?.layout] ?? (at === opens && step?.layout === 'overview' ? '_opening' : step?.deep && before ? `${before.slice(0, 50)}.deep` : '')
      if (!sid && !every) { before = ''; return step }
      sid ||= fresh ? newStepId() : `${own}${at}`
      while (used.has(sid) || taken.has(sid)) sid = `${sid.slice(0, 60)}~`
    }
    used.add(sid)
    if (!step?.deep) before = sid
    return stepId(step) === sid ? step : { ...step, sid }
  })
  return all.every((step, at) => step === steps[at]) ? steps : all
}
