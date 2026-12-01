// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slot note.recipes, beside the note bar (StyleBar) when the selected notes are kept up to date by a
// recipe: "These 3 notes update automatically", one line on what that means, one on how it differs
// from Locked (More › Locked), and Stop updating (recipes.makeMine, note by note). What happened, with
// Undo (recipes.keepUpdating), is StoppedUndo's: it stays after the selection changes.
import React, { useState } from 'react'
import PropTypes from 'prop-types'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import AutorenewIcon from '@mui/icons-material/Autorenew'
import { STOP_VS_LOCK, recipeErrorWords, selectionNotice } from './recipesModel.mjs'
import { stopUpdating, useMaintained } from './useMaintained'

export default function SelectionRecipeNotice({ slate, noteIds, editable, placement }) {
  const shareId = slate?.shareId
  const { recipes } = useMaintained(shareId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const notice = editable ? selectionNotice(recipes, noteIds) : null
  if (!notice) return null
  async function stop() {
    setBusy(true); setError('')
    try { await stopUpdating(shareId, notice.noteIds, notice.agents) } catch (e) { setError(recipeErrorWords(e)) } finally { setBusy(false) }
  }
  return (
    <Box role="group" aria-labelledby="recipe-notice-title" data-recipe-notice={notice.noteIds.length}
      onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
      sx={{
        position: 'absolute', left: 0, [placement === 'below' ? 'top' : 'bottom']: 'calc(100% + 6px)',
        width: 'max-content', maxWidth: 'min(380px, calc(100vw - 24px))', boxSizing: 'border-box',
        bgcolor: 'var(--sb-surface, #fffef8)', color: 'var(--sb-ink, #193c2f)', border: '1px solid var(--sb-border, #c6d1bf)', borderRadius: '12px',
        boxShadow: '0 4px 14px rgba(0,0,0,0.12)', p: 1.25, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1, rowGap: 0.5, pointerEvents: 'auto',
      }}>
      <AutorenewIcon aria-hidden fontSize="small" sx={{ mt: '2px' }} />
      <Typography id="recipe-notice-title" variant="body2" fontWeight={700}>{notice.title}</Typography>
      <Typography variant="body2" sx={{ gridColumn: 2, color: 'var(--sb-secondary-ink, #486351)' }}>{notice.explain}</Typography>
      <Typography variant="caption" sx={{ gridColumn: 2, color: 'var(--sb-secondary-ink, #486351)' }}>{STOP_VS_LOCK}</Typography>
      <Box sx={{ gridColumn: 2, mt: 0.5 }}>
        <Button size="small" variant="outlined" disabled={busy} onClick={stop} aria-label={notice.buttonLabel} data-recipe-stop="">{notice.button}</Button>
      </Box>
      {error && <Typography role="alert" variant="body2" color="error" sx={{ gridColumn: 2 }}>{error}</Typography>}
    </Box>
  )
}

SelectionRecipeNotice.propTypes = {
  slate: PropTypes.object,
  noteIds: PropTypes.arrayOf(PropTypes.string),
  editable: PropTypes.bool,
  placement: PropTypes.oneOf(['above', 'below']),
}
