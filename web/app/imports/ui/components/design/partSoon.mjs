// The engine's design part, fetched as soon as a slate with a design on it is open and the browser has nothing better to do, so nobody
// waits for it when they first say something. A design copied from the library does not bring it by itself. One that cannot be fetched
// is fetched again by whoever needs it (talk.mjs).
const whenIdle = (run) => (typeof globalThis.requestIdleCallback === 'function' ? globalThis.requestIdleCallback(run, { timeout: 4000 }) : setTimeout(run, 200))

/** nodes() → the open slate's, or nothing while it is on its way; onDesign(options); fetch() → a promise. → what stops the looking. */
export function partSoon({ nodes, onDesign, fetch, every = 1000, times = 30, idle = whenIdle }) {
  let timer = null, left = times, stopped = false
  const look = () => {
    if (stopped) return
    const all = nodes()
    if (all?.some(({ options }) => onDesign(options))) idle(() => { if (!stopped) Promise.resolve().then(fetch).catch(() => null) })
    else if (!all?.length && (left -= 1) > 0) timer = setTimeout(look, every)
  }
  timer = setTimeout(look, every)
  return () => { stopped = true; clearTimeout(timer) }
}
