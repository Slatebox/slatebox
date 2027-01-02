// The video on its way, at the edge of the page: how far it is, Stop, and then the file. It stays while the person goes on working.
import React, { useSyncExternalStore } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { drop, jobNow, onJob, stop } from './job.mjs'

/** How long it still takes, in words that do not jump about. */
export const leftWords = (seconds) => (seconds === null ? 'This tab can stay in the background.' : seconds < 8 ? 'A few seconds left' : seconds < 55 ? `About ${Math.ceil(seconds / 10) * 10} seconds left` : seconds < 90 ? 'About a minute left' : `About ${Math.round(seconds / 60)} minutes left`)

export default function VideoChip({ onSave }) {
  const job = useSyncExternalStore(onJob, jobNow)
  if (job.state === 'idle') return null
  const making = job.state === 'making', done = job.state === 'done', per = Math.round((job.share ?? 0) * 100)
  return (
    <Paper elevation={6} data-video-job={job.state} sx={{ position: 'fixed', zIndex: 'snackbar', top: 'calc(env(safe-area-inset-top, 0px) + 72px)', left: '50%', transform: 'translateX(-50%)', width: 'min(380px, calc(100vw - 24px))', borderRadius: 2, p: 1.75, boxSizing: 'border-box' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle2" role="status" sx={{ fontWeight: 700 }}>{making ? 'Making your video' : done ? 'Your video is ready' : 'No video this time'}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>{making ? `${per}%. ${leftWords(job.left)}` : done ? `Saved to your downloads, ${Math.max(1, Math.round(job.bytes / 1e6))} MB.` : job.error}</Typography>
          {making && <Typography variant="body2" color="text.secondary" role="status" data-video-asked="">{job.asked ? 'The next one can start when it is ready.' : ''}</Typography>}
        </Box>
        {making && <Button size="small" color="secondary" onClick={stop} data-video-stop="">Stop</Button>}
        {done && <Button size="small" color="secondary" onClick={() => onSave(job)} data-video-again="">Save again</Button>}
        {!making && <IconButton size="small" aria-label="Close" onClick={drop}><CloseIcon fontSize="small" /></IconButton>}
      </Box>
      {making && <LinearProgress variant="determinate" color="secondary" value={per} aria-label="How much of the video is made" sx={{ mt: 1.25, borderRadius: 1, height: 6 }} />}
    </Paper>
  )
}
