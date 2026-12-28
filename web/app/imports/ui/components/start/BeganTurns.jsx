import React, { useState } from 'react'
import Box from '@mui/material/Box'
import ChatTurn from '../ChatTurn'
import { FileChip } from '../MessageFiles'
import { readTalk } from './keptTalk.mjs'

/** The first turns of the talk on a slate opened from someone's own words: what they said and what was asked, as it was said. None on another device. */
export function useBegan(shareId) {
  return useState(() => readTalk(shareId).filter((turn) => turn.role !== 'status' && !turn.auto))[0]
}

/** Those turns, in the one list of the conversation. A plan that was built is one line that opens to the plan. */
export default function BeganTurns({ turns }) {
  return turns.map((turn) => <ChatTurn key={turn.id} who={turn.role === 'user' ? 'you' : 'slatebox'} data-began="">{turn.plan
    ? <Box component="details" data-start-plan-line="" sx={{ typography: 'body2', '& summary': { cursor: 'pointer' } }}>
      <summary>Planned: {turn.plan.title}</summary>
      <Box sx={{ mt: .5 }}>{turn.plan.blurb}</Box>
      {turn.plan.boards?.length > 0 && <Box component="ul" sx={{ m: 0, mt: .5, pl: 2.5 }}>{turn.plan.boards.map((board) => <li key={board.name}>{board.name}</li>)}</Box>}
    </Box> : <>{turn.files?.length > 0 && <Box component="span" sx={{ display: 'flex', flexWrap: 'wrap', gap: .5, mb: .75 }}>{turn.files.map((file) => <FileChip key={file.id ?? file.name} name={file.name} />)}</Box>}{turn.content}</>}</ChatTurn>)
}
