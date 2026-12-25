// A list a page shows for as long as it is open. In a tracker, one the server ends once it was there is asked for again by
// itself, because ready() was read. One that fails or ends before it was ever ready runs nothing again: Meteor's client says
// nothing of it (its readyDeps change only for one that was ready). kept-feed-meteor.js is this on Meteor's own subscribe.

// asked again after these waits, the last one from then on; each up to half as long again, so that pages don't ask together
export const ASK_AGAIN_MS = [2000, 5000, 10000, 20000]

/**
 * subscribe(name, { onReady, onStop }) → { ready() }; Dependency: Tracker's; setTimer(fn, ms).
 * → keptFeed(name): call it in a tracker. Whether the list is there; the tracker runs again when that changes, and when it
 * is time to ask again.
 */
export function createKeptFeed({ subscribe, Dependency, setTimer, random = Math.random }) {
  const failed = new Map() // name → how many times in a row
  return function keptFeed(name) {
    const again = new Dependency()
    again.depend()
    let was = false
    return subscribe(name, {
      onReady() { was = true; failed.delete(name) },
      // (also when the page itself leaves it: then nobody depends on again any more)
      onStop() {
        if (was) return
        const times = failed.get(name) ?? 0
        failed.set(name, times + 1)
        setTimer(() => again.changed(), ASK_AGAIN_MS[Math.min(times, ASK_AGAIN_MS.length - 1)] * (1 + random() / 2))
      },
    }).ready()
  }
}
