// A part of the page in a chunk of its own (React.lazy) that is drawn at once when its chunk is already here.
// React.lazy suspends on a part's first draw even when its chunk was fetched long before: its fallback shows, then
// the part a moment later. Ask Slatebox beside a board is such a part, and after Join to edit it took the canvas's
// right side about 0.3 s after the + dock showed: the dock, fixed to the canvas's corner, moved out from under the
// pointer while open and shut (join-live-sync red on TEST, 2026-12-14..17).
//
// readyPart(load, lazy): load() fetches the chunk (answers its module); lazy is React.lazy. part.load() fetches it
// and keeps the component it holds; part.now() is that component (null until it is here); part.lazy is the lazy
// component, for a draw before then. The page chooses once per mount (now() ?? lazy), so a part never remounts.
export function readyPart(load, lazy) {
  let loaded = null
  let asked = null
  const fetch = () => {
    asked ??= Promise.resolve().then(load).then((mod) => {
      if (typeof mod?.default === 'function' || typeof mod?.default === 'object') loaded = mod.default
      return mod
    }, (error) => { asked = null; throw error })
    return asked
  }
  return { load: fetch, lazy: lazy(fetch), now: () => loaded }
}
