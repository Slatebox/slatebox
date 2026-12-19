// While a page's code loads: nothing (the boot splash or the page the server sent stays on screen), and past CODE_MS one
// plain line with Try again. The code still opens the page by itself if it comes after that.
import React, { useEffect } from 'react'
import Box from '@mui/material/Box'
import StartStalled, { useStartWait } from './StartStalled'
import { CODE_MS } from '../../api/common/start-wait.mjs'
import { setAsideAuthShell } from '../../api/common/auth-hand-off.mjs'

const CODE = { limitMs: CODE_MS, recover: null }
export default function RouteLoading() {
  const stalled = useStartWait(true, 'code', CODE)
  // (on /login and /signup the form the server painted is over this: it steps aside, what was typed in it is kept)
  useEffect(() => { if (stalled) setAsideAuthShell() }, [stalled])
  return stalled ? <Box component="main"><StartStalled /></Box> : null
}
