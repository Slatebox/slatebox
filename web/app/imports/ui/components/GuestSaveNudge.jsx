import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useLocation } from 'react-router-dom'
import { useAtomValue } from 'jotai'
import { Box, Button, IconButton, Paper, Typography } from '@mui/material'
import Close from '@mui/icons-material/Close'
import { conversationMinimised, conversationOpen, currentSlate } from '../jotai/atoms'
import { useSaveYourWork } from './AccountMenu'
import { NUDGE_COPY, NUDGE_FIRST_DAY_KEY, NUDGE_FIRST_RUN_MS, nudgeDue, nudgeSeenKey, nudgeWords, opensFilled, returningGuest, slateNoteCount } from '../../api/common/guest-save.mjs'

const read = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { localStorage.setItem(key, value) } catch { /* private mode: shown this visit only */ } }
const today = () => new Date().toISOString().slice(0, 10)
const matches = (query) => typeof window.matchMedia === 'function' && window.matchMedia(query).matches
// The Listening UI (Slatebox Live's bar and badge) sits bottom left too.
const listening = () => Boolean(document.querySelector('[data-live-bar],[data-live-badge]'))

/**
 * A guest's own slate asks once to keep it: a small card at the bottom left, over the canvas, when the slate
 * reaches 5 notes, or about 3 minutes after a slate that opened with something on it (a first-run board, an
 * example or library copy, a board) opens. Once per slate (this browser), never on a
 * phone, never over the conversation (under the canvas below 1000px wide) or the Listening UI. Save your work
 * opens the registration dialog; Not now and × put it away.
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
    window.addEventListener('resize', again)
    return () => window.removeEventListener('resize', again)
  }, [])

  const phone = matches('(max-width: 600px)')
  const covered = (open && !minimised && !matches('(min-width: 1000px)')) || listening()
  const due = !shown && loaded && nudgeDue({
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
  })
  // Shown once per slate: marked as it shows, so a reload does not show it again.
  useEffect(() => {
    if (!due) return
    write(nudgeSeenKey(shareId), today())
    setShown(true)
  }, [due])

  const [away, setAway] = useState(null)
  // Out of the way while the conversation or the Listening UI takes its place (back when they go).
  if (!shown || !guest || !loaded || phone || covered || away === shareId) return null
  const words = nudgeWords(returningGuest(read(NUDGE_FIRST_DAY_KEY), today()))
  const dismiss = () => setAway(shareId)
  return <Paper elevation={4} role="region" aria-label={words.title} data-guest-save-nudge=""
    sx={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250, width: 320, maxWidth: 'calc(100vw - 32px)', p: 2, borderRadius: 2 }}>
    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
      <Typography variant="subtitle2" component="h2" sx={{ flex: 1, fontWeight: 700 }}>{words.title}</Typography>
      <IconButton size="small" aria-label="Close" onClick={dismiss} sx={{ mt: -.5, mr: -.5 }}><Close fontSize="small" /></IconButton>
    </Box>
    <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{words.body}</Typography>
    <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
      <Button size="small" variant="contained" data-guest-save-nudge-save="" sx={{ textTransform: 'none' }}
        onClick={() => { dismiss(); saveYourWork() }}>{NUDGE_COPY.save}</Button>
      <Button size="small" data-guest-save-nudge-later="" sx={{ textTransform: 'none' }} onClick={dismiss}>{NUDGE_COPY.later}</Button>
    </Box>
  </Paper>
}
