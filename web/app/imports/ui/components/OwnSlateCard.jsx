// "Make your own slate" on a ready-made board its owner has not touched (own-slate-step.mjs, activation P5). After
// OWN_SLATE_WAIT_MS on the page (visible) with no change of theirs (ownChange.mjs: a note saved, a card moved, an agent
// change kept), one card in the corner dock: Make your own slate (/new?again=1) or Not now (or Escape), for good on that
// board. It waits while a dialog is open. Counted with the starter steps (growth.starter own*), kind the board's key.
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../api/common/constants'
import { SAVE_CARD_ARM_MS } from '../../api/common/guest-save.mjs'
import { dismissOwnSlate, ownSlateDismissed, ownSlateDue, ownSlateEligible, ownSlateKind } from '../../api/common/own-slate-step.mjs'
import { OWN_CHANGE_EVENT } from '../common/ownChange.mjs'
import usePhoneView from '../common/usePhoneView'
import useDialogOpen from '../common/useDialogOpen'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'
import OwnSlateView from './OwnSlateView'

const report = (step, kind) => { try { Meteor.callAsync(CONSTANTS.methods.growth.starter, { step, kind }).catch(() => {}) } catch { /* not counted */ } }

/** shareId: the board. premade: premadeBoard(the slate). firstRun: its options.firstRun. isOwner, loaded, overlay, embedded. */
export default function OwnSlateCard({ shareId, premade = false, firstRun = null, isOwner = false, loaded = false, overlay = false, embedded = false }) {
  const phone = usePhoneView()
  const [dismissed, setDismissed] = useState(() => ownSlateDismissed(shareId))
  const [changed, setChanged] = useState(false)
  const [due, setDue] = useState(false)
  const [armed, setArmed] = useState(false)
  const card = useRef(null)
  const kind = ownSlateKind(firstRun)
  const eligible = ownSlateEligible({ premade, isOwner, changed, loaded, overlay, embedded, dismissed })

  // a change of theirs on this board: never again this visit
  useEffect(() => {
    const heard = (event) => { if (event?.detail?.shareId === shareId) setChanged(true) }
    window.addEventListener(OWN_CHANGE_EVENT, heard)
    return () => window.removeEventListener(OWN_CHANGE_EVENT, heard)
  }, [shareId])

  useEffect(() => {
    if (!eligible || due) return undefined
    let visibleMs = 0
    let last = Date.now()
    const timer = setInterval(() => {
      const now = Date.now()
      if (document.visibilityState === 'visible') visibleMs += now - last
      last = now
      if (ownSlateDue({ visibleMs })) setDue(true)
    }, 1000)
    return () => clearInterval(timer)
  }, [eligible, due])

  const dialogUp = useDialogOpen(eligible && due)
  const showing = eligible && due && !dialogUp
  // Shown: said once, and armed a moment after, only once it is really on the screen (on a phone the dock holds it back
  // while another growth card is up: corner-dock.mjs GROWTH_CARDS).
  const said = useRef(false)
  useEffect(() => {
    if (!showing) return undefined
    let timer = null
    let observer = null
    const seen = () => {
      if (timer || !card.current?.getClientRects().length) return
      observer?.disconnect()
      if (!said.current) { said.current = true; report('ownShown', kind) }
      timer = setTimeout(() => setArmed(true), SAVE_CARD_ARM_MS)
    }
    seen()
    if (!timer && typeof ResizeObserver === 'function' && card.current) {
      observer = new ResizeObserver(seen)
      observer.observe(card.current)
    }
    return () => { clearTimeout(timer); observer?.disconnect() }
  }, [showing, kind])

  if (!showing) return null
  const putAway = () => { dismissOwnSlate(shareId); setDismissed(true); report('ownDismissed', kind) }
  const go = () => { dismissOwnSlate(shareId); report('ownUsed', kind) }
  return <CornerDockItem order={DOCK_ORDER.ownSlate} growth="ownSlate" fallback={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250 }}>
    <OwnSlateView cardRef={card} armed={armed} phone={phone} onGo={go} onDismiss={putAway} />
  </CornerDockItem>
}
