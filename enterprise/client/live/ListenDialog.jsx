// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Listen to a call: where the call is (another tab, the microphone, or Zoom), the microphone mixed
// in with a tab, an optional meeting link, Tell the room, then Start. Start stays off until Tell
// the room was clicked (dialogState). Zoom is "Invite Slatebox to a Zoom meeting" (inviteState):
// the steps inside Zoom once Zoom turned it on for this person (status.zoom.invite ready); until
// then one sentence and the way that works today (a call tab), never a disabled button. The + menu
// opens the dialog on Zoom (initialSource). Under Zoom too: turn a
// past Zoom meeting into the slate (PastMeetingImport.jsx). From a huddle (huddle
// true) the sound is the huddle's, so there is no source to pick.
import React, { useMemo, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { UI_WORDS, ZOOM_WORDS, liveWords } from '../../common/live/words.mjs'
import { dialogState, onMac, tellTheRoomText } from './live-ui-model.mjs'
import { tabCaptureSupported } from './capture.js'
import TellTheRoom from './TellTheRoom'
import { PastMeetingSection } from './PastMeetingImport'

export default function ListenDialog({ open, onClose, onStart, shareId, status, cloud, huddle = false, minutes = null, starting = false, initialSource = null }) {
  const words = liveWords({ cloud })
  const user = useTracker(() => Meteor.user(), [])
  const [source, setSource] = useState(initialSource === 'zoom' && !huddle ? 'zoom' : tabCaptureSupported() ? 'tab' : 'mic')
  const [withMic, setWithMic] = useState(true)
  const [toldAt, setToldAt] = useState(null)
  const [meetingLink, setMeetingLink] = useState('')
  const mac = onMac(globalThis.navigator?.userAgent, globalThis.navigator?.platform)
  const view = dialogState({ source: huddle ? 'mic' : source, told: Boolean(toldAt), starting, zoom: status?.zoom, tabSupported: tabCaptureSupported(), mac: mac && !huddle, meetingLink, cloud })
  const notice = useMemo(() => tellTheRoomText({ user, location: window.location, shareId }), [user, shareId])

  function start() {
    if (!view.canStart) return
    // inside this click: the share picker opens now
    onStart({ mode: huddle ? 'daily' : source, withMic: source === 'tab' ? withMic : true, toldAt, meetingLink })
  }

  return (
    <Dialog open={open} onClose={onClose} aria-labelledby="live-dialog-title" maxWidth="sm" fullWidth>
      <DialogTitle id="live-dialog-title">{huddle ? UI_WORDS.huddleListen : UI_WORDS.dialogTitle}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2 }}>
        <Typography variant="body2">{huddle ? UI_WORDS.huddleHint : words.listenHint}</Typography>
        {!huddle && (
          <Box component="fieldset" sx={{ border: 0, p: 0, m: 0 }}>
            <Typography component="legend" variant="subtitle2">{UI_WORDS.sourceLabel}</Typography>
            <RadioGroup value={source} onChange={(e) => setSource(e.target.value)} name="live-source">
              {view.sources.map((s) => (
                <Box key={s.id}>
                  <FormControlLabel value={s.id} control={<Radio />} label={s.label} />
                  {s.id === source && s.hint && <Typography
                    variant="caption"
                    component="p"
                    sx={{
                      color: "text.secondary",
                      ml: 4
                    }}>{s.hint}</Typography>}
                </Box>
              ))}
            </RadioGroup>
            {source === 'tab' && (
              <Box sx={{ ml: 4 }}>
                <FormControlLabel control={<Checkbox checked={withMic} onChange={(e) => setWithMic(e.target.checked)} />} label={UI_WORDS.withMic} />
                <Typography variant="caption" component="p" sx={{
                  color: "text.secondary"
                }}>{UI_WORDS.withMicHint}</Typography>
              </Box>
            )}
            {source === 'zoom' && (
              <Box sx={{ ml: 4, display: 'grid', gap: 0.75 }} data-live-zoom-invite={view.invite.kind}>
                <Typography variant="subtitle2" component="h3">{view.invite.title}</Typography>
                {view.invite.kind === 'ready'
                  ? (
                    <>
                      <Typography variant="body2" data-live-zoom-panel="" sx={{
                        fontWeight: "bold"
                      }}>{view.zoomLine.text}</Typography>
                      <Typography variant="body2">{view.invite.text}</Typography>
                      {view.invite.installUrl && (
                        <Button variant="outlined" size="small" href={view.invite.installUrl} target="_blank" rel="noopener noreferrer" sx={{ justifySelf: 'start' }} data-live-zoom-install="">{ZOOM_WORDS.inviteInstall}</Button>
                      )}
                    </>
                  )
                  : (
                    <>
                      <Typography variant="body2" data-live-zoom-waiting="">{view.invite.text}</Typography>
                      <Button variant="outlined" size="small" onClick={() => setSource(view.invite.fallback.source)} sx={{ justifySelf: 'start' }} data-live-zoom-fallback="">{view.invite.fallback.label}</Button>
                      <Typography variant="caption" sx={{
                        color: "text.secondary"
                      }}>{view.invite.fallback.hint}</Typography>
                    </>
                  )}
              </Box>
            )}
            {source === 'zoom' && <Box sx={{ ml: 4, mt: 1.5 }}><PastMeetingSection shareId={shareId} /></Box>}
            {view.macNote && source === 'tab' && <Typography variant="body2" sx={{ mt: 1 }}>{view.macNote}</Typography>}
          </Box>
        )}
        {!huddle && source !== 'zoom' && (
          <TextField label={UI_WORDS.meetingLink} value={meetingLink} onChange={(e) => setMeetingLink(e.target.value)} size="small"
            helperText={view.linkProblem || UI_WORDS.meetingLinkHint} error={Boolean(view.linkProblem)} slotProps={{
            htmlInput: { maxLength: 500, inputMode: 'url' }
          }} />
        )}
        {source !== 'zoom' || huddle ? <TellTheRoom text={notice} told={Boolean(toldAt)} onTold={setToldAt} /> : null}
        {minutes && <Typography variant="caption" sx={{
          color: "text.secondary"
        }}>{minutes}</Typography>}
        <Typography variant="caption" sx={{
          color: "text.secondary"
        }}>{words.privacy}</Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{UI_WORDS.cancel}</Button>
        {(source !== 'zoom' || huddle) && (
          <Button variant="contained" onClick={start} disabled={!view.canStart} aria-describedby={view.hint ? 'live-start-hint' : undefined} data-live-start="">
            {starting ? UI_WORDS.starting : words.start}
          </Button>
        )}
      </DialogActions>
      {view.hint && (source !== 'zoom' || huddle) && <Typography
        id="live-start-hint"
        variant="caption"
        sx={{
          color: "text.secondary",
          px: 3,
          pb: 2
        }}>{view.hint}</Typography>}
    </Dialog>
  );
}
