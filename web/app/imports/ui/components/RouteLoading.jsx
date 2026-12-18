// While a page's code loads: nothing (the boot splash or the page the server sent stays on screen), and past CODE_MS one
// plain line with Try again. The code still opens the page by itself if it comes after that.
import React from 'react'
import Box from '@mui/material/Box'
import StartStalled, { useStartWait } from './StartStalled'
import { CODE_MS } from '../../api/common/start-wait.mjs'

const CODE = { limitMs: CODE_MS, recover: null }
export default function RouteLoading() {
  return useStartWait(true, 'code', CODE) ? <Box component="main"><StartStalled /></Box> : null
}
