import React, { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from '../router'
import { useTracker } from 'meteor/react-meteor-data'
import { Meteor } from 'meteor/meteor'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../api/common/constants'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import { initialPrompt, createSlateWithAIContent } from '../jotai/atoms'
import SlateLoading from '../components/SlateLoading'
import { goalLink, liveLink } from '../../api/common/first-slate-route.mjs'

// A blank slate: "Create slate" for someone who has answered the first run (or a member), and the first
// run's "Start with an empty slate" (?empty=1), "Browse all boards" (?library=1: the library opens) and a goal's link
// (?goal=presentation: Ask Slatebox opens on that goal's question, first-slate-route.mjs goalLink).
export default function GetStarted() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const library = params.get('library') === '1'
  // /new?live=start or ?live=zoom (growth tick 46): the new slate opens Listen to a call (the canvas's own ?live=)
  const live = liveLink(`?${params.toString()}`)
  // /new?empty=1&goal=presentation (the start page's Make a presentation tile): Ask Slatebox opens on that goal's question
  const goal = goalLink(`?${params.toString()}`)
  const setPrompt = useSetAtom(initialPrompt)
  const setAIContext = useSetAtom(createSlateWithAIContent)
  const loggingIn = useTracker(() => Meteor.loggingIn(), [])
  const creation = useRef(null)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    if (loggingIn) return undefined
    let active = true
    creation.current ||= (async () => {
      if (!Meteor.userId()) await createAnonymousUser()
      const shareId = await Meteor.callAsync(CONSTANTS.methods.slates.generateShareId)
      if (!shareId) throw new Error('Missing share ID')
      return shareId
    })()
    creation.current.then(shareId => {
      if (!active) return
      setPrompt('')
      setAIContext(null)
      const state = goal ? { openGoal: goal } : library ? { openLibrary: true } : null
      navigate(`/canvas/${shareId}${live ? `?live=${live}` : ''}`, { replace: true, ...(state && { state }) })
    }).catch(() => { if (active) setError('Could not open the board. Try again.') })
    return () => { active = false }
  }, [loggingIn, navigate, retry, setPrompt, setAIContext, library, live, goal])

  if (!error) return <Box component="main"><SlateLoading /></Box>
  return <Box component="main" sx={{ minHeight: '100svh', bgcolor: 'background.default', color: 'text.primary', p: 3,
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, textAlign: 'center' }}>
    <Typography role="alert" sx={{ fontSize: 17 }}>{error}</Typography>
    <Button variant="contained" disableElevation sx={{ borderRadius: 6, px: 3 }} onClick={() => {
      creation.current = null
      setError('')
      setRetry(attempt => attempt + 1)
    }}>Try again</Button>
  </Box>

}
