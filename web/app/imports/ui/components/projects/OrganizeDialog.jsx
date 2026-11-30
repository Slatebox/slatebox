// Auto-organize with the agent (projects.organize.*): the person picks what to organize (this folder or
// the whole project), may say how in their own words, and reads what it costs before anything runs.
// The agent PROPOSES a folder tree and the moves into it; the preview shows the tree before and after,
// and every move with its reason and a checkbox. Nothing moves until the person keeps all of it or the
// moves they ticked; Discard keeps nothing. A kept proposal can be undone for 30 days (the banner after
// keeping it, and History here). Editors and above, not on a phone.
import React, { useEffect, useMemo, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import FormControlLabel from '@mui/material/FormControlLabel'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import LinearProgress from '@mui/material/LinearProgress'
import Tabs from '@mui/material/Tabs'
import Tab from '@mui/material/Tab'
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined'
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined'
import CONSTANTS from '../../../api/common/constants'
import projectsApi from '../../../api/client/projects'
import { childFolders, organizeCostLine, organizePreview, projectErrorWords, reorganizedWords, undoneWords } from './projectsModel.mjs'

function MiniTree({ drive, folders, label }) {
  const rows = []
  const walk = (parentId, depth) => {
    for (const f of childFolders(folders, parentId)) {
      rows.push({ ...f, depth })
      walk(f._id, depth + 1)
    }
  }
  walk(drive._id, 1)
  return (
    <Box sx={{ flex: 1, minWidth: 0 }} aria-label={label} role="group">
      <Typography variant="overline" color="text.secondary">{label}</Typography>
      <Typography variant="body2" sx={{ fontWeight: 650 }}>{drive.name}</Typography>
      {rows.map((f) => (
        <Box key={f._id} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pl: f.depth * 2 }}>
          <FolderOutlinedIcon sx={{ fontSize: 16 }} color="action" />
          <Typography variant="body2" noWrap sx={{ minWidth: 0 }}>{f.name}</Typography>
          {f.isNew && <Chip size="small" color="primary" variant="outlined" label="New" sx={{ height: 18 }} />}
          {f.incoming > 0 && <Typography variant="caption" color="text.secondary">+{f.incoming}</Typography>}
        </Box>
      ))}
      {!rows.length && <Typography variant="body2" color="text.secondary" sx={{ pl: 2 }}>No folders</Typography>}
    </Box>
  )
}
MiniTree.propTypes = { drive: PropTypes.object.isRequired, folders: PropTypes.array.isRequired, label: PropTypes.string.isRequired }

export default function OrganizeDialog({ open, drive, folders, folderId, folderName, onClose, onApplied, onUndone }) {
  const [step, setStep] = useState('ask')
  const [tab, setTab] = useState('ask')
  const [scope, setScope] = useState(folderId ? 'folder' : 'project')
  const [words, setWords] = useState('')
  // what it uses: the person's agent allowance (metered) and what the agent would read here (estimate)
  const [allowance, setAllowance] = useState(null)
  const [estimate, setEstimate] = useState(null)
  const [proposal, setProposal] = useState(null)
  const [kept, setKept] = useState(new Set())
  const [error, setError] = useState('')
  const [history, setHistory] = useState(null)
  const metered = Meteor.settings?.public?.metered === true

  useEffect(() => {
    if (!open) return
    setStep('ask'); setTab('ask'); setScope(folderId ? 'folder' : 'project'); setWords(''); setProposal(null); setError(''); setHistory(null)
    if (!metered) { setAllowance({ loaded: true, value: null }); return }
    setAllowance(null)
    Meteor.callAsync(CONSTANTS.methods.meter.agentAllowance).then(
      (value) => setAllowance({ loaded: true, value }),
      () => setAllowance({ loaded: true, value: null }),
    )
  }, [open])
  const scopeId = scope === 'folder' && folderId ? folderId : drive._id
  useEffect(() => {
    if (!open) return undefined
    let live = true
    setEstimate(null)
    projectsApi.organize.get({ projectId: scopeId, estimate: true }).then(
      (answer) => { if (live) setEstimate({ loaded: true, value: answer?.estimate || null }) },
      () => { if (live) setEstimate({ loaded: true, value: null }) },
    )
    return () => { live = false }
  }, [open, scopeId])
  const cost = useMemo(
    () => (allowance && estimate ? organizeCostLine({ metered, allowance: allowance.value, estimate: estimate.value }) : null),
    [allowance, estimate, metered],
  )

  useEffect(() => {
    if (!open || tab !== 'history') return
    projectsApi.organize.get({ projectId: drive._id }).then((answer) => setHistory(answer?.proposals || []), (e) => setError(projectErrorWords(e)))
  }, [open, tab])

  const preview = useMemo(() => (proposal ? organizePreview({ drive, folders, proposal, kept }) : null), [proposal, kept, folders])

  async function propose() {
    setStep('running')
    setError('')
    try {
      const answer = await projectsApi.organize.propose({ projectId: scopeId, ...(words.trim() && { instructions: words.trim() }) })
      setProposal(answer)
      setKept(new Set(answer.moves.filter((m) => m.movable).map((m) => m.moveId)))
      setStep('preview')
    } catch (e) {
      setError(projectErrorWords(e))
      setStep('ask')
    }
  }
  async function keep(which) {
    setStep('applying')
    setError('')
    try {
      const answer = await projectsApi.organize.apply({ proposalId: proposal.proposalId, accept: which === 'all' ? 'all' : { moveIds: which === 'none' ? [] : [...kept] } })
      if (answer.status === 'applied') onApplied(answer)
      onClose()
    } catch (e) {
      setError(projectErrorWords(e))
      setStep('preview')
    }
  }
  async function undo(row) {
    setError('')
    try {
      const answer = await projectsApi.organize.undo({ proposalId: row.proposalId })
      onUndone(answer)
      setHistory((had) => had.map((r) => (r.proposalId === row.proposalId ? answer : r)))
    } catch (e) { setError(projectErrorWords(e)) }
  }
  const toggle = (moveId) => setKept((had) => { const next = new Set(had); if (next.has(moveId)) next.delete(moveId); else next.add(moveId); return next })
  const busy = step === 'running' || step === 'applying'

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth={step === 'preview' ? 'md' : 'sm'} aria-labelledby="organize-title" data-organize-dialog={step}>
      <DialogTitle id="organize-title" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <AutoAwesomeOutlinedIcon color="primary" /> {step === 'preview' ? 'The agent’s proposal' : 'Auto-organize with the agent'}
      </DialogTitle>
      {step !== 'preview' && (
        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ px: 3 }} aria-label="Auto-organize">
          <Tab value="ask" label="Organize" />
          <Tab value="history" label="History" />
        </Tabs>
      )}
      <DialogContent dividers>
        {tab === 'ask' && (step === 'ask' || step === 'running') && (
          <Box sx={{ display: 'grid', gap: 2 }}>
            <Typography>The agent reads the names, descriptions and a few note titles of the slates here, and proposes folders and where each slate goes. Nothing moves until you keep it, and you can undo it for 30 days.</Typography>
            {folderId && (
              <RadioGroup value={scope} onChange={(e) => setScope(e.target.value)} aria-label="What to organize">
                <FormControlLabel value="folder" control={<Radio />} label={`This folder (${folderName})`} disabled={busy} />
                <FormControlLabel value="project" control={<Radio />} label="The whole project" disabled={busy} />
              </RadioGroup>
            )}
            <TextField label="How should it be organized? (optional)" placeholder="For example: by team, or mirror the services" value={words} onChange={(e) => setWords(e.target.value.slice(0, 500))}
              multiline minRows={2} disabled={busy} helperText={`${words.length}/500`} />
            <Typography variant="body2" color={cost?.usedUp ? 'error' : 'text.secondary'} data-organize-cost="">{cost ? cost.text : 'Checking what it uses…'}</Typography>
            {step === 'running' && <Box role="status" aria-live="polite"><LinearProgress /><Typography variant="body2" sx={{ mt: 1 }}>The agent is reading your slates…</Typography></Box>}
          </Box>
        )}
        {tab === 'history' && step !== 'preview' && (
          <Box sx={{ display: 'grid', gap: 1 }} data-organize-history="">
            {history === null && <LinearProgress aria-label="Loading" />}
            {history?.length === 0 && <Typography color="text.secondary">No proposals yet.</Typography>}
            {history?.map((row) => (
              <Box key={row.proposalId} sx={{ display: 'flex', alignItems: 'center', gap: 1, borderBottom: 1, borderColor: 'divider', py: 1 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2">{new Date(row.created).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {row.moves.length} moves proposed</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {row.status === 'applied' ? reorganizedWords(row.applied) : row.status === 'undone' ? undoneWords(row.undone) : row.status === 'applying' ? 'Being kept…' : row.status === 'undoing' ? 'Being undone…' : row.status === 'discarded' ? 'Discarded' : row.status === 'expired' ? 'Expired without being kept' : 'Waiting to be kept'}
                  </Typography>
                </Box>
                {row.undoable && <Button size="small" onClick={() => undo(row)}>Undo</Button>}
              </Box>
            ))}
          </Box>
        )}
        {(step === 'preview' || step === 'applying') && proposal && preview && (
          <Box sx={{ display: 'grid', gap: 2 }}>
            <Typography>
              {`${preview.kept} of ${proposal.moves.length} moves kept${preview.newFolders ? `, ${preview.newFolders} new ${preview.newFolders === 1 ? 'folder' : 'folders'}` : ''}.`}
              {preview.unmovable ? ` ${preview.unmovable} ${preview.unmovable === 1 ? 'slate' : 'slates'} only their owner or a manager can move.` : ''}
            </Typography>
            <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap', p: 1.5, border: 1, borderColor: 'divider', borderRadius: 1 }}>
              <MiniTree drive={drive} folders={folders} label="Before" />
              <MiniTree drive={drive} folders={preview.after} label="After" />
            </Box>
            {preview.groups.map((group) => (
              <Box key={group.to} component="fieldset" sx={{ border: 0, p: 0, m: 0 }}>
                <Typography component="legend" variant="subtitle2" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <FolderOutlinedIcon fontSize="small" color="action" /> Into {group.name} {group.isNew && <Chip size="small" color="primary" variant="outlined" label="New" sx={{ height: 18 }} />}
                </Typography>
                {group.moves.map((move) => (
                  <Box key={move.moveId} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, pl: 1, opacity: move.movable ? 1 : 0.6 }} data-organize-move={move.moveId}>
                    <Checkbox size="small" checked={move.kept} disabled={!move.movable || busy} onChange={() => toggle(move.moveId)}
                      slotProps={{ input: { 'aria-label': `Move ${move.name} into ${group.name}` } }} sx={{ p: 0.5 }} />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>{move.name}</Typography>
                      <Typography variant="caption" color="text.secondary">{move.movable ? move.reason : move.why}</Typography>
                    </Box>
                  </Box>
                ))}
              </Box>
            ))}
            {step === 'applying' && <Box role="status" aria-live="polite"><LinearProgress /></Box>}
          </Box>
        )}
        {error && <Typography role="alert" color="error" variant="body2" sx={{ mt: 2 }}>{error}</Typography>}
      </DialogContent>
      <DialogActions>
        {step === 'preview' || step === 'applying' ? (
          <>
            <Button onClick={() => keep('none')} disabled={busy}>Discard</Button>
            <Button onClick={() => keep('selected')} disabled={busy || !preview?.kept}>Keep selected</Button>
            <Button variant="contained" disableElevation onClick={() => keep('all')} disabled={busy || !proposal?.moves.some((m) => m.movable)}>Keep all</Button>
          </>
        ) : (
          <>
            <Button onClick={onClose} disabled={busy}>Close</Button>
            {tab === 'ask' && <Button variant="contained" disableElevation onClick={propose} disabled={busy || !cost || cost.usedUp}>Propose</Button>}
          </>
        )}
      </DialogActions>
    </Dialog>
  )
}

OrganizeDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  drive: PropTypes.object.isRequired,
  folders: PropTypes.arrayOf(PropTypes.object).isRequired,
  folderId: PropTypes.string,
  folderName: PropTypes.string,
  onClose: PropTypes.func.isRequired,
  onApplied: PropTypes.func.isRequired,
  onUndone: PropTypes.func.isRequired,
}
