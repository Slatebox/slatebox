// A page leaves its slate once. It has several ways out (the server's word on the seat, a workshop that is gone, a refused save),
// and stays on screen a moment after the first of them, until the next page is ready: a second would add a step to Back and
// open the message again. Tested in scripts/no-access-words.test.mjs.

/** → leaves(id): true the first time this page leaves this slate, false after that. */
export function leavesOnce() {
  let left = null
  return (id) => {
    if (left === id) return false
    left = id
    return true
  }
}
