// A change that waits for Keep, played as the presentation it would be (presentations/previewPlay.mjs). Closed with Escape or
// its button; the preview, Keep and Discard are as they were.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtom } from 'jotai'
import Box from '@mui/material/Box'
import CONSTANTS from '../../api/common/constants'
import { currentPresentation } from '../jotai/atoms'
import PresentPublishedSlate from './PresentPublishedSlate'
import PresenterFrame from './presentations/PresenterFrame'
import { presentedDeck } from './presentations/presentationPlan.mjs'
import { previewPlayRow } from './presentations/previewPlay.mjs'
import { cleanCopy, stageCopy } from './presentations/stageCopy.mjs'

export default function PlayPreview({ slate, shareId, draft, onClose }) {
  // The canvas had its own presentation state before this played over it.
  const [presentation, setPresentation] = useAtom(currentPresentation)
  const was = React.useRef(presentation).current
  React.useEffect(() => () => setPresentation({ ...was, isPlaying: false, currentView: -1 }), [])
  const load = React.useCallback(async () => {
    const kept = draft.presented ? await Meteor.callAsync(CONSTANTS.methods.presentations.forPlayer, { slateShareId: shareId, asPublished: false }).catch(() => null) : null
    const row = previewPlayRow({ slateJSON: stageCopy(slate), canvas: draft.canvas, kept: presentedDeck(kept?.presentations ?? [], null), name: slate?.options?.name ?? '' })
    // (a note a board keeps from this person stays an empty place here too)
    return { presentation: row && { ...row, slateJSON: cleanCopy(row.slateJSON, slate) }, presentationMenuBgColorKey: kept?.presentationMenuBgColorKey, presentationControlsColorKey: kept?.presentationControlsColorKey }
  }, [draft, slate, shareId])
  return <PresenterFrame open immersive ownInk title="The presentation as it would be" label="The presentation as it would be" exitLabel="Back to the change" status="Not kept yet" onExit={onClose}>
    <Box id="previewPlay" data-play-preview="" sx={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <PresentPublishedSlate slateShareId={shareId} surfaceId="previewPlay" load={load} loadingLabel="Loading the presentation as it would be" own />
    </Box>
  </PresenterFrame>
}
