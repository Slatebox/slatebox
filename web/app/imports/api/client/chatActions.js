// The browser half of Ask Slatebox's share/present cards: run a registry action as the person who pressed the
// button (chatActions.run, server/chat-actions), and the steps only this screen takes.
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import CONSTANTS from '../common/constants'
import { ROOM_CODE_ACTIONS, rememberRoomCode, withRoomCode } from '../../ui/components/rooms/room-codes.mjs'

/**
 * run(actionId, input): one press, one key, so a reconnect's resend is answered once. A room's code (rooms.open,
 * rooms.rotateCode) is kept on this screen, so the presenter's badge shows the code the card showed (room-codes.mjs).
 */
export async function runChatAction(actionId, input) {
  // a link made or brought up to date: the slate as the person sees it now, and what the server's drawing leaves out of it is drawn here
  const links = actionId === 'links.share' ? await import('./sharedLinks').catch(() => null) : null
  const engine = links && (window.slate?.v2 ?? window.slate ?? null)
  const seen = links && await links.readyToShare(engine)
  const body = await Meteor.callAsync('chatActions.run', actionId, withRoomCode(actionId, input), { idempotencyKey: 'chat-' + Random.id(20) })
  if (links && body?.link) return links.withOwnPictures(engine, input.shareId, body, seen).catch(() => body)
  return ROOM_CODE_ACTIONS.has(actionId) ? rememberRoomCode(body) : body
}

export const LIVE_ASK_EVENT = 'slatebox:live-ask'

/** Whether Listen to a call can open on this page (enterprise Live runs here and the canvas offers it). */
export function liveCanOpen() {
  if (typeof window === 'undefined') return false
  const probe = { probe: true, handled: false }
  window.dispatchEvent(new CustomEvent(LIVE_ASK_EVENT, { detail: probe }))
  return probe.handled
}

/**
 * The client steps (share-present-cards.mjs): presentHere opens Present on this screen (as ?present=1 does),
 * huddleJoin presses the huddle's Join (daily.join runs then), liveOpen / liveZoom open Listen to a call (its Start
 * runs live.open), copy uses the clipboard, makePublic is Share's own link setting.
 * host: { setSearch, setHuddleOn, slateId }
 */
export function chatClientSteps(host) {
  return async (step, args = {}) => {
    switch (step) {
      case 'presentHere': {
        const next = new URLSearchParams(window.location.search)
        next.set('present', '1')
        return host.setSearch(next)
      }
      case 'huddleJoin':
        return host.setHuddleOn(true)
      case 'liveOpen':
      case 'liveZoom': {
        // entry 'chat': where Listen to a call was opened from, for the growth funnel (live-opened, live-start)
        const detail = { source: step === 'liveZoom' ? 'zoom' : null, entry: 'chat', handled: false }
        window.dispatchEvent(new CustomEvent(LIVE_ASK_EVENT, { detail }))
        if (!detail.handled) throw new Error('Listen to a call is not available on this slate for you.')
        return true
      }
      case 'copy':
        return navigator.clipboard.writeText(String(args.text || ''))
      case 'makePublic':
        if (!host.slateId) throw new Error('Open Share to make it public.')
        return Meteor.callAsync(CONSTANTS.methods.slateAccess.configureLink, { slateId: host.slateId, type: 'public', permission: 'READ', source: null })
      default:
        throw new Error('That is not available here.')
    }
  }
}
