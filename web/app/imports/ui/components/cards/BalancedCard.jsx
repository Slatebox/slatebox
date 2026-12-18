// The one card primitive (owner 2026-12-17: "ensure all cards are well balanced"; the scale: imports/api/common/card-tokens.mjs).
//   variant 'card'  title row (the title, and the close X inline on its first line), the words under it, then the
//                   actions in one row, the main one first. The same padding on every side.
//                   fill: in a grid row, as tall as the row, the actions pinned to the bottom (equal heights).
//   variant 'tight' a phone's corner card (the guest save card): one title line, one row of buttons under it, 8 px
//                   above and below, 12 px left and right (under 12% of a phone's height). The X is a 44 px target in
//                   the top-right corner, its glyph centered on the title line and as far from the right edge as the
//                   words are from the left; it comes LAST in the focus order (after the card's buttons).
//   variant 'bar'   one row: the words and the actions side by side (wrapping onto more lines only where the window is
//                   narrow), the close X last, on the first line, never on a line of its own.
// Marks for the balance check (scripts/card-balance.test.mjs and card-balance.spec.mjs): data-sb-card on the card,
// data-sb-card-close on the X, data-sb-card-actions on the actions row.
import React, { forwardRef } from 'react'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { CARD, CLOSE_HANG, TAP, TAP_HANG, TAP_QUERY, TIGHT_HANG, closeTopMargin, tightCloseTop, titleLine } from '../../../api/common/card-tokens.mjs'

/** The card surface (radius, border, shadow, paper) for a card that keeps its own layout. */
export const cardSurface = {
  boxSizing: 'border-box',
  bgcolor: 'background.paper',
  color: 'text.primary',
  borderRadius: `${CARD.radius}px`,
  border: '1px solid',
  borderColor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.16)' : CARD.borderColor),
  boxShadow: CARD.shadow,
  // no orphan word on a short line where the browser can avoid one
  textWrap: 'pretty',
}

/** The close X, centered on a title line `line` px tall, its glyph as far from the edge as the words: for a card or a dialog's title row. */
export function CardClose({ label, onClose, line, closeProps }) {
  return (
    <IconButton size="small" aria-label={label} onClick={onClose} data-sb-card-close="" {...closeProps}
      sx={{ flexShrink: 0, width: CARD.close, height: CARD.close, p: `${CLOSE_HANG}px`, mt: `${closeTopMargin(line)}px`, mb: `${closeTopMargin(line)}px`, mr: `${-CLOSE_HANG}px`,
        [TAP_QUERY]: { mt: `${closeTopMargin(line, TAP)}px`, mb: `${closeTopMargin(line, TAP)}px`, mr: `${-TAP_HANG}px` }, ...closeProps?.sx }}>
      <CloseIcon sx={{ fontSize: CARD.closeGlyph }} />
    </IconButton>
  )
}

/**
 * title: the card's first line (a string or a node); children: the words under it; actions: buttons, the main one
 * first; onClose: shows the X; closeLabel: its name. dense: the smaller padding. sx: placement (position, width).
 * Any other prop (role, aria-label, data-*) goes on the card.
 */
const BalancedCard = forwardRef(function BalancedCard({
  variant = 'card', kind = 'card', title = null, children = null, actions = null, onClose = null, closeLabel = 'Close',
  closeProps = null, dense = false, fill = false, titleSize = 15, sx = null, ...rest
}, ref) {
  const line = titleLine(titleSize)
  if (variant === 'tight') {
    return (
      <Box ref={ref} data-sb-card={kind} data-sb-card-variant="tight" {...rest}
        sx={{ ...cardSurface, position: 'relative', px: `${CARD.tightX}px`, py: `${CARD.tightY}px`, ...sx }}>
        <Box data-sb-card-title="" sx={{ fontSize: titleSize, fontWeight: 700, lineHeight: `${CARD.tightLine}px`, pr: onClose ? `${TAP - CARD.tightX}px` : 0, minWidth: 0 }}>{title}</Box>
        {actions && <Box data-sb-card-actions="" sx={{ display: 'flex', alignItems: 'center', gap: `${CARD.tightGap}px`, mt: `${CARD.tightGap}px` }}>{actions}</Box>}
        {children}
        {onClose && (
          <IconButton aria-label={closeLabel} onClick={onClose} data-sb-card-close="" {...closeProps}
            sx={{ position: 'absolute', top: tightCloseTop(), right: 0, width: TAP, height: TAP, p: `${TIGHT_HANG}px`, ...closeProps?.sx }}>
            <CloseIcon sx={{ fontSize: CARD.closeGlyph }} />
          </IconButton>
        )}
      </Box>
    )
  }
  if (variant === 'bar') {
    return (
      <Box ref={ref} data-sb-card={kind} data-sb-card-variant="bar" {...rest}
        sx={{ ...cardSurface, display: 'flex', alignItems: 'flex-start', gap: `${CARD.gap}px`, px: `${CARD.barPadX}px`, py: `${CARD.barPadY}px`, maxWidth: `min(${CARD.barMaxWidth}px, calc(100vw - 24px))`, ...sx }}>
        <Box data-sb-card-row="" sx={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: `${CARD.gap}px`, rowGap: '6px', minHeight: CARD.barLine }}>
          {title}
          {actions}
          {children}
        </Box>
        {onClose && <CardClose label={closeLabel} onClose={onClose} line={CARD.barLine} closeProps={closeProps} />}
      </Box>
    )
  }
  const pad = dense ? CARD.padDense : CARD.pad
  return (
    <Box ref={ref} data-sb-card={kind} data-sb-card-variant="card" {...rest}
      sx={{ ...cardSurface, p: `${pad}px`, maxWidth: `min(${CARD.maxWidth}px, calc(100vw - 16px))`, ...(fill && { height: '100%', display: 'flex', flexDirection: 'column' }), ...sx }}>
      {(title || onClose) && (
        <Box data-sb-card-head="" sx={{ display: 'flex', alignItems: 'flex-start', gap: `${CARD.gap}px` }}>
          <Box data-sb-card-title="" sx={{ flex: '1 1 auto', minWidth: 0, fontSize: titleSize, fontWeight: 650, lineHeight: `${line}px` }}>{title}</Box>
          {onClose && <CardClose label={closeLabel} onClose={onClose} line={line} closeProps={closeProps} />}
        </Box>
      )}
      {children && (
        <Box data-sb-card-body="" sx={{ mt: title ? '4px' : 0, fontSize: 14, lineHeight: 1.5, color: 'text.secondary' }}>{children}</Box>
      )}
      {actions && (
        <Box data-sb-card-actions="" sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: `${CARD.gap}px`, mt: `${CARD.actionsGap}px`, ...(fill && { mt: 'auto', pt: `${CARD.actionsGap}px` }) }}>{actions}</Box>
      )}
    </Box>
  )
})

export default BalancedCard
