// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// On a slate a recipe keeps in step with a file in a repository (Diagrams as code; slot
// canvas.recipes, in its row beside MaintainedNotes): a small chip, "Synced: checkout.mmd @ 1a2b3c4",
// that opens its details above it: "Synced with acme/api docs/architecture/checkout.mmd @ 1a2b3c4",
// whether edits wait to go out or wait in the pull request, and Save to repo now for editors (the
// export runs at once instead of 10 minutes after the last edit). Closed, it covers next to nothing of
// the canvas. Read with recipes.syncedOn; nothing shows on a slate no recipe syncs. A slate Sync to GitHub
// keeps one way (a board, a document, a status slate, a mind map or plan the recipe rebuilds: its file is
// never read back) says so: "Synced to acme/api docs/roadmap/roadmap.md, edit here".
import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import SyncIcon from '@mui/icons-material/Sync'
import recipesApi from './recipesApi'
import { isOneWay, oneWayLine, pullRequestCall, recipeErrorWords, syncedChip, syncedLine, syncedState } from './recipesModel.mjs'
import PullRequestCall from './PullRequestCall'

const REFRESH_MS = 60000

export default function SyncedWithRepo({ slate, canEdit }) {
  const shareId = slate?.shareId
  const [synced, setSynced] = useState([])
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState('')
  const [open, setOpen] = useState(false)
  const chipRef = useRef(null)
  const load = () => recipesApi.syncedOn({ shareId }).then((a) => setSynced(Array.isArray(a?.synced) ? a.synced : []), () => setSynced([]))
  useEffect(() => {
    if (!shareId) return undefined
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => clearInterval(timer)
  }, [shareId]) // eslint-disable-line react-hooks/exhaustive-deps
  // Escape closes the details and gives focus back to the chip.
  useEffect(() => {
    if (!open) return undefined
    const key = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      chipRef.current?.focus()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [open])
  if (!synced.length) return null
  async function saveNow(s) {
    setBusy(s.instanceId); setNote('')
    try {
      await recipesApi.saveNow({ instanceId: s.instanceId, shareId })
      setNote('Saving to the repository now.')
      setTimeout(load, 5000)
    } catch (e) { setNote(recipeErrorWords(e)) } finally { setBusy(null) }
  }
  return (
    <Box data-synced-with-repo="" sx={{ position: 'relative', display: { xs: 'none', md: 'block' } }}>
      <Button ref={chipRef} size="small" variant="outlined" aria-expanded={open} aria-controls="synced-with-repo-panel" startIcon={<SyncIcon aria-hidden />}
        onClick={() => setOpen(!open)} title={synced.map((s) => (isOneWay(s) ? oneWayLine(s) : syncedLine(s))).join('\n')}
        sx={{ bgcolor: 'background.paper', '&:hover': { bgcolor: 'background.paper' }, maxWidth: 280, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'inline-flex', justifyContent: 'flex-start' }}>
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{syncedChip(synced)}</Box>
        {synced.some((s) => s.pullRequest?.state === 'open') && <Box component="span" data-synced-pr-dot="" aria-label="A pull request is waiting for you" sx={{ ml: 0.75, width: 8, height: 8, borderRadius: '50%', bgcolor: 'warning.main', flex: 'none' }} />}
      </Button>
      {open && (
        <Paper id="synced-with-repo-panel" role="region" aria-label="Synced with the repository" elevation={3}
          sx={{ position: 'absolute', bottom: 40, left: 0, width: 'min(360px, calc(100vw - 32px))', display: 'grid', gap: 0.75, p: 1.25 }}>
          {synced.map((s) => (
            <Box key={s.instanceId} sx={{ display: 'grid', gap: 0.5 }}>
              <Typography
                variant="body2"
                data-synced-direction={isOneWay(s) ? 'one-way' : 'two-way'}
                sx={{
                  fontWeight: 650,
                  overflowWrap: 'anywhere'
                }}>{isOneWay(s) ? oneWayLine(s) : syncedLine(s)}</Typography>
              <Typography variant="caption" sx={{
                color: "text.secondary"
              }}>{syncedState(s)}</Typography>
              <PullRequestCall call={pullRequestCall(s.pullRequest)} id={s.instanceId} />
              {canEdit && s.canSave && (
                <Button size="small" variant="outlined" sx={{ justifySelf: 'start' }} disabled={busy !== null} onClick={() => saveNow(s)}>Save to repo now</Button>
              )}
            </Box>
          ))}
          {note && <Typography role="status" variant="caption">{note}</Typography>}
        </Paper>
      )}
      {!open && note && <Box component="span" role="status" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{note}</Box>}
    </Box>
  );
}
