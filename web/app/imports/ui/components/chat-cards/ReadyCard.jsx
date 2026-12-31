// "Show me your newsletters" in Ask Slatebox (chat-intents/ready.mjs): the finished pages, by family. A press puts one on this slate in
// its sample words, or in what the person wrote when no agent could make one (design/talk.mjs finished), with no agent and nothing counted: designs.start, the action an agent calls. Loaded when asked for.
import React, { useEffect, useRef, useState } from 'react'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { CARD } from '../../../api/common/card-tokens.mjs'
import { openCanvas } from '../../../api/client/ownRuns.mjs'
import { currentSlateName } from '../../jotai/atoms'
import ReadyGallery from '../make/ReadyGallery'
import { putReady, unnamed } from '../make/putReady.mjs'
import { sayError } from './connect-shared'

export default function ReadyCard({ intent, shareId, onSettled }) {
  const [busy, setBusy] = useState(null)
  const [said, setSaid] = useState('')
  const setName = useSetAtom(currentSlateName)
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const open = async ({ name, make, title }) => {
    if (busy) return
    setBusy(name)
    setSaid('')
    try {
      const out = await putReady({ shareId, name, make, words: intent?.args?.words ?? '' })
      if (unnamed(openCanvas(shareId))) setName(title)
      onSettled?.(out.message)
    } catch (error) { if (live.current) setSaid(sayError(error)) } finally { if (live.current) setBusy(null) }
  }
  return <Box component="section" aria-label="Finished pages" data-chat-card="ready"
    sx={{ mt: 0.5, p: `${CARD.padDense}px`, border: '1px solid', borderColor: 'divider', borderRadius: `${CARD.radius}px`, bgcolor: 'background.paper', maxWidth: CARD.maxWidth }}>
    <ReadyGallery family={intent?.args?.family ?? null} busy={busy} onPick={open} cols="repeat(auto-fill, minmax(132px, 1fr))" />
    {said && <Typography role="alert" variant="body2" color="error" sx={{ mt: 1 }}>{said}</Typography>}
  </Box>
}
