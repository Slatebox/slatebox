// "Add to project" for a library item (a slate, infographic, smart component or presentation): pick one of the
// projects this person can add to (an editor or more), and a copy of the item goes there (projects.items.add).
// Shown only to someone who has such a project (useEditableProjects), so it never leads nowhere.
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Button from '@mui/material/Button'
import Alert from '@mui/material/Alert'
import CircularProgress from '@mui/material/CircularProgress'
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined'
import useProjects from './useProjects'
import projectsApi from '../../../api/client/projects'
import { ROLE_RANK, projectErrorWords, sortDrives } from './projectsModel.mjs'
import { addedWords } from '../../../api/common/project-items.mjs'

/** The drives this person can add slates to (editor or more), theirs first; null while loading. */
export function useEditableProjects() {
  const projects = useProjects()
  if (projects === null) return null
  const { owned, shared } = sortDrives(projects.filter((p) => (ROLE_RANK[p.role] ?? 0) >= ROLE_RANK.editor), Meteor.userId())
  return [...owned, ...shared]
}

export default function AddToProjectDialog({ open, item, drives, onClose, onAdded }) {
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')

  async function add(drive) {
    setBusy(drive._id)
    setError('')
    try {
      const made = await projectsApi.addLibraryItem({ projectId: drive._id, itemId: item.id })
      onAdded?.({ ...made, projectName: drive.name, words: addedWords({ name: made.name, projectName: drive.name, kind: made.kind }) })
    } catch (e) {
      setError(projectErrorWords(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="add-to-project-title">
      <DialogTitle id="add-to-project-title">Add {item?.title || 'this'} to a project</DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        {error && <Alert severity="warning" sx={{ m: 2 }}>{error}</Alert>}
        <List dense disablePadding>
          {(drives || []).map((drive) => (
            <ListItemButton key={drive._id} onClick={() => add(drive)} disabled={Boolean(busy)} data-add-project={drive._id}>
              <ListItemIcon>{busy === drive._id ? <CircularProgress size={20} aria-label="Adding" /> : <FolderOutlinedIcon />}</ListItemIcon>
              <ListItemText primary={drive.name} secondary="A copy goes in the project. The library item stays as it is." />
            </ListItemButton>
          ))}
        </List>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={Boolean(busy)}>Cancel</Button>
      </DialogActions>
    </Dialog>
  )
}
