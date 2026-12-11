// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Every server call Agent places makes from the browser, in one place. The registry actions
// places.list and places.run (enterprise/server/actions.mjs) are the same ones exec, MCP and /api/v1
// call, so a person and an agent see the same entries and get the same cards. Cards are approved and
// declined with the connectors' own actions (the same record, audit and approver rule as chat's cards).
//
// Integration seams:
//   - landResult(card, context): how a finished card lands on the slate. Today the card's own note is
//     the linked note (its link set when it was made). A richer landing (a note showing the result in
//     place) replaces this one function.
//   - addAsStep: one presentation step for a note on this slate (places.addStep).
import { Meteor } from 'meteor/meteor'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { slateNotReady } from './place-model.mjs'

const call = (name, args) => Meteor.callAsync(name, args).catch((error) => {
  enterpriseSlots.lockIfRefused(error)
  throw error
})

// A place's list, kept a short while per slate and place: the note's stylebar (Make a picture, the note menu)
// mounts again on every selection and every drag, and each mount asked the server again. Anything that changes
// what a place shows (hide, restore, a card run, coming back from another tab) drops every kept list at once.
const LIST_KEEP_MS = 30000
const kept = new Map() // `${shareId}|${place}` -> { at, answer }
export const forgetPlaceLists = () => kept.clear()
if (typeof window !== 'undefined') {
  window.addEventListener('sb-places-changed', forgetPlaceLists)
  window.addEventListener('focus', forgetPlaceLists)
}

export const placesApi = {
  /**
   * The entries for one place on this slate (places.list), and how many Connect rows the person hid there
   * ({ entries, hidden }). A server without places shows none.
   */
  async list({ shareId, place }) {
    const key = `${shareId || ''}|${place}`
    const fresh = kept.get(key)
    if (fresh && Date.now() - fresh.at < LIST_KEEP_MS) return fresh.answer
    const answer = await placesApi.listNow({ shareId, place })
    if (!answer.notReady && !answer.failed) kept.set(key, { at: Date.now(), answer })
    return answer
  },
  async listNow({ shareId, place }) {
    try {
      // discover: up to the place's count of "Connect X" rows for agents not connected yet.
      // a place not on a slate (Library > Recipes) is listed by its own method, with no shareId
      const answer = shareId ? await call('places.list', { shareId, place, discover: true }) : await call('places.listLibrary', { discover: true })
      const entries = Array.isArray(answer) ? answer : Array.isArray(answer?.entries) ? answer.entries : []
      return { entries, hidden: Number.isInteger(answer?.hidden) ? answer.hidden : 0 }
    } catch (error) {
      // a new slate before its first save: not ready yet (asked again), not "no entries"
      if (slateNotReady(error)) return { entries: [], hidden: 0, notReady: true }
      return { entries: [], hidden: 0, failed: true }
    }
  },
  /** Hide one Connect row from the person's menus (every device). */
  hide(entryId) {
    return call('places.hide', { entryId })
  },
  /** Show hidden Connect rows again: one entry, or one place's. */
  restore({ entryId, place } = {}) {
    return call('places.restore', { ...(entryId && { entryId }), ...(place && { place }) })
  },
  /** A Connect row's way back into this entry's card: { token, open }. */
  resumeStart({ shareId, entryId }) {
    return call('places.resumeStart', { shareId, entryId })
  },
  /** Integrations hands the way back once connected: { shareId, entryId, place }. */
  resumeTake(token) {
    return call('places.resumeTake', { token })
  },
  /**
   * Run one entry (places.run): a card waiting for Approve ({ cards }); nothing is sent before.
   * sees: what its agent may see, chosen on purpose by the person (inviting it, or a needs-see entry).
   */
  run({ entryId, shareId, selection, format, sees }) {
    return call('places.run', { entryId, shareId, ...(selection?.length && { selection }), ...(format && { format }), ...(sees && { sees }) })
  },
  /**
   * A built-in action into the person's own account (runs 'action': Google Drive, Docs, Slides), from
   * their own click: the action the server named for this entry, with what the browser drew for it.
   * The server records it (its audit row) and refuses it from a token.
   */
  runAction(entry, { shareId, args = {} }) {
    if (entry?.runs !== 'action' || !entry.action) return Promise.reject(new Error('That runs only from its card.'))
    return call(entry.action, { shareId, ...args })
  },
  approve(cardId) {
    return call('connectors.approve', { cardId })
  },
  decline(cardId) {
    return call('connectors.decline', { cardId })
  },
  /** One card read again (its state, link, note). */
  async card({ shareId, cardId, connectionId }) {
    const answer = await call('connectors.outsideActions', { shareId, ...(connectionId && { connectionId }) })
    return (answer?.cards || []).find((card) => card.cardId === cardId) || null
  },
  /**
   * Save to by name (Ask Slatebox's "export to Canva"): which entry those words name on this slate, with its
   * state, the others that match, and where to connect it; nothing is queued (places.saveTo, check).
   */
  saveToCheck({ shareId, to }) {
    return call('places.saveTo', { shareId, to, check: true })
  },
  /** The pending cards an agent asked for, waiting for this person on this slate ({ pending }). */
  pending({ shareId }) {
    return call('places.pending', { shareId })
  },
  /** This person's answer to one pending card: approved (their click then runs its action) or declined. */
  settlePending({ cardId, outcome }) {
    return call('places.settlePending', { cardId, outcome })
  },
  /** This person's custom agents and the places suggested for their tools ({ servers }); pending: only ones to answer. */
  suggested({ integrationId, pending = false } = {}) {
    return call('places.suggested', { ...(integrationId && { integrationId }), ...(pending && { pending: true }) })
  },
  /** Keep exactly these suggested places (rest: the card's other pending ones, notNow or leave). */
  keepSuggested({ integrationId, keys, rest }) {
    return call('places.keepSuggested', { integrationId, keys, ...(rest && { rest }) }).then((answer) => { forgetPlaceLists(); return answer })
  },
  /** Not now for these suggested places (default: every pending one); a kept one given here is removed. */
  notNowSuggested({ integrationId, keys }) {
    return call('places.notNowSuggested', { integrationId, ...(keys && { keys }) }).then((answer) => { forgetPlaceLists(); return answer })
  },
  /** A note on this slate as one more step of its presentation. */
  addAsStep({ shareId, nodeId }) {
    return call('places.addStep', { shareId, nodeId })
  },
}

/**
 * How a finished card lands: the note its result landed as (resultNodeId: the linked note beside the slate;
 * else the card's own note, which carries the link once made), and its link. One function, replaceable.
 */
export function landResult(card) {
  return { nodeId: card?.resultNodeId || card?.nodeId || null, link: card?.link || null }
}
