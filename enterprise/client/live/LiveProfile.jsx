// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Profile (slot profile.live): 'Let the agent listen in my calls' (live.me.get, live.me.set), and the
// calls the agent listened to as you, with their transcripts while they are kept, and the Zoom
// accounts signed in as you inside Zoom (ZoomPairings).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import { SETTINGS_WORDS } from '../../common/live/words.mjs'
import LiveCalls from './LiveCalls'
import ZoomPairings from './ZoomPairings'

export default function LiveProfile() {
  // a student account (Slatebox Classes) never has Slatebox Live: nothing of it shows
  const signedIn = useTracker(() => Boolean(Meteor.user() && !Meteor.user().isAnonymous && Meteor.user().classroom?.student !== true), [])
  const [on, setOn] = useState(null)
  const [note, setNote] = useState('')
  useEffect(() => { if (signedIn) Meteor.callAsync('live.me.get', {}).then((a) => setOn(Boolean(a?.listenInMyCalls)), () => setOn(null)) }, [signedIn])
  if (!signedIn || on === null) return null
  async function change(next) {
    setNote('')
    try {
      const out = await Meteor.callAsync('live.me.set', { listenInMyCalls: next })
      setOn(Boolean(out?.listenInMyCalls))
    } catch (e) { setNote(e?.reason || e?.message || SETTINGS_WORDS.failed) }
  }
  return (
    <Box data-profile-live="" sx={{ display: 'grid', gap: 0.75, mt: 2 }}>
      <Typography sx={{
        fontWeight: 650
      }}>{SETTINGS_WORDS.title}</Typography>
      <FormControlLabel control={<Switch checked={on} onChange={(e) => change(e.target.checked)} />} label={SETTINGS_WORDS.personSwitch} />
      <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>{SETTINGS_WORDS.personHint}</Typography>
      {note && <Typography role="alert" color="error" variant="body2">{note}</Typography>}
      <ZoomPairings />
      <LiveCalls />
    </Box>
  );
}
