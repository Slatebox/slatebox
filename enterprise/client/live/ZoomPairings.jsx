// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Profile › Listening to calls › Signed in inside Zoom: the Zoom accounts that sign in to Slatebox as
// this person inside Zoom without asking (live.zoom.pairings), each with Remove (live.zoom.unpair).
// Shown only while there is one: a pairing nobody recognizes is how someone else's Zoom could be
// signed in as you, so it is listed where you look after your account. The same two actions are on
// REST, MCP and the CLI; making a pairing is not (only a person typing a code inside Zoom does).
import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { SETTINGS_WORDS } from '../../common/live/words.mjs'
import { pairingLines } from './live-ui-model.mjs'

export default function ZoomPairings() {
  const [rows, setRows] = useState(null)
  const [note, setNote] = useState('')
  const load = useCallback(() => {
    Meteor.callAsync('live.zoom.pairings', {}).then((a) => setRows(a?.pairings || []), () => setRows(null))
  }, [])
  useEffect(load, [load])
  if (!rows?.length) return null
  async function remove(input) {
    setNote('')
    try {
      await Meteor.callAsync('live.zoom.unpair', input)
    } catch (e) { setNote(e?.reason || e?.message || SETTINGS_WORDS.failed) }
    load()
  }
  const lines = pairingLines(rows)
  return (
    <Box data-profile-zoom-pairings="" sx={{ display: 'grid', gap: 0.5, mt: 1 }}>
      <Typography sx={{
        fontWeight: 650
      }}>{SETTINGS_WORDS.zoomPairings}</Typography>
      <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>{SETTINGS_WORDS.zoomPairingsHint}</Typography>
      {lines.map((row) => (
        <Box key={row.id} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2">{row.text}</Typography>
          <Button size="small" color="error" onClick={() => remove({ id: row.id })} data-profile-zoom-unpair={row.id}>{SETTINGS_WORDS.zoomPairingRemove}</Button>
        </Box>
      ))}
      {lines.length > 1 && <Button size="small" color="error" onClick={() => remove({ all: true })} sx={{ justifySelf: 'start' }}>{SETTINGS_WORDS.zoomPairingsRemoveAll}</Button>}
      {note && <Typography role="alert" color="error" variant="body2">{note}</Typography>}
    </Box>
  );
}
