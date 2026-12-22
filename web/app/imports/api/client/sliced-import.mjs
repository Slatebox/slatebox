// A chunk's modules evaluated in slices (public pages TBT, 2026-12-12). An import() fetches a chunk, then evaluates its
// every module in the task the answer arrives in: on /courses, /library and a course page that was the page's own
// chunk (about 0.2 s of a phone's main thread) and, once the page had drawn, the enterprise chunk (0.45-0.55 s), each
// one long task. Now the chunk is fetched and installed without running (Meteor's module.prefetch), and its modules
// are evaluated a few at a time, in the order the import would have run them (deps first, in the order each module
// names them), giving the thread back between slices (boot-slices.mjs runInSlices). The import itself runs last: by
// then little is left to evaluate but the chunk's entry.
//
// What Meteor fetched, and what each of those modules imports, is what Meteor hands its fetch hook
// (meteorInstall.fetch: { [id]: { module, deps } }, sliced-import-meteor.js listens). A module is warmed only once all
// it imports has run (warmOrder), so a cycle or a stylesheet is left to the import itself and keeps its order.
//
// MIT, no Meteor, no React (scripts/boot-slices.test.mjs).

const STYLESHEET = /\.(css|less|scss|styl)$/i

/** A stylesheet module: it adds its rules to the page when it runs, so it runs where the import runs it. */
export const isStylesheet = (id) => STYLESHEET.test(id)

/**
 * The order to warm the modules one fetch brought. The walk is the import's own: from `root` (the chunk's entry), each
 * module's imports first, in the order it names them, then the module. Modules that import each other in a cycle form
 * a group, warmed by the module the import enters it by (warmed by another member, the cycle would run in another
 * order); a lone module is a group of one. A group is warmed only once everything its members import from outside it
 * has run, so each step runs just that group, its imports whole; a stylesheet is never warmed (it adds its rules when
 * it runs), and so neither is anything that reaches one. Whatever is not warmed, the root's own group included, the
 * import itself runs. Only modules in `fetched` count (anything else is installed with the app already). Where the
 * chunk has no cycles and no stylesheets, the import's order is kept exactly.
 * @param {Record<string, { deps?: string[] }>} fetched what Meteor fetched, by absolute id
 * @param {string} root the chunk's entry, an absolute id
 * @param {(id: string, spec: string, entry: object) => string | null} resolve a module's import spec → an absolute id, or null
 * @returns {string[]} the module each step requires
 */
export function warmOrder(fetched, root, resolve) {
  const has = (id) => Object.prototype.hasOwnProperty.call(fetched || {}, id)
  if (!has(root)) return []
  const depsOf = new Map()
  const deps = (id) => {
    if (!depsOf.has(id)) {
      const list = []
      for (const spec of fetched[id]?.deps || []) {
        let to = null
        try { to = resolve(id, spec, fetched[id]) } catch { to = null }
        if (to && to !== id && has(to) && !list.includes(to)) list.push(to)
      }
      depsOf.set(id, list)
    }
    return depsOf.get(id)
  }
  // Tarjan's walk without recursion (a chunk can be hundreds of modules deep): each group as soon as all it imports is
  // done, which is when the import finishes it; the group's first module walked is the one the import enters it by.
  const groups = []
  const index = new Map()
  const low = new Map()
  const onStack = new Set()
  const stack = []
  const frames = []
  const enter = (id) => {
    index.set(id, index.size)
    low.set(id, index.get(id))
    stack.push(id)
    onStack.add(id)
    frames.push({ id, at: 0 })
  }
  enter(root)
  while (frames.length) {
    const frame = frames[frames.length - 1]
    const list = deps(frame.id)
    if (frame.at < list.length) {
      const to = list[frame.at]
      frame.at += 1
      if (!index.has(to)) enter(to)
      else if (onStack.has(to)) low.set(frame.id, Math.min(low.get(frame.id), index.get(to)))
      continue
    }
    frames.pop()
    if (frames.length) {
      const parent = frames[frames.length - 1].id
      low.set(parent, Math.min(low.get(parent), low.get(frame.id)))
    }
    if (low.get(frame.id) === index.get(frame.id)) {
      const members = []
      let member
      do {
        member = stack.pop()
        onStack.delete(member)
        members.push(member)
      } while (member !== frame.id)
      groups.push({ entry: frame.id, members })
    }
  }
  const ran = new Set()
  const order = []
  for (const { entry, members } of groups) {
    if (members.includes(root) || members.some(isStylesheet)) continue
    const inside = new Set(members)
    if (!members.every((id) => deps(id).every((dep) => inside.has(dep) || ran.has(dep)))) continue
    for (const id of members) ran.add(id)
    order.push(entry)
  }
  return order
}

/**
 * Whose slices go first when two chunks run at once: `first(run)` runs a page's slices; `behind(pause)` is the pause of a
 * chunk no page waits for, which gives the thread back, then stays aside until no page's slices are running and `settled`
 * says that page has had its turn to draw.
 */
export function chunkTurns() {
  let running = 0
  let waiting = []
  const done = () => {
    running -= 1
    if (running) return
    const wake = waiting
    waiting = []
    for (const go of wake) go()
  }
  return {
    first(run) {
      running += 1
      const ended = Promise.resolve().then(run)
      ended.then(done, done)
      return ended
    },
    behind: (pause, settled = pause) => async () => {
      await pause()
      while (running) {
        await new Promise((resolve) => { waiting.push(resolve) })
        await settled()
      }
    },
  }
}

/**
 * import() in slices: `prefetch()` fetches and installs the chunk (answers the entry's absolute id) while `watch`
 * collects what was fetched; then the chunk's modules are warmed with `require` in slices, and `load()` (the plain
 * import(), which now finds everything evaluated but the entry) runs last. Where there is nothing to watch with, no
 * way to pause, or the prefetch fails, it is the plain import.
 *
 * `known`: what earlier fetches brought (a chunk fetched at start, before anyone asked for it: client/canvas-prefetch.js,
 * canvas-warm.js). Such a chunk is installed already, so its prefetch here fetches nothing and tells the watcher nothing;
 * its modules are read from `known` instead, and still run in slices (canvas cold load, 2026-12-13: the canvas chunk,
 * fetched at start on /canvas/<id>, ran in one 0.65 s task at 4x when the page asked for it).
 * @param {{ load: () => Promise<any>, prefetch?: () => Promise<string>, watch?: (fn: (ids: object) => void) => (() => void) | null,
 *   require?: (id: string) => any, resolve?: (id: string, spec: string, entry: object) => string | null, slices: (steps: Function[], last: () => any, ids: string[]) => Promise<any>,
 *   known?: () => Record<string, { deps?: string[] }> | null }} options
 * @returns {Promise<any>} what the import answers
 */
export function importInSlices({ load, prefetch, watch, require, resolve, slices, known = null }) {
  if (typeof prefetch !== 'function' || typeof watch !== 'function' || typeof require !== 'function' || typeof slices !== 'function') return load()
  const fetched = {}
  const stop = watch((ids) => { Object.assign(fetched, ids) })
  if (typeof stop !== 'function') return load()
  let root
  try {
    root = prefetch()
  } catch {
    stop()
    return load()
  }
  return Promise.resolve(root).then((rootId) => {
    stop()
    // fetched before (and installed since): what that fetch brought, under anything this one brought
    if (typeof known === 'function') {
      let before = null
      try { before = known() } catch { before = null }
      for (const id of Object.keys(before || {})) if (!Object.prototype.hasOwnProperty.call(fetched, id)) fetched[id] = before[id]
    }
    const order = warmOrder(fetched, rootId, resolve || (() => null))
    if (!order.length) return load()
    return slices(order.map((id) => () => require(id)), load, order)
  }, () => {
    stop()
    return load()
  })
}
