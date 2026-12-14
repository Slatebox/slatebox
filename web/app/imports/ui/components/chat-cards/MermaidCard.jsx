// Ask Slatebox's Mermaid card ("give me the Mermaid"): the slate as Mermaid text (slates.exportMermaid, the
// action an outside agent's export_mermaid runs), with Copy and a .mmd download made here from the text.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import ExportCard from '../slate/ExportCard.jsx'
import { copyText, errorWords } from './card-calls.js'

export default function MermaidCard({ shareId, preset = null }) {
  const [out, setOut] = useState(preset)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (preset) return undefined
    let live = true
    Meteor.callAsync('slates.exportMermaid', { shareId }).then((answer) => live && setOut(answer)).catch((e) => live && setError(errorWords(e)))
    return () => { live = false }
  }, [shareId])
  const copy = async () => {
    try { await copyText(out.mermaid); setCopied(true) } catch (e) { setError(errorWords(e)) }
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([out.mermaid], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${String(out.name || 'slate').replace(/[^\w\- ]+/g, '').trim() || 'slate'}.mmd`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <Box data-chat-card="mermaid" sx={{ maxWidth: 400 }}>
      <ExportCard title="Mermaid" description="This slate as Mermaid text, for docs, wikis and code.">
        {!out && !error && <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            display: 'flex',
            gap: 1,
            alignItems: 'center'
          }}><CircularProgress size={14} /> Writing it…</Typography>}
        {out && (
          <Box component="pre" data-mermaid-text="" sx={{ m: 0, p: 1, maxHeight: 200, overflow: 'auto', borderRadius: 1, bgcolor: 'action.hover', typography: 'caption', fontFamily: 'monospace', whiteSpace: 'pre' }}>{out.mermaid}</Box>
        )}
        {out?.warnings?.length > 0 && <Typography variant="caption" sx={{
          color: "text.secondary"
        }}>{out.warnings.slice(0, 2).join(' ')}</Typography>}
        {out && (
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
            <Button variant="contained" size="small" onClick={copy} data-mermaid-copy="">{copied ? 'Copied' : 'Copy'}</Button>
            <Button size="small" variant="outlined" onClick={download} data-mermaid-download="">Download .mmd</Button>
          </Box>
        )}
        {error && <Typography variant="body2" role="alert" sx={{
          color: "error.main"
        }}>{error}</Typography>}
      </ExportCard>
    </Box>
  );
}
