import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import Close from '@mui/icons-material/Close'
import AutoAwesome from '@mui/icons-material/AutoAwesome'
import CONSTANTS from '../../api/common/constants'
import { designHere } from '../../api/common/design/flag.mjs'
import { automatedBrowser, growthOn, privacySignal } from '../../api/common/growth.mjs'
import {
  STARTER_AUTO_KEY, STARTER_COPY, agentStarters, autoKind, autoStarter, slateTexts, starterOrigin, starterPlace, starterSeenKey,
  firstLook, startersDue,
} from '../../api/common/agent-starters.mjs'
import { agentStarterRun, conversationIntroSlot, conversationOpen, exampleDecision } from '../jotai/atoms'
import useOnceDrawn from '../common/useOnceDrawn'
import usePhoneView from '../common/usePhoneView'
import { CORNER_CARD, CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'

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
// The preview of the example the agent ran by itself on this page (growth tick 25, 2026-12-02: 4 of 4 real guests left
// with it waiting): the conversation that sent it says when it shows and when it is kept or discarded (examplePreview);
// still waiting when the page goes (closed, reloaded, left) counts as abandoned. Each once.
// Growth tick 55 (2026-12-05): 7 real guests in 14 days and not one kept, discarded or abandoned recorded: a call made as
// the page goes rarely reaches the server. So its showing is counted ('previewed'), and the waiting example is noted on
// this device until it is kept or discarded; one still noted when a later page opens was left, and is sent then.
export const EXAMPLE_WAITING_KEY = 'slatebox:agent-starters:waiting'
const example = { shareId: null, kind: null, waiting: false }
const forget = () => { try { localStorage.removeItem(EXAMPLE_WAITING_KEY) } catch { /* private mode: nothing was noted */ } }
/** The conversation's word on the example's preview: 'shown', 'kept' or 'discarded' (kind: autoKind of the starter). */
export function examplePreview(shareId, kind, state) {
  if (!shareId || !kind) return
  if (state === 'shown') {
    if (example.waiting && example.shareId === shareId) return
    Object.assign(example, { shareId, kind, waiting: true })
    write(EXAMPLE_WAITING_KEY, JSON.stringify({ shareId, kind }))
    report('previewed', kind)
    return
  }
  if ((state === 'kept' || state === 'discarded') && example.waiting && example.shareId === shareId) {
    example.waiting = false
    forget()
    report(state, kind)
  }
}
/** An example that failed its first try (growth tick 60): kind exampleFailedKind's '<board>.<reason>.<what showed>'. */
export function exampleFailed(kind) {
  if (typeof kind === 'string' && kind) report('failed', kind)
}
function exampleLeft() {
  if (!example.waiting) return
  example.waiting = false
  report('abandoned', example.kind)
}
/** An example left waiting on an earlier page (its abandoned may never have arrived): sent now, once. */
export function exampleLeftEarlier() {
  const noted = read(EXAMPLE_WAITING_KEY)
  if (!noted || example.waiting) return null
  forget()
  try {
    const { kind } = JSON.parse(noted)
    if (typeof kind !== 'string' || !kind) return null
    report('abandoned', kind)
    return kind
  } catch { return null }
}
/** The note's heading and words: running, its preview waiting, or the board's ready-made example waiting (growth tick 60). */
function noteWords(busy, fallback) {
  if (fallback) return [STARTER_COPY.autoFallbackHeading, STARTER_COPY.autoFallbackBody]
  if (busy) return [STARTER_COPY.autoReadyHeading, STARTER_COPY.autoReadyBody]
  return [STARTER_COPY.autoHeading, STARTER_COPY.autoBody]
}
// Free agent requests left today (server/metering/agent-allowance.mjs), or null where the meter does not run or it can't tell.
async function agentRequestsLeft() {
  if (Meteor.settings.public?.metered !== true) return null
  try { const summary = await Meteor.callAsync(CONSTANTS.methods.meter.agentAllowance); return Number.isInteger(summary?.left) ? summary.left : null } catch { return null }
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
  const phoneView = usePhoneView() // (a phone on its side is wider than 600)
  const setRun = useSetAtom(agentStarterRun)
  const decision = useAtomValue(exampleDecision)
  const [shown, setShown] = useState(null)
  const [away, setAway] = useState(null)
  // the slate whose example request the agent ran by itself (autoStarter): its note shows instead of the choices
  const [auto, setAuto] = useState(null)
  // the slate whose allowance is being asked about: nothing shows for that moment (no choices that then turn into the note)
  const [checking, setChecking] = useState(null)
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false }, [])
  const [, tick] = useState(0)
  const loaded = Boolean(shareId && slate && slate.routeKey === shareId)
  // What the slate held as it opened (the page's own copy is that load's).
  const texts = useMemo(() => (loaded ? slateTexts(slate) : []), [loaded, shareId])
  const origin = loaded ? starterOrigin(slate, { openNotes: texts.length }) : null
  const starters = useMemo(() => (origin ? agentStarters({ origin, itemId: slate.libraryOrigin?.itemId ?? null,
    map: Boolean(slate.creative?.model?.workshop?.lanes?.[0]?.station), kind: slate.creative?.model?.workshop?.kind ?? null,
    title: slate.options?.name ?? '', texts, page: designHere() && (slate.nodes || []).some(node => node?.options?.page) }) : []),
    [origin, shareId])

  // The screen changing size, and Slatebox Live coming and going, while they may show.
  useEffect(() => {
    const again = () => tick(n => n + 1)
    window.addEventListener('resize', again)
    const timer = origin && away !== shareId ? setInterval(again, 1500) : null
    return () => { window.removeEventListener('resize', again); if (timer) clearInterval(timer) }
  }, [Boolean(origin), away === shareId])

  // a map's copy fills the window: the card waits for the person's first press, scroll or key on it
  const [touched, setTouched] = useState(null)
  const waits = useMemo(() => loaded && firstLook(slate), [loaded, shareId])
  useEffect(() => {
    if (!waits || touched === shareId) return undefined
    const acts = ['pointerdown', 'wheel', 'keydown']
    const done = () => setTouched(shareId)
    for (const act of acts) window.addEventListener(act, done, { capture: true, passive: true })
    return () => { for (const act of acts) window.removeEventListener(act, done, { capture: true }) }
  }, [waits, touched, shareId])

  const phone = phoneView || matches('(max-width: 600px)')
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
    held: waits && touched !== shareId && place === 'chip',
    origin,
  })
  // Shown once per slate: marked as they show, so a reload does not show them again.
  // (useOnceDrawn: due is read from the page and the browser's storage while drawing)
  useOnceDrawn(due, () => {
    if (!due) return
    write(starterSeenKey(shareId), new Date().toISOString().slice(0, 10))
    setShown(shareId)
    report('shown', origin)
    // A guest's first library board: the agent runs its example once by itself, while the allowance has a request left.
    const base = { origin, itemId: slate.libraryOrigin?.itemId ?? null, starters, place, done: Boolean(read(STARTER_AUTO_KEY)), automated: automatedBrowser() }
    if (!autoStarter({ ...base, left: 1 })) return
    setChecking(shareId)
    agentRequestsLeft().then(left => {
      if (!mounted.current) return
      setChecking(null)
      const item = autoStarter({ ...base, done: Boolean(read(STARTER_AUTO_KEY)), left })
      if (!item) return
      write(STARTER_AUTO_KEY, shareId)
      report('used', autoKind(item.id))
      setAuto(shareId)
      // the board it ran on: its plainer second try and its ready-made example (growth tick 60) are that board's
      setRun({ shareId, text: item.text, example: autoKind(item.id), board: base.itemId, nonce: Date.now() })
    })
  })
  // Its preview still waiting when the page goes, or when this slate is left for another: abandoned (and one an earlier
  // page left waiting is sent as this one opens).
  useEffect(() => {
    exampleLeftEarlier()
    window.addEventListener('pagehide', exampleLeft)
    return () => { window.removeEventListener('pagehide', exampleLeft); exampleLeft() }
  }, [shareId])
  // Its note goes once the preview it made is kept or discarded.
  const previewed = useRef(false)
  useEffect(() => {
    if (auto !== shareId) return
    if (busy) previewed.current = true
    else if (previewed.current) setAway(shareId)
  }, [busy, auto])

  // What the agent is doing by itself, said above the conversation: never a change nobody asked to keep.
  // It stays while the preview waits for Keep or Discard (busy), which is when it matters: then it says what the agent
  // made and what Keep does, in the brand's amber (the canvas's "not kept yet" tag) so it reads as the board's question.
  if (here && auto === shareId && away !== shareId && available && place === 'panel' && slot) {
    // the board's ready-made example in place of one the agent could not make (growth tick 60): said as such
    const fallback = busy && decision?.shareId === shareId && decision.fallback === true
    const [heading, noteBody] = noteWords(busy, fallback)
    return createPortal(<Box role="status" aria-label={heading} data-agent-starters="auto" data-ready={busy ? '' : undefined}
      sx={{ my: 1, p: 1.5, border: 1, borderColor: busy ? '#c99a3c' : 'divider', bgcolor: busy ? '#fdf1d8' : undefined, borderRadius: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
        <AutoAwesome fontSize="small" color="primary" sx={{ mt: .25 }} aria-hidden="true" />
        <Typography variant="subtitle2" component="h2" sx={{ flex: 1, fontWeight: 700, color: busy ? '#1f3d33' : undefined }}>{heading}</Typography>
        <IconButton size="small" aria-label={STARTER_COPY.close} data-agent-starters-close="" onClick={() => setAway(shareId)} sx={{ mt: -.5, mr: -.5 }}><Close fontSize="small" /></IconButton>
      </Box>
      <Typography variant="body2" color={busy ? '#1f3d33' : 'text.secondary'} sx={{ mt: .25 }}>{noteBody}</Typography>
      {/* Growth tick 55: Keep and Discard right here, the first thing a guest reads, not only at the foot of the panel. */}
      {busy && decision?.shareId === shareId && <Box data-agent-starters-decide="" sx={{ display: 'flex', flexWrap: 'wrap', gap: .5, mt: 1 }}>
        <Button variant="contained" size="small" disabled={decision.disabled} onClick={decision.keep} sx={{ textTransform: 'none' }}>{STARTER_COPY.autoKeepButton}</Button>
        <Button size="small" disabled={decision.disabled} onClick={decision.discard} sx={{ textTransform: 'none', color: '#1f3d33' }}>{STARTER_COPY.autoDiscardButton}</Button>
      </Box>}
    </Box>, slot)
  }
  // Out of the way on a phone, while Live listens, while the conversation is minimised or a preview waits.
  if (checking === shareId || !here || away === shareId || !available || !user?.guest || phone || live || busy || place === null) return null
  const dismiss = () => setAway(shareId)
  const run = (item) => {
    // a guest who picks one has had their first: the agent never runs another by itself
    write(STARTER_AUTO_KEY, shareId)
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
  // Inside Ask Slatebox, under its heading (ConversationPanel's intro slot): never drawn over it. The slot is gone for a
  // moment while one conversation takes another's place ("Build it" ends in one): a portal into nothing throws, and React
  // then takes the whole app off the page.
  if (place === 'panel') {
    if (!slot) return null
    return createPortal(<Box role="region" aria-label={STARTER_COPY.heading} data-agent-starters="panel"
      sx={{ my: 1, p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }}>{body}</Box>, slot)
  }
  // Ask Slatebox closed: a small card under its button (the header's from 1000px wide; over a narrower
  // canvas it stands in the corner with the other cards, clear of Undo and the zoom bar).
  const wide = matches('(min-width: 1000px)')
  const chip = <Paper elevation={4} role="region" aria-label={STARTER_COPY.heading} data-agent-starters="chip"
    sx={{ width: 300, maxWidth: 'min(100%, calc(100vw - 32px))', p: 1.5, borderRadius: 2, ...(wide && { position: 'fixed', right: 16, top: 76, zIndex: 1240 }) }}>
    {body}
  </Paper>
  return wide ? chip : <CornerDockItem order={DOCK_ORDER.starters} fallback={CORNER_CARD}>{chip}</CornerDockItem>
}
