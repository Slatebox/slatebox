/**
 * Many calls in one go, one run a moment later, which is told whether any of them asked for `more`.
 * A design kept in five sizes comes as a hundred changes: drawn again after each, React stopped the page's update at the fiftieth.
 */
export function gathered(run, { wait = 30, later = setTimeout } = {}) {
  let due = false, more = false
  return (asks = false) => {
    more = more || asks
    if (due) return
    due = true
    later(() => { const all = more; due = false; more = false; run(all) }, wait)
  }
}
