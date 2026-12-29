// What the request that is running is about: a slate, a project, or nothing yet. One place says "this belongs to that
// slate, so to that team", and whoever goes by the team asks it, however deep inside: who pays (metering/paying-team.mjs)
// and which team's rules hold (agent-policy). `user.orgId` answers neither: it is only the team looked at last.
//
// Where a request starts says so (workOn, onSlates; every registry action by its shareId, slateId or projectId).
// scripts/slate-team-callers.test.mjs lists every place that reaches the agent, so that none forgets. Pure.
import { AsyncLocalStorage } from 'node:async_hooks'

const storage = new AsyncLocalStorage()
const id = (value) => (typeof value === 'string' && value ? value : null)

/** What a request is about, from anything that names it: { shareId } | { slateId } | { projectId } | { orgId }, or null. */
export function aboutOf(given) {
  if (!given || typeof given !== 'object') return null
  for (const [key, value] of [['shareId', given.shareId ?? given.slateShareId], ['slateId', given.slateId], ['projectId', given.projectId], ['orgId', given.orgId]]) {
    if (id(value)) return Object.freeze({ [key]: value })
  }
  return null
}

/** Runs fn as work on this slate (or in this project, or for this team). Naming nothing keeps what was named around it. */
export function workOn(given, fn) {
  const about = aboutOf(given)
  return about ? storage.run(about, fn) : fn()
}
/** Runs fn as work on no slate, whatever was named around it. */
export const workOnNothing = (fn) => storage.run(null, fn)
/** What the running request is about, or null. */
export const workingOn = () => storage.getStore() ?? null

/** Methods whose first argument is a slate's shareId, each run as work on that slate. */
export const onSlates = (methods) => Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, function onSlate(...args) {
  return workOn({ shareId: args[0] }, () => method.apply(this, args))
}]))
