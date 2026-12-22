// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// addmenu.import: "Invite Slatebox to a Zoom meeting" in the + menu. It opens Listen to a call on
// Zoom (ListenButton's asker, live-context.js), which says honestly whether Slatebox can join from
// inside Zoom yet, and offers the way that works today. Shown only where the canvas can open it (an
// editor who may listen, or the upgrade notice for a plan without it): never a control that does nothing.
// Not below the medium screen size either: Listen to a call is hidden there (ListenButton), and what
// it opens would be anchored to a button nobody sees.
import React, { useEffect } from 'react'
import ButtonBase from '@mui/material/ButtonBase'
import IntegrationLogo from '../IntegrationLogo'
import { dockLinkSx } from '/imports/ui/components/library/dockLink.mjs'
import useMediaQuery from '@mui/material/useMediaQuery'
import { ZOOM_WORDS } from '../../common/live/words.mjs'
import { reportLive } from '/imports/api/client/live-growth.js'
import { askToListen, canAskToListen } from './live-context.js'

export default function ZoomInviteEntry({ onDone, variant = 'row', dark = false }) {
  const wide = useMediaQuery((theme) => theme.breakpoints.up('md'), { noSsr: true })
  const shown = wide && canAskToListen()
  // on screen: a way in to Slatebox Live seen (growth funnel live-seen, entry zoom-invite); its press is live-opened
  useEffect(() => { if (shown) reportLive('seen', 'zoom-invite') }, [shown])
  if (!shown) return null
  const openIt = () => { onDone?.(); askToListen({ source: 'zoom', entry: 'zoom-invite' }) }
  return variant === 'dock'
    ? <ButtonBase onClick={openIt} data-live-zoom-invite-open="" aria-label={ZOOM_WORDS.inviteTitle} title={ZOOM_WORDS.inviteTitle} sx={dockLinkSx(dark)}>
        <IntegrationLogo card="zoom" decorative size={22} mark={14} radius="6px" />Invite to Zoom
      </ButtonBase>
    : <button type="button" className="sb-btn" data-live-zoom-invite-open="" onClick={openIt} style={{ marginTop: 6, marginLeft: 6, height: 'auto' }}>{ZOOM_WORDS.inviteTitle}</button>
}
