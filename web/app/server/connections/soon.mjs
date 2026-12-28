// A door that ends a connection says so here, and what the app left is forgotten right away (meteor.js listens). It only
// saves the wait: a door that does not call it is found within a minute, by the row it changed (ended.mjs discover).
let listener = null

export function whenConnectionEnds(fn) {
  listener = fn
}

export function connectionEnded() {
  try {
    listener?.()
  } catch {
    // the minute's sweep finds it
  }
}
