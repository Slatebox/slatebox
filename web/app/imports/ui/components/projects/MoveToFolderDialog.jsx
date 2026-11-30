// Move to…: the keyboard (and screen reader) way to do what dragging does on the project page. It
// moves the selected slates, one slate, or a folder to a folder of the same project, picked from the
// project's tree (search by name or path). A place it cannot go is shown disabled with why. "New
// folder here" makes a folder under the highlighted place and moves there.
import React, { useEffect, useMemo, useState } from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import TextField from '@mui/material/TextField'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined'
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined'
import CreateNewFolderOutlinedIcon from '@mui/icons-material/CreateNewFolderOutlined'
import { dragWords, moveToRows, projectErrorWords, validateProjectName } from './projectsModel.mjs'

export default function MoveToFolderDialog({ open, drive, folders, what, userId, role, onClose, onMove, onCreateFolder }) {
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  useEffect(() => { if (open) { setQ(''); setPicked(null); setBusy(false); setError(''); setNaming(false); setName('') } }, [open])
  const rows = useMemo(() => (open && what ? moveToRows({ drive, folders, what, userId, role, q }) : []), [open, drive, folders, what, userId, role, q])
  if (!what) return null
  const subject = what.kind === 'folder' ? `“${what.folder.name}”` : what.slates.length === 1 ? `“${what.slates[0].name || 'this slate'}”` : dragWords(what.slates.length)
  const target = rows.find((r) => r.id === picked && !r.disabled)
  async function go(id) {
    setBusy(true)
    setError('')
    try {
      await onMove(id)
    } catch (e) {
      setError(projectErrorWords(e))
      setBusy(false)
    }
  }
  async function makeAndGo() {
    const check = validateProjectName(name)
    if (!check.ok) { setError(check.error); return }
    setBusy(true)
    setError('')
    try {
      const made = await onCreateFolder(check.value, picked || drive._id)
      await onMove(made._id)
    } catch (e) {
      setError(projectErrorWords(e))
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="sm" aria-labelledby="move-to-folder-title" data-move-to-folder="">
      <DialogTitle id="move-to-folder-title">Move {subject} to…</DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        <TextField size="small" fullWidth placeholder="Find a folder" value={q} onChange={(e) => setQ(e.target.value)} autoFocus
          slotProps={{ htmlInput: { 'aria-label': 'Find a folder by name or path' } }} sx={{ p: 2, pb: 1 }} />
        <List dense disablePadding role="listbox" aria-label="Folders to move to">
          {rows.map((row) => (
            <ListItemButton key={row.id} role="option" aria-selected={picked === row.id} aria-disabled={row.disabled || undefined}
              selected={picked === row.id} disabled={busy} data-move-folder-target={row.id}
              onClick={() => setPicked(row.id)}
              onDoubleClick={() => !row.disabled && go(row.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !row.disabled) { e.preventDefault(); go(row.id) } }}
              sx={{ pl: 2 + (q ? 0 : row.depth * 2), opacity: row.disabled ? 0.55 : 1 }}>
              <ListItemIcon sx={{ minWidth: 34 }}>{row.depth === 0 ? <DashboardOutlinedIcon fontSize="small" /> : <FolderOutlinedIcon fontSize="small" />}</ListItemIcon>
              <ListItemText primary={q && row.path ? row.path : row.label} secondary={row.disabled ? row.reason : null} />
            </ListItemButton>
          ))}
          {!rows.length && <Typography sx={{ p: 2 }} color="text.secondary">No folder matches “{q}”.</Typography>}
        </List>
        {naming && (
          <Box component="form" onSubmit={(e) => { e.preventDefault(); makeAndGo() }} sx={{ display: 'flex', gap: 1, p: 2 }}>
            <TextField size="small" label={`New folder in ${rows.find((r) => r.id === (picked || drive._id))?.label || drive.name}`} value={name} autoFocus onChange={(e) => setName(e.target.value)} sx={{ flex: 1 }} />
            <Button type="submit" variant="contained" disableElevation disabled={busy}>Make and move</Button>
          </Box>
        )}
        {error && <Typography role="alert" color="error" variant="body2" sx={{ p: 2 }}>{error}</Typography>}
      </DialogContent>
      <DialogActions>
        {busy && <CircularProgress size={20} sx={{ mr: 'auto', ml: 1 }} aria-label="Moving" />}
        {onCreateFolder && !naming && <Button startIcon={<CreateNewFolderOutlinedIcon />} onClick={() => setNaming(true)} disabled={busy} sx={{ mr: 'auto' }}>New folder here</Button>}
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" disableElevation disabled={busy || !target} onClick={() => go(target.id)}>
          {target ? `Move to ${target.label}` : 'Move'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

MoveToFolderDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  drive: PropTypes.object.isRequired,
  folders: PropTypes.arrayOf(PropTypes.object).isRequired,
  what: PropTypes.object,
  userId: PropTypes.string,
  role: PropTypes.string,
  onClose: PropTypes.func.isRequired,
  onMove: PropTypes.func.isRequired,
  onCreateFolder: PropTypes.func,
}
