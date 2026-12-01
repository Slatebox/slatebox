import React, { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue, useSetAtom } from 'jotai'
import { Box, Button, IconButton, Paper, Typography } from '@mui/material'
import Close from '@mui/icons-material/Close'
import AutoAwesome from '@mui/icons-material/AutoAwesome'
import CONSTANTS from '../../api/common/constants'
import { growthOn, privacySignal } from '../../api/common/growth.mjs'
import {
  STARTER_COPY, agentStarters, slateTexts, starterOrigin, starterPlace, starterSeenKey, startersDue,
} from '../../api/common/agent-starters.mjs'
import { agentStarterRun, conversationIntroSlot, conversationOpen } from '../jotai/atoms'

const read = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { localStorage.setItem(key, value) } catch { /* private mode: shown this visit only */ } }
const matches = (query) => typeof window.matchMedia === 'function' && window.matchMedia(query).matches
// Slatebox Live's listening bar and badge (as GuestSaveNudge reads them).
const listening = () => Boolean(document.querySelector('[data-live-bar],[data-live-badge]'))
// Whether this slate's conversation already holds a turn (either conversation's kept history on this device).
function talked(userId, shareId) {
  for (const key of ['slatebox:native-chat:', 'slatebox-workshop-studio:', 'slatebox-map-studio:']) {
    try {
      const rows = JSON.parse(read(key + userId + ':' + shareId) || '[]')
      if (Array.isArray(rows) && rows.length) return true
    } catch { /* unreadable: as if empty */ }
  }
  return false
}
// The growth funnel's side step (server/growth/meteor.js growth.starter): Slatebox Cloud only, never with Do Not Track.
function report(step, kind) {
  if (!growthOn(Meteor.settings) || privacySignal()) return
  Meteor.callAsync(CONSTANTS.methods.growth.starter, { step, kind }).catch(() => {})
}

/**
 * Agent starters (imports/api/common/agent-starters.mjs): on a guest's own slate that opened filled (a library copy,
 * an example, a template), two or three requests that fit it, each run by the agent in one click (Ask Slatebox opens and
 * sends it, on the free agent allowance). Inside Ask Slatebox while it is open, a small card under its button while it
 * is closed, nothing while it is minimised, on a phone, or while Slatebox Live's listening UI is on. Once per slate (this
 * browser), marked as they show; × and Not now put them away.
 *
 * slate: the slate as the canvas page loaded it; available: Ask Slatebox can open on it now; open, minimised: its state;
 * busy: a preview waits on the canvas.
 */
export default function AgentStarters({ shareId = null, slate = null, available = false, open = false, minimised = false, busy = false }) {
  const user = useTracker(() => { const u = Meteor.user(); return u ? { id: u._id, guest: u.isAnonymous === true } : null }, [])
  const slot = useAtomValue(conversationIntroSlot)
  const setOpen = useSetAtom(conversationOpen)
  const setRun = useSetAtom(agentStarterRun)
  const [shown, setShown] = useState(null)
  const [away, setAway] = useState(null)
  const [, tick] = useState(0)
  const loaded = Boolean(shareId && slate && slate.routeKey === shareId)
  // What the slate held as it opened (the page's own copy is that load's).
  const texts = useMemo(() => (loaded ? slateTexts(slate) : []), [loaded, shareId])
  const origin = loaded ? starterOrigin(slate, { openNotes: texts.length }) : null
  const starters = useMemo(() => (origin ? agentStarters({ origin, itemId: slate.libraryOrigin?.itemId ?? null,
    map: Boolean(slate.creative?.model?.workshop?.lanes?.[0]?.station), kind: slate.creative?.model?.workshop?.kind ?? null,
    title: slate.options?.name ?? '', texts }) : []),
    [origin, shareId])

  // The screen changing size, and Slatebox Live coming and going, while they may show.
  useEffect(() => {
    const again = () => tick(n => n + 1)
    window.addEventListener('resize', again)
    const timer = origin && away !== shareId ? setInterval(again, 1500) : null
    return () => { window.removeEventListener('resize', again); if (timer) clearInterval(timer) }
  }, [Boolean(origin), away === shareId])

  const phone = matches('(max-width: 600px)')
  const live = listening()
  const place = starterPlace({ conversationOpen: open, minimised })
  const here = shown === shareId
  const due = !here && loaded && available && starters.length > 0 && place !== null && (place !== 'panel' || Boolean(slot)) && startersDue({
    guest: Boolean(user?.guest),
    own: Boolean(user?.id && slate.userId === user.id),
    phone,
    live,
    seen: Boolean(read(starterSeenKey(shareId))),
    talked: Boolean(user?.id) && talked(user.id, shareId),
    origin,
  })
  // Shown once per slate: marked as they show, so a reload does not show them again.
  useEffect(() => {
    if (!due) return
    write(starterSeenKey(shareId), new Date().toISOString().slice(0, 10))
    setShown(shareId)
    report('shown', origin)
  }, [due])

  // Out of the way on a phone, while Live listens, while the conversation is minimised or a preview waits.
  if (!here || away === shareId || !available || !user?.guest || phone || live || busy || place === null) return null
  const dismiss = () => setAway(shareId)
  const run = (item) => {
    report('used', item.id)
    dismiss()
    setRun({ shareId, text: item.text, nonce: Date.now() })
    setOpen(true)
  }
  const choices = <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: .5, mt: 1 }}>
    {starters.map(item => <Button key={item.id} size="small" variant="outlined" data-agent-starter={item.id} onClick={() => run(item)}
      sx={{ justifyContent: 'flex-start', textAlign: 'left', textTransform: 'none' }}>{item.text}</Button>)}
  </Box>
  const head = <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
    <AutoAwesome fontSize="small" color="primary" sx={{ mt: .25 }} aria-hidden="true" />
    <Typography variant="subtitle2" component="h2" sx={{ flex: 1, fontWeight: 700 }}>{STARTER_COPY.heading}</Typography>
    <IconButton size="small" aria-label={STARTER_COPY.close} data-agent-starters-close="" onClick={dismiss} sx={{ mt: -.5, mr: -.5 }}><Close fontSize="small" /></IconButton>
  </Box>
  const body = <>
    {head}
    <Typography variant="body2" color="text.secondary" sx={{ mt: .25 }}>{STARTER_COPY.body}</Typography>
    {choices}
    <Button size="small" data-agent-starters-later="" sx={{ mt: .5, textTransform: 'none' }} onClick={dismiss}>{STARTER_COPY.later}</Button>
  </>
  // Inside Ask Slatebox, under its heading (ConversationPanel's intro slot): never drawn over it.
  if (place === 'panel') {
    return createPortal(<Box role="region" aria-label={STARTER_COPY.heading} data-agent-starters="panel"
      sx={{ my: 1, p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }}>{body}</Box>, slot)
  }
  // Ask Slatebox closed: a small card under its button (the header's from 1000px wide, the bar's under a narrower canvas).
  const wide = matches('(min-width: 1000px)')
  return <Paper elevation={4} role="region" aria-label={STARTER_COPY.heading} data-agent-starters="chip"
    sx={{ position: 'fixed', right: 16, zIndex: 1240, width: 300, maxWidth: 'calc(100vw - 32px)', p: 1.5, borderRadius: 2,
      ...(wide ? { top: 76 } : { bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)' }) }}>
    {body}
  </Paper>
}

AgentStarters.propTypes = {
  shareId: PropTypes.string,
  slate: PropTypes.object,
  available: PropTypes.bool,
  open: PropTypes.bool,
  minimised: PropTypes.bool,
  busy: PropTypes.bool,
}
