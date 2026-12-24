// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A recipe's run history (recipes.runsFor, live): when, what started it, how it ended, how long, the
// agent tokens it used, what it changed (with links to the slates) and what it did outside Slatebox.
// A run opens to its log. "Undo this run" takes back what it saved, for whoever may manage the recipe and edit its
// slates: the server says whether it can (recipes.undoPlan), and a window says what goes back and what stays first.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link } from '/imports/ui/router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import IconButton from '@mui/material/IconButton'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import { RecipeRuns as RunsCollection } from '../collections'
import recipesApi from './recipesApi'
import { recipeErrorWords, runRow, undoneWords, undoRunWords } from './recipesModel.mjs'

function UndoRunDialog({ plan, busy, note, onUndo, onClose }) {
  const words = undoRunWords(plan)
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth aria-labelledby="undo-run-title" data-undo-run-dialog="">
      <DialogTitle id="undo-run-title">{words.title}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 1.5 }}>
        <Box>
          <Typography variant="subtitle2" component="h3">Goes back</Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {words.back.map((s) => <Typography component="li" variant="body2" key={s.slateId}><b>{s.name}</b>: {s.text}</Typography>)}
          </Box>
        </Box>
        {words.stays.length > 0 && (
          <Box>
            <Typography variant="subtitle2" component="h3">Stays</Typography>
            <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
              {words.stays.map((line) => <Typography component="li" variant="body2" key={line}>{line}</Typography>)}
            </Box>
          </Box>
        )}
        {words.later.map((line) => <Typography variant="body2" color="text.secondary" key={line}>{line}</Typography>)}
        {note && <Typography role="alert" color="error" variant="body2">{note}</Typography>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" onClick={onUndo} disabled={busy}>Undo this run</Button>
      </DialogActions>
    </Dialog>
  )
}

function RunLine({ run, slateLinks, canEdit, onUndone }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [plan, setPlan] = useState(null)
  const [asking, setAsking] = useState(false)
  const row = runRow(run)
  const asks = open && canEdit && row.asksUndo
  // read as the run opens, and again as the window opens: people go on working on the slate meanwhile
  const readPlan = () => recipesApi.undoPlan({ runId: run._id })
  useEffect(() => {
    if (!asks) return undefined
    let live = true
    readPlan().then((p) => { if (live) setPlan(p) }, () => {})
    return () => { live = false }
  }, [asks, run._id]) // eslint-disable-line react-hooks/exhaustive-deps
  async function ask() {
    setBusy(true); setNote('')
    try {
      const now = await readPlan()
      setPlan(now)
      if (now.state === 'ready') setAsking(true)
    } catch (e) { setNote(recipeErrorWords(e)) } finally { setBusy(false) }
  }
  async function undo() {
    setBusy(true); setNote('')
    try {
      const done = await recipesApi.undoRun({ runId: run._id })
      setPlan({ state: 'done' }); setAsking(false); setNote(undoneWords(done)); onUndone()
    } catch (e) { setNote(recipeErrorWords(e)) } finally { setBusy(false) }
  }
  return (
    <>
      <TableRow data-recipe-run={run._id} sx={{ '& > td': { borderBottom: open ? 0 : undefined } }}>
        <TableCell padding="checkbox">
          <IconButton size="small" aria-label={open ? 'Hide the run log' : 'Show the run log'} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <KeyboardArrowUpIcon /> : <KeyboardArrowDownIcon />}
          </IconButton>
        </TableCell>
        <TableCell>{row.when}{row.preview ? ' · preview' : ''}</TableCell>
        <TableCell>{row.trigger}</TableCell>
        <TableCell>{row.state}</TableCell>
        <TableCell>{row.duration}</TableCell>
        <TableCell>{row.tokens}</TableCell>
        <TableCell>
          {row.changes}
          {row.slates.map((id) => slateLinks[id] && <Box key={id} component={Link} to={`/canvas/${slateLinks[id].shareId}`} sx={{ display: 'block', fontSize: 13 }}>{slateLinks[id].name}</Box>)}
        </TableCell>
        <TableCell>{row.writes.length ? row.writes.map((w) => <Box key={w.text} sx={{ fontSize: 13 }}>{w.text}: {w.state}</Box>) : '—'}</TableCell>
      </TableRow>
      {open && (
        <TableRow>
          <TableCell colSpan={8} sx={{ bgcolor: 'action.hover' }}>
            {/* as wide as what is seen of a wide table (its own box, 100cqw, less the cell's edges), and in view while it scrolls sideways */}
            <Box sx={{ position: 'sticky', left: 16, width: 'calc(100cqw - 32px)', boxSizing: 'border-box', overflowWrap: 'anywhere' }}>
              {row.kept && <Typography variant="body2" sx={{ mb: 1 }}>{row.kept}</Typography>}
              {row.error && <Typography variant="body2" color="error" sx={{ mb: 1 }}>{row.error}</Typography>}
              <Box component="ol" aria-label="Run log" sx={{ m: 0, pl: 2, fontFamily: 'monospace', fontSize: 12, display: 'grid', gap: 0.25 }}>
                {row.log.length ? row.log.map((l, i) => (
                  // eslint-disable-next-line react/no-array-index-key
                  <li key={i}><Box component="span" sx={{ color: l.level === 'error' ? 'error.main' : l.level === 'warn' ? 'warning.main' : 'text.secondary' }}>{l.level}</Box> {l.code} · {l.msg}</li>
                )) : <li>No log lines.</li>}
              </Box>
              {asks && plan?.state === 'ready' && <Button size="small" sx={{ mt: 1 }} disabled={busy} onClick={ask}>Undo this run</Button>}
              {asks && plan?.state === 'refused' && <Typography variant="body2" sx={{ mt: 1 }}>{plan.words}</Typography>}
              {note && !asking && <Typography role="status" variant="body2" sx={{ mt: 1 }}>{note}</Typography>}
              {asking && <UndoRunDialog plan={plan} busy={busy} note={note} onUndo={undo} onClose={() => { setAsking(false); setNote('') }} />}
            </Box>
          </TableCell>
        </TableRow>
      )}
    </>
  )
}

export default function RecipeRunsTable({ instance, canEdit }) {
  const [limit, setLimit] = useState(20)
  const [tick, setTick] = useState(0)
  const { runs, ready } = useTracker(() => {
    const sub = Meteor.subscribe('recipes.runsFor', instance._id, limit)
    return { ready: sub.ready(), runs: RunsCollection.find({ instanceId: instance._id }, { sort: { startedAt: -1, dueAt: -1 }, limit }).fetch() }
  }, [instance._id, limit, tick])
  const slateLinks = instance.slateLinks || {}
  if (ready && !runs.length) return <Typography color="text.secondary">No runs yet. Run now starts one.</Typography>
  return (
    <Box sx={{ overflowX: 'auto', containerType: 'inline-size' }}>
      <Table size="small" aria-label="Runs">
        <TableHead>
          <TableRow>
            <TableCell />
            <TableCell>When</TableCell>
            <TableCell>Started by</TableCell>
            <TableCell>Result</TableCell>
            <TableCell>Took</TableCell>
            <TableCell>Tokens</TableCell>
            <TableCell>Changes</TableCell>
            <TableCell>Outside Slatebox</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {runs.map((run) => <RunLine key={run._id} run={run} slateLinks={slateLinks} canEdit={canEdit} onUndone={() => setTick((t) => t + 1)} />)}
        </TableBody>
      </Table>
      {runs.length >= limit && <Button size="small" sx={{ mt: 1 }} onClick={() => setLimit(limit + 20)}>Show older runs</Button>}
    </Box>
  )
}
