// Ask Slatebox's Embed card ("make an embed", "embed code"): the embed code for this slate (embeds.get, the
// action an outside agent's get_embed runs: an iframe of the live, read-only slate), with Copy. A private
// slate does not embed: the card says so and how to change it (a view-only link in Share), never silently.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtomValue } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import ExportCard from '../slate/ExportCard.jsx'
import { currentSlate } from '../../jotai/atoms'
import { slateVisibility } from '../../common/slateVisibility.mjs'
import { embedState } from '../../../api/common/chat-intents/export.mjs'
import { copyText } from './card-calls.js'

export default function EmbedCard({ shareId, preset = null }) {
  const slate = useAtomValue(currentSlate)
  const visibility = slateVisibility(slate?.shareId === shareId ? slate?.options : null)
  const [state, setState] = useState(preset)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (preset) return undefined
    // A private slate is said at once: there is nothing to ask the server for.
    if (visibility === 'private') { setState(embedState({ visibility })); return undefined }
    let live = true
    // the slate's own address on this server, as Share copies it
    const url = `${window.location.origin}/canvas/${encodeURIComponent(shareId)}`
    Meteor.callAsync('embeds.get', { url }).then((answer) => live && setState(embedState({ visibility, answer })))
      .catch((error) => live && setState(embedState({ visibility, error })))
    return () => { live = false }
  }, [shareId, visibility])
  const copy = async () => { await copyText(state.html); setCopied(true) }
  return (
    <Box data-chat-card="embed" data-state={state?.kind || 'loading'} sx={{ maxWidth: 400 }}>
      <ExportCard title="Embed" description="The live slate, read-only, in a web page, wiki or doc.">
        {!state && <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            display: 'flex',
            gap: 1,
            alignItems: 'center'
          }}><CircularProgress size={14} /> Getting the code…</Typography>}
        {state?.kind === 'code' && (
          <>
            <Box component="pre" data-embed-code="" sx={{ m: 0, p: 1, maxHeight: 140, overflow: 'auto', borderRadius: 1, bgcolor: 'action.hover', typography: 'caption', fontFamily: 'monospace', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{state.html}</Box>
            <Box><Button variant="contained" size="small" onClick={copy} data-embed-copy="">{copied ? 'Copied' : 'Copy'}</Button></Box>
          </>
        )}
        {state?.kind === 'refused' && <Typography variant="body2" role="note" data-embed-warning={state.reason} sx={{
          color: "warning.main"
        }}>{state.message}</Typography>}
      </ExportCard>
    </Box>
  );
}
