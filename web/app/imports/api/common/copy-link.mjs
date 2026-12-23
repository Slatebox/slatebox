// "Copy link" on a slate (growth tick 29, 2026-12-04). On the owner's private slate the slate menu's Copy link used to
// copy the canvas address, which opens only for the owner and the people they added: whoever it was sent to met a
// closed door, and the share died without anyone knowing. Now Copy link on a private slate opens Share with the one
// step that makes a link that opens: Copy edit link or Copy view link, saying plainly that the slate becomes
// unlisted. Everywhere else it copies a link that opens: the Share dialog's own link where the owner has one (a
// password-protected link asks for its password; the bare address would not), and the address otherwise. Someone who
// is not the owner, on a private slate, still gets the address, told who it opens for.
// The same on a wide screen and a phone (the slate menu is a sheet there; Share fills the screen).
// Plain data and reading, shared by the page and its tests (scripts/copy-link.test.mjs).

import { cleanProjectKey, withoutProjectKey } from './project-link-key.mjs'
import { editLinkUrl } from './teammate-nudge.mjs'

/** The share source counted with a link made from Copy link (growth.mjs SHARE_SOURCES). */
export const COPY_SOURCE = 'menu-copy'

export const COPY_LINK_WORDS = Object.freeze({
  copied: 'Link copied',
  manual: 'Copy the link from the address bar',
  shareToCopy: 'Could not copy. Open Share to copy the link.',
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
 * What Copy link does for this person on this slate. → 'share' (the owner's private slate: open Share at its copy
 * step), 'copy-private' (someone else on a private slate: copy the address, say who it opens for) or 'copy'.
 * privacy: { isPrivate, isUnlisted, isPublic } as the page knows it; only a slate known to be private counts.
 */
export function copyLinkPlan({ owner = false, privacy = null } = {}) {
  const closed = privacy?.isPrivate === true && !privacy?.isUnlisted && !privacy?.isPublic
  if (!closed) return 'copy'
  return owner ? 'share' : 'copy-private'
}

/**
 * The key of the slate's own link (the one the Share dialog shows) for a slate open to a link or to everyone, from
 * the grants the page holds, or null. As SlateSharing picks it: the slate's general link, of the slate's visibility.
 */
export function ownLinkKey(grants, slateId, visibility) {
  if (!slateId || !['unlisted', 'public'].includes(visibility) || !Array.isArray(grants)) return null
  const link = grants.find(row => row?._id === slateId && row.slateId === slateId) ||
    grants.find(row => row?.slateId === slateId && !row.userId && typeof row.accessKey === 'string' && row.type === visibility)
  return link && link.type === visibility && !link.userId && typeof link.accessKey === 'string' ? link.accessKey : null
}

/**
 * The link Copy link copies: the slate's own link where there is one, else the page's address, never with the key of a
 * project's link the page was opened by: that key opens the whole project.
 */
export function slateLinkUrl({ accessKey = null, href = '', origin = '' } = {}) {
  const own = editLinkUrl(accessKey, origin)
  if (own) return own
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
