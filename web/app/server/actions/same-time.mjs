// How long a refusal takes at least: finding nothing is quicker than finding something and asking who may open it.
export const SAME_ANSWER_MS = 150

/**
 * Ends once ms have passed since began (performance.now()), never before: a timer counts whole milliseconds and can end up to
 * two early, so the time left is asked again when it ends.
 */
export async function sameTime(began, ms = SAME_ANSWER_MS) {
  for (let left = ms - (performance.now() - began); left > 0; left = ms - (performance.now() - began))
    await new Promise((resolve) => { setTimeout(resolve, Math.ceil(left)) }) // eslint-disable-line no-await-in-loop
}
