// While a page's code loads: nothing of its own (the boot splash is held on screen, behind the header, and the page the server
// sent stays over it), and past CODE_MS one plain line with Try again. The code still opens the page by itself if it comes after that.
import React, { useEffect, useLayoutEffect } from 'react'
import Box from '@mui/material/Box'
import StartStalled, { useStartWait } from './StartStalled'
import { CODE_MS } from '../../api/common/start-wait.mjs'
import { setAsideAuthShell } from '../../api/common/auth-hand-off.mjs'
import { holdSplash } from '../../api/client/boot-splash.mjs'

const CODE = { limitMs: CODE_MS, recover: null }
export default function RouteLoading() {
  const stalled = useStartWait(true, 'code', CODE)
  // (a layout effect: before the browser paints the header, and let go in the frame the page is drawn in)
  useLayoutEffect(() => (stalled ? undefined : holdSplash()), [stalled])
  // (on /login and /signup the form the server painted is over this: it steps aside, what was typed in it is kept)
  useEffect(() => { if (stalled) setAsideAuthShell() }, [stalled])
  return stalled ? <Box component="main"><StartStalled /></Box> : null
}
