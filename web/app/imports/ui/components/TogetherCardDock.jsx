import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue } from 'jotai'
import { useLocation } from '../router'
import { collaborationUsers, currentSlate, huddleEnabled, presentersOnScreen } from '../jotai/atoms'
import CONSTANTS from '../../api/common/constants'
import { ASK_EVERY_MS, LISTEN_LOOK_MS, guestAwayKey, shouldAsk, togetherHeld } from '../../api/common/together-card.mjs'
import { presentingPage } from '../../api/common/presenting.mjs'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'
import TogetherTeamCard from './TogetherTeamCard'
import useSlateEmpty from '../common/slateEmpty'

const read = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { localStorage.setItem(key, value) } catch { /* private mode: this visit only */ } }
// Slatebox Live listening here (its bar, or the badge when someone else's agent listens)
const listeningNow = () => { try { return Boolean(document.querySelector('[data-live-bar],[data-live-badge]')) } catch { return false } }

/**
 * The worked-together card on the canvas (Team from a shared slate). While someone else is on the slate (the relay's
 * presence: collaborationUsers), the page asks the server (team.togetherCard) at most once a minute. The server decides
 * from its own live presence: the slate's OWNER gets the one-time card; a guest invited from this slate gets "Join
 * <owner>'s team to keep working here". Dismiss on the owner's card is never again for that slate (the server keeps it);
 * a guest's close is kept on this device. While this person is in a call, at a presentation or Live is listening
 * (togetherHeld), it does not ask; when that ends it asks once, even if everyone else has left by then, and a card it
 * already has shows again, with what was saved on it.
 * On an empty slate nobody has worked on anything together yet: it neither asks nor shows until the first note is there.
 */
export default function TogetherCardDock() {
  const { pathname, search } = useLocation()
  const shareId = /^\/canvas\/([^/?#]+)/.exec(pathname)?.[1] ?? null
  const signedIn = useTracker(() => Boolean(Meteor.userId()), [])
  const others = useAtomValue(collaborationUsers)
  const slate = useAtomValue(currentSlate)
  const [data, setData] = useState(null)
  const [, tick] = useState(0)
  const asked = useRef({ shareId: null, at: 0, done: false })
  const huddle = useAtomValue(huddleEnabled)
  const presenters = useAtomValue(presentersOnScreen)
  const [listening, setListening] = useState(false)
  const [saved, setSaved] = useState(null)
  // the slate open now: a save's answer that comes after another slate opened is not that slate's
  const openShare = useRef(shareId)
  openShare.current = shareId

  if (asked.current.shareId !== shareId) asked.current = { shareId, at: 0, done: false, heldWith: false }
  useEffect(() => { setData(null); setSaved(null) }, [shareId])

  // Live's bar is outside the atoms: looked at on a slate, signed in, until the card is done or here
  const looking = Boolean(shareId && signedIn && (data || !asked.current.done))
  useEffect(() => {
    if (!looking) return undefined
    const look = () => setListening(listeningNow())
    look()
    const timer = setInterval(look, LISTEN_LOOK_MS)
    return () => clearInterval(timer)
  }, [looking])

  const othersOn = Array.isArray(others) ? others.length : 0
  const empty = useSlateEmpty({ shareId, slate, watching: signedIn && Boolean(data || ((othersOn || asked.current.heldWith) && !asked.current.done)) })
  const othersHere = empty ? 0 : othersOn
  const held = togetherHeld({ huddle, presenting: presentingPage({ presenters, pathname, search }), listening })
  // someone was here while it was held: ask when the hold ends, even once they have gone
  if (held && othersHere > 0 && !asked.current.done) asked.current.heldWith = true
  useEffect(() => {
    const afterHold = asked.current.heldWith && !empty
    if (!shareId || !shouldAsk({ signedIn, othersHere, done: asked.current.done, lastAskAt: asked.current.at, now: Date.now(), held, afterHold })) {
      // someone is (or was, during the hold) here but it is not time yet: look again when it is
      if (shareId && signedIn && !held && (othersHere > 0 || afterHold) && !asked.current.done) {
        const timer = setTimeout(() => tick((n) => n + 1), Math.max(1000, ASK_EVERY_MS - (Date.now() - asked.current.at)))
        return () => clearTimeout(timer)
      }
      return undefined
    }
    asked.current.at = Date.now()
    asked.current.heldWith = false
    const forSlate = shareId
    // (an answer that shows nothing draws nothing: drawn once here, so the effect sets its own timer for the next minute)
    const nextMinute = () => { if (asked.current.shareId === forSlate) tick((n) => n + 1) }
    Meteor.callAsync(CONSTANTS.methods.team.togetherCard, { shareId, step: 'check' }).then((answer) => {
      if (asked.current.shareId !== forSlate) return
      if (answer?.view === 'owner' || answer?.view === 'guest') {
        if (answer.view === 'guest' && read(guestAwayKey(forSlate))) { asked.current.done = true; return }
        asked.current.done = true
        setData(answer)
      } else if (answer?.reason && answer.reason !== 'alone') {
        // done, seen, not this person's card: no need to ask again on this slate this visit
        asked.current.done = true
      }
      nextMinute()
    }).catch(nextMinute) // (rate-limited or offline)
    return undefined
  })

  if (!shareId || !data || empty || held) return null
  const dismiss = () => {
    if (data.view === 'owner') Meteor.callAsync(CONSTANTS.methods.team.togetherCard, { shareId, step: 'dismiss' }).catch(() => {})
    else write(guestAwayKey(shareId), '1')
    setData(null)
  }
  return <CornerDockItem order={DOCK_ORDER.together} growth="together" fallback={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250 }}>
    <TogetherTeamCard shareId={shareId} data={data} onDismiss={dismiss} kept={saved} onResult={(value) => { if (openShare.current === shareId) setSaved(value) }} />
  </CornerDockItem>
}
