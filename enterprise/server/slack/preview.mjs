// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What a link to this server says of itself in a Slack message (slack.mjs link_shared): what the page behind it tells whoever
// opens it, and no more. Runs without Meteor (scripts/slack-preview.test.mjs).

/**
 * openSlate(shareId): the slate with the fields a published presentation is chosen by; publicSlate(shareId): a public one, with what
 * its picture is judged by, or null; slateShareImage(slate): that picture as somebody who comes to it is given it; publishedDeckOf, deckGivenOut
 * (server/methods/presentations.js): the presentation its link plays, and as the link gives it out.
 * → publicPreview(kind, id) → { title, description, imageUrl } or null ("Private slate")
 */
export function createPublicPreview({ openSlate, publicSlate, publishedDeckOf, deckGivenOut, slateShareText, slateShareImage, storedFileBase }) {
  return async function publicPreview(kind, id) {
    if (kind === 'present') {
      const slate = await openSlate(id), deck = slate ? await deckGivenOut(await publishedDeckOf(slate)) : null
      return deck?.name ? { title: deck.name, description: deck.description || '', imageUrl: deck.imageUrl || null } : null
    }
    const slate = await publicSlate(id)
    if (!slate) return null
    const text = slateShareText(slate)
    return { title: text?.title || 'A slate on Slatebox', description: text?.description || '', imageUrl: await slateShareImage(slate, storedFileBase()) }
  }
}
