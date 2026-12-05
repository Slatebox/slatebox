// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slot start.live (growth tick 37): "Turn a call into a slate" on the start page (/new), for someone with a call coming up.
// It opens a new slate, and Listen to a call opens there by itself (live-context.js askOnNextSlate): the dialog for
// someone who may listen, or for a guest the notice whose Sign up opens the free try. Shown only where that works
// (live-ui-model.mjs startTileState): never the paid notice here, never on a small screen, never where listening is off.
// The page passes its card look (sx) and what opening a new slate means there (onOpen).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import HeadsetMicOutlined from '@mui/icons-material/HeadsetMicOutlined'
import { reportLive } from '/imports/api/client/live-growth.js'
import { askOnNextSlate, liveContext } from './live-context.js'
import { startTileState } from './live-ui-model.mjs'

export const START_TILE_ENTRY = 'new-tile'

export default function StartListenTile({ onOpen, sx = {} }) {
  const { cloud } = liveContext()
  const wide = useMediaQuery((theme) => theme.breakpoints.up('md'), { noSsr: true })
  const userId = useTracker(() => Meteor.userId(), [])
  // live.status with no slate: what a new slate would offer this person (a first visit has no account to ask for yet)
  const [status, setStatus] = useState(null)
  useEffect(() => {
    setStatus(null)
    if (!userId || !wide) return undefined
    let active = true
    Meteor.callAsync('live.status', {}).then((answer) => { if (active) setStatus(answer) }).catch(() => {})
    return () => { active = false }
  }, [userId, wide])
  const tile = startTileState({ status, cloud, signedIn: Boolean(userId), wide })
  const shown = tile.show && typeof onOpen === 'function'
  // on screen: a way in to Slatebox Live seen (growth funnel live-seen, entry new-tile; a first visit with no account yet
  // is not counted: there is no account to count it for), and its press, live-opened
  useEffect(() => { if (shown && userId) reportLive('seen', START_TILE_ENTRY) }, [shown, userId])
  if (!shown) return null
  const open = () => {
    reportLive('opened', START_TILE_ENTRY)
    askOnNextSlate(START_TILE_ENTRY)
    onOpen()
  }
  return (
    <ButtonBase data-start-listen="" onClick={open} aria-label={`${tile.title}. ${tile.lines.join(' ')}`} sx={sx.card}>
      <Box aria-hidden="true" sx={sx.icon}><HeadsetMicOutlined /></Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography component="span" sx={sx.title}>{tile.title}</Typography>
        {tile.lines.map((line) => <Typography key={line} component="span" sx={sx.line}>{line}</Typography>)}
      </Box>
    </ButtonBase>
  )
}
