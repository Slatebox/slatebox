// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// page.zoomPanel (/zoom/panel): Slatebox inside a Zoom meeting's Apps panel. One thing at a time
// (zoom-panel-model panelView): sign in (the normal sign-in, single sign-on included, back here
// after), then, once Zoom turned listening inside meetings on for this server (live.status zoom.panel
// and .rtms), the slate the agent builds: a new one, or one of the person's recent slates. The slate
// then opens as itself, in the panel (the canvas, with the Zoom bar: ZoomBar.jsx). Until Zoom turned
// it on, one sentence and the way that works now (Listen to a call in the browser). Outside Zoom, on
// a Zoom older than 6.5.5, or outside a meeting, it says so.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useNavigate } from 'react-router-dom'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import Typography from '@mui/material/Typography'
import { ZOOM_WORDS } from '../../common/live/words.mjs'
import { panelView, savePanel } from './zoom-panel-model.mjs'
import { zoomClient } from './zoom-sdk.js'

const storage = () => { try { return window.sessionStorage } catch { return null } }

export default function ZoomPanel() {
  const navigate = useNavigate()
  const user = useTracker(() => Meteor.user(), [])
  const loggingIn = useTracker(() => Meteor.loggingIn(), [])
  const signedIn = Boolean(user && !user.isAnonymous)
  const [flags, setFlags] = useState(null)
  const [zoom, setZoom] = useState(null)
  const [slates, setSlates] = useState(null)

  useEffect(() => {
    if (!signedIn) return
    Meteor.callAsync('live.status', {}).then((s) => setFlags(s?.zoom || { rtms: false, panel: false })).catch(() => setFlags({ rtms: false, panel: false }))
  }, [signedIn])
  useEffect(() => {
    if (!flags?.panel || !flags?.rtms) return
    zoomClient()
      .then(({ config, meetingUuid }) => setZoom({ inZoom: true, runningContext: config?.runningContext, clientVersion: config?.clientVersion, meetingUuid }))
      .catch(() => setZoom({ inZoom: false }))
  }, [flags?.panel, flags?.rtms])
  const view = panelView({ flags, zoom, signedIn, loggingIn })
  useEffect(() => {
    if (view.kind !== 'pick') return
    Meteor.callAsync('live.zoom.slates', {}).then((answer) => setSlates(answer?.slates || [])).catch(() => setSlates([]))
  }, [view.kind])

  const open = (path) => {
    savePanel(storage(), { meetingUuid: zoom.meetingUuid })
    navigate(path)
  }

  return (
    <Box sx={{ p: 2, display: 'grid', gap: 1.5, maxWidth: 520 }} data-zoom-panel={view.kind}>
      <Typography variant="h6" component="h1">{ZOOM_WORDS.panelTitle}</Typography>
      {view.kind === 'sign-in' && (
        <>
          <Typography variant="body2">{view.text}</Typography>
          <Button variant="contained" href="/login?zoom=panel" sx={{ justifySelf: 'start' }}>{ZOOM_WORDS.signInAction}</Button>
        </>
      )}
      {view.kind === 'off' && (
        <>
          <Typography variant="body2" data-zoom-panel-off="">{view.text}</Typography>
          <Button variant="outlined" onClick={() => navigate('/')} sx={{ justifySelf: 'start' }}>{ZOOM_WORDS.openSlatebox}</Button>
        </>
      )}
      {['not-in-zoom', 'old-client', 'not-in-meeting'].includes(view.kind) && <Typography variant="body2" role="status">{view.text}</Typography>}
      {view.kind === 'pick' && (
        <>
          <Typography variant="body2">{ZOOM_WORDS.pickSlate}</Typography>
          <Button variant="contained" onClick={() => open('/new?empty=1')} sx={{ justifySelf: 'start' }} data-zoom-panel-new="">{ZOOM_WORDS.newSlate}</Button>
          <Typography variant="subtitle2">{ZOOM_WORDS.recent}</Typography>
          {slates && !slates.length && <Typography variant="body2" color="text.secondary">{ZOOM_WORDS.noRecent}</Typography>}
          {slates?.length > 0 && (
            <List dense disablePadding>
              {slates.map((s) => (
                <ListItemButton key={s.shareId} onClick={() => open(`/canvas/${encodeURIComponent(s.shareId)}`)}>
                  <ListItemText primary={s.name} />
                </ListItemButton>
              ))}
            </List>
          )}
        </>
      )}
    </Box>
  )
}
