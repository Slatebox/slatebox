import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useLocation } from '../router'
import { useAtomValue } from 'jotai'
import { Box, Button, IconButton, Paper, Typography } from '@mui/material'
import Close from '@mui/icons-material/Close'
import { conversationMinimised, conversationOpen, currentSlate } from '../jotai/atoms'
import CONSTANTS from '../../api/common/constants'
import { useSaveYourWork } from './AccountMenu'
import { reportPrompt } from './billing/report-prompt'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'
import { markTeammateKept } from '../../api/common/teammate-nudge.mjs'
import {
  AGENT_KEPT_EVENT, EDIT_PAUSE_MS, EDIT_SETTLE_MS, GUEST_EDIT_EVENT, NUDGE_COPY, NUDGE_FIRST_DAY_KEY, NUDGE_FIRST_RUN_MS, SAVE_AFTER_KEEP_MOMENT, agentKeptKey,
  editCounts, isPersonEdit, keptWords, nudgeMoment, nudgeReason, nudgeSeenKey, nudgeWords, opensFilled, returningGuest, slateNoteCount,
} from '../../api/common/guest-save.mjs'

const read = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { localStorage.setItem(key, value) } catch { /* private mode: shown this visit only */ } }
const today = () => new Date().toISOString().slice(0, 10)
const matches = (query) => typeof window.matchMedia === 'function' && window.matchMedia(query).matches
// The Listening UI (Slatebox Live's bar and badge) sits bottom left too.
const listening = () => Boolean(document.querySelector('[data-live-bar],[data-live-badge]'))

/**
 * A guest pressed Keep changes on an agent change on this slate (NativeCanvasConversation, WorkshopConversation): the
 * nudge asks now (guest-save.mjs nudgeReason 'kept'). Kept in local storage, so a page that reloads after the Keep still
 * asks. Members are never marked for the save nudge. Anyone's Keep is marked for "Bring a teammate" (markTeammateKept,
 * growth tick 53), which asks a little later, after this card for a guest.
 */
export function markAgentKept(shareId) {
  try {
    if (shareId) markTeammateKept(shareId)
    if (!shareId || Meteor.user()?.isAnonymous !== true) return
    write(agentKeptKey(shareId), today())
    window.dispatchEvent(new CustomEvent(AGENT_KEPT_EVENT, { detail: { shareId } }))
  } catch { /* never in the way of the Keep */ }
}

/**
 * The canvas saw its person's own change on this slate (Canvas.jsx onSlateChanged, guest-save.mjs EDIT_EVENTS): a guest's
 * first change is when the nudge asks (nudgeReason 'edit'). Said to the nudge on the page only; members are never told.
 */
export function markGuestEdit(shareId, type) {
  try {
    if (!shareId || !isPersonEdit(type) || Meteor.user()?.isAnonymous !== true) return
    window.dispatchEvent(new CustomEvent(GUEST_EDIT_EVENT, { detail: { shareId, at: Date.now() } }))
  } catch { /* never in the way of the edit */ }
}

/**
 * A guest's own slate asks once to keep it: a small card at the bottom left, over the canvas, right after the guest's
 * own first change on it (once they pause), when the slate reaches 5 notes, or about 3 minutes after a slate that
 * opened with something on it (a first-run board, an example or library copy, a board) opens. Once per slate (this
 * browser); on a phone only after a Keep or the guest's own first change (guest-save.mjs PHONE_RULES); never over the conversation (under the canvas below 1000px wide) or the Listening UI. Save your work
 * opens the registration dialog; Not now and × put it away. Shown and Save your work are counted in the growth funnel
 * by the rule that showed it (nudgeMoment: save-after-keep, save-after-edit, save-nudge).
 */
export default function GuestSaveNudge() {
  const { pathname } = useLocation()
  const shareId = /^\/canvas\/([^/]+)/.exec(pathname)?.[1] ?? null
  const user = useTracker(() => { const u = Meteor.user(); return u ? { id: u._id, guest: u.isAnonymous === true } : null }, [])
  const slate = useAtomValue(currentSlate)
  const open = useAtomValue(conversationOpen)
  const minimised = useAtomValue(conversationMinimised)
  const saveYourWork = useSaveYourWork()
  const [shown, setShown] = useState(false)
  const [, tick] = useState(0)
  const opened = useRef({ shareId: null, at: 0, notes: 0 })
  // the guest's first own change on the slate open now (markGuestEdit)
  const edit = useRef({ shareId: null, at: 0 })
  const guest = Boolean(user?.guest)
  const loaded = Boolean(shareId && slate && slate.shareId === shareId)
  const notes = loaded ? slateNoteCount(slate) : 0

  // A slate opening (or another one): its clock and its notes then start again.
  useEffect(() => {
    if (!loaded || opened.current.shareId === shareId) return
    opened.current = { shareId, at: Date.now(), notes }
    setShown(false)
    if (guest) {
      if (!read(NUDGE_FIRST_DAY_KEY)) write(NUDGE_FIRST_DAY_KEY, today())
    }
  }, [loaded, shareId, guest])

  // The ~3 minutes of a slate that opened with something on it, and the screen changing size (a phone held
  // sideways, the panel moving).
  // Runs after the opening effect above (same commit, declared after it), so opened.current is this slate's.
  const board = Boolean(slate?.creativeKind)
  const firstRun = Boolean(slate?.firstRun)
  useEffect(() => {
    if (!loaded || !guest || opened.current.shareId !== shareId) return undefined
    if (!opensFilled({ firstRun, board, openNotes: opened.current.notes })) return undefined
    const left = Math.max(0, opened.current.at + NUDGE_FIRST_RUN_MS - Date.now())
    const timer = setTimeout(() => tick(n => n + 1), left + 50)
    return () => clearTimeout(timer)
  }, [loaded, guest, shareId, firstRun, board])
  useEffect(() => {
    const again = () => tick(n => n + 1)
    let pause = null
    // the first change after the slate settled counts (later ones change nothing); asked again once the guest has paused
    const onEdit = (event) => {
      const { shareId: on, at } = event.detail || {}
      if (!on || (edit.current.shareId === on && edit.current.at >= opened.current.at + EDIT_SETTLE_MS)) return
      edit.current = { shareId: on, at }
      clearTimeout(pause)
      pause = setTimeout(again, EDIT_PAUSE_MS + 50)
    }
    window.addEventListener('resize', again)
    window.addEventListener(AGENT_KEPT_EVENT, again)
    window.addEventListener(GUEST_EDIT_EVENT, onEdit)
    return () => {
      clearTimeout(pause)
      window.removeEventListener('resize', again); window.removeEventListener(AGENT_KEPT_EVENT, again); window.removeEventListener(GUEST_EDIT_EVENT, onEdit)
    }
  }, [])

  const phone = matches('(max-width: 600px)')
  const covered = (open && !minimised && !matches('(min-width: 1000px)')) || listening()
  const kept = loaded && guest && Boolean(read(agentKeptKey(shareId)))
  const thisSlate = opened.current.shareId === shareId
  // a change made before the slate settled (it opening), or on another slate, does not count
  const edited = loaded && guest && thisSlate && edit.current.shareId === shareId &&
    editCounts({ openedAt: opened.current.at, editedAt: edit.current.at, now: Date.now() })
  const reason = !shown && loaded ? nudgeReason({
    guest,
    own: Boolean(user?.id && slate.userId === user.id),
    phone,
    covered,
    seen: Boolean(read(nudgeSeenKey(shareId))),
    notes,
    openNotes: opened.current.shareId === shareId ? opened.current.notes : notes,
    firstRun: slate.firstRun,
    board,
    openedMs: opened.current.shareId === shareId ? Date.now() - opened.current.at : 0,
    edited,
    kept,
  }) : null
  const due = reason !== null
  // Right after a Keep: what saving brings today, as the meter says it (null: no meter, or it could not tell).
  const [why, setWhy] = useState(null)
  // the growth moment the nudge on screen is counted as (guest-save.mjs nudgeMoment): after a Keep, after an edit, or the others
  const [moment, setMoment] = useState(null)
  // Shown once per slate: marked as it shows, so a reload does not show it again.
  useEffect(() => {
    if (!due) return
    write(nudgeSeenKey(shareId), today())
    if (!kept) {
      const counted = nudgeMoment(reason)
      setWhy(null); setMoment({ shareId, name: counted, edit: reason === 'edit' }); setShown(true); reportPrompt(counted, 'shown'); return
    }
    const shownFor = shareId
    const show = (allowance) => {
      if (opened.current.shareId !== shownFor) return
      setWhy({ shareId: shownFor, allowance })
      setMoment({ shareId: shownFor, name: SAVE_AFTER_KEEP_MOMENT, edit: false })
      setShown(true)
      reportPrompt(SAVE_AFTER_KEEP_MOMENT, 'shown')
    }
    if (Meteor.settings.public?.metered !== true) { show(null); return }
    Meteor.callAsync(CONSTANTS.methods.meter.agentAllowance).then(show, () => show(null))
  }, [due])

  const [away, setAway] = useState(null)
  // Out of the way while the conversation or the Listening UI takes its place (back when they go).
  if (!shown || !guest || !loaded || covered || away === shareId) return null
  const afterKeep = why?.shareId === shareId
  const counted = moment?.shareId === shareId ? moment : null
  const words = afterKeep ? keptWords(why.allowance) : nudgeWords(returningGuest(read(NUDGE_FIRST_DAY_KEY), today()), Boolean(counted?.edit))
  const dismiss = () => setAway(shareId)
  // On a canvas it sits in the corner dock (CanvasCornerDock.jsx), nearest Undo/Redo, below Listen to a call;
  // elsewhere in its own fixed place.
  return <CornerDockItem order={DOCK_ORDER.guestSave} fallback={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250 }}>
  <Paper elevation={4} role="region" aria-label={words.title} data-guest-save-nudge={afterKeep ? 'kept' : ''} data-guest-save-moment={counted?.name || ''}
    sx={{ width: 320, maxWidth: 'min(100%, calc(100vw - 32px))', p: 2, borderRadius: 2 }}>
    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
      <Typography variant="subtitle2" component="h2" sx={{ flex: 1, fontWeight: 700 }}>{words.title}</Typography>
      <IconButton size="small" aria-label="Close" onClick={dismiss} sx={{ mt: -.5, mr: -.5 }}><Close fontSize="small" /></IconButton>
    </Box>
    <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{words.body}</Typography>
    <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
      <Button size="small" variant="contained" data-guest-save-nudge-save="" sx={{ textTransform: 'none' }}
        onClick={() => { dismiss(); if (!afterKeep && counted?.name) reportPrompt(counted.name, 'clicked', 'sign-up'); if (afterKeep) reportPrompt(SAVE_AFTER_KEEP_MOMENT, 'clicked', 'sign-up'); saveYourWork() }}>{NUDGE_COPY.save}</Button>
      <Button size="small" data-guest-save-nudge-later="" sx={{ textTransform: 'none' }} onClick={dismiss}>{NUDGE_COPY.later}</Button>
    </Box>
  </Paper>
  </CornerDockItem>
}
