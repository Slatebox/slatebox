import React, { useState } from 'react'
import Box from '@mui/material/Box'
import ChatTurn from '../ChatTurn'
import { FileChip } from '../MessageFiles'
import { readTalk } from './keptTalk.mjs'
import { DRAWING_KINDS } from '../../../api/common/start-interview.mjs'

/** The first turns of the talk on a slate opened from someone's own words: what they said and what was asked, as it was said. None on another device. */
export function useBegan(shareId) {
  return useState(() => readTalk(shareId).filter((turn) => turn.role !== 'status' && !turn.auto))[0]
}

/** What the agent settled for them when it planned ("I took customers and the owner as users. Change it?"): said once the thing is there. */
export const openPoint = (turns) => turns.findLast((turn) => turn.plan)?.plan.next || ''
/** The same for a plan without a drawing, whose boards are there already. */
export const openAtOnce = (turns) => (turns.findLast((turn) => turn.plan)?.plan.boards?.some(({ kind }) => DRAWING_KINDS.includes(kind)) ? '' : openPoint(turns))
/** The reply to the plan's own drawing as the agent hears it later: with the open point said under it, so "only the customers" has its question. */
export const withOpenPoint = (reply, turns) => [reply, openPoint(turns)].filter(Boolean).join(' ')
export const OpenPoint = ({ words }) => (words ? <Box component="span" data-open-point="" sx={{ display: 'block', mt: .5 }}>{words}</Box> : null)

/** Those turns, in the one list of the conversation. A plan that was built is one line that opens to the plan. */
export default function BeganTurns({ turns }) {
  return turns.map((turn) => <ChatTurn key={turn.id} who={turn.role === 'user' ? 'you' : 'slatebox'} data-began="">{turn.plan
    ? <Box component="details" data-start-plan-line="" sx={{ typography: 'body2', '& summary': { cursor: 'pointer' } }}>
      <summary>Planned: {turn.plan.title}</summary>
      <Box sx={{ mt: .5 }}>{turn.plan.blurb}</Box>
      {turn.plan.boards?.length > 0 && <Box component="ul" sx={{ m: 0, mt: .5, pl: 2.5 }}>{turn.plan.boards.map((board) => <li key={board.name}>{board.name}</li>)}</Box>}
    </Box> : <>{turn.files?.length > 0 && <Box component="span" sx={{ display: 'flex', flexWrap: 'wrap', gap: .5, mb: .75 }}>{turn.files.map((file) => <FileChip key={file.id ?? file.name} name={file.name} />)}</Box>}{turn.content}</>}</ChatTurn>)
}
