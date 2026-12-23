/* eslint-disable consistent-return */
/* eslint-disable no-restricted-syntax */
/* eslint-disable react/jsx-no-useless-fragment */
/* eslint-disable no-underscore-dangle */
import React, { useEffect, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useAtomValue, useAtom, useSetAtom } from 'jotai'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import { HuddleCalls } from '../../../api/common/models'
import CameraWarning from '../billing/CameraWarning'
import { usePayAction } from '../PayNotice'
import {
  DailyAudio,
  useActiveSpeakerId,
  useAudioTrack,
  useDaily,
  useLocalParticipant,
  useLocalSessionId,
  useParticipantIds,
  useVideoTrack,
} from '@daily-co/daily-react'
import CONSTANTS from '../../../api/common/constants'
import { DOCK_MOVE, HUDDLE_TOP_VAR } from '../../../api/common/corner-dock.mjs'
import { CORNER_FOOT, cornerHint, maySend, seatedPeople } from '../../../api/common/call-corner.mjs'

import {
  slateHuddleType,
  huddleEnabled,
  isHuddlePropertiesOpen,
  listeningForTranscriptionMessages,
  collaborationUsers,
  canManageHuddleTranscription,
  huddleSpeaking,
} from '../../jotai/atoms'

import HuddleProperties from '../HuddleProperties'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import { callTurn, leavePageCall, setJoinedCall } from './daily-call.mjs'
import CallCorner from './CallCorner'

// The slate's huddle once this person has been in one: Daily's call, and its people (CallCorner) and voices while it is
// on. Who is on the slate (people and agents) is the corner's presence pill (CornerPresence): the call keeps a row of its
// own above it, and whoever speaks gets a ring there too. It loads with the first huddle (HuddleIsland), never with the page.
// the server hears that this page left its call (it ends a call nobody is left in)
const tellLeft = (callId) => Meteor.callAsync(CONSTANTS.methods.daily.leave, { callId }).catch(() => {})

// How long someone who is not back yet keeps their place after the call moved to another room.
const BACK_WITHIN = 6000
const micIsOff = (person) => ['off', 'blocked'].includes(person?.tracks?.audio?.state ?? 'off')

export default function CollaborationHuddle({ slate, localCollaborator = null }) {
  const [isHuddleEnabled, setHuddleEnabled] = useAtom(huddleEnabled)
  const setCanTranscribe = useSetAtom(canManageHuddleTranscription)
  const [joinError, setJoinError] = useState('')
  const [notice, setNotice] = useState('')
  // A refusal's way on (Get Pro, top up) beside the message, and what runs again after (design §4.1).
  const [joinAction, setJoinAction] = useState(null)
  const [noticeAction, setNoticeAction] = useState(null)
  const payAction = usePayAction()
  const [cameraAsk, setCameraAsk] = useState(false)
  const wantsCamera = useRef(false)
  // after a top-up from the voice fallback: the camera on again in the same call
  function videoOnAgain(callId) {
    wantsCamera.current = true
    Meteor.callAsync(CONSTANTS.methods.daily.useVideo, { callId }).catch(error => setNotice(error.reason || 'Video is not available for this call.'))
  }
  const [joined, setJoined] = useState(null) // { callId, roomName }
  const slateHuddle = useAtomValue(slateHuddleType)
  // The open call on this slate: its mode, room and notices. Who pays is never sent here.
  const call = useTracker(() => {
    if (!slate?.shareId) return null
    Meteor.subscribe('meter.calls', slate.shareId)
    return HuddleCalls.findOne({ shareId: slate.shareId, state: 'open' })
  }, [slate?.shareId])
  const huddleType = call ? (call.mode === 'video' ? 'video' : 'audio') : slateHuddle
  const currentCollaborators = useAtomValue(collaborationUsers)
  const callObject = useDaily() // Meteor.callObject // useDaily() //useAtom(callObj)

  const [isListening, setListening] = useAtom(listeningForTranscriptionMessages)
  const isTranscribing = useTracker(
    () => Meteor.user()?.profile?.transcribeOnStart
  )

  const [getHuddlePropertyDetails, setHuddlePropertyDetails] = useAtom(
    isHuddlePropertiesOpen
  )

  // The corner's top is kept for the bottom-left corner dock (CanvasCornerDock.jsx), which then stacks above it instead
  // of over it.
  const [tiles, setTiles] = useState(null)
  useLayoutEffect(() => {
    if (!tiles || typeof window === 'undefined') return undefined
    const root = document.documentElement
    let last = ''
    const place = () => {
      const box = tiles.getBoundingClientRect()
      const at = `${Math.round(box.top)}/${window.innerHeight}`
      if (at === last) return
      last = at
      root.style.setProperty(HUDDLE_TOP_VAR, `${Math.max(0, Math.round(window.innerHeight - box.top))}px`)
      window.dispatchEvent(new Event(DOCK_MOVE))
    }
    place()
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
    watch?.observe(tiles)
    // it also moves without changing size: the canvas's foot (Ask Slatebox's sheet), a phone's Undo and Redo
    const moved = typeof MutationObserver === 'function' ? new MutationObserver(place) : null
    moved?.observe(root, { attributes: true, attributeFilter: ['style'] })
    window.addEventListener('resize', place)
    return () => {
      watch?.disconnect()
      moved?.disconnect()
      window.removeEventListener('resize', place)
      root.style.removeProperty(HUDDLE_TOP_VAR)
      window.dispatchEvent(new Event(DOCK_MOVE))
    }
  }, [tiles])

  // release: off the slate (the canvas going), so the microphone and camera stop and the call object goes too
  function endHuddle({ release = false } = {}) {
    setCanTranscribe(false)
    if (isListening) {
      callObject?.stopTranscription()
    }
    // the camera's light goes out with the call: the call object is kept for the next one, its camera is not left on
    if (!release && callObject?.localVideo?.()) callObject.setLocalVideo(false)
    // the call's id is the page's, not this render's: the leave on unmount below sees the one it is in
    leavePageCall({ daily: callObject, tell: tellLeft, release })
    setJoined(null)
    // callObject?.destroy().then(() => {
    // setCallObject(null)
    setListening(false)
    // const currentCollabs = [...currentCollaborators]
    // if (currentCollaborators.length > 0) {

    slate.collab.updateUserData({
      videoParticipantId: null,
    })
  }

  // micOn: this person's microphone as it was, when the call only moved to another room. A room's own rule (start muted, or
  // not) is for joining: it never turns on a microphone they had turned off, nor off one they were speaking into.
  async function provisionAndJoinRoom({ micOn = null } = {}) {
    if (slate) {
      // the page may leave (off the slate, the huddle off) while this is on its way: then it does not join after all
      const mine = callTurn()
      const { url, token, canTranscribe, callId, starterNotice, starter, voiceFallback } = await Meteor.callAsync(CONSTANTS.methods.daily.join, { shareId: slate.shareId })
      if (callTurn() !== mine) { tellLeft(callId); return }
      setJoinedCall(callId)
      const joinResult = await callObject.join({ url, token, ...(micOn !== null && { startAudioOff: !micOn }) })
      if (callTurn() !== mine) { leavePageCall({ daily: callObject, tell: tellLeft }); return }
      if (micOn !== null && callObject.localAudio() !== micOn) callObject.setLocalAudio(micOn)
      setJoined({ callId, url, starter: Boolean(starter) })
      if (starterNotice) {
        setNotice(starterNotice)
        // video fell back to voice: a top-up turns it on, then the camera goes on again
        setNoticeAction(voiceFallback ? payAction({ code: 'video-stage', reason: starterNotice }, { from: 'call', retry: () => videoOnAgain(callId) }) : null)
      }
      setCanTranscribe(canTranscribe)

      // will notify all that the user has joined
      slate.collab?.updateUserData({
        videoParticipantId: joinResult?.local.session_id,
      })

      if (canTranscribe && isTranscribing && !isListening) {
        callObject.startTranscription({
          model: 'nova-2',
          endpointing: 1500,
          punctuate: true,
        })
        setListening(true)
      }
      return true
    }
  }

  // One join per call: a call that turns to video, or back to voice, moves to another room, and only the effect after
  // this one follows it there (a second join of its own would put the room's rule over this person's microphone).
  const inCallWith = useRef(null)
  useEffect(() => {
    if (isHuddleEnabled && callObject) {
      if (inCallWith.current === callObject) return
      inCallWith.current = callObject
      setJoinError('')
      provisionAndJoinRoom().catch((error) => {
        setHuddleEnabled(false)
        setJoinError(error.reason || 'The call could not be opened.')
        // no Pro, calls used up, a low balance: the pay sheet in place, then join again
        setJoinAction(payAction(error, { from: 'call', retry: () => setHuddleEnabled(true) }))
      })
    } else if (callObject && !isHuddleEnabled) {
      inCallWith.current = null
      endHuddle()
    }
  }, [isHuddleEnabled, callObject])

  // The call moved rooms (video ran out, or someone turned a camera on): follow it.
  useEffect(() => {
    if (!isHuddleEnabled || !callObject || !joined || !call || call._id !== joined.callId) return
    if (!call.roomName || joined.url?.endsWith('/' + call.roomName)) return
    const toVoice = call.mode === 'voice'
    const micOn = Boolean(callObject.localAudio())
    // everybody keeps their circle and their place while the room changes
    setMoving({ micOff: !micOn })
    const there = Object.values(callObject.participants())
    setStill(peopleNow.current.map((person) => ({ ...person, micOff: micIsOff(there.find((one) => one.session_id === person.id)) })))
    ;(async () => {
      const mine = callTurn()
      await callObject.leave()
      // left while the call was moving: not joined again, and no camera goes on after that
      if (callTurn() !== mine || !(await provisionAndJoinRoom({ micOn }))) { wantsCamera.current = false; setMoving(null); return }
      // Daily's first word on this person's own microphone in the new room takes a moment
      setTimeout(() => setMoving(null), 600)
      if (toVoice) {
        setNotice('Video for this month is used up, so the call carries on as voice.')
        // the person who started the call (and pays for it) can top up for video
        setNoticeAction(joined.starter ? payAction({ code: 'video-stage', reason: 'Video for this month is used up.' }, { from: 'call', retry: () => videoOnAgain(joined.callId) }) : null)
      }
      else if (wantsCamera.current) callObject.setLocalVideo(true)
      wantsCamera.current = false
    })().catch(error => { setMoving(null); setJoinError(error.reason || 'The call could not be opened.') })
  }, [call?.roomName, joined?.url])

  // The call is about to end: say why, once.
  useEffect(() => {
    if (!isHuddleEnabled || !call?.warning) return
    setNotice(call.warning === 'alone'
      ? 'This call ends in 2 minutes because nobody else is here.'
      : `This call ends in 2 minutes. ${call.starterName}'s included calls for this month are used up.`)
    // the starter can top up to keep it going (the meter's next tick sees the balance)
    setNoticeAction(call.warning !== 'alone' && joined?.starter ? payAction({ code: 'calls-month', reason: 'Your included calls for this month are used up.' }, { from: 'call' }) : null)
  }, [call?.warning])

  // The call ended while this browser was in it.
  useEffect(() => {
    if (isHuddleEnabled && joined && !call) setHuddleEnabled(false)
  }, [Boolean(call)])

  const turnOnCamera = async () => {
    setCameraAsk(false)
    wantsCamera.current = true
    try {
      await Meteor.callAsync(CONSTANTS.methods.daily.useVideo, { callId: joined.callId })
    } catch (error) {
      setNotice(error.reason || 'Video is not available for this call.')
      // the starter's refusal (no Pro, video used up, a low balance): top up, then video on again
      setNoticeAction(payAction(error, { from: 'call', retry: () => turnOnCamera() }))
    }
  }

  const handlePlayFailed = useCallback((e) => {
    console.error(
      `Failed to play ${e.type} for ${e.sessionId}. Audio tag: ${e.target}.`
    )
  }, [])

  const activeSpeakerId = useActiveSpeakerId()

  const participantIds = useParticipantIds()

  // The people of the call, in a steady order: this person first (before the call has let them in, too).
  const localId = useLocalSessionId()
  const [moving, setMoving] = useState(null) // { micOff } while the call goes from one room to the next
  const [still, setStill] = useState([]) // who was in the call when it moved, until they are back
  const order = useRef([])
  // the color they have on this slate: by their seat in the call, else by their name
  const colorOf = useCallback((id, name) => (currentCollaborators.find((person) => person.callIds?.includes(id)) ?? currentCollaborators.find((person) => person.userName === name))?.color, [currentCollaborators])
  const people = useMemo(() => {
    const there = Object.values(callObject?.participants?.() || {})
    const seen = new Set()
    const now = participantIds.map((id) => {
      const person = there.find((one) => one.session_id === id)
      const you = id === localId
      // someone's seat keeps its name from one room to the next; the same account twice (two tabs) is two people here
      const seat = you ? 'you' : person?.user_id || id
      const key = seen.has(seat) ? `${seat}:${id}` : seat
      seen.add(key)
      const name = person?.user_name || 'Guest'
      return { id, key, you, name, color: you ? localCollaborator?.color : colorOf(id, name), micOff: micIsOff(person) }
    })
    if (!now.some((person) => person.you)) now.unshift({ id: '', key: 'you', you: true, name: 'You', color: localCollaborator?.color, micOff: true })
    return seatedPeople({ order: order.current, now, still })
  }, [participantIds, localId, callObject, colorOf, localCollaborator?.color, still])
  const peopleNow = useRef(people)
  useEffect(() => { peopleNow.current = people })
  useEffect(() => {
    if (moving || !still.length) return undefined
    const back = setTimeout(() => setStill([]), BACK_WITHIN)
    return () => clearTimeout(back)
  }, [moving, still])
  // a new call: a new row
  useEffect(() => { if (!isHuddleEnabled) { order.current = []; setStill([]); setMoving(null) } }, [isHuddleEnabled])

  // This person's own microphone and camera, and the one line about them.
  const local = useLocalParticipant()
  const audio = useAudioTrack(localId)
  const videoTrack = useVideoTrack(localId)
  const micOff = moving ? moving.micOff : audio.isOff
  const video = huddleType === 'video'
  const camOff = !video || videoTrack.isOff
  const talk = maySend(local?.permissions, 'audio')
  const [micWasOn, setMicWasOn] = useState(null) // the call this person's microphone has been on in
  const [closedHints, setClosedHints] = useState([])
  useEffect(() => { if (joined && !micOff) setMicWasOn(joined.callId) }, [joined, micOff])
  // the first moment in a call says nothing yet about a microphone that is just starting
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    if (!joined?.callId) { setSettled(false); return undefined }
    const later = setTimeout(() => setSettled(true), 800)
    return () => clearTimeout(later)
  }, [joined?.callId])
  useEffect(() => { setClosedHints([]) }, [joined?.callId])
  const hint = Boolean(joined) && !settled ? null : cornerHint({ joined: Boolean(joined), canTalk: talk, micOff, micBlocked: !moving && audio.state === 'blocked', micWasOn: Boolean(joined) && micWasOn === joined.callId, closed: closedHints })
  const pressCamera = () => {
    if (moving) return
    // one camera makes a voice call a video call for everybody: asked first (CameraWarning)
    if (!video) setCameraAsk(true)
    else callObject.setLocalVideo(camOff)
  }

  // Whoever speaks gets a ring on their avatar in the corner's people group.
  const setSpeaking = useSetAtom(huddleSpeaking)
  useEffect(() => {
    const speaker = isHuddleEnabled && activeSpeakerId ? callObject?.participants?.()?.[activeSpeakerId] ?? Object.values(callObject?.participants?.() || {}).find((p) => p.session_id === activeSpeakerId) : null
    setSpeaking(speaker ? (speaker.local ? { you: true } : { name: speaker.user_name || '' }) : null)
  }, [activeSpeakerId, isHuddleEnabled, callObject, setSpeaking])
  useEffect(() => () => setSpeaking(null), [setSpeaking])

  // always leave the huddle when CollaborationUsers is left, and let go of the camera and microphone
  useEffect(
    () => () => {
      endHuddle({ release: true })
    },
    []
  )

  return (
    <>
      <Snackbar open={Boolean(notice)} autoHideDuration={noticeAction ? 30000 : 12000} onClose={() => { setNotice(''); setNoticeAction(null) }}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        <Alert severity="info" onClose={() => { setNotice(''); setNoticeAction(null) }}
          action={noticeAction && <Button color="inherit" size="small" onClick={() => { setNotice(''); setNoticeAction(null); noticeAction.run() }}>{noticeAction.label}</Button>}>{notice}</Alert>
      </Snackbar>
      <CameraWarning open={cameraAsk} starterName={call?.starterName} metered={Boolean(Meteor.settings.public.metered)} onConfirm={turnOnCamera} onCancel={() => setCameraAsk(false)} />
      <Snackbar open={Boolean(joinError)} autoHideDuration={joinAction ? 30000 : 10000} onClose={() => { setJoinError(''); setJoinAction(null) }}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        <Alert severity="warning" onClose={() => { setJoinError(''); setJoinAction(null) }}
          action={joinAction && <Button color="inherit" size="small" onClick={() => { setJoinError(''); setJoinAction(null); joinAction.run() }}>{joinAction.label}</Button>}>{joinError}</Alert>
      </Snackbar>
      {(currentCollaborators.length > 0 || isHuddleEnabled) && (
        <>
          {/* The call, while it is on: a corner of its own above the presence pill. */}
          {isHuddleEnabled && huddleType && (
            <Box
              ref={setTiles}
              component="section"
              aria-label="Huddle"
              data-canvas-chrome=""
              // Over the canvas, only the people and their buttons take the pointer: the empty room between and beside
              // them leaves the notes under it to be held and dragged.
              sx={{ position: 'fixed', left: 16, bottom: CORNER_FOOT, zIndex: 1100, pointerEvents: 'none' }}
            >
              <CallCorner
                at={tiles}
                people={people}
                speakingId={activeSpeakerId}
                video={video}
                steady={moving}
                hint={hint}
                me={{
                  joined: Boolean(joined),
                  talk,
                  voice: !video,
                  micOff,
                  camOff,
                  onMic: () => { if (!moving) callObject.setLocalAudio(micOff) },
                  onCamera: pressCamera,
                  onLeave: () => setHuddleEnabled(false),
                  onSettings: () => setHuddlePropertyDetails({ open: true }),
                  onCloseHint: () => setClosedHints((was) => [...was, hint?.kind]),
                }}
                listen={joined ? ({ compact }) => <EnterpriseSlot name="huddle.live" slate={slate} compact={compact} /> : null}
              />
            </Box>
          )}
          <DailyAudio onPlayFailed={handlePlayFailed} />
          <HuddleProperties
            slate={slate}
            open={getHuddlePropertyDetails.open}
            audioOnly={!video}
            onClose={() => setHuddlePropertyDetails({ open: false })}
          />
        </>
      )}
    </>
  )
}
