// One call for a bar or a hook outside Learn to celebrate a contribution (a dot, an idea, a card dropped on a board,
// a phone's answer): what it plays is data (api/common/delight.mjs DELIGHT_EVENTS), played by the kit on the slate
// drawn on this page. Nothing here is imported with the page: the kit, and the rulebook with it, load the first
// time something celebrates.
const engineOf = (slate) => slate?.v2 ?? slate ?? null

/** The slate drawn on this page, then every other engine on it (a presentation plays a copy of the slate). */
function pageEngines() {
  if (typeof window === 'undefined') return []
  const list = []
  for (const slate of [window.slate, ...(Array.isArray(window.__slateboxInstances) ? window.__slateboxInstances : [])]) {
    const engine = engineOf(slate)
    if (engine && !list.includes(engine)) list.push(engine)
  }
  return list
}

/** Plays `kind`'s `event` (a note's effect, a column's, a sound, a burst). `at`: { nodeId, laneNodeId, origin, reason, engine }. */
export function cheer(kind, event, at = {}) {
  return import('./index').then(({ playKind }) => playKind(kind, event, { engine: pageEngines()[0] ?? null, ...at })).catch(() => false)
}

/**
 * The same, on the note `nodeId` wherever this page draws it (the slate and a presentation's copy of it): its sound and
 * burst once, its effect on each copy that holds the note.
 */
export function cheerEverywhere(kind, event, nodeId, at = {}) {
  if (!nodeId) return Promise.resolve(false)
  const engines = pageEngines().filter((engine) => typeof engine.getNode !== 'function' || engine.getNode(nodeId))
  if (!engines.length) return Promise.resolve(false)
  return import('./index').then(({ playKind }) => engines.map((engine, i) => playKind(kind, event, { ...at, engine, nodeId, quiet: i > 0 })).some(Boolean)).catch(() => false)
}
