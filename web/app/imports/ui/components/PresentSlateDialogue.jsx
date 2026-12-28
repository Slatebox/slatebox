import React, { useEffect, useRef } from 'react'
import { useAtom, useAtomValue } from 'jotai'
import { useParams } from '../router'
import { useTheme } from '@mui/material/styles'
import { useTracker } from 'meteor/react-meteor-data'
import PresentSlate from './LazyPresentSlate'
import PresenterFrame from './presentations/PresenterFrame'
import confirmService from '../common/confirm'
import { CreativeStates, NativePresentationStates } from '../../api/client/creativeSlateStates'
import { canManageSlate, currentPresentation, isPresentOpen, slateBackgroundColorAtom } from '../jotai/atoms'
import { presentedBoards } from './presentations/workshopScenes.mjs'
import { frameOf } from './presentations/presentationSteps.mjs'

// Present on this screen: the presenter, full screen, for every slate drawn on the canvas. Someone
// who may edit the slate gets its saved (or AI-planned) presentation with the controls to refine,
// edit and publish it; anyone else plays its published presentation.
export default function PresentSlateDialogue({ slate }) {
  const [presentOpen, setPresentOpen] = useAtom(isPresentOpen)
  const theme = useTheme()
  const background = useAtomValue(slateBackgroundColorAtom)
  const canAuthor = Boolean(useAtomValue(canManageSlate))
  // A styled deck fills the screen: the frame's bar floats over its corner.
  const frame = frameOf(useAtomValue(currentPresentation)?.deckLook)
  const { id } = useParams()
  // A slate's workshop, as the canvas page has subscribed to it: its lanes open the presentation.
  // On a slate of many boards, every board's lanes do, board by board.
  const workshop = useTracker(() => {
    // The board records decide (a board kept during this visit changes slate.creativeKind in place).
    if (!presentOpen) return null
    const main = CreativeStates.findOne(id, { fields: { model: 1 } })
    const further = CreativeStates.find({ shareId: id, boardId: { $ne: 'main' } }, { fields: { boardId: 1, model: 1 } }).fetch()
    return presentedBoards(main, further, NativePresentationStates.findOne(id, { fields: { boards: 1 } })?.boards)
  }, [presentOpen, id, slate])
  // The presenter belongs to the slate it was opened on: leaving the slate (Back, another slate)
  // closes it, so it never opens by itself on the next one.
  useEffect(() => () => setPresentOpen(false), [id, slate])

  // Closing with changes that are not saved loses them: it asks first, and only once at a time.
  const leaving = useRef(false), asked = useRef(false)
  const exit = async () => {
    if (asked.current) return
    if (leaving.current) {
      asked.current = true
      const close = await confirmService.show({
        theme, title: 'Close without saving?', message: 'What you changed in this presentation is not saved. Closing now loses it.',
        actionItems: [{ key: 'close', label: 'Close without saving', return: true }, { key: 'stay', label: 'Keep editing', return: false }],
      })
      asked.current = false
      if (!close) return
    }
    setPresentOpen(false)
  }

  return <PresenterFrame open={presentOpen} title={slate.options.name} background={background} {...frame}
    onExit={() => void exit()}>
    {presentOpen && <PresentSlate slate={slate} canAuthor={canAuthor} workshop={workshop} leaving={leaving} />}
  </PresenterFrame>
}
