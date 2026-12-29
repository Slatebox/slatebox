// Versions › Recent: words of this person's that a teammate's save went over. The words come first, to copy or to put back into
// their note; the whole slate as it was is the second choice, and is asked about.
import React, { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { REPLACED_WORDS, shortWords } from '../../../api/common/replaced-words.mjs'

const when = (at) => new Date(at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })

/** rows: slates.getSnapshots `words`. onPut(row, word) puts one back and answers what to say if it could not; onWhole(row): the slate as it was. */
export default function ReplacedWords({ rows, busy = false, onPut, onWhole }) {
  const [said, setSaid] = useState(null) // { of, text }
  const [asks, setAsks] = useState(null)
  if (!rows.length) return null
  const copy = async (of, text) => {
    try { await navigator.clipboard.writeText(text); setSaid({ of, text: REPLACED_WORDS.copied }) } catch { setSaid({ of, text: REPLACED_WORDS.notCopied }) }
  }
  return (
    <Box component="section" aria-labelledby="replaced-words" sx={{ mb: 3, maxHeight: '45vh', overflowY: 'auto' }}>
      <Typography id="replaced-words" variant="subtitle1" component="h3">{REPLACED_WORDS.title}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{REPLACED_WORDS.about}{rows.length >= 20 && ` ${REPLACED_WORDS.newest}`}</Typography>
      <Stack spacing={1.5}>
        {rows.map((row) => (
          <Box key={row._id} sx={{ p: 2, border: 1, borderColor: 'divider', borderRadius: 1 }}>
            <Typography variant="caption" color="text.secondary">{when(row.created)}</Typography>
            {row.words.map((word, i) => {
              const of = `${row._id} ${i}`
              return (
                <Box key={of} sx={{ mt: 1 }}>
                  <Typography variant="body1" sx={{ overflowWrap: 'anywhere' }}>{shortWords(word.text)}</Typography>
                  <Stack direction="row" spacing={1} sx={{ mt: 0.5, ml: -0.75, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Button size="small" disabled={busy} onClick={async () => { const text = await onPut(row, word); if (text) setSaid({ of, text }) }}>Put back in the note</Button>
                    <Button size="small" onClick={() => copy(of, word.text)}>Copy</Button>
                    {said?.of === of && <Typography variant="caption" role="status">{said.text}</Typography>}
                  </Stack>
                </Box>
              )
            })}
            {asks === row._id ? (
              <Alert severity="warning" sx={{ mt: 1.5 }} action={(
                <Stack direction="row" spacing={1}>
                  <Button color="inherit" size="small" disabled={busy} onClick={() => { setAsks(null); onWhole(row) }}>Put it back</Button>
                  <Button color="inherit" size="small" onClick={() => setAsks(null)}>Cancel</Button>
                </Stack>
              )}>
                {REPLACED_WORDS.ask}
              </Alert>
            ) : <Button size="small" color="inherit" disabled={busy} sx={{ mt: 1, ml: -0.75 }} onClick={() => setAsks(row._id)}>Put the whole slate back…</Button>}
          </Box>
        ))}
      </Stack>
    </Box>
  )
}
