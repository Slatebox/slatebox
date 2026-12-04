// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One listening session from the page: live.open for a ticket (with when the room was told), the
// listen-only socket at /live/ws (hello, ready, then status, saved, undone, steered, notice and
// closing), and the call's sound (capture.js). The rules are pure (live-ui-model.mjs); this is the
// wiring. Listen-only: nothing plays back.
//
// A closing that hands over a reconnect ticket (the server is moving) opens a new socket with it,
// trying again while the ticket lasts; the capture carries on. A Keep that reloads the page
// (the app's voiceReload.js) hands the session over first: handoff, the server's reconnect ticket
// kept in sessionStorage for this tab (about a minute), and after the reload "Carry on listening"
// (one click: the browser needs it to share a tab again) goes on with the same session.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { encodeMicFrame, parseServerMessage, LIVE_PROTOCOL_VERSION } from '../../common/live/protocol.mjs'
import { registerVoice } from '/imports/ui/voice/voiceReload'
import { UI_WORDS } from '../../common/live/words.mjs'
import { CAPTURE_WORDS, CaptureError, createLiveCapture, listenSupported, secureHere } from './capture.js'
import { afterCatchUp, afterUndoAll, initialLiveState, liveReducer, liveSocketUrl, peekCarry, saveCarry, takeCarry } from './live-ui-model.mjs'

const OPEN = 1
const RECONNECT_MS = 55_000
const HANDOFF_MS = 3_000
// a socket that cannot keep up drops sound rather than queue it
const MAX_BUFFERED = 256 * 1024

const store = (name) => { try { return globalThis[name] ?? null } catch { return null } }

/**
 * shareId: the slate's. → { state, carry, start(options), stop(), pause(), resume(), undo(), undoAll(),
 * catchUp(), instruct(text), optOut(label), addTrack(track), removeTrack(id), dismiss() }
 * start({ mode: 'tab' | 'mic' | 'daily', withMic, toldAt (ms), meetingLink?, tracks? }) runs inside
 * the click (the share picker and the audio context need it).
 */
export default function useCallListening({ shareId }) {
  const [state, setState] = useState(initialLiveState)
  const stateRef = useRef(state)
  const set = useCallback((next) => {
    if (next === stateRef.current) return
    stateRef.current = next
    setState(next)
  }, [])
  const dispatch = useCallback((event) => set(liveReducer(stateRef.current, event, Date.now())), [set])
  const live = useRef(null)
  const [carry, setCarry] = useState(() => peekCarry(store('sessionStorage'), { shareId }))

  const teardown = useCallback((s = live.current, { sayEnd = true } = {}) => {
    if (!s) return
    if (live.current === s) live.current = null
    s.gone = true
    clearTimeout(s.retryTimer)
    s.unregister?.()
    try {
      if (sayEnd && s.ws?.readyState === OPEN) s.ws.send(JSON.stringify({ type: 'end' }))
    } catch { /* closing anyway */ }
    try { s.ws?.close(1000) } catch { /* closed */ }
    s.capture?.close()
  }, [])

  const send = (s, msg) => {
    if (s?.ws?.readyState === OPEN) s.ws.send(JSON.stringify(msg))
  }

  const fail = (s, error) => {
    if (s.gone) return
    dispatch({ type: 'failed', error })
    teardown(s, { sayEnd: false })
  }

  const connect = (s, ticket) => {
    const ws = new WebSocket(liveSocketUrl(window.location))
    ws.binaryType = 'arraybuffer'
    s.ws = ws
    ws.onopen = () => {
      if (s.gone || s.ws !== ws) return
      ws.send(JSON.stringify({ type: 'hello', ticket, v: LIVE_PROTOCOL_VERSION, source: s.mode === 'daily' ? 'daily' : 'device' }))
    }
    ws.onmessage = (event) => {
      if (s.gone || s.ws !== ws || typeof event.data !== 'string') return
      let msg
      try { msg = parseServerMessage(event.data) } catch { return }
      if (msg.type === 'ready') {
        s.reconnect = null
        try {
          if (s.rate) s.capture.setRate(msg.inRate)
          else s.capture.start(msg.inRate)
        } catch {
          fail(s, { code: 'failed', message: UI_WORDS.failed })
          return
        }
        s.rate = msg.inRate
        s.capture.setPaused(false)
      }
      if (msg.type === 'status') s.capture.setPaused(msg.state === 'paused')
      if (msg.type === 'closing') {
        s.reconnect = msg.reason === 'moving' && msg.reconnect?.ticket ? { ticket: msg.reconnect.ticket, until: Date.now() + RECONNECT_MS, tries: 0 } : null
        // a reload is waiting for this ticket: keep it for after the reload, and stop here
        if (s.handingOff && s.reconnect) {
          saveCarry(store('sessionStorage'), { shareId, ticket: s.reconnect.ticket, source: s.mode, withMic: s.withMic, startedAt: stateRef.current.startedAt })
          const done = s.handingOff
          s.handingOff = null
          s.reconnect = null
          teardown(s, { sayEnd: false })
          done()
          return
        }
      }
      dispatch({ type: 'server', msg })
    }
    ws.onclose = (event) => {
      if (s.gone || s.ws !== ws) return
      const again = s.reconnect
      if (again && Date.now() < again.until && stateRef.current.phase !== 'ended') {
        // the first try at once, then a little longer each time, while the ticket lasts
        const wait = again.tries ? Math.min(500 * 2 ** (again.tries - 1), 5000) : 0
        again.tries += 1
        s.retryTimer = setTimeout(() => {
          if (s.gone || s.reconnect !== again) return
          try { connect(s, again.ticket) } catch { fail(s, { code: 'connect', message: UI_WORDS.connect }) }
        }, wait)
        return
      }
      s.reconnect = null
      if (stateRef.current.phase !== 'ended') dispatch({ type: 'socket-closed', code: event.code })
      teardown(s, { sayEnd: false })
    }
    ws.onerror = () => { /* onclose follows with the code */ }
  }

  // The page is about to reload: the server hands back a ticket, kept for after the reload.
  const handOff = (s) => new Promise((resolve) => {
    if (s.gone || stateRef.current.phase !== 'live') { resolve(); return }
    s.handingOff = resolve
    send(s, { type: 'handoff' })
    setTimeout(() => {
      if (s.handingOff !== resolve) return
      s.handingOff = null
      resolve()
    }, HANDOFF_MS)
  })

  // entry: where Start was pressed (dock, huddle, zoom-invite), told to live.open for the growth funnel's live-start
  const start = useCallback(({ mode = 'tab', withMic = true, toldAt = null, meetingLink = '', tracks = [], carried = null, entry = null } = {}) => {
    if (live.current) return
    dispatch({ type: 'start', source: mode })
    if (!listenSupported()) { dispatch({ type: 'failed', error: { code: 'unsupported', message: CAPTURE_WORDS.unsupported } }); return }
    if (!secureHere()) { dispatch({ type: 'failed', error: { code: 'insecure', message: CAPTURE_WORDS.insecure } }); return }
    const s = { gone: false, ws: null, rate: null, reconnect: null, retryTimer: null, handingOff: null, mode, withMic }
    live.current = s
    s.unregister = registerVoice({ pauseForReload: () => handOff(s) })
    try {
      // inside the click: the share picker opens now
      s.capture = createLiveCapture({
        mode, withMic, tracks,
        onFrame: (pcm) => {
          if (s.gone || s.ws?.readyState !== OPEN || s.ws.bufferedAmount > MAX_BUFFERED) return
          s.ws.send(encodeMicFrame(new Uint8Array(pcm)))
        },
        onEnded: () => {
          if (s.gone) return
          dispatch({ type: 'server', msg: { type: 'closing', reason: 'ended', message: UI_WORDS.tabEnded } })
          teardown(s)
        },
        onWarning: (code) => { if (code === 'mic-skipped') dispatch({ type: 'server', msg: { type: 'steered', ok: false, intent: 'none', message: UI_WORDS.micSkipped } }) },
      })
    } catch (error) {
      fail(s, { code: error?.code || 'failed', message: error instanceof CaptureError ? error.message : UI_WORDS.failed })
      return
    }
    s.capture.ready.then(async () => {
      if (s.gone) return
      let ticket = carried?.ticket ?? null
      if (!ticket) {
        try {
          const opened = await Meteor.callAsync('live.open', {
            shareId, source: mode === 'daily' ? 'daily' : 'device', toldAt: new Date(toldAt || Date.now()).toISOString(),
            ...(meetingLink && meetingLink.trim() && { meetingLink: meetingLink.trim() }),
            ...(typeof entry === 'string' && entry && { entry }),
          })
          ticket = opened.ticket
        } catch (error) {
          fail(s, { code: error?.error || 'failed', message: error?.reason || UI_WORDS.failed })
          return
        }
      }
      if (s.gone) return
      dispatch({ type: 'connecting' })
      try {
        connect(s, ticket)
      } catch {
        fail(s, { code: 'connect', message: UI_WORDS.connect })
      }
    }, (error) => {
      if (error?.name === 'AbortError' && s.gone) return
      fail(s, { code: error?.code || 'failed', message: error instanceof CaptureError ? error.message : UI_WORDS.failed })
    })
  }, [shareId, dispatch, teardown])

  /** After a reload: the same session, from the ticket kept for this tab (inside the click). */
  const carryOn = useCallback(() => {
    const kept = takeCarry(store('sessionStorage'), { shareId })
    setCarry(null)
    if (!kept) return
    start({ mode: kept.source || 'tab', withMic: kept.withMic !== false, carried: kept })
  }, [shareId, start])

  const stop = useCallback(() => {
    dispatch({ type: 'stop' })
    teardown()
  }, [dispatch, teardown])
  const pause = useCallback(() => { const s = live.current; if (!s) return; s.capture?.setPaused(true); send(s, { type: 'pause' }) }, [])
  const resume = useCallback(() => { const s = live.current; if (!s) return; send(s, { type: 'resume' }) }, [])
  const undo = useCallback(() => send(live.current, { type: 'undo' }), [])
  const instruct = useCallback((text) => { if (typeof text === 'string' && text.trim()) send(live.current, { type: 'instruct', text: text.trim() }) }, [])
  const optOut = useCallback((speaker) => send(live.current, { type: 'optout', speaker }), [])
  const undoAll = useCallback(async () => {
    const sessionId = stateRef.current.sessionId
    if (!sessionId) return
    try {
      set(afterUndoAll(stateRef.current, await Meteor.callAsync('live.undoAll', { sessionId })))
    } catch (error) {
      set(afterUndoAll(stateRef.current, { ok: false, message: error?.reason || UI_WORDS.failed }))
    }
  }, [set])
  const catchUp = useCallback(async () => {
    const sessionId = stateRef.current.sessionId
    if (!sessionId) return
    try {
      set(afterCatchUp(stateRef.current, await Meteor.callAsync('live.catchUp', { sessionId })))
    } catch (error) {
      set(afterCatchUp(stateRef.current, { ok: false, message: error?.reason || UI_WORDS.failed }))
    }
  }, [set])
  const addTrack = useCallback((track) => live.current?.capture?.addTrack(track), [])
  const removeTrack = useCallback((id) => live.current?.capture?.removeTrack(id), [])
  const dismiss = useCallback(() => dispatch({ type: 'dismiss' }), [dispatch])

  // Leaving the slate or the page ends the session (a reload hands it over first: voiceReload).
  useEffect(() => () => teardown(), [teardown])
  useEffect(() => {
    const leave = () => teardown()
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [teardown])

  return { state, carry, carryOn, start, stop, pause, resume, undo, undoAll, catchUp, instruct, optOut, addTrack, removeTrack, dismiss }
}
