// Making a slate private, the same from the Share window, a slate's menu and a project's list of slates. Its link for
// anyone is a thing of its own: the person is asked whether it goes too, and is told when it stays on.
import React from 'react'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import { slateLinks, turnOffLink } from '../../../api/client/sharedLinks'
import { LINK_CARD_WORDS as WORDS } from '../../../api/common/shared-links/link-view.mjs'
import { sharedLinksHere } from '../../../api/common/shared-links/flag.mjs'

/** The question for a window that has none of its own, ticked unless the person unticks it. */
export const AlsoTheLink = ({ onChange, ...box }) => (
  <FormControlLabel sx={{ display: 'flex' }} label={WORDS.offToo}
    control={<Checkbox {...box} onChange={(event) => onChange(event.target.checked)} slotProps={{ input: { 'data-share-also-link': '' } }} />} />
)

/**
 * link: the slate's link for anyone when the caller knows it (null: it has none), else it is looked up here.
 * ask(link, words) → { off } to go on, or null to leave everything as it is; asked only where there is a link.
 * close() makes the slate private; false when it could not, and then the link stays as well.
 * → { link, said }: the link that is on afterward, and what to tell the person; null when nothing was done.
 */
export async function goPrivate({ shareId, link, ask, close }) {
  let there = link
  let unknown = false
  if (there === undefined && sharedLinksHere()) {
    try {
      there = (await slateLinks(shareId)).link
    } catch {
      unknown = true
    }
  }
  const answer = there ? await ask(there, WORDS.alsoOn) : { off: false }
  if (!answer || await close() === false) return null
  if (!there) return { link: null, said: unknown ? WORDS.privateUnknown : '', failed: unknown }
  if (!answer.off) return { link: there, said: WORDS.privateKept }
  try {
    await turnOffLink(there.linkId)
    return { link: null, said: WORDS.privateBoth }
  } catch {
    return { link: there, said: WORDS.privateStill, failed: true }
  }
}
