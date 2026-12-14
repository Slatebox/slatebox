// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// On a slate (slot canvas.recipes): which recipes keep notes here up to date. The notes are real notes on
// the canvas, never an overlay; this is the small pill beside the agents that says so ("Kept up to date by
// 2 recipes") and, opened, one row per recipe: its agent and logo, what it does in one phrase ("Redraws
// this map from acme/api on every merge"), how many notes it keeps and its last run, with Show notes
// (the engine's own selection) and Open recipe (its project's Recipes tab). Stopping a recipe updating a
// note is not here: it is offered where the note is, in the note bar when such notes are selected
// (SelectionRecipeNotice), with Undo. It sits in the slate's recipe row (CanvasRecipes), beside the sync chip.
// A recipe's Sync to GitHub (its keeper, sync-naming.mjs) is a sub-line of that recipe's row, with its own
// Show notes and Open recipe: "Sync to GitHub: acme/api · Paused" under "GitHub architect".
import React, { useEffect, useRef, useState } from 'react'
import { Link } from '/imports/ui/router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import AutorenewIcon from '@mui/icons-material/Autorenew'
import VendorLogo from '/imports/ui/components/VendorLogo.jsx'
import { EDITING_STOPS, PANEL_HINT, maintainedPill, maintainedRows } from './recipesModel.mjs'
import { useMaintained } from './useMaintained'
import PullRequestCall from './PullRequestCall'

export default function MaintainedNotes({ slate }) {
  const shareId = slate?.shareId
  const { recipes } = useMaintained(shareId)
  const [open, setOpen] = useState(false)
  const pillRef = useRef(null)
  const panelRef = useRef(null)
  // Escape closes the panel and gives focus back to the pill; opening moves focus into it.
  useEffect(() => {
    if (!open) return undefined
    // after the click that opened it has settled (the pill keeps focus otherwise)
    const focusIn = setTimeout(() => panelRef.current?.querySelector('button, a')?.focus(), 0)
    const key = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      pillRef.current?.focus()
    }
    document.addEventListener('keydown', key)
    return () => { clearTimeout(focusIn); document.removeEventListener('keydown', key) }
  }, [open])
  const rows = maintainedRows(recipes)
  if (!rows.length) return null
  function showNotes(noteIds) {
    const v2 = slate?.v2
    const nodes = noteIds.map((id) => v2?.getNode?.(id)).filter(Boolean)
    if (nodes.length && v2?.selectNodes) v2.selectNodes(nodes, false)
    else if (nodes.length && slate?.selectNodes) slate.selectNodes(nodes, false)
  }
  return (
    <Box data-maintained-notes="" sx={{ position: 'relative' }}>
      <Button ref={pillRef} size="small" variant="outlined" aria-expanded={open} aria-controls="maintained-notes-panel" startIcon={<AutorenewIcon aria-hidden />}
        onClick={() => setOpen(!open)} sx={{ bgcolor: 'background.paper', '&:hover': { bgcolor: 'background.paper' } }}>
        {maintainedPill(recipes)}
      </Button>
      {open && (
        <Paper ref={panelRef} id="maintained-notes-panel" role="region" aria-labelledby="maintained-notes-title" elevation={3}
          sx={{ position: 'absolute', bottom: 40, left: 0, width: 'min(360px, calc(100vw - 32px))', maxHeight: 'min(70vh, 520px)', overflowY: 'auto', p: 1.5, display: 'grid', gap: 1.25 }}>
          <Typography id="maintained-notes-title" component="h2" variant="subtitle2" sx={{
            fontWeight: 700
          }}>Recipes keeping this slate up to date</Typography>
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1.25 }}>
            {rows.map((r) => (
              <Box component="li" key={r.instanceId} data-maintained-recipe={r.instanceId}
                sx={{ display: 'grid', gridTemplateColumns: '32px 1fr', columnGap: 1.25, rowGap: 0.25, alignItems: 'start', '& + &': { borderTop: 1, borderColor: 'divider', pt: 1.25 } }}>
                <Box sx={{ gridRow: 'span 3', pt: 0.25 }}>
                  <VendorLogo vendor={r.integration} size={32} mark={18} radius="8px" decorative
                    fallback={<Box component="span" aria-hidden sx={{ width: 32, height: 32, borderRadius: '8px', display: 'grid', placeItems: 'center', bgcolor: 'action.hover' }}><AutorenewIcon fontSize="small" /></Box>} />
                </Box>
                <Typography component="h3" variant="body2" sx={{
                  fontWeight: 700
                }}>{r.title}</Typography>
                <Typography variant="body2">{r.does}</Typography>
                <Typography variant="caption" sx={{
                  color: "text.secondary"
                }}>{r.meta}</Typography>
                {r.pullRequest && <Box sx={{ gridColumn: 2 }}><PullRequestCall call={r.pullRequest} id={r.instanceId} /></Box>}
                <Box sx={{ gridColumn: 2, display: 'flex', gap: 1, flexWrap: 'wrap', mt: 0.5 }}>
                  <Button size="small" variant="outlined" onClick={() => showNotes(r.noteIds)} aria-label={`Show the notes ${r.title} keeps`}>Show notes</Button>
                  {r.openPath && <Button size="small" component={Link} to={r.openPath} aria-label={`Open ${r.title} in its project`}>Open recipe</Button>}
                </Box>
                {r.children.map((c) => (
                  <Box key={c.instanceId} data-maintained-sync={c.instanceId} sx={{ gridColumn: 2, mt: 0.75, pl: 1.25, borderLeft: 2, borderColor: 'divider', display: 'grid', rowGap: 0.25 }}>
                    <Typography variant="body2" sx={{
                      fontWeight: 600
                    }}>{c.line}</Typography>
                    <Typography variant="caption" sx={{
                      color: "text.secondary"
                    }}>{c.meta}</Typography>
                    {c.pullRequest && <PullRequestCall call={c.pullRequest} id={c.instanceId} />}
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 0.25 }}>
                      <Button size="small" variant="outlined" onClick={() => showNotes(c.noteIds)} aria-label={`Show the notes ${r.title}'s ${c.title} keeps`}>Show notes</Button>
                      {c.openPath && <Button size="small" component={Link} to={c.openPath} aria-label={`Open ${r.title}'s ${c.title} in its project`}>Open recipe</Button>}
                    </Box>
                  </Box>
                ))}
              </Box>
            ))}
          </Box>
          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
              borderTop: 1,
              borderColor: 'divider',
              pt: 1
            }}>{PANEL_HINT} {EDITING_STOPS}</Typography>
        </Paper>
      )}
    </Box>
  );
}
