// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Pending cards (slot chat.pendingPlaces, and the slate's own ?place-pending= link): a save into this
// person's own Canva or Google that an agent asked for through MCP, exec or the API (places.run, save_to).
// The agent sent nothing. Each card is the entry's own card (PlaceCard, the Export dialog's), saying who
// asked; Approve settles it as this person's (places.settlePending, refused once it expired) and then runs
// the same person-only action from this click; Decline ends it. Only its person sees it, and only they
// answer it: the server never lists or settles one for an agent. Under them, a custom agent's suggested places
// wait for their Keep or Not now (CustomPlaces.jsx ChatPlaceSuggestions).
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtomValue } from 'jotai'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { currentSlate } from '/imports/ui/jotai/atoms'
import { placeDrawer } from '/imports/ui/components/slate/placeDraw'
import PlaceCard from './PlaceCard'
import { placesApi } from './places-api'
import { readPending } from './place-model.mjs'
import { ChatPlaceSuggestions } from './CustomPlaces'

const POLL_MS = 15000

/** The cards waiting for this person on this slate, read again every little while and on coming back. */
export function usePending(shareId) {
  const [pending, setPending] = useState([])
  const read = useCallback(() => {
    if (!shareId || !Meteor.userId()) return Promise.resolve([])
    return placesApi.pending({ shareId })
      .then((answer) => {
        const list = (answer?.pending || []).map(readPending).filter(Boolean)
        setPending(list)
        return list
      })
      .catch(() => [])
  }, [shareId])
  useEffect(() => {
    read()
    const timer = setInterval(read, POLL_MS)
    window.addEventListener('focus', read)
    return () => { clearInterval(timer); window.removeEventListener('focus', read) }
  }, [read])
  return [pending, read]
}

const settle = (cardId, outcome) => placesApi.settlePending({ cardId, outcome })

/** One pending card: the entry's own card, saying who asked; Approve and Decline settle it on the server. */
export function PendingCard({ item, shareId, anchorEl = null, inline = true, onClose }) {
  const slate = useAtomValue(currentSlate)
  const context = useMemo(() => ({ draw: placeDrawer({ slate: () => window.slate, shareId, title: slate?.options?.name || 'Slate' }) }), [shareId, slate?.options?.name])
  return (
    <PlaceCard key={item.cardId} inline={inline} anchorEl={anchorEl} entry={item.entry} shareId={shareId} context={context} requestedBy={item.by}
      onApprove={() => settle(item.cardId, 'approved')} onDecline={() => settle(item.cardId, 'declined')} onClose={onClose} />
  )
}

export default function ChatPendingPlaces({ shareId }) {
  const [pending, read] = usePending(shareId)
  const [closed, setClosed] = useState([])
  const shown = pending.filter((item) => !closed.includes(item.cardId))
  // A custom agent's suggested places wait here too (conversational parity): the same confirm card as Integrations.
  return (
    <>
      {shown.length > 0 && (
        <Box component="section" aria-label="Waiting for your approval" data-chat-card="pendingPlaces" sx={{ display: 'grid', gap: 1, my: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            {shown.length === 1 ? 'An agent asked to save this slate. It waits for you.' : `${shown.length} saves an agent asked for wait for you.`}
          </Typography>
          {shown.map((item) => (
            <PendingCard key={item.cardId} item={item} shareId={shareId} onClose={() => { setClosed([...closed, item.cardId]); read() }} />
          ))}
        </Box>
      )}
      <ChatPlaceSuggestions />
    </>
  )
}
