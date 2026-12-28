// Opening a slate took too long, or failed: one plain line and Try again. While it shows, the page still waits, and an
// answer that comes late opens the slate by itself (start-wait.mjs).
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import SlateLoading from './SlateLoading'
import { SLOW_LINE, STEP_MS } from '../../api/common/start-wait.mjs'
import { keepShellWords, startWait } from '../../api/client/startWait'

/** `onRetry`: what Try again does (a step that was refused); without it, the page starts over, as the same guest. `small`: in
 * an embed, whose frame may be a couple of hundred pixels. */
export default function StartStalled({ line = SLOW_LINE, onRetry = null, fill = true, small = false }) {
  const [trying, setTrying] = useState(false)
  // The served page's question stays over the app while someone is in it (new-shell.mjs); this offer is drawn in the app, so
  // the question steps aside while it shows. Its words stay where they are, for Try again (keepShellWords) or for the start
  // page, should the wait end by itself.
  useEffect(() => {
    const shell = document.getElementById('sb-new')
    shell?.setAttribute('data-sb-stalled', '')
    return () => shell?.removeAttribute('data-sb-stalled')
  }, [])
  useEffect(() => {
    if (!trying) return undefined
    const timer = setTimeout(() => setTrying(false), STEP_MS)
    return () => clearTimeout(timer)
  }, [trying])
  // With a connection, a reload clears whatever was stuck. With none, a reload would only show the browser's own error:
  // connect again, and what waits is answered then.
  const again = onRetry ?? (() => {
    if (Meteor.status().connected) { keepShellWords(); window.location.reload(); return }
    Meteor.reconnect()
    setTrying(true)
  })
  if (trying) return small ? null : <SlateLoading fill={fill} />
  return <Box sx={{ ...(fill ? { minHeight: '100svh' } : { position: 'absolute', inset: 0, zIndex: 2 }), bgcolor: 'background.default', color: 'text.primary', p: small ? 1 : 3,
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: small ? 'safe center' : 'center', gap: small ? 1 : 2, textAlign: 'center', ...(small && { overflow: 'auto', boxSizing: 'border-box' }) }}>
    <Typography role="alert" sx={{ fontSize: small ? 14 : 17, ...(small && { lineHeight: 1.35 }) }}>{line}</Typography>
    <Button variant="contained" disableElevation size={small ? 'small' : 'medium'} sx={{ borderRadius: 6, px: small ? 2 : 3, flexShrink: 0 }} onClick={again}>Try again</Button>
  </Box>
}

/** Whether `waiting` has gone on too long (one step of STEPS): it recovers once by itself first, as every step does. */
export function useStartWait(waiting, step, options) {
  const [stalled, setStalled] = useState(false)
  const still = useRef(waiting)
  still.current = waiting
  useEffect(() => {
    if (!waiting) return undefined
    let left = false
    let done
    startWait(step, () => new Promise((resolve) => { done = resolve }), { ...options, gone: () => left, onStalled: () => setStalled(true) })
    return () => {
      left = still.current // eslint-disable-line react-hooks/exhaustive-deps -- read now: the page went elsewhere, the wait did not end
      done?.()
      setStalled(false)
    }
  }, [waiting, step]) // eslint-disable-line react-hooks/exhaustive-deps
  return waiting && stalled
}
