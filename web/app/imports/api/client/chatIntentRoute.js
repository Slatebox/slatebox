// The page's side of the one chat-intent order (chat-intents/route.mjs) for a chat that is not the slate's own Ask
// Slatebox: a board's or workshop's chat (workshop/WorkshopConversation.jsx). It reads what this page knows (import
// sources, rooms, Live, places, the integrations gallery) and answers a routed message as the same turn Ask Slatebox
// gives: its words and its card (the same cards, the same registry actions, nothing run before the person's click).
import { Meteor } from 'meteor/meteor'
import { routeChatIntent, routeNeedsVendors } from '../common/chat-intents/route.mjs'
import { intentReply, storedIntent } from '../common/chat-intents/index.mjs'
import { importReply } from '../common/chat-intents/import.mjs'
import { openCard } from '../common/chat-intents/share-present-cards.mjs'
import { startIntent } from '../common/chat-intents/facilitation-later.mjs'
import { enterpriseState } from '../common/edition.mjs'
import { roomsHere } from '../common/rooms/flag.mjs'
import { enterpriseSlots } from './enterprise-slots.mjs'
import { freePicturesHere } from '../../ui/components/stylebar/useOutsideSearch'
import { liveCanOpen } from './chatActions'
import { sharedLinksHere } from '../common/shared-links/flag.mjs'
import { askToolBoard } from './toolBoardAsk.js'
import { chatCard } from '../../ui/components/chat-cards/import-cards.jsx'

/**
 * { route(message, { board }) → routed | null, answer(routed, { typed, session, context }) → { reply, attach, failed } }
 * session: the share/present card session (createCardSession); context(typed): the facilitation context (chatFacilitation.js).
 */
export function createIntentRouter({ shareId }) {
  let vendorsRead = null
  const integrationsOpen = () => Boolean(Meteor.userId()) && enterpriseState(Meteor.settings).unlocked
  const vendors = () => {
    if (!integrationsOpen()) return Promise.resolve([])
    if (!vendorsRead) vendorsRead = Meteor.callAsync('integrations.connectables', {}).then(res => (Array.isArray(res?.cards) ? res.cards : [])).catch(() => { vendorsRead = null; return [] })
    return vendorsRead
  }
  return {
    async route(message, { board = null, boardOwns = null, onSlate = [] } = {}) {
      const found = routeNeedsVendors(message) ? await vendors() : []
      return routeChatIntent(message, {
        origin: Meteor.absoluteUrl(),
        importSources: enterpriseSlots.get('chat.importSources') || [],
        // a tool this server has not turned on (SharePoint and OneDrive while off): its plain words, as on a plain slate
        importUnavailable: enterpriseSlots.get('chat.importUnavailable') || [],
        acceptImportCard: name => Boolean(chatCard(name)),
        rooms: roomsHere(), live: liveCanOpen(), places: enterpriseState(Meteor.settings).unlocked, links: sharedLinksHere(),
        vendors: found, onSlate, shareId, integrations: integrationsOpen(), student: !freePicturesHere(), board, boardOwns,
      })
    },
    async answer(routed, { typed = true, session, context }) {
      if (routed.kind === 'agentConnect') return { reply: routed.match.say, attach: null }
      if (routed.kind === 'toolBoard') return { reply: await askToolBoard({ shareId, message: routed.match.message }), attach: null }
      if (routed.kind === 'import') {
        const picked = routed.match
        if (!picked.card) return { reply: picked.say, attach: null }
        return { reply: importReply(picked) || 'Here it is.', attach: { type: 'import', card: { name: picked.card, intent: picked.intent, params: picked.params } } }
      }
      if (routed.kind === 'sharePresent') {
        const match = routed.match
        return { reply: openCard(match, { shareId, session, typed })?.title || 'Here you go.', attach: { type: 'sharePresent', match: { intent: match.intent, params: match.params, typed } } }
      }
      if (routed.kind === 'facilitation') {
        const out = await startIntent(routed.match, context(typed))
        return { reply: out.reply || '', attach: out.card ? { type: 'card', card: out.card } : null, failed: Boolean(out.failed) }
      }
      return { reply: intentReply(routed.match), attach: { type: 'intent', intent: storedIntent(routed.match) } }
    },
  }
}
