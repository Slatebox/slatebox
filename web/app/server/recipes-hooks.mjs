// What the MIT app tells recipes (enterprise/server/recipes, where enterprise code runs), the same
// way it tells integrations (library/integration-hooks.mjs): a person lost access to a project
// (removed from its team, its drive unshared from them, their account deleted), so the recipes that
// run for them there stop and its managers are told. And a slate was saved (the save core's onWrite,
// server/slate-save.js), so a recipe that keeps that slate in step with a file (a sync map) exports
// it after its quiet time. Where no enterprise code runs, nothing listens.
// And whether a slate opens for anyone with its link (Living architecture of a public repository:
// enterprise/server/recipes/public-view.mjs): the project-access rule asks when nobody shared the project.
// And which slates recipes keep, for the tags of a list of slates (server/slate-kinds).
import { notKnown } from './common/known-answer.mjs'

let hooks = { ownerLostAccess: async () => null, slateSaved: async () => 0, publicView: async () => null, keptSlates: async () => [] }
// Synced work cards (enterprise/server/synced-cards) hear of every save too: a card moved on a board
// whose cards are bound to issues outside Slatebox is sent there a few seconds later.
let syncedCardsSaved = async () => false

export function setRecipeHooks(next) {
  hooks = { ...hooks, ...next }
}

export function setSyncedCardsHook(fn) {
  syncedCardsSaved = typeof fn === 'function' ? fn : async () => false
}

/** A person lost access: to one project (projectId), or to whatever they can no longer edit (null). */
export const recipeHooks = Object.freeze({
  ownerLostAccess: (userId, projectId = null) => hooks.ownerLostAccess(userId, projectId).catch?.((error) => console.warn('[recipes] ownerLostAccess failed', error?.message)),
  /**
   * Whether this slate (in this drive) opens read-only for anyone with its link: { repo, ownerId, indexable, … }
   * or null. A failure is a no; to what is open already and asks again it is a failure (common/known-answer.mjs).
   */
  publicView: async (board, drive = null) => {
    try {
      return (await hooks.publicView(board, drive)) || null
    } catch (error) {
      console.warn('[recipes] publicView failed', error?.message)
      return notKnown(error, null)
    }
  },
  /** What recipes keep in these projects, or for this person: [{ slateId, recipeId, label }]. A failure names none. */
  keptSlates: async (asked) => {
    try {
      return (await hooks.keptSlates(asked)) || []
    } catch (error) {
      console.warn('[recipes] keptSlates failed', error?.message)
      return []
    }
  },
  /** A slate was saved: { shareId, actor }. Never awaited by a save, never fails one. */
  slateSaved: (save) => {
    try {
      Promise.resolve(syncedCardsSaved(save)).catch((error) => console.warn('[synced-cards] slateSaved failed', error?.message))
    } catch (error) {
      console.warn('[synced-cards] slateSaved failed', error?.message)
    }
    try {
      return Promise.resolve(hooks.slateSaved(save)).catch((error) => console.warn('[recipes] slateSaved failed', error?.message))
    } catch (error) {
      console.warn('[recipes] slateSaved failed', error?.message)
      return Promise.resolve(0)
    }
  },
})
