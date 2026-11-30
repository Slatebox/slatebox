// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// addmenu.import: "Invite Slatebox to a Zoom meeting" in the + menu. It opens Listen to a call on
// Zoom (ListenButton's asker, live-context.js), which says honestly whether Slatebox can join from
// inside Zoom yet, and offers the way that works today. Shown only where the canvas can open it (an
// editor who may listen, or the upgrade notice for a plan without it): never a control that does nothing.
// Not below the medium screen size either: Listen to a call is hidden there (ListenButton), and what
// it opens would be anchored to a button nobody sees.
import React from 'react'
import PropTypes from 'prop-types'
import ButtonBase from '@mui/material/ButtonBase'
import useMediaQuery from '@mui/material/useMediaQuery'
import { ZOOM_WORDS } from '../../common/live/words.mjs'
import { askToListen, canAskToListen } from './live-context.js'

export default function ZoomInviteEntry({ onDone, variant = 'row' }) {
  const wide = useMediaQuery((theme) => theme.breakpoints.up('md'), { noSsr: true })
  if (!wide || !canAskToListen()) return null
  const openIt = () => { onDone?.(); askToListen({ source: 'zoom' }) }
  return variant === 'dock'
    ? <ButtonBase onClick={openIt} data-live-zoom-invite-open="" sx={{ whiteSpace: 'nowrap', fontSize: 13, px: 1, py: 0.5, fontWeight: 'fontWeightBold', color: 'primary.main', borderRadius: 1 }}>{ZOOM_WORDS.inviteTitle}</ButtonBase>
    : <button type="button" className="sb-btn" data-live-zoom-invite-open="" onClick={openIt} style={{ marginTop: 6, marginLeft: 6, height: 'auto' }}>{ZOOM_WORDS.inviteTitle}</button>
}
ZoomInviteEntry.propTypes = { onDone: PropTypes.func, variant: PropTypes.oneOf(['row', 'dock']) }
