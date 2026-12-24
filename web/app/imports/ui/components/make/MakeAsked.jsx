import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useSetAtom } from 'jotai'
import { DOOR } from '../../../api/common/make/list.mjs'
import { hasStarters } from '../../../api/common/make/kinds.mjs'
import { toldOf } from '../../../api/common/make/starters.mjs'
import { starterAtom } from '../../jotai/make.mjs'
import MakeStarters from './MakeStarters'

/**
 * Under a design's question in Ask Slatebox: finished pages in the words typed so far. Pressing one puts it on the slate as it
 * is shown, with no agent (DoorCanvas.jsx puts it there); onOpened tells the conversation what to say about it. onDraw: as if they sent the words.
 */
export default function MakeAsked({ goal, text, phone = false, onSkip, onDraw, onOpened }) {
  const open = useSetAtom(starterAtom)
  const words = [goal.first, text].filter(Boolean).join('. ')
  return <Box data-make-asked={goal.id} sx={{ mt: 1 }}>
    {goal.asked && goal.need === 'day' && <Button size="small" variant="outlined" data-make-skip="" onClick={onSkip} sx={{ mb: 1, borderRadius: 5 }}>{DOOR.noDate}</Button>}
    {hasStarters(goal.id) && <>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>Or open one of these. Your words go on as you type.</Typography>
      <MakeStarters make={goal.id} text={words} cols={phone ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fill, minmax(140px, 1fr))'}
        onDraw={onDraw} onPick={({ name, called, starter, page, ...one }) => { open({ make: goal.id, name, called, starter, page, at: Date.now() }); onOpened({ make: goal.id, starter: name, text: words.slice(0, 1200), told: toldOf(one) }) }} />
    </>}
  </Box>
}
