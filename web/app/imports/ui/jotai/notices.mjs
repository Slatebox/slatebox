// The one notice at the top of the page (client/main.jsx draws it), and those that wait behind it. MIT, no imports:
// scripts/notices.test.mjs runs it. A notice can hold the only copy of something its person wrote, as a download or a button that
// puts it back: it says so (`holds: true`), and then nothing takes its place until they have used it or closed it.
//   about  what it is about: a newer notice about the same takes its place, words or not ("You can edit this slate again").
//          Without one, notices that hold words are each their own, and others are the same when they say the same.
//   settles  the older notice about this is no longer so, while what this one holds is not about it itself
//   of     the account whose words it holds: they are not shown to another one who is signed in here, or signs in next
//   takesBack  the notice about this is no longer so and goes, also where it holds words: they are on the slate again
//   waits  it speaks of something still going on: whoever said it takes it away, or its own button. It holds no words
//   left   that person signed out here themselves: it is not shown to anyone
const WAITING = 3
const about = (one) => one.about ?? (one.holds ? one : one.text)

/**
 * What is shown after `next` was set, and what waits: { shown, line, by }. next: a notice; { visible: false }, which takes down what
 * was said last, never words; the same with `closed`, the notice whose own buttons closed it; or { by }, the account that signed in
 * ('nobody' once its person signed out: notices-of.mjs).
 */
export function nextNotice(state, next) {
  const by = 'by' in next ? next.by : state.by
  return next === state.shown || (next.holds && notFor(next, by)) ? state : { ...step(state, next), by }
}
/**
 * Whether the notice closes now: by its own buttons (no `reason`) always. One that stays goes by nothing else, but for one that `leaves` after
 * a while, and that time counts only while the window is in front: nobody has read it before (it is counted again once they are back).
 */
export const closesFor = (one, reason, inFront) => !(one.stay || one.waits) || !reason || Boolean(one.leaves && reason === 'timeout' && inFront)
const notFor = (one, by) => Boolean(one.holds && one.of && (one.left || (by && one.of !== by)))

function step({ shown, line }, next) {
  // (`turn`: a notice that waited is drawn anew, so its time starts when it is seen)
  const off = (from) => (from.length ? { shown: { ...from[0], turn: (shown.turn ?? 0) + 1 }, line: from.slice(1) } : { shown: { visible: false }, line: from })
  if ('by' in next) {
    const left = line.filter((one) => !notFor(one, next.by))
    return shown.visible && notFor(shown, next.by) ? off(left) : { shown, line: left }
  }
  if (next.takesBack) {
    const rest = line.filter((one) => one.about !== next.takesBack)
    return shown.visible && shown.about === next.takesBack ? off(rest) : { shown, line: rest }
  }
  // (closed just as another took its place, which its person has not seen yet)
  if (next.closed && next.closed !== shown) return { shown, line: line.filter((one) => one !== next.closed) }
  if (!next.visible) {
    if (!shown.holds || next.closed) return line.length ? off(line) : { shown: next, line }
    const last = line.map((one) => Boolean(one.holds)).lastIndexOf(false)
    return { shown, line: line.filter((one, i) => i !== last) }
  }
  const same = (one) => Boolean(one.visible) && about(one) === (next.settles ?? about(next))
  const others = line.filter((one) => !same(one))
  if (!shown.holds || !shown.visible || same(shown)) {
    // (what has waited for its turn, or stays or waits and is overtaken by words, comes back after it)
    const back = shown.visible && !same(shown) && (shown.turn || (next.holds && (shown.stay || shown.waits)))
    return { shown: next, line: back ? [shown, ...others] : others }
  }
  const at = line.findIndex(same)
  const all = at < 0 ? [...line, next] : line.map((one, i) => (i === at ? next : one)).filter((one) => one === next || !same(one))
  const plain = all.filter((one) => !one.holds)
  const gone = plain.length > WAITING ? plain.find((one) => !one.stay) ?? plain[0] : null
  return { shown, line: all.filter((one) => one !== gone) }
}
