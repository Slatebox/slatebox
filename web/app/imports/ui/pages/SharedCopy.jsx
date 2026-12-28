import React, { useEffect, useRef, useState } from 'react'
import { useTracker } from 'meteor/react-meteor-data'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useLocation, useNavigate, useParams } from '../router'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import { viewerCopiedKey } from '../../api/common/guest-save.mjs'
import { viewerSurface } from '../../api/common/viewer-copy.mjs'
import { openMadeSlateEditing } from '../common/phoneView.mjs'
import { keepPendingViewer, reportViewer } from '../components/viewerCopyReport'
import SlateLoading from '../components/SlateLoading'

// /s/<link>/copy: "Make your own copy" on the page of a link anyone can open (server/shared-links, which looks at the link
// before it sends this page). Someone with no account becomes a guest and has their copy at once; the save card asks for
// an account later, as after any copy (guest-save.mjs copiedCounts).
export default function SharedCopy() {
  const navigate = useNavigate()
  const { linkId } = useParams()
  const { search } = useLocation()
  const loggingIn = useTracker(() => Meteor.loggingIn(), [])
  const copying = useRef(null)
  const requestId = useRef(Random.id(24))
  const [tries, setTries] = useState(0)
  const [error, setError] = useState('')
  const from = viewerSurface(new URLSearchParams(search).get('from')) || 'link'

  useEffect(() => {
    if (loggingIn) return undefined
    let active = true
    copying.current ||= (async () => {
      reportViewer('clicked', `${from}-copy`)
      if (!Meteor.userId()) await createAnonymousUser()
      const { shareId } = await Meteor.callAsync('links.copy', { linkId }, { idempotencyKey: requestId.current })
      try { localStorage.setItem(viewerCopiedKey(shareId), String(Date.now())) } catch { /* private mode: it waits for an edit */ }
      keepPendingViewer(from, 'copy')
      reportViewer('copy', from, { retryMs: 5000 })
      return shareId
    })()
    copying.current
      .then((shareId) => {
        if (!active) return
        openMadeSlateEditing(shareId)
        navigate(`/canvas/${shareId}`, { replace: true })
      })
      .catch((problem) => { if (active) setError(problem?.reason || 'The copy could not be made. Try again.') })
    return () => { active = false }
  }, [loggingIn, navigate, linkId, from, tries])

  if (!error) return <Box component="main"><SlateLoading /></Box>
  return (
    <Box component="main" sx={{ minHeight: '100svh', bgcolor: 'background.default', color: 'text.primary', p: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, textAlign: 'center' }}>
      <Typography role="alert" sx={{ fontSize: 17, maxWidth: 480 }}>{error}</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 1.5 }}>
        <Button variant="contained" disableElevation sx={{ borderRadius: 6, px: 3 }} onClick={() => {
          copying.current = null
          setError('')
          setTries((n) => n + 1)
        }}>Try again</Button>
        {/* the server's page, not a route of the app's */}
        <Button component="a" href={`/s/${encodeURIComponent(linkId)}`} sx={{ borderRadius: 6, px: 3 }}>Back to the diagram</Button>
      </Box>
    </Box>
  )
}
