// Ask Slatebox's Download card ("download as PDF", "export as PNG", "download as PowerPoint"): the Export
// dialog's built-in files as format chips and one Download button. The person's click runs the registry
// action an outside agent's export_slate / export_presentation runs (exports.slate, or exports.presentation
// for PowerPoint: the slate's presentation), which keeps the file for 15 minutes under a download address.
// Mermaid also offers Copy (the text itself, slates.exportMermaid). Every download is free and adds nothing.
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import ExportCard from '../slate/ExportCard.jsx'
import { markOwnUse } from '../../common/ownChange.mjs'
import { DOWNLOAD_FORMATS, downloadCall } from '../../../api/common/chat-intents/export.mjs'
import { copyText, errorWords } from './card-calls.js'

export default function DownloadCard({ shareId, format: asked = null, whole = false }) {
  const [format, setFormat] = useState(asked || 'pdf')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null) // { fileName, url, says } | { copied: true }
  const [error, setError] = useState('')
  const label = DOWNLOAD_FORMATS.find((f) => f.id === format)?.label || format

  async function download() {
    const call = downloadCall(format, shareId, { whole })
    if (!call) return
    setBusy(true); setError(''); setDone(null)
    try {
      const file = await Meteor.callAsync(call.action, call.input)
      // The file's own address (15 minutes, no token): saved by the browser where it saves downloads.
      const a = document.createElement('a')
      a.href = file.url
      a.download = file.fileName || ''
      a.rel = 'noopener'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setDone({ fileName: file.fileName, url: file.url, says: file.warnings ?? [] })
      markOwnUse(shareId)
    } catch (e) {
      setError(errorWords(e, format === 'pptx' ? 'This slate has no presentation yet. Press Present to make one, then download it.' : null))
    }
    setBusy(false)
  }
  async function copyMermaid() {
    setBusy(true); setError(''); setDone(null)
    try {
      const out = await Meteor.callAsync('slates.exportMermaid', { shareId })
      await copyText(out.mermaid)
      setDone({ copied: true })
    } catch (e) {
      setError(errorWords(e))
    }
    setBusy(false)
  }

  return (
    <Box data-chat-card="download" data-format={format} sx={{ maxWidth: 400 }}>
      <ExportCard title="Download" description="A file of this slate, free. Nothing is added to it.">
        <ToggleButtonGroup size="small" exclusive value={format} aria-label="Format" onChange={(_, next) => next && (setFormat(next), setDone(null), setError(''))}
          sx={{ flexWrap: 'wrap', '& .MuiToggleButton-root': { px: 1, py: 0.25, textTransform: 'none' } }}>
          {DOWNLOAD_FORMATS.map((f) => <ToggleButton key={f.id} value={f.id} data-download-format={f.id}>{f.label}</ToggleButton>)}
        </ToggleButtonGroup>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button variant="contained" size="small" disabled={busy} onClick={download} data-download-go="">{busy ? <CircularProgress size={16} color="inherit" /> : `Download ${label}`}</Button>
          {format === 'mermaid' && <Button size="small" variant="outlined" disabled={busy} onClick={copyMermaid} data-download-copy="">Copy</Button>}
        </Box>
        {done?.fileName && <Typography variant="body2" role="status" data-download-done="">Downloaded {done.fileName}. <a href={done.url} target="_blank" rel="noopener noreferrer">Open it again</a> (for 15 minutes).{done.says.map((line) => <span key={line} style={{ display: 'block' }} data-download-says="">{line}</span>)}</Typography>}
        {done?.copied && <Typography variant="body2" role="status" data-download-copied="">Copied the Mermaid.</Typography>}
        {error && <Typography variant="body2" role="alert" color="error.main">{error}</Typography>}
      </ExportCard>
    </Box>
  )
}
