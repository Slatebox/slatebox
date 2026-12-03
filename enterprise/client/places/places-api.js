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
//   - addAsStep: one presentation step for a note on this slate.
import { Meteor } from 'meteor/meteor'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'

const call = (name, args) => Meteor.callAsync(name, args).catch((error) => {
  enterpriseSlots.lockIfRefused(error)
  throw error
})

export const placesApi = {
  /** The entries for one place on this slate (places.list). A server without places shows none. */
  async list({ shareId, place, selection }) {
    try {
      const answer = await call('places.list', { shareId, place, ...(selection?.length && { selection }) })
      return Array.isArray(answer) ? answer : Array.isArray(answer?.entries) ? answer.entries : []
    } catch {
      return []
    }
  },
  /**
   * Run one entry (places.run): a card waiting for Approve ({ cards }), or, for the person's own
   * one-click save, its result. args: { sees, format, data, selection } as the entry needs.
   */
  run({ entryId, shareId, args = {} }) {
    const { selection, format, ...rest } = args
    return call('places.run', { entryId, shareId, ...(selection?.length && { selection }), ...(format && { format }), ...(Object.keys(rest).length && { args: rest }) })
  },
  /** What an invited agent may see on this slate (its inviter's choice alone). */
  setSees({ connectionId, sees }) {
    return call('connectors.setActing', { connectionId, sees })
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
  /** A note on this slate as one more step of its presentation. */
  addAsStep({ shareId, nodeId }) {
    return call('places.addStep', { shareId, nodeId })
  },
}

/** How a finished card lands: the linked note it is on, and its link. One function, replaceable. */
export function landResult(card) {
  return { nodeId: card?.nodeId || null, link: card?.link || null }
}
