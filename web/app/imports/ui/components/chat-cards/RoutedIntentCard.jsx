// The card under a routed turn (chat-intents/route.mjs): the same cards Ask Slatebox shows on a plain slate, for a chat
// that is not the slate's own (a board's or workshop's chat: workshop/WorkshopConversation.jsx). Owner rule
// (2026-12-04): everything is conversational, everywhere.
import React, { Suspense, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Button from '@mui/material/Button'
import { useSetAtom } from 'jotai'
import { chatCard } from './import-cards.jsx'
import { SharePresentTurn, createCardSession } from './share-present'
import ChatCard from './facilitation-cards.jsx'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import { enterpriseSlots } from '../../../api/client/enterprise-slots.mjs'
import { chatClientSteps, runChatAction } from '../../../api/client/chatActions'
import { pressCard } from '../../../api/common/chat-intents/facilitation-later.mjs'
import { huddleEnabled } from '../../jotai/atoms'
import { useSearchParams } from '../../router'
import { lazyInside as lazy } from '../../common/guarded'

const ChatIntentCard = lazy(() => import('./index'))
ChatIntentCard.what = 'This card'

/** An import action's card (chat-cards/import-cards.jsx), its click running the registry action with the person's own rights. */
export function ChatCardTurn({ card, shareId, onDone }) {
  const [open, setOpen] = useState(!card.resumed)
  const Card = chatCard(card.name)
  if (!Card) return null
  if (!open) return <Button size="small" data-chat-card-again={card.name} onClick={() => setOpen(true)}>Show it again</Button>
  // A kept source is plain data: take today's entry (with its own sign-in) where the enterprise client has it.
  const kept = card.params?.source
  const source = kept && ((enterpriseSlots.get('chat.importSources') || []).find(s => s.entryId === kept.entryId) || kept)
  return <Card {...card.params} {...(source && { source })} call={(method, input) => Meteor.callAsync(method, input)} shareId={shareId} onDone={onDone}
    ConnectCard={PickerConnectCard} Picker={enterpriseSlots.get('chat.googlePicker')} />
}

// Not connected on a picker card: the Connect card for that tool (the person's own sign-in), then the list loads again.
const LazyConnectCard = lazy(() => import('./ConnectCard'))
LazyConnectCard.what = 'Connect'
export function PickerConnectCard({ cardId, name, onConnected }) {
  return <Suspense fallback={null}><LazyConnectCard intent={{ intent: 'integrations.connect', card: 'connect', args: { cardId, vendor: name } }} onSettled={() => onConnected?.()} /></Suspense>
}

/** The share/present card host Ask Slatebox's cards run in: this person's registry actions and this screen's own steps. */
export function useCardHost(shareId, slateId = null) {
  const session = useRef(null)
  session.current ??= createCardSession()
  const [, setSearchParams] = useSearchParams()
  const setHuddleOn = useSetAtom(huddleEnabled)
  return useMemo(() => ({ shareId, session: session.current, run: runChatAction,
    client: chatClientSteps({ setSearch: next => setSearchParams(next), setHuddleOn, slateId }),
    slots: { place: () => <EnterpriseSlot name="place.present.menu" variant="card" shareId={shareId} /> } }), [shareId, slateId])
}

/**
 * routed: a stored routed attachment (chat-intents/route.mjs storedRouted). onChange({ reply, attach, failed }): what the
 * card came to (its words replace the turn's; attach null drops the card). context(typed): the facilitation context.
 * onSuggestion(actionId): an import kept as a suggestion on the slate (Keep or Discard there).
 */
export default function RoutedIntentCard({ routed, shareId, host, context, onChange, onSuggestion = null }) {
  const [busy, setBusy] = useState(false)
  if (!routed) return null
  if (routed.type === 'intent') return <Suspense fallback={null}><ChatIntentCard intent={routed.intent} shareId={shareId} onSettled={said => onChange({ reply: said, attach: null })} onReply={said => onChange({ reply: said, attach: routed })} /></Suspense>
  if (routed.type === 'sharePresent') return <SharePresentTurn match={routed.match} host={host} />
  if (routed.type === 'import') return <ChatCardTurn card={routed.card} shareId={shareId} onDone={outcome => {
    onChange({ reply: outcome.reply, attach: outcome.kind === 'slate' && outcome.shareId ? { type: 'link', shareId: outcome.shareId } : null })
    if (outcome.kind === 'suggestion') onSuggestion?.(outcome.actionId)
  }} />
  if (routed.type === 'link') return <Button size="small" variant="contained" data-turn-link="" href={`/canvas/${routed.shareId}`}>Open the new slate</Button>
  if (routed.type === 'card') return <ChatCard card={routed.card} busy={busy} onPress={async (button, values) => {
    if (busy) return
    setBusy(true)
    try {
      const out = await pressCard(routed.card, { button, values }, context(true))
      if (out.open) { window.open(out.open, '_blank', 'noopener'); return }
      onChange({ reply: out.reply, attach: out.card ? { type: 'card', card: out.card } : null, failed: Boolean(out.failed) })
    } finally { setBusy(false) }
  }} />
  return null
}
