import React, { useEffect, useRef, useState } from 'react'
import { useTracker } from 'meteor/react-meteor-data'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useNavigate, useParams } from '../router'
import CONSTANTS from '../../api/common/constants'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import SlateLoading from '../components/SlateLoading'

// /map/<owner>/<repo>/copy: "Edit a copy" on a repository's map. The map itself is a page of the server's
// (server/repo-map); this makes the visitor a guest when they have no account, copies the map as a slate of their own
// and opens it.
export default function MapCopy() {
  const navigate = useNavigate()
  const { owner, repo } = useParams()
  const loggingIn = useTracker(() => Meteor.loggingIn(), [])
  const copying = useRef(null)
  const requestId = useRef(Random.id())
  const [tries, setTries] = useState(0)
  const [error, setError] = useState('')
  // turned off here: there is no map to go back to, and trying again changes nothing
  const [off, setOff] = useState(false)

  useEffect(() => {
    if (loggingIn) return undefined
    let active = true
    copying.current ||= (async () => {
      if (!Meteor.userId()) await createAnonymousUser()
      return Meteor.callAsync(CONSTANTS.methods.repoMap.copy, { owner, repo, requestId: requestId.current })
    })()
    copying.current
      .then((shareId) => { if (active) navigate(`/canvas/${shareId}`, { replace: true }) })
      .catch((problem) => { 
        if (!active) return
        setOff(problem?.error === 'turned-off')
        setError(problem?.reason || 'The copy could not be made. Try again.')
      })
    return () => { active = false }
  }, [loggingIn, navigate, owner, repo, tries])

  if (!error) return <Box component="main"><SlateLoading /></Box>
  return (
    <Box component="main" sx={{ minHeight: '100svh', bgcolor: 'background.default', color: 'text.primary', p: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, textAlign: 'center' }}>
      <Typography role="alert" sx={{ fontSize: 17, maxWidth: 480 }}>{error}</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 1.5 }}>
        {off ? <Button component="a" href="/" variant="contained" disableElevation sx={{ borderRadius: 6, px: 3 }}>Open Slatebox</Button> : (
          <>
            <Button variant="contained" disableElevation sx={{ borderRadius: 6, px: 3 }} onClick={() => {
              copying.current = null
              setError('')
              setTries((n) => n + 1)
            }}>Try again</Button>
            {/* the server's page, not a route of the app's */}
            <Button component="a" href={`/map/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`} sx={{ borderRadius: 6, px: 3 }}>Back to the map</Button>
          </>
        )}
      </Box>
    </Box>
  )
}
