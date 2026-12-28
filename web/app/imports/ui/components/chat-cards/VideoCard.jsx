// Ask Slatebox's Video card ("make a TikTok of this"): one button that opens Make a video in the shape the words asked for. The video
// is made in this browser, from the slate as it is on screen now.
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import ExportCard from '../slate/ExportCard.jsx'
import { withoutHidden } from '../../common/hiddenNotes.mjs'

const NAMES = { wide: 'Wide, 16:9', tall: 'Tall, 9:16', square: 'Square, 1:1' }

export default function VideoCard({ shareId, shape = 'wide' }) {
  const [busy, setBusy] = useState(false), [say, setSay] = useState('')
  async function open() {
    const engine = window.slate?.v2 ?? window.slate, json = engine?.exportJSON?.()
    if (!json) { setSay('Open the slate first, then make its video here.'); return }
    setBusy(true); setSay('')
    try {
      const { openVideo } = await import('../presentations/video/open.jsx')
      const slate = withoutHidden(typeof json === 'string' ? JSON.parse(json) : json, engine)
      if (!openVideo({ shareId, shape, title: slate?.options?.name || 'Presentation', slateJSON: JSON.stringify(slate) })) setSay('A video is being made. The next one can start when it is ready.')
    } catch { setSay('The video maker could not be loaded. Check your connection, and try again.') }
    setBusy(false)
  }
  return (
    <Box data-chat-card="video" data-shape={shape} sx={{ maxWidth: 400 }}>
      <ExportCard title="Video" description={`${NAMES[shape] ?? NAMES.wide}, as an MP4 with music. Made in your browser, free.`}>
        <Box><Button variant="contained" size="small" disabled={busy} onClick={open} data-video-open="">Make a video</Button></Box>
        {say && <Typography variant="body2" role="status">{say}</Typography>}
      </ExportCard>
    </Box>
  )
}
