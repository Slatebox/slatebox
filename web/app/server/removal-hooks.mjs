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
// the deletion; it is written down (account-data/leftovers.mjs, through setLeftovers), and the roster's daily job tells
// them all again. So is an account's part a path left on its own (accountLeft: its uploads, upload-removal.js).
const listeners = { slatesRemoved: [], accountRemoved: [], teamRemoved: [] }

// note({ kind: 'account', userId, part, whole } | { kind: 'slates', ids } | { kind: 'team', orgId, whole }): what is left
const left = { note: null }
/** account-data/meteor.js says where what is left is written down. */
export function setLeftovers(note) {
  left.note = typeof note === 'function' ? note : null
}
async function noteLeft(what) {
  try {
    await left.note?.(what)
  } catch (error) {
    console.warn('[removal] what is left could not be written down', error?.message) // eslint-disable-line no-console
  }
}
/** A part of an account a path could not finish, for the daily job (the parts' names: account-data/meteor.js). */
export const accountLeft = (userId, part) => (typeof userId === 'string' && userId ? noteLeft({ kind: 'account', userId, part, whole: false }) : Promise.resolve())
/** That part is done now (written down before, it is taken off). */
export const accountPartDone = (userId, part) => (typeof userId === 'string' && userId ? noteLeft({ kind: 'account', userId, part, whole: true }) : Promise.resolve())
/** The part a hook's listeners make of an account, by how it ended. */
export const hookPart = (how) => (how?.chatStays === true ? 'hooksChatStays' : 'hooks')

/** Enterprise code adds its listeners: { slatesRemoved?(ids), accountRemoved?(userId), teamRemoved?(orgId) }. */
export function addRemovalHooks(hooks = {}) {
  for (const name of Object.keys(listeners)) if (typeof hooks[name] === 'function') listeners[name].push(hooks[name])
}

// → true when every listener finished
async function tell(name, arg, how) {
  let whole = true
  for (const fn of listeners[name]) {
    try {
      await fn(arg, how)
    } catch (error) {
      whole = false
      console.warn(`[removal] ${name} failed`, error?.message) // eslint-disable-line no-console
    }
  }
  return whole
}

export const removalHooks = Object.freeze({
  // each → true when every listener finished; one that did not is written down for the daily job
  async slatesRemoved(ids) {
    if (!Array.isArray(ids) || !ids.length) return true
    const whole = await tell('slatesRemoved', ids)
    if (!whole) await noteLeft({ kind: 'slates', ids })
    return whole
  },
  async accountRemoved(userId, how = {}) {
    if (typeof userId !== 'string' || !userId) return true
    const chatStays = how?.chatStays === true
    const whole = await tell('accountRemoved', userId, { chatStays })
    await noteLeft({ kind: 'account', userId, part: hookPart({ chatStays }), whole })
    return whole
  },
  /** Written down before the team's row goes: a server that stops before teamRemoved was told still tells it later. */
  teamGoing(orgId) {
    return typeof orgId === 'string' && orgId ? noteLeft({ kind: 'team', orgId, whole: false }) : Promise.resolve()
  },
  async teamRemoved(orgId) {
    if (typeof orgId !== 'string' || !orgId) return true
    const whole = await tell('teamRemoved', orgId)
    await noteLeft({ kind: 'team', orgId, whole })
    return whole
  },
})
