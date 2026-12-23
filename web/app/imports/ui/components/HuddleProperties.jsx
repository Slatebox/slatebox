// Huddle settings: which microphone, speaker and camera the call uses, whether this person joins muted, and what was
// written down of the call. Opened from the corner's More (huddle/CallControls.jsx) and from the switch in the header
// (HuddleUp.jsx). Nothing here turns a microphone or a camera on: the corner's own buttons do that.
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useDevices, useLocalSessionId, useVideoTrack } from '@daily-co/daily-react'
import CONSTANTS from '../../api/common/constants'
import TranscriptionText from './TranscriptionText'
import { CirclePicture } from './VideoParticipant'

function DevicePick({ label, none, devices, current, onPick }) {
  const list = devices || []
  return (
    <TextField select fullWidth size="small" label={label} value={list.length ? current?.device.deviceId ?? list[0].device.deviceId : ''} disabled={!list.length}
      helperText={list.length ? undefined : none} onChange={(event) => onPick(event.target.value)} slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}>
      {list.map(({ device }, index) => <MenuItem key={device.deviceId} value={device.deviceId}>{device.label || `${label} ${index + 1}`}</MenuItem>)}
    </TextField>
  )
}

export default function HuddleProperties({ slate, audioOnly, open, onClose }) {
  const { microphones, speakers, cameras, currentMic, currentSpeaker, currentCam, setMicrophone, setCamera, setSpeaker } = useDevices()
  const localId = useLocalSessionId()
  const cameraOff = useVideoTrack(localId).isOff
  const profile = useTracker(() => Meteor.user()?.profile, [])
  const phone = useMediaQuery('(max-width:599.95px)', { noSsr: true })
  const [tab, setTab] = useState(0)
  const save = (prop, value) => Meteor.callAsync(CONSTANTS.methods.users.update, { [prop]: value, userId: Meteor.userId() }).catch(() => {})

  return (
    <Dialog open={Boolean(open)} onClose={onClose} fullWidth maxWidth={tab === 1 ? 'md' : 'xs'} fullScreen={phone && tab === 1} aria-labelledby="huddle-settings-title">
      <DialogTitle id="huddle-settings-title" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, pr: 2 }}>
        Huddle settings
        <IconButton aria-label="Close" onClick={onClose}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2.5 }}>
        <Tabs value={tab} onChange={(_event, value) => setTab(value)} variant="fullWidth" aria-label="Huddle settings" sx={{ '& .MuiTab-root': { borderRadius: 2 } }}>
          <Tab label="Devices" />
          <Tab label="Transcript" />
        </Tabs>
        {tab === 0 && (
          <>
            {!audioOnly && (
              <Box sx={{ justifySelf: 'center', position: 'relative', width: 144, height: 144, borderRadius: '50%', overflow: 'hidden', isolation: 'isolate', display: 'grid', placeItems: 'center', bgcolor: 'shell.offset', color: 'text.secondary', textAlign: 'center' }}>
                {cameraOff ? <Typography variant="body2" sx={{ px: 2 }}>Your camera is off</Typography> : <CirclePicture sessionId={localId} />}
              </Box>
            )}
            <DevicePick label="Microphone" none="No microphone found." devices={microphones} current={currentMic} onPick={setMicrophone} />
            <DevicePick label="Speaker" none="This browser uses the speaker your computer is set to." devices={speakers} current={currentSpeaker} onPick={setSpeaker} />
            {!audioOnly && <DevicePick label="Camera" none="No camera found." devices={cameras} current={currentCam} onPick={setCamera} />}
            <Box sx={{ display: 'grid', gap: 0.5 }}>
              {/* An account that never chose joins muted (server huddle-provider.mjs), so that is what the switch says. */}
              <FormControlLabel sx={{ m: 0, justifyContent: 'space-between' }} labelPlacement="start" label="Join with my microphone off"
                control={<Switch edge="end" checked={profile?.audioMutedOnStart ?? true} onChange={(event) => save('audioMutedOnStart', event.target.checked)} />} />
              <FormControlLabel sx={{ m: 0, justifyContent: 'space-between' }} labelPlacement="start" label="Write down what is said when I join"
                control={<Switch edge="end" checked={Boolean(profile?.transcribeOnStart)} onChange={(event) => save('transcribeOnStart', event.target.checked)} />} />
            </Box>
          </>
        )}
        {tab === 1 && slate && <TranscriptionText slateShareId={slate.shareId} />}
      </DialogContent>
      <DialogActions><Button variant="contained" onClick={onClose}>Done</Button></DialogActions>
    </Dialog>
  )
}
