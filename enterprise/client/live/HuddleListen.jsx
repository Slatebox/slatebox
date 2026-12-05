// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slot huddle.live: Listen to this huddle, in the huddle's row while the person is in the call. It
// shows only where listening is available to them on this slate (an editor; on Slatebox Cloud, Pro
// or Business), and hands the huddle's Daily call to the canvas's listening session (ListenButton),
// which mixes everyone's audio (the person's own included) into the same capture as a call tab,
// with source daily. Tell the room comes first there too.
import React, { useEffect } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useDaily } from '@daily-co/daily-react'
import Button from '@mui/material/Button'
import Tooltip from '@mui/material/Tooltip'
import { UI_WORDS } from '../../common/live/words.mjs'
import { LiveListening } from '../collections'
import { reportLive } from '/imports/api/client/live-growth.js'
import { askToListenToHuddle } from './live-context.js'
import { useLiveStatus } from './ListenButton'

export default function HuddleListen({ slate }) {
  const callObject = useDaily()
  const shareId = slate?.shareId || null
  const user = useTracker(() => Meteor.user(), [])
  const [status] = useLiveStatus(shareId, Boolean(user && !user.isAnonymous))
  // someone (this person included) is listening on this slate already (the canvas subscribes)
  const busy = useTracker(() => LiveListening.find({}).count() > 0, [])
  const shown = Boolean(callObject && status?.available && !busy)
  // on screen: a way in to Slatebox Live seen (growth funnel live-seen, entry huddle); its press is live-opened
  useEffect(() => { if (shown) reportLive('seen', 'huddle') }, [shown])
  if (!shown) return null
  return (
    <Tooltip title={UI_WORDS.huddleHint}>
      <Button size="small" variant="outlined" color="inherit" onClick={() => { reportLive('opened', 'huddle'); askToListenToHuddle(callObject) }} data-live-huddle="">
        {UI_WORDS.huddleListen}
      </Button>
    </Tooltip>
  )
}
