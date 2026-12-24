// A slate's link, one place for each person (growth tick 29, 2026-12-04; one place since 2026-12-24). The owner's is Share,
// which holds the link that opens (with its password, to view or to edit). On their private slate the Private chip beside
// the name opens Share with the one step that makes such a link: Copy edit link or Copy view link, saying plainly that the
// slate becomes unlisted; the bare address of a private slate would be a closed door to whoever it was sent to. Anyone
// else has Copy link, in the header or, where it has none, in the slate menu: it copies the address, told on a private
// slate who it opens for.
// Plain data and reading, shared by the page and its tests (scripts/copy-link.test.mjs).

import { cleanProjectKey, withoutProjectKey } from './project-link-key.mjs'

/** The share source counted with a link made at Share's copy step (growth.mjs SHARE_SOURCES). */
export const COPY_SOURCE = 'menu-copy'

export const COPY_LINK_WORDS = Object.freeze({
  copied: 'Link copied',
  manual: 'Copy the link from the address bar',
  privateCopied: 'Link copied. This slate is private, so it opens only for people it is shared with.',
  // a private slate opened through its project's link: its own address, and the project's link as a choice of its own
  projectCopied: 'Link copied. It opens only for people invited to this slate or its project.',
  projectChoice: "Copy the project's link",
  projectLinkCopied: "The project's link is copied. It opens every slate in the project.",
  heading: 'This slate is private',
  // (after who the slate's own address opens for: private-words.mjs addressWords)
  body: 'Copy a link that opens for anyone you send it to. The slate becomes unlisted: anyone with the link can open it.',
  edit: 'Copy edit link',
  view: 'Copy view link',
  selectToCopy: 'Select the link and copy it.',
  walkthroughPrivate: 'Link copied. This slate is private, so the walkthrough opens only for people the slate is shared with.',
})

/**
 * What this person's way to the slate's link is. → 'share' (the owner's private slate: open Share at its copy step),
 * 'copy-private' (someone else on a private slate: copy the address, say who it opens for) or 'copy'.
 * privacy: { isPrivate, isUnlisted, isPublic } as the page knows it; only a slate known to be private counts.
 */
export function copyLinkPlan({ owner = false, privacy = null } = {}) {
  const closed = privacy?.isPrivate === true && !privacy?.isUnlisted && !privacy?.isPublic
  if (!closed) return 'copy'
  return owner ? 'share' : 'copy-private'
}

/**
 * The link Copy link copies: the page's address, never with the key of a project's link the page was opened by: that key
 * opens the whole project.
 */
export function slateLinkUrl({ href = '', origin = '' } = {}) {
  return href.startsWith(`${origin}/`) && origin ? origin + withoutProjectKey(href.slice(origin.length)) : href
}

/** The project's link the page was opened by, as its Share shows it, or null. */
export function projectLinkOf(search, origin) {
  const key = cleanProjectKey(new URLSearchParams(search).get('p'))
  return key && origin ? `${origin}/p/${key}` : null
}

/** When the browser refuses to copy: the address to copy by hand, never "from the address bar" when that holds a key. */
export const copyByHand = (url) => `Could not copy. This is the link: ${url}`

/**
 * The words after Share's copy step made a link, by the role it gives: copied, or (copied false) to select and copy
 * by hand. Either way they say the slate is now unlisted.
 */
export function copiedWords(permission, copied = true) {
  const edit = permission === 'EDIT'
  const now = `This slate is now unlisted: anyone with the link can ${edit ? 'edit' : 'view'} it.`
  return copied ? `${edit ? 'Edit' : 'View'} link copied. ${now}` : `${now} ${COPY_LINK_WORDS.selectToCopy}`
}
