import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useLocation } from '../router'
import { useAtomValue, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import Close from '@mui/icons-material/Close'
import ContentCopy from '@mui/icons-material/ContentCopy'
import { conversationMinimised, conversationOpen, currentSlate, isShareDialogOpen, slatePrivacy } from '../jotai/atoms'
import CONSTANTS from '../../api/common/constants'
import { CORNER_CARD, CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'
import { nudgeSeenKey, slateNoteCount } from '../../api/common/guest-save.mjs'
import { TEAMMATE_COPY, TEAMMATE_KEPT_EVENT, TEAMMATE_SEEN_KEY, agentMadeAway, agentMadeAwayKey, editLinkUrl, quietOver, teammateCopy, teammateKeptAt, teammateKeptKey, teammateReason, teammateRoom, teammateWaitMs } from '../../api/common/teammate-nudge.mjs'
import { growthOn, privacySignal } from '../../api/common/growth.mjs'
import { SEND_LABEL, canSendLink, sendLink } from '../../api/client/send-link.mjs'
import useOnceDrawn from '../common/useOnceDrawn'
import usePhoneView from '../common/usePhoneView'
import { handsBusy, onHandsOff } from '../../api/client/hands.mjs'
import { cardSurface } from './cards/BalancedCard'
import { landedOn } from '../../api/common/landed.mjs'
import { onOwnChange } from '../common/ownChange.mjs'
import { CARD } from '../../api/common/card-tokens.mjs'

const read = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { localStorage.setItem(key, value) } catch { /* private mode: shown this visit only */ } }
const today = () => new Date().toISOString().slice(0, 10)
const matches = (query) => typeof window.matchMedia === 'function' && window.matchMedia(query).matches
// The Listening UI (Slatebox Live's bar and badge) and the guest's save card sit in the same corner.
const listening = () => Boolean(document.querySelector('[data-live-bar],[data-live-badge]'))
const saveCardShowing = () => Boolean(document.querySelector('[data-guest-save-nudge]'))
// The card on screen, and why (growth funnel teammate-shown, once per account): Slatebox Cloud only, never with Do Not
// Track or Global Privacy Control.
function reportShown(reason) {
  if (!Meteor.userId() || !growthOn(Meteor.settings) || privacySignal()) return
  Meteor.callAsync(CONSTANTS.methods.growth.teammate, { step: 'shown', reason }).catch(() => {})
}
// The edit link copied or sent from "Made by <agent> for you" (growth funnel agent-slate-link-copied, once per slate,
// the server checks the slate is the caller's and agent-made). Same rules as above.
function reportAgentCopied(slateId, how) {
  if (!Meteor.userId() || !growthOn(Meteor.settings) || privacySignal() || typeof slateId !== 'string') return
  Meteor.callAsync(CONSTANTS.methods.growth.teammate, { step: 'agent-copied', slateId, how }).catch(() => {})
}
/** A small burst from the Copy button (feedback is fun); reduced motion gets a still "Link copied" note instead. */
function cheerCopy(button) {
  const box = button?.getBoundingClientRect?.()
  const origin = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null
  import('../delight').then(({ celebrate, play }) => { play('pop'); celebrate({ size: 'small', origin, reason: 'copied' }) }).catch(() => {})
}

/**
 * "Bring a teammate" (teammate-nudge.mjs): once the person has made something on their own private slate, a small
 * card in the corner dock offers its edit link, copied or sent through the device's share sheet, without opening
 * Share. Once in a while per browser, never on a phone, never over the conversation, the Listening UI or the guest's
 * save card. The share it makes is counted with its source (nudge-copy, nudge-send).
 */
export default function TeammateNudge() {
  const { pathname } = useLocation()
  const shareId = /^\/canvas\/([^/]+)/.exec(pathname)?.[1] ?? null
  const user = useTracker(() => {
    const u = Meteor.user()
    return u ? { id: u._id, guest: u.isAnonymous === true, student: Boolean(u.classroom?.student) } : null
  }, [])
  const slate = useAtomValue(currentSlate)
  const privacy = useAtomValue(slatePrivacy)
  const setPrivacy = useSetAtom(slatePrivacy)
  const openShare = useSetAtom(isShareDialogOpen)
  const open = useAtomValue(conversationOpen)
  const minimised = useAtomValue(conversationMinimised)
  const phoneView = usePhoneView()
  const [shown, setShown] = useState(false)
  const [away, setAway] = useState(null)
  const [busy, setBusy] = useState(false)
  // after a press: { state: 'copied' | 'sent' | 'manual' | 'failed', url }
  const [result, setResult] = useState(null)
  const [, tick] = useState(0)
  const base = useRef({ shareId: null, at: 0, notes: 0, saveSeen: false })
  const field = useRef(null)
  const copyButton = useRef(null)
  const loaded = Boolean(shareId && slate && slate.shareId === shareId)
  const notes = loaded ? slateNoteCount(slate) : 0
  // an agent result kept on this slate (markTeammateKept: a Keep in either conversation, or the start plan built)
  const keptAt = loaded ? teammateKeptAt(read(teammateKeptKey(shareId))) : null
  const saveShowing = loaded && saveCardShowing()
  // What landed on their empty slate by itself (landed.mjs) is nothing they added: its notes don't count, until their own hand changes something.
  const [hand, setHand] = useState(null)
  useEffect(() => (shareId ? onOwnChange(shareId, () => setHand(shareId)) : undefined), [shareId])
  const onlyLanded = loaded && hand !== shareId && Boolean(landedOn(shareId))
  // a slate an outside agent made for this person (Canvas.jsx sets it from agent-made.mjs): who made it
  const agentMade = loaded && typeof slate.madeByAgent === 'string' ? slate.madeByAgent : null
  // the owner put "Made by <agent> for you" away on this slate (sticks per slate in this browser)
  const agentAway = loaded && agentMadeAway(read(agentMadeAwayKey(shareId)))
  const [why, setWhy] = useState(null)
  // who opens this slate already ({ shareId, openTo }), asked once the card would show (teammateRoom)
  const [others, setOthers] = useState(null)

  // A slate opening (or another one), or the guest's save card having its turn (on screen, or first marked seen):
  // the count and the clock start again, so the card waits for two more notes and a quiet minute after either.
  useEffect(() => {
    if (!loaded) return
    const saveSeen = Boolean(read(nudgeSeenKey(shareId)))
    if (base.current.shareId !== shareId) {
      base.current = { shareId, at: Date.now(), notes, saveSeen }
      setShown(false)
      setWhy(null)
      setResult(null)
    } else if (!shown && (saveShowing || (saveSeen && !base.current.saveSeen))) {
      base.current = { shareId, at: Date.now(), notes, saveSeen }
    } else if (onlyLanded) base.current.notes = notes
  })
  const since = base.current.shareId === shareId ? Date.now() - base.current.at : 0
  useEffect(() => {
    if (!loaded || shown) return undefined
    const wait = teammateWaitMs({ guest: Boolean(user?.guest), sinceMs: since, keptAt, now: Date.now(), agentMade, agentAway })
    const timer = setTimeout(() => tick(n => n + 1), wait + 50)
    return () => clearTimeout(timer)
  }, [loaded, shown, shareId, notes, keptAt, user?.guest, agentMade, agentAway])
  useEffect(() => {
    const again = () => tick(n => n + 1)
    window.addEventListener('resize', again)
    window.addEventListener(TEAMMATE_KEPT_EVENT, again)
    return () => { window.removeEventListener('resize', again); window.removeEventListener(TEAMMATE_KEPT_EVENT, again) }
  }, [])

  const phone = phoneView || matches('(max-width: 600px)') // (a phone on its side is wider than 600)
  const covered = (open && !minimised && !matches('(min-width: 1000px)')) || listening()
  const due = !shown && loaded ? teammateReason({
    own: Boolean(user?.id && slate.userId === user.id),
    private: privacy?.isPrivate === true,
    student: Boolean(user?.student),
    phone,
    covered,
    quiet: quietOver(read(TEAMMATE_SEEN_KEY), today()),
    guest: Boolean(user?.guest),
    saveSeen: Boolean(read(nudgeSeenKey(shareId))),
    saveShowing,
    notes,
    baseNotes: base.current.shareId === shareId && !onlyLanded ? base.current.notes : notes,
    sinceMs: since,
    keptAt,
    now: Date.now(),
    agentMade,
    agentAway,
  }) : null
  const asking = Boolean(due) && others?.shareId !== shareId
  useEffect(() => {
    if (!asking) return undefined
    let here = true
    const say = (openTo) => { if (here) setOthers({ shareId, openTo }) }
    Meteor.callAsync(CONSTANTS.methods.slates.open, { shareId, openTo: true }).then((answer) => say(answer?.openTo), () => say(undefined))
    return () => { here = false }
  }, [asking, shareId])
  const ready = teammateRoom(others, shareId) ? due : null
  // never while they type or hold a press: asked again once their hands are off
  const reason = ready && !handsBusy() ? ready : null
  const waiting = Boolean(ready && !reason)
  useEffect(() => (waiting ? onHandsOff(() => tick(n => n + 1)) : undefined), [waiting])
  // Marked as it shows, so a reload or another slate does not show it again for a while. Not the agent-made card: it
  // comes back on that slate until shared or put away, and leaves the once-in-a-while card's turn alone.
  // (useOnceDrawn: the reason comes with time)
  useOnceDrawn(reason, () => {
    if (!reason) return
    if (reason !== 'agent-made') write(TEAMMATE_SEEN_KEY, today())
    setShown(true)
    setWhy(reason)
    reportShown(reason)
  })

  if (!shown || !loaded || phone || covered || away === shareId) return null
  // shared another way meanwhile (the Share dialog): nothing left to ask
  if (!result && privacy?.isPrivate !== true) return null
  const isAgentCard = why === 'agent-made'
  // put away: for this visit; on an agent-made slate, for good on this slate (unless it was just shared: nothing to keep)
  const dismiss = () => {
    if (isAgentCard && !result) write(agentMadeAwayKey(shareId), today())
    setAway(shareId)
  }

  // The slate's edit link, as the Share dialog's "Create edit link" makes it, counted with where it came from.
  async function makeLink(send) {
    const answer = await Meteor.callAsync(CONSTANTS.methods.slateAccess.configureLink, {
      slateId: slate.options?.id, type: 'unlisted', permission: 'EDIT', source: send ? 'nudge-send' : 'nudge-copy',
    })
    const url = editLinkUrl(answer?.accessKey, window.location.origin)
    if (!url) throw new Error('no link')
    setPrivacy({ isPublic: false, isPrivate: false, isUnlisted: true })
    return url
  }
  // copied or sent: on an agent-made slate, counted once and cheered (a small burst; a still note with reduced motion)
  function landed(state, url) {
    setResult({ state, url })
    if (!isAgentCard || (state !== 'copied' && state !== 'sent')) return
    reportAgentCopied(slate.options?.id, state === 'sent' ? 'send' : 'copy')
    if (state === 'copied') cheerCopy(copyButton.current)
  }
  async function copyNow(url) {
    try { await navigator.clipboard.writeText(url); landed('copied', url) }
    catch { setResult({ state: 'manual', url }) }
  }
  async function press(send) {
    if (busy) return
    setBusy(true)
    try {
      if (send) {
        const url = await makeLink(true)
        const sent = await sendLink({ url, title: slate.options?.name || '' })
        // the sheet closed, or the browser would not open it this late: the link to copy instead
        if (sent === 'sent') landed('sent', url)
        else setResult({ state: 'manual', url })
        return
      }
      // Copied in the press itself where the browser can wait for the link (a promised clipboard item), so it
      // still counts as the person's own action once the server answers.
      const link = makeLink(false)
      if (typeof window.ClipboardItem === 'function' && typeof navigator.clipboard?.write === 'function') {
        try {
          await navigator.clipboard.write([new window.ClipboardItem({ 'text/plain': link.then(url => new Blob([url], { type: 'text/plain' })) })])
          landed('copied', await link)
          return
        } catch { /* below: copy it the plain way, or show it */ }
      }
      await copyNow(await link)
    } catch {
      setResult({ state: 'failed', url: null })
    } finally {
      setBusy(false)
    }
  }

  const copy = teammateCopy(why, agentMade)
  const words = result?.state === 'copied' ? TEAMMATE_COPY.copied : result?.state === 'sent' ? TEAMMATE_COPY.sent
    : result?.state === 'manual' ? TEAMMATE_COPY.selectToCopy : result?.state === 'failed' ? TEAMMATE_COPY.failed : copy.body
  return <CornerDockItem order={DOCK_ORDER.teammate} growth="teammate" fallback={CORNER_CARD}>
  <Paper elevation={4} role="region" aria-label={copy.title} data-teammate-nudge={result?.state || ''} data-teammate-why={why || ''}
    sx={{ ...cardSurface, p: `${CARD.pad}px`, width: 320, maxWidth: 'min(100%, calc(100vw - 32px))' }}>
    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
      <Typography variant="subtitle2" component="h2" sx={{ flex: 1, fontWeight: 700 }}>{copy.title}</Typography>
      <IconButton size="small" aria-label="Close" onClick={dismiss} sx={{ mt: -.5, mr: -.5 }}><Close fontSize="small" /></IconButton>
    </Box>
    <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }} role={result ? 'status' : undefined}>{words}</Typography>
    {result?.state === 'manual' && result.url && <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
      <Box component="input" ref={field} aria-label="Edit link" readOnly value={result.url} onFocus={e => e.target.select()}
        sx={{ flex: 1, minWidth: 0, color: 'text.primary', bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 1, font: 'inherit', fontSize: 13, p: .75 }} />
      <Button size="small" variant="contained" sx={{ textTransform: 'none' }} data-teammate-nudge-copy-again=""
        onClick={() => copyNow(result.url).then(() => field.current?.select())}>Copy</Button>
    </Box>}
    <Box sx={{ display: 'flex', gap: 1, mt: 1.5, flexWrap: 'wrap' }}>
      {!result && <>
        {/* On a slate an agent made, Copy edit link is the one big action: one tap, the link copied (agent-slate-share-loop) */}
        <Button ref={copyButton} size={isAgentCard ? 'medium' : 'small'} variant="contained" disabled={busy} data-teammate-nudge-copy=""
          startIcon={isAgentCard ? <ContentCopy fontSize="small" /> : undefined}
          sx={{ textTransform: 'none', ...(isAgentCard && { flexBasis: '100%', minHeight: 44, fontWeight: 600 }) }}
          onClick={() => press(false)}>{TEAMMATE_COPY.copy}</Button>
        {canSendLink() && <Button size="small" variant="outlined" disabled={busy} data-teammate-nudge-send="" sx={{ textTransform: 'none' }}
          onClick={() => press(true)}>{SEND_LABEL}</Button>}
        <Button size="small" disabled={busy} data-teammate-nudge-later="" sx={{ textTransform: 'none' }} onClick={dismiss}>{TEAMMATE_COPY.later}</Button>
      </>}
      {result && <>
        <Button size="small" data-teammate-nudge-settings="" sx={{ textTransform: 'none' }}
          onClick={() => { dismiss(); openShare(true) }}>{TEAMMATE_COPY.settings}</Button>
        <Button size="small" sx={{ textTransform: 'none' }} onClick={dismiss}>Done</Button>
      </>}
    </Box>
  </Paper>
  </CornerDockItem>
}
