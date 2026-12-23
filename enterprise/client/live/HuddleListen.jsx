// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slot huddle.live: Listen to this huddle, in the huddle's row while the person is in the call. It
// shows only where listening is available to them on this slate (an editor; on Slatebox Cloud, Pro
// or Business), and hands the huddle's Daily call to the canvas's listening session (ListenButton),
// which mixes everyone's audio (the person's own included) into the same capture as a call tab,
// with source daily. Tell the room comes first there too. While it shows, the corner's Listen to a call steps aside
// (huddleListenShown), so there is one listen button at a time. compact (a phone): its icon, round like the call's others.
import React, { useEffect } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useDaily } from '@daily-co/daily-react'
import { useSetAtom } from 'jotai'
import HearingIcon from '@mui/icons-material/Hearing'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import { UI_WORDS } from '../../common/live/words.mjs'
import { LiveListening } from '../collections'
import { reportLive } from '/imports/api/client/live-growth.js'
import { huddleListenShown } from '/imports/ui/jotai/atoms'
import { askToListenToHuddle } from './live-context.js'
import { useLiveStatus } from './ListenButton'

export default function HuddleListen({ slate, compact = false }) {
  const callObject = useDaily()
  const shareId = slate?.shareId || null
  const user = useTracker(() => Meteor.user(), [])
  const [status] = useLiveStatus(shareId, Boolean(user && !user.isAnonymous))
  // someone (this person included) is listening on this slate already (the canvas subscribes)
  const busy = useTracker(() => LiveListening.find({}).count() > 0, [])
  const shown = Boolean(callObject && status?.available && !busy)
  // on screen: a way in to Slatebox Live seen (growth funnel live-seen, entry huddle); its press is live-opened
  useEffect(() => { if (shown) reportLive('seen', 'huddle') }, [shown])
  const setShown = useSetAtom(huddleListenShown)
  useEffect(() => { setShown(shown); return () => setShown(false) }, [shown, setShown])
  if (!shown) return null
  const listen = () => { reportLive('opened', 'huddle'); askToListenToHuddle(callObject) }
  return (
    // (the button's name stays what it says; the hint describes it)
    <Tooltip title={UI_WORDS.huddleHint} describeChild>
      {compact
        ? <IconButton color="inherit" aria-label={UI_WORDS.huddleListen} onClick={listen} data-live-huddle="" sx={{ width: 44, height: 44, flex: 'none' }}><HearingIcon sx={{ fontSize: 21 }} /></IconButton>
        : <Button variant="outlined" color="inherit" onClick={listen} data-live-huddle="" sx={{ height: 40, flex: 'none', ml: 0.5, px: 2, borderColor: 'shell.border', whiteSpace: 'nowrap' }}>{UI_WORDS.huddleListen}</Button>}
    </Tooltip>
  )
}
