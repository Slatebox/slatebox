import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue } from 'jotai'
import { useLocation } from '../router'
import { collaborationUsers } from '../jotai/atoms'
import CONSTANTS from '../../api/common/constants'
import { ASK_EVERY_MS, guestAwayKey, shouldAsk } from '../../api/common/together-card.mjs'
import { CornerDockItem, DOCK_ORDER } from './CanvasCornerDock'
import TogetherTeamCard from './TogetherTeamCard'

const read = (key) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { localStorage.setItem(key, value) } catch { /* private mode: this visit only */ } }

/**
 * The worked-together card on the canvas (Team from a shared slate). While someone else is on the slate (the relay's
 * presence: collaborationUsers), the page asks the server (team.togetherCard) at most once a minute. The server decides
 * from its own live presence: the slate's OWNER gets the one-time card; a guest invited from this slate gets "Join
 * <owner>'s team to keep working here". Dismiss on the owner's card is never again for that slate (the server keeps it);
 * a guest's Not now is kept on this device.
 */
export default function TogetherCardDock() {
  const { pathname } = useLocation()
  const shareId = /^\/canvas\/([^/?#]+)/.exec(pathname)?.[1] ?? null
  const signedIn = useTracker(() => Boolean(Meteor.userId()), [])
  const others = useAtomValue(collaborationUsers)
  const [data, setData] = useState(null)
  const [, tick] = useState(0)
  const asked = useRef({ shareId: null, at: 0, done: false })

  if (asked.current.shareId !== shareId) asked.current = { shareId, at: 0, done: false }
  useEffect(() => { setData(null) }, [shareId])

  const othersHere = Array.isArray(others) ? others.length : 0
  useEffect(() => {
    if (!shareId || !shouldAsk({ signedIn, othersHere, done: asked.current.done, lastAskAt: asked.current.at, now: Date.now() })) {
      // someone is here but it is not time yet: look again when it is
      if (shareId && signedIn && othersHere > 0 && !asked.current.done) {
        const timer = setTimeout(() => tick((n) => n + 1), Math.max(1000, ASK_EVERY_MS - (Date.now() - asked.current.at)))
        return () => clearTimeout(timer)
      }
      return undefined
    }
    asked.current.at = Date.now()
    const forSlate = shareId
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
    }).catch(() => { /* rate-limited or offline: the next minute asks again */ })
    return undefined
  })

  if (!shareId || !data) return null
  const dismiss = () => {
    if (data.view === 'owner') Meteor.callAsync(CONSTANTS.methods.team.togetherCard, { shareId, step: 'dismiss' }).catch(() => {})
    else write(guestAwayKey(shareId), '1')
    setData(null)
  }
  return <CornerDockItem order={DOCK_ORDER.together} growth="together" fallback={{ position: 'fixed', left: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', zIndex: 1250 }}>
    <TogetherTeamCard shareId={shareId} data={data} onDismiss={dismiss} />
  </CornerDockItem>
}
