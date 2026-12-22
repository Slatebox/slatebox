import React from 'react'
import ButtonBase from '@mui/material/ButtonBase'
import CloseIcon from '@mui/icons-material/Close'
import { dockLinkSx } from './dockLink.mjs'

/**
 * The + menu's Import rows from connected tools (agent places, import.from), in the desktop dock beside its own
 * imports: one link each, its logo and its words ("From <tool>", "Connect <tool>"), as usePlaceItems reports them.
 * A click closes the menu first (onDone), then runs the row with its own element as the anchor. A Connect row has
 * Hide beside it (gone from the person's menus on every device, with Undo), as in the Present menu. Props only (no
 * Meteor), so a test renders it. The rows are data from the server: this file names no tool.
 */
export default function PlaceDockRows({ items = [], dark = false, onDone }) {
  return items.map((item) => (
    <span key={item.key} style={{ display: 'inline-flex', alignItems: 'center', minWidth: 0 }}>
      <ButtonBase data-place-row={item.key.replace(/^place-/, '')} title={item.hint || undefined}
        onClick={(e) => { const at = e.currentTarget; onDone?.(); item.run?.(at) }} sx={{ ...dockLinkSx(dark), flex: 1 }}>
        {item.icon}{item.label}
      </ButtonBase>
      {item.dismiss && (
        <ButtonBase aria-label={item.dismissLabel || 'Hide'} title="Hide" data-place-dismiss=""
          onClick={() => { onDone?.(); item.dismiss() }} sx={{ ...dockLinkSx(dark), minWidth: 30, px: .25 }}>
          <CloseIcon sx={{ fontSize: 14 }} aria-hidden />
        </ButtonBase>
      )}
    </span>
  ))
}
