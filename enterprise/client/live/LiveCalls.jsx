// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Recent calls the agent listened to (live.sessions.list): yours in your profile, the team's in Team
// settings for its owner and admins. Each shows who, when, the slate and minutes, and, while one is
// kept, its transcript (live.transcript.get) with Delete transcript (live.transcript.delete, in the
// activity log). Never anything said beyond the kept transcript itself.
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import { Link } from 'react-router-dom'
import { useTheme } from '@mui/material/styles'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import confirmService from '/imports/ui/common/confirm'
import { SETTINGS_WORDS } from '../../common/live/words.mjs'

const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '')
const clock = (ms) => {
  const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function Transcript({ sessionId, onDeleted }) {
  const theme = useTheme()
  const [data, setData] = useState(null)
  const [note, setNote] = useState('')
  useEffect(() => { Meteor.callAsync('live.transcript.get', { sessionId }).then(setData, (e) => setNote(e?.reason || e?.message || SETTINGS_WORDS.failed)) }, [sessionId])
  async function remove() {
    if (!await confirmService.show({ theme, title: SETTINGS_WORDS.deleteTranscriptTitle, message: SETTINGS_WORDS.deleteTranscriptBody })) return
    try {
      await Meteor.callAsync('live.transcript.delete', { sessionId })
      onDeleted()
    } catch (e) { setNote(e?.reason || e?.message || SETTINGS_WORDS.failed) }
  }
  if (note) return <Typography role="alert" color="error" variant="body2">{note}</Typography>
  if (!data) return null
  if (!data.lines.length) return <Typography variant="body2" color="text.secondary">{SETTINGS_WORDS.noTranscript}</Typography>
  return (
    <Box sx={{ display: 'grid', gap: 0.5 }} data-live-transcript="">
      <Box sx={{ maxHeight: 280, overflow: 'auto', display: 'grid', gap: 0.25, p: 1, border: 1, borderColor: 'divider', borderRadius: 1 }}>
        {data.lines.map((line, i) => (
          <Typography key={i} variant="body2"><Box component="span" color="text.secondary">{clock(line.t0)} {line.speaker || ''}</Box> {line.text}</Typography>
        ))}
      </Box>
      <Box><Button size="small" color="error" onClick={remove}>{SETTINGS_WORDS.deleteTranscript}</Button></Box>
    </Box>
  )
}
Transcript.propTypes = { sessionId: PropTypes.string.isRequired, onDeleted: PropTypes.func.isRequired }

export default function LiveCalls({ orgId = null }) {
  const [rows, setRows] = useState(null)
  const [open, setOpen] = useState(null)
  const load = () => Meteor.callAsync('live.sessions.list', orgId ? { orgId } : {}).then((out) => setRows(out?.sessions || []), () => setRows(null))
  useEffect(() => { load() }, [orgId])
  if (rows === null) return null
  return (
    <Box sx={{ display: 'grid', gap: 0.75 }} data-live-calls="">
      <Typography fontWeight={650}>{SETTINGS_WORDS.sessions}</Typography>
      {!rows.length && <Typography variant="body2" color="text.secondary">{SETTINGS_WORDS.noSessions}</Typography>}
      {rows.map((row) => (
        <Box key={row.sessionId} sx={{ display: 'grid', gap: 0.5 }}>
          <Typography variant="body2">
            {when(row.startedAt)} · {row.slate?.shareId ? <Link to={`/canvas/${row.slate.shareId}`}>{row.slate.name || 'Untitled slate'}</Link> : (row.slate?.name || 'A deleted slate')}
            {' · '}{SETTINGS_WORDS.sessionLine(row.who, row.minutes, SETTINGS_WORDS.sources[row.source] || row.source)}
            {row.transcript && (
              <Button size="small" sx={{ ml: 1 }} onClick={() => setOpen(open === row.sessionId ? null : row.sessionId)}>{open === row.sessionId ? SETTINGS_WORDS.hideTranscript : SETTINGS_WORDS.showTranscript}</Button>
            )}
          </Typography>
          {open === row.sessionId && <Transcript sessionId={row.sessionId} onDeleted={() => { setOpen(null); load() }} />}
        </Box>
      ))}
    </Box>
  )
}
LiveCalls.propTypes = { orgId: PropTypes.string }
