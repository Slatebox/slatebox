// "Make this slate your own" (viewer-copy.mjs): a guest looking at someone else's slate (a shared link, a public slate, an
// embed) gets a small card once they have engaged (VIEWER_ENGAGE_MS on the canvas, or a pan, zoom or click and a pause).
// Make your own copy makes a guest copy in one click (slates.copy: a guest account first when there is none), with a small
// burst, and opens it: the copy is the guest's own slate, so the save-your-work card takes over there (GuestSaveNudge),
// a few seconds after it lands or right after the guest's first pan or click on it (the copy is marked: viewerCopiedKey).
// Start your own slate opens /new?ref=viewer-copy&from=<surface>. Not now (or Escape) puts it away on that slate for good.
// Never for the slate's owner, its team, an editor, a commenter or a member (viewerCardEligible); Slatebox Cloud only.
// No Make your own copy where the owner turned copying off (options.allowCopy false: slates.copy refuses it then); the
// card names who shared the slate when the canvas knows (viewerCardLine).
//
// On a canvas it sits in the corner dock (CanvasCornerDock.jsx) right above the who's-here row, clear of the "Made with
// Slatebox" chip; on a phone it is the one growth card shown. In an embed (no dock) it is a slim card in the frame's corner,
// and both buttons open the whole tab: the copy is made there (?viewer-copy=embed), where the guest can keep it.
//
// Counted in the growth funnel (viewerCopyReport.js, growth.mjs VIEWER_STEPS): shown, pressed (copy or start), put away,
// the copy made, and a sign-up after (ViewerCopySignup.jsx).
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import ContentCopy from '@mui/icons-material/ContentCopy'
import { useLocation, useNavigate } from '../router'
import { accountKind } from '../../api/common/account-kind.mjs'
import { isCloudEdition } from '../../api/common/edition.mjs'
import { SAVE_CARD_ARM_MS, viewerCopiedKey } from '../../api/common/guest-save.mjs'
import {
  VIEWER_COPY_WORDS, VIEWER_INPUTS, dismissViewerCard, isViewerInput, viewerCanCopy, viewerCardEligible, viewerCardLine, viewerCopyAsked,
  viewerCopyHref, viewerCopyName, viewerDismissed, viewerEngaged, viewerStartHref, viewerSurfaceOf, VIEWER_COPY_PARAM,
} from '../../api/common/viewer-copy.mjs'
import copySlate from '../../api/client/copySlate'
import { openMadeSlateEditing } from '../common/phoneView.mjs'
import usePhoneView from '../common/usePhoneView'
import useDialogOpen from '../common/useDialogOpen'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'
import { keepPendingViewer, reportViewer } from './viewerCopyReport'

// In an embed there is no dock: the frame's own bottom-right corner.
const PLACE = { position: 'fixed', right: 8, bottom: 8, zIndex: 1250, maxWidth: 'calc(100vw - 16px)' }
const shownKey = (shareId) => `sb-viewer-copy-shown:${shareId}`
const big = { textTransform: 'none', fontWeight: 600, minHeight: 44, justifyContent: 'center' }

/** The small burst on a copy made (feedback is fun): reduced motion gets a still "ready" note instead. */
function cheerCopy(button) {
  const box = button?.getBoundingClientRect?.()
  const origin = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null
  import('../delight').then(({ celebrate, play }) => { play('pop'); celebrate({ size: 'small', origin, reason: 'landed' }) }).catch(() => {})
}

/**
 * shareId, name: the slate looked at. loaded: it is drawn. overlay: a drawing or page over the canvas. embedded: drawn in
 * another site's frame. isPublic: a public slate (anyone may copy it). allowCopy: its options.allowCopy (false: the owner
 * turned copying off, so no Make your own copy). sharer: who shared it, as the arrival line names them (organizations.
 * trackGuest; '' when unknown). isOwner, sameTeam, editor, commenter: who is looking.
 */
export default function ViewerCopyCard({ shareId, name = '', loaded = false, overlay = false, embedded = false, isPublic = false, allowCopy = true, sharer = '', isOwner = false, sameTeam = false, editor = false, commenter = false }) {
  const account = useTracker(() => accountKind({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), user: Meteor.user() }), [])
  const navigate = useNavigate()
  const { search } = useLocation()
  const phone = usePhoneView()
  const cloud = isCloudEdition(Meteor.settings)
  const [dismissed, setDismissed] = useState(() => viewerDismissed(shareId))
  const [engaged, setEngaged] = useState(false)
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const card = useRef(null)
  const copyButton = useRef(null)
  const asked = useRef(false)
  const who = { cloud, account, loaded, overlay, isOwner, sameTeam, editor, commenter }
  const eligible = viewerCardEligible({ ...who, dismissed })
  const surface = viewerSurfaceOf({ embedded, isPublic })
  const canCopy = viewerCanCopy({ isPublic, allowCopy })

  // Engaged: time on the canvas with the page visible, or a pan, zoom or click (not on the card) and a pause after it.
  useEffect(() => {
    if (!eligible || engaged || typeof window === 'undefined') return undefined
    let visibleMs = 0
    let interactions = 0
    let lastInput = 0
    let last = Date.now()
    const tick = () => {
      const now = Date.now()
      if (document.visibilityState === 'visible') visibleMs += now - last
      last = now
      if (viewerEngaged({ visibleMs, interactions, sinceInteractionMs: lastInput ? now - lastInput : 0 })) setEngaged(true)
    }
    const input = (event) => {
      if (!isViewerInput({ type: event.type, trusted: event.isTrusted, onCard: Boolean(card.current?.contains(event.target)) })) return
      interactions += 1
      lastInput = Date.now()
    }
    const timer = setInterval(tick, 500)
    const done = new AbortController()
    VIEWER_INPUTS.forEach((type) => window.addEventListener(type, input, { capture: true, passive: true, signal: done.signal }))
    return () => { clearInterval(timer); done.abort() }
  }, [eligible, engaged])

  // It waits while a dialog is open (shared-link sign-up 2026-12-13: a TEST walk found it armed under a dialog's backdrop,
  // where it could not be pressed): never drawn, said as shown or armed there.
  const dialogUp = useDialogOpen(eligible && engaged)
  const showing = eligible && engaged && !dialogUp
  // Shown: said once per slate in a tab (an account's is counted once anyway); armed a moment after it appears. On a phone
  // the dock keeps it hidden while another growth card is up (corner-dock.mjs GROWTH_CARDS): said and armed only once
  // it is really on the screen.
  useEffect(() => {
    if (!showing) return undefined
    let timer = null
    let observer = null
    const seen = () => {
      if (timer || !card.current?.getClientRects().length) return
      observer?.disconnect()
      try {
        if (!sessionStorage.getItem(shownKey(shareId))) {
          sessionStorage.setItem(shownKey(shareId), '1')
          reportViewer('shown', surface)
        }
      } catch { reportViewer('shown', surface) }
      timer = setTimeout(() => setArmed(true), SAVE_CARD_ARM_MS)
    }
    seen()
    if (!timer && typeof ResizeObserver === 'function' && card.current) {
      observer = new ResizeObserver(seen)
      observer.observe(card.current)
    }
    return () => { clearTimeout(timer); observer?.disconnect() }
  }, [showing, shareId, surface])

  async function makeCopy(from = surface, { pressed = true } = {}) {
    if (busy) return
    setBusy(true)
    setError(null)
    if (pressed) reportViewer('clicked', `${from}-copy`)
    try {
      // The server makes the copy from the stored slate (slates.copy); a visitor gets a guest account first.
      const copied = await copySlate(shareId, { name: viewerCopyName(name) })
      // the save card asks on the copy a few seconds after it lands (guest-save.mjs copiedCounts)
      try { localStorage.setItem(viewerCopiedKey(copied), String(Date.now())) } catch { /* private mode: it waits for an edit */ }
      keepPendingViewer(from, 'copy')
      reportViewer('copy', from, { retryMs: 5000 })
      cheerCopy(copyButton.current)
      openMadeSlateEditing(copied)
      navigate(`/canvas/${copied}`)
    } catch {
      setError(VIEWER_COPY_WORDS.failed)
      setBusy(false)
    }
  }

  // Make your own copy pressed inside an embed opened this tab with ?viewer-copy=embed: the copy is made here, once.
  useEffect(() => {
    const from = viewerCopyAsked(search)
    if (!from || asked.current || embedded || !canCopy || !viewerCardEligible({ ...who, dismissed: false })) return
    asked.current = true
    const params = new URLSearchParams(search)
    params.delete(VIEWER_COPY_PARAM)
    const rest = params.toString()
    navigate(`/canvas/${shareId}${rest ? `?${rest}` : ''}`, { replace: true })
    makeCopy(from, { pressed: false })
  }, [search, embedded, canCopy, loaded, account, isOwner, sameTeam, editor, commenter, overlay, cloud])

  function putAway() {
    dismissViewerCard(shareId)
    setDismissed(true)
    reportViewer('dismissed', surface)
  }
  function started() {
    keepPendingViewer(surface, 'start')
    reportViewer('clicked', `${surface}-start`)
  }
  function embedCopy() {
    keepPendingViewer(surface, 'copy')
    reportViewer('clicked', `${surface}-copy`)
  }

  if (!showing) return null
  const target = embedded ? { target: '_top', rel: 'noopener' } : {}
  const copyProps = embedded
    ? { component: 'a', href: viewerCopyHref(shareId, surface), ...target, onClick: embedCopy }
    : { onClick: () => makeCopy() }

  const content = (
    <Paper ref={card} elevation={6} role="region" aria-label={VIEWER_COPY_WORDS.label} data-viewer-copy-card={surface}
      data-viewer-copy-armed={armed ? '' : undefined} data-viewer-copy-can-copy={canCopy ? '' : undefined}
      onKeyDown={(event) => { if (event.key === 'Escape') putAway() }}
      sx={{
        position: 'relative', width: embedded ? 300 : phone ? 'calc(100vw - 32px)' : 320, maxWidth: 'min(100%, calc(100vw - 16px))',
        p: embedded ? 1.5 : 2, pr: 5, borderRadius: 2, borderLeft: 4, borderColor: 'primary.main', boxSizing: 'border-box',
        // no press lands until it is armed: a click aimed at the canvas as it slid in
        pointerEvents: armed ? 'auto' : 'none',
        animation: 'sbViewerCopyIn .22s ease-out',
        '@keyframes sbViewerCopyIn': { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'none' } },
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        '@media print': { display: 'none' },
      }}>
      <IconButton size="small" aria-label={VIEWER_COPY_WORDS.dismiss} data-viewer-copy-dismiss="" onClick={putAway}
        sx={{ position: 'absolute', top: 4, right: 4, width: 36, height: 36 }}>
        <CloseIcon fontSize="small" />
      </IconButton>
      <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700, lineHeight: 1.3 }}>{VIEWER_COPY_WORDS.title}</Typography>
      {!embedded && <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }} data-viewer-copy-line="">{viewerCardLine({ canCopy, sharer })}</Typography>}
      <Box sx={{ display: 'grid', gap: 1, mt: embedded ? 1 : 1.5 }}>
        {canCopy && <Button ref={copyButton} variant="contained" fullWidth data-viewer-copy-copy="" startIcon={<ContentCopy />} disabled={busy}
          {...copyProps} sx={big}>{busy ? VIEWER_COPY_WORDS.copying : VIEWER_COPY_WORDS.copy}</Button>}
        <Button variant={canCopy ? 'outlined' : 'contained'} fullWidth component="a" href={viewerStartHref(surface)} {...target}
          data-viewer-copy-start="" onClick={started} sx={big}>{VIEWER_COPY_WORDS.start}</Button>
        {error && <Typography variant="body2" color="error" role="alert">{error}</Typography>}
      </Box>
    </Paper>
  )
  if (embedded) return <Box sx={PLACE}>{content}</Box>
  return <CornerDockItem order={DOCK_ORDER.viewerCopy} growth="viewerCopy" fallback={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250 }}>
    {content}
  </CornerDockItem>
}
