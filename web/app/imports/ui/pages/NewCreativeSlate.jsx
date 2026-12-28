import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useTracker } from 'meteor/react-meteor-data'
import { useSetAtom } from 'jotai'
import { Link, useLocation, useNavigate, useParams } from '../router'
import { PHONE_GATE_COPY, openMadeSlateEditing } from '../common/phoneView.mjs'
import usePhoneView from '../common/usePhoneView'
import PhoneViewGate from '../components/PhoneViewGate'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { readWorkshopFragment } from '../../api/common/portableWorkshopSlate.mjs'
import { createBudgetWorkshop, encodeWorkshopFragment } from 'slateboxjs/workshops/model'
import { rememberLegacyWorkshop, readStoredWorkshop } from '../../api/common/legacy-workshop-entry.mjs'
import { mapFromQuestion } from '../../api/common/map-direct-edits.mjs'
import { readCreationBrief } from '../../api/common/native-diagram-brief.mjs'
import { briefTalkWords } from '../../api/common/brief-talk.mjs'
import { fromOurPages, takeOwnBrief } from '../../api/common/from-our-pages.mjs'
import { LANDING } from '../../api/client/landing.mjs'
import CONSTANTS from '../../api/common/constants'
import { readTeamMapBrief, workshopFromTeamBrief } from '../../api/common/team-map-brief.mjs'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import { guestRefusal } from '../../api/common/guest-refusal.mjs'
import { creativeSlates, nativeSlateStarters } from '../../api/common/creativeSlates.mjs'
import { BOARD_SAMPLES, boardInLink, loadBoardRoute } from '../../api/common/board-routes.mjs'
import { readBuildHash } from '../components/library/build/buildTurns.mjs'
import libraryApi from '../../api/client/library'
import { globalMessage } from '../jotai/atoms'

/**
 * `/new#build` and `/new#build=<itemId>` (library spec §4.1): a builder slate, from scratch or a copy of a
 * component to change, made by library.branch (a visitor becomes a guest first). The canvas opens with Ask
 * Slatebox in build mode. The request is made once per link, even when the page renders again.
 */
const builders = new Map()
function OpenBuilder({ itemId }) {
  const navigate = useNavigate()
  const tell = useSetAtom(globalMessage)
  const loggingIn = useTracker(() => Meteor.loggingIn(), [])
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (loggingIn) return undefined
    let active = true
    setError('')
    const key = itemId + ':' + retry
    if (!builders.has(key)) builders.set(key, libraryApi.branch({ itemId }))
    builders.get(key).then(made => {
        if (!active) return
        if (made.warnings) import('../components/library/gallery/galleryCopy.mjs').then(({ tellOfCopy }) => tellOfCopy(made, tell), () => {})
        navigate('/canvas/' + made.shareId, { replace: true })
      })
      .catch(err => { builders.delete(key); if (active) setError(err?.reason || 'Could not start building. Try again.') })
    return () => { active = false }
  }, [itemId, loggingIn, retry, navigate, tell])
  return <Box component="main" sx={{ p: 4 }}>
    {error ? <><Typography role="alert">{error}</Typography>
      <Button onClick={() => setRetry(n => n + 1)}>Try again</Button> <Button component={Link} to="/new#build">Start from scratch</Button></>
      : <Typography role="status">{itemId === 'new' ? 'Opening a new smart component…' : 'Opening your copy to change…'}</Typography>}
  </Box>
}

/**
 * `/new#brief=<plain words>` (brief-talk.mjs briefTalkWords): the start conversation, as if the words were typed
 * on /new. firstSlate.open makes the slate (empty, named after their words, nothing metered); the canvas opens Ask
 * Slatebox, which sends the words as the first message at once (useStartTalk), so the agent answers within seconds and
 * builds a preview to keep. The same link opened again in this tab (a reload) names the same request: one slate.
 * With the switch off on the server, the brief draws as before (onOff).
 */
const talks = new Map()
function OpenBriefTalk({ words, onOff }) {
  const navigate = useNavigate()
  const loggingIn = useTracker(() => Meteor.loggingIn(), [])
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (loggingIn) return undefined
    let active = true
    setError('')
    const key = `${words}\u0000${retry}`
    if (!talks.has(key)) {
      const previous = window.history.state || {}
      const id = previous.briefTalk?.key === key ? previous.briefTalk.id : Random.id()
      window.history.replaceState({ ...previous, briefTalk: { key, id } }, '')
      // Decide ONCE, as the link is opened, whether these words run at once. Yes only when the app itself asked for them
      // (onNewSlate's one-time mark) or the person came from one of our own pages — never from the app's own origin,
      // where a note on a stranger's slate could link here. Frozen into the slate's startTalk.waits, so reopening it
      // later from a trusted page cannot start a stranger's words.
      const waits = !(takeOwnBrief(words) || fromOurPages(LANDING.referrer, {
        sites: [Meteor.settings?.public?.marketingOrigin].filter(Boolean),
        own: [window.location.origin, Meteor.settings?.public?.baseUrl].filter(Boolean),
      }))
      talks.set(key, (async () => {
        if (!Meteor.userId()) await createAnonymousUser()
        return Meteor.callAsync(CONSTANTS.methods.firstSlate.open, { text: words, via: 'brief', requestId: id, waits })
      })())
    }
    talks.get(key).then(shareId => {
      if (!active) return
      // made here: on a phone it opens editing (phoneView.mjs)
      openMadeSlateEditing(shareId)
      navigate('/canvas/' + shareId, { replace: true })
    }).catch(failure => {
      talks.delete(key)
      if (!active) return
      if (failure?.error === 'turned-off') onOff()
      else setError(guestRefusal(failure) || failure?.reason || 'Could not open this slate. Try again.')
    })
    return () => { active = false }
  }, [words, loggingIn, retry, navigate, onOff])
  return <Box component="main" sx={{ p: 4 }}>
    {error ? <><Typography role="alert">{error}</Typography>
      <Button onClick={() => setRetry(n => n + 1)}>Try again</Button></>
      : <Typography role="status">Opening Ask Slatebox with your brief…</Typography>}
  </Box>
}

export default function NewCreativeSlate(props) {
  const { fromBrief } = props
  const { hash } = useLocation()
  const { creativeKind } = useParams()
  // A creative slate (its own full-screen editor, creativeSlates.mjs) is made on a larger screen: on a phone, the
  // note instead, before any guest is made. Starters and boards open on a phone (phoneView.mjs, 2026-12-03).
  const phone = usePhoneView()
  const build = fromBrief ? readBuildHash(hash) : null
  // A brief in plain words is talked through first (owner 2026-12-02), its words the first message and never a note (2026-12-26).
  const [drawBrief, setDrawBrief] = useState(false)
  const onOff = useCallback(() => setDrawBrief(true), [])
  const talkWords = fromBrief && !build && !drawBrief ? briefTalkWords(hash, { textTalk: Meteor.settings.public?.start?.textTalk === true }) : ''
  if (phone && !fromBrief && creativeSlates.has(creativeKind)) return <PhoneViewGate line={PHONE_GATE_COPY.kindLine} />
  if (build) return <OpenBuilder itemId={build.itemId} />
  if (talkWords) return <OpenBriefTalk words={talkWords} onOff={onOff} />
  return <NewSlateFromRoute {...props} />
}

function NewSlateFromRoute({fromBrief = false}) {
  const { creativeKind: legacyKind } = useParams()
  const { search, hash, state } = useLocation()
  const creation = useMemo(() => {
    if (!fromBrief) return null
    try { return readCreationBrief(hash) } catch (error) { return {error:error.message} }
  }, [fromBrief, hash])
  const routeKind = fromBrief ? (creation?.play ? 'map' : 'diagram') : legacyKind
  const newMap = routeKind === 'map'
  const pilotBudget = routeKind === 'pilot-budget'
  const boardRoute = Object.hasOwn(BOARD_SAMPLES, routeKind ?? '') ? routeKind : null
  const creativeKind = newMap || pilotBudget || boardRoute ? 'workshop' : routeKind
  // A business board's rules load before its model is read (they are not in the model a plain slate loads).
  const needsRules = Boolean(boardRoute || (creativeKind === 'workshop' && hash && boardInLink(hash)))
  const [rules, setRules] = useState(null)
  useEffect(() => {
    if (!needsRules || rules) return undefined
    let gone = false
    // The board's rules and its rulebook's module (board-routes.mjs), before its model is read.
    loadBoardRoute(boardRoute)
      .then(loaded => { if (!gone) setRules(loaded) }).catch(() => { if (!gone) setError('Could not open this slate.') })
    return () => { gone = true }
  }, [needsRules, rules, boardRoute])
  const waiting = needsRules && !rules
  const starterMap = useMemo(() => {
    if (creation?.play) {
      try {
        const words = creation.brief.replaceAll('->', '→').replace(/\s+/g, ' ')
        const workshop = words.length <= 160 ? workshopFromTeamBrief(words) : mapFromQuestion(words)
        return { fragment: encodeWorkshopFragment(workshop), brief: creation.brief }
      }
      catch { return {invalid:true} }
    }
    if (pilotBudget) return hash ? { invalid: true } : { fragment: encodeWorkshopFragment(createBudgetWorkshop()) }
    if (boardRoute) return hash ? { invalid: true } : rules ? { fragment: encodeWorkshopFragment(rules[BOARD_SAMPLES[boardRoute]]()) } : null
    if (!newMap) return null
    try { return readTeamMapBrief(hash) } catch { return { invalid: true } }
  }, [newMap, pilotBudget, boardRoute, rules, hash, creation])
  const starter = nativeSlateStarters.get(creativeKind)
  const readsFragment = Boolean(starter?.readFragment || creativeKind === 'workshop')
  const localWorkshop = creativeKind === 'workshop' && !newMap && !pilotBudget && !boardRoute && !hash && typeof state?.localWorkshop === 'string'
  const data = localWorkshop ? state.localWorkshop : starterMap?.fragment ?? (readsFragment ? hash : starter ? '' : search)
  const navigate = useNavigate()
  const loggingIn = useTracker(() => Meteor.loggingIn(), [])
  const request = useRef(null)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState('')
  const title = creativeSlates.get(creativeKind)?.title ?? starter?.source.options.name
  const invalidLink = useMemo(() => {
    if (waiting) return false
    if (creation?.error || starterMap?.invalid) return true
    const read = localWorkshop ? readStoredWorkshop : starter?.readFragment ?? (creativeKind === 'workshop' ? readWorkshopFragment : null)
    if (!read) return false
    try { read(data); return false }
    catch { return true }
  }, [creativeKind, data, starter, hash, starterMap, localWorkshop, creation, waiting])
  useEffect(() => {
    if (!title || loggingIn || invalidLink || waiting) return undefined
    let active = true
    setError('')
    const key = creativeKind + data
    if (request.current?.key !== key) {
      const previous = window.history.state || {}
      const id = previous.creativeRequest?.key === key ? previous.creativeRequest.id : Random.id()
      window.history.replaceState({ ...previous, creativeRequest: { key, id } }, '')
      const promise = (async () => {
        if (!Meteor.userId()) await createAnonymousUser()
        return Meteor.callAsync('creativeSlates.create', creativeKind, data, id)
      })()
      request.current = { key, promise }
    }
    request.current.promise.then(shareId => {
      if (!active) return
      if (state?.legacyWorkshop) {
        try { rememberLegacyWorkshop({source:state.legacyWorkshop,data,shareId,owner:Meteor.userId(),storage:sessionStorage}) } catch { /* The original draft and new slate remain available. */ }
      }
      const budgetBrief = creation?.source === 'pilot-budget' && creation.brief
      const opening = starterMap?.brief || budgetBrief
      if (opening && Meteor.userId()) {
        const historyKey = (budgetBrief ? 'slatebox-workshop-studio:' : 'slatebox-map-studio:') + Meteor.userId() + ':' + shareId
        try {
          if (!localStorage.getItem(historyKey)) localStorage.setItem(historyKey, JSON.stringify([
            { role: 'user', content: opening },
            { role: 'assistant', content: budgetBrief ? 'Move an allocation to compare what the team can fund.' : opening.includes('→') ? 'The steps are connected. What should happen if someone takes a different path?' : 'Which two paths should your team be able to take? You can write both choices in one message, like “Approve now or request a review”.' },
          ]))
        } catch { /* The drawing is saved independently of the local conversation. */ }
      }
      // made here: on a phone it opens editing (phoneView.mjs)
      openMadeSlateEditing(shareId)
      navigate('/canvas/' + shareId, { replace: true })
    }).catch(failure => { if (active) setError(guestRefusal(failure) || 'Could not open this slate.') })
    return () => { active = false }
  }, [creativeKind, title, data, invalidLink, loggingIn, navigate, retry, starterMap, state, creation, waiting])

  return <Box component="main" sx={{ p: 4 }}>
    {!title ? <><Typography>That slate could not be found.</Typography><Button component={Link} to="/start">Start a slate</Button></> :
      invalidLink && fromBrief ? <><Typography role="alert">{creation?.error || 'This brief could not be opened. Check the question and try again.'}</Typography><Button component={Link} to="/new">Create slate</Button></> :
      invalidLink && newMap ? <><Typography role="alert">This brief could not be opened. Use up to 160 plain-text characters, or a path of two to five distinct steps.</Typography>
        <Button component={Link} to="/new">Create slate</Button></> :
      invalidLink && starter ? <><Typography role="alert">{creativeKind === 'incident-timeline' ? 'This timeline link contains invalid notes.' : 'This slate link contains invalid notes.'}</Typography>
        <Button component={Link} to={'/new/' + creativeKind}>{creativeKind === 'incident-timeline' ? 'Open the original timeline' : 'Open the original slate'}</Button></> :
      invalidLink ? <><Typography role="alert">This workshop link is incomplete or contains an invalid model.</Typography>
        <Button component={Link} to="/workshops">Open the workshop builder</Button></> :
      error ? <><Typography role="alert">{error}</Typography><Button onClick={() => {
        request.current = null
        setError('')
        setRetry(previous => previous + 1)
      }}>Try again</Button></> : <Typography role="status">Opening your {title.toLowerCase()}…</Typography>}
  </Box>
}
