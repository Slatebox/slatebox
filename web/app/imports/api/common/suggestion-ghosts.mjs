// The ghosts of an agent's waiting suggestion leave the canvas in the same task that draws the run that keeps them, right
// before it, on every open page (AgentPresenceListener shows them, SlateOperationListener draws the run). Still there, in the
// same places as the kept notes, they were read as notes those hold: the kept notes were put among them, the page had another
// order than the server stored, and the lines of an infographic's steps lay under their card.
const shown = new WeakMap() // engine -> land(ids)

/** The ghosts on `engine` are up: `land(ids)` takes down those of these notes and lines. → what forgets it */
export function showingGhosts(engine, land) {
  shown.set(engine, land)
  return () => { if (shown.get(engine) === land) shown.delete(engine) }
}

/** Take down the ghosts of what `plan` adds: its new notes and lines. */
export function takeDownGhostsOf(engine, plan) {
  const ids = (plan?.operations ?? []).filter(op => op?.kind === 'add_nodes' || op?.kind === 'connect_nodes').flatMap(op => op.ids ?? [])
  if (engine && ids.length) shown.get(engine)?.(ids)
}

const madeBy = item => (item?.kind === 'add' ? item.nodeId : item?.kind === 'link' ? item.association?.id : null)
/** The ids of the new notes and lines that wait in `actions`. */
export const waitingIds = actions => new Set(actions.flatMap(action => action.items ?? []).filter(item => item.state === 'pending').map(madeBy).filter(Boolean))
/** `actions` without the waiting items whose note or line is on the slate already (`landed`: ids). */
export const withoutLanded = (actions, landed) => (landed.size
  ? actions.map(action => ({ ...action, items: (action.items ?? []).filter(item => item.state !== 'pending' || !landed.has(madeBy(item))) }))
  : actions)
