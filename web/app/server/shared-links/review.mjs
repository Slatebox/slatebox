// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A person's links for anyone in the account review (server/account-review): each is kept or turned off there. A slate's
// link is a thing of its own, as in the Share window: making the slate private leaves it on, and the review says so.
// No Meteor.
import { aboutLink, opensWords } from '../../imports/api/common/shared-links/link-view.mjs'
import { linkSummary } from './handover.mjs'

/** Said beside a shared slate that has such a link: removing the one does not end the other. */
export const LINK_STAYS = 'Removing this makes the slate private. Its link for anyone stays on until you remove that too, below.'

const asPerson = (userId) => ({ kind: 'person', userId })

/** sharedLinks: core.mjs. turnedOff(shareId): told once one is off (the activity log). */
export function sharedLinkSource(sharedLinks, { turnedOff = async () => {} } = {}) {
  return {
    kind: 'sharedLink',
    async list(userId) {
      return (await sharedLinks.mine(asPerson(userId))).map(({ row, slate }) => ({
        id: row._id,
        title: slate.options?.name || 'Untitled slate',
        detail: `Anyone with this link can open ${opensWords(row.forms)}, without an account. ${aboutLink(linkSummary(row), { timeZone: 'UTC' })}.`,
      }))
    },
    async remove(userId, linkId) {
      const { shareId } = await sharedLinks.turnOff(asPerson(userId), linkId)
      await turnedOff(shareId)
    },
  }
}

/** The slates of this person that a link for anyone opens: their ids. */
export const withLink = async (sharedLinks, userId) => new Set((await sharedLinks.mine(asPerson(userId))).map(({ slate }) => slate._id))
