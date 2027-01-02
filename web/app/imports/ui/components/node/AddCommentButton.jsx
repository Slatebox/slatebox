import React from 'react'
import ButtonBase from '@mui/material/ButtonBase'
import ChatBubbleOutline from '@mui/icons-material/ChatBubbleOutline'

/** How wide it is at most: with its 8 px from the edge it ends before the zoom pill, which stands 76 px in (main.css). */
export const ADD_COMMENT_WIDTH = 60

/**
 * Add Comment, for someone who may comment on a slate and not edit it: in the place of the + menu, its icon over its word,
 * no wider than the room the zoom pill leaves in that corner.
 */
export default function AddCommentButton({ onPress }) {
  return (
    <ButtonBase className="sb-add-dock" aria-label="Add Comment" title="Add Comment" onClick={onPress}
      sx={(theme) => ({
        // the same corner as the + menu, clear of Ask Slatebox beside the canvas and of the bar under it
        position: 'fixed', zIndex: theme.zIndex.speedDial,
        bottom: `calc(var(--sb-canvas-bottom, 0px) + ${theme.spacing(1)})`,
        right: `calc(var(--sb-canvas-right, 0px) + ${theme.spacing(1)})`,
        width: ADD_COMMENT_WIDTH, height: 56, borderRadius: '16px', flexDirection: 'column', gap: '2px',
        bgcolor: 'primary.main', color: 'primary.contrastText', fontSize: 11, fontWeight: 600, lineHeight: 1.3,
        '&:hover': { bgcolor: 'primary.dark' },
        '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: '2px' },
      })}>
      <ChatBubbleOutline aria-hidden sx={{ fontSize: 22 }} />
      Comment
    </ButtonBase>
  )
}
