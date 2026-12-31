import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { useSetAtom } from 'jotai'
import { makeOf } from '../../../api/common/make/list.mjs'
import { onlyNames } from '../../../api/common/make/pane.mjs'
import { hasStarters } from '../../../api/common/make/kinds.mjs'
import { toldOf } from '../../../api/common/make/starters.mjs'
import { starterAtom } from '../../jotai/make.mjs'
import { lookFor } from '../../../api/common/make/ready-look.mjs'
import { openCanvas } from '../../../api/client/ownRuns.mjs'
import { currentSlateName } from '../../jotai/atoms'
import { sayError } from '../chat-cards/connect-shared'
import MakeStarters from './MakeStarters'
import ReadyGallery from './ReadyGallery'
import { putReady, unnamed } from './putReady.mjs'

/**
 * In the tray while a design's question waits: finished pages in the words typed so far. Pressing one puts it on the slate as it
 * is shown, with no agent (DoorCanvas.jsx puts it there); onOpened tells the conversation what to say about it. Kinds with finished pages (newsletters, flyers)
 * show those under them. onDraw: as if they sent the words.
 */
export default function MakeAsked({ goal, text, shareId = null, phone = false, onDraw, onOpened }) {
  const open = useSetAtom(starterAtom)
  const setName = useSetAtom(currentSlateName)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const family = lookFor(goal.id), cols = phone ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fill, minmax(140px, 1fr))'
  // ("make a newsletter" says nothing for the page: it opens with its samples)
  const said = [goal.first && !onlyNames(makeOf(goal.id), goal.first) ? goal.first : '', text.trim()].filter(Boolean).join('. ')
  const page = async ({ name, make, title }) => {
    setBusy(name)
    setError('')
    try {
      const out = await putReady({ shareId, name, make, words: said })
      if (unnamed(openCanvas(shareId))) setName(title)
      onOpened({ make, template: name, text: said.slice(0, 1200), told: out.message })
    } catch (failure) { setError(sayError(failure)); setBusy(null) }
  }
  const words = [goal.first, text].filter(Boolean).join('. ')
  return <Box data-make-asked={goal.id}>
    {hasStarters(goal.id) && <>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>Open one of these. Your words go on as you type.</Typography>
      <MakeStarters make={goal.id} text={words} cols={cols}
        onDraw={onDraw} onPick={({ name, called, starter, page, ...one }) => { open({ make: goal.id, name, called, starter, page, at: Date.now() }); onOpened({ make: goal.id, starter: name, text: words.slice(0, 1200), told: toldOf(one) }) }} />
    </>}
    {family && shareId && <Box sx={{ mt: hasStarters(goal.id) ? 2 : 0 }}>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>{hasStarters(goal.id) ? 'More finished pages, with sample words.' : 'Or open one of these. Its words are samples.'}</Typography>
      <ReadyGallery family={family} only make={goal.id} cols={cols} busy={busy} onPick={page} />
      {error && <Typography role="alert" variant="body2" color="error" sx={{ mt: 1 }}>{error}</Typography>}
    </Box>}
  </Box>
}
