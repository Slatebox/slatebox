// "Add from library" on a project page: search the shared library for a slate, infographic, smart component or
// presentation, and add a copy of it here (the project, or the folder open now) with projects.items.add.
// Only an editor of the project sees the button that opens it (abilities.addSlates).
import React, { useEffect, useState } from 'react'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import libraryApi from '../../../api/client/library'
import projectsApi from '../../../api/client/projects'
import { projectErrorWords } from './projectsModel.mjs'
import { ADDABLE_LIBRARY_KINDS, addedWords } from '../../../api/common/project-items.mjs'
import ProjectItemIcon from './ProjectItemIcon'

const KIND_FILTERS = [['all', 'All'], ['component', 'Smart components'], ['slate', 'Slates'], ['presentation', 'Presentations']]

export default function AddFromLibraryDialog({ open, projectId, folderId = null, placeName, onClose, onAdded }) {
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('all')
  const [items, setItems] = useState(null)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return undefined
    let gone = false
    setItems(null)
    const wait = setTimeout(() => {
      libraryApi.list({ ...(kind !== 'all' && { kind }), ...(q.trim() && { q: q.trim() }), sort: 'popular', limit: 24 })
        .then((answer) => { if (!gone) setItems((answer?.items || []).filter((item) => ADDABLE_LIBRARY_KINDS.includes(item.kind))) },
          () => { if (!gone) setItems([]) })
    }, q ? 250 : 0)
    return () => { gone = true; clearTimeout(wait) }
  }, [open, q, kind])

  async function add(item) {
    setBusy(item.id)
    setError('')
    try {
      const made = await projectsApi.addLibraryItem({ projectId, ...(folderId && folderId !== projectId && { folderId }), itemId: item.id })
      onAdded?.({ ...made, words: addedWords({ name: made.name, projectName: placeName, kind: made.kind }) })
    } catch (e) {
      setError(projectErrorWords(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="sm" aria-labelledby="add-from-library-title">
      <DialogTitle id="add-from-library-title">Add from the library</DialogTitle>
      <DialogContent dividers sx={{ display: 'grid', gap: 1.5 }}>
        <TextField size="small" label="Search the library" value={q} onChange={(e) => setQ(e.target.value)} autoFocus slotProps={{ htmlInput: { maxLength: 100 } }} />
        <ToggleButtonGroup size="small" exclusive value={kind} onChange={(e, next) => next && setKind(next)} aria-label="Kind">
          {KIND_FILTERS.map(([value, label]) => <ToggleButton key={value} value={value}>{label}</ToggleButton>)}
        </ToggleButtonGroup>
        {error && <Alert severity="warning">{error}</Alert>}
        {items === null && <Typography
          sx={{
            color: "text.secondary",
            display: 'flex',
            gap: 1,
            alignItems: 'center'
          }}><CircularProgress size={16} /> Looking in the library…</Typography>}
        {items?.length === 0 && <Typography sx={{
          color: "text.secondary"
        }}>Nothing in the library fits that. Try other words.</Typography>}
        {Boolean(items?.length) && (
          <List dense disablePadding sx={{ maxHeight: 420, overflow: 'auto' }}>
            {items.map((item) => (
              <ListItemButton key={item.id} onClick={() => add(item)} disabled={Boolean(busy)} data-add-library-item={item.slug}>
                <ListItemIcon>{busy === item.id ? <CircularProgress size={20} aria-label="Adding" /> : <ProjectItemIcon kind={item.kind} />}</ListItemIcon>
                <ListItemText primary={item.title} secondary={item.summary} />
              </ListItemButton>
            ))}
          </List>
        )}
        <Box component="p" sx={{ m: 0, typography: 'caption', color: 'text.secondary' }}>A copy goes in {placeName || 'this project'}. The library item stays as it is.</Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={Boolean(busy)}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
