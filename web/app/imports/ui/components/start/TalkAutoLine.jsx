import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { START_TALK_WORDS } from '../../../api/common/start-interview.mjs'

// A start talk going on by itself (growth tick 61, useTalkAuto.js): a question's wait, or a plan's countdown to Build it,
// with Not yet, always scrolled into sight (newestTurn.mjs). Shared by the start conversation on a slate (StartTalkPanel.jsx) and the start page's talk (StartInterview.jsx).
export default function TalkAutoLine({ auto, onHold }) {
  const words = (auto.kind === 'build' ? START_TALK_WORDS.autoBuild : START_TALK_WORDS.autoAsk).replace('{n}', String(auto.left))
  return (
    <Box data-start-talk-auto={auto.kind} data-turn-choices="" sx={{ mt: .75, '@media (max-width:479.98px)': { ml: '-34px', mt: .5 }, '@media (max-height:500px)': { mt: .25 } }}>
      <Typography variant="body2" component="span" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{words}</Typography>{' '}
      <Button size="small" onClick={onHold} data-start-talk-hold="" sx={{ textTransform: 'none', minWidth: 0, px: 1, '@media (max-width:479.98px)': { py: 0, my: '-7px' } }}>{START_TALK_WORDS.autoHold}</Button>
    </Box>
  )
}
