// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slot canvas.recipes: what recipes do on this slate. One compact row docked at the canvas's bottom left,
// above Listen to a call: when the slate is kept in a repository, its sync chip (SyncedWithRepo), and the
// recipes keeping its notes up to date (MaintainedNotes); each opens its details above it. The row tells
// the camera's fit where it is (useCanvasReserve), so a fitted diagram is never under it. Then the Undo
// after Stop updating in the note bar (StoppedUndo) and, right after the person a recipe runs for keeps
// its suggestions, "Apply future updates automatically?" once (AutoApplyAsk).
import React from 'react'
import Box from '@mui/material/Box'
import useCanvasReserve from '/imports/ui/common/useCanvasReserve'
import MaintainedNotes from './MaintainedNotes'
import SyncedWithRepo from './SyncedWithRepo'
import AutoApplyAsk from './AutoApplyAsk'
import StoppedUndo from './StoppedUndo'

export const DOCK_PLACE = { position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 184px)', zIndex: 1200 }

export default function CanvasRecipes(props) {
  const dock = useCanvasReserve()
  return (
    <>
      <Box ref={dock} data-recipes-dock="" sx={{ ...DOCK_PLACE, display: 'flex', alignItems: 'flex-end', gap: 1, maxWidth: 'calc(100vw - 32px)', '&:empty': { display: 'none' } }}>
        <SyncedWithRepo slate={props.slate} canEdit={props.canEdit} />
        <MaintainedNotes slate={props.slate} />
      </Box>
      <StoppedUndo slate={props.slate} />
      <AutoApplyAsk slate={props.slate} canEdit={props.canEdit} />
    </>
  )
}
