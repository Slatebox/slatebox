import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { START_TALK_WORDS } from '../../../api/common/start-interview.mjs'

// A start talk going on by itself (growth tick 61, useTalkAuto.js): a question's wait, or a plan's countdown to Build it,
// with Not yet. Shared by the start conversation on a slate (StartTalkPanel.jsx) and the start page's talk (StartInterview.jsx).
export default function TalkAutoLine({ auto, onHold }) {
  const words = (auto.kind === 'build' ? START_TALK_WORDS.autoBuild : START_TALK_WORDS.autoAsk).replace('{n}', String(auto.left))
  return (
    <Box data-start-talk-auto={auto.kind} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: .75, mt: .75 }}>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          overflowWrap: 'anywhere'
        }}>{words}</Typography>
      <Button size="small" onClick={onHold} data-start-talk-hold="" sx={{ textTransform: 'none' }}>{START_TALK_WORDS.autoHold}</Button>
    </Box>
  );
}
