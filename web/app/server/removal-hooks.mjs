// What the MIT app tells enterprise code (enterprise/, where it runs) when slates or an account are
// deleted, so what it keeps about them goes too (Slatebox Live: a call's transcript, ledger and
// receipts; and the app's own feedback/meteor.js: the feedback an account sent). The same shape as recipes-hooks.mjs. Called from the paths that delete:
//   slatesRemoved(ids)      agents/suggestions-removal.js removeSuggestionsOfSlates, which every
//                           slate-deleting path calls (deleteOwnedSlate, users.delete, a member
//                           removed, a team deleted) while the slates still exist
//   accountRemoved(userId, how)  methods/account-rows.js removeAccountRows (a member removed, a team
//                           deleted) and users.delete. how: { chatStays: true } when the chat lines they wrote on
//                           others' slates stay (a member removed), {} otherwise
//   teamRemoved(orgId)      methods/organizations.js, once a team is deleted (its owner's account with
//                           it, or the team only)
// Where no enterprise code runs, nothing listens. A listener that fails is logged and never stops
// the deletion.
const listeners = { slatesRemoved: [], accountRemoved: [], teamRemoved: [] }

/** Enterprise code adds its listeners: { slatesRemoved?(ids), accountRemoved?(userId), teamRemoved?(orgId) }. */
export function addRemovalHooks(hooks = {}) {
  for (const name of Object.keys(listeners)) if (typeof hooks[name] === 'function') listeners[name].push(hooks[name])
}

async function tell(name, arg, how) {
  for (const fn of listeners[name]) {
    try {
      await fn(arg, how)
    } catch (error) {
      console.warn(`[removal] ${name} failed`, error?.message) // eslint-disable-line no-console
    }
  }
}

export const removalHooks = Object.freeze({
  slatesRemoved: (ids) => (Array.isArray(ids) && ids.length ? tell('slatesRemoved', ids) : Promise.resolve()),
  accountRemoved: (userId, how = {}) => (typeof userId === 'string' && userId ? tell('accountRemoved', userId, { chatStays: how?.chatStays === true }) : Promise.resolve()),
  teamRemoved: (orgId) => (typeof orgId === 'string' && orgId ? tell('teamRemoved', orgId) : Promise.resolve()),
})
