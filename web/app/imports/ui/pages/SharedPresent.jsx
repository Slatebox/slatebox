import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useParams } from '../router'
import CONSTANTS from '../../api/common/constants'
import { VIEWER_COPY_REF, VIEWER_COPY_WORDS } from '../../api/common/viewer-copy.mjs'
import PresentPublishedSlate from '../components/PresentPublishedSlate'
import { PresentFrame } from './Present'

// /s/<link>/present: the presentation behind a link anyone can open (server/shared-links), as it was when the slate was
// shared, in the player every published presentation has. The server looked at the link before it sent this page; it is
// asked again for the presentation. Copying, where its owner allowed it, is the chip the player already has.
const SEEN_MS = 2000

export default function SharedPresent() {
  const { linkId } = useParams()
  const [copyTo, setCopyTo] = useState(null)
  const [playing, setPlaying] = useState(false)
  const load = useCallback(async (id) => {
    const answer = await Meteor.callAsync(CONSTANTS.methods.sharedLinks.forPlayer, id)
    if (answer?.copy) setCopyTo(`/s/${encodeURIComponent(id)}/copy?${new URLSearchParams({ ref: VIEWER_COPY_REF, from: answer.agentMade ? 'agentlink' : 'link' })}`)
    if (answer) setPlaying(true)
    return answer
  }, [])
  // one more open, once it has been before a person for two seconds: a total its owner sees, never who
  useEffect(() => {
    if (!playing) return undefined
    let seen = 0
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') seen += 250
      if (seen < SEEN_MS) return
      clearInterval(timer)
      fetch(`/s/${encodeURIComponent(linkId)}/open?form=present`, { method: 'POST', keepalive: true }).catch(() => {})
    }, 250)
    return () => clearInterval(timer)
  }, [playing, linkId])
  return (
    <PresentFrame>
      <PresentPublishedSlate slateShareId={linkId} load={load} copyTo={copyTo} copyLabel={VIEWER_COPY_WORDS.copy} oneAsk
        help="The link may have been turned off. Ask whoever sent it for a new one." />
    </PresentFrame>
  )
}
