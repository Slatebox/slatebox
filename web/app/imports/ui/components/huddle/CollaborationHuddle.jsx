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
import { CALL_LAYER, callSaid, CORNER_FOOT, CORNER_WORDS, cornerHint, maySend, seatedPeople, SLIM_LEFT, slimFoot } from '../../../api/common/call-corner.mjs'
import { shownBox } from '../../../api/client/shown-box.mjs'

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
import useCornerRoom from './useCornerRoom'
import useWordsInSight from './useWordsInSight'

// The slate's huddle once this person has been in one: Daily's call, and its people (CallCorner) and voices while it is
// on. Who is on the slate (people and agents) is the corner's presence pill (CornerPresence): the call keeps a row of its
// own above it, and whoever speaks gets a ring there too. It loads with the first huddle (HuddleIsland), never with the page.
// the server hears that this page left its call (it ends a call nobody is left in)
const tellLeft = (callId) => Meteor.callAsync(CONSTANTS.methods.daily.leave, { callId }).catch(() => {})

// How long someone who is not back yet keeps their place after the call moved to another room.
const BACK_WITHIN = 6000
// How long a call just joined may take to reach this page.
const HEARD_WITHIN = 8000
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
  // This person said yes to their camera, and the call has yet to turn to video: it goes on once they are in that room.
  // One yes is for one answer: a refusal, an error or leaving takes it back, so nobody's camera goes on later by itself.
  const wantsCamera = useRef(false)
  const askingVideo = useRef(false) // the server has yet to answer it
  // The camera's button while the call is between two rooms: pressed (or a yes) there, the camera goes on in the next one.
  const [cameraComing, setCameraComing] = useState(false)
  const want = (yes) => { wantsCamera.current = yes; setCameraComing(yes) }
  const [cameraPressed, setCameraPressed] = useState(false) // they asked for their camera in this call
  const [joined, setJoined] = useState(null) // { callId, url, starter }
  const slateHuddle = useAtomValue(slateHuddleType)
  const [moving, setMoving] = useState(null) // { micOff } while the call goes from one room to the next
  const [still, setStill] = useState([]) // who was in the call when it moved, until they are back
  // The open call on this slate: its mode, room and notices. Who pays is never sent here.
  const call = useTracker(() => {
    if (!slate?.shareId) return null
    Meteor.subscribe('meter.calls', slate.shareId)
    return HuddleCalls.findOne({ shareId: slate.shareId, state: 'open' })
  }, [slate?.shareId])
  // the call and this page's place in it as they are now, for what answers later than the render that asked
  const callNow = useRef({})
  callNow.current = { call, joined }
  const isVideoNow = (callId) => callNow.current.call?._id === callId && callNow.current.call.mode === 'video'
  const inVideoRoom = () => {
    const { call: now, joined: here } = callNow.current
    return Boolean(here) && isVideoNow(here.callId) && Boolean(here.url?.endsWith('/' + now.roomName))
  }
  /** This person's camera, after their yes: at once in a video call, else as soon as the call has turned to one. */
  async function cameraOn(callId, refused) {
    setCameraPressed(true)
    // somebody else turned the call to video while the question stood open
    if (inVideoRoom()) { callObject.setLocalVideo(true); return }
    want(true)
    if (isVideoNow(callId)) return // on its way there: the move turns the camera on
    askingVideo.current = true
    try {
      await Meteor.callAsync(CONSTANTS.methods.daily.useVideo, { callId })
    } catch (error) {
      // two said yes at once and the other one's answer won: the call is video, which is what this person asked for
      if (isVideoNow(callId) && error.error !== 'huddle-forbidden') return
      want(false)
      refused(error)
    } finally { askingVideo.current = false }
  }
  // after a top-up from the voice fallback: the camera on again in the same call
  const videoOnAgain = (callId) => cameraOn(callId, (error) => setNotice(callSaid(error, 'Video is not available for this call.')))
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
  const room = useCornerRoom(tiles)
  const waits = useWordsInSight(slate, tiles)
  useLayoutEffect(() => {
    if (!tiles || typeof window === 'undefined') return undefined
    const root = document.documentElement
    let last = ''
    const place = () => {
      // hidden (0 by 0 at the window's top), the row takes no room: the dock would go off the top of the screen
      const box = shownBox(tiles)
      const at = box ? `${Math.round(box.top)}/${Math.round(box.right)}/${window.innerHeight}` : 'hidden'
      if (at === last) return
      last = at
      if (box) root.style.setProperty(HUDDLE_TOP_VAR, `${Math.max(0, Math.round(window.innerHeight - box.top))}px`)
      else root.style.removeProperty(HUDDLE_TOP_VAR)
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
  }, [tiles, room.small, room.column, room.pill])

  // release: off the slate (the canvas going), so the microphone and camera stop and the call object goes too
  function endHuddle({ release = false } = {}) {
    setCanTranscribe(false)
    want(false)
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
        setJoinError(callSaid(error, 'The call could not be opened.'))
        // no Pro, calls used up, a low balance: the pay sheet in place, then join again
        setJoinAction(payAction(error, { from: 'call', retry: () => setHuddleEnabled(true) }))
      })
    } else if (callObject && !isHuddleEnabled) {
      inCallWith.current = null
      endHuddle()
    }
  }, [isHuddleEnabled, callObject])

  // What every microphone was in the last room this page was in: the old room can close before the page hears of the new
  // one, and then the call object knows nobody any more. Until the new room is known everybody keeps their circle as it was.
  const micsHeard = useRef(new Map()) // session id → the microphone is off
  const myMic = useRef(false)
  const here = useRef({})
  here.current = { on: isHuddleEnabled, joined, moving }
  useEffect(() => {
    if (!callObject) return undefined
    const hear = ({ participant }) => {
      if (!participant) return
      micsHeard.current.set(participant.session_id, micIsOff(participant))
      if (participant.local) myMic.current = !micIsOff(participant)
    }
    const hearAll = () => { micsHeard.current.clear(); Object.values(callObject.participants()).forEach((participant) => hear({ participant })) }
    let wait = null
    const roomGone = () => {
      if (!here.current.on || !here.current.joined || here.current.moving) return
      const held = { micOff: !myMic.current }
      const as = peopleNow.current.map((person) => ({ ...person, micOff: person.you ? held.micOff : micsHeard.current.get(person.id) ?? person.micOff }))
      setMoving(held)
      setStill(as)
      // no new room after all
      wait = setTimeout(() => { setMoving((was) => (was === held ? null : was)); setStill((was) => (was === as ? [] : was)) }, BACK_WITHIN)
    }
    const events = [['joined-meeting', hearAll], ['participant-joined', hear], ['participant-updated', hear], ['left-meeting', roomGone]]
    for (const [name, run] of events) callObject.on(name, run)
    return () => { clearTimeout(wait); for (const [name, run] of events) callObject.off(name, run) }
  }, [callObject])

  // The call moved rooms (video ran out, or someone turned a camera on): follow it.
  useEffect(() => {
    if (!isHuddleEnabled || !callObject || !joined || !call || call._id !== joined.callId) return
    if (!call.roomName || joined.url?.endsWith('/' + call.roomName)) return
    const toVoice = call.mode === 'voice'
    const inRoom = callObject.meetingState() === 'joined-meeting'
    const micOn = inRoom ? Boolean(callObject.localAudio()) : myMic.current
    // everybody keeps their circle and their place while the room changes (already so where the old room closed first: roomGone)
    setMoving({ micOff: !micOn })
    here.current.moving = true
    const there = Object.values(callObject.participants())
    if (inRoom) setStill(peopleNow.current.map((person) => ({ ...person, micOff: micIsOff(there.find((one) => one.session_id === person.id)) })))
    ;(async () => {
      const mine = callTurn()
      // the video has run out: this person's camera goes off here, not whenever the call lets go of it
      if (toVoice) callObject.setLocalVideo(false)
      await callObject.leave()
      // left while the call was moving: not joined again, and no camera goes on after that
      if (callTurn() !== mine || !(await provisionAndJoinRoom({ micOn }))) { want(false); setMoving(null); return }
      // Daily's first word on this person's own microphone in the new room takes a moment
      setTimeout(() => setMoving(null), 600)
      if (toVoice) {
        setNotice('Video for this month is used up, so the call carries on as voice.')
        // the person who started the call (and pays for it) can top up for video
        setNoticeAction(joined.starter ? payAction({ code: 'video-stage', reason: 'Video for this month is used up.' }, { from: 'call', retry: () => videoOnAgain(joined.callId) }) : null)
      }
      else if (wantsCamera.current) callObject.setLocalVideo(true)
      want(false)
    })().catch(error => { want(false); setMoving(null); setJoinError(callSaid(error, 'The call could not be opened.')) })
  }, [call?.roomName, joined?.url])

  // Everybody is where the call goes on: a camera press nothing answered on the way is answered now, never lost.
  const wasMoving = useRef(false)
  useEffect(() => {
    const landed = wasMoving.current && !moving
    wasMoving.current = Boolean(moving)
    if (!landed || !wantsCamera.current || askingVideo.current) return
    want(false)
    if (inVideoRoom() && callObject.meetingState() === 'joined-meeting') callObject.setLocalVideo(true)
    else if (callNow.current.joined) setNotice((was) => was || CORNER_WORDS.cameraAgain)
  }, [moving])

  // The call is about to end: say why, once.
  useEffect(() => {
    if (!isHuddleEnabled || !call?.warning) return
    setNotice(call.warning === 'alone'
      ? 'This call ends in 2 minutes because nobody else is here.'
      : `This call ends in 2 minutes. ${call.starterName}'s included calls for this month are used up.`)
    // the starter can top up to keep it going (the meter's next tick sees the balance)
    setNoticeAction(call.warning !== 'alone' && joined?.starter ? payAction({ code: 'calls-month', reason: 'Your included calls for this month are used up.' }, { from: 'call' }) : null)
  }, [call?.warning])

  // The call ended while this browser was in it: it leaves and says so, also when it ended just as this person came back to
  // it, and they stood there alone. (A call just joined may take a moment to be heard of here.)
  const heardOf = useRef(null)
  useEffect(() => {
    if (!isHuddleEnabled || !joined) return undefined
    if (call?._id === joined.callId) { heardOf.current = joined.callId; return undefined }
    const over = setTimeout(() => { setNotice(CORNER_WORDS.over); setNoticeAction(null); setHuddleEnabled(false) }, heardOf.current === joined.callId ? 0 : HEARD_WITHIN)
    return () => clearTimeout(over)
  }, [isHuddleEnabled, joined?.callId, call?._id])

  const turnOnCamera = async () => {
    setCameraAsk(false)
    const callId = callNow.current.joined?.callId
    if (!callId) return
    await cameraOn(callId, (error) => {
      setNotice(callSaid(error, 'Video is not available for this call.'))
      // the starter's refusal (no Pro, video used up, a low balance): top up, then video on again
      setNoticeAction(payAction(error, { from: 'call', retry: () => turnOnCamera() }))
    })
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
  // a new call: a new row, and no question left from the last one
  useEffect(() => { if (!isHuddleEnabled) { order.current = []; setStill([]); setMoving(null); setCameraAsk(false) } }, [isHuddleEnabled])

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
  // who leaves and comes back joins muted again, and is told again
  useEffect(() => {
    if (!joined) { setMicWasOn(null); setCameraPressed(false) } else if (!micOff) setMicWasOn(joined.callId)
  }, [joined, micOff])
  // the first moment in a call says nothing yet about a microphone that is just starting
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    if (!joined?.callId) { setSettled(false); return undefined }
    const later = setTimeout(() => setSettled(true), 800)
    return () => clearTimeout(later)
  }, [joined?.callId])
  useEffect(() => { setClosedHints([]) }, [joined?.callId])
  const hint = Boolean(joined) && !settled ? null : cornerHint({ joined: Boolean(joined), canTalk: talk, micOff, micBlocked: !moving && audio.state === 'blocked', micWasOn: Boolean(joined) && micWasOn === joined.callId, camBlocked: !moving && video && cameraPressed && videoTrack.state === 'blocked', closed: closedHints })
  // On a small canvas the line is a mark on its button (CallCorner). What the browser blocks is said at the top as well: the
  // person waits for it.
  const blocked = room.small && ['blocked', 'camera'].includes(hint?.kind) ? hint.text : ''
  useEffect(() => { if (blocked) { setNotice(blocked); setNoticeAction(null) } }, [blocked])
  const pressCamera = () => {
    if (moving) {
      // between two rooms (somebody else said yes a moment ago): the press counts in the next one, a second takes it back
      setCameraPressed(true)
      if (inVideoRoom() && callObject.meetingState() === 'joined-meeting') { want(false); callObject.setLocalVideo(!callObject.localVideo()) } else want(!wantsCamera.current)
      return
    }
    // one camera makes a voice call a video call for everybody: asked first (CameraWarning)
    if (!video) { setCameraAsk(true); return }
    if (camOff) {
      setCameraPressed(true)
      // a camera the browser still blocks says so at every press, also after its line was closed
      setClosedHints((was) => was.filter((kind) => kind !== 'camera'))
      if (blocked) setNotice(blocked)
    }
    callObject.setLocalVideo(camOff)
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
      <CameraWarning open={cameraAsk} already={video} starterName={call?.starterName} metered={Boolean(Meteor.settings.public.metered)} onConfirm={turnOnCamera} onCancel={() => setCameraAsk(false)} />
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
              sx={{ position: 'fixed', left: room.column ? SLIM_LEFT : 16, bottom: room.column ? slimFoot(room.pill) : CORNER_FOOT, zIndex: CALL_LAYER, pointerEvents: 'none' }}
            >
              <CallCorner
                room={room}
                people={people}
                speakingId={activeSpeakerId}
                video={video}
                steady={moving}
                hint={hint}
                waits={waits}
                me={{
                  joined: Boolean(joined),
                  talk,
                  voice: !video,
                  micOff,
                  camOff,
                  camComing: Boolean(moving) && cameraComing,
                  onMic: () => { if (!moving) callObject.setLocalAudio(micOff) },
                  onCamera: pressCamera,
                  onLeave: () => setHuddleEnabled(false),
                  onSettings: () => setHuddlePropertyDetails({ open: true }),
                  onCloseHint: () => setClosedHints((was) => [...was, hint?.kind]),
                }}
                listen={joined ? ({ compact, size }) => <EnterpriseSlot name="huddle.live" slate={slate} compact={compact} size={size} /> : null}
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
