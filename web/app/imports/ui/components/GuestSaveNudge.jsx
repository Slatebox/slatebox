import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useLocation } from '../router'
import { useAtomValue, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import KeyIcon from '@mui/icons-material/Key'
import SaveOutlined from '@mui/icons-material/SaveOutlined'
import { conversationMinimised, conversationOpen, currentSlate, globalMessage, registrationDetails } from '../jotai/atoms'
import { isMember } from '../../api/common/account-kind.mjs'
import CONSTANTS from '../../api/common/constants'
import { saveCardMethodKind, saveCardOutcomeKind, saveCardShownKind } from '../../api/common/growth.mjs'
import { useSaveYourWork } from './AccountMenu'
import { reportPrompt, reportSaveCard, reportSaveConverted, reportSaveMethod } from './billing/report-prompt'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'
import { markTeammateKept } from '../../api/common/teammate-nudge.mjs'
import { markOwnUse } from '../common/ownChange.mjs'
import { startSocialSignIn } from '../../api/client/social-signin'
import { useSocialProviders } from '../social/SocialSignIn'
import { passkeysAvailable, saveAccountWithPasskey } from '../passkeys/passkeys'
import { browserErrorText } from '../passkeys/passkey-copy.mjs'
import { AFTER_SAVE_WORDS, afterGuestSave } from '../common/guestRegistration.mjs'
import usePhoneView from '../common/usePhoneView'
import useDialogOpen from '../common/useDialogOpen'
import useOnceDrawn from '../common/useOnceDrawn'
import { cardSurface } from './cards/BalancedCard'
import { CARD } from '../../api/common/card-tokens.mjs'
import SaveCardPhone from './SaveCardPhone'
import {
  AGENT_KEPT_EVENT, COPIED_ASK_MS, EDIT_PAUSE_MS, EDIT_SETTLE_MS, GUEST_EDIT_EVENT, NUDGE_COPY, NUDGE_SESSION_KEY, ONE_CLICK_COPY,
  SAVE_CARD_ARM_MS, SAVE_CARD_IGNORE_MS, SAVE_PENDING_KEY, SHARE_ATTEMPT_EVENT, TYPING_QUIET_MS, agentKeptKey, cardSlateName,
  LEAVE_FRESH_MS, createLeaveWatch, editCounts, leaveAskedKey, editTally, isPersonEdit, leaveCounts, leavingByTop, nudgeMoment, nudgeReason, nudgeSeenKey, opensFilled,
  copiedCounts, freshCopy, pendingSave, quietNow, readPendingSave, saveCardWords, sessionShowing, slateNoteCount, viewerCopiedKey,
  RETURN_ASK_MS, RETURN_VISIT_KEY, madeEarlier, returnAskedKey, returnCounts, visitStart,
  SAVE_MORE_KEY, googleEnd, moreSave, passkeyEnd, readMoreSave, noteInHand,
} from '../../api/common/guest-save.mjs'

const read = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { localStorage.setItem(key, value) } catch { /* private mode: shown this visit only */ } }
const session = {
  read: (key) => { try { return sessionStorage.getItem(key) } catch { return null } },
  write: (key, value) => { try { sessionStorage.setItem(key, value) } catch { /* private mode */ } },
  remove: (key) => { try { sessionStorage.removeItem(key) } catch { /* private mode */ } },
}
const today = () => new Date().toISOString().slice(0, 10)
// When this visit started (guest-save.mjs visitStart): kept for the tab's session, so a reload is the same visit
const visitAt = () => {
  const { at, keep } = visitStart(session.read(RETURN_VISIT_KEY))
  session.write(RETURN_VISIT_KEY, keep)
  return at
}
// the visit starts as the page loads, before any slate opens; a reload (pagehide just before) stays the same visit
visitAt()
if (typeof window !== 'undefined') window.addEventListener('pagehide', visitAt)
const matches = (query) => typeof window.matchMedia === 'function' && window.matchMedia(query).matches
// The Listening UI (Slatebox Live's bar and badge) sits bottom left too.
const listening = () => Boolean(document.querySelector('[data-live-bar],[data-live-badge]'))
// The viewer card (ViewerCopyCard) up: one sign-up card at a time, never stacked with it.
const viewerCardUp = () => Boolean(document.querySelector('[data-viewer-copy-card]'))
// …nor with the joiner card (JoinerKeepCard: a guest who kept someone else's slate)
const joinerCardUp = () => Boolean(document.querySelector('[data-joiner-keep-card]'))
/** When the viewer card made this slate as a copy (ms), or 0 (guest-save.mjs viewerCopiedKey). */
const copiedAtOf = (shareId) => Number(read(viewerCopiedKey(shareId))) || 0
/**
 * Whether a note is in hand on this page now where the phone card would lie (guest-save.mjs noteInHand: a bar's sheet
 * open, a text box focused, a selected note near the card's place), looked at only while `watching` (a guest's slate on a phone): on focus moving, and twice a second.
 */
function useNoteInHand(watching) {
  const [inHand, setInHand] = useState(false)
  useEffect(() => {
    if (!watching || typeof document === 'undefined') { setInHand(false); return undefined }
    const look = () => setInHand(noteInHand(document))
    look()
    const timer = setInterval(look, 500)
    document.addEventListener('focusin', look)
    document.addEventListener('focusout', look)
    return () => { clearInterval(timer); document.removeEventListener('focusin', look); document.removeEventListener('focusout', look) }
  }, [watching])
  return watching && inHand
}
const looksLikeEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim())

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
    window.dispatchEvent(new CustomEvent(AGENT_KEPT_EVENT, { detail: { shareId, at: Date.now() } }))
  } catch { /* never in the way of the Keep */ }
  // their own step, member or guest: a Keep, or a second ask (useQuestionTurn.js)
  finally { markOwnUse(shareId) }
}

/**
 * The canvas saw its person's own change on this slate (Canvas.jsx onSlateChanged, guest-save.mjs EDIT_EVENTS): a guest's
 * 2nd own change is when the nudge asks (nudgeReason 'edit', NUDGE_EDITS). Said to the nudge on the page only; members are
 * never told.
 */
export function markGuestEdit(shareId, type) {
  try {
    if (!shareId || !isPersonEdit(type) || Meteor.user()?.isAnonymous !== true) return
    window.dispatchEvent(new CustomEvent(GUEST_EDIT_EVENT, { detail: { shareId, at: Date.now() } }))
  } catch { /* never in the way of the edit */ }
}

/**
 * A guest tried to share their slate (SlateSharing: Share opened, then closed): a later meaningful moment, when the nudge
 * may ask once more this session (nudgeReason 'share'). Members are never told.
 */
export function markShareAttempt(shareId) {
  try {
    if (!shareId || Meteor.user()?.isAnonymous !== true) return
    window.dispatchEvent(new CustomEvent(SHARE_ATTEMPT_EVENT, { detail: { shareId, at: Date.now() } }))
  } catch { /* never in the way of sharing */ }
}

// Google's "G", in its own colors (Google's sign-in branding asks for it on a Continue with Google button).
function GoogleMark() {
  return <Box component="svg" viewBox="0 0 48 48" aria-hidden="true" sx={{ width: 18, height: 18, flex: 'none' }}>
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </Box>
}


/**
 * A guest's own slate asks to keep it: a small card at the bottom left, over the canvas, that saves in one step where it
 * can (growth t69, 2026-12-09): Continue with Google (where this server set Google up) and Save with a passkey (where the
 * browser and server can: an email, then the device's own prompt), with More ways (the registration dialog) and a quiet
 * Not now. Either way the guest's slates come with them, as from the dialog (social-signin.js hands them over; a passkey
 * saves the guest's own account in place).
 *
 * When (guest-save.mjs nudgeReason): right after a Keep, a share tried, or as the guest leaves with something to keep
 * (the pointer leaving the page by its top edge: leavingByTop, leaveCounts); after the guest's 2nd own change on it
 * (NUDGE_EDITS, once they pause); a few seconds after the guest made it their own copy from the viewer card, or right
 * after their first pan or click on that copy (copiedCounts, ViewerCopyCard marks the copy); or when the slate reaches
 * 5 notes; or a few seconds after a guest came back to a slate of theirs made on an earlier visit (returnCounts, once a
 * day per slate). Never beside the viewer card. Never under the guest's hand (a press held, a drag,
 * a press let go or a key pressed in the last TYPING_QUIET_MS: quietNow). At most once a browser session (NUDGE_SESSION_KEY), plus once
 * more after a later meaningful moment (a Keep, a share tried, leaving); once per slate otherwise. On a phone only after
 * a Keep, a share tried, the guest's own changes, a copy from the viewer card or coming back (PHONE_RULES); never over the conversation (under the canvas below
 * 1000px wide), the Listening UI or the Save your work dialog.
 *
 * What it says (save-v2, saveCardWords): the slate's own name and what saving does at that moment. It takes no press for
 * SAVE_CARD_ARM_MS as it appears (no sign-in or Not now by accident). Not now, Escape, or SAVE_CARD_IGNORE_MS untouched
 * fold it into a small Save button in the same corner, which opens it again.
 *
 * Counted in the growth funnel by the rule that showed it (nudgeMoment: save-after-keep, save-after-share, save-on-leave, save-after-copy, save-on-return,
 * save-after-edit, save-nudge): shown; clicked with the offer (google, passkey, sign-up for More ways); and, once a
 * Google or passkey save from the card ends, converted with its offer (reportSaveConverted, from the saved account).
 * Beside those, its context and outcome (reportSaveCard, growth.mjs SAVE_CARD_STEPS): why, phone or wide, how long the
 * slate was open; later, ignored, left, reopened, or the button chosen.
 */
export default function GuestSaveNudge() {
  const { pathname, search } = useLocation()
  const shareId = /^\/canvas\/([^/]+)/.exec(pathname)?.[1] ?? null
  const user = useTracker(() => { const u = Meteor.user(); return u ? { id: u._id, guest: u.isAnonymous === true, member: isMember(u) } : null }, [])
  const slate = useAtomValue(currentSlate)
  const open = useAtomValue(conversationOpen)
  const minimised = useAtomValue(conversationMinimised)
  const setGlobalMessage = useSetAtom(globalMessage)
  const registration = useAtomValue(registrationDetails)
  const saveYourWork = useSaveYourWork()
  const providers = useSocialProviders()
  const phoneView = usePhoneView()
  // the card on screen: { shareId, reason, moment, allowance, screen } (null: none)
  const [card, setCard] = useState(null)
  // folded into the small Save button (Not now, Escape, ignored): { shareId, reason, moment, allowance, screen }
  const [folded, setFolded] = useState(null)
  // whether the card takes presses yet (SAVE_CARD_ARM_MS after it appears)
  const [armed, setArmed] = useState(false)
  const [, tick] = useState(0)
  const opened = useRef({ shareId: null, at: 0, notes: 0 })
  // the guest's own changes on the slate open now (markGuestEdit, editTally)
  const edits = useRef({ shareId: null, count: 0, lastAt: 0 })
  // the latest Keep, share tried and leaving on this page (markAgentKept, markShareAttempt, leavingByTop), and when the
  // card last showed
  const keptNow = useRef({ shareId: null, at: 0 })
  const sharedNow = useRef({ shareId: null, at: 0 })
  const leftNow = useRef({ shareId: null, at: 0 })
  // the guest's latest pan, zoom or click on the slate open now (the copy rule: copiedCounts), and its timers
  const inputNow = useRef({ shareId: null, at: 0 })
  const copyTimers = useRef([])
  const lastShown = useRef(0)
  // the slate whose card is on its way (the free allowance asked about, or the guest typing again meanwhile)
  const coming = useRef(null)
  // the guest's hands: a press held (a drag, a resize), the last one let go and the last key pressed (quietNow)
  const hands = useRef({ pressed: false, lastKeyAt: 0, lastPressAt: 0 })
  // the card as it is now, for the page leaving (reportOutcome 'left') and for a pointer or focus over it (touched)
  const cardNow = useRef(null)
  const touched = useRef(false)
  // cards whose outcome was said (each card on screen is its own object)
  const answered = useRef(new WeakSet())
  const guest = Boolean(user?.guest)
  const loaded = Boolean(shareId && slate && slate.shareId === shareId)
  // looked for only on a guest's slate (useDialogOpen polls while watching): no work on any other page
  const dialogUp = useDialogOpen(guest && loaded)
  const notes = loaded ? slateNoteCount(slate) : 0

  // what became of the card (growth.mjs SAVE_CARD_OUTCOMES), once per card on screen
  const outcome = (name, about = cardNow.current) => {
    if (!about || answered.current.has(about)) return
    answered.current.add(about)
    reportSaveCard('outcome', saveCardOutcomeKind(about.reason, name, about.screen))
  }

  // A slate opening (or another one): its clock, its notes and the guest's changes then start again. A card still on
  // screen for the slate left behind was left.
  useEffect(() => {
    if (!loaded || opened.current.shareId === shareId) return
    opened.current = { shareId, at: Date.now(), notes }
    edits.current = { shareId, count: 0, lastAt: 0 }
    outcome('left')
    cardNow.current = null
    coming.current = null
    setCard(null)
    setFolded(null)
    // a fresh copy from the viewer card: asked again once it settles and once COPIED_ASK_MS has gone by
    copyTimers.current.forEach(clearTimeout)
    // a slate made on an earlier visit (the return rule): asked again once it settles and once RETURN_ASK_MS has gone by
    const askAfter = [
      ...(freshCopy({ copiedAt: copiedAtOf(shareId), openedAt: opened.current.at }) ? [EDIT_SETTLE_MS, COPIED_ASK_MS] : []),
      ...(madeEarlier({ createdAt: slate.createdAt, openedAt: opened.current.at, visitAt: visitAt() }) ? [EDIT_SETTLE_MS, RETURN_ASK_MS] : []),
    ]
    copyTimers.current = askAfter.map((ms) => setTimeout(() => tick(n => n + 1), ms + 50))
  }, [loaded, shareId, guest])

  // A one-click save from the card ended: the account is a member now (Google: after the popup, or the redirect back
  // to this page; a passkey: in place). Counted completed from the nudge, once, by the saved account.
  useEffect(() => {
    // a member for sure: an account whose guest flag has not arrived yet is not one (account-kind.mjs), so a guest page
    // resuming its session never spends the pending save on a report the server refuses
    if (!user?.id || !user.member) return
    const pending = readPendingSave(session.read(SAVE_PENDING_KEY), Date.now())
    session.remove(SAVE_PENDING_KEY)
    if (pending) {
      reportSaveConverted(pending.moment, pending.offer)
      reportSaveMethod(saveCardMethodKind(pending.offer, 'done', pending.screen))
    }
  }, [user?.id, user?.member])

  // More ways from the card: the Save your work dialog closed. Done when the account is a member by then (it saved in
  // place, or signed in another way from the dialog), closed when still a guest. Once per opening.
  const dialogOpen = registration?.registrationOpen === true
  useEffect(() => {
    if (dialogOpen) return
    const more = readMoreSave(session.read(SAVE_MORE_KEY), Date.now())
    if (!more || !user?.id) return
    // a guest flag not here yet says nothing either way (account-kind.mjs): asked again when it arrives
    if (!user.member && !user.guest) return
    session.remove(SAVE_MORE_KEY)
    reportSaveMethod(saveCardMethodKind('more', user.member ? 'done' : 'closed', more.screen))
  }, [dialogOpen, user?.id, user?.member, user?.guest])

  useEffect(() => {
    const again = () => tick(n => n + 1)
    let pause = null
    // asked again once the guest has paused after their latest change
    const onEdit = (event) => {
      const { shareId: on, at } = event.detail || {}
      if (!on || on !== opened.current.shareId) return
      const tally = editTally(edits.current, at, opened.current.at)
      edits.current = { shareId: on, ...tally }
      clearTimeout(pause)
      pause = setTimeout(again, EDIT_PAUSE_MS + 50)
    }
    const onKept = (event) => { const { shareId: on, at } = event.detail || {}; if (on) keptNow.current = { shareId: on, at: at || Date.now() }; again() }
    const onShare = (event) => { const { shareId: on, at } = event.detail || {}; if (on) sharedNow.current = { shareId: on, at: at || Date.now() }; again() }
    // the pointer left the page by its top edge: toward the tabs, the address bar or the close button
    const onOut = (event) => {
      if (!opened.current.shareId || !leavingByTop({ related: event.relatedTarget, clientY: event.clientY })) return
      leftNow.current = { shareId: opened.current.shareId, at: Date.now() }
      again()
    }
    // the page left with the card up: at once on pagehide; hidden (another tab) only once it stays hidden 30 s, so a guest
    // who switches tabs and comes back keeps the card's later outcome (createLeaveWatch)
    const leave = createLeaveWatch({ onLeft: () => outcome('left') })
    const onHide = () => { if (document.visibilityState === 'hidden') leave.hidden(); else leave.shown() }
    const onPageHide = () => leave.pageHide()
    const down = () => { hands.current.pressed = true; inputNow.current = { shareId: opened.current.shareId, at: Date.now() } }
    // a wheel or trackpad pan or zoom: asked again once the guest pauses
    const wheel = () => { inputNow.current = { shareId: opened.current.shareId, at: Date.now() }; clearTimeout(pause); pause = setTimeout(again, EDIT_PAUSE_MS + 50) }
    const up = () => { if (hands.current.pressed) { hands.current.pressed = false; hands.current.lastPressAt = Date.now(); clearTimeout(pause); pause = setTimeout(again, EDIT_PAUSE_MS + 50) } }
    const key = () => { hands.current.lastKeyAt = Date.now() }
    window.addEventListener('resize', again)
    window.addEventListener(AGENT_KEPT_EVENT, onKept)
    window.addEventListener(SHARE_ATTEMPT_EVENT, onShare)
    window.addEventListener(GUEST_EDIT_EVENT, onEdit)
    document.addEventListener('mouseout', onOut)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    window.addEventListener('keydown', key, true)
    window.addEventListener('wheel', wheel, { capture: true, passive: true })
    return () => {
      clearTimeout(pause)
      leave.stop()
      copyTimers.current.forEach(clearTimeout)
      window.removeEventListener('wheel', wheel, { capture: true })
      window.removeEventListener('resize', again); window.removeEventListener(AGENT_KEPT_EVENT, onKept); window.removeEventListener(SHARE_ATTEMPT_EVENT, onShare)
      window.removeEventListener(GUEST_EDIT_EVENT, onEdit)
      document.removeEventListener('mouseout', onOut); document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pointerdown', down, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true)
      window.removeEventListener('keydown', key, true)
    }
  }, [])

  const phone = matches('(max-width: 600px)')
  const screen = phone ? 'phone' : 'wide'
  // on a phone the card steps aside while a note is in hand where it would lie (a selected note near it, the text sheet,
  // the keyboard up): never over the note being changed
  const aside = useNoteInHand(guest && loaded && phone)
  // the Save your work dialog open (More ways, the account menu): one sign-up ask at a time
  // and any dialog open (dialog-open.mjs): the card is never drawn or armed under a backdrop
  const covered = aside || (open && !minimised && !matches('(min-width: 1000px)')) || listening() || registration?.registrationOpen === true || viewerCardUp() || joinerCardUp() || dialogUp
  const thisSlate = opened.current.shareId === shareId
  const seen = loaded && Boolean(read(nudgeSeenKey(shareId)))
  const keptHere = loaded && guest && ((keptNow.current.shareId === shareId) || Boolean(read(agentKeptKey(shareId))))
  // a Keep on this page since the card last showed, or one kept before a reload on a slate it never showed on
  const kept = loaded && guest && ((keptNow.current.shareId === shareId && keptNow.current.at > lastShown.current) ||
    (!seen && Boolean(read(agentKeptKey(shareId)))))
  const shared = loaded && guest && sharedNow.current.shareId === shareId && sharedNow.current.at > lastShown.current
  const now = Date.now()
  const openedMs = thisSlate ? now - opened.current.at : 0
  const openNotes = thisSlate ? opened.current.notes : notes
  // leaving (the pointer out by the top) since the card last showed, once per slate, with something to keep
  const leaving = loaded && guest && thisSlate && !read(leaveAskedKey(shareId)) && leftNow.current.shareId === shareId &&
    leftNow.current.at > lastShown.current && now - leftNow.current.at < LEAVE_FRESH_MS && leaveCounts({
      edits: edits.current.shareId === shareId ? edits.current.count : 0,
      kept: keptHere,
      filled: opensFilled({ firstRun: slate.firstRun, board: Boolean(slate.creativeKind), openNotes }),
      openedMs,
    })
  // changes made before the slate settled (it opening), or on another slate, do not count
  const edited = loaded && guest && thisSlate && edits.current.shareId === shareId &&
    editCounts({ openedAt: opened.current.at, editedAt: edits.current.lastAt, now, edits: edits.current.count })
  // a fresh copy from the viewer card, open COPIED_ASK_MS or panned or clicked on since it opened
  const copied = loaded && guest && thisSlate && copiedCounts({
    copiedAt: copiedAtOf(shareId), openedAt: opened.current.at, now, inputAt: inputNow.current.shareId === shareId ? inputNow.current.at : 0,
  })
  // back on a slate of theirs made on an earlier visit, open RETURN_ASK_MS or panned or clicked on since it opened
  const returned = loaded && guest && thisSlate && returnCounts({
    createdAt: slate.createdAt, openedAt: opened.current.at, visitAt: visitAt(), now, notes, today: today(), askedDay: read(returnAskedKey(shareId)),
    inputAt: inputNow.current.shareId === shareId ? inputNow.current.at : 0,
  })
  // (on the way out nothing is waited for but a press still held and typing: they are gone in a moment)
  const handsNow = () => ({ ...hands.current, lastPressAt: leaving ? 0 : hands.current.lastPressAt })
  const busy = !quietNow({ ...handsNow(), now })
  const state = loaded ? {
    guest,
    own: Boolean(user?.id && slate.userId === user.id),
    phone,
    covered,
    seen,
    session: sessionShowing(session.read(NUDGE_SESSION_KEY)),
    notes,
    openNotes,
    edited,
    kept,
    shared,
    leaving,
    copied,
    returned,
  } : null
  const reason = !card && state ? nudgeReason({ ...state, busy }) : null
  // due but under the guest's hand: asked again shortly, once their hands are off
  const waiting = !card && !reason && state && busy && nudgeReason(state) !== null
  useEffect(() => {
    if (!waiting) return undefined
    const timer = setTimeout(() => tick(n => n + 1), hands.current.pressed ? 400 : TYPING_QUIET_MS)
    return () => clearTimeout(timer)
  })

  // Shown: marked as it shows (this slate's seen, the session's count), so a reload does not show it again.
  // (useOnceDrawn: the reason comes with time, once the guest's hands are off)
  useOnceDrawn(reason, () => {
    // (one is on its way: it answers this moment too)
    if (!reason || coming.current === shareId) return
    coming.current = shareId
    write(nudgeSeenKey(shareId), today())
    session.write(NUDGE_SESSION_KEY, String((Number(session.read(NUDGE_SESSION_KEY)) || 0) + 1))
    lastShown.current = Date.now()
    if (reason === 'leave') write(leaveAskedKey(shareId), today())
    if (reason === 'return') write(returnAskedKey(shareId), today())
    const counted = nudgeMoment(reason)
    const shownFor = shareId
    const openFor = Date.now() - opened.current.at
    const show = (allowance) => {
      if (opened.current.shareId !== shownFor || coming.current !== shownFor) return
      // the answer came late and the guest is at it again: once their hands are off
      if (!quietNow({ ...handsNow(), now: Date.now() })) {
        copyTimers.current.push(setTimeout(() => show(allowance), hands.current.pressed ? 400 : TYPING_QUIET_MS))
        return
      }
      coming.current = null
      lastShown.current = Date.now()
      const next = { shareId: shownFor, reason, moment: counted, allowance, screen }
      outcome('left')
      cardNow.current = next
      touched.current = false
      setFolded(null)
      setCard(next)
      reportPrompt(counted, 'shown')
      reportSaveCard('shown', saveCardShownKind(reason, screen, openFor))
    }
    if (reason !== 'kept' || Meteor.settings.public?.metered !== true) { show(null); return }
    Meteor.callAsync(CONSTANTS.methods.meter.agentAllowance).then(show, () => show(null))
  })

  // Armed a moment after it appears; folded once it has been on screen SAVE_CARD_IGNORE_MS untouched (ignored).
  // (a layout effect: unarmed before the card is painted, never left armed from the card before it)
  // Stepped aside on a phone (a note in hand): neither armed nor ignored meanwhile; armed again a moment after it returns.
  useLayoutEffect(() => {
    if (!card) return undefined
    setArmed(false)
    if (aside) return undefined
    const arm = setTimeout(() => setArmed(true), SAVE_CARD_ARM_MS)
    const ignore = setTimeout(() => {
      if (touched.current || cardNow.current !== card) return
      outcome('ignored', card)
      setFolded(card); setCard(null); cardNow.current = null
    }, SAVE_CARD_IGNORE_MS)
    return () => { clearTimeout(arm); clearTimeout(ignore) }
  }, [card, aside])

  // The one-click ways this card offers: Google where this server set it up, a passkey where browser and server can.
  const google = providers.find(p => p.service === 'google') || null
  const [passkeyHere, setPasskeyHere] = useState(false)
  const showing = Boolean(card)
  useEffect(() => {
    if (!showing) return undefined
    let live = true
    passkeysAvailable().then(available => { if (live) setPasskeyHere(available === true) }, () => {})
    return () => { live = false }
  }, [showing])
  // Save with a passkey: its email step, the device's prompt, and what went wrong
  const [asking, setAsking] = useState(false)
  const [email, setEmail] = useState('')
  const [emailBad, setEmailBad] = useState(false)
  const [waitingKey, setWaitingKey] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setAsking(false); setEmail(''); setEmailBad(false); setError('') }, [card?.shareId, card?.reason])

  if (!guest || !loaded || covered) return null
  const name = cardSlateName(slate?.options?.name)
  // folded: the small Save button, which opens the card again (no new showing: the session's count stays)
  if (!card) {
    if (!folded || folded.shareId !== shareId) return null
    const reopen = () => {
      // a fresh card on screen (its own outcome to come), the press counted as reopened
      const again = { ...folded }
      reportSaveCard('outcome', saveCardOutcomeKind(again.reason, 'reopened', again.screen))
      cardNow.current = again
      touched.current = true
      setFolded(null); setCard(again)
    }
    return <CornerDockItem order={DOCK_ORDER.guestSave} fallback={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250 }}>
      <Button variant="contained" size="small" data-guest-save-pill="" startIcon={<SaveOutlined />} onClick={reopen}
        sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 999, minHeight: phone ? 44 : 32, maxWidth: phone ? 'min(100%, calc(100vw - 32px))' : 320, boxShadow: 3 }}>
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name ? `Save “${name}”` : 'Save this slate'}</Box>
      </Button>
    </CornerDockItem>
  }
  if (card.shareId !== shareId) return null
  const afterKeep = card.reason === 'kept'
  const { moment } = card
  const oneClick = Boolean(google || passkeyHere)
  const words = saveCardWords({ reason: card.reason, name: slate?.options?.name, phone, allowance: card.allowance, notes })
  // put away into the small Save button: a Keep, share tried or leaving while the card was on screen was answered by it,
  // so it does not ask again at once
  const fold = () => { outcome('later'); lastShown.current = Date.now(); setFolded(card); setCard(null); cardNow.current = null }
  // gone after a save from it
  const done = () => { lastShown.current = Date.now(); setCard(null); cardNow.current = null }
  const clicked = (offer) => { if (moment) reportPrompt(moment, 'clicked', offer) }
  const continueWithGoogle = () => {
    clicked('google'); outcome('google')
    if (moment) session.write(SAVE_PENDING_KEY, pendingSave(moment, 'google', Date.now(), card.screen))
    // back to this slate once signed in; the guest's slates come along (social-signin.js)
    startSocialSignIn(google, {
      next: `${pathname}${search || ''}`, phone: phoneView,
      // the popup closed or refused: no save from the card is under way (a later save by other means is not the card's),
      // and how it ended is counted (closed or failed)
      onError: (err) => {
        session.remove(SAVE_PENDING_KEY)
        reportSaveMethod(saveCardMethodKind('google', googleEnd(err), card.screen))
      },
    })
  }
  const askPasskey = () => { clicked('passkey'); outcome('passkey'); setError(''); setAsking(true) }
  // Resend from the after-save toast: says what happened, as the dialog's does (Register.jsx resendVerification)
  const resend = async (address) => {
    try {
      const result = await Meteor.callAsync(CONSTANTS.methods.users.sendVerification)
      let text = 'Email verification requires a mail server on this instance.'
      if (result?.alreadyConfirmed) text = `${address} is already confirmed.`
      else if (result?.sent) text = AFTER_SAVE_WORDS.resent(result.address || address)
      setGlobalMessage({ visible: true, text, severity: 'info', autoHide: 30000 })
    } catch { /* the toast's own button: nothing more to say */ }
  }
  const savePasskey = async (event) => {
    event.preventDefault()
    if (waitingKey) return
    const address = email.trim()
    if (!looksLikeEmail(address)) { setEmailBad(true); return }
    setEmailBad(false); setError(''); setWaitingKey(true)
    reportSaveMethod(saveCardMethodKind('passkey', 'emailed', card.screen))
    if (moment) session.write(SAVE_PENDING_KEY, pendingSave(moment, 'passkey', Date.now(), card.screen))
    try {
      // the guest's own account is saved in place, with a passkey made on this device: its slates stay
      const sent = await saveAccountWithPasskey({ email: address })
      const after = afterGuestSave({ sent: sent === true, email: address, passkey: true })
      done()
      setGlobalMessage({
        visible: true, text: after.text, severity: 'info', autoHide: 60000,
        ...(after.resend && { action: { label: AFTER_SAVE_WORDS.resend, run: () => resend(address) } }),
      })
    } catch (err) {
      session.remove(SAVE_PENDING_KEY)
      reportSaveMethod(saveCardMethodKind('passkey', passkeyEnd(err), card.screen))
      const text = browserErrorText(err)
      if (text) setError(text)
    } finally {
      setWaitingKey(false)
    }
  }
  const moreWays = () => { clicked('sign-up'); outcome('more'); session.write(SAVE_MORE_KEY, moreSave(Date.now(), card.screen)); done(); saveYourWork() }
  const big = { textTransform: 'none', fontWeight: 600, minHeight: phone ? 44 : 36, justifyContent: 'center' }
  const touch = () => { touched.current = true }
  // Save with a passkey's email step (the wide card and the phone card's)
  const passkeyForm = <Box component="form" noValidate onSubmit={savePasskey} data-guest-save-passkey-form="" sx={{ display: 'grid', gap: 1 }}>
    <TextField size="small" type="email" autoComplete="email" inputMode="email" autoFocus fullWidth
      label={ONE_CLICK_COPY.passkeyEmail} value={email} onChange={(e) => { setEmail(e.target.value); setEmailBad(false) }}
      error={emailBad} helperText={emailBad ? 'Enter a valid email address.' : undefined} />
    <Button type="submit" variant="contained" fullWidth disabled={waitingKey} startIcon={<KeyIcon />} data-guest-save-passkey-go="" sx={big}>
      {waitingKey ? ONE_CLICK_COPY.passkeyWaiting : ONE_CLICK_COPY.passkeyGo}</Button>
  </Box>
  // the card's data- attributes, the same as the wide card's below (the specs and walks read them)
  const data = {
    'data-guest-save-nudge': afterKeep ? 'kept' : '', 'data-guest-save-moment': moment || '', 'data-guest-save-reason': card.reason,
    'data-guest-save-one-click': oneClick ? '' : undefined, 'data-guest-save-armed': armed ? '' : undefined,
  }

  // On a phone: the compact card (SaveCardPhone), with the same handlers and counts.
  if (phone) {
    return <CornerDockItem order={DOCK_ORDER.guestSave} growth="guestSave" fallback={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250 }}>
      <SaveCardPhone title={words.title} body={words.body} google={Boolean(google)} passkey={passkeyHere} asking={asking} form={passkeyForm}
        error={error} armed={armed} data={data} GoogleMark={GoogleMark}
        onGoogle={continueWithGoogle} onPasskey={askPasskey} onMore={moreWays} onDismiss={fold} onTouch={touch} />
    </CornerDockItem>
  }

  // On a canvas it sits in the corner dock (CanvasCornerDock.jsx), nearest Undo/Redo, below Listen to a call;
  // elsewhere in its own fixed place. On a phone it is the one growth card shown (growth: CanvasCornerDock.jsx).
  return <CornerDockItem order={DOCK_ORDER.guestSave} growth="guestSave" fallback={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250 }}>
  <Paper elevation={6} role="region" aria-label={words.title} data-guest-save-nudge={afterKeep ? 'kept' : ''} data-guest-save-moment={moment || ''}
    data-guest-save-reason={card.reason} data-guest-save-one-click={oneClick ? '' : undefined} data-guest-save-armed={armed ? '' : undefined}
    onPointerEnter={touch} onFocus={touch} onKeyDown={(event) => { if (event.key === 'Escape') fold() }}
    sx={{
      // the card scale's surface and padding (card-tokens.mjs): one border, the same padding on every side
      ...cardSurface, p: `${CARD.pad}px`,
      width: 320, maxWidth: 'min(100%, calc(100vw - 32px))',
      // no press lands until it is armed (SAVE_CARD_ARM_MS): a click aimed at the canvas as it slid in
      pointerEvents: armed ? 'auto' : 'none',
      animation: 'sbSaveNudgeIn .22s ease-out',
      '@keyframes sbSaveNudgeIn': { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'none' } },
      '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
    }}>
    <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{words.title}</Typography>
    <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{words.body}</Typography>
    {oneClick ? <Box sx={{ display: 'grid', gap: 1, mt: 1.5 }}>
      {google && <Button variant="outlined" color="inherit" fullWidth data-guest-save-google="" startIcon={<GoogleMark />}
        onClick={continueWithGoogle} sx={{ ...big, borderColor: 'divider', bgcolor: 'background.paper' }}>{ONE_CLICK_COPY.google}</Button>}
      {passkeyHere && !asking && <Button variant={google ? 'outlined' : 'contained'} fullWidth data-guest-save-passkey="" startIcon={<KeyIcon />}
        onClick={askPasskey} sx={big}>{ONE_CLICK_COPY.passkey}</Button>}
      {passkeyHere && asking && passkeyForm}
      {error && <Typography variant="body2" color="error" role="alert">{error}</Typography>}
      <Typography variant="caption" color="text.secondary" data-guest-save-footnote="">{ONE_CLICK_COPY.footnote}</Typography>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
        <Button size="small" data-guest-save-nudge-save="" sx={{ textTransform: 'none' }} onClick={moreWays}>{ONE_CLICK_COPY.more}</Button>
        <Button size="small" color="inherit" data-guest-save-nudge-later="" sx={{ textTransform: 'none', color: 'text.secondary' }} onClick={fold}>{ONE_CLICK_COPY.later}</Button>
      </Box>
    </Box> : <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
      <Button size="small" variant="contained" data-guest-save-nudge-save="" sx={{ textTransform: 'none' }}
        onClick={moreWays}>{NUDGE_COPY.save}</Button>
      <Button size="small" data-guest-save-nudge-later="" sx={{ textTransform: 'none' }} onClick={fold}>{NUDGE_COPY.later}</Button>
    </Box>}
  </Paper>
  </CornerDockItem>
}
