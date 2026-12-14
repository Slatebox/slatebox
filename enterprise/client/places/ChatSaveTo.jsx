// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Ask Slatebox's Save to card (slot chat.saveTo: "export to Canva", "save as a Google Doc", "send to Gamma").
// The destination in the person's words is found among this slate's Save to entries by the server
// (places.saveTo with check: the same entries the Export dialog lists, by their own names), then shown as:
//   - that entry's own card (PlaceCard, inline): the SAME card the Export dialog opens: what is sent, what it
//     costs, where it lands, and its button. Nothing runs before the person's click on it: their click runs
//     the entry's own action (slates.saveToCanva, google.saveToDrive, google.exportDoc/exportSlides after
//     drawing what they take) or, for Gamma, makes its card and Approve sends it;
//   - the Connect card where it is not connected yet (the person connects it, their own consent), or says
//     it is not set up on this server;
//   - what this slate can be saved to, when nothing has that name.
import React, { useEffect, useMemo, useState } from 'react'
import { useAtomValue } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import { currentSlate } from '/imports/ui/jotai/atoms'
import { placeDrawer } from '/imports/ui/components/slate/placeDraw'
import ConnectCard from '/imports/ui/components/chat-cards/ConnectCard.jsx'
import IntegrationLogo from '../IntegrationLogo'
import PlaceCard from './PlaceCard'
import { placesApi } from './places-api'
import { rowLabel, saveToState } from './place-model.mjs'

// A file the words named ("to my Drive as a PDF"), first among an entry's formats so its card starts on it.
const preferring = (entry, format) => (format && entry?.formats?.includes(format) ? { ...entry, formats: [format, ...entry.formats.filter((f) => f !== format)] } : entry)

export default function ChatSaveTo({ shareId, to, format = null }) {
  const [asked, setAsked] = useState(to)
  const [state, setState] = useState(null)
  const [entryId, setEntryId] = useState(null)
  const slate = useAtomValue(currentSlate)
  const context = useMemo(() => ({ draw: placeDrawer({ slate: () => window.slate, shareId, title: slate?.options?.name || 'Slate' }) }), [shareId, slate?.options?.name])

  useEffect(() => {
    let live = true
    setState(null)
    placesApi.saveToCheck({ shareId, to: asked })
      .then((answer) => live && setState(saveToState(answer)))
      .catch((error) => live && setState(saveToState(null, error)))
    return () => { live = false }
  }, [shareId, asked])

  if (!state) return (
    <Typography
      variant="body2"
      data-chat-card="saveTo"
      data-state="loading"
      sx={{
        color: "text.secondary",
        display: 'flex',
        gap: 1,
        alignItems: 'center'
      }}><CircularProgress size={14} /> Looking at Save to…</Typography>
  );

  if (state.kind === 'connect' || state.kind === 'unset') {
    return (
      <Box data-chat-card="saveTo" data-state={state.kind}>
        {/* The Connect card (unit 1): the person connects it themselves (their sign-in, their consent), or it says it is not set up here. */}
        <ConnectCard intent={{ intent: 'integrations.connect', actionId: 'integrations.connectLink', card: 'connect', args: { cardId: state.entry.cardId, vendor: state.entry.system || state.entry.label } }} shareId={shareId} />
      </Box>
    )
  }

  if (state.kind === 'none') {
    return (
      <Box data-chat-card="saveTo" data-state="none" sx={{ display: 'grid', gap: 1 }}>
        <Typography variant="body2">{state.message}</Typography>
        {state.offered.length > 0 && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
            {state.offered.map((name) => <Button key={name} size="small" variant="outlined" onClick={() => setAsked(name)} data-save-to-pick={name}>{name}</Button>)}
          </Box>
        )}
      </Box>
    )
  }

  if (state.kind === 'closed') return null
  const entry = preferring([state.entry, ...state.others].find((e) => e.id === entryId) || state.entry, format)
  return (
    <Box data-chat-card="saveTo" data-state="place" data-place-entry={entry.id} sx={{ display: 'grid', gap: 1 }}>
      {state.others.length > 0 && (
        // The same agent's other entries (Canva's graphic beside its design): one click switches the card.
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }} role="group" aria-label="Save as">
          {[state.entry, ...state.others].map((e) => (
            <Button key={e.id} size="small" variant={e.id === entry.id ? 'contained' : 'outlined'} color="secondary" onClick={() => setEntryId(e.id)} data-save-to-entry={e.id}
              startIcon={<IntegrationLogo card={e.icon} decorative size={18} mark={12} radius="5px" />}>{rowLabel(e)}</Button>
          ))}
        </Box>
      )}
      <PlaceCard key={entry.id} inline entry={entry} shareId={shareId} context={context} onClose={() => setState({ kind: 'closed' })} />
    </Box>
  )
}
