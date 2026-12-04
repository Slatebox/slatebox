// Ask Slatebox's facilitation card registry (U5; the U1 registry is index.jsx): a card kind (the router's row.card) -> the component that draws it. Each unit
// adds its own cards here. (U5 added this file with its cards because the U1 router had not landed yet: U1's
// registry takes its place, keeps these entries, and its ConnectCard replaces ConnectCardFallback.)
import React from 'react'
import { FACILITATION_CARDS, ConnectCardFallback } from './FacilitationCards'

export const CHAT_CARDS = {
  connect: ConnectCardFallback,
  ...FACILITATION_CARDS,
}

/** A card in a chat turn, or nothing for a kind no unit draws. */
export default function ChatCard({ card, busy = false, onPress }) {
  const Card = card?.kind ? CHAT_CARDS[card.kind] : null
  if (!Card) return null
  // a card's fields start from its state: a new state (after a press) draws a fresh card
  return <Card key={JSON.stringify(card).length + card.kind} card={card} busy={busy} onPress={(button, values) => onPress?.(button, values)} />
}
