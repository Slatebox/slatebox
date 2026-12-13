// "Keep what you made here" (joiner-keep.mjs): someone with no account (or a guest) who took part on someone else's slate
// gets a card in the corner dock after real participation, never on arrival: their own change saved (edit), or a minute
// live beside someone with something of their own done (live). Keep this slate puts it in My slates (the server's
// keepNativeEdit sign-in, where this visitor may keep it), with a small burst, then the save-your-work dialog asks for an
// account (Google, a passkey or email). Start your own slate opens /new?ref=shared-join&from=<moment>. Not now (or Escape)
// puts it away on that slate for good. It replaces the slim "Keep in My slates · Dismiss" bar, which said no reason.
//
// It waits while a dialog is open (useDialogOpen), so it is never drawn, said or armed under a backdrop. On a phone it is
// the one growth card shown (corner-dock.mjs GROWTH_CARDS). Counted in the growth funnel (joinerReport.js).
import React, { useEffect, useRef, useState } from 'react'
import { Accounts } from 'meteor/accounts-base'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue } from 'jotai'
import { collaborationUsers } from '../jotai/atoms'
import CONSTANTS from '../../api/common/constants'
import { accountKind } from '../../api/common/account-kind.mjs'
import { isCloudEdition } from '../../api/common/edition.mjs'
import { SAVE_CARD_ARM_MS, isPersonEdit } from '../../api/common/guest-save.mjs'
import { VIEWER_INPUTS, isViewerInput } from '../../api/common/viewer-copy.mjs'
import {
  JOINER_EDIT_EVENT, JOINER_WORDS, dismissJoinerCard, joinerCardEligible, joinerCardStays, joinerDismissed, joinerMoment,
} from '../../api/common/joiner-keep.mjs'
import usePhoneView from '../common/usePhoneView'
import useDialogOpen from '../common/useDialogOpen'
import { useSaveYourWork } from './saveYourWork'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'
import { keepPendingJoiner, reportJoiner } from './joinerReport'
import JoinerKeepView from './JoinerKeepView'

const shownKey = (shareId) => `sb-joiner-keep-shown:${shareId}`

/**
 * The canvas saw its person's own change saved on this slate while they have no saved account (Canvas.jsx save()): the
 * joiner card counts it (joinerMoment 'edit'). Members are never told.
 */
export function markJoinerEdit(shareId, type) {
  try {
    if (!shareId || !isPersonEdit(type)) return
    const user = Meteor.user()
    if (Meteor.userId() && user?.isAnonymous !== true) return
    window.dispatchEvent(new CustomEvent(JOINER_EDIT_EVENT, { detail: { shareId, at: Date.now() } }))
  } catch { /* never in the way of the edit */ }
}

/** The small burst on a keep (feedback is fun): reduced motion gets a still "saved" note instead. */
function cheerKeep(button) {
  const box = button?.getBoundingClientRect?.()
  const origin = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null
  import('../delight').then(({ celebrate, play }) => { play('pop'); celebrate({ size: 'small', origin, reason: 'kept' }) }).catch(() => {})
}

/**
 * shareId: the slate. loaded: it is drawn. overlay: a drawing or page over the canvas. embedded: another site's frame.
 * isOwner, sameTeam, editor: who is looking. keep: the canvas's keep offer for this slate ({ proof, slateId, visitor }:
 * the server said this visitor may keep it), or null.
 */
export default function JoinerKeepCard({ shareId, loaded = false, overlay = false, embedded = false, isOwner = false, sameTeam = false, editor = false, keep = null }) {
  const account = useTracker(() => accountKind({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), user: Meteor.user() }), [])
  const others = useAtomValue(collaborationUsers)
  const othersHere = Array.isArray(others) ? others.length : 0
  const phone = usePhoneView()
  const saveYourWork = useSaveYourWork()
  const cloud = isCloudEdition(Meteor.settings)
  const [dismissed, setDismissed] = useState(() => joinerDismissed(shareId))
  const [moment, setMoment] = useState(null)
  const [status, setStatus] = useState('ready')
  const [message, setMessage] = useState('')
  const [armed, setArmed] = useState(false)
  const card = useRef(null)
  const keepButton = useRef(null)
  const busy = useRef(false)
  const othersNow = useRef(0)
  othersNow.current = othersHere
  // while the keep signs in (the account loading) and once kept (Create a free account, the guest the keep made), the card
  // stays; saved, it goes (joinerCardStays)
  const eligible = joinerCardEligible({ cloud, account, loaded, overlay, embedded, isOwner, sameTeam, editor, dismissed }) || joinerCardStays({ status, account, dismissed })

  // Real participation: their own changes saved (markJoinerEdit), and time live beside someone with a pan, zoom or click.
  useEffect(() => {
    if (!eligible || moment || typeof window === 'undefined') return undefined
    let edits = 0
    let lastEdit = 0
    let interactions = 0
    let liveMs = 0
    let last = Date.now()
    const tick = () => {
      const now = Date.now()
      if (document.visibilityState === 'visible' && othersNow.current > 0) liveMs += now - last
      last = now
      const found = joinerMoment({ edits, saved: edits > 0, sinceEditMs: lastEdit ? now - lastEdit : 0, liveMs, interactions })
      if (found) setMoment(found)
    }
    const edited = (event) => {
      if (event?.detail?.shareId !== shareId) return
      edits += 1
      lastEdit = Date.now()
    }
    const input = (event) => {
      if (!isViewerInput({ type: event.type, trusted: event.isTrusted, onCard: Boolean(card.current?.contains(event.target)) })) return
      interactions += 1
    }
    const timer = setInterval(tick, 500)
    const done = new AbortController()
    window.addEventListener(JOINER_EDIT_EVENT, edited, { signal: done.signal })
    VIEWER_INPUTS.forEach((type) => window.addEventListener(type, input, { capture: true, passive: true, signal: done.signal }))
    return () => { clearInterval(timer); done.abort() }
  }, [eligible, moment, shareId])

  // It waits while a dialog is open (the save-your-work dialog after a keep included): never under a backdrop.
  const dialogUp = useDialogOpen(Boolean(eligible && moment))
  const showing = Boolean(eligible && moment && !dialogUp)

  // Shown: said once per slate in a tab, once it is really on the screen (the phone's dock may hold it back); armed a
  // moment after it appears.
  useEffect(() => {
    if (!showing) { setArmed(false); return undefined }
    let timer = null
    let observer = null
    const seen = () => {
      if (timer || !card.current?.getClientRects().length) return
      observer?.disconnect()
      try {
        if (!sessionStorage.getItem(shownKey(shareId))) {
          sessionStorage.setItem(shownKey(shareId), '1')
          reportJoiner('shown', moment)
        }
      } catch { reportJoiner('shown', moment) }
      timer = setTimeout(() => setArmed(true), SAVE_CARD_ARM_MS)
    }
    seen()
    if (!timer && typeof ResizeObserver === 'function' && card.current) {
      observer = new ResizeObserver(seen)
      observer.observe(card.current)
    }
    return () => { clearTimeout(timer); observer?.disconnect() }
  }, [showing, shareId, moment])

  async function keepIt() {
    if (busy.current || !keep || Meteor.userId()) return
    busy.current = true
    setStatus('keeping')
    setMessage('')
    reportJoiner('clicked', `${moment}-keep`)
    try {
      // the admission again on this connection (the network may have reconnected), then the keep sign-in
      await Meteor.callAsync(CONSTANTS.methods.organizations.trackGuest, { slateId: keep.slateId, guestCollaboratorId: keep.visitor })
      await new Promise((resolve, reject) => Accounts.callLoginMethod({
        methodArguments: [{ keepNativeEdit: { key: shareId, proof: keep.proof } }],
        userCallback: (error) => (error ? reject(error) : resolve()),
      }))
      try { sessionStorage.removeItem('nativeEdit:' + shareId) } catch { /* private browsing */ }
      setStatus('kept')
      keepPendingJoiner(moment, 'keep')
      // the guest account the keep made: its funnel row may be a moment behind
      reportJoiner('kept', moment, { retryMs: 5000 })
      cheerKeep(keepButton.current)
      // then the save-your-work flow: an account, so the slate is there on any device (the card waits while it is open)
      saveYourWork({ message: JOINER_WORDS.saveMessage, returnAfterSave: true })
    } catch (error) {
      if (error?.error === 'keep-unavailable') {
        setStatus('gone')
        setMessage(JOINER_WORDS.gone)
      } else {
        setStatus('ready')
        setMessage(JOINER_WORDS.failed)
      }
    } finally { busy.current = false }
  }
  function started() {
    keepPendingJoiner(moment, 'start')
    reportJoiner('clicked', `${moment}-start`)
  }
  function putAway() {
    dismissJoinerCard(shareId)
    setDismissed(true)
    if (status !== 'kept') reportJoiner('dismissed', moment)
  }

  if (!showing) return null
  return <CornerDockItem order={DOCK_ORDER.joinerKeep} growth="joinerKeep" fallback={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250 }}>
    <JoinerKeepView moment={moment} canKeep={Boolean(keep) && account === 'none'} status={status} message={message} armed={armed} phone={phone}
      cardRef={card} keepRef={keepButton} onKeep={keepIt} onStart={started} onSave={() => saveYourWork({ message: JOINER_WORDS.saveMessage, returnAfterSave: true })} onDismiss={putAway} />
  </CornerDockItem>
}
