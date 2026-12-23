// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slot canvas.live: Listen to a call on the slate. For an editor it is the button (with the
// minutes left on Slatebox Cloud), the gate notice with its one working action where listening is
// not included, or nothing where an administrator turned it off. While the agent listens it is the
// Listening bar for the person who started it, and a read-only Listening badge for everyone else
// with the slate open (live.listening: no transcript). It also owns the listening session a huddle
// asks for (HuddleListen), so a page holds one session at a time, and offers Carry on listening
// after a reload that handed the session over. Beside it, once the agent heard actions on this slate's
// calls, Action items (ActionItems.jsx). Inside Zoom's side panel it is the Zoom bar (ZoomBar.jsx).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ClickAwayListener from '@mui/material/ClickAwayListener'
import Paper from '@mui/material/Paper'
import Popper from '@mui/material/Popper'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import AuthManager from '/imports/api/common/AuthManager'
import CONSTANTS from '/imports/api/common/constants'
import { paymentsHere } from '/imports/ui/components/billing/pay/pay-env.js'
import { UI_WORDS, liveWords } from '../../common/live/words.mjs'
import { LiveListening } from '../collections'
import { barState, listenButtonState, nextSlateAskAction, tellTheRoomText, viewerBadge } from './live-ui-model.mjs'
import { minutesLine, tryEndOffer } from './gate-model.mjs'
import { followHuddle } from './daily-source.js'
import { reportLive } from '/imports/api/client/live-growth.js'
import { LIVE_START_ENTRIES } from '/imports/api/common/growth.mjs'
import { askOnNextSlate, liveContext, nextSlateAskWaiting, onHuddleAsk, onListenAsk, takeNextSlateAsk } from './live-context.js'
import useCallListening from './useCallListening'
import ListenDialog from './ListenDialog'
import ListeningBar, { ListeningBadge, useTick } from './ListeningBar'
import ZoomBar from './ZoomBar'
import { readPanel } from './zoom-panel-model.mjs'
import { GatePopupBody } from './GateAction'
import TryEndOffer from './TryEndOffer'
import ActionItems, { useCallActions } from './ActionItems'
import ListenStopped from './ListenStopped'
import useCanvasReserve from '/imports/ui/common/useCanvasReserve'
import { huddleListenShown, registrationDetails } from '/imports/ui/jotai/atoms'
import Beside from '/imports/ui/common/Beside'
import { CornerDockItem, DOCK_ORDER } from '/imports/ui/components/CanvasCornerDock'

// In the canvas's corner dock (CanvasCornerDock.jsx), stacked with the other corner items; this fixed
// place only where a page shows no dock.
const PLACE = { position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 136px)', zIndex: 1210 }

/** live.status for this slate, asked again when asked (after a session ends). */
export function useLiveStatus(shareId, on = true) {
  const [status, setStatus] = useState(null)
  const load = useCallback(() => {
    if (!shareId || !on) return
    Meteor.callAsync('live.status', { shareId }).then(setStatus).catch(() => setStatus(null))
  }, [shareId, on])
  useEffect(() => { load() }, [load])
  return [status, load]
}


function Listen({ slate, canEdit, zoom, hearing }) {
  if (zoom) return <ZoomBar slate={slate} canEdit={canEdit} meetingUuid={zoom.meetingUuid} />
  return <BrowserListen slate={slate} canEdit={canEdit} hearing={hearing} />
}

/**
 * canvas.live: inside Zoom's side panel (it opened this slate: readPanel), the Zoom bar; everywhere
 * else, Listen to a call in the browser. When what is in it breaks, a call being listened to ends with it (useCallListening's teardown), so a line in its
 * place says that listening stopped, with a way to start again; never silence (review of the crash guard, 2026-12-21).
 */
export default function ListenButton({ slate, canEdit }) {
  const zoom = useMemo(() => {
    try {
      return readPanel(window.sessionStorage)
    } catch {
      return null
    }
  }, [])
  // whether this page was listening when it broke (its last phase on screen)
  const hearing = useRef(false)
  return (
    <Beside again={slate?.shareId} instead={({ tryAgain, close }) => (
      <CornerDockItem order={DOCK_ORDER.live} fallback={PLACE}>
        <ListenStopped kind={zoom ? 'zoom' : hearing.current ? 'listening' : 'button'} onClose={close} // eslint-disable-line no-nested-ternary
          onAgain={() => { if (hearing.current) askOnNextSlate('dock'); tryAgain() }} />
      </CornerDockItem>
    )}>
      <Listen slate={slate} canEdit={canEdit} zoom={zoom} hearing={hearing} />
    </Beside>
  )
}

function BrowserListen({ slate, canEdit, hearing }) {
  const { cloud } = liveContext()
  const words = liveWords({ cloud })
  const shareId = slate?.shareId || null
  const user = useTracker(() => Meteor.user(), [])
  const rows = useTracker(() => {
    if (!shareId) return []
    Meteor.subscribe('live.listening', shareId).ready() // read, so that one the server ends is asked for again
    return LiveListening.find({}).fetch()
  }, [shareId])
  // a guest asks too on Slatebox Cloud: Listen to a call then offers the free try that signing up opens (growth tick 31)
  const guest = Boolean(user?.isAnonymous)
  const [status, reload] = useLiveStatus(shareId, Boolean(canEdit && user && (!guest || cloud)))
  // after a call: Action items (n), once the agent heard any on this slate's calls
  const [callActions, reloadActions] = useCallActions(shareId, Boolean(canEdit && user && !user.isAnonymous))
  const [serverAdmin, setServerAdmin] = useState(false)
  const session = useCallListening({ shareId })
  const [dialog, setDialog] = useState(null) // null | { huddle: callObject | null, source?: 'zoom', entry?: 'new-tile' }
  const [gateOpen, setGateOpen] = useState(false)
  // The button docked over the canvas: the camera's fit keeps the diagram clear of it.
  const reserve = useCanvasReserve()
  const anchor = useRef(null)
  const huddleFollow = useRef(null)
  // what the + menu's "Invite Slatebox to a Zoom meeting" may do now (set below, once the view is known)
  const asker = useRef(null)
  asker.current = null
  const { state } = session
  useTick(state.phase === 'live')
  useEffect(() => { hearing.current = ['opening', 'connecting', 'live', 'reconnecting'].includes(state.phase) }, [state.phase, hearing])
  useEffect(() => onListenAsk({ ready: () => Boolean(asker.current), ask: (options) => asker.current?.(options) }), [])

  useEffect(() => {
    if (cloud || !user?._id || status?.code !== 'no-provider') return
    AuthManager.userHasClaim(user._id, [CONSTANTS.claims.admin._id]).then((yes) => setServerAdmin(Boolean(yes))).catch(() => {})
  }, [cloud, user?._id, status?.code])

  // the huddle asks the canvas to listen (inside its click): the dialog opens in huddle mode
  useEffect(() => onHuddleAsk(({ callObject }) => setDialog({ huddle: callObject })), [])
  // a session that ends: the huddle's tracks are no longer followed, and the minutes are asked again
  useEffect(() => {
    if (state.phase !== 'ended' && state.phase !== 'failed' && state.phase !== 'idle') return
    huddleFollow.current?.()
    huddleFollow.current = null
    if (state.phase !== 'idle') {
      reload()
      reloadActions()
    }
  }, [state.phase, reload, reloadActions])

  // the registration dialog in place, so a guest's slate stays theirs when they sign up (the gate's Sign up)
  const setRegistration = useSetAtom(registrationDetails)
  const signUp = guest ? () => { setGateOpen(false); setRegistration({ type: 'registration', registrationOpen: true, intent: 'signup', registrationMessage: words.needsAccount }) } : null

  function start(options) {
    const huddle = dialog?.huddle || null
    // where Start was pressed, for the growth funnel's live-start (live.open entry): the way the dialog was opened
    // (new-tile, chat, link, zoom-invite), else the huddle's, a Zoom ask's, or the slate's own button
    let entry = 'dock'
    if (huddle) entry = 'huddle'
    else if (LIVE_START_ENTRIES.includes(dialog?.entry)) entry = dialog.entry
    else if (dialog?.source === 'zoom') entry = 'zoom-invite'
    setDialog(null)
    session.start({ ...options, entry })
    if (huddle) huddleFollow.current = followHuddle(huddle, { add: session.addTrack, remove: session.removeTrack })
  }

  const view = listenButtonState({ status, cloud, canEdit, serverAdmin, billingHere: paymentsHere() })
  // The start page's "Turn a call into a slate" opened this slate (live-context.js askOnNextSlate): once live.status has
  // answered here, its ask opens the dialog for someone who may listen, or the notice (the guest's sign-up that opens the
  // free try). Used up either way, so it opens once.
  // A slate this page has just made may not be saved yet when live.status first asks (no-edit): it asks again, a few times.
  const askRetries = useRef(0)
  useEffect(() => {
    if (!status || !nextSlateAskWaiting()) return undefined
    if (status.code === 'no-edit' && askRetries.current < 3) {
      askRetries.current += 1
      const again = setTimeout(reload, 1500)
      return () => clearTimeout(again)
    }
    const ask = takeNextSlateAsk()
    const action = ask ? nextSlateAskAction(view) : 'none'
    // a slate opened from Live's link (/new?live=start, live.startLink) or the start page's tile: that way in seen and
    // opened (the tile reports its own too where the account was there before the press; each is sent once a page load)
    if (action !== 'none' && (ask.entry === 'link' || ask.entry === 'new-tile')) { reportLive('seen', ask.entry); reportLive('opened', ask.entry) }
    if (action === 'dialog') setDialog({ huddle: null, source: ask.source || null, entry: ask.entry })
    else if (action === 'gate') setGateOpen(true)
    return undefined
  }, [status, view.kind]) // eslint-disable-line react-hooks/exhaustive-deps

  const bar = barState(state, { cloud, plan: status?.plan ?? null, now: Date.now() })
  // The slate's Listen to a call on screen (the button, or the notice's for a guest or a plan without it; it is hidden
  // below the medium screen size): a way in to Slatebox Live seen (growth funnel live-seen, entry dock)
  const wide = useMediaQuery((theme) => theme.breakpoints.up('md'), { noSsr: true })
  // in this slate's own call, Listen to this huddle stands beside the call's buttons: one listen button at a time
  const inHuddle = useAtomValue(huddleListenShown)
  const pillShown = Boolean(wide && !inHuddle && canEdit && !bar && !viewerBadge(rows) && view.kind !== 'hidden' && !(session.carry && view.kind === 'button'))
  useEffect(() => { if (pillShown) reportLive('seen', 'dock') }, [pillShown])
  if (bar) {
    // a free try that ran out during the call: the way on, right on the ended bar (live.status is asked again on the end)
    const tryEnd = bar.ended ? tryEndOffer({ closing: state.closing, status, cloud, billingHere: paymentsHere() }) : null
    return (
      <Box data-live="">
        <ListeningBar bar={bar} cloud={cloud} offer={tryEnd ? <TryEndOffer offer={tryEnd} /> : null}
          notice={tellTheRoomText({ user, location: window.location, shareId, optOutPath: state.optoutPath })}
          onPause={session.pause} onResume={session.resume} onStop={session.stop} onUndo={session.undo} onUndoAll={session.undoAll}
          onOptOut={session.optOut} onInstruct={session.instruct} onCatchUp={session.catchUp} onClose={session.dismiss} />
      </Box>
    )
  }
  const badge = viewerBadge(rows)
  // someone else's agent is listening here: everyone sees the badge, and no second session starts
  if (badge) return <ListeningBadge badge={badge} />
  if (!canEdit) return null

  const failed = state.phase === 'failed' ? state.error?.message : null
  if (session.carry && view.kind === 'button') {
    return (
      <CornerDockItem order={DOCK_ORDER.live} fallback={PLACE}>
        <Paper elevation={3} sx={{ p: 1.25, maxWidth: 360, display: { xs: 'none', md: 'grid' }, gap: 0.5 }}>
          <Button variant="contained" size="small" onClick={session.carryOn} sx={{ justifySelf: 'start' }}>{UI_WORDS.carryOn}</Button>
          <Typography variant="caption" color="text.secondary">{UI_WORDS.carryOnHint}</Typography>
        </Paper>
      </CornerDockItem>
    )
  }
  if (view.kind === 'hidden') return null
  // asked from elsewhere (the + menu's Zoom entry, Ask Slatebox's Live card): that way in opened (growth live-opened)
  asker.current = (options) => {
    reportLive('opened', options?.entry)
    if (view.kind === 'button') setDialog({ huddle: null, source: options?.source || null, entry: options?.entry || null })
    else setGateOpen(true)
  }
  const huddleOpen = Boolean(dialog?.huddle)
  return (
    <CornerDockItem order={DOCK_ORDER.live} fallback={PLACE}>
    <Box ref={reserve} sx={{ display: { xs: 'none', md: 'grid' }, gap: 0.5, justifyItems: 'start' }} data-live="">
      {!inHuddle && (
        <Button ref={anchor} size="small" variant="outlined" sx={{ bgcolor: 'background.paper' }} data-live-listen=""
          aria-haspopup="dialog" aria-expanded={view.kind === 'gate' ? gateOpen : Boolean(dialog)}
          onClick={() => { reportLive('opened', 'dock'); return view.kind === 'gate' ? setGateOpen(!gateOpen) : setDialog({ huddle: null }) }}>
          {words.listen}
        </Button>
      )}
      <ActionItems shareId={shareId} list={callActions} reload={reloadActions} />
      {failed && <Paper elevation={2} sx={{ p: 1, maxWidth: 360 }}><Typography variant="body2" role="alert">{failed}</Typography></Paper>}
      {view.kind === 'gate' && (
        <Popper open={gateOpen} anchorEl={anchor.current} placement="top-start" sx={{ zIndex: 1300 }}>
          <ClickAwayListener onClickAway={() => setGateOpen(false)}>
            <Paper elevation={4} sx={{ p: 1.5, maxWidth: 340, display: 'grid', gap: 1 }} role="dialog" aria-label={words.feature} data-live-gate="">
              <GatePopupBody gate={view.gate} onSignUp={signUp} onConfirmed={reload} />
            </Paper>
          </ClickAwayListener>
        </Popper>
      )}
      {view.kind === 'button' && dialog && (
        <ListenDialog open onClose={() => setDialog(null)} onStart={start} shareId={shareId} status={status} cloud={cloud}
          huddle={huddleOpen} minutes={minutesLine(status, { cloud })} starting={state.phase === 'opening'} initialSource={dialog.source || null} />
      )}
    </Box>
    </CornerDockItem>
  )
}
