import React, { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from '../router'
import { Meteor } from 'meteor/meteor'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import CONSTANTS from '../../api/common/constants'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import { initialPrompt, createSlateWithAIContent } from '../jotai/atoms'
import SlateLoading from '../components/SlateLoading'
import StartStalled from '../components/StartStalled'
import { madeHere, startWait } from '../../api/client/startWait'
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
  const creation = useRef(null)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState('')
  // a step took too long, twice (start-wait.mjs): Try again shows, and the start goes on waiting under it
  const [stalled, setStalled] = useState(false)

  useEffect(() => {
    let active = true
    const onStalled = () => setStalled(true)
    // Just opened, nothing asked for: My slates leaves the slate out until something is done on it (server/slates-opened).
    // "Add a slate" in a project, a call to listen to and a goal's question ask for one: those always show.
    const opened = !live && !goal && !params.get('projectId')
    // (a sign-in under way is waited for first, in createAnonymousUser)
    creation.current ||= (async () => {
      if (!Meteor.userId()) await createAnonymousUser({ onStalled })
      const shareId = await startWait('share', () => Meteor.callAsync(CONSTANTS.methods.slates.generateShareId, { opened }), { onStalled })
      if (!shareId) throw new Error('Missing share ID')
      madeHere(shareId)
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
  }, [navigate, retry, setPrompt, setAIContext, library, live, goal])

  if (error) return <Box component="main"><StartStalled line={error} onRetry={() => {
    creation.current = null
    setError('')
    setStalled(false)
    setRetry(attempt => attempt + 1)
  }} /></Box>
  return <Box component="main">{stalled ? <StartStalled /> : <SlateLoading />}</Box>
}
